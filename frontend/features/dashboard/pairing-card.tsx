"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Hand } from "lucide-react";
import { Button, Center, Group, Loader, Paper, SegmentedControl, Stack, Text, TextInput, ThemeIcon, Title } from "@mantine/core";

import {
  ConversationError,
  createConversation,
  getCurrentConversation,
  joinConversation,
  leaveConversation,
  startRandomSearch,
  type Conversation,
} from "@/services/conversations";

type Tab = "random" | "code";

const tabs: { value: Tab; label: string }[] = [
  { value: "random", label: "Acak" },
  { value: "code", label: "Kode" },
];

const POLL_INTERVAL_MS = 2000;

export function PairingCard({ onPaired }: {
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
          setError("Waktu menunggu habis. Mulai lagi.");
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
      // The server already has an open session for this account (e.g. started in another tab): reopen it.
      if (cause instanceof ConversationError && cause.status === 409) {
        try {
          accept(await getCurrentConversation());
          setError("Akun ini sudah punya sesi berjalan, sesi itu dibuka kembali. Akun yang sama di dua tab browser dianggap satu pengguna.");
          return;
        } catch {
          // No session to resume after all: show the original message.
        }
      }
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

  // While searching or waiting, the card shows that session whichever tab was open before.
  const shownTab: Tab = waiting ? waiting.mode : tab;

  return (
    <Paper className="pairing-card" component="section" aria-labelledby="pairing-title" p="xl" radius="lg" withBorder>
      <Stack gap="lg">
        <SegmentedControl
          aria-label="Cara menghubungkan"
          value={shownTab}
          disabled={waiting !== null}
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
          {shownTab === "code" && (
            <Text c="dimmed" size="sm" ta="center">
              Buat kode sesi lalu bagikan ke lawan bicara, atau masukkan kode dari mereka.
            </Text>
          )}
          {shownTab === "random" && (
            <Text c="dimmed" size="sm" ta="center">
              Dipasangkan secara acak dengan pengguna berperan berbeda yang sedang mencari.
            </Text>
          )}
        </Stack>

        {shownTab === "code" && (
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
            <form className="pairing-form" method="post" onSubmit={(event) => { event.preventDefault(); run(() => joinConversation(code)); }}>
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
        {shownTab === "random" && (
          <Stack gap="md">
            {waiting ? (
              <Paper className="pairing-code" p="md" radius="md" withBorder aria-live="polite">
                <Stack gap="sm" align="center">
                  <Loader type="dots" color="evergreen" aria-hidden="true" />
                  <Text fw={600}>Mencari lawan bicara…</Text>
                  <Text size="sm" c="dimmed" ta="center">Anda akan dipasangkan dengan pengguna berperan berbeda yang juga sedang mencari. Pencarian berhenti setelah 2 menit.</Text>
                  <Button type="button" variant="outline" color="red" size="sm" loading={busy} onClick={cancelWaiting}>Batalkan pencarian</Button>
                </Stack>
              </Paper>
            ) : (
              <Button type="button" fullWidth size="md" loading={busy} onClick={() => run(startRandomSearch)}>Cari lawan bicara</Button>
            )}
            {error && <Text c="red.8" size="sm" role="alert">{error}</Text>}
          </Stack>
        )}
      </Stack>
    </Paper>
  );
}
