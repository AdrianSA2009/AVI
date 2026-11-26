import type { ReactNode } from "react";
import type { ChatMessage, MessageSource, MessageStatus } from "./types";

const statusText: Record<MessageStatus, string> = {
  received: "Diterima",
  sample: "Contoh",
  preview: "Pratinjau, tidak terkirim",
  translating: "Menerjemahkan…",
  failed: "Gagal terkirim",
};

export function SessionHeader({ partnerSource, onEnd }: { partnerSource: MessageSource; onEnd: () => void }) {
  const partner = partnerSource === "sign" ? "Pengguna isyarat" : "Pengguna umum";
  return (
    <div className={`chat-session is-${partnerSource}`}>
      <span className="chat-session-avatar" aria-hidden="true">L</span>
      <div className="chat-session-info">
        <h2>Lawan bicara</h2>
        <p>Pratinjau · lewat {partnerSource === "sign" ? "isyarat" : "suara"}</p>
      </div>
      <span className="chat-session-role">{partner}</span>
      <button type="button" className="chat-end-button" onClick={onEnd}>Akhiri sesi</button>
    </div>
  );
}

export function SystemMessage({ tone = "info", children }: { tone?: "info" | "warning"; children: ReactNode }) {
  return <li className={`chat-system is-${tone}`}><span>{children}</span></li>;
}

export function MessageBubble({ message, onRetry }: { message: ChatMessage; onRetry?: (id: string) => void }) {
  const { id, own, source, text, time, status } = message;
  const sender = own ? "Anda" : "Lawan bicara";
  return (
    <li className={`chat-message is-${source}${own ? " is-own" : ""} is-${status}`}>
      <span className="chat-message-sender">{sender} · {source === "sign" ? "isyarat" : "suara atau teks"}</span>
      <p>{text}</p>
      <span className="chat-message-meta">
        {time} · {statusText[status]}
        {status === "failed" && onRetry && <button type="button" onClick={() => onRetry(id)}>Coba lagi</button>}
      </span>
    </li>
  );
}

export function TypingIndicator({ source }: { source: MessageSource }) {
  return (
    <li className={`chat-typing is-${source}`}>
      <span className="chat-message-sender">Lawan bicara sedang {source === "sign" ? "berisyarat" : "berbicara"}…</span>
      <span className="chat-typing-dots" aria-hidden="true"><i /><i /><i /></span>
    </li>
  );
}

export function EmptyConversation({ role }: { role: MessageSource }) {
  return (
    <li className={`chat-empty is-${role}`}>
      <strong>Belum ada percakapan</strong>
      <p>{role === "sign" ? "Tulis draf di bawah. Hasil deteksi huruf tampil di panel kamera." : "Ketik pesan di bawah untuk mencoba tampilan percakapan."}</p>
    </li>
  );
}
