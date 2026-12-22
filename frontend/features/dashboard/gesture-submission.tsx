"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Alert, Badge, Button, Checkbox, FileInput, Grid, Group, Paper, Select, Stack, Text, Textarea, TextInput, Title } from "@mantine/core";
import { Camera, Upload } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { AuthImage } from "@/components/auth-image";
import {
  GestureError,
  categoryLabel,
  categoryOptions,
  mySubmissions,
  submitGesture,
  withdrawSubmission,
  type GestureCategory,
  type Submission,
  type SubmissionStatus,
} from "@/services/gestures";

const MAX_BYTES = 5 * 1024 * 1024;
const statusBadge: Record<SubmissionStatus, { label: string; color: string }> = {
  pending: { label: "Menunggu", color: "orange" },
  approved: { label: "Disetujui", color: "evergreen" },
  rejected: { label: "Ditolak", color: "red" },
};

/** A still from the webcam, handed over as a file like any other photo. */
function CameraCapture({ onCapture, onClose }: { onCapture: (file: File) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState(() => (navigator.mediaDevices ? "" : "Browser ini tidak mendukung kamera. Pilih berkas."));

  useEffect(() => {
    let stream: MediaStream | null = null;
    let active = true;
    navigator.mediaDevices
      ?.getUserMedia({ video: { width: 1280, height: 720 } })
      .then((media) => {
        if (!active) return media.getTracks().forEach((track) => track.stop());
        stream = media;
        if (videoRef.current) videoRef.current.srcObject = media;
      })
      .catch(() => active && setError("Kamera tidak dapat dibuka. Izinkan akses kamera atau pilih berkas."));
    return () => {
      active = false;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const capture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    canvas.toBlob((blob) => blob && onCapture(new File([blob], "kamera.jpg", { type: "image/jpeg" })), "image/jpeg", 0.92);
  };

  return (
    <Paper p="sm" radius="md" withBorder>
      <Stack gap="sm">
        {error ? <Text c="red.8" size="sm" role="alert">{error}</Text> : <video ref={videoRef} autoPlay playsInline muted aria-label="Pratinjau kamera" style={{ width: "100%", borderRadius: 8, background: "#073b34" }} />}
        <Group gap="sm">
          <Button type="button" onClick={capture} disabled={Boolean(error)}>Ambil foto</Button>
          <Button type="button" variant="default" onClick={onClose}>Tutup kamera</Button>
        </Group>
      </Stack>
    </Paper>
  );
}

export function SignGestureSubmission() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [meaning, setMeaning] = useState("");
  const [category, setCategory] = useState<GestureCategory | null>("kata");
  const [note, setNote] = useState("");
  const [consent, setConsent] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [items, setItems] = useState<Submission[] | null>(null);
  const [listError, setListError] = useState("");

  const refresh = useCallback(() => {
    mySubmissions().then((list) => { setItems(list); setListError(""); }).catch((cause: Error) => setListError(cause.message));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the object URL only exists after rendering
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const choose = (next: File | null) => {
    setError("");
    setNotice("");
    if (next && next.size > MAX_BYTES) {
      setFile(null);
      setPreview(null);
      setError("Ukuran foto maksimal 5 MB.");
      return;
    }
    setFile(next);
    if (!next) setPreview(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!file || !category || sending) return;
    setSending(true);
    setError("");
    setNotice("");
    try {
      await submitGesture({ file, fileName: file.name, meaning: meaning.trim(), category, note: note.trim(), consent });
      setFile(null);
      setPreview(null);
      setMeaning("");
      setNote("");
      setConsent(false);
      setNotice("Terkirim. Admin akan memeriksa kiriman Anda.");
      refresh();
    } catch (cause) {
      setError(cause instanceof GestureError ? cause.message : "Pengiriman gagal. Coba lagi.");
    } finally {
      setSending(false);
    }
  };

  const withdraw = async (id: number) => {
    try {
      await withdrawSubmission(id);
      refresh();
    } catch (cause) {
      setListError(cause instanceof Error ? cause.message : "Kiriman tidak dapat ditarik.");
      refresh();
    }
  };

  const ready = Boolean(file && meaning.trim() && category && consent);

  return (
    <AppShell role="sign" active="/dashboard/sign-language/sample">
      <Stack className="dashboard-page sign-upload-page" gap="lg">
        <Grid className="sign-upload-grid" gap="lg" align="start">
          <Grid.Col span={{ base: 12, lg: 8 }}>
            <Stack className="sign-upload-main" component="form" method="post" aria-labelledby="upload-title" gap="md" onSubmit={submit}>
              <Title order={1} size="h2" id="upload-title">Kirim gestur baru</Title>
              <Text className="upload-intro" size="md">Lampirkan foto gestur yang belum dikenali. Admin akan memeriksanya sebelum masuk ke pustaka.</Text>
              <Alert color="blue" variant="light" title="Tentang pustaka">
                Foto yang disetujui disimpan sebagai sampel di pustaka dan dapat dipakai untuk melatih model berikutnya. Model tidak berubah otomatis.
              </Alert>
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview} alt="Foto gestur yang dipilih" style={{ maxWidth: "100%", maxHeight: 320, objectFit: "contain", borderRadius: 12, background: "#073b34" }} />
              ) : (
                <Paper className="upload-preview" p="lg" radius="md" withBorder>
                  <Stack align="center" gap="sm">
                    <Text c="white" fw={600} size="md">Belum ada foto</Text>
                    <Text c="teal.0" size="sm" ta="center">Gunakan foto yang jelas dengan pencahayaan cukup. JPEG, PNG, atau WebP, maksimal 5 MB.</Text>
                  </Stack>
                </Paper>
              )}
              <FileInput
                label="Pilih berkas"
                placeholder="Foto gestur"
                leftSection={<Upload size={16} aria-hidden="true" />}
                accept="image/jpeg,image/png,image/webp"
                value={file}
                onChange={choose}
                clearable
                size="md"
              />
              <Group className="upload-actions" gap="sm">
                <Button variant="outline" size="md" type="button" leftSection={<Camera size={16} aria-hidden="true" />} onClick={() => setCameraOpen((open) => !open)}>
                  {cameraOpen ? "Tutup kamera" : "Ambil dari kamera"}
                </Button>
              </Group>
              {cameraOpen && <CameraCapture onCapture={(captured) => { choose(captured); setCameraOpen(false); }} onClose={() => setCameraOpen(false)} />}
              <TextInput id="gesture-meaning" label="Arti gestur" placeholder="Contoh: terima kasih" value={meaning} onChange={(event) => setMeaning(event.currentTarget.value)} maxLength={100} required withAsterisk={false} size="md" />
              <Select id="gesture-category" label="Kategori" data={categoryOptions} value={category} onChange={(value) => setCategory(value as GestureCategory | null)} allowDeselect={false} size="md" />
              <Textarea id="gesture-description" label="Catatan untuk admin (opsional)" placeholder="Deskripsi posisi tangan" value={note} onChange={(event) => setNote(event.currentTarget.value)} maxLength={500} minRows={3} maxRows={3} size="md" />
              <Checkbox
                checked={consent}
                onChange={(event) => setConsent(event.currentTarget.checked)}
                label="Saya berhak atas foto ini, dan setuju fotonya diperiksa admin serta dipakai untuk melatih model. Foto yang tampak wajah atau data pribadi sebaiknya tidak dikirim."
              />
              {error && <Alert color="red" variant="light" role="alert">{error}</Alert>}
              {notice && <Alert color="evergreen" variant="light" role="status">{notice}</Alert>}
              <Group className="upload-submit-actions" justify="flex-end">
                <Button component={Link} variant="default" size="md" href="/dashboard/sign-language">Batal</Button>
                <Button type="submit" size="md" loading={sending} disabled={!ready}>Kirim ke admin</Button>
              </Group>
            </Stack>
          </Grid.Col>
          <Grid.Col span={{ base: 12, lg: 4 }}>
            <Paper className="my-submissions" component="aside" aria-labelledby="my-submissions-title" p="md" radius="md" withBorder>
              <Stack gap="sm">
                <Title order={2} size="h4" c="#073b34" id="my-submissions-title">Kiriman saya</Title>
                {listError && <Text c="red.8" size="sm" role="alert">{listError}</Text>}
                {items === null && !listError && <Text c="dimmed" size="sm" role="status">Memuat…</Text>}
                {items?.length === 0 && <Text c="dimmed" size="sm">Belum ada kiriman.</Text>}
                {items?.map((item) => (
                  <Stack key={item.id} gap={6} className="my-submission-row">
                    <AuthImage path={item.image_url} alt={`Foto gestur ${item.meaning}`} height={110} />
                    <Group justify="space-between" wrap="nowrap" gap="xs">
                      <Text size="sm" fw={600}>{item.meaning} <Text component="span" size="xs" c="dimmed">({categoryLabel[item.category]})</Text></Text>
                      <Badge color={statusBadge[item.status].color} variant="light" size="sm">{statusBadge[item.status].label}</Badge>
                    </Group>
                    {item.status === "rejected" && item.reject_reason && (
                      <Alert color="red" variant="light" title="Alasan penolakan">{item.reject_reason}</Alert>
                    )}
                    {item.status === "pending" && (
                      <Button type="button" variant="subtle" color="red" size="xs" onClick={() => withdraw(item.id)} aria-label={`Tarik kiriman ${item.meaning}`}>Tarik kiriman</Button>
                    )}
                  </Stack>
                ))}
              </Stack>
            </Paper>
          </Grid.Col>
        </Grid>
      </Stack>
    </AppShell>
  );
}
