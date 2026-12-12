"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  Alert,
  Badge,
  Box,
  Button,
  FileInput,
  Grid,
  Group,
  Pagination,
  Paper,
  Progress,
  RingProgress,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Tabs,
  Text,
  Textarea,
  TextInput,
  ThemeIcon,
  Title,
} from "@mantine/core";
import { Camera, Download, Hand, Search, Upload } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { ConversationScreen } from "@/features/dashboard/conversation-screen";
import { getAdminStats, type AdminStats } from "@/services/admin";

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

const sampleRows = [
  { phrase: "terima kasih", sender: "Nama A", date: "28/09" },
  { phrase: "tolong", sender: "Nama B", date: "27/09" },
  { phrase: "maaf", sender: "Nama C", date: "27/09" },
  { phrase: "selamat pagi", sender: "Nama D", date: "26/09" },
];

const libraryItems = [
  { letter: "A", samples: 42 }, { letter: "B", samples: 38 },
  { letter: "C", samples: 40 }, { letter: "D", samples: 35 },
  { letter: "E", samples: 42 }, { letter: "F", samples: 38 },
  { letter: "G", samples: 40 }, { letter: "H", samples: 35 },
];

const activityRows = [
  { time: "10.42", user: "Nama A", direction: "Isyarat ke teks", input: "gestur", result: "“B”", confidence: "0,94", latency: "380 ms", status: "Berhasil" },
  { time: "10.41", user: "Nama B", direction: "Suara ke isyarat", input: "suara", result: "“siang”", confidence: "0,88", latency: "510 ms", status: "Berhasil" },
  { time: "10.39", user: "Nama A", direction: "Isyarat ke teks", input: "gestur", result: "-", confidence: "0,31", latency: "350 ms", status: "Tidak dikenali" },
  { time: "10.36", user: "Nama C", direction: "Suara ke isyarat", input: "teks", result: "“tolong”", confidence: "0,90", latency: "470 ms", status: "Berhasil" },
  { time: "10.34", user: "Nama B", direction: "Suara ke isyarat", input: "suara", result: "“selamat pagi”", confidence: "0,92", latency: "450 ms", status: "Berhasil" },
  { time: "10.31", user: "Nama A", direction: "Isyarat ke teks", input: "gestur", result: "“A”", confidence: "0,97", latency: "360 ms", status: "Berhasil" },
];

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
                <Badge color="orange" variant="light">Pratinjau · data contoh</Badge>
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
                      {sampleRows.slice(0, 3).map((item, index) => (
                        <Table.Tr key={item.phrase}>
                          <Table.Td>{item.phrase}</Table.Td>
                          <Table.Td>{["2 jam lalu", "kemarin", "2 hari lalu"][index]}</Table.Td>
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

export function SignGestureSubmission() {
  return (
    <AppShell role="sign" active="/dashboard/sign-language/sample">
      <Stack className="dashboard-page sign-upload-page" gap="lg">
        <Grid className="sign-upload-grid" gap="lg" align="start">
          <Grid.Col span={{ base: 12, lg: 8 }}>
            <Stack className="sign-upload-main" component="section" aria-labelledby="upload-title" gap="md">
              <Group className="sign-upload-title" justify="space-between" align="center">
                <Title order={1} size="h2" id="upload-title">Kirim gestur baru</Title>
                <Badge color="orange" variant="light" size="md">Pratinjau</Badge>
              </Group>
              <Text className="upload-intro" size="md">Lampirkan foto atau rekaman gestur yang belum dikenali. Admin akan memeriksanya sebelum masuk ke pustaka.</Text>
              <Alert color="orange" variant="light" title="Form ini masih berupa pratinjau">
                Berkas dan kiriman contoh di halaman ini belum disimpan ke server.
              </Alert>
              <Paper className="upload-preview" p="lg" radius="md" withBorder>
                <Stack align="center" gap="sm">
                  <ThemeIcon size={56} radius="xl" color="evergreen" variant="light" aria-hidden="true"><Hand size={26} /></ThemeIcon>
                  <Text c="white" fw={600} size="md">Foto atau rekaman gestur</Text>
                  <Text c="teal.0" size="sm" ta="center">Gunakan berkas yang jelas dan memiliki pencahayaan cukup.</Text>
                </Stack>
              </Paper>
              <FileInput
                label="Pilih berkas"
                placeholder="Foto atau video gestur"
                leftSection={<Upload size={16} aria-hidden="true" />}
                accept="image/*,video/*"
                disabled
                size="md"
              />
              <Group className="upload-actions" gap="sm">
                <Button variant="outline" size="md" type="button" disabled leftSection={<Camera size={16} aria-hidden="true" />}>Ambil dari kamera</Button>
              </Group>
              <TextInput id="gesture-meaning" label="Arti gestur" placeholder="Contoh: terima kasih" disabled size="md" />
              <Select id="gesture-category" label="Kategori" placeholder="Pilih kategori" data={[]} disabled size="md" />
              <Textarea id="gesture-description" label="Catatan untuk admin (opsional)" placeholder="Deskripsi posisi tangan" disabled minRows={3} maxRows={3} size="md" />
              <Group className="upload-submit-actions" justify="flex-end">
                <Button component={Link} variant="default" size="md" href="/dashboard/sign-language">Batal</Button>
                <Button type="button" disabled size="md">Kirim ke admin</Button>
              </Group>
            </Stack>
          </Grid.Col>
          <Grid.Col span={{ base: 12, lg: 4 }}>
            <Paper className="my-submissions" component="aside" aria-labelledby="my-submissions-title" p="md" radius="md" withBorder>
              <Stack gap="sm">
                <Title order={2} size="h4" c="#073b34" id="my-submissions-title">Kiriman saya</Title>
                <Group className="my-submission-row" justify="space-between" wrap="nowrap">
                  <Group gap="sm" wrap="nowrap">
                    <ThemeIcon className="gesture-thumb" color="evergreen" variant="light" radius="md"><Hand size={18} aria-hidden="true" /></ThemeIcon>
                    <Text size="sm">terima kasih</Text>
                  </Group>
                  <Badge color="orange" variant="light" size="sm">Menunggu</Badge>
                </Group>
                <Group className="my-submission-row" justify="space-between" wrap="nowrap">
                  <Group gap="sm" wrap="nowrap">
                    <ThemeIcon className="gesture-thumb" color="evergreen" variant="light" radius="md"><Hand size={18} aria-hidden="true" /></ThemeIcon>
                    <Text size="sm">tolong</Text>
                  </Group>
                  <Badge color="evergreen" variant="light" size="sm">Disetujui</Badge>
                </Group>
                <Group className="my-submission-row" justify="space-between" wrap="nowrap">
                  <Group gap="sm" wrap="nowrap">
                    <ThemeIcon className="gesture-thumb" color="red" variant="light" radius="md"><Hand size={18} aria-hidden="true" /></ThemeIcon>
                    <Text size="sm">maaf</Text>
                  </Group>
                  <Badge color="red" variant="light" size="sm">Ditolak</Badge>
                </Group>
                <Alert color="red" variant="light" title="Alasan penolakan: “maaf”">
                  Gerakan tangan kurang jelas di rekaman. Kirim ulang dengan cahaya lebih terang.
                </Alert>
              </Stack>
            </Paper>
          </Grid.Col>
        </Grid>
      </Stack>
    </AppShell>
  );
}

export function AdminSamplesPage() {
  return (
    <AppShell role="admin" active="/dashboard/admin/samples">
      <Stack className="admin-page admin-verification-page" gap="lg">
        <AdminTitle title="Verifikasi gestur" />
        <SimpleGrid className="admin-verification-grid" cols={{ base: 1, lg: 2 }} spacing="lg">
          <Paper component="section" aria-label="Daftar sampel contoh" p="md" radius="lg" withBorder>
            <Tabs className="admin-verification-tabs" defaultValue="pending" color="evergreen">
              <Tabs.List grow>
                <Tabs.Tab value="pending">Menunggu (7)</Tabs.Tab>
                <Tabs.Tab value="approved" disabled>Disetujui</Tabs.Tab>
                <Tabs.Tab value="rejected" disabled>Ditolak</Tabs.Tab>
              </Tabs.List>
              <Tabs.Panel value="pending" pt="md">
                <Paper className="admin-table-card" p={0} radius="lg" withBorder>
                  <Table.ScrollContainer minWidth={480}>
                    <Table className="admin-data-table" aria-label="Daftar gestur yang menunggu verifikasi" highlightOnHover verticalSpacing="sm">
                      <Table.Thead>
                        <Table.Tr>
                          <Table.Th>Berkas</Table.Th>
                          <Table.Th>Usulan arti</Table.Th>
                          <Table.Th>Pengirim</Table.Th>
                          <Table.Th>Tanggal</Table.Th>
                        </Table.Tr>
                      </Table.Thead>
                      <Table.Tbody>
                        {sampleRows.map((item, index) => (
                          <Table.Tr className={index === 0 ? "is-selected" : undefined} key={item.phrase}>
                            <Table.Td>
                              <ThemeIcon color="evergreen" radius="md" size="lg" variant="light" aria-label={`Pratinjau gestur ${item.phrase}`}>
                                <Hand size={18} aria-hidden="true" />
                              </ThemeIcon>
                            </Table.Td>
                            <Table.Td><Text size="sm" fw={600}>{item.phrase}</Text></Table.Td>
                            <Table.Td><Text size="sm">{item.sender}</Text></Table.Td>
                            <Table.Td><Text size="sm">{item.date}</Text></Table.Td>
                          </Table.Tr>
                        ))}
                      </Table.Tbody>
                    </Table>
                  </Table.ScrollContainer>
                </Paper>
                <Group justify="center" mt="md">
                  <Pagination total={2} value={1} disabled color="evergreen" />
                </Group>
              </Tabs.Panel>
            </Tabs>
          </Paper>
          <Paper component="section" className="admin-verification-detail" aria-labelledby="verification-detail-title" p="md" radius="lg" withBorder>
            <Stack gap="md">
              <Title order={2} id="verification-detail-title" size="h4">Detail kiriman</Title>
              <Paper className="admin-gesture-preview" p="xl" radius="md" withBorder>
                <Stack align="center" gap="sm">
                  <ThemeIcon color="evergreen" radius="xl" size={52} variant="light" aria-hidden="true"><Hand size={24} /></ThemeIcon>
                  <Text c="dimmed" size="sm">Foto atau rekaman gestur</Text>
                </Stack>
              </Paper>
              <TextInput id="sample-meaning" label="Arti gestur" value="terima kasih" readOnly />
              <Select
                id="sample-category"
                label="Kategori"
                data={[{ value: "kosakata", label: "Kosakata" }]}
                defaultValue="kosakata"
                disabled
              />
              <Textarea
                id="sample-sender-note"
                label="Catatan pengirim"
                value="Tangan kanan menyentuh dagu, lalu bergerak ke depan."
                readOnly
                minRows={2}
                maxRows={3}
              />
              <Textarea
                id="sample-rejection-reason"
                label="Alasan bila ditolak"
                placeholder="Wajib diisi bila kiriman ditolak"
                disabled
                minRows={2}
                maxRows={3}
              />
              <Group className="admin-verification-actions" justify="flex-end" gap="sm" wrap="wrap">
                <Button type="button" color="evergreen" disabled>Setujui dan tambah ke pustaka</Button>
                <Button type="button" color="brick" variant="outline" disabled>Tolak</Button>
              </Group>
            </Stack>
          </Paper>
        </SimpleGrid>
      </Stack>
    </AppShell>
  );
}

export function AdminLibraryPage() {
  return (
    <AppShell role="admin" active="/dashboard/admin/library">
      <Stack className="admin-page admin-library-page" gap="lg">
        <AdminTitle
          title="Pustaka gestur"
          control={
            <Group className="admin-library-actions" gap="sm" wrap="wrap">
              <TextInput aria-label="Cari gestur" placeholder="Cari gestur" leftSection={<Search size={16} aria-hidden="true" />} disabled />
              <Button type="button" color="evergreen" leftSection={<Upload size={16} aria-hidden="true" />} disabled>Tambah gestur</Button>
              <Badge color="brick" variant="light">Pratinjau</Badge>
            </Group>
          }
        />
        <Tabs className="admin-library-tabs" defaultValue="alphabet" color="evergreen">
          <Tabs.List>
            <Tabs.Tab value="alphabet">Alfabet</Tabs.Tab>
            <Tabs.Tab value="numbers" disabled>Angka</Tabs.Tab>
            <Tabs.Tab value="vocabulary" disabled>Kosakata</Tabs.Tab>
            <Tabs.Tab value="avatar-media" disabled>Media avatar</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="alphabet" pt="md">
            <SimpleGrid className="admin-library-grid" cols={{ base: 2, sm: 3, lg: 4 }} spacing="md">
              {libraryItems.map((item) => (
                <Paper className="admin-library-card" component="article" key={item.letter} p="sm" radius="md" withBorder>
                  <ThemeIcon className="admin-library-letter" color="evergreen" radius="md" size={72} variant="light" aria-label={`Huruf ${item.letter}`}>
                    <Text size="xl" fw={700}>{item.letter}</Text>
                  </ThemeIcon>
                  <Stack className="admin-library-card-copy" gap={4}>
                    <Title order={2} size="h5">Huruf {item.letter}</Title>
                    <Text c="dimmed" size="sm">{item.samples} sampel</Text>
                  </Stack>
                  <Group className="admin-library-card-actions" gap="xs">
                    <Button type="button" color="evergreen" size="xs" variant="light" disabled>Ubah</Button>
                    <Button type="button" color="brick" size="xs" variant="subtle" disabled>Hapus</Button>
                  </Group>
                </Paper>
              ))}
            </SimpleGrid>
            <Group justify="center" mt="lg">
              <Pagination total={2} value={1} disabled color="evergreen" />
            </Group>
          </Tabs.Panel>
        </Tabs>
        <Paper className="admin-library-editor" component="section" aria-labelledby="library-editor-title" p="md" radius="lg" withBorder>
          <Stack gap="md">
            <Title order={2} id="library-editor-title" size="h4">Tambah atau ubah gestur</Title>
            <SimpleGrid className="admin-library-fields" cols={{ base: 1, md: 3 }} spacing="md">
              <TextInput label="Label" placeholder="Contoh: A" disabled />
              <Select label="Kategori" placeholder="Pilih kategori" data={[]} disabled />
              <FileInput
                label="Media avatar atau video"
                placeholder="Pilih berkas"
                leftSection={<Upload size={16} aria-hidden="true" />}
                accept="image/*,video/*"
                disabled
              />
            </SimpleGrid>
            <Group className="admin-library-editor-actions" justify="flex-end">
              <Button type="button" color="evergreen" disabled>Simpan</Button>
              <Button type="button" variant="default" disabled>Batal</Button>
            </Group>
          </Stack>
        </Paper>
      </Stack>
    </AppShell>
  );
}

export function AdminLogsPage() {
  return (
    <AppShell role="admin" active="/dashboard/admin/logs">
      <Stack className="admin-page admin-logs-page" gap="lg">
        <AdminTitle title="Log translasi" />
        <SimpleGrid className="admin-metrics" cols={{ base: 2, sm: 4 }} spacing="sm">
          {[
            { label: "FPS rata-rata", value: "18" },
            { label: "Latensi rata-rata", value: "420 ms" },
            { label: "Akurasi deteksi", value: "91%" },
            { label: "Galat WebSocket", value: "0,8%" },
          ].map((metric) => (
            <Paper className="log-metric" key={metric.label} p="md" radius="md" withBorder>
              <Text c="dimmed" size="sm">{metric.label}</Text>
              <Title order={2} size="h3" c="evergreen.8">{metric.value}</Title>
            </Paper>
          ))}
        </SimpleGrid>
        <Paper className="admin-log-filters" component="section" aria-label="Filter log translasi" p="md" radius="lg" withBorder>
          <Group align="flex-end" gap="sm" wrap="wrap">
            <Select aria-label="Tanggal" placeholder="Tanggal" data={[{ value: "7", label: "7 hari terakhir" }]} disabled />
            <Select aria-label="Arah" placeholder="Arah" data={[{ value: "sign", label: "Isyarat ke teks" }, { value: "voice", label: "Suara ke isyarat" }]} disabled />
            <Select aria-label="Status" placeholder="Status" data={[{ value: "success", label: "Berhasil" }, { value: "error", label: "Tidak dikenali" }]} disabled />
            <Button className="admin-export-button" type="button" color="evergreen" variant="outline" leftSection={<Download size={16} aria-hidden="true" />} disabled>
              Ekspor CSV
            </Button>
          </Group>
        </Paper>
        <Paper className="admin-log-table" p={0} radius="lg" withBorder>
          <Table.ScrollContainer minWidth={940}>
            <Table className="admin-data-table" aria-label="Log translasi contoh" highlightOnHover verticalSpacing="sm">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Waktu</Table.Th>
                  <Table.Th>Pengguna</Table.Th>
                  <Table.Th>Arah</Table.Th>
                  <Table.Th>Masukan</Table.Th>
                  <Table.Th>Hasil</Table.Th>
                  <Table.Th>Keyakinan</Table.Th>
                  <Table.Th>Latensi</Table.Th>
                  <Table.Th>Status</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {activityRows.map((item) => (
                  <Table.Tr key={`${item.time}-${item.user}`}>
                    <Table.Td>{item.time}</Table.Td>
                    <Table.Td>{item.user}</Table.Td>
                    <Table.Td>
                      <Badge color={item.direction.startsWith("Isyarat") ? "evergreen" : "brick"} variant="light">
                        {item.direction}
                      </Badge>
                    </Table.Td>
                    <Table.Td>{item.input}</Table.Td>
                    <Table.Td>{item.result}</Table.Td>
                    <Table.Td>{item.confidence}</Table.Td>
                    <Table.Td>{item.latency}</Table.Td>
                    <Table.Td>
                      <Badge color={item.status === "Berhasil" ? "evergreen" : "brick"} variant="light">
                        {item.status}
                      </Badge>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Paper>
        <Group justify="center">
          <Pagination total={2} value={1} disabled color="evergreen" />
        </Group>
      </Stack>
    </AppShell>
  );
}