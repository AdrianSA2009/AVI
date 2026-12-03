"use client";

import { useState } from "react";
import { Hand } from "lucide-react";

type Tab = "random" | "person" | "code";

const tabs: { id: Tab; label: string }[] = [
  { id: "random", label: "Acak" },
  { id: "person", label: "Pilih orang" },
  { id: "code", label: "Kode" },
];

const samplePeople = ["Contoh pengguna A", "Contoh pengguna B"];

export function PairingCard({ connecting, onConnect, onCancel, onPreview }: {
  connecting: boolean;
  onConnect: () => void;
  onCancel: () => void;
  onPreview: () => void;
}) {
  const [tab, setTab] = useState<Tab>("code");
  const [code, setCode] = useState("");

  if (connecting) {
    return (
      <section className="pairing-card" aria-live="polite">
        <h1>Menghubungkan…</h1>
        <p>Pencarian lawan bicara belum tersedia karena layanannya belum dibuat. Anda bisa membuka pratinjau tampilan percakapan.</p>
        <button type="button" className="primary-button" onClick={onPreview}>Buka pratinjau percakapan</button>
        <button type="button" className="chat-outline-button" onClick={onCancel}>Batalkan</button>
      </section>
    );
  }

  return (
    <section className="pairing-card" aria-labelledby="pairing-title">
      <div className="mode-switch" role="group" aria-label="Cara menghubungkan">
        {tabs.map((item) => (
          <button key={item.id} type="button" className={tab === item.id ? "is-active" : ""} aria-pressed={tab === item.id} onClick={() => setTab(item.id)}>{item.label}</button>
        ))}
      </div>
      <span className="pairing-icon" aria-hidden="true"><Hand /></span>
      <h1 id="pairing-title">Hubungkan dengan lawan bicara</h1>
      {tab === "code" && (
        <>
          <p>Bagikan kode sesi ini ke lawan bicara, atau masukkan kode dari mereka.</p>
          <div className="pairing-code">
            <div><span>Contoh kode sesi</span><strong>SIBI-4827</strong></div>
            <button type="button" className="chat-outline-button" disabled>Salin kode</button>
          </div>
          <form className="pairing-form" onSubmit={(event) => { event.preventDefault(); onConnect(); }}>
            <label htmlFor="pairing-code-input">atau masukkan kode dari lawan bicara</label>
            <input id="pairing-code-input" className="text-field" value={code} required pattern="[Ss][Ii][Bb][Ii]-[0-9]{4}" title="Format: SIBI-1234" placeholder="Contoh: SIBI-1234" maxLength={9} onChange={(event) => setCode(event.target.value)} />
            <button type="submit" className="primary-button">Hubungkan</button>
          </form>
        </>
      )}
      {tab === "random" && (
        <>
          <p>Dipasangkan secara acak dengan pengguna yang sedang tersedia.</p>
          <button type="button" className="primary-button" onClick={onConnect}>Cari lawan bicara</button>
        </>
      )}
      {tab === "person" && (
        <>
          <p>Pilih orang yang ingin diajak bicara. Daftar di bawah hanya contoh.</p>
          <ul className="pairing-people">
            {samplePeople.map((name) => (
              <li key={name}><span>{name}</span><button type="button" className="chat-outline-button" aria-label={`Pilih ${name}`} onClick={onConnect}>Pilih</button></li>
            ))}
          </ul>
        </>
      )}
      <p className="pairing-status">Pratinjau: pencarian lawan bicara belum tersedia</p>
    </section>
  );
}
