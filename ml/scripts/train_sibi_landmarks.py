"""Train separate SIBI classifiers for keypoint sequences and landmark rows."""

from __future__ import annotations

import argparse
import csv
import io
import json
import random
import re
import zipfile
from collections import Counter, defaultdict
from pathlib import Path, PurePosixPath

import numpy as np
import torch
from torch import nn
from torch.nn.utils.rnn import pad_sequence, pack_padded_sequence
from torch.utils.data import DataLoader, Dataset, TensorDataset


def stratified_split(labels: list[str], seed: int) -> dict[str, list[int]]:
    by_label: dict[str, list[int]] = defaultdict(list)
    for index, label in enumerate(labels):
        by_label[label].append(index)

    splits = {"train": [], "val": [], "test": []}
    rng = random.Random(seed)
    for label in sorted(by_label):
        indices = by_label[label]
        if len(indices) < 3:
            raise ValueError(f"Class {label!r} has fewer than 3 samples.")
        rng.shuffle(indices)
        test_count = max(1, round(len(indices) * 0.15))
        val_count = max(1, round(len(indices) * 0.15))
        if test_count + val_count >= len(indices):
            raise ValueError(f"Class {label!r} is too small to split.")
        splits["test"].extend(indices[:test_count])
        splits["val"].extend(indices[test_count:test_count + val_count])
        splits["train"].extend(indices[test_count + val_count:])

    for indices in splits.values():
        rng.shuffle(indices)
    return splits


def load_sequence_archive(
    archive_path: Path,
) -> tuple[list[np.ndarray], list[str], list[str], int]:
    grouped: dict[tuple[str, str], list[tuple[int, str]]] = defaultdict(list)
    with zipfile.ZipFile(archive_path) as archive:
        for entry in archive.infolist():
            if entry.is_dir() or not entry.filename.lower().endswith(".npy"):
                continue
            parts = PurePosixPath(entry.filename).parts
            if len(parts) != 4:
                raise ValueError(f"Unexpected keypoint path: {entry.filename}")
            try:
                frame_index = int(PurePosixPath(parts[3]).stem)
            except ValueError as exc:
                raise ValueError(f"Invalid frame filename: {entry.filename}") from exc
            grouped[(parts[1], parts[2])].append((frame_index, entry.filename))

        if not grouped:
            raise ValueError(f"No .npy keypoint frames found in {archive_path}")

        sequences: list[np.ndarray] = []
        labels: list[str] = []
        groups: list[str] = []
        feature_count: int | None = None
        for label, sample_id in sorted(
            grouped, key=lambda item: (item[0], int(item[1]))
        ):
            frames = sorted(grouped[(label, sample_id)])
            frame_indices = [frame_index for frame_index, _ in frames]
            if len(frame_indices) != len(set(frame_indices)):
                raise ValueError(f"Duplicate frame in {label}/{sample_id}")

            values = []
            for _, filename in frames:
                frame = np.load(
                    io.BytesIO(archive.read(filename)), allow_pickle=False
                )
                if frame.ndim != 1:
                    raise ValueError(
                        f"Expected a feature vector in {filename}; got {frame.shape}"
                    )
                if feature_count is None:
                    feature_count = int(frame.shape[0])
                if frame.shape[0] != feature_count:
                    raise ValueError(
                        f"Inconsistent feature count in {filename}: {frame.shape[0]}"
                    )
                if not np.isfinite(frame).all():
                    raise ValueError(f"Non-finite values in {filename}")
                values.append(frame.astype(np.float32, copy=False))

            sequences.append(np.stack(values))
            labels.append(label)
            groups.append(f"{label}/{sample_id}")

    assert feature_count is not None
    return sequences, labels, groups, feature_count


