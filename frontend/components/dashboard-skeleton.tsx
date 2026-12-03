// Session-check placeholders following the "Memuat" design frames for each dashboard.
import { Skeleton } from "@/components/loading-states";

function ChatSkeleton() {
  return (
    <div className="chat-skeleton">
      <div className="chat-skeleton-column">
        <Skeleton className="is-header" />
        <Skeleton className="is-message" />
        <Skeleton className="is-message is-reply" />
        <Skeleton className="is-message is-long" />
        <Skeleton className="is-composer" />
      </div>
      <div className="chat-skeleton-panel">
        <Skeleton className="is-label" />
        <Skeleton className="is-camera" />
        <Skeleton className="is-label is-wide" />
        <Skeleton className="is-avatar" />
      </div>
    </div>
  );
}

function AdminSkeleton() {
  return (
    <div className="admin-skeleton">
      <Skeleton className="is-title" />
      <div className="admin-skeleton-stats">
        <Skeleton /><Skeleton /><Skeleton /><Skeleton />
      </div>
      <div className="admin-skeleton-charts">
        <Skeleton /><Skeleton />
      </div>
      <div className="admin-skeleton-rows">
        <Skeleton /><Skeleton /><Skeleton />
      </div>
    </div>
  );
}

export function DashboardSkeleton({ variant }: { variant: "chat" | "admin" }) {
  return (
    <div role="status">
      <span className="visually-hidden">Memeriksa sesi…</span>
      {variant === "admin" ? <AdminSkeleton /> : <ChatSkeleton />}
    </div>
  );
}
