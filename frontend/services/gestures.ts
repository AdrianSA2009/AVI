const API_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000/api/v1";

export type GestureCategory = "huruf" | "kata" | "imbuhan";
export type SubmissionStatus = "pending" | "approved" | "rejected";

export const categoryOptions: { value: GestureCategory; label: string }[] = [
  { value: "huruf", label: "Huruf" },
  { value: "kata", label: "Kata" },
  { value: "imbuhan", label: "Imbuhan" },
];
export const categoryLabel: Record<GestureCategory, string> = { huruf: "Huruf", kata: "Kata", imbuhan: "Imbuhan" };

export type Submission = {
  id: number;
  meaning: string;
  category: GestureCategory;
  note: string;
  status: SubmissionStatus;
  reject_reason: string | null;
  created_at: string;
  reviewed_at: string | null;
  image_url: string;
  user: string | null;
};
export type SubmissionPage = {
  items: Submission[];
  total: number;
  page: number;
  page_size: number;
  counts: Record<SubmissionStatus, number>;
};
export type Gesture = { id: number; label: string; category: GestureCategory; sample_count: number };
export type Sample = { id: number; gesture_id: number; created_at: string; from_submission: boolean; image_url: string };

export class GestureError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { credentials: "include", ...init });
  } catch {
    throw new GestureError("Backend tidak dapat dihubungi. Coba lagi.");
  }
  if (!response.ok) {
    const data: { detail?: unknown } = await response.json().catch(() => ({}));
    const fallback = response.status === 422 ? "Periksa kembali isian Anda." : response.status === 403 ? "Anda tidak memiliki akses." : "Permintaan gagal. Coba lagi.";
    throw new GestureError(typeof data.detail === "string" ? data.detail : fallback, response.status);
  }
  return response;
}

const json = (body: object): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

// --- Sign-language users ----------------------------------------------------------------------

export async function submitGesture(input: { file: Blob; fileName: string; meaning: string; category: GestureCategory; note: string; consent: boolean }): Promise<Submission> {
  const form = new FormData();
  form.set("file", input.file, input.fileName);
  form.set("meaning", input.meaning);
  form.set("category", input.category);
  form.set("note", input.note);
  form.set("consent", String(input.consent));
  return (await request("/gestures/submissions", { method: "POST", body: form })).json();
}

export async function mySubmissions(): Promise<Submission[]> {
  return (await (await request("/gestures/submissions/mine")).json()).items;
}

export async function withdrawSubmission(id: number): Promise<void> {
  await request(`/gestures/submissions/${id}`, { method: "DELETE" });
}

/** Photos sit behind the login, so they are fetched with the cookie and shown from an object URL. */
export async function fetchImage(path: string): Promise<Blob> {
  return (await request(path)).blob();
}

// --- Admin: submissions -----------------------------------------------------------------------

export async function adminSubmissions(status: SubmissionStatus | "all", page: number, pageSize = 20): Promise<SubmissionPage> {
  return (await request(`/admin/submissions?status=${status}&page=${page}&page_size=${pageSize}`)).json();
}

export async function approveSubmission(id: number, correction: { label?: string; category?: GestureCategory }): Promise<Submission> {
  return (await request(`/admin/submissions/${id}/approve`, json(correction))).json();
}

export async function rejectSubmission(id: number, reason: string): Promise<Submission> {
  return (await request(`/admin/submissions/${id}/reject`, json({ reason }))).json();
}

// --- Admin: library ---------------------------------------------------------------------------

export async function adminGestures(query: string, category: GestureCategory | null): Promise<Gesture[]> {
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  if (category) params.set("category", category);
  return (await (await request(`/admin/gestures?${params}`)).json()).items;
}

export async function createGesture(input: { label: string; category: GestureCategory }): Promise<Gesture> {
  return (await request("/admin/gestures", json(input))).json();
}

export async function updateGesture(id: number, input: { label?: string; category?: GestureCategory }): Promise<Gesture> {
  return (await request(`/admin/gestures/${id}`, { ...json(input), method: "PATCH" })).json();
}

export async function deleteGesture(id: number): Promise<void> {
  await request(`/admin/gestures/${id}`, { method: "DELETE" });
}

export async function gestureSamples(id: number): Promise<Sample[]> {
  return (await (await request(`/admin/gestures/${id}/samples`)).json()).items;
}

export async function addSample(id: number, file: File): Promise<Sample> {
  const form = new FormData();
  form.set("file", file);
  return (await request(`/admin/gestures/${id}/samples`, { method: "POST", body: form })).json();
}

export async function deleteSample(gestureId: number, sampleId: number): Promise<void> {
  await request(`/admin/gestures/${gestureId}/samples/${sampleId}`, { method: "DELETE" });
}

export async function exportLibrary(): Promise<Blob> {
  return (await request("/admin/gestures-export.zip")).blob();
}
