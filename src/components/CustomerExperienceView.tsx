import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ExternalLink, Search, Star, X } from 'lucide-react';
import { DataSourceMetadata, NavigationTarget, WorkbookDataset } from '../types/transport';
import {
  buildMonthOptions,
  computeChauffeurPerformance,
  computeCxMetrics,
  computeMonthlyCxTrends,
  computeVehiclePerformance,
  filterWorkbookByMonth,
  formatMonthLabel,
  formatPercent,
  getFeedbackAttentionReason,
  getRideChargedFare,
} from '../utils/analytics';
import { DemoNoticeBanner } from './DemoNoticeBanner';

interface CustomerExperienceViewProps {
  workbook: WorkbookDataset;
  selectedMonth: string;
  metadata: DataSourceMetadata;
  onNavigate?: (target: NavigationTarget) => void;
  focusTarget?: NavigationTarget | null;
  onDismissFocus?: () => void;
}

type FeedbackFilterKey =
  | 'all'
  | '5'
  | '4'
  | '3_or_less'
  | 'flagged'
  | 'not_recommend';

export const CustomerExperienceView: React.FC<CustomerExperienceViewProps> = ({
  workbook,
  selectedMonth,
  metadata,
  onNavigate,
  focusTarget,
  onDismissFocus,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [ratingFilter, setRatingFilter] = useState<FeedbackFilterKey>('all');
  const [comparisonTab, setComparisonTab] = useState<'chauffeurs' | 'vehicles' | 'monthly'>(
    'chauffeurs'
  );

  useEffect(() => {
    if (!focusTarget || focusTarget.section !== 'cx') return;
    if (focusTarget.cxFilter) {
      setRatingFilter(focusTarget.cxFilter);
      setSearchQuery('');
    }
  }, [focusTarget]);

  const scoped = useMemo(
    () => filterWorkbookByMonth(workbook, selectedMonth),
    [workbook, selectedMonth]
  );

  const metrics = useMemo(() => computeCxMetrics(scoped.feedback), [scoped.feedback]);

  const chauffeurRows = useMemo(
    () =>
      computeChauffeurPerformance(workbook.drivers, scoped.rides, scoped.feedback),
    [workbook.drivers, scoped.rides, scoped.feedback]
  );

  const vehicleRows = useMemo(
    () => computeVehiclePerformance(scoped.rides, scoped.feedback),
    [scoped.rides, scoped.feedback]
  );

  const monthlyCxRows = useMemo(
    () => computeMonthlyCxTrends(workbook.feedback),
    [workbook.feedback]
  );

  const completedRidesCount = useMemo(
    () => scoped.rides.filter((r) => r.status === 'Completed').length,
    [scoped.rides]
  );

  const flaggedEntries = useMemo(
    () =>
      scoped.feedback
        .map((fb) => ({ fb, reason: getFeedbackAttentionReason(fb) }))
        .filter((item): item is { fb: typeof item.fb; reason: string } => item.reason !== null),
    [scoped.feedback]
  );

  const rideLookup = useMemo(
    () => new Map(workbook.rides.map((r) => [r.rideId, r])),
    [workbook.rides]
  );

  const customerLookup = useMemo(
    () => new Map(workbook.customers.map((c) => [c.customerId, c])),
    [workbook.customers]
  );

  const filteredComments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scoped.feedback
      .filter((f) => {
        if (ratingFilter === '5') return f.overallRating === 5;
        if (ratingFilter === '4') return f.overallRating === 4;
        if (ratingFilter === '3_or_less') return f.overallRating <= 3;
        if (ratingFilter === 'flagged') return getFeedbackAttentionReason(f) !== null;
        if (ratingFilter === 'not_recommend') return !f.wouldRecommend;
        return true;
      })
      .filter((f) => {
        if (!q) return true;
        return (
          f.customerName.toLowerCase().includes(q) ||
          f.driverName.toLowerCase().includes(q) ||
          f.rideId.toLowerCase().includes(q) ||
          f.routeSummary.toLowerCase().includes(q) ||
          f.vehicle.toLowerCase().includes(q) ||
          f.comment.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.submittedDate.localeCompare(a.submittedDate));
  }, [scoped.feedback, ratingFilter, searchQuery]);

  const dimensionCards = [
    { label: 'Overall Rating', score: metrics.overallAvg },
    { label: 'Punctuality', score: metrics.punctualityAvg },
    { label: 'Vehicle Condition', score: metrics.vehicleAvg },
    { label: 'Driver Professionalism', score: metrics.professionalismAvg },
  ];

  const responseCoveragePct =
    completedRidesCount > 0 ? (scoped.feedback.length / completedRidesCount) * 100 : 0;

  const selectedPeriodLabel = useMemo(
    () => formatMonthLabel(selectedMonth, buildMonthOptions(workbook, metadata), metadata),
    [selectedMonth, workbook, metadata]
  );

  return (
    <div className="space-y-6">
      <DemoNoticeBanner
        metadata={metadata}
        extraNote={`${metadata.dataMode} · ${selectedPeriodLabel}. ${scoped.feedback.length} feedback submissions recorded across ${completedRidesCount} completed rides (${formatPercent(responseCoveragePct, 0)} response coverage). Completed rides without a submitted survey are never treated as negative ratings.`}
      />

      {/* 5 CX KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {dimensionCards.map((dim) => (
          <div key={dim.label} className="bg-white border border-neutral-200/90 rounded-lg p-5">
            <div className="text-xs font-medium text-neutral-500">{dim.label}</div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="font-display text-2xl font-bold text-[#111113] tabular-nums">
                {metrics.count > 0 ? dim.score.toFixed(2) : 'N/A'}
              </span>
              {metrics.count > 0 && (
                <span className="text-xs font-mono-tabular text-neutral-400">/ 5.00</span>
              )}
            </div>
            <div className="mt-3 w-full h-1.5 bg-neutral-100 rounded-xs overflow-hidden">
              <div
                style={{ width: `${metrics.count > 0 ? (dim.score / 5) * 100 : 0}%` }}
                className="h-full bg-[#C9A227]"
              />
            </div>
          </div>
        ))}

        <div className="bg-[#111113] text-white border border-[#111113] rounded-lg p-5">
          <div className="text-xs font-medium text-neutral-300">Would Recommend</div>
          <div className="mt-2 font-display text-2xl font-bold text-[#E2BE4E] tabular-nums">
            {metrics.count > 0 ? formatPercent(metrics.recommendationPct) : 'N/A'}
          </div>
          <div className="mt-2 text-xs text-neutral-300 tabular-nums">
            {metrics.recommendCount} yes · {metrics.nonRecommendCount} no ({metrics.count} total)
          </div>
        </div>
      </section>

      {/* Management Attention & Non-Recommending Customers Summary */}
      <section className="bg-white border border-neutral-200/90 rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-neutral-100">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-[#B91C1C]" />
            <div>
              <h2 className="font-display text-base font-semibold text-[#111113]">
                Management Follow-Up Queue &amp; Non-Recommending Responses
              </h2>
              <p className="text-xs text-neutral-500">
                Flags any submission with rating ≤ 3 in any dimension or Would Recommend = No
              </p>
            </div>
          </div>
          <div className="text-xs font-mono-tabular text-neutral-700">
            <strong className="text-[#B91C1C]">{flaggedEntries.length}</strong> requiring attention ·{' '}
            <strong>{metrics.nonRecommendCount}</strong> non-recommending
          </div>
        </div>

        {flaggedEntries.length === 0 ? (
          <div className="text-xs text-neutral-600 py-2">
            No low-rated (≤ 3) or non-recommending feedback entries in {selectedPeriodLabel}.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {flaggedEntries.map(({ fb, reason }) => (
              <div
                key={fb.feedbackId}
                className="border border-neutral-200 rounded-md p-4 bg-[#F7F6F2]/70 space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-semibold text-[#111113]">
                    {fb.customerName} ({fb.feedbackId})
                  </span>
                  <span className="font-semibold text-[#B91C1C]">Requires Follow-Up</span>
                </div>
                <div className="font-mono-tabular text-[11px] text-neutral-600">
                  Flag Reason: {reason}
                </div>
                <p className="text-neutral-800 italic leading-relaxed">
                  &ldquo;{fb.comment}&rdquo;
                </p>
                <div className="pt-1 text-[11px] font-mono-tabular text-neutral-500 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Ride {fb.rideId} · {fb.driverName} · {fb.vehicle}
                  </span>
                  <span>{fb.submittedDate}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Rating Distribution & Dimension Comparison */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-neutral-200/90 rounded-lg p-6">
          <h2 className="font-display text-base font-semibold text-[#111113]">
            Overall Rating Distribution
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5 mb-5">
            {metrics.count} {metadata.isLiveConnected ? 'synced' : 'demonstration'} feedback{' '}
            submissions in {selectedPeriodLabel}
          </p>
          <div className="space-y-3">
            {metrics.ratingDistribution.map((row) => (
              <div key={row.stars} className="flex items-center gap-3 text-xs">
                <div className="w-16 flex items-center gap-1 font-mono-tabular font-medium text-neutral-800 shrink-0">
                  <span>{row.stars}</span>
                  <Star className="w-3.5 h-3.5 fill-[#C9A227] text-[#C9A227]" />
                </div>
                <div className="flex-1 h-2.5 bg-neutral-100 rounded-xs overflow-hidden">
                  <div
                    style={{ width: `${row.pct}%` }}
                    className="h-full bg-[#111113] rounded-xs"
                  />
                </div>
                <div className="w-24 text-right font-mono-tabular text-neutral-600 shrink-0">
                  <strong className="text-neutral-900">{row.count}</strong> ({row.pct.toFixed(0)}%)
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-neutral-200/90 rounded-lg p-6">
          <h2 className="font-display text-base font-semibold text-[#111113]">
            Service Quality Dimension Comparison
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5 mb-5">
            Average score across passenger evaluation criteria (1.00–5.00 scale)
          </p>
          <div className="space-y-4">
            {dimensionCards.map((dim) => (
              <div key={dim.label} className="space-y-1.5">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="font-medium text-neutral-800">{dim.label}</span>
                  <span className="font-mono-tabular font-semibold text-[#111113]">
                    {metrics.count > 0 ? `${dim.score.toFixed(2)} / 5.00` : 'N/A'}
                  </span>
                </div>
                <div className="w-full h-2.5 bg-neutral-100 rounded-xs overflow-hidden">
                  <div
                    style={{ width: `${metrics.count > 0 ? (dim.score / 5) * 100 : 0}%` }}
                    className="h-full bg-[#C9A227] rounded-xs"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Chauffeur, Vehicle & Monthly Satisfaction Comparisons */}
      <section className="bg-white border border-neutral-200/90 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#111113]">
              Performance Comparisons from Actual Feedback Records
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Compare scores across chauffeurs, fleet vehicles, and reporting months
            </p>
          </div>

          <div className="inline-flex items-center p-1 bg-neutral-100 rounded-md">
            {[
              { key: 'chauffeurs', label: 'By Chauffeur' },
              { key: 'vehicles', label: 'By Vehicle' },
              { key: 'monthly', label: 'Monthly Comparison' },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() =>
                  setComparisonTab(tab.key as 'chauffeurs' | 'vehicles' | 'monthly')
                }
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  comparisonTab === tab.key
                    ? 'bg-[#111113] text-white'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          {comparisonTab === 'chauffeurs' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600 font-semibold">
                  <th className="py-3 px-6">Chauffeur</th>
                  <th className="py-3 px-4 text-right">Completed Rides</th>
                  <th className="py-3 px-4 text-right">Feedback Count</th>
                  <th className="py-3 px-4 text-right">Overall Avg</th>
                  <th className="py-3 px-4 text-right">Punctuality Avg</th>
                  <th className="py-3 px-4 text-right">Professionalism Avg</th>
                  <th className="py-3 px-6 text-right">Recommend Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {chauffeurRows.map((row) => (
                  <tr key={row.driverId} className="hover:bg-[#F7F6F2]">
                    <td className="py-3 px-6 font-medium text-neutral-900">
                      {row.driverName}{' '}
                      <span className="font-mono-tabular text-neutral-500">({row.driverId})</span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular">{row.completedRides}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular">{row.feedbackCount}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold">
                      {row.avgOverallRating !== null ? row.avgOverallRating.toFixed(2) : 'No data'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular">
                      {row.avgPunctualityRating !== null
                        ? row.avgPunctualityRating.toFixed(2)
                        : 'No data'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular">
                      {row.avgProfessionalismRating !== null
                        ? row.avgProfessionalismRating.toFixed(2)
                        : 'No data'}
                    </td>
                    <td className="py-3 px-6 text-right font-mono-tabular font-semibold">
                      {row.recommendRate !== null ? formatPercent(row.recommendRate) : 'No data'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {comparisonTab === 'vehicles' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600 font-semibold">
                  <th className="py-3 px-6">Vehicle Class</th>
                  <th className="py-3 px-4 text-right">Completed Rides</th>
                  <th className="py-3 px-4 text-right">Feedback Count</th>
                  <th className="py-3 px-4 text-right">Overall Avg</th>
                  <th className="py-3 px-4 text-right">Vehicle Condition Avg</th>
                  <th className="py-3 px-6 text-right">Recommend Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {vehicleRows.map((row) => (
                  <tr key={row.vehicle} className="hover:bg-[#F7F6F2]">
                    <td className="py-3 px-6 font-medium text-neutral-900">{row.vehicle}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular">{row.completedRides}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular">{row.feedbackCount}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold">
                      {row.avgOverallRating !== null ? row.avgOverallRating.toFixed(2) : 'No data'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular">
                      {row.avgVehicleCondition !== null
                        ? row.avgVehicleCondition.toFixed(2)
                        : 'No data'}
                    </td>
                    <td className="py-3 px-6 text-right font-mono-tabular font-semibold">
                      {row.recommendRate !== null ? formatPercent(row.recommendRate) : 'No data'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {comparisonTab === 'monthly' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600 font-semibold">
                  <th className="py-3 px-6">Month</th>
                  <th className="py-3 px-4 text-right">Responses</th>
                  <th className="py-3 px-4 text-right">Overall</th>
                  <th className="py-3 px-4 text-right">Punctuality</th>
                  <th className="py-3 px-4 text-right">Vehicle</th>
                  <th className="py-3 px-4 text-right">Professionalism</th>
                  <th className="py-3 px-6 text-right">Recommend %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 font-mono-tabular">
                {monthlyCxRows.map((row) => (
                  <tr
                    key={row.monthKey}
                    className={
                      row.monthKey === selectedMonth
                        ? 'bg-[#C9A227]/10 font-semibold'
                        : 'hover:bg-[#F7F6F2]'
                    }
                  >
                    <td className="py-3 px-6 font-sans font-medium text-neutral-900">
                      {row.label}
                    </td>
                    <td className="py-3 px-4 text-right">{row.responseCount}</td>
                    <td className="py-3 px-4 text-right font-semibold">
                      {row.overallAvg.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right">{row.punctualityAvg.toFixed(2)}</td>
                    <td className="py-3 px-4 text-right">{row.vehicleAvg.toFixed(2)}</td>
                    <td className="py-3 px-4 text-right">{row.professionalismAvg.toFixed(2)}</td>
                    <td className="py-3 px-6 text-right font-semibold">
                      {formatPercent(row.recommendRate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Customer Comments Filter & Linked Record Feed */}
      <section
        id="customer-comments-section"
        className={`scroll-mt-24 bg-white rounded-lg overflow-hidden ${
          focusTarget?.anchorId === 'customer-comments-section'
            ? 'border-2 border-[#C9A227] ring-2 ring-[#C9A227]/20'
            : 'border border-neutral-200/90'
        }`}
      >
        <div className="px-6 py-4 border-b border-neutral-200 space-y-3">
          {focusTarget?.anchorId === 'customer-comments-section' && focusTarget?.focusBanner && (
            <div className="px-3 py-2 bg-[#111113] text-white rounded-md text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="text-[#E2BE4E] font-medium">{focusTarget.focusBanner}</span>
              <div className="flex items-center gap-3">
                {ratingFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setRatingFilter('all')}
                    className="underline text-white hover:text-[#E2BE4E] cursor-pointer"
                  >
                    Show all {scoped.feedback.length} comments
                  </button>
                )}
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
            </div>
          )}

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-[#111113]">
                Customer Comments &amp; Linked Trip Records
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Showing {filteredComments.length} of {scoped.feedback.length} feedback records
              </p>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search customer, driver, route, vehicle, comment..."
                aria-label="Search customer comments"
                className="pl-8 pr-7 py-1.5 text-xs bg-[#F7F6F2] border border-neutral-200 rounded-md w-72 max-w-full focus:outline-none focus:border-[#111113]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear feedback search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-neutral-100 rounded-md w-fit">
            {[
              { key: 'all', label: 'All Feedback' },
              { key: '5', label: '5 Stars' },
              { key: '4', label: '4 Stars' },
              { key: '3_or_less', label: '≤ 3 Stars' },
              { key: 'flagged', label: 'Needs Follow-Up' },
              { key: 'not_recommend', label: 'Would Not Recommend' },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setRatingFilter(tab.key as FeedbackFilterKey)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  ratingFilter === tab.key
                    ? 'bg-[#111113] text-white'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredComments.length === 0 ? (
          <div className="py-12 px-6 text-center text-xs text-neutral-500">
            No customer feedback entries match the current filters.
          </div>
        ) : (
          <div className="divide-y divide-neutral-100">
            {filteredComments.map((fb) => {
              const attentionReason = getFeedbackAttentionReason(fb);
              const linkedRide = rideLookup.get(fb.rideId);
              const linkedCustomer = customerLookup.get(fb.customerId);

              return (
                <div key={fb.feedbackId} className="p-5 hover:bg-[#F7F6F2]/60 transition-colors">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-neutral-900">{fb.customerName}</span>
                      {linkedCustomer &&
                        linkedCustomer.accountType &&
                        linkedCustomer.accountType !== 'Unspecified' && (
                          <>
                            <span aria-hidden="true" className="text-neutral-300">·</span>
                            <span className="text-neutral-500">{linkedCustomer.accountType}</span>
                          </>
                        )}
                      <span aria-hidden="true" className="text-neutral-300">·</span>
                      <span className="font-mono-tabular text-neutral-700">{fb.rideId}</span>
                      <span aria-hidden="true" className="text-neutral-300">·</span>
                      <span className="text-neutral-600">{fb.routeSummary}</span>
                      <span aria-hidden="true" className="text-neutral-300">·</span>
                      <span className="font-mono-tabular text-neutral-500">{fb.submittedDate}</span>
                    </div>

                    <div className="flex items-center gap-3 text-xs font-mono-tabular">
                      {attentionReason && (
                        <span className="font-sans font-semibold text-[#B91C1C]">
                          Management Flag
                        </span>
                      )}
                      <span
                        className={`font-semibold ${
                          fb.overallRating >= 4 ? 'text-[#111113]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {fb.overallRating}.0 / 5.0
                      </span>
                      <span aria-hidden="true" className="text-neutral-300">·</span>
                      <span
                        className={
                          fb.wouldRecommend
                            ? 'text-[#15803D] font-medium'
                            : 'text-[#B91C1C] font-medium'
                        }
                      >
                        {fb.wouldRecommend ? 'Recommends' : 'Does Not Recommend'}
                      </span>
                    </div>
                  </div>

                  <p className="mt-2.5 text-sm text-neutral-800 leading-relaxed">
                    &ldquo;{fb.comment}&rdquo;
                  </p>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500 font-mono-tabular">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        Chauffeur: {fb.driverName} ({fb.driverId})
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Vehicle: {fb.vehicle}</span>
                      <span aria-hidden="true">·</span>
                      <span>Punctuality {fb.punctualityRating}/5</span>
                      <span aria-hidden="true">·</span>
                      <span>Vehicle {fb.vehicleConditionRating}/5</span>
                      <span aria-hidden="true">·</span>
                      <span>Professionalism {fb.driverProfessionalismRating}/5</span>
                    </div>

                    {linkedRide && onNavigate && (
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate({
                            section: 'rides',
                            anchorId: 'ride-ledger-section',
                            rideSearchQuery: linkedRide.rideId,
                            focusBanner: `Inspecting trip ${linkedRide.rideId} from Customer Experience feedback (${fb.feedbackId}).`,
                          })
                        }
                        className="inline-flex items-center gap-1 font-sans text-xs font-medium text-[#9A7209] hover:text-[#111113] cursor-pointer"
                      >
                        Ride {linkedRide.rideId} (${getRideChargedFare(linkedRide)})
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
