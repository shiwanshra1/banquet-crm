const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "https://atithiflow-api.anvaddya-api.workers.dev";

export async function fetchWorkspaceFromApi(role: string) {
  try {
    const res = await fetch(`${API_BASE}/api/v1/workspace`, {
      headers: { "x-role": role },
      cache: "no-store",
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function postPunchToApi(payload: { staffId: string; method: string; area?: string }) {
  try {
    const res = await fetch(`${API_BASE}/api/v1/hrms/punch`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function patchCommandStatusApi(id: string, status: "pending" | "acknowledged" | "done") {
  try {
    const res = await fetch(`${API_BASE}/api/v1/hrms/commands/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function postConsentToApi(payload: Record<string, unknown>) {
  try {
    const res = await fetch(`${API_BASE}/api/v1/privacy/consent`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
