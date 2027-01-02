"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useOptionalAuth } from "@/components/auth-provider";
import {
  buildLiveKpiCards,
  cardValue,
  dashboardSpecs,
  filterRows,
  formatValue,
  liveDashboardEndpoint,
  mapLiveDashboardToRows,
  sampleRows,
  type DashboardRow,
  type LiveDashboardResponse,
} from "@/lib/dashboards";
import { roleLabels } from "@/lib/data";
import type { Role } from "@/lib/types";

/**
 * Shared role-aware dashboard workspace. Automatically fetches live V2 KPIs from
 * `/api/dashboards/{endpoint}` when the role is backed by the Data Platform API,
 * while letting users toggle clearly labeled sample data previews or filter by date/store/status.
 */
export function RoleDashboard({ role, tenantId }: { role: Role; tenantId?: string }) {
  const auth = useOptionalAuth();
  const apiFetch = auth?.apiFetch;
  const spec = dashboardSpecs[role];
  const endpoint = liveDashboardEndpoint(role);
  const [anchor] = useState(() => new Date().toISOString().slice(0, 10));
  const [startDate, setStartDate] = useState(() => {
    const date = new Date(); date.setUTCDate(date.getUTCDate() - 29); return date.toISOString().slice(0, 10);
  });
  const [endDate, setEndDate] = useState(anchor);
  const [preview, setPreview] = useState(false);
  const [entity, setEntity] = useState("all");
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("date-desc");
  const [selected, setSelected] = useState<DashboardRow | null>(null);
  const [liveData, setLiveData] = useState<LiveDashboardResponse | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const samples = useMemo(() => sampleRows(role, anchor), [role, anchor]);
  const invalidDates = !startDate || !endDate || startDate > endDate;

  useEffect(() => {
    if (!endpoint || preview || invalidDates) return;
    let active = true;
    const controller = new AbortController();
    setLiveLoading(true);
    setLiveError(null);
    const params = new URLSearchParams({ startDate, endDate });
    const fetcher = apiFetch ?? fetch;
    fetcher(`/api/dashboards/${endpoint}?${params.toString()}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(typeof err.error === "string" ? err.error : `HTTP ${res.status}`);
        }
        return res.json() as Promise<LiveDashboardResponse>;
      })
      .then((data) => {
        if (active) {
          setLiveData(data);
          setLiveLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (active && !(err instanceof DOMException && err.name === "AbortError")) {
          setLiveData(null);
          setLiveError(err instanceof Error ? err.message : "Could not load live dashboard data.");
          setLiveLoading(false);
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [endpoint, preview, invalidDates, startDate, endDate, apiFetch]);

  const liveRows = useMemo(
    () => (liveData ? mapLiveDashboardToRows(role, liveData) : []),
    [role, liveData]
  );
  const isLive = !preview && liveData !== null;
  const sourceRows = preview ? samples : isLive ? liveRows : [];

  const rows = useMemo(() => {
    const filtered = !invalidDates && (preview || isLive)
      ? filterRows(sourceRows, { startDate, endDate, entity, status, search })
      : [];
    return [...filtered].sort((a, b) => sort === "name-asc" ? String(a.values.name ?? a.entity).localeCompare(String(b.values.name ?? b.entity)) : b.date.localeCompare(a.date));
  }, [preview, isLive, invalidDates, sourceRows, startDate, endDate, entity, status, search, sort]);

  const chartRows = useMemo(() => {
    const groups = new Map<string, number>();
    for (const row of rows) {
      const label = role === "tenant_admin" ? String(row.values.name) : role === "internal_platform_admin" ? row.status : row.entity;
      const value = row.values[spec.chartField];
      if (typeof value === "number") groups.set(label, (groups.get(label) ?? 0) + value);
    }
    return [...groups].sort((a, b) => b[1] - a[1]);
  }, [rows, role, spec.chartField]);
  const chartMax = Math.max(1, ...chartRows.map(([, value]) => value));

  const liveKpiCards = useMemo(
    () => (isLive && liveData ? buildLiveKpiCards(role, liveData.totals) : null),
    [isLive, liveData, role]
  );

  useEffect(() => {
    if (selected && !dialog.current?.open) dialog.current?.showModal();
    else if (!selected && dialog.current?.open) dialog.current?.close();
  }, [selected]);

  function chooseRange(days: number) {
    const start = new Date(`${anchor}T12:00:00Z`); start.setUTCDate(start.getUTCDate() - days + 1);
    setStartDate(start.toISOString().slice(0, 10)); setEndDate(anchor);
  }
  function resetFilters() {
    chooseRange(30); setEntity("all"); setStatus("all"); setSearch(""); setSort("date-desc");
  }

  const controlsEnabled = preview || isLive;

  return <div className="page-content role-dashboard">
    <section className="page-heading"><div><span className="eyebrow">{roleLabels[role]} dashboard</span><h1>{spec.title}</h1><p>{spec.description}</p></div><span className="dashboard-scope">{spec.scope}{tenantId && role !== "internal_platform_admin" && <small>Tenant {tenantId}</small>}</span></section>
    <div className={`dashboard-notice ${preview ? "sample" : ""}`}>
      <div>
        <b>{preview ? "Sample data preview" : isLive ? `Live V2 dashboard (${liveData.dataStatus})` : liveLoading ? "Loading live dashboard data…" : "Dashboard data is not connected"}</b>
        <p>{preview
          ? "These fictional records help you explore the dashboard. They do not represent your tenant or pharmacy assignments."
          : isLive
            ? `Connected to V2 canonical data (${liveData.stores.length} accessible pharmacies${liveData.latestBusinessDate ? `, latest business date ${liveData.latestBusinessDate}` : ""}).`
            : liveError
              ? `Live dashboard unavailable: ${liveError}`
              : "Your workspace is ready. Metrics will appear when the dashboard data is connected."}</p>
      </div>
      <button type="button" className="dashboard-secondary" aria-pressed={preview} onClick={() => { setPreview(!preview); setSelected(null); }}>{preview ? "Hide sample data" : "Show sample data"}</button>
    </div>
    <section className="dashboard-filters" aria-label="Dashboard filters">
      <label>Start date<input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label>
      <label>End date<input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} /></label>
      <label>{preview ? "Sample " : ""}{spec.entityLabel.toLowerCase()}<select value={entity} disabled={!controlsEnabled} onChange={(event) => setEntity(event.target.value)}><option value="all">{controlsEnabled ? `All ${preview ? "sample " : ""}${spec.entityLabel.toLowerCase()}s` : "Not connected"}</option>{controlsEnabled && [...new Set(sourceRows.map((row) => row.entity))].map((name) => <option key={name}>{name}</option>)}</select></label>
      <label>Status<select value={status} disabled={!controlsEnabled} onChange={(event) => setStatus(event.target.value)}><option value="all">All statuses</option>{[...new Set(sourceRows.map((row) => row.status))].map((value) => <option key={value}>{value}</option>)}</select></label>
      <div className="dashboard-presets"><button type="button" onClick={() => chooseRange(7)}>Last 7 days</button><button type="button" onClick={() => chooseRange(30)}>Last 30 days</button><button type="button" onClick={resetFilters}>Reset</button></div>
    </section>
    {invalidDates && <div className="login-error" role="alert">Choose valid start and end dates. The end date must be on or after the start date.</div>}
    <div className="dashboard-freshness">
      <span><i className={preview ? "sample" : ""} />{preview ? "Fictional data · not live" : isLive ? `Live V2 data · ${liveData.latestBusinessDate ?? "No events in range"}` : "Freshness unavailable"}</span>
      <span>{rows.length} {preview ? "sample records match" : "live records loaded"}</span>
    </div>
    <section className="metric-grid" aria-label="Key metrics">
      {liveKpiCards
        ? liveKpiCards.map((kpi, index) => (
          <article key={kpi.title} className={`metric-card tone-${["blue", "green", "amber", "rose"][index % 4]} dashboard-metric`}>
            <div className="metric-top"><span>{kpi.title}</span><span className="dashboard-card-state">{kpi.value !== null ? "Live" : "No data"}</span></div>
            <strong>{formatValue(kpi.value, kpi.type)}</strong>
            <small>{kpi.help}</small>
          </article>
        ))
        : spec.cards.map((card, index) => {
          const value = preview && !invalidDates ? cardValue(card, rows) : null;
          return <article key={card.title} className={`metric-card tone-${["blue", "green", "amber", "rose"][index % 4]} dashboard-metric`}><div className="metric-top"><span>{card.title}</span><span className={`dashboard-card-state ${value !== null ? "sample" : ""}`}>{value !== null ? "Sample" : "Unavailable"}</span></div><strong>{formatValue(value, card.type)}</strong><small>{card.help}</small></article>;
        })}
    </section>
    <div className="dashboard-content-grid">
      <article className="panel dashboard-panel"><div className="panel-heading"><div><span className="panel-kicker">{preview ? "Sample comparison" : isLive ? "Live comparison" : "Activity overview"}</span><h2>{spec.chartTitle}</h2></div></div>
        {chartRows.length > 0 ? <div className="dashboard-bars" role="img" aria-label={chartRows.map(([label, value]) => `${label}: ${formatValue(value, spec.chartType)}`).join("; ")}>{chartRows.map(([label, value]) => <div className="dashboard-bar-row" key={label}><div><span>{label}</span><b>{formatValue(value, spec.chartType)}</b></div><div className="dashboard-bar-track"><i style={{ width: `${value / chartMax * 100}%` }} /></div></div>)}</div> : <div className="dashboard-empty"><span aria-hidden="true">▥</span><h3>{controlsEnabled && !invalidDates ? "No matching activity" : "Activity data unavailable"}</h3><p>{controlsEnabled ? "Adjust the date range or filters to see activity." : "A chart will appear when activity data is connected."}</p></div>}
      </article>
      <article className="panel dashboard-panel">
        <span className="panel-kicker">{isLive && (liveData.topDrugs.length > 0 || liveData.topPayers.length > 0) ? "Live breakdown" : "Next capabilities"}</span>
        <h2>{isLive && liveData.topDrugs.length > 0 ? "Top dispensed drugs" : isLive && liveData.topPayers.length > 0 ? "Top payers" : "Workspace readiness"}</h2>
        {isLive && liveData.topDrugs.length > 0 ? (
          <div className="dashboard-readiness">
            {liveData.topDrugs.map((drug) => (
              <div key={`${drug.ndc ?? drug.drugName}`}>
                <span className="dashboard-card-state">{drug.fillCount} fills</span>
                <h3>{drug.drugName}</h3>
                <p>NDC: {drug.ndc ?? "—"} · Qty: {formatValue(drug.totalQuantity, "number")} · Revenue: {formatValue(drug.totalRevenue, "currency")}</p>
              </div>
            ))}
          </div>
        ) : isLive && liveData.topPayers.length > 0 ? (
          <div className="dashboard-readiness">
            {liveData.topPayers.map((payer) => (
              <div key={`${payer.payerName}-${payer.payerBin ?? ""}`}>
                <span className="dashboard-card-state">{payer.claimCount} claims</span>
                <h3>{payer.payerName}</h3>
                <p>Paid: {formatValue(payer.paidAmount, "currency")} · Copay: {formatValue(payer.copayAmount, "currency")}</p>
              </div>
            ))}
          </div>
        ) : (
          <div className="dashboard-readiness">{spec.upcoming.map((item) => <div key={item.title}><span className="dashboard-card-state">Not connected</span><h3>{item.title}</h3><p>{item.reason}</p></div>)}</div>
        )}
      </article>
    </div>
    <section className="panel dashboard-panel dashboard-records"><div className="panel-heading"><div><span className="panel-kicker">{preview ? "Sample records" : isLive ? "Live records" : "Workspace records"}</span><h2>{spec.tableTitle}</h2></div><div className="dashboard-table-tools"><input aria-label="Search dashboard records" placeholder="Search records…" value={search} onChange={(event) => setSearch(event.target.value)} disabled={!controlsEnabled} /><select aria-label="Sort dashboard records" value={sort} onChange={(event) => setSort(event.target.value)} disabled={!controlsEnabled}><option value="date-desc">Latest first</option><option value="name-asc">Name A–Z</option></select></div></div>
      <div className="table-scroll" role="region" aria-label={`${spec.tableTitle}, scroll horizontally for more columns`} tabIndex={0}><table><thead><tr><th>{spec.entityLabel}</th>{spec.columns.map((column) => <th key={column.key}>{column.label}</th>)}<th>Date</th><th>Status</th><th><span className="dashboard-sr-only">Details</span></th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td><b>{row.entity}</b></td>{spec.columns.map((column) => <td key={column.key}>{formatValue(row.values[column.key], column.type)}</td>)}<td>{row.date}</td><td><span className={`dashboard-row-status ${row.status === "Needs review" || row.status === "Onboarding" ? "attention" : ""}`}>{row.status}</span></td><td><button className="dashboard-row-button" aria-label={`View details for ${row.values.name ?? row.entity}`} onClick={() => setSelected(row)}>View</button></td></tr>)}</tbody></table></div>
      {rows.length === 0 && <div className="dashboard-empty"><h3>{controlsEnabled && !invalidDates ? "No matching records" : "Records are not connected"}</h3><p>{controlsEnabled ? "Try another date range, search, or filter." : "Show sample data to explore this workspace."}</p>{controlsEnabled && <button className="dashboard-secondary" onClick={resetFilters}>Reset filters</button>}</div>}
    </section>
    <dialog ref={dialog} className="dashboard-dialog" aria-labelledby="record-title" onClose={() => setSelected(null)}><div className="dashboard-dialog-head"><span className="eyebrow">{preview ? "Sample record" : "Live record"}</span><button aria-label="Close record details" onClick={() => setSelected(null)}>×</button></div><h2 id="record-title">{selected?.values.name ?? selected?.entity}</h2><p className="dashboard-detail-note">{preview ? "Fictional data for interface preview only." : "Aggregated non-PHI pharmacy summary from V2 canonical data."}</p>{selected && <dl><div><dt>{spec.entityLabel}</dt><dd>{selected.entity}</dd></div>{spec.columns.map((column) => <div key={column.key}><dt>{column.label}</dt><dd>{formatValue(selected.values[column.key], column.type)}</dd></div>)}<div><dt>Date</dt><dd>{selected.date}</dd></div><div><dt>Status</dt><dd>{selected.status}</dd></div></dl>}<button className="dashboard-secondary" onClick={() => setSelected(null)}>Close details</button></dialog>
  </div>;
}
