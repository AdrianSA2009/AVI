"use client";

import { useRef, useState } from "react";
import { Button, Group, Paper, Stack, Text, TextInput } from "@mantine/core";
import SignAvatar, { type SignAvatarHandle } from "@/components/sign-avatar";
import { UNSUPPORTED_FINGERSPELLING_LETTERS } from "@/components/sign-avatar/fbx-fingerspelling";
import { PROCEDURAL_HAND_URL } from "@/components/sign-avatar/procedural-hand/build-hand";
import { PROCEDURAL_HAND_POSES } from "@/components/sign-avatar/procedural-hand/poses";

export function AvatarTextPlayer() {
  const api = useRef<SignAvatarHandle>(null);
  const [text, setText] = useState("SIBI");
  const [status, setStatus] = useState("");
  const play = async () => {
    const value = text;
    const normalized = value.toUpperCase();
    if (!/^[a-zA-Z ]{1,60}$/.test(value) || !normalized.trim()) {
      setStatus("Masukkan huruf A-Z dan spasi saja.");
      return;
    }
    const unsupported = UNSUPPORTED_FINGERSPELLING_LETTERS.filter((letter) => normalized.includes(letter));
    if (unsupported.length) {
      setStatus(`Huruf ${unsupported.join(", ")} membutuhkan gerakan khusus dan belum tersedia pada model.`);
      return;
    }

    if (!api.current) {
      setStatus("Avatar belum selesai dimuat.");
      return;
    }

    setStatus(`Sedang mengeja "${normalized.trim()}" dengan pose alfabet...`);
    const completed = await api.current.playSequence([...normalized.replace(/\s/g, "")], {
      fingerspellFallback: false,
      gapMs: 500,
      returnToRest: false,
    });
    setStatus(completed ? `Selesai mengeja "${normalized.trim()}".` : "Pemutaran pose dihentikan.");
  };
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
        <Button type="button" size="md" color="evergreen" onClick={() => void play()}>Eja teks</Button>
        <Button variant="outline" color="teal" size="md" type="button" onClick={() => { api.current?.stop(); setStatus("Pemutaran dihentikan."); }}>Berhenti</Button>
      </Group>
      <Text className="avatar-data-notice" size="sm">Teks dieja huruf demi huruf dengan pose alfabet eksperimental, bukan diterjemahkan maknanya. J dan Z yang memerlukan gerakan khusus belum didukung. Kamera tidak mengendalikan avatar.</Text>
      {status && <Text className="avatar-playback-status" size="sm" role="status">{status}</Text>}
    </Stack>
  );
}
