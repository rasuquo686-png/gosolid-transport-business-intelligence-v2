import React, { useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Download, X } from 'lucide-react';
import { validateWorkbookData } from '../services/dataProvider';
import {
  DataSourceMetadata,
  ExpenseCategory,
  NavigationTarget,
  WorkbookDataset,
} from '../types/transport';
import {
  buildMonthOptions,
  computeExpenseByCategory,
  computeKpis,
  computeMonthlyTrends,
  computeScopedTrends,
  formatCurrency,
  formatExpenseRoundingNote,
  formatMonthLabel,
  formatPercent,
} from '../utils/analytics';
import { RankedHorizontalBars, RevenueExpenseChart } from './Charts';

interface FinancialAnalysisViewProps {
  workbook: WorkbookDataset;
  selectedMonth: string;
  metadata: DataSourceMetadata;
  focusTarget?: NavigationTarget | null;
  onDismissFocus?: () => void;
}

export const FinancialAnalysisView: React.FC<FinancialAnalysisViewProps> = ({
  workbook,
  selectedMonth,
  metadata,
  focusTarget,
  onDismissFocus,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'All' | ExpenseCategory>('All');
  const [selectedVendor, setSelectedVendor] = useState<string>('All');
  const [selectedVehicle, setSelectedVehicle] = useState<string>('All');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');

  const periodRides = useMemo(
    () =>
      workbook.rides.filter((r) =>
        selectedMonth === 'all' ? true : r.monthKey === selectedMonth
      ),
    [workbook.rides, selectedMonth]
  );

  const periodExpenses = useMemo(
    () =>
      workbook.expenses.filter((e) =>
        selectedMonth === 'all' ? true : e.monthKey === selectedMonth
      ),
    [workbook.expenses, selectedMonth]
  );

  const periodFeedback = useMemo(
    () =>
      workbook.feedback.filter((f) =>
        selectedMonth === 'all' ? true : f.monthKey === selectedMonth
      ),
    [workbook.feedback, selectedMonth]
  );

  const periodKpis = useMemo(
    () => computeKpis(periodRides, periodExpenses, periodFeedback),
    [periodRides, periodExpenses, periodFeedback]
  );

  const vendorOptions = useMemo(
    () => Array.from(new Set(periodExpenses.map((e) => e.vendor))).sort(),
    [periodExpenses]
  );

  const vehicleOptions = useMemo(
    () =>
      Array.from(new Set(periodExpenses.map((e) => e.vehicleRef || 'Fleet-wide'))).sort(),
    [periodExpenses]
  );

  const filteredExpenses = useMemo(() => {
    return periodExpenses
      .filter((e) => (selectedCategory === 'All' ? true : e.category === selectedCategory))
      .filter((e) => (selectedVendor === 'All' ? true : e.vendor === selectedVendor))
      .filter((e) =>
        selectedVehicle === 'All'
          ? true
          : (e.vehicleRef || 'Fleet-wide') === selectedVehicle
      )
      .filter((e) => (dateFrom ? e.date >= dateFrom : true))
      .filter((e) => (dateTo ? e.date <= dateTo : true))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [
    periodExpenses,
    selectedCategory,
    selectedVendor,
    selectedVehicle,
    dateFrom,
    dateTo,
  ]);

  const filteredExpenseTotal = useMemo(
    () => filteredExpenses.reduce((s, e) => s + e.amount, 0),
    [filteredExpenses]
  );

  const isExpenseSubfiltered =
    selectedCategory !== 'All' ||
    selectedVendor !== 'All' ||
    selectedVehicle !== 'All' ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  const scopedTrends = useMemo(
    () => computeScopedTrends(workbook, selectedMonth),
    [workbook, selectedMonth]
  );

  const allMonthlyTrends = useMemo(() => computeMonthlyTrends(workbook), [workbook]);

  const expenseCategories = useMemo(
    () => computeExpenseByCategory(filteredExpenses),
    [filteredExpenses]
  );

  const periodCategorySum = useMemo(
    () => computeExpenseByCategory(periodExpenses).reduce((s, c) => s + c.amount, 0),
    [periodExpenses]
  );

  const allMonthsSummaryRevenue = useMemo(
    () => allMonthlyTrends.reduce((s, m) => s + m.revenue, 0),
    [allMonthlyTrends]
  );
  const allMonthsSummaryExpense = useMemo(
    () => allMonthlyTrends.reduce((s, m) => s + m.expenses, 0),
    [allMonthlyTrends]
  );

  const expenseQualityIssues = useMemo(() => {
    const report = validateWorkbookData(workbook);
    return report.issues.filter((i) => i.entity === 'Expenses');
  }, [workbook]);

  const selectedPeriodLabel = useMemo(
    () => formatMonthLabel(selectedMonth, buildMonthOptions(workbook, metadata), metadata),
    [selectedMonth, workbook, metadata]
  );

  const handleExportExpensesCsv = () => {
    const headers = [
      'Expense ID',
      'Date',
      'Category',
      metadata.isLiveConnected ? 'Payment Status' : 'Vendor',
      'Description',
      metadata.isLiveConnected ? 'Driver / Vehicle Scope' : 'Vehicle',
      'Amount (USD)',
    ];
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = filteredExpenses.map((e) =>
      [
        e.expenseId,
        e.date,
        e.category,
        e.vendor,
        e.description,
        e.vehicleRef || 'Fleet-wide',
        e.amount,
      ]
        .map(esc)
        .join(',')
    );
    const csv = [headers.map(esc).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gosolid-expenses-${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const resetExpenseFilters = () => {
    setSelectedCategory('All');
    setSelectedVendor('All');
    setSelectedVehicle('All');
    setDateFrom('');
    setDateTo('');
  };

  return (
    <div className="space-y-6">
      {/* Unaudited Demonstration Estimate Notice */}
      <div className="bg-[#111113] text-white rounded-lg p-5 flex items-start gap-3.5">
        <AlertCircle className="w-5 h-5 text-[#E2BE4E] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <h2 className="font-display text-sm font-semibold text-white">
            {metadata.isLiveConnected
              ? `Live Workbook Operating Estimate — Unaudited (${metadata.dataMode})`
              : `Demonstration Operating Estimate — Not Audited Accounting (${metadata.dataMode})`}
          </h2>
          <p className="text-xs text-neutral-300 leading-relaxed max-w-4xl">
            Completed-ride revenue ({formatCurrency(periodKpis.totalRevenue)}) includes only rides
            with status <strong>Completed</strong> in {selectedPeriodLabel}, treating{' '}
            <strong>Total_Charged_USD</strong> as the ride fare charged (falling back to{' '}
            <strong>Fare_USD</strong> where absent) and excluding separately collected{' '}
            <strong>Tip_USD</strong>. Scheduled, cancelled, and no-show bookings are excluded from
            recognized revenue. Estimated operating profit excludes taxes, depreciation, vehicle
            financing, and audited accruals.
          </p>
        </div>
      </div>

      {/* Summary Financial Metrics */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-neutral-200/90 rounded-lg p-5">
          <div className="text-xs font-medium text-neutral-500">Completed-Ride Revenue</div>
          <div className="mt-2 font-display text-2xl font-bold text-[#111113] tabular-nums">
            {formatCurrency(periodKpis.totalRevenue)}
          </div>
          <div className="mt-1.5 text-xs text-neutral-500 tabular-nums">
            {periodKpis.completedRides} completed rides · Avg{' '}
            {formatCurrency(periodKpis.avgFareCompleted)}
          </div>
        </div>

        <div className="bg-white border border-neutral-200/90 rounded-lg p-5">
          <div className="text-xs font-medium text-neutral-500">
            {isExpenseSubfiltered ? 'Filtered Recorded Expenses' : 'Recorded Expenses'}
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-[#111113] tabular-nums">
            {formatCurrency(isExpenseSubfiltered ? filteredExpenseTotal : periodKpis.recordedExpenses)}
          </div>
          <div className="mt-1.5 text-xs text-neutral-500 tabular-nums">
            {filteredExpenses.length} matching entries
            {isExpenseSubfiltered
              ? ` (of ${formatCurrency(periodKpis.recordedExpenses)} period total)`
              : ''}
          </div>
        </div>

        <div className="bg-white border border-neutral-200/90 rounded-lg p-5">
          <div className="text-xs font-medium text-neutral-500">
            Estimated Operating Profit (Unaudited)
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-[#9A7209] tabular-nums">
            {formatCurrency(periodKpis.estimatedOperatingProfit)}
          </div>
          <div className="mt-1.5 text-xs text-neutral-500 tabular-nums">
            {formatPercent(periodKpis.estimatedMarginPct)} estimated margin (period total)
          </div>
        </div>

        <div className="bg-white border border-neutral-200/90 rounded-lg p-5">
          <div className="text-xs font-medium text-neutral-500">
            Scheduled Pipeline (Not Recognized)
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-neutral-700 tabular-nums">
            {formatCurrency(periodKpis.scheduledPipelineValue)}
          </div>
          <div className="mt-1.5 text-xs text-neutral-500 tabular-nums">
            {periodKpis.scheduledRides} scheduled rides excluded from revenue
          </div>
        </div>
      </section>

      {/* Separate Base Fare, Tips & Total Charged Breakdown */}
      <section className="bg-white border border-neutral-200/90 rounded-lg p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <h3 className="font-display text-sm font-semibold text-[#111113]">
            Completed Rides: Base Fare, Separately Collected Tips &amp; Total Charged
          </h3>
          <span className="text-[11px] text-neutral-500">
            Tips are collected separately and excluded from ride fare revenue
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div className="bg-[#F7F6F2] border border-neutral-200/70 rounded-md p-3.5">
            <div className="text-neutral-500">Completed Base Fare (Fare_USD)</div>
            <div className="mt-1 font-display text-lg font-bold text-[#111113] tabular-nums">
              {formatCurrency(periodKpis.completedBaseFare)}
            </div>
            <div className="text-[11px] text-neutral-500 mt-0.5">
              Original base fare field (preserved unmodified)
            </div>
          </div>
          <div className="bg-[#F7F6F2] border border-neutral-200/70 rounded-md p-3.5">
            <div className="text-neutral-500">Separately Collected Tips (Tip_USD)</div>
            <div className="mt-1 font-display text-lg font-bold text-neutral-800 tabular-nums">
              {formatCurrency(periodKpis.completedTips)}
            </div>
            <div className="text-[11px] text-neutral-500 mt-0.5">
              Tracked separately; excluded from ride revenue &amp; profit
            </div>
          </div>
          <div className="bg-[#111113] text-white rounded-md p-3.5">
            <div className="text-neutral-300">Total Charged — Ride Fare (Total_Charged_USD)</div>
            <div className="mt-1 font-display text-lg font-bold text-[#E2BE4E] tabular-nums">
              {formatCurrency(periodKpis.completedTotalCharged)}
            </div>
            <div className="text-[11px] text-neutral-300 mt-0.5">
              Ride fare charged excluding tips (recognized revenue)
            </div>
          </div>
        </div>
      </section>

      {/* Reconciliation & Data-Quality Bar */}
      <div className="bg-white border border-neutral-200/90 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          {expenseQualityIssues.length === 0 ? (
            <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-[#B91C1C] shrink-0" />
          )}
          <span className="font-semibold text-neutral-900">Ledger Reconciliation &amp; Quality:</span>
          <span className="text-neutral-600 font-mono-tabular">
            Period Expenses ({formatCurrency(periodKpis.recordedExpenses)}) = Category Sum (
            {formatCurrency(periodCategorySum)}) · {expenseQualityIssues.length} validation issue(s)
          </span>
        </div>
        <div className="text-neutral-500 font-mono-tabular">
          All-Months Completed Rev {formatCurrency(allMonthsSummaryRevenue)} − Expenses{' '}
          {formatCurrency(allMonthsSummaryExpense)} ={' '}
          {formatCurrency(allMonthsSummaryRevenue - allMonthsSummaryExpense)}
        </div>
      </div>

      {/* Period Trend Chart + Expense Categories */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-neutral-200/90 rounded-lg p-6">
          <div className="mb-5">
            <h3 className="font-display text-base font-semibold text-[#111113]">
              {selectedMonth === 'all'
                ? 'Monthly Revenue vs. Recorded Expenses'
                : 'Weekly Revenue vs. Recorded Expenses'}
            </h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              {selectedPeriodLabel} ·{' '}
              {metadata.isLiveConnected ? 'Unaudited cash-basis estimate' : 'Demonstration cash-basis estimate'}
            </p>
          </div>
          <RevenueExpenseChart data={scopedTrends} />
        </div>

        <div className="bg-white border border-neutral-200/90 rounded-lg p-6">
          <div className="flex items-baseline justify-between gap-3 mb-5">
            <div>
              <h3 className="font-display text-base font-semibold text-[#111113]">
                Recorded Expenses by Category
              </h3>
              <p className="text-xs text-neutral-500 mt-0.5">
                {selectedPeriodLabel}
                {isExpenseSubfiltered ? ' (filtered)' : ''} · Share of displayed spend
              </p>
            </div>
            <span className="text-xs font-mono-tabular text-neutral-700 font-semibold">
              {formatCurrency(filteredExpenseTotal)}
            </span>
          </div>
          <RankedHorizontalBars
            items={expenseCategories.map((c) => ({
              label: c.category,
              count: Math.round(c.amount),
              subValue: formatPercent(c.pct),
            }))}
            barColor="bg-[#111113]"
            unitLabel="USD"
          />
          {expenseCategories.length > 0 && (
            <p className="mt-3 text-[11px] text-neutral-500 italic">
              {formatExpenseRoundingNote(expenseCategories)}
            </p>
          )}
        </div>
      </section>

      {/* Monthly Operating Summary Table */}
      <section className="bg-white border border-neutral-200/90 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-[#111113]">
              {metadata.isLiveConnected
                ? 'Monthly Operating Summary'
                : 'Monthly Demonstration Operating Summary'}
            </h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              Reconciles 100% with the All-Months Executive Overview totals
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-neutral-50 border-b border-neutral-200 text-xs font-semibold text-neutral-700">
                <th className="py-3 px-6">Month</th>
                <th className="py-3 px-4 text-right">Completed Rides</th>
                <th className="py-3 px-4 text-right">Completed Revenue</th>
                <th className="py-3 px-4 text-right">Recorded Expenses</th>
                <th className="py-3 px-4 text-right">Est. Operating Profit</th>
                <th className="py-3 px-6 text-right">Est. Margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 text-xs">
              {allMonthlyTrends.map((m) => {
                const margin = m.revenue > 0 ? (m.estimatedProfit / m.revenue) * 100 : 0;
                const isSelected = m.bucketKey === selectedMonth;
                return (
                  <tr
                    key={m.bucketKey}
                    className={isSelected ? 'bg-[#C9A227]/10 font-semibold' : 'hover:bg-[#F7F6F2]'}
                  >
                    <td className="py-3 px-6 font-medium text-neutral-900">{m.label}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-neutral-700">
                      {m.completed}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-neutral-900">
                      {formatCurrency(m.revenue)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-neutral-700">
                      {formatCurrency(m.expenses)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono-tabular font-semibold ${
                        m.estimatedProfit >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                      }`}
                    >
                      {formatCurrency(m.estimatedProfit)}
                    </td>
                    <td className="py-3 px-6 text-right font-mono-tabular text-neutral-600">
                      {formatPercent(margin)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-neutral-50 border-t border-neutral-200 text-xs font-semibold text-[#111113]">
                <td className="py-3 px-6">All Months Total</td>
                <td className="py-3 px-4 text-right font-mono-tabular">
                  {allMonthlyTrends.reduce((s, m) => s + m.completed, 0)}
                </td>
                <td className="py-3 px-4 text-right font-mono-tabular">
                  {formatCurrency(allMonthsSummaryRevenue)}
                </td>
                <td className="py-3 px-4 text-right font-mono-tabular">
                  {formatCurrency(allMonthsSummaryExpense)}
                </td>
                <td className="py-3 px-4 text-right font-mono-tabular text-[#9A7209]">
                  {formatCurrency(allMonthsSummaryRevenue - allMonthsSummaryExpense)}
                </td>
                <td className="py-3 px-6 text-right font-mono-tabular">
                  {allMonthsSummaryRevenue > 0
                    ? formatPercent(
                        ((allMonthsSummaryRevenue - allMonthsSummaryExpense) /
                          allMonthsSummaryRevenue) *
                          100
                      )
                    : '0.0%'}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* Recorded Expense Ledger with Category, Date, Vendor & Vehicle Filters */}
      <section
        id="expense-ledger-section"
        className={`scroll-mt-24 bg-white rounded-lg overflow-hidden ${
          focusTarget?.anchorId === 'expense-ledger-section'
            ? 'border-2 border-[#C9A227] ring-2 ring-[#C9A227]/20'
            : 'border border-neutral-200/90'
        }`}
      >
        <div className="px-6 py-4 border-b border-neutral-200 space-y-3">
          {focusTarget?.anchorId === 'expense-ledger-section' && focusTarget?.focusBanner && (
            <div className="px-3 py-2 bg-[#111113] text-white rounded-md text-xs flex items-center justify-between gap-2">
              <span className="text-[#E2BE4E] font-medium">{focusTarget.focusBanner}</span>
              {onDismissFocus && (
                <button
                  type="button"
                  onClick={onDismissFocus}
                  aria-label="Dismiss focus notice"
                  className="text-neutral-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-semibold text-[#111113]">
                Recorded Expense Ledger
              </h3>
              <p className="text-xs text-neutral-500 mt-0.5 font-mono-tabular">
                Showing {filteredExpenses.length} entries · Filtered total{' '}
                <strong className="text-[#111113]">{formatCurrency(filteredExpenseTotal)}</strong>
              </p>
              <p className="text-[11px] text-neutral-500 mt-0.5">
                {metadata.isLiveConnected
                  ? 'Synced from Google Sheets Expenses tab (displays Payment_Status where Vendor is not present in the external workbook, and links Driver_ID vehicle where mapped).'
                  : 'Note: Vendor and Vehicle Scope appear in the 72-ride app demonstration dataset; the external Google Sheets Expenses tab does not include Vendor or Vehicle Scope columns.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {isExpenseSubfiltered && (
                <button
                  type="button"
                  onClick={resetExpenseFilters}
                  className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-neutral-600 hover:text-neutral-900 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Clear filters
                </button>
              )}
              <button
                type="button"
                onClick={handleExportExpensesCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#111113] text-white rounded-md hover:bg-neutral-800 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#E2BE4E]" />
                Export Filtered CSV
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value as 'All' | ExpenseCategory)}
              aria-label="Filter expenses by category"
              className="px-3 py-1.5 text-xs font-medium bg-[#F7F6F2] border border-neutral-200 rounded-md text-neutral-800 focus:outline-none focus:border-[#111113]"
            >
              <option value="All">All Categories</option>
              {computeExpenseByCategory(periodExpenses).map((c) => (
                <option key={c.category} value={c.category}>
                  {c.category}
                </option>
              ))}
            </select>

            <select
              value={selectedVendor}
              onChange={(e) => setSelectedVendor(e.target.value)}
              aria-label="Filter expenses by vendor"
              className="px-3 py-1.5 text-xs font-medium bg-[#F7F6F2] border border-neutral-200 rounded-md text-neutral-800 focus:outline-none focus:border-[#111113]"
            >
              <option value="All">All Vendors</option>
              {vendorOptions.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>

            <select
              value={selectedVehicle}
              onChange={(e) => setSelectedVehicle(e.target.value)}
              aria-label="Filter expenses by vehicle"
              className="px-3 py-1.5 text-xs font-medium bg-[#F7F6F2] border border-neutral-200 rounded-md text-neutral-800 focus:outline-none focus:border-[#111113]"
            >
              <option value="All">All Vehicle Scopes</option>
              {vehicleOptions.map((veh) => (
                <option key={veh} value={veh}>
                  {veh}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5 text-xs text-neutral-600">
              <span>From</span>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                aria-label="Expense date from"
                className="px-2.5 py-1.5 text-xs bg-[#F7F6F2] border border-neutral-200 rounded-md font-mono-tabular focus:outline-none focus:border-[#111113]"
              />
              <span>To</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label="Expense date to"
                className="px-2.5 py-1.5 text-xs bg-[#F7F6F2] border border-neutral-200 rounded-md font-mono-tabular focus:outline-none focus:border-[#111113]"
              />
            </div>
          </div>
        </div>

        {filteredExpenses.length === 0 ? (
          <div className="py-10 px-6 text-center space-y-2 text-xs text-neutral-500">
            <div>No recorded expenses match the current filter selection.</div>
            <button
              type="button"
              onClick={resetExpenseFilters}
              className="px-3.5 py-1.5 bg-[#111113] text-white rounded font-medium cursor-pointer"
            >
              Reset Expense Filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#111113] text-white text-xs font-medium">
                  <th className="py-3 px-4 whitespace-nowrap">Expense ID</th>
                  <th className="py-3 px-4 whitespace-nowrap">Date</th>
                  <th className="py-3 px-4 whitespace-nowrap">Category</th>
                  <th className="py-3 px-4 whitespace-nowrap">
                    {metadata.isLiveConnected ? 'Payment Status' : 'Vendor'}
                  </th>
                  <th className="py-3 px-4 whitespace-nowrap">Description</th>
                  <th className="py-3 px-4 whitespace-nowrap">Vehicle Scope</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-xs">
                {filteredExpenses.map((exp) => (
                  <tr key={exp.expenseId} className="hover:bg-[#F7F6F2]">
                    <td className="py-3 px-4 font-mono-tabular font-semibold text-[#111113] whitespace-nowrap">
                      {exp.expenseId}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-neutral-600 whitespace-nowrap">
                      {exp.date}
                    </td>
                    <td className="py-3 px-4 font-medium text-neutral-900 whitespace-nowrap">
                      {exp.category}
                    </td>
                    <td className="py-3 px-4 text-neutral-700 whitespace-nowrap">{exp.vendor}</td>
                    <td className="py-3 px-4 text-neutral-600 max-w-[260px] truncate">
                      {exp.description}
                    </td>
                    <td className="py-3 px-4 text-neutral-600 whitespace-nowrap">
                      {exp.vehicleRef || 'Fleet-wide'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#111113] whitespace-nowrap">
                      {formatCurrency(exp.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
