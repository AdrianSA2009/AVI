"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, Badge, Box, Button, Group, Pagination, Paper, Select, SimpleGrid, Stack, Table, Tabs, Text, Textarea, TextInput, Title } from "@mantine/core";
import { AppShell } from "@/components/app-shell";
import { AuthImage } from "@/components/auth-image";
import {
  GestureError,
  adminSubmissions,
  approveSubmission,
  categoryLabel,
  categoryOptions,
  rejectSubmission,
  type GestureCategory,
  type Submission,
  type SubmissionPage,
  type SubmissionStatus,
} from "@/services/gestures";

const PAGE_SIZE = 20;
const statusColor: Record<SubmissionStatus, string> = { pending: "orange", approved: "evergreen", rejected: "red" };
const statusText: Record<SubmissionStatus, string> = { pending: "Menunggu", approved: "Disetujui", rejected: "Ditolak" };

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("id-ID", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export function AdminSamplesPage() {
  const [status, setStatus] = useState<SubmissionStatus>("pending");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<SubmissionPage | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [label, setLabel] = useState("");
  const [category, setCategory] = useState<GestureCategory | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    adminSubmissions(status, page, PAGE_SIZE)
      .then((result) => active && (setData(result), setError("")))
      .catch((cause: Error) => active && setError(cause.message));
    return () => {
      active = false;
    };
  }, [status, page, attempt]);

  const selected: Submission | null = data?.items.find((item) => item.id === selectedId) ?? data?.items[0] ?? null;
  const selectedKey = selected?.id ?? null;

  // The editable fields follow whichever submission is shown.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the form is reset when another submission is selected
    setLabel(selected?.meaning ?? "");
    setCategory(selected?.category ?? null);
    setReason("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey]);

  const choose = (next: string | null) => {
    setStatus((next ?? "pending") as SubmissionStatus);
    setPage(1);
    setSelectedId(null);
    setNotice("");
  };

  const review = useCallback(
    async (action: () => Promise<Submission>, done: string) => {
      setBusy(true);
      setError("");
      setNotice("");
      try {
        await action();
        setNotice(done);
        setSelectedId(null);
      } catch (cause) {
        setError(cause instanceof GestureError ? cause.message : "Aksi gagal. Coba lagi.");
      } finally {
        setBusy(false);
        setAttempt((value) => value + 1);
      }
    },
    [],
  );

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;
  const counts = data?.counts;

  return (
    <AppShell role="admin" active="/dashboard/admin/samples">
      <Stack className="admin-page admin-verification-page" gap="lg">
        <Box component="header" className="admin-page-title">
          <Title order={1} size="h2" c="evergreen.8">Verifikasi gestur</Title>
        </Box>
        {error && <Alert color="red" role="alert" title="Terjadi masalah">{error}</Alert>}
        {notice && <Alert color="evergreen" role="status">{notice}</Alert>}
        <SimpleGrid className="admin-verification-grid" cols={{ base: 1, lg: 2 }} spacing="lg">
          <Paper component="section" aria-label="Daftar kiriman" p="md" radius="lg" withBorder>
            <Tabs value={status} onChange={choose} color="evergreen">
              <Tabs.List grow>
                <Tabs.Tab value="pending">Menunggu{counts ? ` (${counts.pending})` : ""}</Tabs.Tab>
                <Tabs.Tab value="approved">Disetujui{counts ? ` (${counts.approved})` : ""}</Tabs.Tab>
                <Tabs.Tab value="rejected">Ditolak{counts ? ` (${counts.rejected})` : ""}</Tabs.Tab>
              </Tabs.List>
            </Tabs>
            <Paper className="admin-table-card" p={0} radius="lg" withBorder mt="md">
              <Table.ScrollContainer minWidth={420}>
                <Table className="admin-data-table" aria-label="Daftar kiriman gestur" highlightOnHover verticalSpacing="sm">
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Usulan arti</Table.Th>
                      <Table.Th>Kategori</Table.Th>
                      <Table.Th>Pengirim</Table.Th>
                      <Table.Th>Tanggal</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {(data?.items ?? []).map((item) => (
                      <Table.Tr className={item.id === selectedKey ? "is-selected" : undefined} key={item.id} style={{ cursor: "pointer" }} onClick={() => setSelectedId(item.id)}>
                        <Table.Td>
                          <Button type="button" variant="subtle" size="compact-sm" onClick={() => setSelectedId(item.id)} aria-pressed={item.id === selectedKey} aria-label={`Buka kiriman ${item.meaning}`}>{item.meaning}</Button>
                        </Table.Td>
                        <Table.Td><Text size="sm">{categoryLabel[item.category]}</Text></Table.Td>
                        <Table.Td><Text size="sm">{item.user ?? "-"}</Text></Table.Td>
                        <Table.Td><Text size="sm">{formatDate(item.created_at)}</Text></Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>
              {!data && !error && <Text c="dimmed" size="sm" p="md" role="status">Memuat…</Text>}
              {data && data.items.length === 0 && <Text c="dimmed" size="sm" p="md" role="status">Tidak ada kiriman di daftar ini.</Text>}
            </Paper>
            <Group justify="center" mt="md">
              <Pagination total={totalPages} value={page} onChange={(next) => { setPage(next); setSelectedId(null); }} color="evergreen" />
            </Group>
          </Paper>
          <Paper component="section" className="admin-verification-detail" aria-labelledby="verification-detail-title" p="md" radius="lg" withBorder>
            <Stack gap="md">
              <Group justify="space-between">
                <Title order={2} id="verification-detail-title" size="h4">Detail kiriman</Title>
                {selected && <Badge color={statusColor[selected.status]} variant="light">{statusText[selected.status]}</Badge>}
              </Group>
              {!selected && <Text c="dimmed" size="sm">Pilih kiriman dari daftar untuk memeriksanya.</Text>}
              {selected && (
                <>
                  <AuthImage path={selected.image_url} alt={`Foto gestur ${selected.meaning}`} height={260} />
                  <Text size="sm" c="dimmed">Dikirim oleh {selected.user ?? "akun yang sudah dihapus"} pada {formatDate(selected.created_at)}</Text>
                  <TextInput id="sample-meaning" label="Arti gestur" value={label} onChange={(event) => setLabel(event.currentTarget.value)} readOnly={selected.status !== "pending"} maxLength={100} />
                  <Select id="sample-category" label="Kategori" data={categoryOptions} value={category} onChange={(value) => setCategory(value as GestureCategory | null)} allowDeselect={false} disabled={selected.status !== "pending"} />
                  <Textarea id="sample-sender-note" label="Catatan pengirim" value={selected.note || "(tidak ada catatan)"} readOnly minRows={2} maxRows={3} />
                  {selected.status === "rejected" && <Alert color="red" variant="light" title="Alasan penolakan">{selected.reject_reason}</Alert>}
                  {selected.status === "pending" && (
                    <>
                      <Textarea id="sample-rejection-reason" label="Alasan bila ditolak" placeholder="Wajib diisi bila kiriman ditolak" value={reason} onChange={(event) => setReason(event.currentTarget.value)} maxLength={500} minRows={2} maxRows={3} />
                      <Group className="admin-verification-actions" justify="flex-end" gap="sm" wrap="wrap">
                        <Button type="button" color="evergreen" loading={busy} disabled={!label.trim() || !category} onClick={() => review(() => approveSubmission(selected.id, { label: label.trim(), category: category ?? undefined }), "Kiriman disetujui dan masuk ke pustaka.")}>
                          Setujui dan tambah ke pustaka
                        </Button>
                        <Button type="button" color="brick" variant="outline" loading={busy} disabled={!reason.trim()} onClick={() => review(() => rejectSubmission(selected.id, reason.trim()), "Kiriman ditolak.")}>
                          Tolak
                        </Button>
                      </Group>
                    </>
                  )}
                </>
              )}
            </Stack>
          </Paper>
        </SimpleGrid>
      </Stack>
    </AppShell>
  );
}
