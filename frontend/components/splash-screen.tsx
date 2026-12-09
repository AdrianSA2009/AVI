import { Loader, Paper, Stack, Text } from "@mantine/core";

export function SplashScreen() {
  return (
    <Paper className="splash" role="status" shadow="md" p="xl" radius="lg">
      <Stack align="center" gap="md">
        <Text c="white" fw={700} size="lg">Translasi SIBI</Text>
        <Loader color="evergreen.2" size="md" />
        <Text c="evergreen.1" size="sm">Memuat...</Text>
      </Stack>
    </Paper>
  );
}
