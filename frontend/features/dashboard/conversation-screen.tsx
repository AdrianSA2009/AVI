"use client";

import { useState } from "react";
import { SignComposer, VoiceComposer } from "@/components/chat/composers";
import { EmptyConversation, MessageBubble, SessionHeader, SystemMessage, TypingIndicator } from "@/components/chat/messages";
import type { ChatMessage, ChatRole, MessageSource } from "@/components/chat/types";
import { AvatarTextPlayer } from "./avatar-text-player";
import { PairingCard } from "./pairing-card";
import { SignCamera } from "./sign-camera";

type Phase = "pairing" | "connecting" | "chat";
type Scenario = "empty" | "sample" | "translating" | "failed";

const scenarios: { id: Scenario; label: string }[] = [
  { id: "empty", label: "Kosong" },
  { id: "sample", label: "Berisi contoh" },
  { id: "translating", label: "Menerjemahkan" },
  { id: "failed", label: "Gagal" },
];

function sampleMessages(own: MessageSource, scenario: Scenario): ChatMessage[] {
  if (scenario === "empty") return [];
  const partner: MessageSource = own === "sign" ? "voice" : "sign";
  const messages: ChatMessage[] = [
    { id: "sample-1", own: own === "sign", source: "sign", text: "Halo, nama saya Adrian.", time: "10.42", status: "sample" },
    { id: "sample-2", own: partner === "sign", source: "voice", text: "Senang bertemu dengan Anda.", time: "10.42", status: "sample" },
  ];
  if (scenario === "translating" || scenario === "failed") {
    messages.push({ id: "sample-3", own: true, source: own, text: "Selamat siang.", time: "10.43", status: scenario });
  }
  return messages;
}

export function ConversationScreen({ role }: { role: ChatRole }) {
  const own: MessageSource = role === "sign" ? "sign" : "voice";
  const partner: MessageSource = role === "sign" ? "voice" : "sign";
  const [phase, setPhase] = useState<Phase>("pairing");
  const [scenario, setScenario] = useState<Scenario>("empty");
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const show = (next: Scenario) => {
    setScenario(next);
    setMessages(sampleMessages(own, next));
  };

  const send = (text: string) => {
    const time = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
    setMessages((current) => [...current, { id: crypto.randomUUID(), own: true, source: own, text, time, status: "preview" }]);
  };

  const retry = (id: string) => {
    setScenario("sample");
    setMessages((current) => current.map((item) => item.id === id ? { ...item, status: "preview" } : item));
  };

  if (phase !== "chat") {
    return (
      <PairingCard
        connecting={phase === "connecting"}
        onConnect={() => setPhase("connecting")}
        onCancel={() => setPhase("pairing")}
        onPreview={() => { show("empty"); setPhase("chat"); }}
      />
    );
  }

  return (
    <div className="dashboard-page">
      <div className="chat-preview-controls" role="group" aria-label="Pratinjau status percakapan">
        <span>Pratinjau status:</span>
        {scenarios.map((item) => (
          <button key={item.id} type="button" aria-pressed={scenario === item.id} onClick={() => show(item.id)}>{item.label}</button>
        ))}
      </div>
      <div className="chat-layout">
        <section className="chat-column" aria-label="Percakapan">
          <SessionHeader partnerSource={partner} onEnd={() => { show("empty"); setPhase("pairing"); }} />
          <ol className="chat-list" aria-live="polite">
            <SystemMessage>Mode pratinjau: pesan tidak dikirim ke siapa pun</SystemMessage>
            {scenario === "failed" && <SystemMessage tone="warning">{role === "sign" ? "Gestur tidak dikenali. Ulangi isyarat." : "Pesan belum berhasil diterjemahkan."}</SystemMessage>}
            {messages.length === 0 && <EmptyConversation role={own} />}
            {messages.map((message) => <MessageBubble key={message.id} message={message} onRetry={retry} />)}
            {scenario === "sample" && <TypingIndicator source={partner} />}
          </ol>
          {role === "sign" ? <SignComposer onSend={send} /> : <VoiceComposer onSend={send} />}
        </section>
        <aside className="chat-side" aria-label={role === "sign" ? "Kamera dan pemutar isyarat" : "Visualisasi isyarat"}>
          {role === "sign" && (
            <section aria-labelledby="chat-camera-title">
              <h2 id="chat-camera-title">Kamera</h2>
              <div className="camera-stage"><SignCamera /></div>
            </section>
          )}
          <section aria-labelledby="chat-avatar-title">
            <h2 id="chat-avatar-title">{role === "sign" ? "Pemutar isyarat lawan bicara" : "Visualisasi isyarat SIBI"}</h2>
            <AvatarTextPlayer />
          </section>
          <p className="chat-preview-note">
            {role === "sign" ? "Deteksi kamera hanya untuk huruf statis dan belum mengisi draf secara otomatis. " : ""}
            Pemutar mengeja huruf demi huruf, bukan menerjemahkan kalimat.
          </p>
        </aside>
      </div>
    </div>
  );
}
