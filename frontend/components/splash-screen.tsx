import { Loader, Paper, Stack, Text } from "@mantine/core";

export function SplashScreen() {
  return (
    <Paper className="splash" role="status" shadow="md" p="xl" radius="lg">
      <Stack align="center" gap="md">
        <Text fw={700} size="lg">Translasi SIBI</Text>
        <Loader color="teal" size="md" />
        <Text c="dimmed" size="sm">Memuat...</Text>
      </Stack>
    </Paper>
  );
}
