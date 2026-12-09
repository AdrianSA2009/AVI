"""Estimate a canonical hand pose per SIBI letter from the labeled detection images.

Each image goes through MediaPipe Hand Landmarker. The 3D world landmarks are expressed in a
hand-local frame (X: pinky->index side, Y: wrist->middle knuckle, Z = X x Y, the back of a right
hand) and left hands are mirrored into right hands. Per letter, bone directions from the images
closest to the median are averaged. Output: unit direction of each finger segment per letter.

This only estimates static finger shapes; it does not give motion, palm orientation, or J/Z.
Retargeting onto the FBX hand rig is done by frontend/scripts/build-fbx-poses.mjs.
"""
from __future__ import annotations

import argparse
import json
import random
from collections import defaultdict
from pathlib import Path

import numpy as np

# landmark index pairs (start, end) per rig bone, named like the Mixamo-style rig keys
SEGMENTS: dict[str, tuple[int, int]] = {
    "Thumb1": (1, 2), "Thumb2": (2, 3), "Thumb3": (3, 4),
    "Index1": (5, 6), "Index2": (6, 7), "Index3": (7, 8),
    "Middle1": (9, 10), "Middle2": (10, 11), "Middle3": (11, 12),
    "Ring1": (13, 14), "Ring2": (14, 15), "Ring3": (15, 16),
    "Pinky1": (17, 18), "Pinky2": (18, 19), "Pinky3": (19, 20),
}
FINGER_TIPS = ((5, 8), (9, 12), (13, 16), (17, 20))  # (mcp, tip) for the four long fingers
DECISIVE_CURL = 0.25  # |mean tip-vs-knuckle Z offset| / palm length needed to trust the curl side


def unit(vector: np.ndarray) -> np.ndarray:
    norm = float(np.linalg.norm(vector))
    return vector / norm if norm > 1e-9 else vector


def hand_frame(points: np.ndarray) -> np.ndarray:
    """Rows are the hand axes (X, Y, Z) in the input coordinate system."""
    y_axis = unit(points[9] - points[0])
    across = points[5] - points[17]
    x_axis = unit(across - np.dot(across, y_axis) * y_axis)
    return np.stack([x_axis, y_axis, np.cross(x_axis, y_axis)])


def to_hand_space(points: np.ndarray) -> np.ndarray:
    """Landmarks relative to the wrist, in hand-frame coordinates, scaled by palm length."""
    local = (points - points[0]) @ hand_frame(points).T
    return local / (np.linalg.norm(local[9]) or 1.0)


def curl_side(local: np.ndarray) -> float:
    """Mean Z offset of the fingertips from their knuckles; negative = curled toward a right palm."""
    return float(np.mean([local[tip][2] - local[mcp][2] for mcp, tip in FINGER_TIPS]))


def mirror(local: np.ndarray) -> np.ndarray:
    flipped = local.copy()
    flipped[:, 2] *= -1
    return flipped


def segment_directions(local: np.ndarray) -> dict[str, list[float]]:
    return {name: unit(local[b] - local[a]).tolist() for name, (a, b) in SEGMENTS.items()}


def flatten(directions: dict[str, list[float]]) -> np.ndarray:
    return np.concatenate([directions[name] for name in SEGMENTS])


def aggregate(samples: list[dict[str, list[float]]], keep: float) -> tuple[dict[str, list[float]], int]:
    """Mean direction per segment over the `keep` fraction of samples closest to the median pose."""
    stacked = np.stack([flatten(sample) for sample in samples])
    median = np.median(stacked, axis=0)
    order = np.argsort(np.linalg.norm(stacked - median, axis=1))
    chosen = stacked[order[: max(3, int(len(order) * keep))]]
    mean = chosen.mean(axis=0).reshape(len(SEGMENTS), 3)
    return {name: unit(mean[i]).tolist() for i, name in enumerate(SEGMENTS)}, len(chosen)


