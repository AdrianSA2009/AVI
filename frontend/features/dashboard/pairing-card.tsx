"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Hand } from "lucide-react";
import { Badge, Button, Center, Group, Paper, SegmentedControl, Stack, Text, TextInput, ThemeIcon, Title } from "@mantine/core";

import {
  ConversationError,
  createConversation,
  getCurrentConversation,
  joinConversation,
  leaveConversation,
  type Conversation,
} from "@/services/conversations";

type Tab = "random" | "person" | "code";

const tabs: { value: Tab; label: string }[] = [
  { value: "random", label: "Acak" },
  { value: "person", label: "Pilih orang" },
  { value: "code", label: "Kode" },
];

const samplePeople = ["Contoh pengguna A", "Contoh pengguna B"];

const POLL_INTERVAL_MS = 2000;

export function PairingCard({ connecting, onConnect, onCancel, onPreview, onPaired }: {
  connecting: boolean;
  onConnect: () => void;
  onCancel: () => void;
  onPreview: () => void;
  onPaired: (conversation: Conversation) => void;
}) {
  const [tab, setTab] = useState<Tab>("code");
  const [code, setCode] = useState("");
  const [waiting, setWaiting] = useState<Conversation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const pairedRef = useRef(onPaired);
  useEffect(() => {
    pairedRef.current = onPaired;
  });

  const fail = (cause: unknown) => setError(cause instanceof ConversationError ? cause.message : "Terjadi kesalahan. Coba lagi.");

  const accept = useCallback((conversation: Conversation) => {
    if (conversation.status === "active") pairedRef.current(conversation);
    else if (conversation.status === "waiting") setWaiting(conversation);
    else setWaiting(null);
  }, []);

  // Resume a session that is still open, e.g. after a page reload.
  useEffect(() => {
    getCurrentConversation().then(accept).catch(() => undefined);
  }, [accept]);

  // While waiting for the partner, ask the server whether someone joined.
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      getCurrentConversation().then(accept).catch((cause) => {
        if (cause instanceof ConversationError && cause.status === 404) {
          setWaiting(null);
          setError("Kode sesi sudah kedaluwarsa. Buat kode baru.");
        }
      });
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [waiting, accept]);

  const run = async (action: () => Promise<Conversation>) => {
    setBusy(true);
    setError("");
    try {
      accept(await action());
    } catch (cause) {
      fail(cause);
    } finally {
      setBusy(false);
    }
  };

  const copyCode = async () => {
    if (!waiting?.code) return;
    try {
      await navigator.clipboard.writeText(waiting.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Kode tidak dapat disalin. Salin secara manual.");
    }
  };

  const cancelWaiting = async () => {
    if (!waiting) return;
    setBusy(true);
    try {
      await leaveConversation(waiting.id);
      setWaiting(null);
    } catch (cause) {
      fail(cause);
    } finally {
      setBusy(false);
    }
  };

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
              Buat kode sesi lalu bagikan ke lawan bicara, atau masukkan kode dari mereka.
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
            {waiting?.code ? (
              <Paper className="pairing-code" p="md" radius="md" withBorder aria-live="polite">
                <Stack gap="sm">
                  <Group justify="space-between" align="center" wrap="nowrap">
                    <Stack gap={2} ta="left">
                      <Text size="xs" c="dimmed" fw={500}>Kode sesi Anda</Text>
                      <Text size="xl" fw={700} c="evergreen.8" lh={1.2} style={{ letterSpacing: "0.12em" }}>{waiting.code}</Text>
                    </Stack>
                    <Button type="button" variant="outline" size="xs" onClick={copyCode}>{copied ? "Tersalin" : "Salin kode"}</Button>
                  </Group>
                  <Text size="sm" c="dimmed">Menunggu lawan bicara memasukkan kode ini. Kode berlaku 15 menit.</Text>
                  <Button type="button" variant="outline" color="red" size="sm" loading={busy} onClick={cancelWaiting}>Batalkan sesi</Button>
                </Stack>
              </Paper>
            ) : (
              <Button type="button" fullWidth size="md" loading={busy} onClick={() => run(createConversation)}>Buat kode sesi</Button>
            )}
            <form className="pairing-form" onSubmit={(event) => { event.preventDefault(); run(() => joinConversation(code)); }}>
              <Stack gap="sm">
                <TextInput
                  id="pairing-code-input"
                  label="atau masukkan kode dari lawan bicara"
                  value={code}
                  required
                  pattern="[A-Za-z0-9]{6}"
                  title="6 huruf atau angka, contoh: K7M2QX"
                  placeholder="Contoh: K7M2QX"
                  maxLength={6}
                  size="md"
                  autoComplete="off"
                  disabled={waiting !== null}
                  onChange={(event) => setCode(event.currentTarget.value.toUpperCase())}
                />
                <Button type="submit" fullWidth size="md" loading={busy} disabled={waiting !== null}>Hubungkan</Button>
              </Stack>
            </form>
            {error && <Text c="red.8" size="sm" role="alert">{error}</Text>}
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
          <Badge variant="light" color="gray" size="md">{tab === "code" ? "Pairing kode sesi aktif · pesan lewat WebSocket" : "Pratinjau: pencarian lawan bicara belum tersedia"}</Badge>
        </Center>
      </Stack>
    </Paper>
  );
}
