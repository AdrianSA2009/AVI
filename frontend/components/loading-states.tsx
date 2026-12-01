// Loading placeholders from the design handoff. Show them only while something is really loading.

export function Skeleton({ className }: { className?: string }) {
  return <span className={className ? `skeleton ${className}` : "skeleton"} aria-hidden="true" />;
}

export function LoadingState({ label = "Memuat…", tone = "light" }: { label?: string; tone?: "light" | "dark" }) {
  return (
    <div className={`loading-state${tone === "dark" ? " is-dark" : ""}`} role="status">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
      <div className="loading-state-lines">
        <Skeleton />
        <Skeleton />
        <Skeleton />
      </div>
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="page-skeleton" role="status">
      <span className="visually-hidden">Memuat halaman…</span>
      <Skeleton className="skeleton-title" />
      <div className="page-skeleton-grid">
        <div className="skeleton-card">
          <Skeleton className="skeleton-block is-tall" />
          <Skeleton className="skeleton-line" />
          <Skeleton className="skeleton-line is-short" />
        </div>
        <div className="skeleton-card">
          <Skeleton className="skeleton-block" />
          <Skeleton className="skeleton-line" />
          <Skeleton className="skeleton-line is-short" />
        </div>
      </div>
    </div>
  );
}
