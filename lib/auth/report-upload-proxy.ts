
import "server-only";

import { NextResponse } from "next/server";
import { backendUrl } from "@/lib/auth/backend";
import { apiError } from "@/lib/auth/proxy";
import {
  AuthConfigurationError,
  UnsupportedRoleError,
  bearerToken,
  verifyAccessToken,
} from "@/lib/auth/session";

export async function proxyReportUpload(
  request: Request,
  path: string
) {
  const token = bearerToken(request);

  if (!token) {
    return apiError("Sign in again to continue.", 401);
  }

  try {
    await verifyAccessToken(token);
  } catch (error) {
    if (error instanceof AuthConfigurationError) {
      return apiError("Session verification is unavailable.", 503);
    }

    if (error instanceof UnsupportedRoleError) {
      return apiError("You do not have access to this workspace.", 403);
    }

    return apiError("Your session has expired or is invalid.", 401);
  }

  const headers = new Headers({
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
  });

  let body: ReadableStream<Uint8Array> | undefined;

  if (request.method === "POST") {
    const contentType = request.headers.get("Content-Type");

    if (!contentType?.toLowerCase().startsWith("multipart/form-data;")) {
      return apiError("Select a valid report file.", 400);
    }

    headers.set("Content-Type", contentType);
    body = request.body ?? undefined;

    if (!body) {
      return apiError("A report file is required.", 400);
    }
  }

  try {
    const options: RequestInit & { duplex?: "half" } = {
      method: request.method,
      headers,
      body,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(
        request.method === "POST" ? 180_000 : 10_000
      ),
    };

    if (body) {
      options.duplex = "half";
    }

    const response = await fetch(backendUrl(path), options);

    if (!response.ok) {
      const messages: Record<number, string> = {
        400: "Check the selected pharmacy, report type and file.",
        401: "Sign in again to continue.",
        403: "You do not have permission for this upload.",
        404: "The pharmacy or upload is unavailable.",
        413: "The file exceeds the 100 MB limit.",
        415: "The file format is not supported.",
        429: "Too many requests. Try again shortly.",
        503: "The report upload service is unavailable.",
      };

      const status = messages[response.status]
        ? response.status
        : 502;

      return apiError(
        messages[status] ??
          "The report request could not be confirmed.",
        status
      );
    }

    const data: unknown = await response.json();

    return NextResponse.json(data, {
      status: response.status,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return apiError(
      request.method === "POST"
        ? "Upload could not be confirmed. Check before uploading again."
        : "Unable to retrieve report information.",
      502
    );
  }
}
