"""Train a grouped-split YOLO classifier for SIBINet word images."""

from __future__ import annotations

import argparse
import json
import random
import shutil
from pathlib import Path

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
SPLITS = ("train", "val", "test")


def source_group(image: Path) -> str:
    return image.stem.split("__", maxsplit=1)[0]


def split_image_groups(
    images: list[Path], rng: random.Random
) -> dict[str, list[Path]]:
    grouped: dict[str, list[Path]] = {}
    for image in images:
        grouped.setdefault(source_group(image), []).append(image)

    groups = sorted(grouped)
    if len(groups) < 3:
        raise ValueError(
            f"Need at least 3 source images per class, found {len(groups)}."
        )
    rng.shuffle(groups)

    test_count = max(1, round(len(groups) * 0.2))
    val_count = max(1, round(len(groups) * 0.2))
    if test_count + val_count >= len(groups):
        raise ValueError("Not enough source images to create train/val/test splits.")

    test_groups = set(groups[:test_count])
    val_groups = set(groups[test_count:test_count + val_count])
    split_groups = {
        "train": set(groups) - test_groups - val_groups,
        "val": val_groups,
        "test": test_groups,
    }
    return {
        split: [
            image
            for group in sorted(split_groups[split])
            for image in grouped[group]
        ]
        for split in SPLITS
    }


def prepare_dataset(
    source_dir: Path, dataset_dir: Path, seed: int
) -> dict[str, object]:
    source_dir = source_dir.resolve()
    dataset_dir = dataset_dir.resolve()
    if not source_dir.is_dir():
        raise FileNotFoundError(f"Dataset source not found: {source_dir}")

    classes = sorted(path for path in source_dir.iterdir() if path.is_dir())
    if not classes:
        raise ValueError(f"No class folders found in {source_dir}")

    class_splits: dict[str, dict[str, list[Path]]] = {}
    split_groups: dict[str, dict[str, list[str]]] = {}
    split_counts = {split: 0 for split in SPLITS}

    for class_index, class_dir in enumerate(classes):
        images = sorted(
            image for image in class_dir.iterdir()
            if image.is_file() and image.suffix.lower() in IMAGE_EXTENSIONS
        )
        class_images = split_image_groups(
            images, random.Random(seed + class_index)
        )
        class_splits[class_dir.name] = class_images
        split_groups[class_dir.name] = {}

        for split, split_images in class_images.items():
            groups = sorted({source_group(image) for image in split_images})
            split_groups[class_dir.name][split] = groups
            split_counts[split] += len(split_images)

    manifest = {
        "source": str(source_dir),
        "seed": seed,
        "classes": [path.name for path in classes],
        "split_images": split_counts,
        "source_groups": split_groups,
    }
    manifest_path = dataset_dir.parent / f"{dataset_dir.name}_split.json"
    if dataset_dir.exists() and any(dataset_dir.iterdir()):
        if not manifest_path.is_file():
            raise FileExistsError(
                f"Split directory exists without a manifest: {dataset_dir}"
            )
        existing = json.loads(manifest_path.read_text(encoding="utf-8"))
        if existing != manifest:
            raise ValueError(
                f"Existing split does not match source and seed: {dataset_dir}. "
                "Choose a new --split-dir."
            )
        for class_name, splits in class_splits.items():
            for split, split_images in splits.items():
                target_dir = dataset_dir / split / class_name
                expected = {image.name for image in split_images}
                actual = {
                    image.name for image in target_dir.iterdir() if image.is_file()
                }
                if actual != expected:
                    raise ValueError(f"Prepared files differ from manifest: {target_dir}")
        print(f"Reusing prepared split: {dataset_dir}")
        return manifest

    dataset_dir.mkdir(parents=True, exist_ok=True)
    for split in SPLITS:
        (dataset_dir / split).mkdir()
    for class_name, splits in class_splits.items():
        for split, split_images in splits.items():
            target_dir = dataset_dir / split / class_name
            target_dir.mkdir()
            for image in split_images:
                shutil.copy2(image, target_dir / image.name)

    manifest_path.write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(f"Prepared split: {dataset_dir}")
    print(f"Split manifest: {manifest_path}")
    for split in SPLITS:
        print(f"  {split}: {split_counts[split]} images")
    return manifest


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--source",
        type=Path,
        default=Path("data/raw/SIBINet/SIBI Official Indonesian Sign Language"),
    )
    parser.add_argument(
        "--split-dir", type=Path, default=Path("data/processed/sibinet_words_cls")
    )
    parser.add_argument("--model", default="weights/yolo11n-cls.pt")
    parser.add_argument("--epochs", type=int, default=40)
    parser.add_argument("--batch", type=int, default=32)
    parser.add_argument("--imgsz", type=int, default=224)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--name", default="sibinet_words")
    args = parser.parse_args(argv)

    import torch
    from ultralytics import YOLO

    if not torch.cuda.is_available():
        raise SystemExit("CUDA is not available; refusing to start CPU training.")
    device = "0"
    print(f"GPU: {torch.cuda.get_device_name(0)} | torch {torch.__version__}")

    prepare_dataset(args.source, args.split_dir, args.seed)
    model = YOLO(args.model)
    model.train(
        task="classify",
        data=str(args.split_dir),
        epochs=args.epochs,
        batch=args.batch,
        imgsz=args.imgsz,
        amp=True,
        device=device,
        workers=args.workers,
        seed=args.seed,
        patience=10,
        project=str(Path("runs/classify").resolve()),
        name=args.name,
    )

    best_path = Path(model.trainer.best)
    if not best_path.is_file():
        raise FileNotFoundError(f"Best checkpoint was not created: {best_path}")
    print(f"Best model: {best_path}")

    best_model = YOLO(str(best_path))
    test_metrics = best_model.val(
        data=str(args.split_dir),
        split="test",
        device=device,
        project=str(Path("runs/classify").resolve()),
        name=f"{args.name}_test",
    )
    metrics = {
        "top1": float(test_metrics.top1),
        "top5": float(test_metrics.top5),
        "classes": {str(key): value for key, value in best_model.names.items()},
        "best_model": str(best_path.resolve()),
        "split_manifest": str(
            args.split_dir.parent / f"{args.split_dir.name}_split.json"
        ),
    }
    metrics_path = Path(test_metrics.save_dir) / "test_metrics.json"
    metrics_path.write_text(
        json.dumps(metrics, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(f"Test top-1 accuracy: {metrics['top1']:.4f}")
    print(f"Test top-5 accuracy: {metrics['top5']:.4f}")
    print(f"Test metrics: {metrics_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
