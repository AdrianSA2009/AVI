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

export type LogStatus = "ok" | "unrecognized" | "failed";
export type LogKind = "recognition" | "auth" | "admin";
export type LogEntry = {
  id: number;
  created_at: string;
  kind: LogKind;
  event: string;
  user: string | null;
  label: string | null;
  confidence: number | null;
  latency_ms: number | null;
  status: LogStatus;
};
export type LogFilters = { kind?: LogKind; status?: LogStatus; days: number };
export type LogPage = { items: LogEntry[]; total: number; page: number; page_size: number };
export type LogSummary = {
  total: number;
  by_status: Record<LogStatus, number>;
  recognition: {
    total: number;
    per_minute_last_hour: number;
    average_confidence: number | null;
    unrecognized_percent: number | null;
    average_latency_ms: number | null;
    p95_latency_ms: number | null;
  };
};

function logQuery(filters: LogFilters, extra: Record<string, string | number> = {}): string {
  const params = new URLSearchParams({ days: String(filters.days) });
  if (filters.kind) params.set("kind", filters.kind);
  if (filters.status) params.set("status", filters.status);
  for (const [key, value] of Object.entries(extra)) params.set(key, String(value));
  return params.toString();
}

async function adminFetch(path: string): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/admin${path}`, { credentials: "include" });
  } catch {
    throw new Error("Backend tidak dapat dihubungi.");
  }
  if (!response.ok) throw new Error(response.status === 403 ? "Halaman ini khusus admin." : "Log tidak dapat dimuat.");
  return response;
}

export async function getLogs(filters: LogFilters, page: number, pageSize = 25): Promise<LogPage> {
  return (await adminFetch(`/logs?${logQuery(filters, { page, page_size: pageSize })}`)).json();
}

export async function getLogSummary(filters: LogFilters): Promise<LogSummary> {
  return (await adminFetch(`/logs/summary?${logQuery(filters)}`)).json();
}

export async function downloadLogsCsv(filters: LogFilters): Promise<Blob> {
  return (await adminFetch(`/logs/export.csv?${logQuery(filters)}`)).blob();
}
