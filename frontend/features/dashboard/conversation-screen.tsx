"use client";

import { useEffect, useRef, useState } from "react";
import { Badge, Box, Grid, Group, Paper, ScrollArea, Stack, Switch, Text, Title } from "@mantine/core";
import { SignComposer, VoiceComposer } from "@/components/chat/composers";
import { EmptyConversation, MessageBubble, SessionHeader, SystemMessage } from "@/components/chat/messages";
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
export function ConversationScreen({ role }: { role: ChatRole }) {
  const own: MessageSource = role === "sign" ? "sign" : "voice";
  const partner: MessageSource = role === "sign" ? "voice" : "sign";
  const [phase, setPhase] = useState<Phase>("pairing");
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
    setPhase("pairing");
  };

  const send = (text: string) => {
    if (!conversation) return;
    if (socketRef.current?.send(text)) setChatError("");
    else setChatError("Belum tersambung. Pesan belum terkirim, coba lagi sebentar.");
  };

  if (phase !== "chat") {
    return (
      <Stack gap="sm" align="center">
        {notice && <Text c="dimmed" size="sm" role="status">{notice}</Text>}
        <PairingCard
          onPaired={(paired) => { setNotice(""); setConversation(paired); setPhase("chat"); }}
        />
      </Stack>
    );
  }

  return (
    <Stack className="dashboard-page chat-page" gap="md">
      <Grid className="chat-layout" gap="lg" align="stretch">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <Stack className="chat-column" gap="md">
            <SessionHeader partnerSource={partner} onEnd={endSession} live={{ name: partnerName, online: partnerOnline, connection }} />
            <Paper className="chat-log" component="section" aria-label="Riwayat percakapan" p="md" radius="lg" withBorder>
              <ScrollArea className="chat-scroll" type="auto" offsetScrollbars>
                <Box component="ol" className="chat-list" aria-live="polite">
                  {chatError && <SystemMessage tone="warning">{chatError}</SystemMessage>}
                  {messages.length === 0 && <EmptyConversation role={own} />}
                  {messages.map((message) => <MessageBubble key={message.id} message={message} onPlay={playMessage} />)}
                </Box>
              </ScrollArea>
            </Paper>
            {role === "sign"
              ? <SignComposer onSend={send} draft={draft} onDraftChange={setDraft} disabled={connection !== "open"} />
              : <VoiceComposer onSend={send} disabled={connection !== "open"} />}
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
                <Switch label="Putar otomatis pesan masuk" checked={autoPlay} onChange={(event) => changeAutoPlay(event.currentTarget.checked)} />
              </Stack>
            </Paper>
            <Paper className="chat-preview-note" p="sm" radius="md" withBorder>
              <Text c="dimmed" size="sm">
                {role === "sign" ? "Kamera mengenali kata dari 50 kelas SIBINet (tanpa alfabet). Hasil yang stabil masuk ke draf dan bisa diedit sebelum dikirim. " : ""}
                Pemutar mengeja teks huruf demi huruf, bukan hasil kamera atau penerjemah kalimat.
              </Text>
            </Paper>
          </Stack>
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
