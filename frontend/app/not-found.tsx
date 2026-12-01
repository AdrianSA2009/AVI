import Link from "next/link";

export default function NotFound() {
  return (
    <main className="state-page">
      <div className="state-card">
        <span className="state-icon" aria-hidden="true">?</span>
        <h1>Halaman tidak ditemukan</h1>
        <p>Alamat yang Anda buka tidak tersedia.</p>
        <Link className="state-action" href="/">Ke halaman masuk</Link>
      </div>
    </main>
  );
}
