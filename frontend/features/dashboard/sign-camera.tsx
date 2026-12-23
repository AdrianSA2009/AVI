"use client";

import { useEffect, useRef, useState } from "react";
import { Badge, Box, Button, Group, Paper, Text } from "@mantine/core";
import { createRecognizer } from "./recognition";

const API_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000/api/v1";
const FRAME_INTERVAL_MS = 400;
type Prediction = { label: string; confidence: number };

export function SignCamera({ onRecognized }: { onRecognized?: (label: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const busyRef = useRef(false);
  const recognizerRef = useRef(createRecognizer());
  const onRecognizedRef = useRef(onRecognized);
  useEffect(() => {
    onRecognizedRef.current = onRecognized;
  });
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("Kamera belum terhubung");
  const [predictions, setPredictions] = useState<Prediction[]>([]);

  useEffect(() => {
    if (!running) return;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let active = true;
    recognizerRef.current.reset();

    const predict = async () => {
      if (!active) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2 || busyRef.current) {
        timer = setTimeout(predict, FRAME_INTERVAL_MS);
        return;
      }
      busyRef.current = true;
      try {
        canvas.width = Math.min(video.videoWidth, 640);
        canvas.height = Math.round(video.videoHeight * (canvas.width / video.videoWidth));
        canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.75));
        if (!blob) throw new Error("Gagal mengambil frame kamera");
        const form = new FormData();
        form.append("image", blob, "frame.jpg");
        const response = await fetch(`${API_URL}/predict-word`, { method: "POST", body: form, credentials: "include" });
        const body = await response.json();
        if (!response.ok) throw new Error(body.detail ?? "Prediksi gagal");
        if (active) {
          const nextPredictions = body.predictions as Prediction[];
          setPredictions(nextPredictions);
          setError("");
          const accepted = recognizerRef.current.push(nextPredictions[0] ?? null);
          if (accepted) {
            onRecognizedRef.current?.(accepted);
            setStatus(`Masuk ke draf: ${accepted}`);
          } else {
            setStatus(nextPredictions.length ? "Kata terdeteksi" : "Kata belum terdeteksi");
          }
        }
      } catch (cause) {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Tidak dapat menghubungi backend");
          setStatus("Backend tidak tersedia");
        }
      } finally {
        busyRef.current = false;
        if (active) timer = setTimeout(predict, FRAME_INTERVAL_MS);
      }
    };

    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("Kamera perlu localhost atau HTTPS");
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
        if (!active) { stream.getTracks().forEach((track) => track.stop()); return; }
        if (!videoRef.current) throw new Error("Pratinjau kamera tidak tersedia");
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setStatus("Kamera aktif — mengenali kata");
        predict();
      } catch (cause) {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Akses kamera gagal");
          setStatus("Kamera gagal dibuka");
          setRunning(false);
        }
      }
    };
    start();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
      busyRef.current = false;
    };
  }, [running]);

  const best = predictions.reduce<Prediction | null>((current, item) => !current || item.confidence > current.confidence ? item : current, null);

  return (
    <Box className="sign-camera">
      <Group className="camera-stage-topline" justify="space-between" gap="xs" wrap="wrap">
        <Badge color={running ? "teal" : "gray"} variant="light" size="sm">{status}</Badge>
        <Badge className="detection-badge" color={best ? "green" : "gray"} variant="filled" size="sm">{best ? `${best.label} · ${Math.round(best.confidence * 100)}%` : "MENUNGGU ISYARAT"}</Badge>
      </Group>
      <video ref={videoRef} className={`sign-camera-video${running ? " is-active" : ""}`} muted playsInline aria-label="Pratinjau kamera SIBI" />
      {!running && (
        <Box className="sign-camera-placeholder" aria-hidden="true">
          <Text component="span" className="gesture-frame-label" size="xs" fw={700}>AREA DETEKSI</Text>
          <Text component="span" className="gesture-frame-mark" size="xl" fw={700}>+</Text>
          <Text component="span" className="sign-camera-prompt" size="sm">Aktifkan kamera untuk mulai deteksi</Text>
        </Box>
      )}
      <canvas ref={canvasRef} hidden />
      {error && <Paper className="sign-camera-error" role="alert" p="sm" radius="sm">{error}</Paper>}
      <Group className="camera-stage-bottomline" justify="space-between" align="center" gap="sm" wrap="wrap">
        <Text component="span" size="sm" aria-live="polite">{best ? `Kata dikenali: ${best.label}` : "Kenali kosakata SIBI"}</Text>
        <Button size="sm" variant={running ? "outline" : "filled"} color={running ? "red" : "teal"} type="button" onClick={() => { setError(""); setPredictions([]); setRunning((value) => !value); }}>
          {running ? "Matikan kamera" : "Mulai kamera"}
        </Button>
      </Group>
    </Box>
  );
}
