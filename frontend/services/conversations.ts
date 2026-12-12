const API_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000/api/v1";

export type Member = { id: number; name: string; role: "sign" | "general" };
export type Conversation = {
  id: number;
  status: "waiting" | "active" | "ended";
  /** Only the creator sees the code, and only while waiting. */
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
export const joinConversation = (code: string) => request("/join", { code });
export const getCurrentConversation = () => request("/current");
export const leaveConversation = (id: number) => request(`/${id}/leave`, undefined, "POST");
