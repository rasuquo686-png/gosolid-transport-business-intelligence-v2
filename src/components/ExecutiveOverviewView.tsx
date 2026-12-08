import React, { useMemo, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import {
  DataSourceMetadata,
  NavigationTarget,
  WorkbookDataset,
} from '../types/transport';
import {
  buildMonthOptions,
  computeAirportHubSummary,
  computeKpis,
  computeScopedTrends,
  computeStatusBreakdown,
  computeTopLocations,
  filterWorkbookByMonth,
  formatCurrency,
  formatMonthLabel,
  formatPercent,
  isPartialMonth,
} from '../utils/analytics';
import {
  RankedHorizontalBars,
  RevenueExpenseChart,
  RideTrendChart,
  StatusBreakdownChart,
} from './Charts';
import { DemoNoticeBanner } from './DemoNoticeBanner';

interface ExecutiveOverviewViewProps {
  workbook: WorkbookDataset;
  selectedMonth: string;
  metadata: DataSourceMetadata;
  onNavigate: (target: NavigationTarget) => void;
  focusTarget?: NavigationTarget | null;
  onDismissFocus?: () => void;
}

export const ExecutiveOverviewView: React.FC<ExecutiveOverviewViewProps> = ({
  workbook,
  selectedMonth,
  metadata,
  onNavigate,
  focusTarget,
  onDismissFocus,
}) => {
  const [locationMode, setLocationMode] = useState<'pickup' | 'destination'>('pickup');

  const scoped = useMemo(
    () => filterWorkbookByMonth(workbook, selectedMonth),
    [workbook, selectedMonth]
  );

  const kpis = useMemo(
    () => computeKpis(scoped.rides, scoped.expenses, scoped.feedback),
    [scoped]
  );

  const scopedTrends = useMemo(
    () => computeScopedTrends(workbook, selectedMonth),
    [workbook, selectedMonth]
  );

  const statusBreakdown = useMemo(
    () => computeStatusBreakdown(scoped.rides),
    [scoped.rides]
  );

  const topLocations = useMemo(
    () => computeTopLocations(scoped.rides, locationMode, 6),
    [scoped.rides, locationMode]
  );

  const airportHubs = useMemo(
    () => computeAirportHubSummary(scoped.rides),
    [scoped.rides]
  );

  const isHubFocused = focusTarget?.anchorId === 'airport-hub-summary';

  const partialNote = isPartialMonth(selectedMonth, metadata)
    ? ' Note: December 2026 is a partial month containing bookings and recorded expenses logged through Dec 7, 2026.'
    : '';

  const bookingDateNote = metadata.usesBookingDateAsPeriod
    ? ' Rides are grouped by Booking_Date (no separate Ride_Date column is present in the synced workbook).'
    : '';

  const selectedPeriodLabel = useMemo(
    () => formatMonthLabel(selectedMonth, buildMonthOptions(workbook, metadata), metadata),
    [selectedMonth, workbook, metadata]
  );

  return (
    <div className="space-y-6">
      <DemoNoticeBanner
        metadata={metadata}
        extraNote={
          metadata.isLiveConnected
            ? `${metadata.dataMode} · ${selectedPeriodLabel}. Calculated from synced Google Sheets workbook "${metadata.sourceName}" (${workbook.rides.length} rides, ${workbook.expenses.length} expenses, ${workbook.feedback.length} feedback records${metadata.lastSyncedAt ? `, last synced ${metadata.lastSyncedAt}` : ''}).${bookingDateNote}`
            : `${metadata.dataMode} · ${selectedPeriodLabel}. All figures are calculated from the active demonstration workbook (${workbook.rides.length} rides, ${workbook.expenses.length} expenses, ${workbook.feedback.length} feedback records) and do not represent live Google Sheets or audited performance.${partialNote}`
        }
      />

      {/* 6 KPI Cards */}
      <section aria-label="Key Performance Indicators" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {/* 1. Completed Rides */}
        <div className="rounded-lg border p-5 bg-white text-[#111113] border-neutral-200/90">
          <div className="flex items-start justify-between gap-3">
            <div className="text-xs font-medium text-neutral-500">Completed Rides</div>
            <button
              type="button"
              onClick={() => onNavigate({ section: 'rides' })}
              className="inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0 text-neutral-500 hover:text-[#111113] transition-colors cursor-pointer"
            >
              Details <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="mt-3 font-display text-3xl font-bold tracking-tight tabular-nums">
            {kpis.completedRides.toLocaleString('en-US')}
          </div>
          <div className="mt-2 text-xs tabular-nums text-neutral-500">
            {formatPercent(kpis.completionRate)} of {kpis.totalBookings} bookings ·{' '}
            {kpis.scheduledRides} scheduled
          </div>
        </div>

        {/* 2. Total Revenue (Completed) */}
        <div className="rounded-lg border p-5 bg-[#111113] text-white border-[#111113]">
          <div className="flex items-start justify-between gap-3">
            <div className="text-xs font-medium text-neutral-300">
              Completed-Ride Revenue
            </div>
            <button
              type="button"
              onClick={() => onNavigate({ section: 'financial' })}
              className="inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0 text-[#E2BE4E] hover:text-white transition-colors cursor-pointer"
            >
              Details <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="mt-3 font-display text-3xl font-bold tracking-tight tabular-nums">
            {formatCurrency(kpis.totalRevenue)}
          </div>
          <div className="mt-2 text-xs tabular-nums text-neutral-300">
            Avg {formatCurrency(kpis.avgFareCompleted)} / completed ride · Excludes tips &amp; scheduled/lost
          </div>
          <div className="mt-2.5 pt-2.5 border-t border-white/10 grid grid-cols-3 gap-2 text-[11px] font-mono-tabular">
            <div>
              <div className="text-neutral-400 font-sans">Base Fare</div>
              <div className="font-semibold text-white">
                {formatCurrency(kpis.completedBaseFare)}
              </div>
            </div>
            <div>
              <div className="text-neutral-400 font-sans">Tips (Sep.)</div>
              <div className="font-semibold text-neutral-200">
                {formatCurrency(kpis.completedTips)}
              </div>
            </div>
            <div>
              <div className="text-neutral-400 font-sans">Total Charged</div>
              <div className="font-semibold text-[#E2BE4E]">
                {formatCurrency(kpis.completedTotalCharged)}
              </div>
            </div>
          </div>
        </div>

        {/* 3. Recorded Expenses */}
        <div className="rounded-lg border p-5 bg-white text-[#111113] border-neutral-200/90">
          <div className="flex items-start justify-between gap-3">
            <div className="text-xs font-medium text-neutral-500">Recorded Expenses</div>
            <button
              type="button"
              onClick={() => onNavigate({ section: 'financial', anchorId: 'expense-ledger-section' })}
              className="inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0 text-neutral-500 hover:text-[#111113] transition-colors cursor-pointer"
            >
              Details <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="mt-3 font-display text-3xl font-bold tracking-tight tabular-nums">
            {formatCurrency(kpis.recordedExpenses)}
          </div>
          <div className="mt-2 text-xs tabular-nums text-neutral-500">
            {scoped.expenses.length} recorded ledger entries · {metadata.dataMode}
          </div>
        </div>

        {/* 4. Estimated Operating Profit */}
        <div className="rounded-lg border p-5 bg-white text-[#111113] border-neutral-200/90">
          <div className="flex items-start justify-between gap-3">
            <div className="text-xs font-medium text-neutral-500">
              Estimated Operating Profit
            </div>
            <button
              type="button"
              onClick={() => onNavigate({ section: 'financial' })}
              className="inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0 text-neutral-500 hover:text-[#111113] transition-colors cursor-pointer"
            >
              Details <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="mt-3 font-display text-3xl font-bold tracking-tight tabular-nums">
            {formatCurrency(kpis.estimatedOperatingProfit)}
          </div>
          <div className="mt-2 text-xs tabular-nums text-neutral-500">
            {formatPercent(kpis.estimatedMarginPct)} est. margin (unaudited estimate)
          </div>
        </div>

        {/* 5. Average Customer Rating */}
        <div className="rounded-lg border p-5 bg-white text-[#111113] border-neutral-200/90">
          <div className="flex items-start justify-between gap-3">
            <div className="text-xs font-medium text-neutral-500">Average Customer Rating</div>
            <button
              type="button"
              onClick={() => onNavigate({ section: 'cx' })}
              className="inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0 text-neutral-500 hover:text-[#111113] transition-colors cursor-pointer"
            >
              Details <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="mt-3 font-display text-3xl font-bold tracking-tight tabular-nums">
            {kpis.averageRating !== null ? `${kpis.averageRating.toFixed(2)} / 5.0` : 'N/A'}
          </div>
          <div className="mt-2 text-xs tabular-nums text-neutral-500">
            {kpis.feedbackCount > 0
              ? `${kpis.feedbackCount} feedback responses · ${formatPercent(kpis.recommendationRate || 0, 0)} recommend`
              : 'No feedback in period'}
          </div>
        </div>

        {/* 6. Separate Cancellation, No-Show & Combined Attrition Card */}
        <div className="rounded-lg border p-5 bg-white text-[#111113] border-neutral-200/90">
          <div className="flex items-start justify-between gap-3">
            <div className="text-xs font-medium text-neutral-500">
              Cancellation &amp; No-Show Rates
            </div>
            <button
              type="button"
              onClick={() =>
                onNavigate({
                  section: 'rides',
                  anchorId: 'ride-ledger-section',
                  rideStatusFilter: 'Cancelled & No-Show',
                  focusBanner: 'Showing Cancelled & No-Show bookings from Executive Overview.',
                })
              }
              className="inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0 text-neutral-500 hover:text-[#111113] transition-colors cursor-pointer"
            >
              Details <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-display text-3xl font-bold tracking-tight tabular-nums text-[#B91C1C]">
              {formatPercent(kpis.cancellationRate)}
            </span>
            <span className="text-xs text-neutral-500 font-medium">Cancelled</span>
          </div>

          <div className="mt-2.5 pt-2.5 border-t border-neutral-100 grid grid-cols-3 gap-2 text-[11px] font-mono-tabular">
            <div>
              <div className="text-neutral-500 font-sans">Cancelled</div>
              <div className="font-semibold text-neutral-900">
                {formatPercent(kpis.cancellationRate)} ({kpis.cancelledRides}/{kpis.totalBookings})
              </div>
            </div>
            <div>
              <div className="text-neutral-500 font-sans">No-Show</div>
              <div className="font-semibold text-neutral-900">
                {formatPercent(kpis.noShowRate)} ({kpis.noShowRides}/{kpis.totalBookings})
              </div>
            </div>
            <div>
              <div className="text-neutral-500 font-sans">Combined</div>
              <div className="font-semibold text-[#B91C1C]">
                {formatPercent(kpis.combinedAttritionRate)} ({kpis.cancelledAndNoShowRides}/{kpis.totalBookings})
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Primary Charts Grid: Ride Trends + Revenue Trends (Scoped to selectedMonth!) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-neutral-200/90 rounded-lg p-6">
          <div className="flex items-baseline justify-between gap-4 mb-5">
            <div>
              <h2 className="font-display text-base font-semibold text-[#111113]">
                {selectedMonth === 'all' ? 'Monthly Ride Volume Trend' : 'Weekly Ride Volume Breakdown'}
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                {selectedPeriodLabel} · Bookings by outcome
              </p>
            </div>
            <span className="text-xs font-mono-tabular text-neutral-500 whitespace-nowrap">
              {kpis.totalBookings} bookings
            </span>
          </div>
          <RideTrendChart data={scopedTrends} />
        </div>

        <div className="bg-white border border-neutral-200/90 rounded-lg p-6">
          <div className="flex items-baseline justify-between gap-4 mb-5">
            <div>
              <h2 className="font-display text-base font-semibold text-[#111113]">
                {selectedMonth === 'all'
                  ? 'Monthly Revenue & Expense Trend'
                  : 'Weekly Revenue & Expense Breakdown'}
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                {selectedPeriodLabel} · Completed revenue vs. recorded expenses
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate({ section: 'financial' })}
              className="text-xs font-medium text-[#9A7209] hover:text-[#111113] whitespace-nowrap cursor-pointer"
            >
              Financial view
            </button>
          </div>
          <RevenueExpenseChart data={scopedTrends} />
        </div>
      </section>

      {/* Secondary Charts Grid: Ride Status + Airport Hub Summary & Popular Locations */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-neutral-200/90 rounded-lg p-6">
          <div className="flex items-baseline justify-between gap-4 mb-5">
            <div>
              <h2 className="font-display text-base font-semibold text-[#111113]">
                Ride Status Breakdown
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                {selectedPeriodLabel} · Completed, scheduled, cancelled &amp; no-show
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate({ section: 'rides' })}
              className="text-xs font-medium text-[#9A7209] hover:text-[#111113] whitespace-nowrap cursor-pointer"
            >
              Manage rides
            </button>
          </div>
          <StatusBreakdownChart breakdown={statusBreakdown} total={scoped.rides.length} />
        </div>

        <div
          id="airport-hub-summary"
          className={`scroll-mt-24 bg-white rounded-lg p-6 transition-all ${
            isHubFocused
              ? 'border-2 border-[#C9A227] ring-2 ring-[#C9A227]/20'
              : 'border border-neutral-200/90'
          }`}
        >
          {isHubFocused && focusTarget?.focusBanner && (
            <div className="mb-4 px-3 py-2 bg-[#111113] text-white rounded-md text-xs flex items-center justify-between gap-2">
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

          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-[#111113]">
                Airport Hub Summary &amp; Popular Locations
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                {selectedPeriodLabel} · BWI / DCA / IAD hub volume &amp; top{' '}
                {locationMode === 'pickup' ? 'pickup' : 'drop-off'} routes
              </p>
            </div>
            <div className="inline-flex items-center p-1 bg-neutral-100 rounded-md">
              <button
                type="button"
                onClick={() => setLocationMode('pickup')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  locationMode === 'pickup'
                    ? 'bg-[#111113] text-white'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                Pickups
              </button>
              <button
                type="button"
                onClick={() => setLocationMode('destination')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  locationMode === 'destination'
                    ? 'bg-[#111113] text-white'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                Drop-Offs
              </button>
            </div>
          </div>

          {/* Dedicated Airport Hub Breakdown (BWI / DCA / IAD) */}
          <div className="grid grid-cols-3 gap-2.5 mb-5 p-3 bg-[#F7F6F2] border border-neutral-200/80 rounded-md text-xs">
            {airportHubs.map((hub) => (
              <div key={hub.code} className="space-y-0.5">
                <div className="font-semibold text-[#111113]">{hub.code} Hub</div>
                <div className="font-mono-tabular font-bold text-sm text-[#9A7209]">
                  {hub.completedRides} completed
                </div>
                <div className="font-mono-tabular text-[11px] text-neutral-600">
                  {hub.totalBookings} total · {formatCurrency(hub.completedRevenue)}
                </div>
              </div>
            ))}
          </div>

          <RankedHorizontalBars
            items={topLocations.map((loc) => ({
              label: loc.location,
              count: loc.count,
              subValue: loc.revenue > 0 ? formatCurrency(loc.revenue) : undefined,
            }))}
            barColor="bg-[#C9A227]"
          />

          <div className="mt-4 pt-3 border-t border-neutral-100 flex items-center justify-between gap-2 text-xs">
            <span className="text-neutral-500">
              Counts include inbound &amp; outbound airport corridor legs
            </span>
            <button
              type="button"
              onClick={() =>
                onNavigate({
                  section: 'rides',
                  anchorId: 'ride-ledger-section',
                  rideServiceFilter: 'Airport Transfer',
                  focusBanner: 'Filtered to Airport Transfers from Airport Hub Summary.',
                })
              }
              className="inline-flex items-center gap-1 font-semibold text-[#9A7209] hover:text-[#111113] whitespace-nowrap cursor-pointer"
            >
              Inspect Airport Transfers <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
