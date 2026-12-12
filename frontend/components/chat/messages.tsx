"use client";

import type { ReactNode } from "react";
import { Avatar, Badge, Button, Group, Loader, Paper, Stack, Text, ThemeIcon, Title } from "@mantine/core";
import { Hand, MessageCircle, RotateCcw } from "lucide-react";
import type { ChatMessage, MessageSource, MessageStatus } from "./types";

const statusText: Record<MessageStatus, string> = {
  received: "Diterima",
  sample: "Contoh",
  preview: "Pratinjau, tidak terkirim",
  translating: "Menerjemahkan…",
  failed: "Gagal terkirim",
};

export type SessionLive = { name?: string; online: boolean; connection: "connecting" | "open" | "reconnecting" };

export function SessionHeader({ partnerSource, onEnd, live }: { partnerSource: MessageSource; onEnd: () => void; live?: SessionLive }) {
  const partner = partnerSource === "sign" ? "Pengguna isyarat" : "Pengguna umum";
  const via = partnerSource === "sign" ? "isyarat" : "suara";
  const subtitle = !live
    ? `Pratinjau · lewat ${via}`
    : live.connection !== "open"
      ? "Menyambungkan ulang…"
      : `${live.online ? "Online" : "Sedang offline"} · lewat ${via}`;
  return (
    <Paper className={`chat-session is-${partnerSource}`} p="md" radius="lg" withBorder>
      <Group justify="space-between" wrap="wrap" gap="md">
        <Group gap="sm" wrap="nowrap">
          <Avatar color={partnerSource === "sign" ? "teal" : "orange"} radius="xl">{(live?.name ?? "L").charAt(0).toUpperCase()}</Avatar>
          <Stack className="chat-session-info" gap={0}>
            <Title order={2} size="h4">{live?.name ?? "Lawan bicara"}</Title>
            <Text size="sm" role={live ? "status" : undefined}>{subtitle}</Text>
          </Stack>
        </Group>
        <Group gap="xs" wrap="wrap">
          <Badge variant="light" color={partnerSource === "sign" ? "teal" : "orange"} size="sm">{partner}</Badge>
          <Button type="button" variant="subtle" color="red" size="sm" onClick={onEnd}>Akhiri sesi</Button>
        </Group>
      </Group>
    </Paper>
  );
}

export function SystemMessage({ tone = "info", children }: { tone?: "info" | "warning"; children: ReactNode }) {
  return (
    <Paper component="li" className={`chat-system is-${tone}`} p="xs" radius="md" withBorder>
      <Group gap="xs" wrap="nowrap">
        <Badge variant="light" color={tone === "warning" ? "orange" : "evergreen"} size="sm">
          {tone === "warning" ? "Perlu perhatian" : "Info"}
        </Badge>
        <Text size="sm">{children}</Text>
      </Group>
    </Paper>
  );
}

export function MessageBubble({ message, onRetry, onPlay }: { message: ChatMessage; onRetry?: (id: string) => void; onPlay?: (id: string) => void }) {
  const { id, own, source, text, time, status } = message;
  const sender = own ? "Anda" : "Lawan bicara";
  const failed = status === "failed";
  return (
    <Paper component="li" className={`chat-message is-${source}${own ? " is-own" : ""} is-${status}`} p="sm" radius="md" withBorder>
      <Stack gap={6}>
        <Group justify="space-between" gap="xs" wrap="wrap">
          <Text size="xs" fw={600} c={failed ? "dark.7" : "white"}>{sender}</Text>
          <Badge color={failed ? "red" : "white"} variant={failed ? "light" : "outline"} size="xs">
            {source === "sign" ? "Isyarat" : "Suara atau teks"}
          </Badge>
        </Group>
        <Text size="md" fw={500} c={failed ? "dark.8" : "white"}>{text}</Text>
        <Group justify="space-between" gap="xs">
          <Text size="xs" c={failed ? "dark.5" : "white"}>{time} · {own && status === "received" ? "Terkirim" : statusText[status]}</Text>
          {onPlay && !failed && (
            <Button type="button" variant="subtle" color="white" size="xs" leftSection={<Hand size={14} aria-hidden="true" />} aria-label={`Putar pesan "${text}" di avatar`} onClick={() => onPlay(id)}>
              Putar di avatar
            </Button>
          )}
          {failed && onRetry && (
            <Button type="button" variant="subtle" color="red" size="xs" leftSection={<RotateCcw size={14} />} onClick={() => onRetry(id)}>
              Coba lagi
            </Button>
          )}
        </Group>
      </Stack>
    </Paper>
  );
}

export function TypingIndicator({ source }: { source: MessageSource }) {
  return (
    <Paper component="li" className="chat-typing" p="sm" radius="md" withBorder>
      <Group gap="sm">
        <Text size="sm">Lawan bicara sedang {source === "sign" ? "berisyarat" : "berbicara"}…</Text>
        <Loader type="dots" size={18} color="evergreen" aria-label="Sedang mengetik" />
      </Group>
    </Paper>
  );
}

export function EmptyConversation({ role }: { role: MessageSource }) {
  return (
    <Paper component="li" className="chat-empty" p="xl" radius="lg" withBorder>
      <Stack align="center" gap="sm">
        <ThemeIcon size={52} radius="xl" color="evergreen" variant="light" aria-hidden="true">
          <MessageCircle size={24} />
        </ThemeIcon>
        <Title order={3} size="h4" c="evergreen.8">Belum ada percakapan</Title>
        <Text c="dimmed" size="sm" ta="center">
          {role === "sign" ? "Tulis draf di bawah. Hasil deteksi huruf tampil di panel kamera." : "Ketik pesan di bawah untuk mencoba tampilan percakapan."}
        </Text>
      </Stack>
    </Paper>
  );
}
