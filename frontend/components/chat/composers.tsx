"use client";

import { useState, type FormEvent } from "react";
import { Mic } from "lucide-react";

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
    <form className="chat-composer" onSubmit={submit}>
      <div className="chat-composer-field">
        <label htmlFor="sign-draft">Draf pesan, boleh diedit sebelum dikirim</label>
        <input id="sign-draft" className="text-field" value={draft} maxLength={200} placeholder="Ketik draf pesan" onChange={(event) => setDraft(event.target.value)} />
      </div>
      <div className="chat-composer-actions">
        <button className="primary-button" type="submit" disabled={!draft.trim()}>Kirim</button>
        <button className="chat-outline-button" type="button" disabled={!draft} onClick={() => setDraft("")}>Ulangi</button>
      </div>
    </form>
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
    <form className="chat-composer is-voice" onSubmit={submit}>
      <div className="mode-switch" role="group" aria-label="Mode input">
        <button type="button" className={mode === "voice" ? "is-active" : ""} aria-pressed={mode === "voice"} onClick={() => setMode("voice")}>Suara</button>
        <button type="button" className={mode === "text" ? "is-active" : ""} aria-pressed={mode === "text"} onClick={() => setMode("text")}>Teks</button>
      </div>
      <div className="chat-composer-row">
        <div className="chat-composer-field">
          <label htmlFor="voice-draft">{mode === "voice" ? "Input suara belum tersedia" : "Pesan teks"}</label>
          <input id="voice-draft" className="text-field" value={mode === "voice" ? "" : text} maxLength={200} disabled={mode === "voice"} placeholder={mode === "voice" ? "Pilih Teks untuk mencoba" : "Ketik pesan"} onChange={(event) => setText(event.target.value)} />
        </div>
        {mode === "voice" && <button className="chat-mic-button" type="button" disabled aria-label="Mikrofon belum tersedia"><Mic aria-hidden="true" /></button>}
        <button className="primary-button" type="submit" disabled={mode !== "text" || !text.trim()}>Kirim</button>
      </div>
    </form>
  );
}
