import {
  BusinessInsight,
  DataSourceMetadata,
  Driver,
  Expense,
  ExpenseCategory,
  FeedbackEntry,
  InsightPriority,
  Ride,
  RideStatus,
  VehicleClass,
  WorkbookDataset,
} from '../types/transport';

export interface MonthOption {
  key: string;
  label: string;
  shortLabel: string;
  isPartial?: boolean;
}

export const MONTH_OPTIONS: MonthOption[] = [
  { key: 'all', label: 'All Demonstration Months (Aug–Dec 2026)', shortLabel: 'All Months' },
  { key: '2026-08', label: 'August 2026', shortLabel: 'Aug 2026' },
  { key: '2026-09', label: 'September 2026', shortLabel: 'Sep 2026' },
  { key: '2026-10', label: 'October 2026', shortLabel: 'Oct 2026' },
  { key: '2026-11', label: 'November 2026', shortLabel: 'Nov 2026' },
  {
    key: '2026-12',
    label: 'December 2026 (Partial Month)',
    shortLabel: 'Dec 2026 (Partial)',
    isPartial: true,
  },
];

function formatGenericMonthKey(monthKey: string, style: 'long' | 'short'): string {
  const m = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!m) return monthKey;
  const year = parseInt(m[1], 10);
  const monthIdx = parseInt(m[2], 10) - 1;
  if (monthIdx < 0 || monthIdx > 11) return monthKey;
  const dt = new Date(Date.UTC(year, monthIdx, 1));
  return new Intl.DateTimeFormat('en-US', {
    month: style,
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function buildMonthOptions(
  workbook: WorkbookDataset,
  metadata?: DataSourceMetadata | null
): MonthOption[] {
  if (!metadata || metadata.sourceType === 'demonstration_workbook') {
    return MONTH_OPTIONS;
  }

  const keys = Array.from(
    new Set([
      ...workbook.rides.map((r) => r.monthKey),
      ...workbook.expenses.map((e) => e.monthKey),
      ...workbook.feedback.map((f) => f.monthKey),
    ])
  )
    .filter((k) => /^\d{4}-\d{2}$/.test(k))
    .sort();

  if (keys.length === 0) {
    return [
      {
        key: 'all',
        label: metadata.isLiveConnected ? 'All Synced Records' : 'All Imported Records',
        shortLabel: 'All Months',
      },
    ];
  }

  const firstShort = formatGenericMonthKey(keys[0], 'short');
  const lastShort = formatGenericMonthKey(keys[keys.length - 1], 'short');
  const rangeText = keys.length === 1 ? firstShort : `${firstShort}–${lastShort}`;

  return [
    {
      key: 'all',
      label: metadata.isLiveConnected
        ? `All Synced Months (${rangeText})`
        : `All Workbook Months (${rangeText})`,
      shortLabel: 'All Months',
    },
    ...keys.map((key) => ({
      key,
      label: formatGenericMonthKey(key, 'long'),
      shortLabel: formatGenericMonthKey(key, 'short'),
    })),
  ];
}

export function isPartialMonth(
  monthKey: string,
  metadata?: DataSourceMetadata | null
): boolean {
  if (metadata && metadata.sourceType !== 'demonstration_workbook') {
    return false;
  }
  return MONTH_OPTIONS.find((m) => m.key === monthKey)?.isPartial === true;
}

export function formatCurrency(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  return `${sign}$${Math.abs(Math.round(amount)).toLocaleString('en-US')}`;
}

export function formatPercent(value: number, decimals = 1): string {
  return `${value.toFixed(decimals)}%`;
}

export function formatMonthLabel(
  monthKey: string,
  monthOptions?: MonthOption[],
  metadata?: DataSourceMetadata | null
): string {
  if (monthOptions) {
    const custom = monthOptions.find((m) => m.key === monthKey);
    if (custom) return custom.label;
  }
  if (monthKey === 'all' && metadata && metadata.sourceType !== 'demonstration_workbook') {
    return metadata.isLiveConnected ? 'All Synced Months' : 'All Workbook Months';
  }
  const found = MONTH_OPTIONS.find((m) => m.key === monthKey);
  if (found) return found.label;
  return formatGenericMonthKey(monthKey, 'long');
}

export function formatReportPeriodLabel(
  monthKey: string,
  metadata?: DataSourceMetadata | null,
  monthOptions?: MonthOption[]
): string {
  if (monthKey === 'all') {
    if (metadata?.isLiveConnected) {
      const firstCustom = monthOptions?.[0]?.label;
      return firstCustom
        ? `${firstCustom} (Live Google Sheets)`
        : 'All Synced Periods (Live Google Sheets)';
    }
    if (metadata?.sourceType === 'imported_snapshot') {
      const firstCustom = monthOptions?.[0]?.label;
      return firstCustom || 'All Imported Snapshot Periods';
    }
    return 'August–December 2026 (Demonstration Period)';
  }
  return formatMonthLabel(monthKey, monthOptions);
}

export function formatShortMonth(monthKey: string, monthOptions?: MonthOption[]): string {
  if (monthOptions) {
    const custom = monthOptions.find((m) => m.key === monthKey);
    if (custom) return custom.shortLabel;
  }
  const found = MONTH_OPTIONS.find((m) => m.key === monthKey);
  if (found) return found.shortLabel;
  return formatGenericMonthKey(monthKey, 'short');
}

export function getRideChargedFare(ride: Ride): number {
  if (ride.totalChargedUsd !== undefined && Number.isFinite(ride.totalChargedUsd)) {
    return ride.totalChargedUsd;
  }
  return Number.isFinite(ride.fare) ? ride.fare : 0;
}

export function hasSeparateFareBreakdown(rides: Ride[]): boolean {
  return rides.some((r) => r.tipUsd !== undefined || r.totalChargedUsd !== undefined);
}

export interface ExecutiveKpis {
  totalBookings: number;
  completedRides: number;
  scheduledRides: number;
  cancelledAndNoShowRides: number;
  cancelledRides: number;
  noShowRides: number;
  completionRate: number;
  cancellationRate: number;
  noShowRate: number;
  combinedAttritionRate: number;
  totalRevenue: number;
  completedBaseFare: number;
  completedTips: number;
  completedTotalCharged: number;
  hasSeparateFareFields: boolean;
  scheduledPipelineValue: number;
  avgFareCompleted: number;
  recordedExpenses: number;
  estimatedOperatingProfit: number;
  estimatedMarginPct: number;
  feedbackCount: number;
  averageRating: number | null;
  recommendationRate: number | null;
}

export function filterWorkbookByMonth(workbook: WorkbookDataset, monthKey: string): WorkbookDataset {
  if (monthKey === 'all') return workbook;
  return {
    customers: workbook.customers,
    drivers: workbook.drivers,
    rides: workbook.rides.filter((r) => r.monthKey === monthKey),
    expenses: workbook.expenses.filter((e) => e.monthKey === monthKey),
    feedback: workbook.feedback.filter((f) => f.monthKey === monthKey),
  };
}

export function computeKpis(
  rides: Ride[],
  expenses: Expense[],
  feedback: FeedbackEntry[]
): ExecutiveKpis {
  const totalBookings = rides.length;
  const completedList = rides.filter((r) => r.status === 'Completed');
  const scheduledList = rides.filter((r) => r.status === 'Scheduled');
  const cancelledList = rides.filter((r) => r.status === 'Cancelled');
  const noShowList = rides.filter((r) => r.status === 'No-Show');
  const cancelledAndNoShowRides = cancelledList.length + noShowList.length;

  const completedBaseFare = completedList.reduce(
    (sum, r) => sum + (Number.isFinite(r.fare) ? r.fare : 0),
    0
  );
  const completedTips = completedList.reduce(
    (sum, r) => sum + (r.tipUsd !== undefined && Number.isFinite(r.tipUsd) ? r.tipUsd : 0),
    0
  );
  const completedTotalCharged = completedList.reduce(
    (sum, r) => sum + getRideChargedFare(r),
    0
  );
  const totalRevenue = completedTotalCharged;
  const scheduledPipelineValue = scheduledList.reduce(
    (sum, r) => sum + getRideChargedFare(r),
    0
  );
  const avgFareCompleted = completedList.length > 0 ? totalRevenue / completedList.length : 0;

  const recordedExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
  const estimatedOperatingProfit = totalRevenue - recordedExpenses;
  const estimatedMarginPct = totalRevenue > 0 ? (estimatedOperatingProfit / totalRevenue) * 100 : 0;

  const completionRate = totalBookings > 0 ? (completedList.length / totalBookings) * 100 : 0;
  const cancellationRate = totalBookings > 0 ? (cancelledList.length / totalBookings) * 100 : 0;
  const noShowRate = totalBookings > 0 ? (noShowList.length / totalBookings) * 100 : 0;
  const combinedAttritionRate =
    totalBookings > 0 ? (cancelledAndNoShowRides / totalBookings) * 100 : 0;

  const feedbackCount = feedback.length;
  const averageRating =
    feedbackCount > 0
      ? feedback.reduce((sum, f) => sum + f.overallRating, 0) / feedbackCount
      : null;
  const recommendationRate =
    feedbackCount > 0
      ? (feedback.filter((f) => f.wouldRecommend).length / feedbackCount) * 100
      : null;

  return {
    totalBookings,
    completedRides: completedList.length,
    scheduledRides: scheduledList.length,
    cancelledAndNoShowRides,
    cancelledRides: cancelledList.length,
    noShowRides: noShowList.length,
    completionRate,
    cancellationRate,
    noShowRate,
    combinedAttritionRate,
    totalRevenue,
    completedBaseFare,
    completedTips,
    completedTotalCharged,
    hasSeparateFareFields: hasSeparateFareBreakdown(rides),
    scheduledPipelineValue,
    avgFareCompleted,
    recordedExpenses,
    estimatedOperatingProfit,
    estimatedMarginPct,
    feedbackCount,
    averageRating,
    recommendationRate,
  };
}

export interface TrendBucket {
  bucketKey: string;
  shortLabel: string;
  label: string;
  totalRides: number;
  completed: number;
  cancelled: number;
  noShow: number;
  cancelledAndNoShow: number;
  scheduled: number;
  baseFare: number;
  tips: number;
  revenue: number;
  expenses: number;
  estimatedProfit: number;
  avgRating: number | null;
}

export function computeMonthlyTrends(workbook: WorkbookDataset): TrendBucket[] {
  const monthKeys = Array.from(
    new Set([
      ...workbook.rides.map((r) => r.monthKey),
      ...workbook.expenses.map((e) => e.monthKey),
    ])
  )
    .filter((k) => /^\d{4}-\d{2}$/.test(k))
    .sort();

  return monthKeys.map((monthKey) => {
    const mRides = workbook.rides.filter((r) => r.monthKey === monthKey);
    const mExpenses = workbook.expenses.filter((e) => e.monthKey === monthKey);
    const mFeedback = workbook.feedback.filter((f) => f.monthKey === monthKey);

    const completedRides = mRides.filter((r) => r.status === 'Completed');
    const cancelledOnly = mRides.filter((r) => r.status === 'Cancelled');
    const noShowOnly = mRides.filter((r) => r.status === 'No-Show');
    const scheduledRides = mRides.filter((r) => r.status === 'Scheduled');

    const baseFare = completedRides.reduce(
      (s, r) => s + (Number.isFinite(r.fare) ? r.fare : 0),
      0
    );
    const tips = completedRides.reduce(
      (s, r) => s + (r.tipUsd !== undefined && Number.isFinite(r.tipUsd) ? r.tipUsd : 0),
      0
    );
    const revenue = completedRides.reduce((s, r) => s + getRideChargedFare(r), 0);
    const expenses = mExpenses.reduce((s, e) => s + e.amount, 0);
    const avgRating =
      mFeedback.length > 0
        ? mFeedback.reduce((s, f) => s + f.overallRating, 0) / mFeedback.length
        : null;

    return {
      bucketKey: monthKey,
      shortLabel: formatShortMonth(monthKey),
      label: formatMonthLabel(monthKey),
      totalRides: mRides.length,
      completed: completedRides.length,
      cancelled: cancelledOnly.length,
      noShow: noShowOnly.length,
      cancelledAndNoShow: cancelledOnly.length + noShowOnly.length,
      scheduled: scheduledRides.length,
      baseFare,
      tips,
      revenue,
      expenses,
      estimatedProfit: revenue - expenses,
      avgRating,
    };
  });
}

/**
 * Returns monthly buckets when "all" is selected, or weekly buckets (Days 1–7, 8–14, 15–21, 22–31)
 * when a single month is selected so charts always reconcile 100% with the selected reporting period.
 */
export function computeScopedTrends(
  workbook: WorkbookDataset,
  selectedMonth: string
): TrendBucket[] {
  if (selectedMonth === 'all') {
    return computeMonthlyTrends(workbook);
  }

  const scoped = filterWorkbookByMonth(workbook, selectedMonth);
  const weekRanges = [
    { key: 'W1', shortLabel: 'Days 1–7', label: `${formatShortMonth(selectedMonth)} (Days 1–7)`, min: 1, max: 7 },
    { key: 'W2', shortLabel: 'Days 8–14', label: `${formatShortMonth(selectedMonth)} (Days 8–14)`, min: 8, max: 14 },
    { key: 'W3', shortLabel: 'Days 15–21', label: `${formatShortMonth(selectedMonth)} (Days 15–21)`, min: 15, max: 21 },
    { key: 'W4', shortLabel: 'Days 22–31', label: `${formatShortMonth(selectedMonth)} (Days 22–31)`, min: 22, max: 31 },
  ];

  const getDay = (dateStr: string): number => {
    const parts = dateStr.split('-');
    return parts.length === 3 ? parseInt(parts[2], 10) : 1;
  };

  return weekRanges.map((wk) => {
    const wRides = scoped.rides.filter((r) => {
      const d = getDay(r.rideDate);
      return d >= wk.min && d <= wk.max;
    });
    const wExpenses = scoped.expenses.filter((e) => {
      const d = getDay(e.date);
      return d >= wk.min && d <= wk.max;
    });
    const wFeedback = scoped.feedback.filter((f) => {
      const d = getDay(f.submittedDate);
      return d >= wk.min && d <= wk.max;
    });

    const completedRides = wRides.filter((r) => r.status === 'Completed');
    const cancelledOnly = wRides.filter((r) => r.status === 'Cancelled');
    const noShowOnly = wRides.filter((r) => r.status === 'No-Show');
    const scheduledRides = wRides.filter((r) => r.status === 'Scheduled');

    const baseFare = completedRides.reduce(
      (s, r) => s + (Number.isFinite(r.fare) ? r.fare : 0),
      0
    );
    const tips = completedRides.reduce(
      (s, r) => s + (r.tipUsd !== undefined && Number.isFinite(r.tipUsd) ? r.tipUsd : 0),
      0
    );
    const revenue = completedRides.reduce((s, r) => s + getRideChargedFare(r), 0);
    const expenses = wExpenses.reduce((s, e) => s + e.amount, 0);
    const avgRating =
      wFeedback.length > 0
        ? wFeedback.reduce((s, f) => s + f.overallRating, 0) / wFeedback.length
        : null;

    return {
      bucketKey: `${selectedMonth}-${wk.key}`,
      shortLabel: wk.shortLabel,
      label: wk.label,
      totalRides: wRides.length,
      completed: completedRides.length,
      cancelled: cancelledOnly.length,
      noShow: noShowOnly.length,
      cancelledAndNoShow: cancelledOnly.length + noShowOnly.length,
      scheduled: scheduledRides.length,
      baseFare,
      tips,
      revenue,
      expenses,
      estimatedProfit: revenue - expenses,
      avgRating,
    };
  });
}

export function computeStatusBreakdown(rides: Ride[]): {
  status: RideStatus;
  count: number;
  pct: number;
}[] {
  const statuses: RideStatus[] = ['Completed', 'Scheduled', 'Cancelled', 'No-Show'];
  const total = rides.length;
  return statuses.map((status) => {
    const count = rides.filter((r) => r.status === status).length;
    return {
      status,
      count,
      pct: total > 0 ? (count / total) * 100 : 0,
    };
  });
}

export function computeTopLocations(
  rides: Ride[],
  type: 'pickup' | 'destination',
  limit = 6
): { location: string; count: number; completedCount: number; revenue: number }[] {
  const map = new Map<string, { count: number; completedCount: number; revenue: number }>();
  for (const ride of rides) {
    const loc = type === 'pickup' ? ride.pickupLocation : ride.destinationLocation;
    const prev = map.get(loc) || { count: 0, completedCount: 0, revenue: 0 };
    const isCompleted = ride.status === 'Completed';
    map.set(loc, {
      count: prev.count + 1,
      completedCount: prev.completedCount + (isCompleted ? 1 : 0),
      revenue: prev.revenue + (isCompleted ? getRideChargedFare(ride) : 0),
    });
  }
  return Array.from(map.entries())
    .map(([location, stats]) => ({ location, ...stats }))
    .sort((a, b) => b.count - a.count || b.revenue - a.revenue)
    .slice(0, limit);
}

export interface AirportHubSummaryRow {
  code: 'BWI' | 'DCA' | 'IAD';
  name: string;
  totalBookings: number;
  completedRides: number;
  completedRevenue: number;
}

function matchesAirportHub(location: string, code: 'BWI' | 'DCA' | 'IAD'): boolean {
  const upper = location.toUpperCase();
  if (upper.includes(`(${code})`)) return true;
  if (code === 'BWI') return /\bBWI\b/.test(upper);
  if (code === 'DCA') return /\bDCA\b/.test(upper) || upper.includes('REAGAN');
  if (code === 'IAD') return /\bIAD\b/.test(upper) || upper.includes('DULLES');
  return false;
}

export function computeAirportHubSummary(rides: Ride[]): AirportHubSummaryRow[] {
  const hubs: { code: 'BWI' | 'DCA' | 'IAD'; name: string }[] = [
    { code: 'BWI', name: 'BWI Marshall Airport' },
    { code: 'DCA', name: 'Reagan National (DCA)' },
    { code: 'IAD', name: 'Washington Dulles (IAD)' },
  ];

  return hubs.map((hub) => {
    const matching = rides.filter(
      (r) =>
        matchesAirportHub(r.pickupLocation, hub.code) ||
        matchesAirportHub(r.destinationLocation, hub.code)
    );
    const completed = matching.filter((r) => r.status === 'Completed');
    return {
      code: hub.code,
      name: hub.name,
      totalBookings: matching.length,
      completedRides: completed.length,
      completedRevenue: completed.reduce((s, r) => s + getRideChargedFare(r), 0),
    };
  });
}

export function computeExpenseByCategory(expenses: Expense[]): {
  category: ExpenseCategory;
  amount: number;
  pct: number;
  count: number;
}[] {
  const total = expenses.reduce((s, e) => s + e.amount, 0);
  const map = new Map<ExpenseCategory, { amount: number; count: number }>();
  for (const exp of expenses) {
    const prev = map.get(exp.category) || { amount: 0, count: 0 };
    map.set(exp.category, { amount: prev.amount + exp.amount, count: prev.count + 1 });
  }
  return Array.from(map.entries())
    .map(([category, stats]) => ({
      category,
      amount: stats.amount,
      count: stats.count,
      pct: total > 0 ? (stats.amount / total) * 100 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);
}

export function formatExpenseRoundingNote(
  categories: { pct: number }[]
): string | null {
  if (categories.length === 0) return null;
  const roundedSum = categories.reduce((sum, c) => sum + Number(c.pct.toFixed(1)), 0);
  if (Math.abs(roundedSum - 100) >= 0.05) {
    return `Note: Individual category percentages are rounded to one decimal place (displayed shares sum to ${roundedSum.toFixed(1)}% due to rounding; unrounded shares total 100.0%).`;
  }
  return 'Note: Category percentages are rounded to one decimal place and may differ slightly from 100.0% due to rounding.';
}

export interface CxMetrics {
  count: number;
  overallAvg: number;
  punctualityAvg: number;
  vehicleAvg: number;
  professionalismAvg: number;
  recommendationPct: number;
  recommendCount: number;
  nonRecommendCount: number;
  ratingDistribution: { stars: number; count: number; pct: number }[];
}

export function computeCxMetrics(feedback: FeedbackEntry[]): CxMetrics {
  const count = feedback.length;
  if (count === 0) {
    return {
      count: 0,
      overallAvg: 0,
      punctualityAvg: 0,
      vehicleAvg: 0,
      professionalismAvg: 0,
      recommendationPct: 0,
      recommendCount: 0,
      nonRecommendCount: 0,
      ratingDistribution: [5, 4, 3, 2, 1].map((stars) => ({ stars, count: 0, pct: 0 })),
    };
  }
  const overallAvg = feedback.reduce((s, f) => s + f.overallRating, 0) / count;
  const punctualityAvg = feedback.reduce((s, f) => s + f.punctualityRating, 0) / count;
  const vehicleAvg = feedback.reduce((s, f) => s + f.vehicleConditionRating, 0) / count;
  const professionalismAvg =
    feedback.reduce((s, f) => s + f.driverProfessionalismRating, 0) / count;
  const recommendCount = feedback.filter((f) => f.wouldRecommend).length;
  const nonRecommendCount = count - recommendCount;
  const recommendationPct = (recommendCount / count) * 100;

  const ratingDistribution = [5, 4, 3, 2, 1].map((stars) => {
    const c = feedback.filter((f) => Math.round(f.overallRating) === stars).length;
    return { stars, count: c, pct: (c / count) * 100 };
  });

  return {
    count,
    overallAvg,
    punctualityAvg,
    vehicleAvg,
    professionalismAvg,
    recommendationPct,
    recommendCount,
    nonRecommendCount,
    ratingDistribution,
  };
}

export interface ChauffeurPerformanceRow {
  driverId: string;
  driverName: string;
  primaryVehicle: string;
  status: Driver['status'];
  totalBookings: number;
  completedRides: number;
  cancelledCount: number;
  noShowCount: number;
  scheduledCount: number;
  completedRevenue: number;
  avgFare: number;
  feedbackCount: number;
  avgOverallRating: number | null;
  avgPunctualityRating: number | null;
  avgProfessionalismRating: number | null;
  recommendRate: number | null;
}

export function computeChauffeurPerformance(
  drivers: Driver[],
  rides: Ride[],
  feedback: FeedbackEntry[]
): ChauffeurPerformanceRow[] {
  return drivers
    .map((drv) => {
      const dRides = rides.filter((r) => r.driverId === drv.driverId);
      const completed = dRides.filter((r) => r.status === 'Completed');
      const cancelled = dRides.filter((r) => r.status === 'Cancelled');
      const noShow = dRides.filter((r) => r.status === 'No-Show');
      const scheduled = dRides.filter((r) => r.status === 'Scheduled');
      const completedRevenue = completed.reduce((s, r) => s + getRideChargedFare(r), 0);
      const dFb = feedback.filter((f) => f.driverId === drv.driverId);
      const fbCount = dFb.length;

      return {
        driverId: drv.driverId,
        driverName: drv.name,
        primaryVehicle: drv.vehicle,
        status: drv.status,
        totalBookings: dRides.length,
        completedRides: completed.length,
        cancelledCount: cancelled.length,
        noShowCount: noShow.length,
        scheduledCount: scheduled.length,
        completedRevenue,
        avgFare: completed.length > 0 ? completedRevenue / completed.length : 0,
        feedbackCount: fbCount,
        avgOverallRating:
          fbCount > 0 ? dFb.reduce((s, f) => s + f.overallRating, 0) / fbCount : null,
        avgPunctualityRating:
          fbCount > 0 ? dFb.reduce((s, f) => s + f.punctualityRating, 0) / fbCount : null,
        avgProfessionalismRating:
          fbCount > 0
            ? dFb.reduce((s, f) => s + f.driverProfessionalismRating, 0) / fbCount
            : null,
        recommendRate:
          fbCount > 0
            ? (dFb.filter((f) => f.wouldRecommend).length / fbCount) * 100
            : null,
      };
    })
    .sort((a, b) => b.completedRevenue - a.completedRevenue || b.completedRides - a.completedRides);
}

export interface VehiclePerformanceRow {
  vehicle: VehicleClass;
  completedRides: number;
  completedRevenue: number;
  feedbackCount: number;
  avgOverallRating: number | null;
  avgVehicleCondition: number | null;
  recommendRate: number | null;
}

const KNOWN_DEMO_VEHICLES: VehicleClass[] = [
  'Cadillac Escalade ESV',
  'Mercedes-Benz S580',
  'Mercedes-Benz Sprinter Executive',
  'Chevrolet Suburban Premier',
  'Lincoln Navigator L',
];

export function computeVehiclePerformance(
  rides: Ride[],
  feedback: FeedbackEntry[]
): VehiclePerformanceRow[] {
  const observed = new Set<VehicleClass>();
  for (const r of rides) {
    if (r.vehicle) observed.add(r.vehicle);
  }
  for (const f of feedback) {
    if (f.vehicle && f.vehicle !== 'Unknown Vehicle') observed.add(f.vehicle);
  }
  const usesKnownDemoSet = Array.from(observed).some((v) => KNOWN_DEMO_VEHICLES.includes(v));
  const vehicles: VehicleClass[] =
    usesKnownDemoSet || observed.size === 0
      ? Array.from(new Set([...KNOWN_DEMO_VEHICLES, ...observed]))
      : Array.from(observed);

  return vehicles
    .map((vehicle) => {
      const vCompleted = rides.filter((r) => r.vehicle === vehicle && r.status === 'Completed');
      const vFb = feedback.filter((f) => f.vehicle === vehicle);
      const fbCount = vFb.length;
      return {
        vehicle,
        completedRides: vCompleted.length,
        completedRevenue: vCompleted.reduce((s, r) => s + getRideChargedFare(r), 0),
        feedbackCount: fbCount,
        avgOverallRating:
          fbCount > 0 ? vFb.reduce((s, f) => s + f.overallRating, 0) / fbCount : null,
        avgVehicleCondition:
          fbCount > 0 ? vFb.reduce((s, f) => s + f.vehicleConditionRating, 0) / fbCount : null,
        recommendRate:
          fbCount > 0
            ? (vFb.filter((f) => f.wouldRecommend).length / fbCount) * 100
            : null,
      };
    })
    .sort((a, b) => b.completedRevenue - a.completedRevenue);
}

export interface MonthlyCxComparisonRow {
  monthKey: string;
  label: string;
  responseCount: number;
  overallAvg: number;
  punctualityAvg: number;
  vehicleAvg: number;
  professionalismAvg: number;
  recommendRate: number;
}

export function computeMonthlyCxTrends(feedback: FeedbackEntry[]): MonthlyCxComparisonRow[] {
  const keys = Array.from(new Set(feedback.map((f) => f.monthKey)))
    .filter((k) => /^\d{4}-\d{2}$/.test(k))
    .sort();
  return keys.map((monthKey) => {
    const mFb = feedback.filter((f) => f.monthKey === monthKey);
    const metrics = computeCxMetrics(mFb);
    return {
      monthKey,
      label: formatShortMonth(monthKey),
      responseCount: metrics.count,
      overallAvg: metrics.overallAvg,
      punctualityAvg: metrics.punctualityAvg,
      vehicleAvg: metrics.vehicleAvg,
      professionalismAvg: metrics.professionalismAvg,
      recommendRate: metrics.recommendationPct,
    };
  });
}

export function getFeedbackAttentionReason(fb: FeedbackEntry): string | null {
  const reasons: string[] = [];
  if (!fb.wouldRecommend) reasons.push('Customer would not recommend');
  if (fb.overallRating <= 3) reasons.push(`Overall rating ${fb.overallRating}/5`);
  if (fb.punctualityRating <= 3) reasons.push(`Punctuality rating ${fb.punctualityRating}/5`);
  if (fb.vehicleConditionRating <= 3)
    reasons.push(`Vehicle condition rating ${fb.vehicleConditionRating}/5`);
  if (fb.driverProfessionalismRating <= 3)
    reasons.push(`Professionalism rating ${fb.driverProfessionalismRating}/5`);
  return reasons.length > 0 ? reasons.join(' · ') : null;
}

/**
 * Generates strictly data-grounded recommendations from the filtered dataset.
 * Separates verified facts, possible operational explanations, data-bounded impact, and proposed actions.
 */
export function generateInsightsFromData(
  workbook: WorkbookDataset,
  monthKey = 'all',
  metadata?: DataSourceMetadata | null
): BusinessInsight[] {
  const scoped = filterWorkbookByMonth(workbook, monthKey);
  const { rides, expenses, feedback, customers } = scoped;
  const insights: BusinessInsight[] = [];

  if (rides.length === 0) {
    return [];
  }

  const isLive = Boolean(metadata?.isLiveConnected);
  const datasetPhrase = isLive
    ? 'In the synced Google Sheets workbook'
    : 'In the demonstration dataset';

  const getHour = (timeStr: string): number => {
    const h = parseInt((timeStr || '').split(':')[0], 10);
    return Number.isFinite(h) ? h : 12;
  };

  // 1. Early-morning cancellation & no-show concentration
  const cancelledOnly = rides.filter((r) => r.status === 'Cancelled');
  const noShowOnly = rides.filter((r) => r.status === 'No-Show');
  const lostRides = [...cancelledOnly, ...noShowOnly];
  const earlyMorningRides = rides.filter((r) => getHour(r.pickupTime) < 6);
  const earlyMorningLost = lostRides.filter((r) => getHour(r.pickupTime) < 6);
  const lostRevenue = lostRides.reduce((s, r) => s + getRideChargedFare(r), 0);

  if (lostRides.length > 0) {
    const cancelRate = (cancelledOnly.length / rides.length) * 100;
    const noShowRate = (noShowOnly.length / rides.length) * 100;
    const combinedRate = (lostRides.length / rides.length) * 100;
    const earlyShareOfLost = (earlyMorningLost.length / lostRides.length) * 100;
    const earlyFailureRate =
      earlyMorningRides.length > 0
        ? (earlyMorningLost.length / earlyMorningRides.length) * 100
        : 0;

    const priority: InsightPriority =
      combinedRate >= 10 || lostRevenue >= 1000 ? 'High' : 'Medium';

    insights.push({
      id: 'INS-EARLY-CANCELLATIONS',
      category: 'Operations & Dispatch',
      priority,
      title:
        earlyMorningLost.length > 0 && earlyShareOfLost >= 40
          ? 'Pre-06:00 AM Pickups Account for Majority of Cancellations & No-Shows'
          : 'Cancellation & No-Show Revenue Attrition Across Active Bookings',
      metricHighlight:
        earlyMorningLost.length > 0
          ? `${earlyMorningLost.length} of ${lostRides.length} lost rides (${formatPercent(earlyShareOfLost, 0)})`
          : `${lostRides.length} lost bookings (${formatPercent(combinedRate)})`,
      observation: `${datasetPhrase}, out of ${rides.length} bookings, ${cancelledOnly.length} ${cancelledOnly.length === 1 ? 'was' : 'were'} cancelled (${formatPercent(cancelRate)}) and ${noShowOnly.length} ${noShowOnly.length === 1 ? 'was a no-show' : 'were no-shows'} (${formatPercent(noShowRate)}), yielding a combined attrition rate of ${formatPercent(combinedRate)} and ${formatCurrency(lostRevenue)} in uncollected fare value. ${earlyMorningLost.length} of those ${lostRides.length} lost bookings were scheduled before 06:00 AM${earlyMorningRides.length > 0 ? ` (${formatPercent(earlyFailureRate, 0)} attrition across ${earlyMorningRides.length} pre-06:00 AM bookings)` : ''}.`,
      whyItMatters:
        'Possible operational impact: early-morning airport pickups require advance chauffeur staging. When a cancellation or no-show occurs shortly before pickup, dispatch has limited time to reassign the slot.',
      potentialImpact: `Data-bounded illustration: preventing half of the ${lostRides.length} observed cancellations/no-shows equals ${formatCurrency(lostRevenue * 0.5)} in gross fare preservation (before driver payouts).`,
      suggestedAction:
        'Add an evening-before confirmation check (7:00 PM ET) for pickups scheduled prior to 06:00 AM and reinforce a clear 12-hour cancellation notice window on booking confirmations.',
      supportingFacts: [
        `Cancelled: ${cancelledOnly.length} (${formatPercent(cancelRate)}) | No-Show: ${noShowOnly.length} (${formatPercent(noShowRate)})`,
        `Combined attrition: ${lostRides.length} of ${rides.length} (${formatPercent(combinedRate)}) | ${formatCurrency(lostRevenue)} uncollected`,
        `Pre-06:00 AM lost bookings: ${earlyMorningLost.length} of ${lostRides.length}`,
      ],
      evidenceSection: 'rides',
      evidenceLabel: 'Inspect Cancelled & No-Show Rides',
      evidenceTarget: {
        section: 'rides',
        anchorId: 'ride-ledger-section',
        rideStatusFilter: 'Cancelled & No-Show',
        focusBanner:
          'Filtered from Business Insights: showing Cancelled & No-Show bookings in the ride ledger.',
      },
    });
  }

  // 2. Corporate & Hospitality account revenue concentration (or Top Accounts & Fleet Yield when Account_Type is absent)
  const completedRides = rides.filter((r) => r.status === 'Completed');
  const totalCompletedRev = completedRides.reduce((s, r) => s + getRideChargedFare(r), 0);
  const customerTypeMap = new Map(customers.map((c) => [c.customerId, c.accountType]));
  const hasExplicitAccountTypes = customers.some(
    (c) => c.accountType && c.accountType !== 'Unspecified'
  );
  const b2bCompleted = completedRides.filter((r) => {
    const t = customerTypeMap.get(r.customerId);
    return t === 'Corporate' || t === 'Hospitality';
  });
  const b2bRevenue = b2bCompleted.reduce((s, r) => s + getRideChargedFare(r), 0);

  if (completedRides.length > 0 && totalCompletedRev > 0) {
    const overallAvgFare = totalCompletedRev / completedRides.length;

    if (hasExplicitAccountTypes) {
      const b2bRevShare = (b2bRevenue / totalCompletedRev) * 100;
      const b2bAvgFare = b2bCompleted.length > 0 ? b2bRevenue / b2bCompleted.length : 0;
      const sprinterCompleted = completedRides.filter(
        (r) => r.vehicle === 'Mercedes-Benz Sprinter Executive'
      );
      const sprinterRevenue = sprinterCompleted.reduce((s, r) => s + getRideChargedFare(r), 0);
      const sprinterAvgFare =
        sprinterCompleted.length > 0 ? sprinterRevenue / sprinterCompleted.length : 0;

      const priority: InsightPriority = b2bRevShare >= 60 ? 'Medium' : 'Low';

      insights.push({
        id: 'INS-B2B-YIELD',
        category: 'Revenue & Fleet Mix',
        priority,
        title: 'Corporate & Hospitality Accounts Anchor Completed Revenue Stability',
        metricHighlight: `${formatPercent(b2bRevShare)} of completed-ride revenue (${formatCurrency(b2bRevenue)})`,
        observation: `${datasetPhrase}, Corporate and Hospitality accounts generated ${b2bCompleted.length} of ${completedRides.length} completed rides and ${formatCurrency(b2bRevenue)} (${formatPercent(b2bRevShare)}) of completed-ride revenue at an average fare of ${formatCurrency(b2bAvgFare)}.${sprinterCompleted.length > 0 ? ` Sprinter Executive trips averaged ${formatCurrency(sprinterAvgFare)} per completed ride versus ${formatCurrency(overallAvgFare)} overall.` : ''}`,
        whyItMatters:
          'Possible business implication: recurring business and concierge partners create repeat weekday volume, while high-capacity executive charters increase revenue per trip.',
        potentialImpact:
          sprinterCompleted.length > 0
            ? `Data-bounded observation: each Sprinter Executive booking generates ${formatCurrency(sprinterAvgFare - overallAvgFare)} more gross fare than the fleet average (${formatCurrency(overallAvgFare)}).`
            : `Data-bounded observation: B2B accounts contribute ${formatCurrency(b2bRevenue)} of the ${formatCurrency(totalCompletedRev)} completed-ride revenue base.`,
        suggestedAction:
          'Maintain dedicated corporate billing summaries and proactive dispatch confirmations for repeat Maryland corporate and hotel desks, and position Sprinter Executive capacity for group airport arrivals.',
        supportingFacts: [
          `Corporate & hospitality completed trips: ${b2bCompleted.length} of ${completedRides.length}`,
          `Corporate & hospitality revenue: ${formatCurrency(b2bRevenue)} of ${formatCurrency(totalCompletedRev)}`,
          sprinterCompleted.length > 0
            ? `Sprinter Executive avg fare: ${formatCurrency(sprinterAvgFare)} (${sprinterCompleted.length} completed trips)`
            : `Fleet-wide avg completed fare: ${formatCurrency(overallAvgFare)}`,
        ],
        evidenceSection: 'rides',
        evidenceLabel: 'Inspect Completed Bookings',
        evidenceTarget: {
          section: 'rides',
          anchorId: 'ride-ledger-section',
          rideStatusFilter: 'Completed',
          focusBanner:
            'Filtered from Business Insights: showing Completed bookings contributing to revenue.',
        },
      });
    } else {
      // External Google Sheets Customers tab omits Account_Type: summarize top repeat customer revenue & top vehicle class
      const revByCust = new Map<string, { name: string; count: number; revenue: number }>();
      for (const r of completedRides) {
        const prev = revByCust.get(r.customerId) || {
          name: r.customerName,
          count: 0,
          revenue: 0,
        };
        revByCust.set(r.customerId, {
          name: prev.name,
          count: prev.count + 1,
          revenue: prev.revenue + getRideChargedFare(r),
        });
      }
      const top5Customers = Array.from(revByCust.values())
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 5);
      const top5Revenue = top5Customers.reduce((s, c) => s + c.revenue, 0);
      const top5Share = (top5Revenue / totalCompletedRev) * 100;
      const topVehicle = computeVehiclePerformance(completedRides, [])[0];
      const topVehAvg =
        topVehicle && topVehicle.completedRides > 0
          ? topVehicle.completedRevenue / topVehicle.completedRides
          : overallAvgFare;

      insights.push({
        id: 'INS-B2B-YIELD',
        category: 'Revenue & Fleet Mix',
        priority: top5Share >= 50 ? 'Medium' : 'Low',
        title: 'Repeat Customer Concentration & Top-Yield Fleet Mix Drive Revenue',
        metricHighlight: `Top 5 customers: ${formatPercent(top5Share)} (${formatCurrency(top5Revenue)})`,
        observation: `${datasetPhrase}, the top 5 accounts generated ${formatCurrency(top5Revenue)} (${formatPercent(top5Share)}) of ${formatCurrency(totalCompletedRev)} in completed-ride revenue across ${completedRides.length} trips (fleet-wide average fare ${formatCurrency(overallAvgFare)}).${topVehicle ? ` ${topVehicle.vehicle} leads fleet revenue with ${formatCurrency(topVehicle.completedRevenue)} across ${topVehicle.completedRides} completed rides (avg ${formatCurrency(topVehAvg)}).` : ''} Note: Account_Type is not present in the synced Customers tab.`,
        whyItMatters:
          'Possible business implication: high revenue concentration among top repeat clients creates predictable corridor demand, while higher-fare vehicle classes lift average revenue per trip.',
        potentialImpact: `Data-bounded observation: the top 5 accounts contribute ${formatCurrency(top5Revenue)} of total completed-ride revenue (${formatCurrency(totalCompletedRev)}).`,
        suggestedAction:
          'Maintain dedicated account follow-up for top repeat clients and optionally add an Account_Type column to the Google Sheets Customers tab to segment Corporate, Hospitality, and Private retention.',
        supportingFacts: [
          `Top 5 customer revenue: ${formatCurrency(top5Revenue)} (${formatPercent(top5Share)} of total)`,
          topVehicle
            ? `Top fleet class: ${topVehicle.vehicle} (${formatCurrency(topVehicle.completedRevenue)}, ${topVehicle.completedRides} trips)`
            : `Fleet-wide avg completed fare: ${formatCurrency(overallAvgFare)}`,
        ],
        evidenceSection: 'rides',
        evidenceLabel: 'Inspect Completed Bookings',
        evidenceTarget: {
          section: 'rides',
          anchorId: 'ride-ledger-section',
          rideStatusFilter: 'Completed',
          focusBanner:
            'Filtered from Business Insights: showing Completed bookings contributing to revenue.',
        },
      });
    }
  }

  // 3. Airport Corridor Concentration
  const airportCompleted = completedRides.filter((r) => r.serviceType === 'Airport Transfer');
  const airportRevenue = airportCompleted.reduce((s, r) => s + getRideChargedFare(r), 0);
  if (completedRides.length > 0) {
    const airportRideShare = (airportCompleted.length / completedRides.length) * 100;
    const bwiCount = completedRides.filter(
      (r) =>
        matchesAirportHub(r.pickupLocation, 'BWI') ||
        matchesAirportHub(r.destinationLocation, 'BWI')
    ).length;
    const dcaCount = completedRides.filter(
      (r) =>
        matchesAirportHub(r.pickupLocation, 'DCA') ||
        matchesAirportHub(r.destinationLocation, 'DCA')
    ).length;
    const iadCount = completedRides.filter(
      (r) =>
        matchesAirportHub(r.pickupLocation, 'IAD') ||
        matchesAirportHub(r.destinationLocation, 'IAD')
    ).length;

    insights.push({
      id: 'INS-AIRPORT-HUBS',
      category: 'Operations & Dispatch',
      priority: airportRideShare >= 70 ? 'Medium' : 'Low',
      title: 'BWI & DCA Corridors Drive Core Airport Transfer Volume',
      metricHighlight: `${airportCompleted.length} airport transfers (${formatPercent(airportRideShare, 0)} of completed)`,
      observation: `${datasetPhrase}, Airport Transfers represent ${airportCompleted.length} of ${completedRides.length} completed trips (${formatCurrency(airportRevenue)}). Hub distribution across completed rides is ${bwiCount} BWI Marshall ${bwiCount === 1 ? 'trip' : 'trips'}, ${dcaCount} Reagan National (DCA) ${dcaCount === 1 ? 'trip' : 'trips'}, and ${iadCount} Washington Dulles (IAD) ${iadCount === 1 ? 'trip' : 'trips'}.`,
      whyItMatters:
        'Possible operational opportunity: concentrated volume around BWI and DCA corridors creates scheduling windows where outbound airport drop-offs can be paired with inbound arrivals.',
      potentialImpact: `Data-bounded observation: airport transfers currently account for ${formatPercent(airportRideShare)} of completed trips (${formatCurrency(airportRevenue)}), making hub staging efficiency the largest volume lever.`,
      suggestedAction:
        'Review daily BWI and DCA flight arrival schedules within 60 to 90 minutes of outbound drop-offs to reduce empty return legs between Baltimore, Bethesda, and DC.',
      supportingFacts: [
        `Completed Airport Transfers: ${airportCompleted.length} of ${completedRides.length} (${formatCurrency(airportRevenue)})`,
        `Hub trips: ${bwiCount} BWI | ${dcaCount} DCA | ${iadCount} IAD`,
      ],
      evidenceSection: 'overview',
      evidenceLabel: 'View Airport Hub Summary',
      evidenceTarget: {
        section: 'overview',
        anchorId: 'airport-hub-summary',
        focusBanner:
          'Focused from Business Insights: BWI, DCA & IAD Airport Hub Summary and top pickup/drop-off routes.',
      },
    });
  }

  // 4. Cost Structure & Operating Margin Watch
  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
  if (expenses.length > 0 && totalCompletedRev > 0) {
    const byCat = computeExpenseByCategory(expenses);
    const top1 = byCat[0];
    const top2 = byCat[1];
    const estProfit = totalCompletedRev - totalExpenses;
    const marginPct = (estProfit / totalCompletedRev) * 100;

    const priority: InsightPriority = marginPct < 15 ? 'High' : 'Medium';

    insights.push({
      id: 'INS-COST-STRUCTURE',
      category: 'Cost Structure',
      priority,
      title: `${top1.category} and ${top2 ? top2.category : 'Fixed Fleet Costs'} Lead Recorded Expenses`,
      metricHighlight: `${formatCurrency(totalExpenses)} recorded expenses | ${formatPercent(marginPct)} est. margin`,
      observation: `${datasetPhrase}, recorded expenses total ${formatCurrency(totalExpenses)} against ${formatCurrency(totalCompletedRev)} in completed-ride revenue, leaving an unaudited estimated operating profit of ${formatCurrency(estProfit)} (${formatPercent(marginPct)}). ${top1.category} accounts for ${formatPercent(top1.pct)} (${formatCurrency(top1.amount)})${top2 ? ` and ${top2.category} accounts for ${formatPercent(top2.pct)} (${formatCurrency(top2.amount)})` : ''}.`,
      whyItMatters:
        'Possible margin consideration: while driver settlements scale with completed rides, monthly insurance and dispatch costs remain relatively fixed regardless of monthly ride count.',
      potentialImpact: `Data-bounded observation: fixed and semi-fixed overhead items mean incremental completed rides improve estimated margin once base monthly expenses (${formatCurrency(totalExpenses)}) are covered.`,
      suggestedAction:
        'Monitor fuel and toll expenses on longer Northern Virginia/IAD routes and verify every monthly expense entry reconciles to category totals before reviewing profit estimates.',
      supportingFacts: [
        `Completed-ride revenue: ${formatCurrency(totalCompletedRev)} | Recorded expenses: ${formatCurrency(totalExpenses)}`,
        `Unaudited estimated operating profit: ${formatCurrency(estProfit)} (${formatPercent(marginPct)})`,
        `${top1.category}: ${formatCurrency(top1.amount)} (${formatPercent(top1.pct)})`,
      ],
      evidenceSection: 'financial',
      evidenceLabel: 'Inspect Financial Ledger',
      evidenceTarget: {
        section: 'financial',
        anchorId: 'expense-ledger-section',
        focusBanner:
          'Focused from Business Insights: Recorded Expense Ledger and category cost structure.',
      },
    });
  }

  // 5. Customer Experience & Month-Scoped Feedback Evidence
  const cx = computeCxMetrics(feedback);
  if (cx.count > 0) {
    const flaggedFeedback = feedback.filter((f) => getFeedbackAttentionReason(f) !== null);
    const sub5Feedback = feedback.filter((f) => f.overallRating <= 4);
    const gap = cx.professionalismAvg - cx.punctualityAvg;

    const priority: InsightPriority =
      flaggedFeedback.length > 0 || cx.punctualityAvg < 4.7 ? 'High' : 'Low';

    if (monthKey === 'all') {
      insights.push({
        id: 'INS-CX-PUNCTUALITY',
        category: 'Customer Experience',
        priority,
        title: 'Driver Professionalism Scores Lead While Punctuality & Arrival Notice Show Minor Variance',
        metricHighlight: `${cx.professionalismAvg.toFixed(2)}/5.00 Professionalism vs. ${cx.punctualityAvg.toFixed(2)}/5.00 Punctuality`,
        observation: `${datasetPhrase}, across ${cx.count} submitted customer feedback responses, Driver Professionalism averages ${cx.professionalismAvg.toFixed(2)}/5.00 and Vehicle Condition averages ${cx.vehicleAvg.toFixed(2)}/5.00, while Punctuality averages ${cx.punctualityAvg.toFixed(2)}/5.00 (${gap >= 0 ? `${gap.toFixed(2)} points lower` : 'matching professionalism'}). ${sub5Feedback.length} ${sub5Feedback.length === 1 ? 'response' : 'responses'} scored 4 stars or below and ${flaggedFeedback.length} ${flaggedFeedback.length === 1 ? 'requires' : 'require'} management follow-up.`,
        whyItMatters: isLive
          ? `Possible service driver: ${flaggedFeedback.length} feedback entry/entries triggered management follow-up (rating 3 or below in any dimension or Would Recommend = No); reviewing lower-rated trips pinpoints punctuality or vehicle issues.`
          : 'Possible service driver: recorded customer comments in the lower-rated trips specifically mention airport pickup zone clarity and proactive delay notice during highway congestion.',
        potentialImpact: `Data-bounded observation: ${cx.nonRecommendCount} of ${cx.count} respondents did not recommend the service; addressing communication on delayed pickups directly protects the ${formatPercent(cx.recommendationPct)} recommendation rate.`,
        suggestedAction:
          'Standardize airport terminal pickup zone instructions on trip confirmations and trigger a management follow-up whenever any dimension scores 3 or below or Would Recommend = No.',
        supportingFacts: [
          `Customer feedback responses: ${cx.count} (${formatPercent(cx.recommendationPct)} recommend)`,
          `Punctuality ${cx.punctualityAvg.toFixed(2)}/5.00 | Vehicle ${cx.vehicleAvg.toFixed(2)}/5.00 | Professionalism ${cx.professionalismAvg.toFixed(2)}/5.00`,
          `Management follow-up records: ${flaggedFeedback.length} | Responses 4 stars or below: ${sub5Feedback.length}`,
        ],
        evidenceSection: 'cx',
        evidenceLabel: 'Inspect Customer Feedback',
        evidenceTarget: {
          section: 'cx',
          anchorId: 'customer-comments-section',
          cxFilter: flaggedFeedback.length > 0 ? 'flagged' : 'all',
          focusBanner:
            flaggedFeedback.length > 0
              ? 'Focused from Business Insights: Customer Comments & Linked Trip Records (pre-filtered to Needs Follow-Up).'
              : 'Focused from Business Insights: Customer Comments & Linked Trip Records.',
        },
      });
    } else {
      const hasPickupZoneComment = sub5Feedback.some((f) =>
        /pickup zone|baggage claim|two phone calls/i.test(f.comment)
      );
      const hasUnannouncedDelayComment = sub5Feedback.some((f) =>
        /without proactive|sms alert|past scheduled pickup/i.test(f.comment)
      );
      const hasRoute50ClearEta = sub5Feedback.some((f) =>
        /route 50 traffic|communicated eta clearly/i.test(f.comment)
      );
      const hasHolidayTrafficOrDelayedFlight = sub5Feedback.some((f) =>
        /holiday week|delayed flight/i.test(f.comment)
      );
      const periodName = formatMonthLabel(
        monthKey,
        buildMonthOptions(workbook, metadata),
        metadata
      );

      let title = 'Customer Experience Remains High With All Dimensions at 5.00/5.00';
      let whyItMatters =
        'Month-scoped finding: all submitted responses in this period rated every service dimension 5/5 with 100.0% recommendation.';
      let suggestedAction =
        'Continue standard pre-pickup dispatch confirmations and apply the broader-period follow-up trigger whenever any dimension scores 3 or below or Would Recommend = No.';

      if (flaggedFeedback.length > 0 && hasPickupZoneComment) {
        title = 'Driver Professionalism Leads While Airport Pickup-Zone Clarity Drove 1 Flagged Rating';
        whyItMatters = `Month-scoped evidence (${periodName}): sub-5 responses specifically cite finding the DCA terminal pickup zone (${flaggedFeedback.map((f) => f.rideId).join(', ')}), a curbside wait during terminal construction, and a request for a 30-minute pre-arrival SMS alert.`;
        suggestedAction =
          'Clarify exact airport terminal pickup zone instructions on trip confirmations, test 30-minute pre-arrival SMS alerts, and complete management follow-up on any score 3 or below.';
      } else if (flaggedFeedback.length > 0 && hasUnannouncedDelayComment) {
        title = 'Proactive Delay Notice During Highway Congestion Explains Single Flagged Rating';
        whyItMatters = `Month-scoped evidence (${periodName}): the single flagged response (${flaggedFeedback.map((f) => f.rideId).join(', ')}) cited a 10-minute late arrival from an earlier I-95 delay without proactive text notice, while another 4-star response praised on-time arrival despite rain on I-95.`;
        suggestedAction =
          'Require dispatchers and chauffeurs to send proactive SMS ETA updates during highway delays and trigger management follow-up whenever any dimension scores 3 or below or Would Recommend = No.';
      } else if (flaggedFeedback.length > 0) {
        title = `${flaggedFeedback.length} Feedback Record${flaggedFeedback.length === 1 ? '' : 's'} Flagged for Management Follow-Up`;
        whyItMatters = `Month-scoped evidence (${periodName}): ${flaggedFeedback.length} submitted response(s) (${flaggedFeedback.map((f) => f.rideId || f.feedbackId).join(', ')}) triggered the follow-up threshold (any dimension 3 or below or Would Recommend = No).`;
        suggestedAction =
          'Review each flagged feedback record and complete post-ride management outreach before closing the monthly service audit.';
      } else if (sub5Feedback.length > 0) {
        title = 'High Customer Recommendation Rate Maintained Alongside Minor 4-Star Traffic Variance';
        if (hasRoute50ClearEta) {
          whyItMatters = `Month-scoped evidence (${periodName}): all ${cx.count} responses recommend the service and 0 require follow-up; the ${sub5Feedback.length} 4-star trips reflect heavy Route 50 traffic (where the driver communicated ETA clearly) and a family airport transfer with four suitcases—not airport pickup-zone confusion or unannounced delays, which appeared only in broader-period feedback from other months.`;
        } else if (hasHolidayTrafficOrDelayedFlight) {
          whyItMatters = `Month-scoped evidence (${periodName}): all ${cx.count} responses recommend the service and 0 require follow-up; the ${sub5Feedback.length} 4-star trips reflect intense holiday-week airport traffic and greeting after a delayed flight—not airport pickup-zone confusion or unannounced delays, which appeared only in broader-period feedback from other months.`;
        } else {
          whyItMatters = `Month-scoped evidence (${periodName}): all ${cx.count} responses recommend the service with 0 scores of 3 or below; the ${sub5Feedback.length} 4-star responses reflect minor service variance within this period rather than broader-period pickup-zone or unannounced-delay complaints.`;
        }
        suggestedAction =
          'Maintain clear corridor ETA communication during peak Maryland/DC traffic and retain the broader-period follow-up rule (management review for any dimension 3 or below or Would Recommend = No).';
      }

      insights.push({
        id: 'INS-CX-PUNCTUALITY',
        category: 'Customer Experience',
        priority,
        title,
        metricHighlight: `${cx.professionalismAvg.toFixed(2)}/5.00 Professionalism | ${cx.punctualityAvg.toFixed(2)}/5.00 Punctuality | ${formatPercent(cx.recommendationPct)} Rec.`,
        observation: `${datasetPhrase} for ${periodName}, across ${cx.count} submitted customer feedback responses, Driver Professionalism averages ${cx.professionalismAvg.toFixed(2)}/5.00, Vehicle Condition averages ${cx.vehicleAvg.toFixed(2)}/5.00, and Punctuality averages ${cx.punctualityAvg.toFixed(2)}/5.00 (${gap > 0 ? `${gap.toFixed(2)} points lower than professionalism` : 'matching professionalism'}). ${formatPercent(cx.recommendationPct)} (${cx.recommendCount}/${cx.count}) recommend the service; ${sub5Feedback.length} ${sub5Feedback.length === 1 ? 'response' : 'responses'} scored 4 stars or below and ${flaggedFeedback.length} ${flaggedFeedback.length === 1 ? 'requires' : 'require'} management follow-up.`,
        whyItMatters,
        potentialImpact:
          cx.nonRecommendCount > 0
            ? `Data-bounded observation: ${cx.nonRecommendCount} of ${cx.count} respondents in ${periodName} did not recommend the service; resolving the flagged communication gap protects the ${formatPercent(cx.recommendationPct)} recommendation rate.`
            : `Data-bounded observation: 100.0% of ${periodName} respondents (${cx.count} of ${cx.count}) recommended GoSolid Transport with 0 management follow-up alerts triggered.`,
        suggestedAction,
        supportingFacts: [
          `${periodName} feedback responses: ${cx.count} (${formatPercent(cx.recommendationPct)} recommend)`,
          `Punctuality ${cx.punctualityAvg.toFixed(2)}/5.00 | Vehicle ${cx.vehicleAvg.toFixed(2)}/5.00 | Professionalism ${cx.professionalismAvg.toFixed(2)}/5.00`,
          `Management follow-up records: ${flaggedFeedback.length} | Responses 4 stars or below: ${sub5Feedback.length}`,
        ],
        evidenceSection: 'cx',
        evidenceLabel: 'Inspect Customer Feedback',
        evidenceTarget: {
          section: 'cx',
          anchorId: 'customer-comments-section',
          cxFilter: flaggedFeedback.length > 0 ? 'flagged' : 'all',
          focusBanner:
            flaggedFeedback.length > 0
              ? `Focused from Business Insights: ${periodName} feedback needing follow-up.`
              : `Focused from Business Insights: all ${periodName} customer feedback records.`,
        },
      });
    }
  }

  return insights;
}
