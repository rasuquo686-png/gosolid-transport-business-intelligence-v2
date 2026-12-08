import React, { useMemo, useState } from 'react';
import { Download, FileDown, Printer } from 'lucide-react';
import { DataSourceMetadata, WorkbookDataset } from '../types/transport';
import {
  buildMonthOptions,
  computeCxMetrics,
  computeExpenseByCategory,
  computeKpis,
  computeScopedTrends,
  filterWorkbookByMonth,
  formatCurrency,
  formatExpenseRoundingNote,
  formatPercent,
  formatReportPeriodLabel,
  generateInsightsFromData,
  isPartialMonth,
} from '../utils/analytics';
import { downloadExecutiveReportPdf, formatReadableRoute } from '../utils/reportPdf';
import { buildExecutiveSummaryText } from '../utils/reportSummary';
import { BrandLogo } from './BrandLogo';

interface MonthlyReportsViewProps {
  workbook: WorkbookDataset;
  selectedMonth: string;
  onSelectMonth: (monthKey: string) => void;
  metadata: DataSourceMetadata;
}

export const MonthlyReportsView: React.FC<MonthlyReportsViewProps> = ({
  workbook,
  selectedMonth,
  onSelectMonth,
  metadata,
}) => {
  const generatedTimestamp = useMemo(
    () =>
      new Date().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }),
    []
  );

  const scoped = useMemo(
    () => filterWorkbookByMonth(workbook, selectedMonth),
    [workbook, selectedMonth]
  );

  const kpis = useMemo(
    () => computeKpis(scoped.rides, scoped.expenses, scoped.feedback),
    [scoped]
  );

  const periodTrends = useMemo(
    () => computeScopedTrends(workbook, selectedMonth),
    [workbook, selectedMonth]
  );

  const expenseCategories = useMemo(
    () => computeExpenseByCategory(scoped.expenses),
    [scoped.expenses]
  );
  const monthOptions = useMemo(
    () => buildMonthOptions(workbook, metadata),
    [workbook, metadata]
  );

  const cx = useMemo(() => computeCxMetrics(scoped.feedback), [scoped.feedback]);
  const insights = useMemo(
    () => generateInsightsFromData(workbook, selectedMonth, metadata),
    [workbook, selectedMonth, metadata]
  );

  const highlightedComments = useMemo(() => {
    return [...scoped.feedback]
      .sort((a, b) => b.submittedDate.localeCompare(a.submittedDate))
      .slice(0, 4);
  }, [scoped.feedback]);

  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const partial = isPartialMonth(selectedMonth, metadata);
  const periodLabel = formatReportPeriodLabel(selectedMonth, metadata, monthOptions);
  const expenseRoundingNote = useMemo(
    () => formatExpenseRoundingNote(expenseCategories),
    [expenseCategories]
  );

  const handleDownloadPdf = () => {
    const fileName = downloadExecutiveReportPdf({
      selectedMonth,
      generatedTimestamp,
      metadata,
      monthOptions,
      kpis,
      periodTrends,
      expenseCategories,
      expenseCount: scoped.expenses.length,
      cx,
      highlightedComments,
      insights,
    });
    setExportStatus(`Saved formatted PDF report: ${fileName}`);
  };

  const handlePrintView = () => {
    setExportStatus(
      'Triggered browser print dialog. If an embedded preview iframe suppresses printing, use Download PDF (.pdf) for the same paginated report.'
    );
    window.print();
  };

  const handleDownloadSummary = () => {
    const content = buildExecutiveSummaryText({
      selectedMonth,
      generatedTimestamp,
      metadata,
      monthOptions,
      kpis,
      periodTrends,
      expenseCategories,
      expenseCount: scoped.expenses.length,
      cx,
      highlightedComments,
      insights,
    });

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const fileName = `gosolid-executive-report-${selectedMonth}.txt`;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    setExportStatus(`Saved plain-text executive brief: ${fileName}`);
  };

  return (
    <div className="space-y-6">
      {/* Screen-only Report Controls */}
      <div className="no-print bg-white border border-neutral-200/90 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="report-month-select" className="text-xs font-semibold text-neutral-700">
            Report Period:
          </label>
          <select
            id="report-month-select"
            value={selectedMonth}
            onChange={(e) => onSelectMonth(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-[#F7F6F2] border border-neutral-200 rounded-md text-neutral-900 focus:outline-none focus:border-[#111113]"
          >
            {monthOptions.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleDownloadSummary}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-neutral-300 text-neutral-900 rounded-md hover:bg-neutral-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download Brief (.txt)
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#111113] text-white rounded-md hover:bg-neutral-800 transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5 text-[#E2BE4E]" />
            Download PDF (.pdf)
          </button>

          <button
            type="button"
            onClick={handlePrintView}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#F7F6F2] border border-neutral-300 text-[#111113] rounded-md hover:bg-neutral-100 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-[#9A7209]" />
            Print / Save via Browser
          </button>
        </div>
      </div>

      {exportStatus && (
        <div className="no-print bg-[#111113] text-neutral-200 border border-neutral-800 rounded-md px-4 py-2.5 text-xs flex items-center justify-between gap-3">
          <span>{exportStatus}</span>
          <button
            type="button"
            onClick={() => setExportStatus(null)}
            className="text-[#E2BE4E] hover:underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Printable Executive Document */}
      <div className="print-container bg-white border border-neutral-200/90 rounded-lg p-6 sm:p-10 space-y-8 max-w-5xl mx-auto">
        {/* Report Masthead */}
        <header className="pb-6 border-b-2 border-[#111113] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-3">
            <BrandLogo variant="light" />
            <div>
              <h1 className="font-display text-2xl font-bold text-[#111113] tracking-tight">
                {selectedMonth === 'all'
                  ? 'Full-Period Executive Performance Report'
                  : 'Monthly Executive Performance Report'}
              </h1>
              <p className="text-xs text-neutral-600 mt-1">
                Maryland Airport &amp; Private Transportation Operations · Reporting Period:{' '}
                <strong className="text-[#111113]">{periodLabel}</strong>
                {partial && (
                  <span className="ml-1.5 font-semibold text-[#9A7209]">
                    (Partial Month — Data through Dec 7, 2026)
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right text-xs text-neutral-600 font-mono-tabular space-y-1">
            <div>Mode: {metadata.dataMode}</div>
            <div>Source: {metadata.sourceName}</div>
            <div>Generated: {generatedTimestamp}</div>
            <div>Status: Unaudited Operating Estimate</div>
          </div>
        </header>

        {/* Report Notice */}
        <div className="print-card-avoid bg-[#F7F6F2] border border-neutral-200 rounded-md px-4 py-3 text-xs text-neutral-700 leading-relaxed">
          {metadata.isLiveConnected ? (
            <>
              <strong className="text-[#111113]">Live Workbook Report Notice:</strong> Figures below
              reconcile identically with Executive Overview, Ride Management, Financial Analysis,
              Customer Experience, and Business Insights for <strong>{periodLabel}</strong>, synced
              from Google Sheets workbook <strong>{metadata.sourceName}</strong> (
              {workbook.rides.length} rides, {workbook.expenses.length} expenses,{' '}
              {workbook.feedback.length} feedback records). Financial totals reflect an unaudited
              operating estimate and do not constitute statutory accounting.
            </>
          ) : (
            <>
              <strong className="text-[#111113]">Demonstration Report Notice:</strong> Figures below
              reconcile identically with Executive Overview, Ride Management, Financial Analysis,
              Customer Experience, and Business Insights for <strong>{periodLabel}</strong>.
              Financial totals reflect an unaudited estimated operating profit and do not represent
              live Google Sheets data or statutory accounting.
            </>
          )}
        </div>

        {/* Section 1: KPI Summary Grid */}
        <section className="space-y-3">
          <h2 className="print-heading-keep font-display text-base font-semibold text-[#111113] border-b border-neutral-200 pb-2">
            01. Executive KPI Summary
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <div className="print-card-avoid border border-neutral-200 rounded-md p-4">
              <div className="text-xs text-neutral-500">Completed Rides</div>
              <div className="mt-1 font-display text-2xl font-bold text-[#111113] tabular-nums">
                {kpis.completedRides}
              </div>
              <div className="text-[11px] text-neutral-500 mt-0.5 tabular-nums">
                {formatPercent(kpis.completionRate)} of {kpis.totalBookings} bookings ·{' '}
                {kpis.scheduledRides} scheduled
              </div>
            </div>

            <div className="print-card-avoid border border-neutral-200 rounded-md p-4">
              <div className="text-xs text-neutral-500">Completed-Ride Revenue</div>
              <div className="mt-1 font-display text-2xl font-bold text-[#111113] tabular-nums">
                {formatCurrency(kpis.totalRevenue)}
              </div>
              <div className="text-[11px] text-neutral-500 mt-0.5 tabular-nums">
                Avg {formatCurrency(kpis.avgFareCompleted)} / ride (excludes tips &amp; scheduled/lost)
              </div>
            </div>

            <div className="print-card-avoid border border-neutral-200 rounded-md p-4">
              <div className="text-xs text-neutral-500">Recorded Expenses</div>
              <div className="mt-1 font-display text-2xl font-bold text-[#111113] tabular-nums">
                {formatCurrency(kpis.recordedExpenses)}
              </div>
              <div className="text-[11px] text-neutral-500 mt-0.5 tabular-nums">
                {scoped.expenses.length} recorded ledger entries
              </div>
            </div>

            <div className="print-card-avoid border border-neutral-200 rounded-md p-4">
              <div className="text-xs text-neutral-500">
                Unaudited Estimated Operating Profit
              </div>
              <div className="mt-1 font-display text-2xl font-bold text-[#9A7209] tabular-nums">
                {formatCurrency(kpis.estimatedOperatingProfit)}
              </div>
              <div className="text-[11px] text-neutral-500 mt-0.5 tabular-nums">
                {formatPercent(kpis.estimatedMarginPct)} est. margin
              </div>
            </div>

            <div className="print-card-avoid border border-neutral-200 rounded-md p-4">
              <div className="text-xs text-neutral-500">Average Customer Rating</div>
              <div className="mt-1 font-display text-2xl font-bold text-[#111113] tabular-nums">
                {kpis.averageRating !== null ? `${kpis.averageRating.toFixed(2)} / 5.0` : 'N/A'}
              </div>
              <div className="text-[11px] text-neutral-500 mt-0.5 tabular-nums">
                {kpis.feedbackCount} responses ·{' '}
                {kpis.recommendationRate !== null
                  ? `${formatPercent(kpis.recommendationRate, 0)} recommend`
                  : 'N/A'}
              </div>
            </div>

            <div className="print-card-avoid border border-neutral-200 rounded-md p-4">
              <div className="text-xs text-neutral-500">Cancellation &amp; No-Show Rates</div>
              <div className="mt-1 font-mono-tabular text-xs space-y-0.5 text-neutral-800">
                <div>
                  Cancelled: <strong>{formatPercent(kpis.cancellationRate)}</strong> (
                  {kpis.cancelledRides}/{kpis.totalBookings})
                </div>
                <div>
                  No-Show: <strong>{formatPercent(kpis.noShowRate)}</strong> ({kpis.noShowRides}/
                  {kpis.totalBookings})
                </div>
                <div className="text-[#B91C1C]">
                  Combined: <strong>{formatPercent(kpis.combinedAttritionRate)}</strong> (
                  {kpis.cancelledAndNoShowRides}/{kpis.totalBookings})
                </div>
              </div>
            </div>
          </div>

          <div className="print-card-avoid grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#F7F6F2] border border-neutral-200 rounded-md p-3.5 text-xs">
            <div>
              <div className="text-neutral-500">Completed Base Fare (Fare_USD)</div>
              <div className="font-mono-tabular font-bold text-sm text-[#111113] mt-0.5">
                {formatCurrency(kpis.completedBaseFare)}
              </div>
            </div>
            <div>
              <div className="text-neutral-500">Separately Collected Tips (Tip_USD)</div>
              <div className="font-mono-tabular font-bold text-sm text-neutral-800 mt-0.5">
                {formatCurrency(kpis.completedTips)}{' '}
                <span className="font-sans font-normal text-[11px] text-neutral-500">
                  (excluded from ride revenue)
                </span>
              </div>
            </div>
            <div>
              <div className="text-neutral-500">Total Charged — Ride Fare (Total_Charged_USD)</div>
              <div className="font-mono-tabular font-bold text-sm text-[#9A7209] mt-0.5">
                {formatCurrency(kpis.completedTotalCharged)}
              </div>
            </div>
          </div>
        </section>

        {/* Section 2 & 3: Period Trajectory & Expense Categories */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="print-card-avoid space-y-3">
            <h2 className="print-heading-keep font-display text-base font-semibold text-[#111113] border-b border-neutral-200 pb-2">
              02. {selectedMonth === 'all' ? 'Monthly Trajectory' : 'Weekly Period Breakdown'}
            </h2>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-neutral-200 text-neutral-500">
                  <th className="py-2 font-medium">
                    {selectedMonth === 'all' ? 'Month' : 'Window'}
                  </th>
                  <th className="py-2 text-right font-medium">Completed</th>
                  <th className="py-2 text-right font-medium">Revenue</th>
                  <th className="py-2 text-right font-medium">Expenses</th>
                  <th className="py-2 text-right font-medium">Est. Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 font-mono-tabular">
                {periodTrends.map((m) => (
                  <tr key={m.bucketKey}>
                    <td className="py-2 font-sans text-neutral-900">{m.shortLabel}</td>
                    <td className="py-2 text-right text-neutral-700">{m.completed}</td>
                    <td className="py-2 text-right text-neutral-900">
                      {formatCurrency(m.revenue)}
                    </td>
                    <td className="py-2 text-right text-neutral-700">
                      {formatCurrency(m.expenses)}
                    </td>
                    <td className="py-2 text-right text-neutral-900">
                      {formatCurrency(m.estimatedProfit)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-neutral-300 font-mono-tabular font-semibold text-[#111113]">
                  <td className="py-2 font-sans">Period Total</td>
                  <td className="py-2 text-right">{kpis.completedRides}</td>
                  <td className="py-2 text-right">{formatCurrency(kpis.totalRevenue)}</td>
                  <td className="py-2 text-right">{formatCurrency(kpis.recordedExpenses)}</td>
                  <td className="py-2 text-right">
                    {formatCurrency(kpis.estimatedOperatingProfit)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="print-card-avoid space-y-3">
            <h2 className="print-heading-keep font-display text-base font-semibold text-[#111113] border-b border-neutral-200 pb-2">
              03. Recorded Expenses by Category
            </h2>
            {expenseCategories.length === 0 ? (
              <p className="text-xs text-neutral-500 py-4">No recorded expenses in this period.</p>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 text-neutral-500">
                    <th className="py-2 font-medium">Category</th>
                    <th className="py-2 text-right font-medium">Entries</th>
                    <th className="py-2 text-right font-medium">Amount</th>
                    <th className="py-2 text-right font-medium">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 font-mono-tabular">
                  {expenseCategories.map((c) => (
                    <tr key={c.category}>
                      <td className="py-2 font-sans text-neutral-900">{c.category}</td>
                      <td className="py-2 text-right text-neutral-600">{c.count}</td>
                      <td className="py-2 text-right font-semibold text-neutral-900">
                        {formatCurrency(c.amount)}
                      </td>
                      <td className="py-2 text-right text-neutral-600">{formatPercent(c.pct)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-neutral-300 font-mono-tabular font-semibold text-[#111113]">
                    <td className="py-2 font-sans">Total Recorded Expenses</td>
                    <td className="py-2 text-right">{scoped.expenses.length}</td>
                    <td className="py-2 text-right">{formatCurrency(kpis.recordedExpenses)}</td>
                    <td className="py-2 text-right">100.0%</td>
                  </tr>
                </tfoot>
              </table>
            )}
            {expenseRoundingNote && (
              <p className="text-[11px] text-neutral-500 italic">{expenseRoundingNote}</p>
            )}
          </div>
        </section>

        {/* Section 4: Customer Feedback Highlights */}
        <section className="space-y-3">
          <h2 className="print-heading-keep font-display text-base font-semibold text-[#111113] border-b border-neutral-200 pb-2">
            04. Customer Experience &amp; Feedback Highlights
          </h2>
          {cx.count === 0 ? (
            <p className="text-xs text-neutral-500">No customer feedback recorded for this period.</p>
          ) : (
            <div className="space-y-4">
              <div className="print-card-avoid grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs bg-[#F7F6F2] p-3.5 rounded-md">
                <div>
                  <span className="text-neutral-500">Overall</span>
                  <div className="font-mono-tabular font-bold text-sm text-[#111113] mt-0.5">
                    {cx.overallAvg.toFixed(2)} / 5.00
                  </div>
                </div>
                <div>
                  <span className="text-neutral-500">Punctuality</span>
                  <div className="font-mono-tabular font-bold text-sm text-[#111113] mt-0.5">
                    {cx.punctualityAvg.toFixed(2)} / 5.00
                  </div>
                </div>
                <div>
                  <span className="text-neutral-500">Vehicle Condition</span>
                  <div className="font-mono-tabular font-bold text-sm text-[#111113] mt-0.5">
                    {cx.vehicleAvg.toFixed(2)} / 5.00
                  </div>
                </div>
                <div>
                  <span className="text-neutral-500">Professionalism</span>
                  <div className="font-mono-tabular font-bold text-sm text-[#111113] mt-0.5">
                    {cx.professionalismAvg.toFixed(2)} / 5.00
                  </div>
                </div>
                <div>
                  <span className="text-neutral-500">Recommend Rate</span>
                  <div className="font-mono-tabular font-bold text-sm text-[#15803D] mt-0.5">
                    {formatPercent(cx.recommendationPct)} ({cx.recommendCount}/{cx.count})
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {highlightedComments.map((fb) => (
                  <div key={fb.feedbackId} className="print-card-avoid border border-neutral-200 rounded-md p-3.5 text-xs">
                    <div className="flex items-baseline justify-between gap-2 font-medium text-neutral-900">
                      <span>{fb.customerName}</span>
                      <span className="font-mono-tabular text-neutral-600">
                        {fb.overallRating}.0 / 5.0
                      </span>
                    </div>
                    <p className="mt-1.5 text-neutral-700 italic leading-relaxed">
                      &ldquo;{fb.comment}&rdquo;
                    </p>
                    <div className="mt-2 text-[11px] text-neutral-500 font-mono-tabular">
                      {fb.rideId} · {formatReadableRoute(fb.routeSummary)} · {fb.driverName}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Section 5: Actionable Recommendations */}
        <section className="space-y-3">
          <h2 className="print-heading-keep font-display text-base font-semibold text-[#111113] border-b border-neutral-200 pb-2">
            05. Actionable Recommendations
          </h2>
          <div className="space-y-3">
            {insights.map((ins, i) => (
              <div key={ins.id} className="print-card-avoid border border-neutral-200 rounded-md p-4 text-xs space-y-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <div className="font-semibold text-sm text-[#111113]">
                    {i + 1}. [{ins.priority} Priority] {ins.title}
                  </div>
                  <div className="font-mono-tabular text-[#9A7209] font-semibold shrink-0">
                    {ins.metricHighlight}
                  </div>
                </div>
                <p className="text-neutral-700 leading-relaxed">
                  <strong className="text-neutral-900">Observation:</strong> {ins.observation}
                </p>
                <p className="text-neutral-600 leading-relaxed">
                  <strong className="text-neutral-800">Why It Matters:</strong> {ins.whyItMatters}
                </p>
                <p className="text-neutral-900 leading-relaxed">
                  <strong className="text-[#9A7209]">Suggested Action:</strong> {ins.suggestedAction}
                </p>
              </div>
            ))}
          </div>
        </section>

        <footer className="pt-4 border-t border-neutral-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500">
          <span>
            GoSolid Transport · {metadata.dataMode} · Generated {generatedTimestamp}
          </span>
          <span>
            {metadata.isLiveConnected
              ? 'Live Google Sheets Workbook Report · Unaudited Operating Estimate'
              : 'Demonstration Workbook Report · Not for statutory or tax filing'}
          </span>
        </footer>
      </div>
    </div>
  );
};
