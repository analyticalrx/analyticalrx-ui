
import { apiError } from "@/lib/auth/proxy";
import { proxyReportUpload } from "@/lib/auth/report-upload-proxy";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ uploadId: string }> }
) {
  const { uploadId } = await params;

  if (!/^[1-9]\d{0,18}$/.test(uploadId)) {
    return apiError("Invalid upload ID.", 400);
  }

  return proxyReportUpload(
    request,
    `/api/v1/report-uploads/${uploadId}`
  );
}