def calibrate_yaw(letters: dict[str, dict]) -> float:
    """Rotate every direction about Z so B's four extended fingers point straight along Y.

    The MediaPipe wrist landmark is not on the finger axis, so wrist->middle-knuckle leaves all
    fingers leaning about 12 degrees toward the pinky. Returns the correction angle in radians.
    """
    if "B" not in letters:
        return 0.0
    b = letters["B"]["directions"]
    bias = float(np.mean([np.arctan2(b[f"{finger}1"][0], b[f"{finger}1"][1])
                          for finger in ("Index", "Middle", "Ring", "Pinky")]))
    cos, sin = np.cos(bias), np.sin(bias)  # rotating by the measured lean cancels it
    for entry in letters.values():
        for name, (x, y, z) in entry["directions"].items():
            entry["directions"][name] = [float(cos * x - sin * y), float(sin * x + cos * y), z]
    return bias


def sample_paths(manifest: list[dict], per_letter: int, seed: int) -> dict[str, list[Path]]:
    rng = random.Random(seed)
    by_letter: dict[str, dict[str, list[str]]] = defaultdict(lambda: defaultdict(list))
    for entry in manifest:
        if entry["kelas"]:
            by_letter[entry["kelas"]][entry["sumber"]].append(entry["path"])
    picked: dict[str, list[Path]] = {}
    for letter, sources in by_letter.items():
        pools = [rng.sample(paths, len(paths)) for paths in sources.values()]
        mixed: list[str] = []
        while pools and len(mixed) < per_letter:  # round-robin so every source contributes
            for pool in list(pools):
                mixed.append(pool.pop())
                if not pool:
                    pools.remove(pool)
        picked[letter] = [Path(path) for path in mixed[:per_letter]]
    return picked


def main() -> int:
    import cv2
    import mediapipe as mp
    from mediapipe.tasks import python
    from mediapipe.tasks.python import vision

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, default=Path("data/processed/manifest_detect.json"))
    parser.add_argument("--landmarker", type=Path, default=Path("weights/hand_landmarker.task"))
    parser.add_argument("--output", type=Path, default=Path("../frontend/components/sign-avatar/letter-directions.json"))
    parser.add_argument("--per-letter", type=int, default=150)
    parser.add_argument("--keep", type=float, default=0.5, help="fraction of samples closest to the median to average")
    parser.add_argument("--seed", type=int, default=7)
    args = parser.parse_args()

    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    paths = sample_paths(manifest, args.per_letter, args.seed)
    detector = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(
        base_options=python.BaseOptions(model_asset_path=str(args.landmarker)),
        num_hands=1,
        min_hand_detection_confidence=0.3,
    ))

    detections: dict[str, list[tuple[np.ndarray, str]]] = defaultdict(list)
    for letter in sorted(paths):
        for path in paths[letter]:
            image = cv2.imread(str(path))
            if image is None:
                continue
            result = detector.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(image, cv2.COLOR_BGR2RGB)))
            if not result.hand_world_landmarks:
                continue
            world = np.array([[p.x, p.y, p.z] for p in result.hand_world_landmarks[0]])
            label = result.handedness[0][0].category_name
            detections[letter].append((to_hand_space(world), label))
        print(f"{letter}: {len(detections[letter])}/{len(paths[letter])} detected")
    detector.close()

    # Learn which MediaPipe handedness label means "needs mirroring" from decisive curls only.
    votes: dict[str, list[int]] = defaultdict(lambda: [0, 0])  # label -> [right-like, left-like]
    for samples in detections.values():
        for local, label in samples:
            side = curl_side(local)
            if abs(side) >= DECISIVE_CURL:
                votes[label][0 if side < 0 else 1] += 1
    label_is_left = {label: counts[1] > counts[0] for label, counts in votes.items()}
    print("handedness label -> left-like:", dict(label_is_left), dict(votes))

    letters: dict[str, dict] = {}
    for letter, samples in detections.items():
        oriented = []
        for local, label in samples:
            side = curl_side(local)
            is_left = side > 0 if abs(side) >= DECISIVE_CURL else label_is_left.get(label, False)
            oriented.append(segment_directions(mirror(local) if is_left else local))
        if len(oriented) < 5:
            print(f"skip {letter}: only {len(oriented)} usable detections")
            continue
        directions, used = aggregate(oriented, args.keep)
        letters[letter] = {"samples": used, "detected": len(oriented), "directions": directions}

    correction = calibrate_yaw(letters)
    print(f"yaw calibration: {np.degrees(correction):.1f} degrees")

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps({
        "frame": "X pinky->index, Y wrist->middle knuckle, Z = X x Y (back of a right hand), yaw-calibrated on B",
        "letters": letters,
    }, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {args.output} ({len(letters)} letters)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