def load_landmark_csv(
    csv_path: Path,
) -> tuple[np.ndarray, list[str], list[str], list[str]]:
    with csv_path.open(encoding="utf-8-sig", newline="") as file:
        reader = csv.DictReader(file)
        fieldnames = reader.fieldnames or []
        feature_names = sorted(
            (name for name in fieldnames if re.fullmatch(r"coord_\d+", name)),
            key=lambda name: int(name.removeprefix("coord_")),
        )
        if not feature_names or "label" not in fieldnames:
            raise ValueError(f"Expected label and coord_N columns in {csv_path}")

        features: list[list[float]] = []
        labels: list[str] = []
        groups: list[str] = []
        for index, row in enumerate(reader):
            if not row.get("label"):
                raise ValueError(f"Missing label in CSV row {index + 2}")
            try:
                vector = [float(row[name]) for name in feature_names]
            except (TypeError, ValueError) as exc:
                raise ValueError(f"Invalid feature value in CSV row {index + 2}") from exc
            if not np.isfinite(vector).all():
                raise ValueError(f"Non-finite feature in CSV row {index + 2}")
            features.append(vector)
            labels.append(row["label"])
            groups.append(f"row-{index}")

    if not features:
        raise ValueError(f"No feature rows found in {csv_path}")
    return np.asarray(features, dtype=np.float32), labels, groups, feature_names


def normalize_sequences(
    sequences: list[np.ndarray], train_indices: list[int]
) -> tuple[np.ndarray, np.ndarray]:
    train_frames = np.concatenate([sequences[index] for index in train_indices])
    mean = train_frames.mean(axis=0, dtype=np.float64).astype(np.float32)
    std = train_frames.std(axis=0, dtype=np.float64).astype(np.float32)
    std[std < 1e-6] = 1.0
    for sequence in sequences:
        sequence -= mean
        sequence /= std
    return mean, std


def normalize_rows(
    features: np.ndarray, train_indices: list[int]
) -> tuple[np.ndarray, np.ndarray]:
    mean = features[train_indices].mean(axis=0, dtype=np.float64).astype(np.float32)
    std = features[train_indices].std(axis=0, dtype=np.float64).astype(np.float32)
    std[std < 1e-6] = 1.0
    features -= mean
    features /= std
    return mean, std


class SequenceDataset(Dataset):
    def __init__(
        self,
        sequences: list[np.ndarray],
        indices: list[int],
        labels: list[int],
    ) -> None:
        self.sequences = sequences
        self.indices = indices
        self.labels = labels

    def __len__(self) -> int:
        return len(self.indices)

    def __getitem__(self, item: int) -> tuple[torch.Tensor, int, int]:
        index = self.indices[item]
        sequence = torch.from_numpy(self.sequences[index])
        return sequence, self.labels[index], len(sequence)


def collate_sequences(
    batch: list[tuple[torch.Tensor, int, int]],
) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
    sequences, labels, lengths = zip(*batch)
    return (
        pad_sequence(sequences, batch_first=True),
        torch.tensor(labels, dtype=torch.long),
        torch.tensor(lengths, dtype=torch.long),
    )


class SequenceClassifier(nn.Module):
    def __init__(self, input_size: int, class_count: int) -> None:
        super().__init__()
        self.gru = nn.GRU(
            input_size=input_size,
            hidden_size=128,
            batch_first=True,
            bidirectional=True,
        )
        self.head = nn.Sequential(
            nn.Linear(256, 128),
            nn.ReLU(),
            nn.Dropout(0.3),
            nn.Linear(128, class_count),
        )

    def forward(self, features: torch.Tensor, lengths: torch.Tensor) -> torch.Tensor:
        packed = pack_padded_sequence(
            features, lengths.cpu(), batch_first=True, enforce_sorted=False
        )
        _, hidden = self.gru(packed)
        return self.head(torch.cat((hidden[-2], hidden[-1]), dim=1))


