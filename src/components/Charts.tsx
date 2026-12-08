import React, { useState } from 'react';
import { RideStatus } from '../types/transport';
import { TrendBucket, formatCurrency } from '../utils/analytics';

interface RideTrendChartProps {
  data: TrendBucket[];
}

export const RideTrendChart: React.FC<RideTrendChartProps> = ({ data }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (data.length === 0 || data.every((d) => d.totalRides === 0)) {
    return (
      <div className="h-56 flex items-center justify-center text-sm text-neutral-500">
        No ride trend records available for this selection.
      </div>
    );
  }

  const maxTotal = Math.max(...data.map((d) => d.totalRides), 1);
  const yCeiling = Math.max(Math.ceil(maxTotal / 5) * 5, 5);

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-4 text-xs text-neutral-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#111113] inline-block" />
            Completed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#C9A227] inline-block" />
            Scheduled
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#B91C1C] inline-block" />
            Cancelled
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-neutral-400 inline-block" />
            No-Show
          </span>
        </div>
        {hoveredIdx !== null && data[hoveredIdx] && (
          <div className="text-xs font-mono-tabular text-neutral-700 bg-neutral-100 px-2.5 py-1 rounded">
            {data[hoveredIdx].shortLabel}: {data[hoveredIdx].completed} completed ·{' '}
            {data[hoveredIdx].scheduled} scheduled · {data[hoveredIdx].cancelled} cancelled ·{' '}
            {data[hoveredIdx].noShow} no-show
          </div>
        )}
      </div>

      <div className="relative h-56 flex items-end gap-3 sm:gap-5 pt-6 pb-8 pl-6 pr-2 border-b border-neutral-200">
        {[0.25, 0.5, 0.75, 1].map((ratio) => {
          const val = Math.round(yCeiling * ratio);
          return (
            <div
              key={ratio}
              style={{ bottom: `${ratio * 100}%` }}
              className="absolute left-0 right-0 border-t border-dashed border-neutral-200/80 pointer-events-none"
            >
              <span className="absolute -top-2.5 left-0 text-[10px] font-mono-tabular text-neutral-400 bg-white pr-1">
                {val}
              </span>
            </div>
          );
        })}

        {data.map((point, idx) => {
          const completedH = (point.completed / yCeiling) * 100;
          const scheduledH = (point.scheduled / yCeiling) * 100;
          const cancelledH = (point.cancelled / yCeiling) * 100;
          const noShowH = (point.noShow / yCeiling) * 100;
          const isHovered = hoveredIdx === idx;

          return (
            <div
              key={point.bucketKey}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="relative flex-1 h-full flex flex-col justify-end items-center group cursor-pointer"
            >
              <div className="w-full max-w-[56px] h-full flex flex-col justify-end items-stretch gap-0.5">
                {point.noShow > 0 && (
                  <div
                    style={{ height: `${Math.max(noShowH, 3)}%` }}
                    className={`w-full bg-neutral-400 rounded-t-xs transition-opacity ${
                      isHovered ? 'opacity-100' : 'opacity-85'
                    }`}
                    title={`No-Show: ${point.noShow}`}
                  />
                )}
                {point.cancelled > 0 && (
                  <div
                    style={{ height: `${Math.max(cancelledH, 3)}%` }}
                    className={`w-full bg-[#B91C1C] transition-opacity ${
                      point.noShow === 0 ? 'rounded-t-xs' : ''
                    } ${isHovered ? 'opacity-100' : 'opacity-85'}`}
                    title={`Cancelled: ${point.cancelled}`}
                  />
                )}
                {point.scheduled > 0 && (
                  <div
                    style={{ height: `${Math.max(scheduledH, 3)}%` }}
                    className={`w-full bg-[#C9A227] transition-opacity ${
                      point.cancelled === 0 && point.noShow === 0 ? 'rounded-t-xs' : ''
                    } ${isHovered ? 'opacity-100' : 'opacity-90'}`}
                    title={`Scheduled: ${point.scheduled}`}
                  />
                )}
                {point.completed > 0 && (
                  <div
                    style={{ height: `${Math.max(completedH, 4)}%` }}
                    className={`w-full bg-[#111113] transition-opacity ${
                      point.cancelled === 0 && point.noShow === 0 && point.scheduled === 0
                        ? 'rounded-t-xs'
                        : ''
                    } ${isHovered ? 'opacity-90' : 'opacity-100'}`}
                    title={`Completed: ${point.completed}`}
                  />
                )}
              </div>

              <div className="absolute -bottom-7 text-center">
                <div className="text-[11px] font-medium text-neutral-700 whitespace-nowrap">
                  {point.shortLabel}
                </div>
              </div>
              <div className="absolute -top-5 text-[11px] font-mono-tabular font-medium text-neutral-600">
                {point.totalRides}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface RevenueExpenseChartProps {
  data: TrendBucket[];
}

export const RevenueExpenseChart: React.FC<RevenueExpenseChartProps> = ({ data }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (data.length === 0 || data.every((d) => d.revenue === 0 && d.expenses === 0)) {
    return (
      <div className="h-56 flex items-center justify-center text-sm text-neutral-500">
        No financial trend records available for this selection.
      </div>
    );
  }

  const maxVal = Math.max(...data.flatMap((d) => [d.revenue, d.expenses]), 500);
  const ceiling = Math.ceil(maxVal / 500) * 500;

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-5 text-xs text-neutral-600">
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-3 rounded-xs bg-[#C9A227] inline-block" />
            Completed Revenue
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-3 rounded-xs bg-[#111113] inline-block" />
            Recorded Expenses
          </span>
        </div>
        {hoveredIdx !== null && data[hoveredIdx] && (
          <div className="text-xs font-mono-tabular text-neutral-700 bg-neutral-100 px-2.5 py-1 rounded">
            {data[hoveredIdx].shortLabel}: Rev {formatCurrency(data[hoveredIdx].revenue)} · Exp{' '}
            {formatCurrency(data[hoveredIdx].expenses)} · Est. Profit{' '}
            {formatCurrency(data[hoveredIdx].estimatedProfit)}
          </div>
        )}
      </div>

      <div className="relative h-56 flex items-end gap-3 sm:gap-5 pt-6 pb-8 pl-12 pr-2 border-b border-neutral-200">
        {[0.25, 0.5, 0.75, 1].map((ratio) => {
          const val = Math.round(ceiling * ratio);
          return (
            <div
              key={ratio}
              style={{ bottom: `${ratio * 100}%` }}
              className="absolute left-0 right-0 border-t border-dashed border-neutral-200/80 pointer-events-none"
            >
              <span className="absolute -top-2.5 left-0 text-[10px] font-mono-tabular text-neutral-400 bg-white pr-1">
                {formatCurrency(val)}
              </span>
            </div>
          );
        })}

        {data.map((point, idx) => {
          const revH = (point.revenue / ceiling) * 100;
          const expH = (point.expenses / ceiling) * 100;
          const isHovered = hoveredIdx === idx;

          return (
            <div
              key={point.bucketKey}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="relative flex-1 h-full flex items-end justify-center gap-1.5 cursor-pointer"
            >
              <div
                style={{ height: `${point.revenue > 0 ? Math.max(revH, 3) : 0}%` }}
                className={`w-5 sm:w-7 bg-[#C9A227] rounded-t-xs transition-transform duration-150 ${
                  isHovered ? 'scale-y-[1.02]' : ''
                }`}
                title={`Completed Revenue: ${formatCurrency(point.revenue)}`}
              />
              <div
                style={{ height: `${point.expenses > 0 ? Math.max(expH, 3) : 0}%` }}
                className={`w-5 sm:w-7 bg-[#111113] rounded-t-xs transition-transform duration-150 ${
                  isHovered ? 'scale-y-[1.02]' : ''
                }`}
                title={`Recorded Expenses: ${formatCurrency(point.expenses)}`}
              />
              <div className="absolute -bottom-7 text-[11px] font-medium text-neutral-700 whitespace-nowrap">
                {point.shortLabel}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface StatusBreakdownChartProps {
  breakdown: { status: RideStatus; count: number; pct: number }[];
  total: number;
}

const STATUS_STYLE_MAP: Record<RideStatus, { bar: string; text: string }> = {
  Completed: { bar: 'bg-[#111113]', text: 'text-[#15803D]' },
  Scheduled: { bar: 'bg-[#C9A227]', text: 'text-[#9A7209]' },
  Cancelled: { bar: 'bg-[#B91C1C]', text: 'text-[#B91C1C]' },
  'No-Show': { bar: 'bg-neutral-400', text: 'text-neutral-700' },
};

export const StatusBreakdownChart: React.FC<StatusBreakdownChartProps> = ({ breakdown, total }) => {
  return (
    <div className="space-y-5">
      <div>
        <div className="flex items-baseline justify-between mb-2">
          <span className="text-xs font-medium text-neutral-500">Booking Outcome Distribution</span>
          <span className="text-xs font-mono-tabular text-neutral-700">{total} total bookings</span>
        </div>
        <div className="w-full h-3.5 bg-neutral-100 rounded-xs overflow-hidden flex">
          {breakdown.map(
            (item) =>
              item.count > 0 && (
                <div
                  key={item.status}
                  style={{ width: `${item.pct}%` }}
                  className={`${STATUS_STYLE_MAP[item.status].bar} h-full border-r border-white last:border-r-0`}
                  title={`${item.status}: ${item.count} (${item.pct.toFixed(1)}%)`}
                />
              )
          )}
        </div>
      </div>

      <div className="divide-y divide-neutral-100">
        {breakdown.map((item) => (
          <div key={item.status} className="py-2.5 flex items-center justify-between gap-4 text-sm">
            <div className="flex items-center gap-2.5">
              <span className={`w-2.5 h-2.5 rounded-xs ${STATUS_STYLE_MAP[item.status].bar}`} />
              <span className="font-medium text-neutral-800">{item.status}</span>
            </div>
            <div className="flex items-center gap-4 font-mono-tabular">
              <span className="text-neutral-900 font-semibold">{item.count}</span>
              <span className="text-xs text-neutral-500 w-12 text-right">
                {item.pct.toFixed(1)}%
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

interface RankedLocationItem {
  label: string;
  count: number;
  subValue?: string;
}

export const RankedHorizontalBars: React.FC<{
  items: RankedLocationItem[];
  barColor?: string;
  unitLabel?: string;
}> = ({ items, barColor = 'bg-[#C9A227]', unitLabel = 'rides' }) => {
  const maxCount = Math.max(...items.map((i) => i.count), 1);

  if (items.length === 0) {
    return <div className="text-sm text-neutral-500 py-6">No records available for this selection.</div>;
  }

  return (
    <div className="space-y-3.5">
      {items.map((item) => {
        const widthPct = (item.count / maxCount) * 100;
        return (
          <div key={item.label} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium text-neutral-800 truncate">{item.label}</span>
              <span className="font-mono-tabular text-xs text-neutral-600 shrink-0">
                <strong className="text-neutral-900 font-semibold">{item.count}</strong> {unitLabel}
                {item.subValue ? ` · ${item.subValue}` : ''}
              </span>
            </div>
            <div className="w-full h-2 bg-neutral-100 rounded-xs overflow-hidden">
              <div
                style={{ width: `${Math.max(widthPct, 4)}%` }}
                className={`h-full ${barColor} rounded-xs`}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};
