"use client";

import { useState, type FormEvent } from "react";
import { Mic } from "lucide-react";
import { ActionIcon, Alert, Button, Group, Paper, SegmentedControl, Stack, Text, TextInput } from "@mantine/core";

type ComposerProps = { onSend: (text: string) => void };

export function SignComposer({ onSend }: ComposerProps) {
  const [draft, setDraft] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.trim()) return;
    onSend(draft.trim());
    setDraft("");
  };
  return (
    <Paper component="form" className="chat-composer" aria-label="Kirim draf pesan" onSubmit={submit} p="md" radius="lg" withBorder>
      <Group className="chat-composer-fields" align="flex-end" gap="sm" wrap="wrap">
        <TextInput
          id="sign-draft"
          label="Draf pesan, boleh diedit sebelum dikirim"
          value={draft}
          maxLength={200}
          placeholder="Ketik draf pesan"
          onChange={(event) => setDraft(event.currentTarget.value)}
          style={{ flex: 1 }}
          size="md"
        />
        <Button type="submit" color="evergreen" disabled={!draft.trim()} size="md">Kirim</Button>
        <Button variant="default" type="button" disabled={!draft} onClick={() => setDraft("")} size="md">Hapus draf</Button>
      </Group>
    </Paper>
  );
}

export function VoiceComposer({ onSend }: ComposerProps) {
  const [mode, setMode] = useState<"voice" | "text">("voice");
  const [text, setText] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (mode !== "text" || !text.trim()) return;
    onSend(text.trim());
    setText("");
  };
  return (
    <Paper component="form" className="chat-composer is-voice" aria-label="Kirim pesan suara atau teks" onSubmit={submit} p="md" radius="lg" withBorder>
      <Stack gap="sm">
        <Group justify="space-between" align="center" gap="sm" wrap="wrap">
          <Text size="sm" fw={600}>Cara mengirim</Text>
          <SegmentedControl
            aria-label="Mode input"
            value={mode}
            onChange={(value) => setMode(value as "voice" | "text")}
            data={[
              { value: "voice", label: "Suara" },
              { value: "text", label: "Teks" },
            ]}
            size="md"
          />
        </Group>
        {mode === "voice" && (
          <Alert color="orange" variant="light" title="Input suara belum tersedia">
            Pilih mode teks untuk mencoba alur pratinjau percakapan.
          </Alert>
        )}
        <Group className="chat-composer-fields" align="flex-end" gap="sm" wrap="wrap">
          <TextInput
            id="voice-draft"
            label="Pesan teks"
            value={mode === "voice" ? "" : text}
            maxLength={200}
            disabled={mode === "voice"}
            placeholder={mode === "voice" ? "Pilih Teks untuk mencoba" : "Ketik pesan"}
            onChange={(event) => setText(event.currentTarget.value)}
            style={{ flex: 1 }}
            size="md"
          />
          {mode === "voice" && (
            <ActionIcon size={42} variant="default" disabled aria-label="Mikrofon belum tersedia">
              <Mic size={18} aria-hidden="true" />
            </ActionIcon>
          )}
          <Button type="submit" color="evergreen" disabled={mode !== "text" || !text.trim()} size="md">Kirim</Button>
        </Group>
      </Stack>
    </Paper>
  );
}
