import { Box, Paper, SimpleGrid, Skeleton, Stack } from "@mantine/core";

function ChatSkeleton() {
  return (
    <Box className="chat-skeleton">
      <Stack className="chat-skeleton-column" gap="md">
        <Skeleton height={64} radius="lg" />
        <Skeleton className="is-message" height={52} radius="lg" />
        <Skeleton className="is-message is-reply" height={52} radius="lg" />
        <Skeleton className="is-message is-long" height={110} radius="lg" />
        <Skeleton className="is-composer" height={120} radius="lg" />
      </Stack>
      <Stack className="chat-skeleton-panel" gap="md">
        <Skeleton className="is-label" height={18} radius="sm" />
        <Skeleton className="is-camera" height={240} radius="lg" />
        <Skeleton className="is-label is-wide" height={18} radius="sm" />
        <Skeleton className="is-avatar" height={150} radius="lg" />
      </Stack>
    </Box>
  );
}

function AdminSkeleton() {
  return (
    <Stack className="admin-skeleton" gap="lg">
      <Skeleton className="is-title" height={32} radius="md" />
      <SimpleGrid className="admin-skeleton-stats" cols={{ base: 2, sm: 4 }} spacing="md">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} height={84} radius="md" />
        ))}
      </SimpleGrid>
      <SimpleGrid className="admin-skeleton-charts" cols={{ base: 1, md: 2 }} spacing="lg">
        {Array.from({ length: 2 }, (_, index) => (
          <Paper key={index} p="md" radius="lg" withBorder>
            <Skeleton height={220} radius="md" />
          </Paper>
        ))}
      </SimpleGrid>
      <Paper className="admin-skeleton-rows" p="md" radius="lg" withBorder>
        <Stack gap="sm">
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} height={36} radius="sm" />
          ))}
        </Stack>
      </Paper>
    </Stack>
  );
}

export function DashboardSkeleton({ variant }: { variant: "chat" | "admin" }) {
  return (
    <Box aria-label="Memeriksa sesi…" className="dashboard-skeleton" role="status">
      {variant === "admin" ? <AdminSkeleton /> : <ChatSkeleton />}
    </Box>
  );
}
