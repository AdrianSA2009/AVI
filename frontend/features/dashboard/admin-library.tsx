"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Alert, Badge, Box, Button, FileInput, Group, Modal, Paper, Select, SimpleGrid, Stack, Tabs, Text, TextInput, ThemeIcon, Title } from "@mantine/core";
import { Download, Search, Upload } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { AuthImage } from "@/components/auth-image";
import {
  GestureError,
  addSample,
  adminGestures,
  categoryLabel,
  categoryOptions,
  createGesture,
  deleteGesture,
  deleteSample,
  exportLibrary,
  gestureSamples,
  updateGesture,
  type Gesture,
  type GestureCategory,
  type Sample,
} from "@/services/gestures";

const tabs: { value: GestureCategory | "semua"; label: string }[] = [{ value: "semua", label: "Semua" }, ...categoryOptions];

export function AdminLibraryPage() {
  const [category, setCategory] = useState<GestureCategory | "semua">("huruf");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<Gesture[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState<Gesture | "new" | null>(null);
  const [label, setLabel] = useState("");
  const [editCategory, setEditCategory] = useState<GestureCategory | null>("kata");
  const [selected, setSelected] = useState<Gesture | null>(null);
  const [samples, setSamples] = useState<Sample[] | null>(null);
  const [upload, setUpload] = useState<File | null>(null);
  const [toDelete, setToDelete] = useState<Gesture | null>(null);
  const [busy, setBusy] = useState(false);

  // Typing waits a moment before asking the server.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query), 250);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let active = true;
    adminGestures(search, category === "semua" ? null : category)
      .then((list) => active && (setItems(list), setError("")))
      .catch((cause: Error) => active && setError(cause.message));
    return () => {
      active = false;
    };
  }, [search, category, attempt]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);

  const loadSamples = useCallback((gesture: Gesture) => {
    setSamples(null);
    gestureSamples(gesture.id).then(setSamples).catch((cause: Error) => setError(cause.message));
  }, []);

  const act = async (action: () => Promise<unknown>, done: string): Promise<boolean> => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(done);
      return true;
    } catch (cause) {
      setError(cause instanceof GestureError ? cause.message : "Aksi gagal. Coba lagi.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const openEditor = (target: Gesture | "new") => {
    setEditing(target);
    setLabel(target === "new" ? "" : target.label);
    setEditCategory(target === "new" ? (category === "semua" ? "kata" : category) : target.category);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing || !editCategory) return;
    const input = { label: label.trim(), category: editCategory };
    const ok = await act(() => (editing === "new" ? createGesture(input) : updateGesture(editing.id, input)), editing === "new" ? "Gestur ditambahkan." : "Gestur diperbarui.");
    if (ok) {
      setEditing(null);
      reload();
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    const target = toDelete;
    if (await act(() => deleteGesture(target.id), `Gestur "${target.label}" dihapus.`)) {
      if (selected?.id === target.id) setSelected(null);
      setToDelete(null);
      reload();
    }
  };

  const openSamples = (gesture: Gesture) => {
    setSelected(gesture);
    setUpload(null);
    loadSamples(gesture);
  };

  const uploadSample = async () => {
    if (!selected || !upload) return;
    if (await act(() => addSample(selected.id, upload), "Sampel ditambahkan.")) {
      setUpload(null);
      loadSamples(selected);
      reload();
    }
  };

  const removeSample = async (sample: Sample) => {
    if (!selected) return;
    if (await act(() => deleteSample(selected.id, sample.id), "Sampel dihapus.")) {
      loadSamples(selected);
      reload();
    }
  };

  const download = async () => {
    await act(async () => {
      const url = URL.createObjectURL(await exportLibrary());
      const link = document.createElement("a");
      link.href = url;
      link.download = "pustaka-gestur.zip";
      link.click();
      URL.revokeObjectURL(url);
    }, "Ekspor diunduh.");
  };

  const sampleTotal = (items ?? []).reduce((sum, item) => sum + item.sample_count, 0);

  return (
    <AppShell role="admin" active="/dashboard/admin/library">
      <Stack className="admin-page admin-library-page" gap="lg">
        <Box component="header" className="admin-page-title">
          <Group justify="space-between" align="center" gap="md" wrap="wrap">
            <Title order={1} size="h2" c="evergreen.8">Pustaka gestur</Title>
            <Group className="admin-library-actions" gap="sm" wrap="wrap">
              <TextInput aria-label="Cari gestur" placeholder="Cari gestur" leftSection={<Search size={16} aria-hidden="true" />} value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
              <Button type="button" color="evergreen" leftSection={<Upload size={16} aria-hidden="true" />} onClick={() => openEditor("new")}>Tambah gestur</Button>
              <Button type="button" color="evergreen" variant="outline" leftSection={<Download size={16} aria-hidden="true" />} loading={busy} onClick={download}>Ekspor ZIP</Button>
            </Group>
          </Group>
        </Box>
        <Text c="dimmed" size="sm">
          Sampel di pustaka dipakai sebagai data untuk melatih model berikutnya. Menambah sampel tidak mengubah hasil pengenalan sebelum model dilatih ulang. Jumlah sampel hanya menghitung foto di pustaka ini, bukan dataset pelatihan di ml/.
        </Text>
        {error && <Alert color="red" role="alert" title="Terjadi masalah">{error}</Alert>}
        {notice && <Alert color="evergreen" role="status">{notice}</Alert>}
        <Tabs className="admin-library-tabs" value={category} onChange={(value) => setCategory((value ?? "huruf") as GestureCategory | "semua")} color="evergreen">
          <Tabs.List>
            {tabs.map((tab) => <Tabs.Tab key={tab.value} value={tab.value}>{tab.label}</Tabs.Tab>)}
          </Tabs.List>
        </Tabs>
        {items === null && !error && <Text c="dimmed" size="sm" role="status">Memuat…</Text>}
        {items?.length === 0 && <Text c="dimmed" size="sm" role="status">Tidak ada gestur yang cocok.</Text>}
        <Text size="sm" c="dimmed">{items ? `${items.length} gestur, ${sampleTotal} sampel` : ""}</Text>
        <SimpleGrid className="admin-library-grid" cols={{ base: 2, sm: 3, lg: 4 }} spacing="md">
          {(items ?? []).map((item) => (
            <Paper className="admin-library-card" component="article" key={item.id} p="sm" radius="md" withBorder>
              <ThemeIcon className="admin-library-letter" color={item.sample_count ? "evergreen" : "gray"} radius="md" size={72} variant="light" aria-hidden="true">
                <Text size={item.label.length > 3 ? "sm" : "xl"} fw={700}>{item.label.length > 8 ? `${item.label.slice(0, 7)}…` : item.label}</Text>
              </ThemeIcon>
              <Stack className="admin-library-card-copy" gap={4}>
                <Title order={2} size="h5">{item.label}</Title>
                <Group gap="xs">
                  <Badge variant="light" color="gray" size="sm">{categoryLabel[item.category]}</Badge>
                  <Text c="dimmed" size="sm">{item.sample_count} sampel</Text>
                </Group>
              </Stack>
              <Group className="admin-library-card-actions" gap="xs">
                <Button type="button" color="evergreen" size="xs" variant="filled" onClick={() => openSamples(item)} aria-label={`Sampel ${item.label}`}>Sampel</Button>
                <Button type="button" color="evergreen" size="xs" variant="light" onClick={() => openEditor(item)} aria-label={`Ubah ${item.label}`}>Ubah</Button>
                <Button type="button" color="brick" size="xs" variant="subtle" onClick={() => setToDelete(item)} aria-label={`Hapus ${item.label}`}>Hapus</Button>
              </Group>
            </Paper>
          ))}
        </SimpleGrid>

        {selected && (
          <Paper className="admin-library-editor" component="section" aria-labelledby="library-samples-title" p="md" radius="lg" withBorder>
            <Stack gap="md">
              <Group justify="space-between">
                <Title order={2} id="library-samples-title" size="h4">Sampel &quot;{selected.label}&quot;</Title>
                <Button type="button" variant="default" size="xs" onClick={() => setSelected(null)}>Tutup</Button>
              </Group>
              <Group align="flex-end" gap="sm" wrap="wrap">
                <FileInput label="Tambah sampel (foto)" placeholder="Pilih foto" leftSection={<Upload size={16} aria-hidden="true" />} accept="image/jpeg,image/png,image/webp" value={upload} onChange={setUpload} clearable />
                <Button type="button" color="evergreen" loading={busy} disabled={!upload} onClick={uploadSample}>Unggah</Button>
              </Group>
              {samples === null && <Text c="dimmed" size="sm" role="status">Memuat sampel…</Text>}
              {samples?.length === 0 && <Text c="dimmed" size="sm">Belum ada sampel untuk gestur ini.</Text>}
              <SimpleGrid cols={{ base: 2, sm: 3, lg: 5 }} spacing="sm">
                {(samples ?? []).map((sample) => (
                  <Stack key={sample.id} gap={4}>
                    <AuthImage path={sample.image_url} alt={`Sampel ${selected.label} nomor ${sample.id}`} height={120} />
                    <Group justify="space-between" gap="xs" wrap="nowrap">
                      <Text size="xs" c="dimmed">{sample.from_submission ? "Dari kiriman" : "Ditambah admin"}</Text>
                      <Button type="button" color="brick" size="compact-xs" variant="subtle" onClick={() => removeSample(sample)} aria-label={`Hapus sampel nomor ${sample.id}`}>Hapus</Button>
                    </Group>
                  </Stack>
                ))}
              </SimpleGrid>
            </Stack>
          </Paper>
        )}
      </Stack>

      <Modal opened={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "Tambah gestur" : "Ubah gestur"}>
        <Stack component="form" method="post" gap="md" onSubmit={save}>
          <TextInput label="Label" placeholder="Contoh: A" value={label} onChange={(event) => setLabel(event.currentTarget.value)} maxLength={100} required data-autofocus />
          <Select label="Kategori" data={categoryOptions} value={editCategory} onChange={(value) => setEditCategory(value as GestureCategory | null)} allowDeselect={false} />
          <Group justify="flex-end">
            <Button type="button" variant="default" onClick={() => setEditing(null)}>Batal</Button>
            <Button type="submit" color="evergreen" loading={busy} disabled={!label.trim() || !editCategory}>Simpan</Button>
          </Group>
        </Stack>
      </Modal>
      <Modal opened={toDelete !== null} onClose={() => setToDelete(null)} title="Hapus gestur?">
        <Stack gap="md">
          <Text size="sm">
            &quot;{toDelete?.label}&quot; dan {toDelete?.sample_count ?? 0} sampelnya akan dihapus permanen, termasuk berkas fotonya. Tindakan ini tidak bisa dibatalkan.
          </Text>
          <Group justify="flex-end">
            <Button type="button" variant="default" onClick={() => setToDelete(null)}>Batal</Button>
            <Button type="button" color="brick" loading={busy} onClick={confirmDelete}>Hapus permanen</Button>
          </Group>
        </Stack>
      </Modal>
    </AppShell>
  );
}
