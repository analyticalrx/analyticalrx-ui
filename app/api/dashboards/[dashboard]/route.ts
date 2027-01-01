import { apiError, proxyBackend } from "@/lib/auth/proxy";

const ALLOWED_DASHBOARDS = new Set([
  "owner",
  "store-manager",
  "pharmacist",
  "finance",
  "top-drugs",
  "refills-due",
]);

const ALLOWED_PARAMS = ["startDate", "endDate", "pharmacyKey", "limit"] as const;

export async function GET(
  request: Request,
  context: { params: Promise<{ dashboard: string }> }
) {
  const { dashboard } = await context.params;
  if (!ALLOWED_DASHBOARDS.has(dashboard)) {
    return apiError("Unknown dashboard endpoint.", 404);
  }

  const incoming = new URL(request.url).searchParams;
  const forwarded = new URLSearchParams();
  for (const key of ALLOWED_PARAMS) {
    const val = incoming.get(key);
    if (val && val.trim().length > 0) {
      forwarded.set(key, val.trim());
    }
  }
  const query = forwarded.toString();
  const path = `/api/v1/dashboards/${dashboard}${query ? `?${query}` : ""}`;
  return proxyBackend(request, path);
}
