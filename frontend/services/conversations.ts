const API_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000/api/v1";

export type Member = { id: number; name: string; role: "sign" | "general" };
export type Conversation = {
  id: number;
  status: "waiting" | "active" | "ended";
  mode: "code" | "random";
  /** Only a code session has one; the creator sees it, and only while waiting. */
  code: string | null;
  members: Member[];
  created_at: string;
  expires_at: string | null;
};

export class ConversationError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

async function request(path: string, body?: object, method = body ? "POST" : "GET"): Promise<Conversation> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/conversations${path}`, {
      method,
      credentials: "include",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ConversationError("Backend tidak dapat dihubungi. Coba lagi.");
  }
  if (!response.ok) {
    const data: { detail?: unknown } = await response.json().catch(() => ({}));
    // Validation errors (422) come back as a list, other errors as a message.
    throw new ConversationError(typeof data.detail === "string" ? data.detail : "Periksa kembali kode sesi.", response.status);
  }
  return response.json();
}

export const createConversation = () => request("", undefined, "POST");
export const startRandomSearch = () => request("/random", undefined, "POST");
export const joinConversation = (code: string) => request("/join", { code });
export const getCurrentConversation = () => request("/current");
export const leaveConversation = (id: number) => request(`/${id}/leave`, undefined, "POST");

export type ServerMessage = {
  id: number;
  sender_id: number;
  source: "sign" | "voice";
  text: string;
  created_at: string;
  client_id?: string;
};

export type SocketEvent =
  | { type: "history"; messages: ServerMessage[]; online: number[] }
  | { type: "message"; message: ServerMessage }
  | { type: "presence"; user_id: number; online: boolean }
  | { type: "error"; code: "invalid" | "too_long" | "rate_limited"; detail: string }
  | { type: "pong" }
  | { type: "ended" };

export type ConnectionState = "connecting" | "open" | "reconnecting";

export type ConversationSocket = {
  /** False when the socket is not open, so the caller can keep the draft. */
  send: (text: string) => boolean;
  close: () => void;
};

const PING_INTERVAL_MS = 25_000;
const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000];

/**
 * Opens the conversation WebSocket and reconnects with backoff after a drop. Before each retry
 * it asks the server whether the conversation is still active, because a browser cannot tell a
 * refused handshake from a network failure.
 */
export function openConversationSocket(
  conversationId: number,
  handlers: { onEvent: (event: SocketEvent) => void; onState: (state: ConnectionState) => void; onEnded: () => void },
): ConversationSocket {
  const url = `${API_URL.replace(/^http/, "ws")}/conversations/${conversationId}/ws`;
  let socket: WebSocket | undefined;
  let closed = false;
  let attempt = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let pingTimer: ReturnType<typeof setInterval> | undefined;

  const connect = () => {
    handlers.onState(attempt === 0 ? "connecting" : "reconnecting");
    const current = new WebSocket(url);
    socket = current;
    current.onopen = () => {
      attempt = 0;
      handlers.onState("open");
      pingTimer = setInterval(() => current.readyState === WebSocket.OPEN && current.send('{"type":"ping"}'), PING_INTERVAL_MS);
    };
    current.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as SocketEvent;
        if (data.type === "ended") {
          closed = true;
          handlers.onEnded();
        } else {
          handlers.onEvent(data);
        }
      } catch {
        // Ignore a frame that is not valid JSON.
      }
    };
    current.onclose = () => {
      clearInterval(pingTimer);
      if (closed) return;
      handlers.onState("reconnecting");
      const delay = RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)];
      attempt += 1;
      retryTimer = setTimeout(async () => {
        if (closed) return;
        try {
          const conversation = await getCurrentConversation();
          if (conversation.id !== conversationId || conversation.status !== "active") throw new ConversationError("ended", 404);
        } catch (cause) {
          if (cause instanceof ConversationError && cause.status !== undefined) {
            closed = true;
            handlers.onEnded();
            return;
          }
        }
        if (!closed) connect();
      }, delay);
    };
  };

  connect();
  return {
    send(text) {
      if (!socket || socket.readyState !== WebSocket.OPEN) return false;
      socket.send(JSON.stringify({ type: "message", text, client_id: crypto.randomUUID() }));
      return true;
    },
    close() {
      closed = true;
      clearTimeout(retryTimer);
      clearInterval(pingTimer);
      socket?.close(1000);
    },
  };
}
