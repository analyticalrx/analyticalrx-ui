
"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/components/auth-provider";
import { parsePharmacies } from "@/lib/tasks";

const MAX_FILE_SIZE = 100 * 1024 * 1024;

type Pharmacy = {
  pharmacyKey: string;
  displayName: string;
};

export function ReportUpload({ onViewProcessing }: { onViewProcessing: () => void }) {
  const { apiFetch } = useAuth();

  const [pharmacies, setPharmacies] = useState<Pharmacy[]>([]);
  const [reports, setReports] = useState<string[]>([]);

  const [pharmacyKey, setPharmacyKey] = useState("");
  const [reportType, setReportType] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadOptions() {
      try {
        const [pharmacyResponse, reportResponse] =
          await Promise.all([
            apiFetch("/api/pharmacies", {
              signal: controller.signal,
            }),
            apiFetch("/api/report-uploads/enabled-reports", {
              signal: controller.signal,
            }),
          ]);

        if (!pharmacyResponse.ok || !reportResponse.ok) {
          throw new Error("Unable to load report upload options.");
        }

        const pharmacyData = parsePharmacies(
          await pharmacyResponse.json()
        );

        const reportData: unknown = await reportResponse.json();

        if (
          !Array.isArray(reportData) ||
          reportData.some((item) => typeof item !== "string")
        ) {
          throw new Error("Unable to load enabled reports.");
        }

        if (!controller.signal.aborted) {
          setPharmacies(pharmacyData);
          setReports(reportData);

          if (pharmacyData.length === 1) {
            setPharmacyKey(pharmacyData[0].pharmacyKey);
          }
        }
      } catch {
        if (!controller.signal.aborted) {
          setError("Unable to load pharmacies or enabled reports.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadOptions();

    return () => controller.abort();
  }, [apiFetch]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (uploading) return;

    if (!pharmacyKey || !reportType || !file) {
      setError("Select a pharmacy, report type and file.");
      return;
    }

    if (!/\.(xlsx|xls|csv|pdf)$/i.test(file.name)) {
      setError(
        "Only Excel, CSV and PDF files (.xlsx, .xls, .csv, .pdf) are supported."
      );
      return;
    }

    if (file.size === 0 || file.size > MAX_FILE_SIZE) {
      setError("Select a non-empty file no larger than 100 MB.");
      return;
    }

    setUploading(true);
    setConfirmation("");

    try {
      const formData = new FormData();

      formData.append("pharmacyKey", pharmacyKey);
      formData.append("reportType", reportType);
      formData.append("file", file);

      const response = await apiFetch("/api/report-uploads", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const messages: Record<number, string> = {
          400: "Check the selected pharmacy, report type and file.",
          403: "You do not have permission to upload this report.",
          413: "The file exceeds the 100 MB limit.",
        };

        setError(
          messages[response.status] ??
            "Upload could not be confirmed. Check before retrying."
        );

        return;
      }

      const result = await response.json().catch(() => null);
      const uploadId = result?.uploadId;
      setConfirmation(
        Number.isSafeInteger(uploadId) && uploadId > 0
          ? `Upload #${uploadId} received. Processing in the background.`
          : "Upload received. Processing in the background."
      );
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
    } catch {
      setError(
        "Upload could not be confirmed. Check before retrying."
      );
    } finally {
      setUploading(false);
    }
  }

  return (
    <section className="panel report-upload-panel">
      <h2>Upload Report</h2>

      <p>
        Select a pharmacy, an enabled report type and a report file.
      </p>

      {loading && <p role="status">Loading upload options...</p>}

      {!loading && reports.length === 0 && (
        <p role="status">No report types are currently enabled.</p>
      )}

      {!loading && pharmacies.length === 0 && (
        <p role="status">No accessible pharmacies are available.</p>
      )}

      {error && <p role="alert">{error}</p>}

      <div className={confirmation ? "report-upload-banner" : undefined}>
        <div role="status">
          {confirmation && (
            <>
              <p><strong>{confirmation}</strong></p>
              <p>You can upload more reports while this one is being processed.</p>
            </>
          )}
        </div>
        {confirmation && (
          <button type="button" className="task-button secondary" onClick={onViewProcessing}>
            View report processing
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="report-upload-form">
        <label>
          Pharmacy
          <select
            required
            value={pharmacyKey}
            disabled={loading || uploading}
            onChange={(event) => setPharmacyKey(event.target.value)}
          >
            <option value="">Select a pharmacy</option>

            {pharmacies.map((pharmacy) => (
              <option
                key={pharmacy.pharmacyKey}
                value={pharmacy.pharmacyKey}
              >
                {pharmacy.displayName}
              </option>
            ))}
          </select>
        </label>

        <label>
          Report type
          <select
            required
            value={reportType}
            disabled={loading || uploading}
            onChange={(event) => setReportType(event.target.value)}
          >
            <option value="">Select a report type</option>

            {reports.map((report) => (
              <option key={report} value={report}>
                {report.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>

        <label>
          Report file
          <input
            ref={fileInput}
            type="file"
            accept=".xlsx,.xls,.csv,.pdf"
            required
            disabled={uploading}
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setError("");
            }}
          />
        </label>

        <small>
          Supported formats: .xlsx, .xls, .csv, .pdf. Maximum 100 MB.
        </small>

        <button
          className="task-button"
          type="submit"
          disabled={
            loading ||
            uploading ||
            !pharmacyKey ||
            !reportType ||
            !file
          }
        >
          {uploading ? "Uploading..." : "Upload report"}
        </button>
      </form>
    </section>
  );
}
