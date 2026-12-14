import { Box, Loader, Stack, Text } from "@mantine/core";

export function SplashScreen() {
  return (
    <Box className="splash" role="status">
      <Stack align="center" gap="md">
        <Text c="white" fw={700} size="lg">Translasi SIBI</Text>
        <Loader color="evergreen.2" size="md" />
        <Text c="evergreen.1" size="sm">Memuat...</Text>
      </Stack>
    </Box>
  );
}
