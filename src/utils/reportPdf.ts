import { jsPDF } from 'jspdf';
import {
  BusinessInsight,
  DataSourceMetadata,
  ExpenseCategory,
  FeedbackEntry,
} from '../types/transport';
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
import {
  LIBERATION_SANS_BOLD_BASE64,
  LIBERATION_SANS_ITALIC_BASE64,
  LIBERATION_SANS_REGULAR_BASE64,
} from './pdfFonts';

export interface ExecutivePdfInput {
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

const FONT_FAMILY = 'LiberationSans';

export function formatReadableRoute(routeSummary: string): string {
  return routeSummary.replace(/\s*→\s*/g, ' to ');
}

export function sanitizePdfText(value: string): string {
  return value
    .replace(/\s*→\s*/g, ' to ')
    .replace(/\s*↔\s*/g, ' to ')
    .replace(/≤\s*/g, 'at or below ')
    .replace(/≥\s*/g, 'at or above ')
    .replace(/≠/g, '!=')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\u00B7/g, '|')
    .replace(/\u2014/g, '-')
    .replace(/\u2013/g, '-');
}

function registerEmbeddedFonts(doc: jsPDF): void {
  doc.addFileToVFS('LiberationSans-Regular.ttf', LIBERATION_SANS_REGULAR_BASE64);
  doc.addFont('LiberationSans-Regular.ttf', FONT_FAMILY, 'normal');

  doc.addFileToVFS('LiberationSans-Bold.ttf', LIBERATION_SANS_BOLD_BASE64);
  doc.addFont('LiberationSans-Bold.ttf', FONT_FAMILY, 'bold');

  doc.addFileToVFS('LiberationSans-Italic.ttf', LIBERATION_SANS_ITALIC_BASE64);
  doc.addFont('LiberationSans-Italic.ttf', FONT_FAMILY, 'italic');
}

