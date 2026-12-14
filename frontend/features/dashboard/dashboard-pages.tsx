"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  Alert,
  Badge,
  Box,
  Button,
  Group,
  Paper,
  Progress,
  RingProgress,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  ThemeIcon,
  Title,
} from "@mantine/core";
import { AppShell } from "@/components/app-shell";
import { ConversationScreen } from "@/features/dashboard/conversation-screen";
import { getAdminStats, type AdminStats } from "@/services/admin";
import { adminSubmissions, categoryLabel, type SubmissionPage } from "@/services/gestures";

export function SignLanguageDashboard() {
  return (
    <AppShell role="sign" active="/dashboard/sign-language">
      <ConversationScreen role="sign" />
    </AppShell>
  );
}

export function GeneralDashboard() {
  return (
    <AppShell role="general" active="/dashboard/general">
      <ConversationScreen role="general" />
    </AppShell>
  );
}

const dayNames = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const numberFormat = new Intl.NumberFormat("id-ID");

function dayLabel(isoDate: string): string {
  return dayNames[new Date(`${isoDate}T00:00:00`).getDay()];
}

function AdminTitle({ title, control }: { title: string; control?: ReactNode }) {
  return (
    <Box component="header" className="admin-page-title">
      <Group justify="space-between" align="center" gap="md" wrap="wrap">
        <Title order={1} size="h2" c="evergreen.8">{title}</Title>
        {control}
      </Group>
    </Box>
  );
}

