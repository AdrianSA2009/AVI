"use client";

import { useEffect, useRef, useState } from "react";
import { Accordion, Badge, Box, Button, Grid, Group, Paper, ScrollArea, Stack, Switch, Text, Title } from "@mantine/core";
import { SignComposer, VoiceComposer } from "@/components/chat/composers";
import { EmptyConversation, MessageBubble, SessionHeader, SystemMessage, TypingIndicator } from "@/components/chat/messages";
import { useCurrentUser } from "@/components/auth-session";
import type { ChatMessage, ChatRole, MessageSource } from "@/components/chat/types";
import {
  leaveConversation,
  openConversationSocket,
  type Conversation,
  type ConnectionState,
  type ConversationSocket,
  type ServerMessage,
} from "@/services/conversations";
import { AvatarTextPlayer, type AvatarRequest } from "./avatar-text-player";
import { PairingCard } from "./pairing-card";
import { appendToDraft } from "./recognition";
import { SignCamera } from "./sign-camera";

type Phase = "pairing" | "chat";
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
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [notice, setNotice] = useState("");

  const partnerName = conversation?.members.find((member) => member.role !== role)?.name;

  const me = useCurrentUser();
  const socketRef = useRef<ConversationSocket | null>(null);
  const [connection, setConnection] = useState<ConnectionState>("connecting");
  const [partnerOnline, setPartnerOnline] = useState(false);
  const [chatError, setChatError] = useState("");
  const [draft, setDraft] = useState("");
  const [avatarRequest, setAvatarRequest] = useState<AvatarRequest | null>(null);
  const requestCounter = useRef(0);
  const [autoPlay, setAutoPlay] = useState(() => typeof window !== "undefined" && window.localStorage.getItem("sibi-avatar-autoplay") === "1");
  const autoPlayRef = useRef(autoPlay);
  useEffect(() => {
    autoPlayRef.current = autoPlay;
  }, [autoPlay]);

  const requestAvatar = (text: string, interrupt: boolean) => {
    requestCounter.current += 1;
    setAvatarRequest({ id: requestCounter.current, text, interrupt });
  };
  const playMessage = (id: string) => {
    const message = messages.find((item) => item.id === id);
    if (message) requestAvatar(message.text, true);
  };
  const changeAutoPlay = (value: boolean) => {
    setAutoPlay(value);
    window.localStorage.setItem("sibi-avatar-autoplay", value ? "1" : "0");
  };

  // Real conversation: history and new messages arrive over a WebSocket.
  useEffect(() => {
    if (!conversation || !me) return;
    const partnerId = conversation.members.find((member) => member.id !== me.id)?.id;
    const toMessage = (item: ServerMessage): ChatMessage => ({
      id: `m-${item.id}`,
      own: item.sender_id === me.id,
      source: item.source,
      text: item.text,
      time: new Date(item.created_at).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
      status: "received",
    });
    const socket = openConversationSocket(conversation.id, {
      onState: setConnection,
      onEnded: () => {
        setConversation(null);
        setMessages([]);
        setNotice("Sesi telah berakhir.");
        setPhase("pairing");
      },
      onEvent: (event) => {
        if (event.type === "history") {
          setMessages(event.messages.map(toMessage));
          setPartnerOnline(partnerId !== undefined && event.online.includes(partnerId));
          setChatError("");
        } else if (event.type === "message") {
          const incoming = toMessage(event.message);
          setMessages((current) => current.some((item) => item.id === incoming.id) ? current : [...current, incoming]);
          if (!incoming.own && autoPlayRef.current) requestAvatar(incoming.text, false);
        } else if (event.type === "presence" && event.user_id === partnerId) {
          setPartnerOnline(event.online);
        } else if (event.type === "error") {
          setChatError(event.detail);
        }
      },
    });
    socketRef.current = socket;
    return () => {
      socket.close();
      socketRef.current = null;
    };
  }, [conversation, me]);

  const endSession = () => {
    if (conversation) leaveConversation(conversation.id).catch(() => undefined);
    setConversation(null);
    setDraft("");
    show("empty");
    setPhase("pairing");
  };

  const show = (next: Scenario) => {
    setScenario(next);
    setMessages(sampleMessages(own, next));
  };

  const send = (text: string) => {
    if (conversation) {
      if (socketRef.current?.send(text)) setChatError("");
      else setChatError("Belum tersambung. Pesan belum terkirim, coba lagi sebentar.");
      return;
    }
    const time = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
    setMessages((current) => [...current, { id: crypto.randomUUID(), own: true, source: own, text, time, status: "preview" }]);
  };

  const retry = (id: string) => {
    setScenario("sample");
    setMessages((current) => current.map((item) => item.id === id ? { ...item, status: "preview" } : item));
  };

  if (phase !== "chat") {
    return (
      <Stack gap="sm" align="center">
        {notice && <Text c="dimmed" size="sm" role="status">{notice}</Text>}
        <PairingCard
          onPreview={() => { show("empty"); setPhase("chat"); }}
          onPaired={(paired) => { setNotice(""); setConversation(paired); show("empty"); setPhase("chat"); }}
        />
      </Stack>
    );
  }

  return (
    <Stack className="dashboard-page chat-page" gap="md">
      {!conversation && <Accordion className="chat-preview-controls" variant="separated" radius="md">
        <Accordion.Item value="preview">
          <Accordion.Control>
            <Group gap="sm">
              <Text size="sm" fw={600}>Contoh kondisi percakapan</Text>
              <Badge color="orange" variant="light" size="sm">Pratinjau</Badge>
            </Group>
          </Accordion.Control>
          <Accordion.Panel>
            <Stack gap="sm">
              <Text size="sm" c="dimmed">Pilih keadaan contoh untuk melihat bagaimana pesan dan status ditampilkan.</Text>
              <Group gap="xs">
                {scenarios.map((item) => (
                  <Button key={item.id} type="button" variant={scenario === item.id ? "light" : "default"} color="evergreen" size="sm" aria-pressed={scenario === item.id} onClick={() => show(item.id)}>{item.label}</Button>
                ))}
              </Group>
            </Stack>
          </Accordion.Panel>
        </Accordion.Item>
      </Accordion>}
      <Grid className="chat-layout" gap="lg" align="stretch">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <Stack className="chat-column" gap="md">
            <SessionHeader partnerSource={partner} onEnd={endSession} live={conversation ? { name: partnerName, online: partnerOnline, connection } : undefined} />
            <Paper className="chat-log" component="section" aria-label="Riwayat percakapan" p="md" radius="lg" withBorder>
              <ScrollArea className="chat-scroll" type="auto" offsetScrollbars>
                <Box component="ol" className="chat-list" aria-live="polite">
                  {conversation && partnerName && <SystemMessage>Terhubung dengan {partnerName}. Riwayat disimpan 30 hari.</SystemMessage>}
                  {!conversation && <SystemMessage>Pesan pratinjau · tidak dikirim ke lawan bicara</SystemMessage>}
                  {chatError && <SystemMessage tone="warning">{chatError}</SystemMessage>}
                  {!conversation && scenario === "failed" && <SystemMessage tone="warning">{role === "sign" ? "Gestur tidak dikenali. Ulangi isyarat." : "Pesan belum berhasil diterjemahkan."}</SystemMessage>}
                  {messages.length === 0 && <EmptyConversation role={own} />}
                  {messages.map((message) => <MessageBubble key={message.id} message={message} onRetry={retry} onPlay={conversation ? playMessage : undefined} />)}
                  {!conversation && scenario === "sample" && <TypingIndicator source={partner} />}
                </Box>
              </ScrollArea>
            </Paper>
            {role === "sign"
              ? <SignComposer onSend={send} draft={draft} onDraftChange={setDraft} disabled={conversation !== null && connection !== "open"} />
              : <VoiceComposer onSend={send} disabled={conversation !== null && connection !== "open"} />}
          </Stack>
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Stack className="chat-side" component="aside" aria-label={role === "sign" ? "Kamera dan pemutar isyarat" : "Visualisasi isyarat"} gap="md">
            {role === "sign" && (
              <Paper component="section" aria-labelledby="chat-camera-title" p="md" radius="lg" withBorder>
                <Stack gap="sm">
                  <Group justify="space-between" align="center">
                    <Title id="chat-camera-title" order={2} size="h4">Kamera</Title>
                    <Badge color="gray" variant="light" size="sm">Deteksi lokal</Badge>
                  </Group>
                  <Paper className="camera-stage" p={0} radius="md"><SignCamera onRecognized={(label) => setDraft((current) => appendToDraft(current, label))} /></Paper>
                </Stack>
              </Paper>
            )}
            <Paper component="section" aria-labelledby="chat-avatar-title" p="md" radius="lg" withBorder>
              <Stack gap="sm">
                <Title id="chat-avatar-title" order={2} size="h4">{role === "sign" ? "Pemutar isyarat lawan bicara" : "Visualisasi isyarat SIBI"}</Title>
                <AvatarTextPlayer request={avatarRequest} />
                {conversation && (
                  <Switch label="Putar otomatis pesan masuk" checked={autoPlay} onChange={(event) => changeAutoPlay(event.currentTarget.checked)} />
                )}
              </Stack>
            </Paper>
            <Paper className="chat-preview-note" p="sm" radius="md" withBorder>
              <Text c="dimmed" size="sm">
                {role === "sign" ? "Kamera mengenali kata dari 50 kelas SIBINet (tanpa alfabet). Hasil yang stabil masuk ke draf dan bisa diedit sebelum dikirim. " : ""}
                Pemutar di samping adalah pratinjau terpisah yang mengeja teks huruf demi huruf, bukan hasil kamera atau penerjemah kalimat.
              </Text>
            </Paper>
          </Stack>
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
