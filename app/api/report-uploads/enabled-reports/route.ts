
import { proxyReportUpload } from "@/lib/auth/report-upload-proxy";

export async function GET(request: Request) {
  return proxyReportUpload(
    request,
    "/api/v1/report-uploads/enabled-reports"
  );
}
