"use client";

import { useState } from "react";
import { Hand } from "lucide-react";
import { Badge, Button, Center, Group, Paper, SegmentedControl, Stack, Text, TextInput, ThemeIcon, Title } from "@mantine/core";

type Tab = "random" | "person" | "code";

const tabs: { value: Tab; label: string }[] = [
  { value: "random", label: "Acak" },
  { value: "person", label: "Pilih orang" },
  { value: "code", label: "Kode" },
];

const samplePeople = ["Contoh pengguna A", "Contoh pengguna B"];

export function PairingCard({ connecting, onConnect, onCancel, onPreview }: {
  connecting: boolean;
  onConnect: () => void;
  onCancel: () => void;
  onPreview: () => void;
}) {
  const [tab, setTab] = useState<Tab>("code");
  const [code, setCode] = useState("");

  if (connecting) {
    return (
      <Paper className="pairing-card" component="section" aria-live="polite" p="xl" radius="lg" withBorder>
        <Stack gap="md" align="center">
          <Title order={1} size="h3">Menghubungkan…</Title>
          <Text c="dimmed" size="sm" ta="center">
            Pencarian lawan bicara belum tersedia karena layanannya belum dibuat. Anda bisa membuka pratinjau tampilan percakapan.
          </Text>
          <Button type="button" fullWidth size="md" onClick={onPreview}>Buka pratinjau percakapan</Button>
          <Button type="button" variant="outline" color="teal" fullWidth size="md" onClick={onCancel}>Batalkan</Button>
        </Stack>
      </Paper>
    );
  }

  return (
    <Paper className="pairing-card" component="section" aria-labelledby="pairing-title" p="xl" radius="lg" withBorder>
      <Stack gap="lg">
        <SegmentedControl
          aria-label="Cara menghubungkan"
          value={tab}
          onChange={(value) => setTab(value as Tab)}
          data={tabs}
          fullWidth
          radius="md"
        />
        <Center>
          <ThemeIcon size={64} radius="xl" color="evergreen" variant="filled" aria-hidden="true">
            <Hand size={30} />
          </ThemeIcon>
        </Center>
        <Stack gap={6}>
          <Title order={1} id="pairing-title" ta="center" size="h3">Hubungkan dengan lawan bicara</Title>
          {tab === "code" && (
            <Text c="dimmed" size="sm" ta="center">
              Bagikan kode sesi ini ke lawan bicara, atau masukkan kode dari mereka.
            </Text>
          )}
          {tab === "random" && (
            <Text c="dimmed" size="sm" ta="center">
              Dipasangkan secara acak dengan pengguna yang sedang tersedia.
            </Text>
          )}
          {tab === "person" && (
            <Text c="dimmed" size="sm" ta="center">
              Pilih orang yang ingin diajak bicara. Daftar di bawah hanya contoh.
            </Text>
          )}
        </Stack>

        {tab === "code" && (
          <Stack gap="md">
            <Paper className="pairing-code" p="md" radius="md" withBorder>
              <Group justify="space-between" align="center" wrap="nowrap">
                <Stack gap={2} ta="left">
                  <Text size="xs" c="dimmed" fw={500}>Contoh kode sesi</Text>
                  <Text size="xl" fw={700} c="evergreen.8" lh={1.2}>SIBI-4827</Text>
                </Stack>
                <Button type="button" variant="outline" size="xs" disabled>Salin kode</Button>
              </Group>
            </Paper>
            <form className="pairing-form" onSubmit={(event) => { event.preventDefault(); onConnect(); }}>
              <Stack gap="sm">
                <TextInput
                  id="pairing-code-input"
                  label="atau masukkan kode dari lawan bicara"
                  value={code}
                  required
                  pattern="[Ss][Ii][Bb][Ii]-[0-9]{4}"
                  title="Format: SIBI-1234"
                  placeholder="Contoh: SIBI-1234"
                  maxLength={9}
                  size="md"
                  onChange={(event) => setCode(event.currentTarget.value)}
                />
                <Button type="submit" fullWidth size="md">Hubungkan</Button>
              </Stack>
            </form>
          </Stack>
        )}
        {tab === "random" && (
          <Button type="button" fullWidth size="md" onClick={onConnect}>Cari lawan bicara</Button>
        )}
        {tab === "person" && (
          <Stack gap="xs" component="ul" className="pairing-people">
            {samplePeople.map((name) => (
              <Paper component="li" key={name} p="sm" radius="md" withBorder>
                <Group justify="space-between" w="100%">
                  <Text size="sm" fw={500}>{name}</Text>
                  <Button type="button" variant="outline" size="xs" aria-label={`Pilih ${name}`} onClick={onConnect}>Pilih</Button>
                </Group>
              </Paper>
            ))}
          </Stack>
        )}
        <Center>
          <Badge variant="light" color="gray" size="md">Pratinjau: pencarian lawan bicara belum tersedia</Badge>
        </Center>
      </Stack>
    </Paper>
  );
}