export function buildExecutiveReportPdf(input: ExecutivePdfInput): jsPDF {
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

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'letter',
    compress: true,
  });
  registerEmbeddedFonts(doc);

  const pageWidth = doc.internal.pageSize.getWidth(); // 612 pt
  const pageHeight = doc.internal.pageSize.getHeight(); // 792 pt
  const marginX = 44;
  const contentWidth = pageWidth - marginX * 2; // 524 pt
  const topStart = 44;
  const bottomLimit = pageHeight - 58; // 734 pt: safe zone above footer at 756 pt

  const periodLabel = sanitizePdfText(
    formatReportPeriodLabel(selectedMonth, metadata, monthOptions)
  );
  const partial = isPartialMonth(selectedMonth, metadata);

  let y = topStart;

  const ensureSpace = (neededHeight: number): void => {
    if (y + neededHeight > bottomLimit) {
      doc.addPage();
      y = topStart;
    }
  };

  const drawSectionHeading = (title: string, minContentHeight: number): void => {
    const headingHeight = 28;
    ensureSpace(headingHeight + minContentHeight);
    y += 4;
    doc.setFont(FONT_FAMILY, 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(17, 17, 19);
    doc.text(sanitizePdfText(title), marginX, y);
    y += 5;
    doc.setDrawColor(212, 212, 216);
    doc.setLineWidth(0.75);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 14;
  };

  // Masthead Banner (Black + Gold accent)
  doc.setFillColor(17, 17, 19);
  doc.rect(marginX, y, contentWidth, 72, 'F');
  doc.setFillColor(201, 162, 39);
  doc.rect(marginX, y, contentWidth, 4, 'F');

  doc.setFont(FONT_FAMILY, 'bold');
  doc.setFontSize(14.5);
  doc.setTextColor(255, 255, 255);
  doc.text('GOSOLID TRANSPORT', marginX + 14, y + 24);

  doc.setFont(FONT_FAMILY, 'bold');
  doc.setFontSize(10);
  doc.setTextColor(226, 190, 78);
  doc.text(
    selectedMonth === 'all'
      ? 'Full-Period Executive Performance Report'
      : 'Monthly Executive Performance Report',
    marginX + 14,
    y + 41
  );

  doc.setFont(FONT_FAMILY, 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(212, 212, 216);
  doc.text(
    sanitizePdfText(`Reporting Period: ${periodLabel}${partial ? ' (Partial Month)' : ''}`),
    marginX + 14,
    y + 57
  );

  doc.setFont(FONT_FAMILY, 'normal');
  doc.setFontSize(7.8);
  doc.text(sanitizePdfText(`Mode: ${metadata.dataMode}`), pageWidth - marginX - 14, y + 22, {
    align: 'right',
  });
  doc.text(sanitizePdfText(`Generated: ${generatedTimestamp}`), pageWidth - marginX - 14, y + 35, {
    align: 'right',
  });
  doc.text('Unaudited Operating Estimate', pageWidth - marginX - 14, y + 48, {
    align: 'right',
  });
  doc.text(
    `Google Sheets: ${metadata.isLiveConnected ? 'Connected' : 'Not Connected'}`,
    pageWidth - marginX - 14,
    y + 61,
    {
      align: 'right',
    }
  );

  y += 84;

  // Report Notice Banner
  const noticeText = sanitizePdfText(
    metadata.isLiveConnected
      ? `Live Workbook Report Notice: Figures reconcile across Executive Overview, Financial Analysis, Customer Experience, and TXT summary for ${periodLabel}. Data synced from Google Sheets "${metadata.sourceName}"${metadata.lastSyncedAt ? ` on ${metadata.lastSyncedAt}` : ''}. Totals reflect an unaudited operating estimate.`
      : `Demonstration Report Notice: Figures reconcile across Executive Overview, Financial Analysis, Customer Experience, and TXT summary for ${periodLabel}. This is a demonstration workbook (72 rides, 16 customers, 7 drivers, 26 expenses, 36 customer feedback entries), kept strictly separate from the external 150-ride Google Sheets workbook, and reflects an unaudited operating estimate.`
  );
  doc.setFont(FONT_FAMILY, 'normal');
  doc.setFontSize(8);
  const noticeLines = doc.splitTextToSize(noticeText, contentWidth - 20);
  const noticeBoxHeight = noticeLines.length * 10.5 + 14;
  doc.setFillColor(247, 246, 242);
  doc.setDrawColor(228, 228, 231);
  doc.rect(marginX, y, contentWidth, noticeBoxHeight, 'FD');
  doc.setTextColor(63, 63, 70);
  doc.text(noticeLines, marginX + 10, y + 13);
  y += noticeBoxHeight + 14;

  // 01. Executive KPI Summary (2 rows of 3 cards)
  const colGap = 10;
  const cardW = (contentWidth - colGap * 2) / 3;
  const cardH = 56;
  drawSectionHeading('01. Executive KPI Summary', cardH * 2 + 12);

  const kpiCards: { label: string; value: string; sub: string; highlight?: boolean }[] = [
    {
      label: 'Completed Rides',
      value: `${kpis.completedRides}`,
      sub: `${formatPercent(kpis.completionRate)} of ${kpis.totalBookings} bookings (${kpis.scheduledRides} scheduled)`,
    },
    {
      label: 'Completed-Ride Revenue',
      value: formatCurrency(kpis.totalRevenue),
      sub: `Avg ${formatCurrency(kpis.avgFareCompleted)} / ride (Excl. separate tips)`,
    },
    {
      label: 'Recorded Expenses',
      value: formatCurrency(kpis.recordedExpenses),
      sub: `${expenseCount} recorded ledger entries`,
    },
    {
      label: 'Unaudited Est. Operating Profit',
      value: formatCurrency(kpis.estimatedOperatingProfit),
      sub: `${formatPercent(kpis.estimatedMarginPct)} estimated margin`,
      highlight: true,
    },
    {
      label: 'Customer Feedback Rating',
      value: kpis.averageRating !== null ? `${kpis.averageRating.toFixed(2)} / 5.0` : 'N/A',
      sub:
        kpis.feedbackCount > 0
          ? `${kpis.feedbackCount} responses (${formatPercent(kpis.recommendationRate || 0, 0)} recommend)`
          : 'No customer feedback in period',
    },
    {
      label: 'Cancellation & No-Show Rates',
      value: `${formatPercent(kpis.cancellationRate)} / ${formatPercent(kpis.noShowRate)}`,
      sub: `Combined: ${formatPercent(kpis.combinedAttritionRate)} (${kpis.cancelledAndNoShowRides}/${kpis.totalBookings})`,
    },
  ];

  for (let row = 0; row < 2; row++) {
    ensureSpace(cardH + 10);
    for (let col = 0; col < 3; col++) {
      const card = kpiCards[row * 3 + col];
      const cxPos = marginX + col * (cardW + colGap);
      doc.setDrawColor(212, 212, 216);
      doc.setFillColor(255, 255, 255);
      doc.rect(cxPos, y, cardW, cardH, 'FD');

      doc.setFont(FONT_FAMILY, 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(113, 113, 122);
      doc.text(sanitizePdfText(card.label), cxPos + 9, y + 14);

      doc.setFont(FONT_FAMILY, 'bold');
      doc.setFontSize(12.5);
      if (card.highlight) {
        doc.setTextColor(154, 114, 9);
      } else {
        doc.setTextColor(17, 17, 19);
      }
      doc.text(sanitizePdfText(card.value), cxPos + 9, y + 32);

      doc.setFont(FONT_FAMILY, 'normal');
      doc.setFontSize(7.1);
      doc.setTextColor(95, 95, 105);
      const subLines = doc.splitTextToSize(sanitizePdfText(card.sub), cardW - 16);
      doc.text(subLines[0] || '', cxPos + 9, y + 46);
    }
    y += cardH + 9;
  }

  // Separate Base Fare, Tips & Total Charged Breakdown Strip
  const splitBoxH = 38;
  ensureSpace(splitBoxH + 10);
  doc.setFillColor(247, 246, 242);
  doc.setDrawColor(212, 212, 216);
  doc.rect(marginX, y, contentWidth, splitBoxH, 'FD');
  const splitCols = [
    {
      label: 'Completed Base Fare (Fare_USD)',
      val: formatCurrency(kpis.completedBaseFare),
      x: marginX + 10,
    },
    {
      label: 'Separately Collected Tips (Tip_USD - Excl.)',
      val: formatCurrency(kpis.completedTips),
      x: marginX + contentWidth / 3 + 6,
    },
    {
      label: 'Total Charged Ride Fare (Total_Charged_USD)',
      val: formatCurrency(kpis.completedTotalCharged),
      x: marginX + (contentWidth / 3) * 2 + 4,
    },
  ];
  for (const sc of splitCols) {
    doc.setFont(FONT_FAMILY, 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(100, 100, 110);
    doc.text(sanitizePdfText(sc.label), sc.x, y + 13);
    doc.setFont(FONT_FAMILY, 'bold');
    doc.setFontSize(10);
    doc.setTextColor(17, 17, 19);
    doc.text(sanitizePdfText(sc.val), sc.x, y + 29);
  }
  y += splitBoxH + 12;

  // Table drawing helper
  const drawTableRow = (
    cols: { text: string; x: number; align?: 'left' | 'right' }[],
    options?: { header?: boolean; footer?: boolean }
  ) => {
    const rowHeight = 17;
    if (options?.header) {
      doc.setFillColor(244, 244, 245);
      doc.rect(marginX, y - 11, contentWidth, rowHeight, 'F');
      doc.setFont(FONT_FAMILY, 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(63, 63, 70);
    } else if (options?.footer) {
      doc.setDrawColor(161, 161, 170);
      doc.setLineWidth(0.75);
      doc.line(marginX, y - 11, pageWidth - marginX, y - 11);
      doc.setFont(FONT_FAMILY, 'bold');
      doc.setFontSize(8.4);
      doc.setTextColor(17, 17, 19);
    } else {
      doc.setFont(FONT_FAMILY, 'normal');
      doc.setFontSize(8.4);
      doc.setTextColor(39, 39, 42);
    }

    for (const c of cols) {
      doc.text(sanitizePdfText(c.text), c.x, y, { align: c.align || 'left' });
    }
    if (!options?.header && !options?.footer) {
      doc.setDrawColor(240, 240, 243);
      doc.setLineWidth(0.5);
      doc.line(marginX, y + 5, pageWidth - marginX, y + 5);
    }
    y += rowHeight;
  };

  // 02. Monthly Trajectory / Weekly Period Breakdown (keep table whole)
  const trajectoryHeight = (periodTrends.length + 2) * 17 + 8;
  drawSectionHeading(
    `02. ${selectedMonth === 'all' ? 'Monthly Trajectory' : 'Weekly Period Breakdown'}`,
    trajectoryHeight
  );

  drawTableRow(
    [
      { text: selectedMonth === 'all' ? 'Month' : 'Window', x: marginX + 6 },
      { text: 'Completed', x: marginX + 205, align: 'right' },
      { text: 'Cancelled / No-Show', x: marginX + 305, align: 'right' },
      { text: 'Revenue', x: marginX + 380, align: 'right' },
      { text: 'Expenses', x: marginX + 450, align: 'right' },
      { text: 'Est. Profit', x: pageWidth - marginX - 6, align: 'right' },
    ],
    { header: true }
  );

  for (const row of periodTrends) {
    drawTableRow([
      { text: row.shortLabel, x: marginX + 6 },
      { text: `${row.completed}`, x: marginX + 205, align: 'right' },
      { text: `${row.cancelled} / ${row.noShow}`, x: marginX + 305, align: 'right' },
      { text: formatCurrency(row.revenue), x: marginX + 380, align: 'right' },
      { text: formatCurrency(row.expenses), x: marginX + 450, align: 'right' },
      { text: formatCurrency(row.estimatedProfit), x: pageWidth - marginX - 6, align: 'right' },
    ]);
  }

  drawTableRow(
    [
      { text: 'Period Total', x: marginX + 6 },
      { text: `${kpis.completedRides}`, x: marginX + 205, align: 'right' },
      {
        text: `${kpis.cancelledRides} / ${kpis.noShowRides}`,
        x: marginX + 305,
        align: 'right',
      },
      { text: formatCurrency(kpis.totalRevenue), x: marginX + 380, align: 'right' },
      { text: formatCurrency(kpis.recordedExpenses), x: marginX + 450, align: 'right' },
      {
        text: formatCurrency(kpis.estimatedOperatingProfit),
        x: pageWidth - marginX - 6,
        align: 'right',
      },
    ],
    { footer: true }
  );

  y += 8;

  // 03. Recorded Expenses by Category (keep table + rounding note whole)
  const expenseRoundingNote = formatExpenseRoundingNote(expenseCategories);
  const expTableHeight =
    expenseCategories.length === 0
      ? 22
      : (expenseCategories.length + 2) * 17 + (expenseRoundingNote ? 22 : 8);
  drawSectionHeading('03. Recorded Expenses by Category', expTableHeight);

  if (expenseCategories.length === 0) {
    doc.setFont(FONT_FAMILY, 'normal');
    doc.setFontSize(8.4);
    doc.setTextColor(113, 113, 122);
    doc.text('No recorded expenses in this reporting period.', marginX + 6, y);
    y += 18;
  } else {
    drawTableRow(
      [
        { text: 'Expense Category', x: marginX + 6 },
        { text: 'Entries', x: marginX + 335, align: 'right' },
        { text: 'Amount', x: marginX + 435, align: 'right' },
        { text: 'Share', x: pageWidth - marginX - 6, align: 'right' },
      ],
      { header: true }
    );
    for (const c of expenseCategories) {
      drawTableRow([
        { text: c.category, x: marginX + 6 },
        { text: `${c.count}`, x: marginX + 335, align: 'right' },
        { text: formatCurrency(c.amount), x: marginX + 435, align: 'right' },
        { text: formatPercent(c.pct), x: pageWidth - marginX - 6, align: 'right' },
      ]);
    }
    drawTableRow(
      [
        { text: 'Total Recorded Expenses', x: marginX + 6 },
        { text: `${expenseCount}`, x: marginX + 335, align: 'right' },
        { text: formatCurrency(kpis.recordedExpenses), x: marginX + 435, align: 'right' },
        { text: '100.0%', x: pageWidth - marginX - 6, align: 'right' },
      ],
      { footer: true }
    );
    if (expenseRoundingNote) {
      doc.setFont(FONT_FAMILY, 'italic');
      doc.setFontSize(7.4);
      doc.setTextColor(100, 100, 110);
      const noteLines = doc.splitTextToSize(sanitizePdfText(expenseRoundingNote), contentWidth - 12);
      doc.text(noteLines, marginX + 6, y - 2);
      y += noteLines.length * 9.5 + 2;
    }
  }

  y += 10;

  // Prepare Feedback cards so we can measure them cleanly before drawing Section 04 heading
  const measureFeedbackCard = (fb: FeedbackEntry) => {
    doc.setFont(FONT_FAMILY, 'italic');
    doc.setFontSize(8.2);
    const commentLines = doc.splitTextToSize(
      sanitizePdfText(`"${fb.comment}"`),
      contentWidth - 20
    );
    const headerLine = sanitizePdfText(
      `${fb.customerName} (${fb.rideId} | ${formatReadableRoute(fb.routeSummary)})`
    );
    doc.setFont(FONT_FAMILY, 'bold');
    doc.setFontSize(8.2);
    const headerLines = doc.splitTextToSize(headerLine, contentWidth - 78);
    const subMeta = sanitizePdfText(
      `Chauffeur: ${fb.driverName} | Punctuality ${fb.punctualityRating}/5 | Vehicle ${fb.vehicleConditionRating}/5 | Professionalism ${fb.driverProfessionalismRating}/5 | ${fb.wouldRecommend ? 'Recommends' : 'Does Not Recommend'}`
    );
    doc.setFont(FONT_FAMILY, 'normal');
    doc.setFontSize(7.4);
    const subMetaLines = doc.splitTextToSize(subMeta, contentWidth - 20);
    const blockH =
      14 +
      headerLines.length * 10.5 +
      4 +
      commentLines.length * 10.5 +
      4 +
      subMetaLines.length * 9.5 +
      6;
    return {
      fb,
      headerLines,
      commentLines,
      subMetaLines,
      blockH,
    };
  };

  const preparedComments = highlightedComments.map(measureFeedbackCard);
  const cxSummaryBarHeight = 36;
  const minCxSectionHeight =
    cx.count === 0
      ? 24
      : cxSummaryBarHeight + 10 + (preparedComments[0] ? preparedComments[0].blockH + 8 : 0);

  // 04. Customer Experience & Feedback Highlights (keep heading + summary + first card together)
  drawSectionHeading('04. Customer Experience & Feedback Highlights', minCxSectionHeight);

  if (cx.count === 0) {
    doc.setFont(FONT_FAMILY, 'normal');
    doc.setFontSize(8.4);
    doc.setTextColor(113, 113, 122);
    doc.text('No customer feedback submissions recorded in this period.', marginX + 6, y);
    y += 18;
  } else {
    doc.setFillColor(247, 246, 242);
    doc.setDrawColor(228, 228, 231);
    doc.rect(marginX, y - 4, contentWidth, cxSummaryBarHeight, 'FD');

    const metricCols = [
      { label: 'Responses', val: `${cx.count}` },
      { label: 'Overall', val: `${cx.overallAvg.toFixed(2)}/5.00` },
      { label: 'Punctuality', val: `${cx.punctualityAvg.toFixed(2)}/5.00` },
      { label: 'Vehicle Condition', val: `${cx.vehicleAvg.toFixed(2)}/5.00` },
      { label: 'Professionalism', val: `${cx.professionalismAvg.toFixed(2)}/5.00` },
      { label: 'Recommend', val: formatPercent(cx.recommendationPct) },
    ];
    const metricColW = (contentWidth - 16) / metricCols.length;
    metricCols.forEach((mc, idx) => {
      const mx = marginX + 8 + idx * metricColW;
      doc.setFont(FONT_FAMILY, 'normal');
      doc.setFontSize(7);
      doc.setTextColor(113, 113, 122);
      doc.text(mc.label, mx, y + 8);
      doc.setFont(FONT_FAMILY, 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(17, 17, 19);
      doc.text(mc.val, mx, y + 22);
    });
    y += cxSummaryBarHeight + 8;

    for (const item of preparedComments) {
      ensureSpace(item.blockH + 7);
      doc.setDrawColor(224, 224, 228);
      doc.setFillColor(255, 255, 255);
      doc.rect(marginX, y, contentWidth, item.blockH, 'FD');

      let cy = y + 13;
      doc.setFont(FONT_FAMILY, 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(17, 17, 19);
      doc.text(item.headerLines, marginX + 10, cy);
      doc.text(`${item.fb.overallRating}.0 / 5.0`, pageWidth - marginX - 10, cy, {
        align: 'right',
      });
      cy += item.headerLines.length * 10.5 + 3;

      doc.setFont(FONT_FAMILY, 'italic');
      doc.setFontSize(8.2);
      doc.setTextColor(55, 55, 62);
      doc.text(item.commentLines, marginX + 10, cy);
      cy += item.commentLines.length * 10.5 + 4;

      doc.setFont(FONT_FAMILY, 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(113, 113, 122);
      doc.text(item.subMetaLines, marginX + 10, cy);

      y += item.blockH + 7;
    }
  }

  y += 10;

  // Prepare Recommendation cards upfront to guarantee Section 05 heading + card #1 stay together
  const preparedInsights = insights.map((ins, idx) => {
    doc.setFont(FONT_FAMILY, 'bold');
    doc.setFontSize(8.6);
    const titleLines = doc.splitTextToSize(
      sanitizePdfText(`${idx + 1}. [${ins.priority} Priority] ${ins.title}`),
      contentWidth - 20
    );

    doc.setFont(FONT_FAMILY, 'normal');
    doc.setFontSize(8);
    const obsLines = doc.splitTextToSize(
      sanitizePdfText(`Observation: ${ins.observation}`),
      contentWidth - 20
    );
    const whyLines = doc.splitTextToSize(
      sanitizePdfText(`Why It Matters: ${ins.whyItMatters}`),
      contentWidth - 20
    );

    doc.setFont(FONT_FAMILY, 'bold');
    doc.setFontSize(8);
    const actLines = doc.splitTextToSize(
      sanitizePdfText(`Suggested Action: ${ins.suggestedAction}`),
      contentWidth - 20
    );

    const cardHeight =
      14 +
      titleLines.length * 11 +
      4 +
      obsLines.length * 10.5 +
      4 +
      whyLines.length * 10.5 +
      4 +
      actLines.length * 10.5 +
      8;

    return {
      titleLines,
      obsLines,
      whyLines,
      actLines,
      cardHeight,
    };
  });

  // 05. Actionable Recommendations
  const minRecHeight = preparedInsights[0] ? preparedInsights[0].cardHeight + 8 : 24;
  drawSectionHeading('05. Actionable Recommendations', minRecHeight);

  if (preparedInsights.length === 0) {
    doc.setFont(FONT_FAMILY, 'normal');
    doc.setFontSize(8.4);
    doc.setTextColor(113, 113, 122);
    doc.text('No patterns recorded in this reporting period.', marginX + 6, y);
    y += 18;
  } else {
    for (const card of preparedInsights) {
      ensureSpace(card.cardHeight + 8);
      doc.setDrawColor(220, 220, 224);
      doc.setFillColor(255, 255, 255);
      doc.rect(marginX, y, contentWidth, card.cardHeight, 'FD');

      let iy = y + 14;
      doc.setFont(FONT_FAMILY, 'bold');
      doc.setFontSize(8.6);
      doc.setTextColor(17, 17, 19);
      doc.text(card.titleLines, marginX + 10, iy);
      iy += card.titleLines.length * 11 + 4;

      doc.setFont(FONT_FAMILY, 'normal');
      doc.setFontSize(8);
      doc.setTextColor(63, 63, 70);
      doc.text(card.obsLines, marginX + 10, iy);
      iy += card.obsLines.length * 10.5 + 4;

      doc.setFont(FONT_FAMILY, 'normal');
      doc.setFontSize(8);
      doc.setTextColor(82, 82, 91);
      doc.text(card.whyLines, marginX + 10, iy);
      iy += card.whyLines.length * 10.5 + 4;

      doc.setFont(FONT_FAMILY, 'bold');
      doc.setFontSize(8);
      doc.setTextColor(154, 114, 9);
      doc.text(card.actLines, marginX + 10, iy);

      y += card.cardHeight + 8;
    }
  }

  // Clean Executive Report Closing Line
  ensureSpace(26);
  y += 6;
  doc.setDrawColor(228, 228, 231);
  doc.setLineWidth(0.5);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 13;
  doc.setFont(FONT_FAMILY, 'italic');
  doc.setFontSize(7.8);
  doc.setTextColor(113, 113, 122);
  doc.text(
    sanitizePdfText(
      `End of Report | GoSolid Transport ${metadata.isLiveConnected ? 'Live Workbook' : 'Demonstration Workbook'} - ${periodLabel} | Unaudited Operating Estimate`
    ),
    marginX,
    y
  );

  // Add repeating page footer with clear separation below bottomLimit (734 pt vs 756 pt)
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(212, 212, 216);
    doc.setLineWidth(0.6);
    doc.line(marginX, pageHeight - 36, pageWidth - marginX, pageHeight - 36);
    doc.setFont(FONT_FAMILY, 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(113, 113, 122);
    doc.text(
      sanitizePdfText(
        `GoSolid Transport | ${metadata.dataMode} | ${metadata.isLiveConnected ? 'Unaudited Live Workbook Report' : 'Unaudited Demonstration Report'}`
      ),
      marginX,
      pageHeight - 23
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 23, {
      align: 'right',
    });
  }

  return doc;
}

export function downloadExecutiveReportPdf(input: ExecutivePdfInput): string {
  const doc = buildExecutiveReportPdf(input);
  const fileName = `gosolid-executive-report-${input.selectedMonth}.pdf`;
  doc.save(fileName);
  return fileName;
}