class LandmarkClassifier(nn.Module):
    def __init__(self, input_size: int, class_count: int) -> None:
        super().__init__()
        self.layers = nn.Sequential(
            nn.Linear(input_size, 128),
            nn.ReLU(),
            nn.Dropout(0.25),
            nn.Linear(128, 64),
            nn.ReLU(),
            nn.Dropout(0.15),
            nn.Linear(64, class_count),
        )

    def forward(self, features: torch.Tensor) -> torch.Tensor:
        return self.layers(features)


def evaluate(
    model: nn.Module, loader: DataLoader, device: torch.device, sequence: bool
) -> tuple[float, dict[str, float]]:
    model.eval()
    loss_fn = nn.CrossEntropyLoss()
    total_loss = 0.0
    total = 0
    correct = 0
    top5_correct = 0
    predictions: list[torch.Tensor] = []
    targets: list[torch.Tensor] = []
    with torch.inference_mode():
        for batch in loader:
            if sequence:
                features, labels, lengths = batch
                logits = model(features.to(device), lengths)
            else:
                features, labels = batch
                logits = model(features.to(device))
            labels = labels.to(device)
            total_loss += float(loss_fn(logits, labels)) * len(labels)
            total += len(labels)
            predicted = logits.argmax(dim=1)
            correct += int((predicted == labels).sum())
            top5 = logits.topk(min(5, logits.shape[1]), dim=1).indices
            top5_correct += int((top5 == labels.unsqueeze(1)).any(dim=1).sum())
            predictions.append(predicted.cpu())
            targets.append(labels.cpu())

    predicted_all = torch.cat(predictions)
    target_all = torch.cat(targets)
    class_count = int(max(int(predicted_all.max()), int(target_all.max()))) + 1
    confusion = torch.zeros((class_count, class_count), dtype=torch.long)
    for actual, predicted in zip(target_all, predicted_all):
        confusion[actual, predicted] += 1
    true_positive = confusion.diag().float()
    precision = true_positive / confusion.sum(dim=0).clamp_min(1)
    recall = true_positive / confusion.sum(dim=1).clamp_min(1)
    f1 = 2 * precision * recall / (precision + recall).clamp_min(1e-12)
    return total_loss / total, {
        "top1": correct / total,
        "top5": top5_correct / total,
        "macro_f1": float(f1.mean()),
    }


def train_model(
    model: nn.Module,
    train_loader: DataLoader,
    val_loader: DataLoader,
    epochs: int,
    patience: int,
    device: torch.device,
    sequence: bool,
    checkpoint_path: Path,
) -> tuple[int, float]:
    optimizer = torch.optim.AdamW(model.parameters(), lr=1e-3, weight_decay=1e-4)
    loss_fn = nn.CrossEntropyLoss()
    best_loss = float("inf")
    best_epoch = 0
    stale_epochs = 0

    for epoch in range(1, epochs + 1):
        model.train()
        train_loss = 0.0
        seen = 0
        for batch in train_loader:
            optimizer.zero_grad(set_to_none=True)
            if sequence:
                features, labels, lengths = batch
                logits = model(features.to(device), lengths)
            else:
                features, labels = batch
                logits = model(features.to(device))
            labels = labels.to(device)
            loss = loss_fn(logits, labels)
            loss.backward()
            optimizer.step()
            train_loss += float(loss.detach()) * len(labels)
            seen += len(labels)

        val_loss, val_metrics = evaluate(model, val_loader, device, sequence)
        print(
            f"epoch {epoch:02d}/{epochs} "
            f"train_loss={train_loss / seen:.4f} "
            f"val_loss={val_loss:.4f} "
            f"val_top1={val_metrics['top1']:.4f}"
        )
        if val_loss < best_loss - 1e-5:
            best_loss = val_loss
            best_epoch = epoch
            stale_epochs = 0
            torch.save(model.state_dict(), checkpoint_path)
        else:
            stale_epochs += 1
            if stale_epochs >= patience:
                print(f"Early stopping after {epoch} epochs.")
                break

    model.load_state_dict(torch.load(checkpoint_path, map_location=device, weights_only=True))
    return best_epoch, best_loss


