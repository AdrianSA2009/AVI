"use client";

import { useEffect, useState } from "react";
import { Alert, Badge, Box, Button, Group, Pagination, Paper, Select, SimpleGrid, Stack, Table, Text, Title } from "@mantine/core";
import { Download } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import {
  downloadLogsCsv,
  getLogSummary,
  getLogs,
  type LogEntry,
  type LogFilters,
  type LogKind,
  type LogPage,
  type LogStatus,
  type LogSummary,
} from "@/services/admin";

const PAGE_SIZE = 25;
const events: Record<string, string> = {
  predict_word: "Kata dari kamera",
  predict: "Huruf dari kamera",
  login_ok: "Masuk",
  login_failed: "Gagal masuk",
  register: "Daftar akun",
  submission_approved: "Kiriman disetujui",
  submission_rejected: "Kiriman ditolak",
  gesture_created: "Gestur ditambah",
  gesture_updated: "Gestur diubah",
  gesture_deleted: "Gestur dihapus",
  sample_added: "Sampel ditambah",
  sample_deleted: "Sampel dihapus",
  library_exported: "Pustaka diekspor",
};
const statusLabels: Record<LogStatus, { label: string; color: string }> = {
  ok: { label: "Berhasil", color: "evergreen" },
  unrecognized: { label: "Tidak dikenali", color: "orange" },
  failed: { label: "Gagal", color: "brick" },
};
const numberFormat = new Intl.NumberFormat("id-ID");
const decimalFormat = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("id-ID", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function metric(value: number | null | undefined, suffix = ""): string {
  return value === null || value === undefined ? "-" : `${decimalFormat.format(value)}${suffix}`;
}

export function AdminLogsPage() {
  const [days, setDays] = useState("7");
  const [kind, setKind] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [logs, setLogs] = useState<LogPage | null>(null);
  const [summary, setSummary] = useState<LogSummary | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [exporting, setExporting] = useState(false);

  const filters: LogFilters = { days: Number(days), kind: (kind as LogKind | null) ?? undefined, status: (status as LogStatus | null) ?? undefined };
  const filterKey = `${days}|${kind}|${status}`;

  useEffect(() => {
    let active = true;
    const current: LogFilters = { days: Number(days), kind: (kind as LogKind | null) ?? undefined, status: (status as LogStatus | null) ?? undefined };
    Promise.all([getLogs(current, page, PAGE_SIZE), getLogSummary(current)])
      .then(([list, totals]) => {
        if (!active) return;
        setLogs(list);
        setSummary(totals);
        setError("");
      })
      .catch((cause: Error) => active && setError(cause.message));
    return () => {
      active = false;
    };
    // filterKey stands for days, kind and status.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey, page, attempt]);

  const changeFilter = (setter: (value: string | null) => void) => (value: string | null) => {
    setter(value);
    setPage(1);
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const url = URL.createObjectURL(await downloadLogsCsv(filters));
      const link = document.createElement("a");
      link.href = url;
      link.download = "log-aktivitas.csv";
      link.click();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ekspor gagal.");
    } finally {
      setExporting(false);
    }
  };

  const recognition = summary?.recognition;
  const metrics = [
    { label: "Pengenalan per menit (1 jam terakhir)", value: metric(recognition?.per_minute_last_hour) },
    { label: "Keyakinan rata-rata", value: metric(recognition?.average_confidence) },
    { label: "Tidak dikenali", value: metric(recognition?.unrecognized_percent, "%") },
    { label: "Latensi rata-rata", value: metric(recognition?.average_latency_ms, " ms"), note: recognition?.p95_latency_ms != null ? `p95: ${numberFormat.format(recognition.p95_latency_ms)} ms` : undefined },
  ];
  const totalPages = logs ? Math.max(1, Math.ceil(logs.total / logs.page_size)) : 1;

  return (
    <AppShell role="admin" active="/dashboard/admin/logs">
      <Stack className="admin-page admin-logs-page" gap="lg">
        <Box component="header" className="admin-page-title">
          <Group justify="space-between" align="center" gap="md" wrap="wrap">
            <Title order={1} size="h2" c="evergreen.8">Log aktivitas</Title>
          </Group>
        </Box>
        {error && (
          <Alert color="red" role="alert" title="Log belum dapat ditampilkan">
            <Group justify="space-between" gap="sm">
              <Text size="sm">{error}</Text>
              <Button type="button" size="xs" variant="light" color="red" onClick={() => setAttempt((value) => value + 1)}>Coba lagi</Button>
            </Group>
          </Alert>
        )}
        <SimpleGrid className="admin-metrics" cols={{ base: 2, sm: 4 }} spacing="sm">
          {metrics.map((item) => (
            <Paper className="log-metric" key={item.label} p="md" radius="md" withBorder>
              <Text c="dimmed" size="sm">{item.label}</Text>
              <Title order={2} size="h3" c="evergreen.8">{item.value}</Title>
              {item.note && <Text c="dimmed" size="xs">{item.note}</Text>}
            </Paper>
          ))}
        </SimpleGrid>
        <Text c="dimmed" size="sm">
          Keyakinan, tidak dikenali, dan latensi dihitung dari pengenalan kamera pada rentang waktu dan filter di bawah. Keyakinan di bawah 0,70 dihitung tidak dikenali. Gambar kamera tidak disimpan. Log dihapus setelah 30 hari.
        </Text>
        <Paper className="admin-log-filters" component="section" aria-label="Filter log" p="md" radius="lg" withBorder>
          <Group align="flex-end" gap="sm" wrap="wrap">
            <Select aria-label="Rentang waktu" data={[{ value: "1", label: "24 jam terakhir" }, { value: "7", label: "7 hari terakhir" }, { value: "30", label: "30 hari terakhir" }]} value={days} onChange={(value) => { setDays(value ?? "7"); setPage(1); }} allowDeselect={false} />
            <Select aria-label="Jenis" placeholder="Semua jenis" clearable data={[{ value: "recognition", label: "Pengenalan kamera" }, { value: "auth", label: "Login dan daftar" }, { value: "admin", label: "Aksi admin" }]} value={kind} onChange={changeFilter(setKind)} />
            <Select aria-label="Status" placeholder="Semua status" clearable data={[{ value: "ok", label: "Berhasil" }, { value: "unrecognized", label: "Tidak dikenali" }, { value: "failed", label: "Gagal" }]} value={status} onChange={changeFilter(setStatus)} />
            <Button className="admin-export-button" type="button" color="evergreen" variant="outline" leftSection={<Download size={16} aria-hidden="true" />} loading={exporting} onClick={exportCsv}>
              Ekspor CSV
            </Button>
          </Group>
        </Paper>
        <Paper className="admin-log-table" p={0} radius="lg" withBorder>
          <Table.ScrollContainer minWidth={940}>
            <Table className="admin-data-table" aria-label="Log aktivitas" highlightOnHover verticalSpacing="sm">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Waktu</Table.Th>
                  <Table.Th>Pengguna</Table.Th>
                  <Table.Th>Kejadian</Table.Th>
                  <Table.Th>Hasil</Table.Th>
                  <Table.Th>Keyakinan</Table.Th>
                  <Table.Th>Latensi</Table.Th>
                  <Table.Th>Status</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {(logs?.items ?? []).map((item: LogEntry) => (
                  <Table.Tr key={item.id}>
                    <Table.Td>{formatTime(item.created_at)}</Table.Td>
                    <Table.Td>{item.user ?? "-"}</Table.Td>
                    <Table.Td>
                      <Badge color={item.kind === "recognition" ? "evergreen" : item.kind === "admin" ? "brick" : "gray"} variant="light">{events[item.event] ?? item.event}</Badge>
                    </Table.Td>
                    <Table.Td>{item.label ?? "-"}</Table.Td>
                    <Table.Td>{metric(item.confidence)}</Table.Td>
                    <Table.Td>{metric(item.latency_ms, " ms")}</Table.Td>
                    <Table.Td>
                      <Badge color={statusLabels[item.status].color} variant="light">{statusLabels[item.status].label}</Badge>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {!logs && !error && <Text c="dimmed" size="sm" p="md" role="status">Memuat log…</Text>}
          {logs && logs.items.length === 0 && <Text c="dimmed" size="sm" p="md" role="status">Belum ada log untuk filter ini.</Text>}
        </Paper>
        <Group justify="center" gap="md">
          {logs && <Text c="dimmed" size="sm">{numberFormat.format(logs.total)} log</Text>}
          <Pagination total={totalPages} value={page} onChange={setPage} color="evergreen" />
        </Group>
      </Stack>
    </AppShell>
  );
}
