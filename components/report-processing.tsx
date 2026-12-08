"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";

type ReportStatus = "QUEUED" | "SAVED" | "PROCESSING" | "PROCESSED" | "FAILED";

type ReportUploadHistoryItem = {
  uploadId: string;
  reportType: string;
  pharmacyName: string;
  submittedAt: string;
  status: ReportStatus;
  error: string | null;
};

const statusLabels: Record<ReportStatus, string> = {
  QUEUED: "Queued",
  SAVED: "Queued",
  PROCESSING: "Processing",
  PROCESSED: "Processed",
  FAILED: "Failed",
};
const submittedAtFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function describeFailure(error: string | null): string {
  switch (error) {
    case "INVALID_LAYOUT":
      return "The file layout doesn’t match this report type.";
    case "INVALID_REPORT_DATA":
      return "One or more rows contain invalid values.";
    case "PHARMACY_MISMATCH":
      return "The file is for a different pharmacy.";
    default:
      return "The report couldn’t be processed.";
  }
}

export function ReportProcessing({ onUpload }: { onUpload: () => void }) {
  const { apiFetch } = useAuth();
  const [uploads, setUploads] = useState<ReportUploadHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function loadRecentUploads() {
      try {
        const response = await apiFetch("/api/report-uploads", { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (response.status === 403) {
          setUploads([]);
          setError(true);
          return;
        }
        if (!response.ok) throw new Error("Upload history unavailable");
        const recent: ReportUploadHistoryItem[] = await response.json();
        if (!Array.isArray(recent)) throw new Error("Upload history unavailable");
        if (controller.signal.aborted) return;

        setUploads(recent);
        setError(false);
        if (recent.some(({ status }) => status === "QUEUED" || status === "SAVED" || status === "PROCESSING")) {
          timer = setTimeout(loadRecentUploads, 5000);
        }
      } catch {
        if (!controller.signal.aborted) {
          setError(true);
          timer = setTimeout(loadRecentUploads, 10000);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadRecentUploads();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [apiFetch, revision]);

  return (
    <section className="panel report-processing-panel" aria-labelledby="report-processing-heading">
      <header className="report-processing-header">
        <h2 id="report-processing-heading">Report processing</h2>
        <div>
          <button type="button" className="task-button secondary" onClick={() => setRevision((value) => value + 1)}>
            Refresh
          </button>
          <button type="button" className="task-button" onClick={onUpload}>Upload a report</button>
        </div>
      </header>

      {loading && <p role="status">Loading recent uploads…</p>}
      {error && <p className="login-error" role="alert">Unable to refresh report status. Try refreshing again.</p>}
      {!loading && !error && uploads.length === 0 && <p>No recent report uploads.</p>}

      {uploads.length > 0 && (
        <div className="report-processing-table-scroll" role="region" aria-label="Recent report uploads" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">Upload</th>
                <th scope="col">Report</th>
                <th scope="col">Pharmacy</th>
                <th scope="col">Submitted</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {uploads.map((upload) => (
                <tr key={upload.uploadId}>
                  <th scope="row">#{upload.uploadId}</th>
                  <td className="report-processing-report">{upload.reportType.toLowerCase().replaceAll("_", " ")}</td>
                  <td>{upload.pharmacyName}</td>
                  <td><time dateTime={upload.submittedAt}>{submittedAtFormat.format(Date.parse(upload.submittedAt))}</time></td>
                  <td>
                    <span className={`report-processing-status ${upload.status.toLowerCase()}`}>{statusLabels[upload.status]}</span>
                    {upload.status === "FAILED" && <p className="report-processing-error">{describeFailure(upload.error)}</p>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
