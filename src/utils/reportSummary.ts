import { BusinessInsight, DataSourceMetadata, ExpenseCategory, FeedbackEntry } from '../types/transport';
import {
  CxMetrics,
  ExecutiveKpis,
  MonthOption,
  TrendBucket,
  formatCurrency,
  formatExpenseRoundingNote,
  formatPercent,
  formatReportPeriodLabel,
  isPartialMonth,
} from './analytics';
import { formatReadableRoute, sanitizePdfText } from './reportPdf';

export interface ExecutiveSummaryInput {
  selectedMonth: string;
  generatedTimestamp: string;
  metadata: DataSourceMetadata;
  monthOptions?: MonthOption[];
  kpis: ExecutiveKpis;
  periodTrends: TrendBucket[];
  expenseCategories: { category: ExpenseCategory; amount: number; pct: number; count: number }[];
  expenseCount: number;
  cx: CxMetrics;
  highlightedComments: FeedbackEntry[];
  insights: BusinessInsight[];
}

export function buildExecutiveSummaryText(input: ExecutiveSummaryInput): string {
  const {
    selectedMonth,
    generatedTimestamp,
    metadata,
    monthOptions,
    kpis,
    periodTrends,
    expenseCategories,
    expenseCount,
    cx,
    highlightedComments,
    insights,
  } = input;

  const partial = isPartialMonth(selectedMonth, metadata);
  const periodLabel = sanitizePdfText(
    formatReportPeriodLabel(selectedMonth, metadata, monthOptions)
  );
  const expenseRoundingNote = formatExpenseRoundingNote(expenseCategories);

  const lines = [
    `GOSOLID TRANSPORT - EXECUTIVE PERFORMANCE REPORT`,
    selectedMonth === 'all'
      ? `Report Title: Full-Period Executive Performance Report`
      : `Report Title: Monthly Executive Performance Report`,
    `Reporting Period: ${periodLabel}${partial ? ' (Partial Month - Data through Dec 7, 2026)' : ''}`,
    `Generated Date: ${generatedTimestamp}`,
    `Data Source: ${metadata.sourceName}`,
    `Mode / Connection: ${metadata.dataMode} (Live Google Sheets Sync: ${metadata.isLiveConnected ? 'Connected' : 'Not Connected'})`,
    `====================================================================`,
    ``,
    `1. EXECUTIVE KPI SUMMARY`,
    `   - Total Bookings: ${kpis.totalBookings}`,
    `   - Completed Rides: ${kpis.completedRides} (${formatPercent(kpis.completionRate)})`,
    `   - Scheduled Rides: ${kpis.scheduledRides} (Pipeline ${formatCurrency(kpis.scheduledPipelineValue)} - excluded from revenue)`,
    `   - Cancellation Rate: ${formatPercent(kpis.cancellationRate)} (${kpis.cancelledRides} / ${kpis.totalBookings})`,
    `   - No-Show Rate: ${formatPercent(kpis.noShowRate)} (${kpis.noShowRides} / ${kpis.totalBookings})`,
    `   - Combined Cancellation & No-Show Rate: ${formatPercent(kpis.combinedAttritionRate)} (${kpis.cancelledAndNoShowRides} / ${kpis.totalBookings})`,
    `   - Completed-Ride Revenue (Total Charged, Excl. Tips): ${formatCurrency(kpis.totalRevenue)} (Avg ${formatCurrency(kpis.avgFareCompleted)} / ride)`,
    `   - Completed Base Fare (Fare_USD): ${formatCurrency(kpis.completedBaseFare)}`,
    `   - Separately Collected Tips (Tip_USD - Excluded from Revenue): ${formatCurrency(kpis.completedTips)}`,
    `   - Total Charged Ride Fare (Total_Charged_USD): ${formatCurrency(kpis.completedTotalCharged)}`,
    `   - Recorded Expenses: ${formatCurrency(kpis.recordedExpenses)} (${expenseCount} entries)`,
    `   - Unaudited Estimated Operating Profit: ${formatCurrency(kpis.estimatedOperatingProfit)} (${formatPercent(kpis.estimatedMarginPct)})`,
    `   - Customer Feedback Average Rating: ${kpis.averageRating !== null ? `${kpis.averageRating.toFixed(2)} / 5.00` : 'N/A'} (${kpis.feedbackCount} responses)`,
    ``,
    `2. ${selectedMonth === 'all' ? 'MONTHLY TRAJECTORY' : 'WEEKLY PERIOD BREAKDOWN'}`,
    ...periodTrends.map(
      (t) =>
        `   - ${sanitizePdfText(t.shortLabel)}: ${t.completed} completed | ${t.cancelled} cancelled | ${t.noShow} no-show | Rev ${formatCurrency(t.revenue)} | Exp ${formatCurrency(t.expenses)} | Unaudited Est. Profit ${formatCurrency(t.estimatedProfit)}`
    ),
    ``,
    `3. RECORDED EXPENSES BY CATEGORY`,
    ...(expenseCategories.length > 0
      ? [
          ...expenseCategories.map(
            (c) =>
              `   - ${c.category} (${c.count} ${c.count === 1 ? 'entry' : 'entries'}): ${formatCurrency(c.amount)} (${formatPercent(c.pct)})`
          ),
          ...(expenseRoundingNote ? [`   ${sanitizePdfText(expenseRoundingNote)}`] : []),
        ]
      : ['   - No recorded expenses in this period.']),
    ``,
    `4. CUSTOMER EXPERIENCE & FEEDBACK HIGHLIGHTS`,
    `   - Customer Feedback Responses: ${cx.count}`,
    `   - Overall: ${cx.count > 0 ? cx.overallAvg.toFixed(2) : 'N/A'} / 5.00`,
    `   - Punctuality: ${cx.count > 0 ? cx.punctualityAvg.toFixed(2) : 'N/A'} / 5.00`,
    `   - Vehicle Condition: ${cx.count > 0 ? cx.vehicleAvg.toFixed(2) : 'N/A'} / 5.00`,
    `   - Driver Professionalism: ${cx.count > 0 ? cx.professionalismAvg.toFixed(2) : 'N/A'} / 5.00`,
    `   - Would Recommend: ${cx.count > 0 ? `${formatPercent(cx.recommendationPct)} (${cx.recommendCount}/${cx.count})` : 'N/A'}`,
    ...(highlightedComments.length > 0
      ? [
          `   - Selected Customer Feedback:`,
          ...highlightedComments.map((fb) =>
            sanitizePdfText(
              `     * ${fb.customerName} (${fb.rideId}, ${formatReadableRoute(fb.routeSummary)}, ${fb.overallRating}/5, ${fb.driverName}): "${fb.comment}"`
            )
          ),
        ]
      : []),
    ``,
    `5. ACTIONABLE RECOMMENDATIONS`,
    ...insights.flatMap((ins, i) => [
      sanitizePdfText(`   ${i + 1}. [${ins.priority} Priority] ${ins.title}`),
      sanitizePdfText(`      Observation: ${ins.observation}`),
      sanitizePdfText(`      Why It Matters: ${ins.whyItMatters}`),
      sanitizePdfText(`      Suggested Action: ${ins.suggestedAction}`),
      ``,
    ]),
    `--------------------------------------------------------------------`,
    `Notice: ${sanitizePdfText(metadata.disclaimer)}`,
  ];

  return lines.join('\n');
}
