import { getTripToken } from "@/lib/client/session";
import type { ApiErrorPayload } from "@/lib/types";

export class ApiClientError extends Error {
  code: string;
  status: number;
  details?: unknown;

  constructor(code: string, message: string, status: number, details?: unknown) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit & { tripId?: string } = {}
): Promise<T> {
  const { tripId, headers, ...rest } = options;
  const finalHeaders = new Headers(headers);

  if (!finalHeaders.has("Content-Type") && rest.body) {
    finalHeaders.set("Content-Type", "application/json");
  }

  if (tripId) {
    const token = getTripToken(tripId);
    if (token) {
      finalHeaders.set("Authorization", `Bearer ${token}`);
    }
  }

  const res = await fetch(url, {
    ...rest,
    headers: finalHeaders,
  });

  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    const errPayload = json as ApiErrorPayload | null;
    if (errPayload?.error) {
      throw new ApiClientError(
        errPayload.error.code,
        errPayload.error.message,
        res.status,
        errPayload.error.details
      );
    }
    throw new ApiClientError(
      "HTTP_ERROR",
      `Request failed with status ${res.status}`,
      res.status
    );
  }

  return json as T;
}
