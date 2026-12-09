"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, BadgeCheck, BookOpen, LayoutDashboard, List, type LucideIcon } from "lucide-react";
import {
  AppShell as MantineAppShell,
  Group,
  NavLink,
  Button,
  Text,
} from "@mantine/core";
import { AuthGuard, UserAccountMenu } from "@/components/auth-session";
import { DashboardSkeleton } from "@/components/dashboard-skeleton";

type DashboardRole = "sign" | "general" | "admin";
type AdminLink = { href: string; label: string; icon: LucideIcon };

const roleDetails: Record<DashboardRole, {
  label: string;
  links: AdminLink[];
  action?: { href: string; label: string };
}> = {
  sign: {
    label: "Pengguna isyarat",
    links: [],
    action: { href: "/dashboard/sign-language/sample", label: "Kirim gestur baru" },
  },
  general: {
    label: "Pengguna umum",
    links: [],
  },
  admin: {
    label: "Admin",
    links: [
      { href: "/dashboard/admin", label: "Dashboard", icon: LayoutDashboard },
      { href: "/dashboard/admin/samples", label: "Verifikasi gestur", icon: BadgeCheck },
      { href: "/dashboard/admin/library", label: "Pustaka gestur", icon: BookOpen },
      { href: "/dashboard/admin/logs", label: "Log translasi", icon: List },
    ],
  },
};

export function AppShell({
  children,
  role,
  active,
}: {
  children: ReactNode;
  role: DashboardRole;
  active: string;
}) {
  const details = roleDetails[role];
  const isAdmin = role === "admin";

  // The same frame is used while the session is checked, with placeholders instead of the page.
  const frame = (content: ReactNode) => (
    <MantineAppShell
      className={`dashboard-layout${isAdmin ? " is-admin-layout" : ""}`}
      navbar={isAdmin ? { width: 240, breakpoint: "sm" } : undefined}
      header={!isAdmin ? { height: 72 } : undefined}
      padding={0}
    >
      {isAdmin && (
        <MantineAppShell.Navbar className="dashboard-sidebar" p="md">
          <Link className="brand admin-sidebar-brand" href="/dashboard/admin" aria-label="Translasi SIBI, dashboard admin">
            <span className="dashboard-brand-mark" aria-hidden="true"><i /><i /></span>
            <span className="brand-copy">
              <Text className="admin-brand-name" component="span" size="sm" fw={700}>Translasi SIBI</Text>
            </span>
          </Link>
          <nav className="admin-nav" aria-label="Navigasi administrator">
            {details.links.map((item) => (
              <NavLink
                aria-current={active === item.href ? "page" : undefined}
                active={active === item.href}
                className="admin-nav-link"
                color="evergreen"
                component={Link}
                href={item.href}
                key={item.href}
                label={item.label}
                leftSection={<item.icon className="admin-nav-icon" aria-hidden="true" />}
              />
            ))}
          </nav>
          <Group className="admin-sidebar-account" mt="auto">
            <UserAccountMenu className="admin-account-menu" dark fullWidth />
          </Group>
        </MantineAppShell.Navbar>
      )}
      {!isAdmin && (
        <MantineAppShell.Header className="dashboard-topbar">
          <Group className="dashboard-topbar-inner" justify="space-between" wrap="nowrap" gap="md">
            <Link className="brand dashboard-brand" href={role === "sign" ? "/dashboard/sign-language" : "/dashboard/general"} aria-label="Translasi SIBI, dashboard">
              <span className="dashboard-brand-mark" aria-hidden="true"><i /><i /></span>
              <span className="brand-copy">
                <strong>Translasi SIBI</strong>
              </span>
            </Link>
            <Group className="dashboard-topbar-actions" gap="md" wrap="nowrap" justify="flex-end">
              {details.action && active !== details.action.href && (
                <Button
                  className="dashboard-action-button"
                  component={Link}
                  href={details.action.href}
                  color="#005047"
                  variant="filled"
                  radius="md"
                  size="sm"
                >
                  <span className="dashboard-action-full">{details.action.label}</span>
                  <span className="dashboard-action-compact">Gestur baru</span>
                </Button>
              )}
              {role === "sign" && active === details.action?.href && (
                <Button variant="subtle" color="#005047" radius="md" size="sm" component={Link} href="/dashboard/sign-language" leftSection={<ArrowLeft size={16} />}>
                  Kembali ke dashboard
                </Button>
              )}
              <UserAccountMenu className="dashboard-account-menu" />
            </Group>
          </Group>
        </MantineAppShell.Header>
      )}
      <MantineAppShell.Main className="dashboard-main">
        <main className="dashboard-content">{content}</main>
      </MantineAppShell.Main>
    </MantineAppShell>
  );

  return (
    <AuthGuard role={role} fallback={frame(<DashboardSkeleton variant={isAdmin ? "admin" : "chat"} />)}>
      {frame(children)}
    </AuthGuard>
  );
}