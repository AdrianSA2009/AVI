"""Tests for SIBI keypoint archive parsing and landmark data splitting."""

import csv
import io
import sys
import zipfile
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from train_sibi_landmarks import (  # noqa: E402
    load_landmark_csv,
    load_sequence_archive,
    stratified_split,
)


def test_sequence_archive_groups_and_orders_frames(tmp_path: Path) -> None:
    archive_path = tmp_path / "sequences.zip"
    with zipfile.ZipFile(archive_path, "w") as archive:
        for sample in ("0", "1", "2"):
            for frame in (2, 0, 1):
                data = io.BytesIO()
                np.save(data, np.asarray([int(sample), frame], dtype=np.float32))
                archive.writestr(
                    f"DatasetSibiKeypoints/Agar/{sample}/{frame}.npy",
                    data.getvalue(),
                )

    sequences, labels, groups, feature_count = load_sequence_archive(archive_path)

    assert labels == ["Agar", "Agar", "Agar"]
    assert groups == ["Agar/0", "Agar/1", "Agar/2"]
    assert feature_count == 2
    assert sequences[0][:, 1].tolist() == [0, 1, 2]


def test_landmark_csv_orders_features_numerically(tmp_path: Path) -> None:
    csv_path = tmp_path / "landmarks.csv"
    with csv_path.open("w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(file, fieldnames=["label", "coord_10", "coord_2"])
        writer.writeheader()
        writer.writerow({"label": "Halo", "coord_10": "10", "coord_2": "2"})

    features, labels, groups, names = load_landmark_csv(csv_path)

    assert names == ["coord_2", "coord_10"]
    assert features.tolist() == [[2.0, 10.0]]
    assert labels == ["Halo"]
    assert groups == ["row-0"]


def test_stratified_split_assigns_every_sample_once() -> None:
    labels = ["A"] * 20 + ["B"] * 20
    splits = stratified_split(labels, seed=42)
    assignments = [index for indices in splits.values() for index in indices]

    assert sorted(assignments) == list(range(len(labels)))
    assert len(set(assignments)) == len(labels)
    for indices in splits.values():
        assert {labels[index] for index in indices} == {"A", "B"}
