"""Train a movement-aware classifier on the SIBI sentence videos with MediaPipe hand landmarks.

The videos at hand come from one signer: 10 sentences, each recorded with 7 expressions.
Each fold leaves one expression out, so the score says how well a new take of a known
sentence by the same person is recognised. It says nothing about other people.

Run from ml/:  .venv\\Scripts\\python.exe scripts\\train_sentence_sequences.py
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

import cv2
import joblib
import mediapipe as mp
import numpy as np
from mediapipe.tasks import python
from mediapipe.tasks.python import vision
from sklearn.ensemble import ExtraTreesClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC

from train_word_landmarks import FEATURES_PER_HAND, HANDS, features

STEPS = 32  # every video is resampled to this many time steps
NAME = re.compile(r"signer-(\d+)-sentence-(\d+)-(\w+)\.mp4$")


def read_sequence(path: Path, detector) -> tuple[np.ndarray, float]:
    """Features per time step for one video, and the share of frames with a hand."""
    capture = cv2.VideoCapture(str(path))
    frames = []
    while True:
        ok, frame = capture.read()
        if not ok:
            break
        image = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
        frames.append(features(detector.detect(image)))
    capture.release()
    sequence = resample(frames)
    if sequence is None:
        raise SystemExit(f"No hand found in {path}")
    return sequence, sum(vector is not None for vector in frames) / len(frames)


def resample(frames: list[np.ndarray | None]) -> np.ndarray | None:
    """STEPS time steps from the signing part of a recording, or None if no hand was ever seen."""
    seen = [index for index, vector in enumerate(frames) if vector is not None]
    if not seen:
        return None
    active = frames[seen[0] : seen[-1] + 1]  # drop the still parts before and after signing
    empty = np.zeros(HANDS * FEATURES_PER_HAND, dtype=np.float32)
    steps = np.linspace(0, len(active) - 1, STEPS).round().astype(int)
    return np.stack([active[i] if active[i] is not None else empty for i in steps])


class NearestByDtw:
    """1-nearest neighbour with dynamic time warping, so takes signed at different speeds still line up."""

    def fit(self, x: np.ndarray, y: np.ndarray) -> "NearestByDtw":
        self.x, self.y = x.reshape(len(x), STEPS, -1), y
        return self

    def predict(self, x: np.ndarray) -> np.ndarray:
        return np.array([self.y[np.argmin([dtw(a, b) for b in self.x])] for a in x.reshape(len(x), STEPS, -1)])


def dtw(a: np.ndarray, b: np.ndarray) -> float:
    cost = np.linalg.norm(a[:, None] - b[None], axis=2)
    total = np.full((len(a) + 1, len(b) + 1), np.inf)
    total[0, 0] = 0.0
    for i in range(1, len(a) + 1):
        for j in range(1, len(b) + 1):
            total[i, j] = cost[i - 1, j - 1] + min(total[i - 1, j], total[i, j - 1], total[i - 1, j - 1])
    return float(total[-1, -1])


def load_sequences(data: Path, landmarker: Path, cache: Path):
    """Landmarks of every sentence video. Extraction is slow, so the result is kept in `cache`."""
    if cache.is_file():
        with np.load(cache) as saved:
            return [saved[key] for key in ("sequences", "labels", "takes", "signers", "coverage")]
    detector = vision.HandLandmarker.create_from_options(
        vision.HandLandmarkerOptions(
            base_options=python.BaseOptions(model_asset_path=str(landmarker)),
            num_hands=HANDS,
            min_hand_detection_confidence=0.3,
        )
    )
    rows = []
    for path in sorted(data.rglob("*.mp4")):
        match = NAME.search(path.name)
        if match:
            signer, sentence, expression = match.groups()
            sequence, found = read_sequence(path, detector)
            rows.append((sequence, int(sentence), expression, signer, found))
    detector.close()
    if not rows:
        raise SystemExit(f"No sentence videos under {data}")
    columns = [np.array(column) for column in zip(*rows)]
    cache.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(cache, **dict(zip(("sequences", "labels", "takes", "signers", "coverage"), columns)))
    return columns


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--data",
        type=Path,
        default=Path("data/raw/Indonesian Sign Language System (SIBI) Dataset/sibi-dataset-dib-example-face-blurred/sentence"),
    )
    parser.add_argument("--landmarker", type=Path, default=Path("weights/hand_landmarker.task"))
    parser.add_argument("--output", type=Path, default=Path("runs/landmark_sentences"))
    args = parser.parse_args()

    sequences, y, takes, signer_of, coverage = load_sequences(args.data, args.landmarker, args.output / "sequences.npz")
    signers = set(signer_of.tolist())

    x = np.stack(sequences).reshape(len(sequences), -1)
    # the control has no order: average pose over the whole video
    still = np.stack(sequences).mean(axis=1)
    print(f"{len(x)} videos, {len(set(y.tolist()))} sentences, {len(signers)} signer(s), hand in {np.mean(coverage):.0%} of frames")

    models = {
        "svm_sequence": (x, make_pipeline(StandardScaler(), SVC(C=10))),
        "trees_sequence": (x, ExtraTreesClassifier(n_estimators=400, random_state=42, n_jobs=-1)),
        "dtw_sequence": (x, NearestByDtw()),
        "svm_without_order": (still, make_pipeline(StandardScaler(), SVC(C=10))),
    }
    report = {"videos": len(x), "sentences": len(set(y.tolist())), "signers": len(signers), "leave_one_expression_out": {}}
    for name, (data, model) in models.items():
        correct = 0
        for take in sorted(set(takes)):
            held = takes == take
            correct += int((model.fit(data[~held], y[~held]).predict(data[held]) == y[held]).sum())
        report["leave_one_expression_out"][name] = correct / len(y)
        print(f"{name}: {correct}/{len(y)} = {correct / len(y):.1%}")

    args.output.mkdir(parents=True, exist_ok=True)
    scores = report["leave_one_expression_out"]
    best = max(("svm_sequence", "trees_sequence", "dtw_sequence"), key=scores.get)
    data, model = models[best]
    joblib.dump({"model": model.fit(data, y), "steps": STEPS, "hands": HANDS}, args.output / "model.joblib")
    report["saved_model"] = best
    (args.output / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
