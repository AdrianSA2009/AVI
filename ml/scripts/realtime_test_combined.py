"""Run the combined SIBI letter-and-word image classifier on a webcam."""

from __future__ import annotations

import argparse
import time
from collections import Counter, deque
from datetime import datetime
from pathlib import Path

import cv2
from ultralytics import YOLO


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--camera", type=int, default=0)
    parser.add_argument("--model", type=Path,
                        default=Path("weights/sibi_alphabet_words_74.pt"))
    parser.add_argument("--conf", type=float, default=0.4)
    parser.add_argument("--smooth", type=int, default=5)
    parser.add_argument("--save-dir", type=Path, default=Path("data/webcam_test"))
    args = parser.parse_args()
    if not 0.0 <= args.conf <= 1.0 or args.smooth < 1:
        parser.error("--conf must be between 0 and 1 and --smooth must be positive.")
    if not args.model.is_file():
        raise SystemExit(f"Classifier not found: {args.model}")

    model = YOLO(str(args.model))
    if model.task != "classify":
        raise ValueError(f"Expected a classification model, got task={model.task}")
    print(f"Loaded {len(model.names)} classes from {args.model}")

    cap = cv2.VideoCapture(args.camera)
    if not cap.isOpened():
        raise SystemExit(f"Camera {args.camera} cannot be opened")

    history: deque[tuple[str, float] | None] = deque(maxlen=args.smooth)
    fps = 0.0
    print("Press Q to quit; S to save a screenshot.")
    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                print("Failed to read camera frame")
                break

            started = time.perf_counter()
            result = model.predict(frame, imgsz=224, verbose=False)[0]
            if result.probs is None:
                raise RuntimeError("Classification model returned no probabilities")
            class_id = int(result.probs.top1)
            confidence = float(result.probs.top1conf)
            label = str(model.names[class_id])
            history.append(
                (label, confidence) if confidence >= args.conf else None
            )

            votes = Counter(value[0] for value in history if value is not None)
            stable, vote_count = votes.most_common(1)[0] if votes else ("", 0)
            stable_confidence = (
                sum(
                    value[1] for value in history
                    if value is not None and value[0] == stable
                ) / vote_count
                if vote_count
                else 0.0
            )
            recognized = (
                bool(votes)
                and vote_count >= max(1, len(history) // 2 + 1)
                and stable_confidence >= args.conf
            )
            elapsed = time.perf_counter() - started
            fps = 0.9 * fps + 0.1 * (1.0 / elapsed if elapsed else 0.0)

            overlay = frame.copy()
            cv2.rectangle(overlay, (0, 0), (frame.shape[1], 92), (14, 20, 24), -1)
            cv2.addWeighted(overlay, 0.82, frame, 0.18, 0, frame)
            headline = f"SIBI: {stable}" if recognized else "SIBI: belum yakin"
            color = (80, 255, 100) if recognized else (80, 190, 255)
            cv2.putText(frame, headline, (16, 40), cv2.FONT_HERSHEY_SIMPLEX,
                        0.95, color, 3, cv2.LINE_AA)
            cv2.putText(
                frame,
                f"Kandidat: {label} {confidence:.0%}   FPS: {fps:.1f}",
                (18, 73),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.62,
                (245, 245, 245),
                2,
                cv2.LINE_AA,
            )
            cv2.imshow("SIBI Alphabet + Words (Q=quit, S=screenshot)", frame)
            key = cv2.waitKey(1) & 0xFF
            if key == ord("q"):
                break
            if key == ord("s"):
                args.save_dir.mkdir(parents=True, exist_ok=True)
                filename = datetime.now().strftime("%Y%m%d_%H%M%S_%f") + ".jpg"
                path = args.save_dir / filename
                if not cv2.imwrite(str(path), frame):
                    raise OSError(f"Could not save screenshot: {path}")
                print(f"Saved screenshot: {path}")
    finally:
        cap.release()
        cv2.destroyAllWindows()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
