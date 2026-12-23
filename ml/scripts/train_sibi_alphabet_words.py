"""Train one image classifier for static SIBI letters and SIBINet words."""

from __future__ import annotations

import argparse
import json
import random
import shutil
from collections import Counter, defaultdict
from pathlib import Path

ALPHABET_CLASSES = tuple("ABCDEFGHI" + "KLMNOPQRSTUVWXY")
SPLITS = ("train", "val", "test")
SPLIT_RATIOS = {"train": 0.7, "val": 0.15, "test": 0.15}
DEFAULT_CLASS_COUNTS = {"train": 54, "val": 18, "test": 18}


def assign_group_splits(
    items: list[dict[str, str]], seed: int
) -> dict[str, str]:
    group_counts: dict[str, Counter[str]] = defaultdict(Counter)
    class_totals: Counter[str] = Counter()
    for item in items:
        group_counts[item["grup"]][item["kelas"]] += 1
        class_totals[item["kelas"]] += 1

    groups = list(group_counts)
    random.Random(seed).shuffle(groups)
    groups.sort(key=lambda group: -sum(group_counts[group].values()))

    assigned: dict[str, str] = {}
    counts = {split: Counter() for split in SPLITS}
    targets = {
        split: {
            label: total * SPLIT_RATIOS[split]
            for label, total in class_totals.items()
        }
        for split in SPLITS
    }

    for group in groups:
        scores: list[tuple[float, str]] = []
        for candidate in SPLITS:
            score = 0.0
            for split in SPLITS:
                for label in class_totals:
                    projected = counts[split][label]
                    if split == candidate:
                        projected += group_counts[group][label]
                    target = targets[split][label]
                    score += ((projected - target) / max(target, 1.0)) ** 2
            scores.append((score, candidate))
        chosen = min(scores)[1]
        assigned[group] = chosen
        counts[chosen].update(group_counts[group])

    return assigned


def _read_alphabet_items(
    manifest_path: Path, image_dir: Path, label_dir: Path
) -> list[dict[str, str]]:
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    class_to_id = {name: index for index, name in enumerate(ALPHABET_CLASSES)}
    items: list[dict[str, str]] = []
    for record in manifest:
        label = record["kelas"]
        if not label:
            continue
        if label not in class_to_id:
            raise ValueError(f"Unexpected alphabet class in manifest: {label}")
        source_image = image_dir / Path(record["path"]).name
        label_path = label_dir / f"{source_image.stem}.txt"
        if not source_image.is_file() or not label_path.is_file():
            raise FileNotFoundError(f"Missing alphabet image or label: {source_image}")
        lines = [
            line.split()
            for line in label_path.read_text(encoding="utf-8").splitlines()
            if line.strip()
        ]
        if not lines:
            continue
        class_ids = {int(line[0]) for line in lines}
        expected_id = class_to_id[label]
        if class_ids != {expected_id}:
            raise ValueError(
                f"Label does not match manifest for {source_image}: {class_ids}"
            )
        group = record["grup"]
        if not group:
            raise ValueError(f"Missing duplicate group for {source_image}")
        items.append({
            "path": str(source_image),
            "kelas": label,
            "grup": group,
        })

    if not items:
        raise ValueError(f"No labeled alphabet images found in {manifest_path}")
    return items


def _check_word_groups(
    word_dir: Path, word_manifest_path: Path
) -> tuple[list[str], dict[str, dict[str, list[Path]]]]:
    metadata = json.loads(word_manifest_path.read_text(encoding="utf-8"))
    classes = sorted(path.name for path in (word_dir / "train").iterdir()
                     if path.is_dir())
    if not classes:
        raise ValueError(f"No word class folders found in {word_dir / 'train'}")

    files_by_split: dict[str, dict[str, list[Path]]] = {
        split: {} for split in SPLITS
    }
    source_groups = metadata.get("source_groups", {})
    for class_name in classes:
        if class_name not in source_groups:
            raise ValueError(f"Word split metadata is missing class {class_name}")
        split_groups = source_groups[class_name]
        sets = {split: set(split_groups[split]) for split in SPLITS}
        for left_index, left in enumerate(SPLITS):
            for right in SPLITS[left_index + 1:]:
                if sets[left] & sets[right]:
                    raise ValueError(
                        f"Word source groups leak between {left} and {right}: "
                        f"{class_name}"
                    )

        for split in SPLITS:
            class_dir = word_dir / split / class_name
            paths = sorted(
                path for path in class_dir.iterdir()
                if path.is_file() and path.suffix.lower() in {".jpg", ".jpeg", ".png"}
            )
            actual_groups = {
                path.stem.split("__", maxsplit=1)[0] for path in paths
            }
            if actual_groups != sets[split]:
                raise ValueError(
                    f"Word files do not match split metadata: {class_dir}"
                )
            files_by_split[split][class_name] = paths
    return classes, files_by_split


