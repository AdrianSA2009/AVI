import { Loader, Paper, SimpleGrid, Skeleton, Stack, Text } from "@mantine/core";

export function LoadingState({ label = "Memuat…", tone = "light" }: { label?: string; tone?: "light" | "dark" }) {
  return (
    <Stack
      align="center"
      aria-label={label}
      className={`loading-state${tone === "dark" ? " is-dark" : ""}`}
      gap="md"
      role="status"
    >
      <Loader aria-hidden="true" color={tone === "dark" ? "evergreen.2" : "evergreen.7"} size="md" />
      <Text c={tone === "dark" ? "white" : "evergreen.9"} size="sm">{label}</Text>
      <Stack aria-hidden="true" className="loading-state-lines" gap="xs">
        <Skeleton height={12} radius="xl" />
        <Skeleton className="is-short" height={12} radius="xl" />
        <Skeleton className="is-medium" height={12} radius="xl" />
      </Stack>
    </Stack>
  );
}

export function PageSkeleton() {
  return (
    <Stack aria-label="Memuat halaman…" className="page-skeleton" gap="lg" role="status">
      <Skeleton className="skeleton-title" height={28} radius="md" />
      <SimpleGrid className="page-skeleton-grid" cols={{ base: 1, md: 2 }} spacing="lg">
        <Paper className="skeleton-card" p="md" radius="lg" withBorder>
          <Stack gap="sm">
            <Skeleton className="skeleton-block is-tall" radius="md" />
            <Skeleton height={16} radius="xl" />
            <Skeleton className="skeleton-line is-short" height={16} radius="xl" />
          </Stack>
        </Paper>
        <Paper className="skeleton-card" p="md" radius="lg" withBorder>
          <Stack gap="sm">
            <Skeleton className="skeleton-block" radius="md" />
            <Skeleton height={16} radius="xl" />
            <Skeleton className="skeleton-line is-short" height={16} radius="xl" />
          </Stack>
        </Paper>
      </SimpleGrid>
    </Stack>
  );
}
