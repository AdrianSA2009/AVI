"use client";

import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="state-page">
      <div className="state-card" role="alert">
        <span className="state-icon" aria-hidden="true">!</span>
        <h1>Terjadi kesalahan</h1>
        <p className="state-message">Halaman gagal ditampilkan. Coba lagi.</p>
        <button className="state-action is-retry" type="button" onClick={() => retry()}>Coba lagi</button>
      </div>
    </main>
  );
}
