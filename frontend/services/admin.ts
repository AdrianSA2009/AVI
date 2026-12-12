const API_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000/api/v1";

export type AdminStats = {
  users: { sign: number; general: number; admin: number };
  conversations: { active: number; last_7_days: number };
  messages: { total: number; last_7_days: number; by_source_7_days: { sign: number; voice: number } };
  daily: { date: string; messages: number }[];
};

export async function getAdminStats(): Promise<AdminStats> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/admin/stats`, { credentials: "include" });
  } catch {
    throw new Error("Backend tidak dapat dihubungi.");
  }
  if (!response.ok) throw new Error(response.status === 403 ? "Halaman ini khusus admin." : "Statistik tidak dapat dimuat.");
  return response.json();
}
