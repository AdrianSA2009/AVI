"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { Mic, MicOff } from "lucide-react";
import { ActionIcon, Alert, Button, Group, Paper, SegmentedControl, Stack, Text, TextInput } from "@mantine/core";

type ComposerProps = { onSend: (text: string) => void; disabled?: boolean };
type SignComposerProps = ComposerProps & { draft: string; onDraftChange: (value: string) => void };

// The Web Speech API is not in the TypeScript DOM typings; only what is used here is declared.
type SpeechResult = { readonly isFinal: boolean; readonly 0: { readonly transcript: string } };
type SpeechEvent = { readonly resultIndex: number; readonly results: ArrayLike<SpeechResult> };
type Recognizer = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type RecognizerConstructor = new () => Recognizer;

function speechRecognizer(): RecognizerConstructor | undefined {
  if (typeof window === "undefined") return undefined;
  const scope = window as unknown as { SpeechRecognition?: RecognizerConstructor; webkitSpeechRecognition?: RecognizerConstructor };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

const speechErrors: Record<string, string> = {
  "not-allowed": "Izin mikrofon ditolak. Izinkan mikrofon di pengaturan browser.",
  "service-not-allowed": "Izin mikrofon ditolak. Izinkan mikrofon di pengaturan browser.",
  "no-speech": "Suara tidak terdengar. Coba lagi.",
  "audio-capture": "Mikrofon tidak ditemukan.",
  network: "Pengenalan suara membutuhkan koneksi internet.",
};

export function SignComposer({ onSend, disabled = false, draft, onDraftChange }: SignComposerProps) {
  const setDraft = onDraftChange;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (disabled || !draft.trim()) return;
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
        <Button type="submit" color="evergreen" disabled={disabled || !draft.trim()} size="md">Kirim</Button>
        <Button variant="default" type="button" disabled={!draft} onClick={() => setDraft("")} size="md">Hapus draf</Button>
      </Group>
    </Paper>
  );
}

export function VoiceComposer({ onSend, disabled = false }: ComposerProps) {
  const [chosenMode, setMode] = useState<"voice" | "text">("voice");
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [speechError, setSpeechError] = useState("");
  const recognizerRef = useRef<Recognizer | null>(null);
  // Server render and first client render assume support; the real answer is read after hydration.
  const supported = useSyncExternalStore(() => () => undefined, () => speechRecognizer() !== undefined, () => true);
  const mode = supported ? chosenMode : "text";

  useEffect(() => () => recognizerRef.current?.stop(), []);

  const toggleListening = () => {
    if (listening) {
      recognizerRef.current?.stop();
      return;
    }
    const Recognizer = speechRecognizer();
    if (!Recognizer) return;
    const recognizer = new Recognizer();
    recognizer.lang = "id-ID";
    recognizer.continuous = false;
    recognizer.interimResults = true;
    recognizer.onresult = (event) => {
      let heard = "";
      for (let index = 0; index < event.results.length; index += 1) heard += event.results[index][0].transcript;
      setText(heard.slice(0, 200));
    };
    recognizer.onerror = (event) => setSpeechError(speechErrors[event.error] ?? "Pengenalan suara gagal. Coba lagi.");
    recognizer.onend = () => {
      setListening(false);
      recognizerRef.current = null;
    };
    setSpeechError("");
    setText("");
    recognizerRef.current = recognizer;
    try {
      recognizer.start();
      setListening(true);
    } catch {
      setSpeechError("Pengenalan suara tidak dapat dimulai. Coba lagi.");
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (disabled || !text.trim()) return;
    recognizerRef.current?.stop();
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
              { value: "voice", label: "Suara", disabled: !supported },
              { value: "text", label: "Teks" },
            ]}
            size="md"
          />
        </Group>
        {!supported && (
          <Alert color="orange" variant="light" title="Input suara tidak tersedia di browser ini">
            Gunakan Chrome atau Edge untuk input suara, atau ketik pesan.
          </Alert>
        )}
        {mode === "voice" && supported && (
          <Alert color="blue" variant="light" title="Suara diubah menjadi teks oleh browser">
            Di Chrome, audio dikirim ke layanan pengenalan suara Google. Hasilnya masuk ke kolom di bawah dan bisa diedit sebelum dikirim.
          </Alert>
        )}
        {speechError && <Alert color="red" variant="light" role="alert">{speechError}</Alert>}
        <Group className="chat-composer-fields" align="flex-end" gap="sm" wrap="wrap">
          <TextInput
            id="voice-draft"
            label={listening ? "Mendengarkan…" : "Pesan"}
            value={text}
            maxLength={200}
            placeholder={mode === "voice" ? "Tekan mikrofon lalu bicara" : "Ketik pesan"}
            onChange={(event) => setText(event.currentTarget.value)}
            style={{ flex: 1 }}
            size="md"
          />
          {mode === "voice" && supported && (
            <ActionIcon
              size={42}
              variant={listening ? "filled" : "default"}
              color={listening ? "red" : undefined}
              aria-pressed={listening}
              aria-label={listening ? "Berhenti mendengarkan" : "Mulai bicara"}
              onClick={toggleListening}
            >
              {listening ? <MicOff size={18} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}
            </ActionIcon>
          )}
          <Button type="submit" color="evergreen" disabled={disabled || !text.trim()} size="md">Kirim</Button>
        </Group>
      </Stack>
    </Paper>
  );
}