def prepare_combined_dataset(
    alphabet_manifest: Path,
    alphabet_images: Path,
    alphabet_labels: Path,
    word_dir: Path,
    output_dir: Path,
    seed: int = 42,
    class_counts: dict[str, int] | None = None,
) -> dict[str, object]:
    class_counts = class_counts or DEFAULT_CLASS_COUNTS
    if set(class_counts) != set(SPLITS) or any(
        count < 1 for count in class_counts.values()
    ):
        raise ValueError("class_counts must provide positive counts for each split.")
    if not alphabet_manifest.is_file():
        raise FileNotFoundError(f"Alphabet manifest not found: {alphabet_manifest}")
    if not word_dir.is_dir():
        raise FileNotFoundError(f"Prepared SIBINet split not found: {word_dir}")
    word_manifest = word_dir.parent / f"{word_dir.name}_split.json"
    if not word_manifest.is_file():
        raise FileNotFoundError(f"Word split manifest not found: {word_manifest}")
    if output_dir.exists() and any(output_dir.iterdir()):
        raise FileExistsError(f"Output directory is not empty: {output_dir}")

    alphabet_items = _read_alphabet_items(
        alphabet_manifest, alphabet_images, alphabet_labels
    )
    word_classes, word_files = _check_word_groups(word_dir, word_manifest)
    overlap = set(ALPHABET_CLASSES) & set(word_classes)
    if overlap:
        raise ValueError(f"Alphabet and word labels overlap: {sorted(overlap)}")

    group_split = assign_group_splits(alphabet_items, seed)
    candidates: dict[str, dict[str, list[dict[str, str]]]] = {
        split: defaultdict(list) for split in SPLITS
    }
    for item in alphabet_items:
        candidates[group_split[item["grup"]]][item["kelas"]].append(item)

    for split in SPLITS:
        for class_name in ALPHABET_CLASSES:
            available = candidates[split][class_name]
            needed = class_counts[split]
            if len(available) < needed:
                raise ValueError(
                    f"Not enough grouped alphabet images for {class_name}/{split}: "
                    f"need {needed}, have {len(available)}"
                )
        for class_name in word_classes:
            available = word_files[split][class_name]
            needed = class_counts[split]
            if len(available) < needed:
                raise ValueError(
                    f"Not enough word images for {class_name}/{split}: "
                    f"need {needed}, have {len(available)}"
                )

    if output_dir.exists() and not output_dir.is_dir():
        raise NotADirectoryError(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    rng = random.Random(seed)
    selected_groups: dict[str, dict[str, list[str]]] = {
        split: {} for split in SPLITS
    }
    counts_by_split: dict[str, dict[str, int]] = {
        split: {} for split in SPLITS
    }

    for split in SPLITS:
        split_root = output_dir / split
        for class_name in (*ALPHABET_CLASSES, *word_classes):
            (split_root / class_name).mkdir(parents=True, exist_ok=True)

        for class_name in ALPHABET_CLASSES:
            available = candidates[split][class_name]
            chosen = rng.sample(available, class_counts[split])
            selected_groups[split][class_name] = sorted(
                {item["grup"] for item in chosen}
            )
            target_dir = split_root / class_name
            for index, item in enumerate(chosen):
                source = Path(item["path"])
                shutil.copy2(
                    source,
                    target_dir / f"alphabet_{index:05d}{source.suffix.lower()}",
                )
            counts_by_split[split][class_name] = len(chosen)

        for class_name in word_classes:
            available = word_files[split][class_name]
            chosen = rng.sample(available, class_counts[split])
            selected_groups[split][class_name] = sorted({
                path.stem.split("__", maxsplit=1)[0] for path in chosen
            })
            target_dir = split_root / class_name
            for path in chosen:
                shutil.copy2(path, target_dir / f"word_{path.name}")
            counts_by_split[split][class_name] = len(chosen)

    manifest = {
        "alphabet_source": str(alphabet_manifest.resolve()),
        "word_source": str(word_manifest.resolve()),
        "seed": seed,
        "classes": [*ALPHABET_CLASSES, *word_classes],
        "class_count": len(ALPHABET_CLASSES) + len(word_classes),
        "images_per_class": class_counts,
        "counts_by_split": counts_by_split,
        "alphabet_group_split": group_split,
        "selected_source_groups": selected_groups,
    }
    split_manifest = output_dir.parent / f"{output_dir.name}_split.json"
    split_manifest.write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(
        f"Prepared {manifest['class_count']} classes in {output_dir}; "
        f"{class_counts} images per class by split."
    )
    print(f"Split manifest: {split_manifest}")
    return manifest


def validate_prepared_dataset(
    output_dir: Path, alphabet_manifest: Path, word_dir: Path
) -> dict[str, object]:
    split_manifest = output_dir.parent / f"{output_dir.name}_split.json"
    if not output_dir.is_dir() or not split_manifest.is_file():
        raise FileNotFoundError(
            f"Prepared dataset or split manifest is missing: {output_dir}"
        )
    manifest = json.loads(split_manifest.read_text(encoding="utf-8"))
    classes = manifest.get("classes")
    if (
        not isinstance(classes, list)
        or classes[:len(ALPHABET_CLASSES)] != list(ALPHABET_CLASSES)
        or len(classes) <= len(ALPHABET_CLASSES)
        or len(set(classes)) != len(classes)
        or manifest.get("class_count") != len(classes)
    ):
        raise ValueError(f"Invalid class list in split manifest: {split_manifest}")
    if manifest.get("alphabet_source") != str(alphabet_manifest.resolve()):
        raise ValueError("Prepared dataset uses a different alphabet manifest.")
    expected_word_manifest = word_dir.parent / f"{word_dir.name}_split.json"
    if manifest.get("word_source") != str(expected_word_manifest.resolve()):
        raise ValueError("Prepared dataset uses a different word split.")

    image_counts = manifest.get("images_per_class")
    counts_by_split = manifest.get("counts_by_split")
    selected_groups = manifest.get("selected_source_groups")
    if (
        not isinstance(image_counts, dict)
        or set(image_counts) != set(SPLITS)
        or not isinstance(counts_by_split, dict)
        or not isinstance(selected_groups, dict)
    ):
        raise ValueError(f"Incomplete split metadata: {split_manifest}")

    for split in SPLITS:
        expected_count = image_counts[split]
        split_root = output_dir / split
        if not split_root.is_dir():
            raise FileNotFoundError(f"Missing prepared split: {split_root}")
        actual_classes = {path.name for path in split_root.iterdir() if path.is_dir()}
        if actual_classes != set(classes):
            raise ValueError(f"Prepared class folders do not match in {split_root}")
        if set(counts_by_split.get(split, {})) != set(classes):
            raise ValueError(f"Incomplete class counts in split manifest: {split}")
        if set(selected_groups.get(split, {})) != set(classes):
            raise ValueError(f"Incomplete source groups in split manifest: {split}")
        for class_name in classes:
            class_dir = split_root / class_name
            files = [
                path for path in class_dir.iterdir()
                if path.is_file() and path.suffix.lower() in {".jpg", ".jpeg", ".png"}
            ]
            if (
                len(files) != expected_count
                or counts_by_split[split][class_name] != expected_count
            ):
                raise ValueError(f"Unexpected image count in {class_dir}")

    for class_name in classes:
        groups = [
            set(selected_groups[split][class_name]) for split in SPLITS
        ]
        if any(
            groups[left] & groups[right]
            for left in range(3)
            for right in range(left + 1, 3)
        ):
            raise ValueError(f"Source groups overlap across splits for {class_name}")
    alphabet_group_split = manifest.get("alphabet_group_split", {})
    for split in SPLITS:
        for class_name in ALPHABET_CLASSES:
            for group in selected_groups[split][class_name]:
                if alphabet_group_split.get(group) != split:
                    raise ValueError(
                        f"Alphabet source group has an inconsistent split: {group}"
                    )
    return manifest


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--alphabet-manifest", type=Path,
                        default=Path("data/processed/manifest_detect.json"))
    parser.add_argument("--alphabet-images", type=Path,
                        default=Path("data/processed/detect/images"))
    parser.add_argument("--alphabet-labels", type=Path,
                        default=Path("data/processed/detect/labels"))
    parser.add_argument("--word-dir", type=Path,
                        default=Path("data/processed/sibinet_words_cls"))
    parser.add_argument("--dataset-dir", type=Path,
                        default=Path("data/processed/sibi_alphabet_words_cls"))
    parser.add_argument("--model", default="weights/yolo11n-cls.pt")
    parser.add_argument("--run-name", default="sibi_alphabet_words_74")
    parser.add_argument("--epochs", type=int, default=50)
    parser.add_argument("--batch", type=int, default=32)
    parser.add_argument("--imgsz", type=int, default=224)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--prepare-only", action="store_true")
    args = parser.parse_args(argv)
    if args.epochs < 1 or args.batch < 1 or args.imgsz < 1:
        parser.error("--epochs, --batch, and --imgsz must be positive.")
    if Path(args.run_name).name != args.run_name:
        parser.error("--run-name must be a simple folder/file name.")

    if args.prepare_only:
        prepare_combined_dataset(
            args.alphabet_manifest,
            args.alphabet_images,
            args.alphabet_labels,
            args.word_dir,
            args.dataset_dir,
            seed=args.seed,
        )
        return 0
    if args.dataset_dir.exists():
        prepared = validate_prepared_dataset(
            args.dataset_dir, args.alphabet_manifest, args.word_dir
        )
        if prepared["class_count"] != 74 or len(prepared["classes"][24:]) != 50:
            raise ValueError("Training requires 24 alphabet and 50 word classes.")
    else:
        prepare_combined_dataset(
            args.alphabet_manifest,
            args.alphabet_images,
            args.alphabet_labels,
            args.word_dir,
            args.dataset_dir,
            seed=args.seed,
        )

    import torch
    from ultralytics import YOLO

    if not torch.cuda.is_available():
        raise SystemExit("CUDA is not available; refusing to start CPU training.")
    best_output = Path("runs/classify") / args.run_name / "weights" / "best.pt"
    final_weight = Path("weights") / f"{args.run_name}.pt"
    if best_output.exists() or final_weight.exists():
        raise FileExistsError(
            f"Training output already exists: {best_output} or {final_weight}"
        )

    print(f"GPU: {torch.cuda.get_device_name(0)} | torch {torch.__version__}")
    model = YOLO(args.model)
    model.train(
        task="classify",
        data=str(args.dataset_dir),
        epochs=args.epochs,
        batch=args.batch,
        imgsz=args.imgsz,
        amp=True,
        device="0",
        workers=args.workers,
        seed=args.seed,
        patience=10,
        fliplr=0.0,
        flipud=0.0,
        project=str(Path("runs/classify").resolve()),
        name=args.run_name,
    )

    best_path = Path(model.trainer.best)
    if not best_path.is_file():
        raise FileNotFoundError(f"Best checkpoint was not created: {best_path}")
    best_model = YOLO(str(best_path))
    test_metrics = best_model.val(
        data=str(args.dataset_dir),
        split="test",
        device="0",
        project=str(Path("runs/classify").resolve()),
        name=f"{args.run_name}_test",
    )
    final_weight.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(best_path, final_weight)
    result = {
        "top1": float(test_metrics.top1),
        "top5": float(test_metrics.top5),
        "classes": {str(key): value for key, value in best_model.names.items()},
        "best_model": str(final_weight.resolve()),
        "dataset_split": str(
            args.dataset_dir.parent / f"{args.dataset_dir.name}_split.json"
        ),
        "alphabet_classes": list(ALPHABET_CLASSES),
        "word_classes": sorted(
            path.name for path in (args.dataset_dir / "train").iterdir()
            if path.is_dir() and path.name not in ALPHABET_CLASSES
        ),
    }
    metrics_path = Path(test_metrics.save_dir) / "test_metrics.json"
    metrics_path.write_text(
        json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(f"Combined test metrics: {json.dumps(result, ensure_ascii=False)}")
    print(f"Model: {final_weight}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
