"use client";

import Link from "next/link";
import { Anchor, Paper, Stack, Text, Title } from "@mantine/core";

export default function NotFound() {
  return (
    <main className="state-page">
      <Paper className="state-card" p="xl" radius="lg" shadow="sm">
        <Stack align="center" gap="md">
          <span className="state-icon" aria-hidden="true">?</span>
          <Title order={1} ta="center">Halaman tidak ditemukan</Title>
          <Text c="dimmed" ta="center">Alamat yang Anda buka tidak tersedia.</Text>
          <Anchor href="/" component={Link} size="md">Ke halaman masuk</Anchor>
        </Stack>
      </Paper>
    </main>
  );
}
