"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, LogOut } from "lucide-react";
import { Anchor, Avatar, Button, Group, Loader, Menu, Skeleton, Stack, Text } from "@mantine/core";
import { AuthError, getCurrentUser, homeByRole, logout, type User, type UserRole } from "@/services/auth";

const UserContext = createContext<User | null>(null);

/** The signed-in user, or null outside a dashboard. */
export const useCurrentUser = () => useContext(UserContext);

// Hides a dashboard from visitors without the right role. The backend enforces access itself.
export function AuthGuard({ role, fallback, children }: { role: UserRole; fallback: ReactNode; children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getCurrentUser().then(
      (found) => {
        if (!active) return;
        if (found.role === role) setUser(found);
        else router.replace(homeByRole[found.role]);
      },
      (reason: unknown) => {
        if (!active) return;
        if (reason instanceof AuthError && reason.status === 401) router.replace("/login");
        else setError(reason instanceof Error ? reason.message : "Sesi tidak dapat diperiksa.");
      },
    );
    // Cleanup also runs when the page is hidden but kept alive: check the session again on return.
    return () => {
      active = false;
      setUser(null);
    };
  }, [role, router]);

  if (!user || user.role !== role) {
    if (!error) return fallback;
    return (
      <main className="auth-checking">
        <Text role="status">{error}</Text>
        <Anchor component={Link} href="/login">Ke halaman masuk</Anchor>
      </main>
    );
  }
  return <UserContext value={user}>{children}</UserContext>;
}

export function UserInitial({ className }: { className: string }) {
  const user = useContext(UserContext);
  if (!user) return <Skeleton className="user-skeleton" />;
  return <span className={className} aria-hidden="true">{user.name.charAt(0).toUpperCase()}</span>;
}

function useLogoutAction() {
  const router = useRouter();
  const [error, setError] = useState(false);
  const [pending, setPending] = useState(false);

  async function handleClick() {
    setPending(true);
    setError(false);
    try {
      await logout();
      router.replace("/login");
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }

  return { error, pending, handleClick };
}

const roleLabels: Record<UserRole, string> = {
  sign: "Pengguna bahasa isyarat",
  general: "Pengguna umum",
  admin: "Administrator",
};

export function UserAccountMenu({ className, dark = false, fullWidth = false }: {
  className?: string;
  dark?: boolean;
  fullWidth?: boolean;
}) {
  const user = useContext(UserContext);
  const { error, pending, handleClick } = useLogoutAction();
  const triggerColor = dark ? "#e2f2eb" : "#005047";
  const avatarColor = dark ? "#f4c95d" : "#005047";

  return (
    <Menu position="bottom-end" withArrow shadow="md" width={260} closeOnItemClick>
      <Menu.Target>
        <Button
          className={className}
          type="button"
          variant="subtle"
          color={triggerColor}
          size="sm"
          radius="md"
          fullWidth={fullWidth}
          leftSection={<Avatar color={avatarColor} radius="xl" size="sm"><UserInitial className="dashboard-avatar-initial" /></Avatar>}
          rightSection={<ChevronDown size={16} aria-hidden="true" />}
          aria-label={`Menu akun${user ? ` ${user.name}` : ""}`}
        >
          {user?.name ?? "Memuat akun"}
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Group gap="sm" px="sm" py="xs" wrap="nowrap">
          <Avatar color="#005047" radius="xl" size="md">{user?.name.charAt(0).toUpperCase() ?? <UserInitial className="dashboard-avatar-initial" />}</Avatar>
          <Stack gap={2} style={{ minWidth: 0 }}>
            <Text size="sm" fw={600} truncate>{user?.name ?? "Memuat akun"}</Text>
            <Text size="xs" c="dimmed" truncate>{user ? roleLabels[user.role] : "Memuat profil..."}</Text>
            {user?.email && <Text size="xs" c="dimmed" truncate>{user.email}</Text>}
          </Stack>
        </Group>
        <Menu.Divider />
        <Menu.Item
          leftSection={<LogOut size={16} aria-hidden="true" />}
          color="#005047"
          disabled={pending}
          closeMenuOnClick={false}
          onClick={() => void handleClick()}
        >
          <Group gap="xs" wrap="nowrap">
            {pending && <Loader aria-hidden="true" color="evergreen" size={14} />}
            <span>{pending ? "Sedang keluar..." : "Keluar"}</span>
          </Group>
        </Menu.Item>
        {error && <Text role="status" size="xs" c="red" px="sm" pb="xs">Gagal keluar. Coba lagi.</Text>}
      </Menu.Dropdown>
    </Menu>
  );
}