export function AdminDashboard() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState<SubmissionPage | null>(null);

  useEffect(() => {
    let active = true;
    adminSubmissions("pending", 1, 3)
      .then((result) => active && setPending(result))
      .catch(() => active && setPending(null));
    return () => {
      active = false;
    };
  }, [attempt]);

  useEffect(() => {
    let active = true;
    getAdminStats()
      .then((data) => active && (setStats(data), setError("")))
      .catch((cause: Error) => active && setError(cause.message));
    return () => {
      active = false;
    };
  }, [attempt]);

  const usageMetrics = stats && [
    { label: "Total pesan", value: numberFormat.format(stats.messages.total) },
    { label: "Sesi berlangsung", value: numberFormat.format(stats.conversations.active) },
    { label: "Akun terdaftar", value: numberFormat.format(stats.users.sign + stats.users.general + stats.users.admin) },
    { label: "Sesi 7 hari terakhir", value: numberFormat.format(stats.conversations.last_7_days) },
  ];
  const peak = Math.max(1, ...(stats?.daily.map((item) => item.messages) ?? [0]));
  const sent = stats?.messages.by_source_7_days;
  const sentTotal = Math.max(1, (sent?.sign ?? 0) + (sent?.voice ?? 0));
  const registered = stats ? stats.users.sign + stats.users.general : 0;

  return (
    <AppShell role="admin" active="/dashboard/admin">
      <Stack className="admin-page admin-summary-page" gap="lg">
        <AdminTitle
          title="Ringkasan penggunaan"
          control={
            <Select
              aria-label="Periode ringkasan"
              className="admin-period-control"
              data={[{ value: "7", label: "7 hari terakhir" }]}
              defaultValue="7"
            />
          }
        />
        {error && (
          <Alert color="red" role="alert" title="Statistik belum dapat ditampilkan">
            <Group justify="space-between" gap="sm">
              <Text size="sm">{error}</Text>
              <Button type="button" size="xs" variant="light" color="red" onClick={() => setAttempt((value) => value + 1)}>Coba lagi</Button>
            </Group>
          </Alert>
        )}
        {!stats && !error && <Text c="dimmed" size="sm" role="status">Memuat statistik…</Text>}
        <SimpleGrid className="admin-metrics" cols={{ base: 2, sm: 4 }} spacing="sm">
          {(usageMetrics ?? []).map((metric) => (
            <Paper className="admin-metric" key={metric.label} p="md" radius="md" withBorder>
              <Text c="dimmed" size="sm">{metric.label}</Text>
              <Title order={2} size="h3" c="evergreen.8">{metric.value}</Title>
            </Paper>
          ))}
        </SimpleGrid>
        <SimpleGrid className="admin-analytics-grid" cols={{ base: 1, md: 2 }} spacing="lg">
          <Paper className="admin-analytics-card" component="section" aria-labelledby="daily-chart-title" p="md" radius="lg" withBorder>
            <Stack className="admin-analytics-content" gap="md">
              <Title order={2} id="daily-chart-title" size="h4">Pesan per hari (7 hari terakhir)</Title>
              <Stack className="admin-daily-rows" gap="sm" aria-label="Jumlah pesan per hari selama tujuh hari">
                {(stats?.daily ?? []).map((item) => (
                  <Group className="daily-usage-row" key={item.date} gap="sm" wrap="nowrap">
                    <Text className="daily-usage-day" size="sm">{dayLabel(item.date)}</Text>
                    <Progress
                      aria-label={`${dayLabel(item.date)}: ${item.messages} pesan`}
                      className="daily-usage-progress"
                      color="evergreen"
                      radius="xl"
                      size="md"
                      value={(item.messages / peak) * 100}
                    />
                    <Text className="daily-usage-value" size="sm" fw={600}>{item.messages}</Text>
                  </Group>
                ))}
              </Stack>
            </Stack>
          </Paper>
          <Paper className="admin-analytics-card" component="section" aria-labelledby="direction-chart-title" p="md" radius="lg" withBorder>
            <Stack className="admin-analytics-content" gap="md">
              <Title order={2} id="direction-chart-title" size="h4">Pesan menurut pengirim (7 hari)</Title>
              <Stack className="admin-direction-rows" gap="lg">
                {[
                  { label: "Dari pengguna isyarat", value: sent?.sign ?? 0, color: "evergreen" },
                  { label: "Dari pengguna umum", value: sent?.voice ?? 0, color: "brick" },
                ].map((item) => (
                  <Stack key={item.label} gap="xs">
                    <Group justify="space-between" gap="sm">
                      <Text size="sm" fw={500}>{item.label}</Text>
                      <Text size="sm" fw={700}>{item.value}</Text>
                    </Group>
                    <Progress color={item.color} radius="xl" size="lg" value={(item.value / sentTotal) * 100} />
                  </Stack>
                ))}
              </Stack>
            </Stack>
          </Paper>
          <Paper className="admin-analytics-card" component="section" aria-labelledby="demographic-title" p="md" radius="lg" withBorder>
            <Stack className="admin-analytics-content" gap="md">
              <Title order={2} id="demographic-title" size="h4">Akun terdaftar menurut peran</Title>
              <Group className="admin-demographic-row" gap="lg" wrap="wrap">
                <RingProgress
                  aria-label={`Akun terdaftar: ${stats?.users.sign ?? 0} pengguna isyarat dan ${stats?.users.general ?? 0} pengguna umum`}
                  size={136}
                  thickness={18}
                  roundCaps
                  sections={[
                    { value: registered ? ((stats?.users.sign ?? 0) / registered) * 100 : 0, color: "evergreen.6" },
                    { value: registered ? ((stats?.users.general ?? 0) / registered) * 100 : 0, color: "brick.7" },
                  ]}
                  label={
                    <Stack align="center" gap={0}>
                      <Text fw={700} size="lg">{numberFormat.format(registered)}</Text>
                      <Text c="dimmed" size="xs">terdaftar</Text>
                    </Stack>
                  }
                />
                <Stack className="admin-demographic-legend" gap="sm">
                  <Group gap="xs">
                    <ThemeIcon color="evergreen" radius="xl" size="xs" aria-hidden="true" />
                    <Text size="sm">Pengguna isyarat: <Text component="span" fw={700}>{stats?.users.sign ?? 0}</Text></Text>
                  </Group>
                  <Group gap="xs">
                    <ThemeIcon color="brick" radius="xl" size="xs" aria-hidden="true" />
                    <Text size="sm">Pengguna umum: <Text component="span" fw={700}>{stats?.users.general ?? 0}</Text></Text>
                  </Group>
                </Stack>
              </Group>
            </Stack>
          </Paper>
          <Paper className="admin-analytics-card" component="section" aria-labelledby="pending-samples-title" p="md" radius="lg" withBorder>
            <Stack gap="md">
              <Group justify="space-between" align="center">
                <Title order={2} id="pending-samples-title" size="h4">Kiriman gestur menunggu</Title>
                <Badge color={pending?.counts.pending ? "brick" : "gray"} variant="light">{pending ? `${pending.counts.pending} menunggu` : "-"}</Badge>
              </Group>
              <Paper className="admin-table-card" p={0} radius="lg" withBorder>
                <Table.ScrollContainer minWidth={340}>
                  <Table className="admin-data-table" aria-label="Kiriman gestur yang menunggu verifikasi" highlightOnHover verticalSpacing="sm">
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>Usulan arti</Table.Th>
                        <Table.Th>Waktu</Table.Th>
                        <Table.Th>Aksi</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {(pending?.items ?? []).map((item) => (
                        <Table.Tr key={item.id}>
                          <Table.Td>{item.meaning} <Text component="span" size="xs" c="dimmed">({categoryLabel[item.category]})</Text></Table.Td>
                          <Table.Td>{new Date(item.created_at).toLocaleString("id-ID", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</Table.Td>
                          <Table.Td>
                            <Button component={Link} href="/dashboard/admin/samples" color="evergreen" size="xs" variant="light">Tinjau</Button>
                          </Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                </Table.ScrollContainer>
              </Paper>
            </Stack>
          </Paper>
        </SimpleGrid>
      </Stack>
    </AppShell>
  );
}

export { SignGestureSubmission } from "@/features/dashboard/gesture-submission";
export { AdminSamplesPage } from "@/features/dashboard/admin-samples";
export { AdminLibraryPage } from "@/features/dashboard/admin-library";
export { AdminLogsPage } from "@/features/dashboard/admin-logs";
