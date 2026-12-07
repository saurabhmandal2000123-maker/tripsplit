import { NextResponse } from "next/server";
import { ZodError } from "zod";
import type { ApiErrorPayload } from "@/lib/types";

export function apiOk<T>(data: T, status = 200): NextResponse<T> {
  return NextResponse.json(data, { status });
}

export function apiError(
  code: string,
  message: string,
  status = 400,
  details?: unknown
): NextResponse<ApiErrorPayload> {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    { status }
  );
}

export function fromZodError(err: ZodError): NextResponse<ApiErrorPayload> {
  return apiError("VALIDATION_ERROR", "Invalid request input", 400, err.flatten());
}
