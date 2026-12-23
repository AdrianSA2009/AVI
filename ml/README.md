# ml — Prototipe Translasi Isyarat SIBI ↔ Bahasa Indonesia

Struktur folder:

```
ml/
├── AGENTS.md          # konteks & aturan asisten AI
├── configs/           # config training (yaml): hyperparameter, path dataset
├── data/
│   ├── raw/           # data mentah (video/foto sumber, audio)
│   ├── processed/     # data hasil preprocessing (frame, augmentasi)
│   └── samples/       # sampel gestur baru dari pengguna (menunggu verifikasi Admin)
├── datasets/
│   └── sibi/          # dataset YOLO (train/val/test + dataset.yaml)
├── docs/              # laporan evaluasi, diagram
├── exports/           # model hasil export (ONNX) untuk VPS
├── notebooks/         # eksplorasi data (opsional)
├── runs/              # output training YOLO (runs/detect/...) — tidak di-commit
├── scripts/           # skrip sekali jalan: prepare_data, split, evaluasi
├── src/               # modul Python reusable (inference, preprocessing, tts/stt)
├── tests/             # pytest
└── weights/           # pretrained (.pt) & best.pt — tidak di-commit
```

## Metode evaluasi: 2-Fold Cross-Validation

Dataset dibagi jadi 2 fold seimbang (50/50). Training dijalankan 2 kali, tiap fold bergantian jadi data uji:

| Run | Train | Test |
|-----|-------|------|
| 1 | fold_1 | fold_2 |
| 2 | fold_2 | fold_1 |

Folder split ada di `datasets/sibi/{fold_1,fold_2}/`.

- Data validasi untuk early stopping/tuning diambil dari **train** fold (mis. 10-20%, stratifikas per kelas).
- Hasil akhir = **rata-rata metrik dari 2 run** (akurasi, mAP, precision, recall, F1), plus std dev sebagai penanda kestabilan.
- Keuntungan buat prototipe: semua data pernah jadi uji, cocok bila dataset kecil.

**Aturan anti data leakage (wajib):**
- Fold dibagi berdasarkan **subjek/video sumber**, bukan per-frame — semua frame dari satu video/kamera harus jatuh di satu fold saja.
- Stratifikasi per kelas supaya distribusi gestur seimbang antar fold.

## Pipeline data (2-Fold CV)

```powershell
# 1. unduh dataset ke data/raw/<sumber>/<kelas>/ (lihat docs/datasets.md)
python scripts\inventory.py        # statistik, duplikat, montage audit
python scripts\ingest_detect.py    # Jalur A: gabung sumber ber-box -> 24 huruf
python scripts\make_folds.py --manifest data/processed/manifest_detect.json `
    --out datasets/sibi/folds.json # 2-fold berbasis grup + cek leakage
python scripts\train_yolo.py       # YOLO11n, 2 run, rata-rata +/- std
```

Laporan per langkah: `data/processed/audit/`, `data/processed/dropped.txt`,
`datasets/sibi/folds.report.txt`.

## Klasifikasi kata SIBINet

SIBINet adalah dataset klasifikasi gambar 50 kelas kata, bukan data deteksi
berkotak. Latih classifier terpisah dari model alfabet:

```powershell
python scripts\train_sibi_words.py
```

Script membagi varian augmentasi berdasarkan nama gambar sumber (`__`), sehingga
keluarga gambar yang sama tidak tersebar antara train, validation, dan test.
Data split ada di `data/processed/sibinet_words_cls/`; checkpoint terbaik dan
metrik test top-1/top-5 ada di `runs/classify/`. Backend dan kamera UI saat ini
menggunakan model 50 kelas kata ini melalui endpoint `/api/v1/predict-word`;
huruf alfabet tidak termasuk dalam prediksi tersebut.

## Classifier alfabet + kata

Untuk satu prediksi otomatis tanpa memilih mode, latih ulang classifier gambar
dengan 24 huruf statis dan 50 kelas SIBINet:

```powershell
python scripts\train_sibi_alphabet_words.py
python scripts\realtime_test_combined.py
```

Classifier gabungan dilatih dari gambar alfabet berlabel dan gambar kata;
bobot YOLO deteksi dan model landmark tidak digabung secara langsung. Data
dibatasi seimbang ke 54/18/18 gambar per kelas untuk train/validation/test,
dengan grup alfabet dan variasi augmentasi kata tetap terpisah antar-split.
Model 74 kelas ini hanya untuk eksperimen lokal; backend/UI saat ini memakai
classifier kata 50 kelas di atas. Keduanya bukan penerjemah kalimat.

## Dataset landmark SIBI

Train keypoint sequences dari Hugging Face dan landmark rows dari Kaggle sebagai
dua model terpisah:

```powershell
python scripts\train_sibi_landmarks.py --dataset all
```

GRU sequence memakai split per rekaman; MLP Kaggle memakai split stratified per
baris karena CSV tidak menyediakan ID signer atau sesi. Kedua dataset berlisensi
CC BY-NC 4.0 dan hasil modelnya hanya untuk penggunaan non-komersial. Bobot dan
metrik disimpan di `weights/` dan `runs/landmark_models/`. Model ini belum
terhubung ke webcam atau aplikasi.

## Aturan singkat

- Training lokal di RTX 3070 Laptop (8 GB VRAM), device `cuda:0`, AMP aktif.
- Cek GPU di awal tiap script training: `torch.cuda.is_available()` + `get_device_name(0)`.
- Jangan menimpa PyTorch CUDA: verifikasi `torch.__version__` berakhiran `+cu128`.
- OOM → turunkan `batch`/`imgsz` dulu, baru ganti varian model (n → s).
- Dataset & weight tidak di-commit (lihat `.gitignore` root).
