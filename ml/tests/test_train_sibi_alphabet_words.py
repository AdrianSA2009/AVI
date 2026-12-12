"""Tests for preparing a grouped, balanced alphabet-and-word image dataset."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from train_sibi_alphabet_words import (  # noqa: E402
    ALPHABET_CLASSES,
    prepare_combined_dataset,
    validate_prepared_dataset,
)


def test_prepare_combined_dataset_keeps_groups_and_balances_classes(
    tmp_path: Path,
) -> None:
    alphabet_images = tmp_path / "alphabet" / "images"
    alphabet_labels = tmp_path / "alphabet" / "labels"
    alphabet_images.mkdir(parents=True)
    alphabet_labels.mkdir(parents=True)
    alphabet_items = []
    for class_id, label in enumerate(ALPHABET_CLASSES):
        for group_index in range(40):
            name = f"{label}_{group_index:03d}"
            (alphabet_images / f"{name}.jpg").write_bytes(b"image")
            (alphabet_labels / f"{name}.txt").write_text(
                f"{class_id} 0.5 0.5 0.4 0.4\n", encoding="utf-8"
            )
            alphabet_items.append({
                "path": (alphabet_images / f"{name}.jpg").as_posix(),
                "kelas": label,
                "grup": f"alphabet-group-{label}-{group_index}",
            })
    alphabet_manifest = tmp_path / "manifest_detect.json"
    alphabet_manifest.write_text(
        json.dumps(alphabet_items), encoding="utf-8"
    )

    word_dir = tmp_path / "sibinet_words_cls"
    word_classes = ["Sapa"]
    source_groups = {}
    for class_name in word_classes:
        source_groups[class_name] = {}
        for split, count in (("train", 6), ("val", 2), ("test", 2)):
            class_dir = word_dir / split / class_name
            class_dir.mkdir(parents=True)
            groups = []
            for index in range(count):
                group = f"{split}-{index}"
                groups.append(group)
                (class_dir / f"{group}.jpg").write_bytes(b"image")
            source_groups[class_name][split] = groups
    (tmp_path / "sibinet_words_cls_split.json").write_text(
        json.dumps({"source_groups": source_groups}), encoding="utf-8"
    )

    output_dir = tmp_path / "combined"
    manifest = prepare_combined_dataset(
        alphabet_manifest,
        alphabet_images,
        alphabet_labels,
        word_dir,
        output_dir,
        seed=42,
        class_counts={"train": 6, "val": 2, "test": 2},
    )

    assert manifest["class_count"] == 25
    for split in ("train", "val", "test"):
        assert len(manifest["counts_by_split"][split]) == 25
        assert set(manifest["counts_by_split"][split].values()) == {
            manifest["images_per_class"][split]
        }
    alphabet_groups = manifest["alphabet_group_split"]
    assert set(alphabet_groups.values()) == {"train", "val", "test"}
    validated = validate_prepared_dataset(
        output_dir, alphabet_manifest, word_dir
    )
    assert validated["class_count"] == 25
    for split in ("train", "val", "test"):
        for label in ALPHABET_CLASSES:
            assert len(list((output_dir / split / label).glob("*.jpg"))) == (
                manifest["images_per_class"][split]
            )
