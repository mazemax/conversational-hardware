import type {
  ApiError,
  QuestState,
  SessionPatchRequest,
  StartSessionRequest,
  StartSessionResponse,
} from "./types";

/**
 * Typed fetch helpers for the Mocha session API contract. All helpers throw
 * `SessionApiError` (carrying the contract's `ApiError` body) on non-2xx.
 */

export class SessionApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, body: ApiError) {
    super(body.error || `Request failed with status ${status}`);
    this.name = "SessionApiError";
    this.status = status;
    this.code = body.code;
  }
}

async function parseError(res: Response): Promise<SessionApiError> {
  let body: ApiError = { error: `Request failed with status ${res.status}` };
  try {
    const data = (await res.json()) as Partial<ApiError>;
    if (typeof data?.error === "string") body = { error: data.error, code: data.code };
  } catch {
    /* non-JSON error body — keep the generic message */
  }
  return new SessionApiError(res.status, body);
}

async function request<T>(input: string, init?: RequestInit): Promise<T> {
  const res = await fetch(input, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as T;
}

export function startSession(
  body: StartSessionRequest = {},
): Promise<StartSessionResponse> {
  return request<StartSessionResponse>("/api/session", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function stopSession(sessionId: string): Promise<void> {
  return request<void>(`/api/session?sessionId=${encodeURIComponent(sessionId)}`, {
    method: "DELETE",
  });
}

export function getQuestState(sessionId: string): Promise<QuestState> {
  return request<QuestState>(`/api/session/${encodeURIComponent(sessionId)}`);
}

export function patchSession(
  sessionId: string,
  body: SessionPatchRequest,
): Promise<QuestState> {
  return request<QuestState>(`/api/session/${encodeURIComponent(sessionId)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}
