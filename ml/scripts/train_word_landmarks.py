"""Train a word classifier on MediaPipe hand landmarks.

Uses the images of the existing SIBINet split (data/processed/sibinet_words_cls), so the result
can be compared with the YOLO word classifier on the same test images. These are single photos:
the model reads hand shape and position, not movement.

Run from ml/:  .venv\\Scripts\\python.exe scripts\\train_word_landmarks.py
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import joblib
import mediapipe as mp
import numpy as np
from mediapipe.tasks import python
from mediapipe.tasks.python import vision
from sklearn.ensemble import ExtraTreesClassifier
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC

HANDS = 2
FEATURES_PER_HAND = 1 + 63 + 2  # present, shape relative to the wrist, wrist position in the image


def features(result) -> np.ndarray | None:
    """Fixed-size vector for up to two hands, ordered left to right in the image."""
    if not result.hand_landmarks:
        return None
    vector = np.zeros(HANDS * FEATURES_PER_HAND, dtype=np.float32)
    hands = sorted(result.hand_landmarks, key=lambda hand: hand[0].x)[:HANDS]
    for index, hand in enumerate(hands):
        points = np.array([[p.x, p.y, p.z] for p in hand], dtype=np.float32)
        shape = points - points[0]
        shape /= np.abs(shape[:, :2]).max() or 1.0
        start = index * FEATURES_PER_HAND
        vector[start : start + FEATURES_PER_HAND] = np.concatenate([[1.0], shape.ravel(), points[0, :2]])
    return vector


def extract(data: Path, landmarker: Path) -> dict[str, dict[str, np.ndarray]]:
    detector = vision.HandLandmarker.create_from_options(
        vision.HandLandmarkerOptions(
            base_options=python.BaseOptions(model_asset_path=str(landmarker)),
            num_hands=HANDS,
            min_hand_detection_confidence=0.3,
        )
    )
    splits = {}
    for split in ("train", "val", "test"):
        rows, labels, paths, found = [], [], [], []
        for path in sorted((data / split).glob("*/*.jpg")):
            vector = features(detector.detect(mp.Image.create_from_file(str(path))))
            found.append(vector is not None)
            rows.append(vector if vector is not None else np.zeros(HANDS * FEATURES_PER_HAND, dtype=np.float32))
            labels.append(path.parent.name)
            paths.append(str(path))
        splits[split] = {
            "x": np.stack(rows),
            "y": np.array(labels),
            "found": np.array(found),
            # augmented copies are named <source>__<variant>.jpg
            "original": np.array(["__" not in Path(p).name for p in paths]),
            "path": np.array(paths),
        }
        print(f"{split}: {len(rows)} images, hand found in {np.mean(found):.1%}")
    detector.close()
    return splits


def accuracy(model, split: dict[str, np.ndarray], originals_only: bool = False) -> float:
    """An image without a detected hand counts as wrong: the app would have no answer for it."""
    keep = split["original"] if originals_only else np.ones(len(split["y"]), dtype=bool)
    correct = (model.predict(split["x"][keep]) == split["y"][keep]) & split["found"][keep]
    return float(correct.mean())


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=Path("data/processed/sibinet_words_cls"))
    parser.add_argument("--landmarker", type=Path, default=Path("weights/hand_landmarker.task"))
    parser.add_argument("--output", type=Path, default=Path("runs/landmark_words"))
    args = parser.parse_args()

    splits = extract(args.data, args.landmarker)
    train = splits["train"]
    keep = train["found"]

    candidates = {
        "extra_trees": ExtraTreesClassifier(n_estimators=400, random_state=42, n_jobs=-1),
        "svm": make_pipeline(StandardScaler(), SVC(C=10, probability=True, random_state=42)),
        "mlp": make_pipeline(StandardScaler(), MLPClassifier((256, 128), alpha=1e-3, max_iter=600, random_state=42)),
    }
    scores = {}
    for name, model in candidates.items():
        model.fit(train["x"][keep], train["y"][keep])
        scores[name] = accuracy(model, splits["val"])
        print(f"{name}: val accuracy {scores[name]:.1%}")

    best = max(scores, key=scores.get)  # chosen on val only, test is read once below
    model = candidates[best]
    test = splits["test"]
    report = {
        "model": best,
        "val_accuracy": scores,
        "test_accuracy": accuracy(model, test),
        "test_accuracy_originals": accuracy(model, test, originals_only=True),
        "test_images": len(test["y"]),
        "test_originals": int(test["original"].sum()),
        "hand_found": {name: float(split["found"].mean()) for name, split in splits.items()},
    }
    predicted = model.predict(test["x"])
    per_class = {
        label: float(((predicted == label) & test["found"])[test["y"] == label].mean())
        for label in sorted(set(test["y"]))
    }
    report["weakest_classes"] = dict(sorted(per_class.items(), key=lambda item: item[1])[:8])

    args.output.mkdir(parents=True, exist_ok=True)
    joblib.dump({"model": model, "hands": HANDS}, args.output / "model.joblib")
    (args.output / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
