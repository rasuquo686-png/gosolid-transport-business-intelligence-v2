import React, { useMemo, useState } from 'react';
import { ArrowRight, History } from 'lucide-react';
import {
  BusinessInsight,
  DataSourceMetadata,
  InsightActionStatus,
  InsightHistoryEntry,
  InsightPriority,
  NavigationTarget,
  WorkbookDataset,
} from '../types/transport';
import {
  buildMonthOptions,
  filterWorkbookByMonth,
  formatMonthLabel,
  generateInsightsFromData,
} from '../utils/analytics';
import { DemoNoticeBanner } from './DemoNoticeBanner';

interface BusinessInsightsViewProps {
  workbook: WorkbookDataset;
  selectedMonth: string;
  metadata: DataSourceMetadata;
  insightStatuses: Record<string, InsightActionStatus>;
  insightHistory: InsightHistoryEntry[];
  onChangeInsightStatus: (
    insightId: string,
    insightTitle: string,
    newStatus: InsightActionStatus,
    periodLabel: string
  ) => void;
  onNavigate: (target: NavigationTarget) => void;
}

const CATEGORIES: ('All' | BusinessInsight['category'])[] = [
  'All',
  'Operations & Dispatch',
  'Revenue & Fleet Mix',
  'Cost Structure',
  'Customer Experience',
];

const PRIORITIES: ('All' | InsightPriority)[] = ['All', 'High', 'Medium', 'Low'];

