const API_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000/api/v1";

export type UserRole = "sign" | "general" | "admin";
export type User = { id: number; name: string; email: string; role: UserRole };

export const homeByRole: Record<UserRole, string> = {
  sign: "/dashboard/sign-language",
  general: "/dashboard/general",
  admin: "/dashboard/admin",
};

export class AuthError extends Error {
  constructor(message: string, readonly status?: number, readonly fieldErrors: Record<string, string> = {}) {
    super(message);
  }
}

const fieldRules: Record<string, string> = {
  name: "Nama wajib diisi dan maksimal 100 karakter.",
  email: "Format email tidak valid (contoh: nama@email.com, maksimal 254 karakter).",
  password: "Kata sandi harus 8 sampai 128 karakter.",
  role: "Pilih peran: pengguna isyarat atau pengguna umum.",
};

function validationErrors(detail: unknown): Record<string, string> {
  if (!Array.isArray(detail)) return {};
  const errors: Record<string, string> = {};
  for (const item of detail as { loc?: unknown[] }[]) {
    const field = String(item?.loc?.[item.loc.length - 1] ?? "");
    if (fieldRules[field]) errors[field] = fieldRules[field];
  }
  return errors;
}

async function request(path: string, body?: object, method = body ? "POST" : "GET"): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/auth${path}`, {
      method,
      credentials: "include",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new AuthError("Backend tidak dapat dihubungi. Coba lagi.");
  }
  if (!response.ok) {
    const data: { detail?: unknown } = await response.json().catch(() => ({}));
    // Validation errors (422) come back as a list, other errors as a message.
    if (typeof data.detail === "string") throw new AuthError(data.detail, response.status);
    const fieldErrors = validationErrors(data.detail);
    throw new AuthError(Object.keys(fieldErrors).length ? "Periksa kembali isian Anda." : "Permintaan ditolak. Coba lagi.", response.status, fieldErrors);
  }
  return response;
}

export async function login(input: { email: string; password: string }): Promise<User> {
  return (await (await request("/login", input)).json()).user;
}

export async function register(input: { name: string; email: string; password: string; role: string }): Promise<User> {
  return (await (await request("/register", input)).json()).user;
}

export async function getCurrentUser(): Promise<User> {
  return (await request("/me")).json();
}

export async function logout(): Promise<void> {
  await request("/logout", undefined, "POST");
}
