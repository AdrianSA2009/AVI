"""Webcam test for the MediaPipe landmark word classifier (train_word_landmarks.py).

A word is accepted like in the web app: confidence >= 0.70 and the same label in at least
4 of the last 5 readings. It reads hand shape and position, not movement.

Run from ml/:
    .venv\\Scripts\\python.exe scripts\\realtime_landmarks.py            (Q = quit, S = screenshot)
    .venv\\Scripts\\python.exe scripts\\realtime_landmarks.py --yolo       (YOLO word model, same rules)
    .venv\\Scripts\\python.exe scripts\\realtime_landmarks.py --camera 1
    .venv\\Scripts\\python.exe scripts\\realtime_landmarks.py --images photo1.jpg photo2.jpg
"""

from __future__ import annotations

import argparse
import time
from collections import Counter, deque
from datetime import datetime
from pathlib import Path

import cv2
import joblib
import mediapipe as mp
from mediapipe.tasks import python
from mediapipe.tasks.python import vision

from train_word_landmarks import HANDS, features

MIN_CONFIDENCE = 0.70
WINDOW, NEEDED = 5, 4
INTERVAL = 0.4  # seconds between readings, as in the web app


def make_predictor(model_path: Path, landmarker: Path):
    """Return predict(BGR frame) -> (label, confidence, hands) with label None when no hand is seen."""
    model = joblib.load(model_path)["model"]
    detector = vision.HandLandmarker.create_from_options(
        vision.HandLandmarkerOptions(
            base_options=python.BaseOptions(model_asset_path=str(landmarker)),
            num_hands=HANDS,
            min_hand_detection_confidence=0.3,
        )
    )

    def predict(frame):
        image = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
        result = detector.detect(image)
        vector = features(result)
        if vector is None:
            return None, 0.0, []
        scores = model.predict_proba(vector[None])[0]
        best = scores.argmax()
        return str(model.classes_[best]), float(scores[best]), result.hand_landmarks

    return predict


def make_yolo_predictor(model_path: Path):
    """Same interface for the YOLO word classifier the web app uses. It always answers, even without a hand."""
    from ultralytics import YOLO

    model = YOLO(str(model_path))

    def predict(frame):
        result = model.predict(frame, verbose=False)[0]
        return result.names[result.probs.top1], float(result.probs.top1conf), []

    return predict


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, default=Path("runs/landmark_words/model.joblib"))
    parser.add_argument("--landmarker", type=Path, default=Path("weights/hand_landmarker.task"))
    parser.add_argument("--yolo", action="store_true", help="test the YOLO word classifier instead")
    parser.add_argument("--yolo-model", type=Path, default=Path("runs/classify/sibinet_words/weights/best.pt"))
    parser.add_argument("--camera", type=int, default=0)
    parser.add_argument("--images", type=Path, nargs="+", help="check photos instead of the camera")
    parser.add_argument("--save-dir", type=Path, default=Path("data/webcam_test"))
    args = parser.parse_args()

    predict = make_yolo_predictor(args.yolo_model) if args.yolo else make_predictor(args.model, args.landmarker)
    title = f"Uji {'YOLO' if args.yolo else 'MediaPipe'} SIBI (Q=keluar, S=screenshot)"

    if args.images:
        for path in args.images:
            frame = cv2.imread(str(path))
            if frame is None:
                print(f"{path}: cannot be read")
                continue
            label, confidence, _ = predict(frame)
            print(f"{path}: {f'{label} ({confidence:.0%})' if label else 'no hand detected'}")
        return 0

    capture = cv2.VideoCapture(args.camera)
    if not capture.isOpened():
        raise SystemExit(f"Kamera {args.camera} tidak bisa dibuka")

    history: deque[str | None] = deque(maxlen=WINDOW)
    label, confidence, hands, last_read = None, 0.0, [], 0.0
    accepted: list[str] = []
    armed = None  # label already accepted, not added again until it changes

    while True:
        ok, frame = capture.read()
        if not ok:
            print("Gagal baca frame")
            break
        now = time.perf_counter()
        if now - last_read >= INTERVAL:
            last_read = now
            label, confidence, hands = predict(frame)  # unmirrored, like the training photos
            history.append(label if confidence >= MIN_CONFIDENCE else None)
            votes = Counter(item for item in history if item)
            stable, count = votes.most_common(1)[0] if votes else (None, 0)
            if count >= NEEDED and stable != armed:
                armed = stable
                accepted.append(stable)
                print(f"diterima: {stable}")
            elif count < NEEDED:
                armed = None

        height, width = frame.shape[:2]
        for hand in hands:
            for point in hand:
                cv2.circle(frame, (int(point.x * width), int(point.y * height)), 3, (0, 255, 0), -1)
        frame = cv2.flip(frame, 1)  # mirrored for the person in front of it; text is drawn afterwards
        cv2.rectangle(frame, (0, 0), (width, 100), (24, 20, 14), -1)
        headline = f"{label}  {confidence:.0%}" if label else "Tangan tidak terdeteksi"
        color = (100, 255, 80) if confidence >= MIN_CONFIDENCE else (80, 200, 255)
        cv2.putText(frame, headline, (16, 42), cv2.FONT_HERSHEY_SIMPLEX, 1.0, color, 2, cv2.LINE_AA)
        cv2.putText(frame, "Draf: " + " ".join(accepted[-6:]), (16, 82), cv2.FONT_HERSHEY_SIMPLEX, 0.7,
                    (245, 245, 245), 2, cv2.LINE_AA)
        cv2.imshow(title, frame)

        key = cv2.waitKey(1) & 0xFF
        if key == ord("q"):
            break
        if key == ord("s"):
            args.save_dir.mkdir(parents=True, exist_ok=True)
            path = args.save_dir / f"{'yolo' if args.yolo else 'mediapipe'}_{datetime.now():%Y%m%d_%H%M%S}.jpg"
            cv2.imwrite(str(path), frame)
            print(f"screenshot: {path}")

    capture.release()
    cv2.destroyAllWindows()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