export const BusinessInsightsView: React.FC<BusinessInsightsViewProps> = ({
  workbook,
  selectedMonth,
  metadata,
  insightStatuses,
  insightHistory,
  onChangeInsightStatus,
  onNavigate,
}) => {
  const [categoryFilter, setCategoryFilter] =
    useState<'All' | BusinessInsight['category']>('All');
  const [priorityFilter, setPriorityFilter] = useState<'All' | InsightPriority>('All');

  const scoped = useMemo(
    () => filterWorkbookByMonth(workbook, selectedMonth),
    [workbook, selectedMonth]
  );

  const allInsights = useMemo(
    () => generateInsightsFromData(workbook, selectedMonth, metadata),
    [workbook, selectedMonth, metadata]
  );

  const visibleInsights = useMemo(() => {
    return allInsights
      .filter((i) => (categoryFilter === 'All' ? true : i.category === categoryFilter))
      .filter((i) => (priorityFilter === 'All' ? true : i.priority === priorityFilter));
  }, [allInsights, categoryFilter, priorityFilter]);

  const getPriorityClass = (p: InsightPriority) => {
    if (p === 'High') return 'text-[#B91C1C] font-semibold';
    if (p === 'Medium') return 'text-[#9A7209] font-semibold';
    return 'text-neutral-600 font-semibold';
  };

  const selectedPeriodLabel = useMemo(
    () => formatMonthLabel(selectedMonth, buildMonthOptions(workbook, metadata), metadata),
    [selectedMonth, workbook, metadata]
  );

  return (
    <div className="space-y-6">
      <DemoNoticeBanner
        metadata={metadata}
        extraNote={`${metadata.dataMode} · ${selectedPeriodLabel}. All insights below are calculated dynamically from the ${scoped.rides.length} rides, ${scoped.expenses.length} expenses, and ${scoped.feedback.length} feedback records in the selected period. Observed counts are separated from operational explanations and proposed actions.`}
      />

      {/* Category & Priority Filter Toolbar */}
      <div className="bg-white border border-neutral-200/90 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-neutral-100 rounded-md">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                categoryFilter === cat
                  ? 'bg-[#111113] text-white'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-md">
            {PRIORITIES.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPriorityFilter(p)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  priorityFilter === p
                    ? 'bg-[#111113] text-white'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {p === 'All' ? 'All Priorities' : `${p} Priority`}
              </button>
            ))}
          </div>
          <span className="text-xs font-mono-tabular text-neutral-600">
            {visibleInsights.length} recommendation{visibleInsights.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      {/* Insight Cards */}
      {visibleInsights.length === 0 ? (
        <div className="bg-white border border-neutral-200/90 rounded-lg p-12 text-center text-sm text-neutral-500">
          No patterns match the current category and priority filter for{' '}
          {selectedPeriodLabel}.
        </div>
      ) : (
        <div className="space-y-5">
          {visibleInsights.map((insight, index) => {
            const currentStatus: InsightActionStatus =
              insightStatuses[insight.id] || 'Pending';

            return (
              <article
                key={insight.id}
                className="bg-white border border-neutral-200/90 rounded-lg p-6 space-y-5"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-neutral-100">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                      <span>
                        0{index + 1}. {insight.category}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={getPriorityClass(insight.priority)}>
                        {insight.priority} Priority
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular text-[#9A7209] font-semibold">
                        {insight.metricHighlight}
                      </span>
                    </div>
                    <h2 className="font-display text-lg font-semibold text-[#111113] mt-1">
                      {insight.title}
                    </h2>
                  </div>

                  {/* Action Status Segmented Control */}
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs text-neutral-500 font-medium">Action Status:</span>
                    <div className="inline-flex items-center p-1 bg-neutral-100 rounded-md">
                      {(['Pending', 'In Progress', 'Completed'] as InsightActionStatus[]).map(
                        (st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() =>
                              onChangeInsightStatus(
                                insight.id,
                                insight.title,
                                st,
                                selectedPeriodLabel
                              )
                            }
                            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                              currentStatus === st
                                ? st === 'Completed'
                                  ? 'bg-[#15803D] text-white'
                                  : st === 'In Progress'
                                  ? 'bg-[#C9A227] text-[#111113] font-semibold'
                                  : 'bg-[#111113] text-white'
                                : 'text-neutral-600 hover:text-neutral-900'
                            }`}
                          >
                            {st}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-[#111113]">
                      Observation (Verified Facts)
                    </div>
                    <p className="text-sm text-neutral-700 leading-relaxed">
                      {insight.observation}
                    </p>
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-[#111113]">
                        Why It Matters (Operational Context)
                      </div>
                      <p className="text-sm text-neutral-700 leading-relaxed">
                        {insight.whyItMatters}
                      </p>
                    </div>
                    <div className="space-y-1 pt-2 border-t border-neutral-100">
                      <div className="text-xs font-semibold text-neutral-800">
                        Potential Business Impact
                      </div>
                      <p className="text-xs text-neutral-600 leading-relaxed">
                        {insight.potentialImpact}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2 bg-[#F7F6F2] rounded-md p-4 border border-neutral-200/70 flex flex-col justify-between">
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-[#9A7209]">
                        Suggested Action
                      </div>
                      <p className="text-sm text-[#111113] leading-relaxed font-medium">
                        {insight.suggestedAction}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(insight.evidenceTarget)}
                      className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#111113] hover:text-[#9A7209] transition-colors cursor-pointer w-fit"
                    >
                      {insight.evidenceLabel}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="pt-3 border-t border-neutral-100 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono-tabular text-neutral-500">
                  <span className="font-sans font-semibold text-neutral-700">
                    Supporting Evidence:
                  </span>
                  {insight.supportingFacts.map((fact, idx) => (
                    <React.Fragment key={fact}>
                      {idx > 0 && <span aria-hidden="true">·</span>}
                      <span>{fact}</span>
                    </React.Fragment>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Recommendation History Log */}
      <section className="bg-white border border-neutral-200/90 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#9A7209]" />
            <div>
              <h3 className="font-display text-sm font-semibold text-[#111113]">
                Recommendation Action History
              </h3>
              <p className="text-xs text-neutral-500">
                Tracks status transitions across Pending, In Progress, and Completed in this session
              </p>
            </div>
          </div>
          <span className="text-xs font-mono-tabular text-neutral-500">
            {insightHistory.length} recorded update{insightHistory.length === 1 ? '' : 's'}
          </span>
        </div>

        {insightHistory.length === 0 ? (
          <div className="py-6 px-6 text-xs text-neutral-500">
            No status changes recorded yet. Update any recommendation status above to log an action
            entry.
          </div>
        ) : (
          <div className="divide-y divide-neutral-100 text-xs">
            {insightHistory.map((entry) => (
              <div
                key={entry.id}
                className="px-6 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <span className="font-semibold text-neutral-900">{entry.insightTitle}</span>{' '}
                  <span className="text-neutral-500">({entry.periodLabel})</span>
                </div>
                <div className="font-mono-tabular text-neutral-700">
                  {entry.previousStatus} → <strong>{entry.newStatus}</strong> · {entry.timestamp}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
