"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Skeleton } from "@/components/loading-states";
import { AuthError, getCurrentUser, homeByRole, logout, type User, type UserRole } from "@/services/auth";

const UserContext = createContext<User | null>(null);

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
        <p role="status">{error}</p>
        <Link href="/login">Ke halaman masuk</Link>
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

export function UserName({ className }: { className?: string }) {
  const user = useContext(UserContext);
  return <span className={className}>{user?.name}</span>;
}

export function LogoutButton({ className }: { className: string }) {
  const router = useRouter();
  const [failed, setFailed] = useState(false);

  async function handleClick() {
    try {
      await logout();
      router.replace("/login");
    } catch {
      setFailed(true);
    }
  }

  return (
    <button className={className} type="button" onClick={() => void handleClick()}>
      <span aria-hidden="true">↪</span> {failed ? "Gagal keluar, coba lagi" : "Keluar"}
    </button>
  );
}
