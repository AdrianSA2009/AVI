"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Anchor, Button, Paper, Stack, Text, Title } from "@mantine/core";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="state-page">
      <Paper className="state-card" role="alert" p="xl" radius="lg" shadow="sm">
        <Stack align="center" gap="md">
          <span className="state-icon" aria-hidden="true">!</span>
          <Title order={1} ta="center">Terjadi kesalahan</Title>
          <Text c="dimmed" ta="center">Halaman gagal ditampilkan. Coba lagi.</Text>
          <Button type="button" onClick={() => retry()} size="md">Coba lagi</Button>
          <Anchor component={Link} href="/" c="teal">Ke halaman masuk</Anchor>
        </Stack>
      </Paper>
    </main>
  );
}
