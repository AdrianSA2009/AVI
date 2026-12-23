"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Group, Paper, Stack, Text, TextInput } from "@mantine/core";
import SignAvatar, { type SignAvatarHandle } from "@/components/sign-avatar";
import { UNSUPPORTED_FINGERSPELLING_LETTERS } from "@/components/sign-avatar/fbx-fingerspelling";
import { PROCEDURAL_HAND_URL } from "@/components/sign-avatar/procedural-hand/build-hand";
import { PROCEDURAL_HAND_POSES } from "@/components/sign-avatar/procedural-hand/poses";
import { prepareSpelling } from "./spelling";

export type AvatarRequest = { id: number; text: string; interrupt?: boolean };

export function AvatarTextPlayer({ request = null }: { request?: AvatarRequest | null }) {
  const api = useRef<SignAvatarHandle>(null);
  const queue = useRef<string[]>([]);
  const draining = useRef(false);
  const [text, setText] = useState("SIBI");
  const [status, setStatus] = useState("");

  // `skipUnsupported` is for chat messages: a message with J or Z is still spelled, minus those letters.
  const play = async (value: string, skipUnsupported = false) => {
    const prepared = prepareSpelling(value, UNSUPPORTED_FINGERSPELLING_LETTERS, { skipUnsupported });
    if (prepared.error) {
      setStatus(prepared.error);
      return;
    }
    if (!api.current) {
      setStatus("Avatar belum selesai dimuat.");
      return;
    }
    const note = prepared.notes.length ? ` ${prepared.notes.join(" ")}` : "";
    setStatus(`Sedang mengeja "${prepared.text}" dengan pose alfabet...${note}`);
    const completed = await api.current.playSequence([...prepared.text.replace(/\s/g, "")], {
      fingerspellFallback: false,
      gapMs: 500,
      returnToRest: false,
    });
    setStatus(completed ? `Selesai mengeja "${prepared.text}".${note}` : "Pemutaran pose dihentikan.");
  };

  // Messages play one after another; an explicit request (`interrupt`) replaces whatever is playing.
  const drain = async () => {
    if (draining.current) return;
    draining.current = true;
    while (queue.current.length) await play(queue.current.shift() as string, true);
    draining.current = false;
  };

  useEffect(() => {
    if (!request) return;
    if (request.interrupt) {
      queue.current = [];
      api.current?.stop();
    }
    queue.current.push(request.text);
    void drain();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new request should trigger playback
  }, [request]);

  return (
    <Stack className="avatar-text-player" gap="sm">
      <Paper className="avatar-model-stage" p={0} radius="md">
        <SignAvatar
          apiRef={api}
          autoPlay={false}
          height={320}
          background="#104b46"
          cameraPosition={[0, 0, -1]}
          modelUrl={PROCEDURAL_HAND_URL}
          startBone="RightHand"
          poses={PROCEDURAL_HAND_POSES}
          onWarning={setStatus}
          onFinish={() => setStatus("Pose ejaan selesai diputar.")}
        />
      </Paper>
      <TextInput label="Teks untuk dieja dengan bahasa isyarat" id="avatar-spelling-text" value={text} maxLength={60} onChange={(event) => setText(event.currentTarget.value)} size="md" />
      <Group className="avatar-playback-actions">
        <Button type="button" size="md" color="evergreen" onClick={() => void play(text)}>Eja teks</Button>
        <Button variant="outline" color="teal" size="md" type="button" onClick={() => { queue.current = []; api.current?.stop(); setStatus("Pemutaran dihentikan."); }}>Berhenti</Button>
      </Group>
      <Text className="avatar-data-notice" size="sm">Teks dieja huruf demi huruf dengan pose alfabet eksperimental, bukan diterjemahkan maknanya. J dan Z yang memerlukan gerakan khusus belum didukung. Kamera tidak mengendalikan avatar.</Text>
      {status && <Text className="avatar-playback-status" size="sm" role="status">{status}</Text>}
    </Stack>
  );
}
