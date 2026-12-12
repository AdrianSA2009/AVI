"""Tests for grouped source-image splits in the SIBINet word classifier."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from train_sibi_words import prepare_dataset  # noqa: E402


def test_augmentation_variants_stay_in_one_split(tmp_path: Path) -> None:
    source = tmp_path / "source"
    for class_name in ("A", "B"):
        for group in range(5):
            folder = source / class_name
            folder.mkdir(parents=True, exist_ok=True)
            (folder / f"{group}.jpg").write_bytes(b"original")
            (folder / f"{group}__flip.jpg").write_bytes(b"augmentation")

    destination = tmp_path / "prepared"
    manifest = prepare_dataset(source, destination, seed=42)
    assert prepare_dataset(source, destination, seed=42) == manifest

    assert manifest["split_images"] == {"train": 12, "val": 4, "test": 4}
    for class_name in ("A", "B"):
        split_groups = manifest["source_groups"][class_name]
        assert set(split_groups["train"]).isdisjoint(split_groups["val"])
        assert set(split_groups["train"]).isdisjoint(split_groups["test"])
        assert set(split_groups["val"]).isdisjoint(split_groups["test"])
        assert set().union(*map(set, split_groups.values())) == {
            "0", "1", "2", "3", "4"
        }
        for split, groups in split_groups.items():
            files = list((destination / split / class_name).glob("*.jpg"))
            assert len(files) == len(groups) * 2
            assert {path.stem.split("__", maxsplit=1)[0] for path in files} == set(groups)
