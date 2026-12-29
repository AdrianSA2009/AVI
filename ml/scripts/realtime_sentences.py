"""Try the sentence-video classifier (train_sentence_sequences.py).

It only knows 10 sentences from one signer and was right for 13 of 70 held-out takes,
so expect wrong answers. It always answers with one of the 10, whatever is signed.

Run from ml/:
    .venv\\Scripts\\python.exe scripts\\realtime_sentences.py
        webcam: SPACE starts and stops a recording, Q quits
    .venv\\Scripts\\python.exe scripts\\realtime_sentences.py --videos clip.mp4
        note: the dataset videos were all used for training, so they prove nothing about accuracy
"""

from __future__ import annotations

import argparse
from pathlib import Path

import cv2
import joblib
import mediapipe as mp
from mediapipe.tasks import python
from mediapipe.tasks.python import vision

from train_sentence_sequences import NearestByDtw, resample  # noqa: F401  (needed to load a DTW model)
from train_word_landmarks import HANDS, features


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, default=Path("runs/landmark_sentences/model.joblib"))
    parser.add_argument("--landmarker", type=Path, default=Path("weights/hand_landmarker.task"))
    parser.add_argument("--camera", type=int, default=0)
    parser.add_argument("--videos", type=Path, nargs="+", help="classify video files instead of the camera")
    args = parser.parse_args()

    model = joblib.load(args.model)["model"]
    detector = vision.HandLandmarker.create_from_options(
        vision.HandLandmarkerOptions(
            base_options=python.BaseOptions(model_asset_path=str(args.landmarker)),
            num_hands=HANDS,
            min_hand_detection_confidence=0.3,
        )
    )

    def read(frame):
        image = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
        return features(detector.detect(image))

    def classify(frames) -> str:
        sequence = resample(frames)
        if sequence is None:
            return "Tangan tidak terdeteksi"
        return f"Kalimat {model.predict(sequence.reshape(1, -1))[0]}"

    if args.videos:
        for path in args.videos:
            capture = cv2.VideoCapture(str(path))
            frames = []
            while (read_result := capture.read())[0]:
                frames.append(read(read_result[1]))
            capture.release()
            print(f"{path.name}: {classify(frames) if frames else 'cannot be read'}")
        return 0

    capture = cv2.VideoCapture(args.camera)
    if not capture.isOpened():
        raise SystemExit(f"Kamera {args.camera} tidak bisa dibuka")

    recording, frames, answer = False, [], "SPASI untuk mulai merekam"
    while True:
        ok, frame = capture.read()
        if not ok:
            print("Gagal baca frame")
            break
        # the training videos are square
        height, width = frame.shape[:2]
        side = min(height, width)
        frame = frame[(height - side) // 2 : (height + side) // 2, (width - side) // 2 : (width + side) // 2].copy()
        if recording:
            frames.append(frame)  # landmarks are read afterwards, so recording keeps the camera's frame rate

        view = cv2.flip(frame, 1)
        cv2.rectangle(view, (0, 0), (side, 60), (24, 20, 14), -1)
        text = f"MEREKAM {len(frames)}  (SPASI = selesai)" if recording else answer
        cv2.putText(view, text, (12, 40), cv2.FONT_HERSHEY_SIMPLEX, 0.7,
                    (80, 80, 255) if recording else (100, 255, 80), 2, cv2.LINE_AA)
        cv2.imshow("Uji kalimat SIBI (SPASI=rekam, Q=keluar)", view)

        key = cv2.waitKey(1) & 0xFF
        if key == ord("q"):
            break
        if key == ord(" "):
            if recording and frames:
                recording = False
                answer = classify([read(item) for item in frames])
                print(answer)
            else:
                recording, frames = True, []

    capture.release()
    cv2.destroyAllWindows()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