def split_summary(labels: list[str], splits: dict[str, list[int]]) -> dict[str, dict[str, int]]:
    return {
        split: dict(sorted(Counter(labels[index] for index in indices).items()))
        for split, indices in splits.items()
    }


def run_sequence_training(args: argparse.Namespace, device: torch.device) -> None:
    source = args.sequence_zip
    sequences, source_labels, groups, input_size = load_sequence_archive(source)
    classes = sorted(set(source_labels))
    class_to_index = {name: index for index, name in enumerate(classes)}
    labels = [class_to_index[label] for label in source_labels]
    splits = stratified_split(source_labels, args.seed)
    mean, std = normalize_sequences(sequences, splits["train"])

    run_dir = Path("runs/landmark_models/sibi_20_keypoints").resolve()
    run_dir.mkdir(parents=True, exist_ok=True)
    checkpoint_path = run_dir / "best_state.pt"
    weight_path = Path("weights/sibi_20_keypoints_gru.pt").resolve()
    if weight_path.exists():
        raise FileExistsError(f"Refusing to overwrite trained model: {weight_path}")

    manifest = {
        "source": str(source.resolve()),
        "license": "CC BY-NC 4.0",
        "seed": args.seed,
        "classes": classes,
        "sample_count": len(sequences),
        "split_counts": split_summary(source_labels, splits),
        "groups": {
            split: [groups[index] for index in indices]
            for split, indices in splits.items()
        },
        "feature_count": input_size,
        "sequence_lengths": {
            split: {
                "min": min(len(sequences[index]) for index in indices),
                "max": max(len(sequences[index]) for index in indices),
            }
            for split, indices in splits.items()
        },
        "split_policy": "stratified by class; all frames from one recording stay together",
    }
    (run_dir / "split_manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    def loader(split: str, shuffle: bool) -> DataLoader:
        return DataLoader(
            SequenceDataset(sequences, splits[split], labels),
            batch_size=args.batch_size,
            shuffle=shuffle,
            collate_fn=collate_sequences,
            pin_memory=device.type == "cuda",
        )

    model = SequenceClassifier(input_size, len(classes)).to(device)
    print(
        f"\nSIBI sequence dataset: {len(sequences)} recordings, "
        f"{len(classes)} classes, {input_size} features/frame"
    )
    best_epoch, best_val_loss = train_model(
        model, loader("train", True), loader("val", False),
        args.epochs, args.patience, device, True, checkpoint_path,
    )
    test_loss, metrics = evaluate(model, loader("test", False), device, True)
    weight_path.parent.mkdir(parents=True, exist_ok=True)
    torch.save(
        {
            "state_dict": model.state_dict(),
            "classes": classes,
            "feature_mean": mean,
            "feature_std": std,
            "architecture": "bidirectional_gru",
            "feature_count": input_size,
            "license": "CC BY-NC 4.0",
        },
        weight_path,
    )
    result = {
        "test_loss": test_loss,
        **metrics,
        "best_epoch": best_epoch,
        "best_val_loss": best_val_loss,
        "weight_path": str(weight_path),
        "split_manifest": str(run_dir / "split_manifest.json"),
    }
    (run_dir / "test_metrics.json").write_text(
        json.dumps(result, indent=2), encoding="utf-8"
    )
    print(f"SIBI 20-class test metrics: {json.dumps(result)}")


def run_row_training(args: argparse.Namespace, device: torch.device) -> None:
    source = args.landmark_csv
    features, source_labels, groups, feature_names = load_landmark_csv(source)
    classes = sorted(set(source_labels))
    class_to_index = {name: index for index, name in enumerate(classes)}
    labels = np.asarray([class_to_index[label] for label in source_labels])
    splits = stratified_split(source_labels, args.seed)
    mean, std = normalize_rows(features, splits["train"])

    run_dir = Path("runs/landmark_models/kaggle_sibi_word_landmarks").resolve()
    run_dir.mkdir(parents=True, exist_ok=True)
    checkpoint_path = run_dir / "best_state.pt"
    weight_path = Path("weights/kaggle_sibi_word_landmarks_mlp.pt").resolve()
    if weight_path.exists():
        raise FileExistsError(f"Refusing to overwrite trained model: {weight_path}")

    manifest = {
        "source": str(source.resolve()),
        "license": "CC BY-NC 4.0",
        "seed": args.seed,
        "classes": classes,
        "sample_count": len(source_labels),
        "split_counts": split_summary(source_labels, splits),
        "groups": {
            split: [groups[index] for index in indices]
            for split, indices in splits.items()
        },
        "feature_names": feature_names,
        "split_policy": (
            "stratified by class; source provides no signer/session metadata, "
            "so samples are split by row"
        ),
    }
    (run_dir / "split_manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    def loader(split: str, shuffle: bool) -> DataLoader:
        indices = splits[split]
        dataset = TensorDataset(
            torch.from_numpy(features[indices]),
            torch.from_numpy(labels[indices]).long(),
        )
        return DataLoader(
            dataset,
            batch_size=args.batch_size,
            shuffle=shuffle,
            pin_memory=device.type == "cuda",
        )

    model = LandmarkClassifier(features.shape[1], len(classes)).to(device)
    print(
        f"\nKaggle landmark dataset: {len(source_labels)} rows, "
        f"{len(classes)} classes, {features.shape[1]} features"
    )
    best_epoch, best_val_loss = train_model(
        model, loader("train", True), loader("val", False),
        args.epochs, args.patience, device, False, checkpoint_path,
    )
    test_loss, metrics = evaluate(model, loader("test", False), device, False)
    weight_path.parent.mkdir(parents=True, exist_ok=True)
    torch.save(
        {
            "state_dict": model.state_dict(),
            "classes": classes,
            "feature_mean": mean,
            "feature_std": std,
            "feature_names": feature_names,
            "architecture": "mlp_128_64",
            "license": "CC BY-NC 4.0",
        },
        weight_path,
    )
    result = {
        "test_loss": test_loss,
        **metrics,
        "best_epoch": best_epoch,
        "best_val_loss": best_val_loss,
        "weight_path": str(weight_path),
        "split_manifest": str(run_dir / "split_manifest.json"),
        "limitation": "row-level split; signer/session identifiers are not provided",
    }
    (run_dir / "test_metrics.json").write_text(
        json.dumps(result, indent=2), encoding="utf-8"
    )
    print(f"Kaggle 10-class test metrics: {json.dumps(result)}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", choices=("all", "hf", "kaggle"), default="all")
    parser.add_argument(
        "--sequence-zip",
        type=Path,
        default=Path("data/raw/SIBI_20_Classes_Keypoints.zip"),
    )
    parser.add_argument(
        "--landmark-csv",
        type=Path,
        default=Path(
            "data/raw/Kaggle_SIBI_Word_Landmarks/"
            "Indonesian Sign Language SIBI Word Dataset.csv"
        ),
    )
    parser.add_argument("--epochs", type=int, default=60)
    parser.add_argument("--patience", type=int, default=10)
    parser.add_argument("--batch-size", type=int, default=128)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args(argv)
    if args.epochs < 1 or args.patience < 1 or args.batch_size < 1:
        parser.error("--epochs, --patience, and --batch-size must be positive.")

    if not torch.cuda.is_available():
        raise SystemExit("CUDA is not available; refusing to start CPU training.")
    device = torch.device("cuda:0")
    print(f"GPU: {torch.cuda.get_device_name(0)} | torch {torch.__version__}")
    random.seed(args.seed)
    np.random.seed(args.seed)
    torch.manual_seed(args.seed)
    torch.cuda.manual_seed_all(args.seed)

    if args.dataset in ("all", "hf"):
        run_sequence_training(args, device)
    if args.dataset in ("all", "kaggle"):
        run_row_training(args, device)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
