import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Search, Users, X } from 'lucide-react';
import { validateWorkbookData } from '../services/dataProvider';
import {
  DataSourceMetadata,
  NavigationTarget,
  Ride,
  RideStatus,
  ServiceType,
  WorkbookDataset,
} from '../types/transport';
import {
  buildMonthOptions,
  computeChauffeurPerformance,
  formatCurrency,
  formatMonthLabel,
  getRideChargedFare,
  hasSeparateFareBreakdown,
} from '../utils/analytics';
import { DemoNoticeBanner } from './DemoNoticeBanner';

type RideStatusFilter = 'All' | RideStatus | 'Cancelled & No-Show';

interface RideManagementViewProps {
  workbook: WorkbookDataset;
  selectedMonth: string;
  metadata: DataSourceMetadata;
  onUpdateRideStatus: (
    rideId: string,
    newStatus: RideStatus,
    cancellationReason?: string
  ) => void;
  focusTarget?: NavigationTarget | null;
  onDismissFocus?: () => void;
}

const STATUS_FILTERS: RideStatusFilter[] = [
  'All',
  'Completed',
  'Scheduled',
  'Cancelled',
  'No-Show',
  'Cancelled & No-Show',
];

const SERVICE_FILTERS: ('All' | ServiceType)[] = [
  'All',
  'Airport Transfer',
  'Corporate Chauffeur',
  'Point-to-Point Private',
  'Hourly Charter',
];

export const RideManagementView: React.FC<RideManagementViewProps> = ({
  workbook,
  selectedMonth,
  metadata,
  onUpdateRideStatus,
  focusTarget,
  onDismissFocus,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<RideStatusFilter>('All');
  const [serviceFilter, setServiceFilter] = useState<'All' | ServiceType>('All');
  const [driverFilter, setDriverFilter] = useState<string>('All');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [sortField, setSortField] = useState<'rideDate' | 'bookingDate' | 'fare'>('rideDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [showChauffeurPanel, setShowChauffeurPanel] = useState(false);

  useEffect(() => {
    if (!focusTarget || focusTarget.section !== 'rides') return;
    setStatusFilter(focusTarget.rideStatusFilter || 'All');
    setServiceFilter(focusTarget.rideServiceFilter || 'All');
    setSearchQuery(focusTarget.rideSearchQuery || '');
    setDriverFilter('All');
    setDateFrom('');
    setDateTo('');
  }, [focusTarget]);

  const [selectedRideId, setSelectedRideId] = useState<string | null>(null);
  const [draftStatus, setDraftStatus] = useState<RideStatus>('Completed');
  const [draftReason, setDraftReason] = useState('');
  const [statusEditError, setStatusEditError] = useState<string | null>(null);
  const [statusSavedMsg, setStatusSavedMsg] = useState<string | null>(null);

  const selectedRide = useMemo(
    () => workbook.rides.find((r) => r.rideId === selectedRideId) || null,
    [workbook.rides, selectedRideId]
  );

  const openRideDrawer = (ride: Ride) => {
    setSelectedRideId(ride.rideId);
    setDraftStatus(ride.status);
    setDraftReason(ride.cancellationReason || '');
    setStatusEditError(null);
    setStatusSavedMsg(null);
  };

  const monthScopedRides = useMemo(
    () =>
      workbook.rides.filter((r) =>
        selectedMonth === 'all' ? true : r.monthKey === selectedMonth
      ),
    [workbook.rides, selectedMonth]
  );

  const monthScopedFeedback = useMemo(
    () =>
      workbook.feedback.filter((f) =>
        selectedMonth === 'all' ? true : f.monthKey === selectedMonth
      ),
    [workbook.feedback, selectedMonth]
  );

  const chauffeurPerformance = useMemo(
    () => computeChauffeurPerformance(workbook.drivers, monthScopedRides, monthScopedFeedback),
    [workbook.drivers, monthScopedRides, monthScopedFeedback]
  );

  const rideQualityIssues = useMemo(() => {
    const report = validateWorkbookData(workbook);
    return report.issues.filter((i) => i.entity === 'Rides');
  }, [workbook]);

  const filteredRides = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return monthScopedRides
      .filter((r) => {
        if (statusFilter === 'All') return true;
        if (statusFilter === 'Cancelled & No-Show') {
          return r.status === 'Cancelled' || r.status === 'No-Show';
        }
        return r.status === statusFilter;
      })
      .filter((r) => (serviceFilter === 'All' ? true : r.serviceType === serviceFilter))
      .filter((r) => (driverFilter === 'All' ? true : r.driverId === driverFilter))
      .filter((r) => (dateFrom ? r.rideDate >= dateFrom : true))
      .filter((r) => (dateTo ? r.rideDate <= dateTo : true))
      .filter((r) => {
        if (!q) return true;
        return (
          r.rideId.toLowerCase().includes(q) ||
          r.customerName.toLowerCase().includes(q) ||
          r.pickupLocation.toLowerCase().includes(q) ||
          r.destinationLocation.toLowerCase().includes(q) ||
          r.driverName.toLowerCase().includes(q) ||
          r.vehicle.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        let cmp = 0;
        if (sortField === 'fare') {
          cmp = getRideChargedFare(a) - getRideChargedFare(b);
        } else if (sortField === 'bookingDate') {
          cmp = a.bookingDate.localeCompare(b.bookingDate);
        } else {
          cmp = a.rideDate.localeCompare(b.rideDate);
        }
        return sortDir === 'asc' ? cmp : -cmp;
      });
  }, [
    monthScopedRides,
    statusFilter,
    serviceFilter,
    driverFilter,
    dateFrom,
    dateTo,
    searchQuery,
    sortField,
    sortDir,
  ]);

  const toggleSort = (field: 'rideDate' | 'bookingDate' | 'fare') => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  };

  const handleExportCsv = () => {
    const hasSeparateFields = hasSeparateFareBreakdown(filteredRides);
    const usesBookingOnly = Boolean(metadata.usesBookingDateAsPeriod);
    const headers =
      usesBookingOnly || hasSeparateFields
        ? [
            'Ride ID',
            'Booking Date',
            usesBookingOnly ? 'Booking Time' : 'Ride Date',
            'Customer ID',
            'Customer',
            'Pickup',
            'Destination',
            'Service Type',
            'Driver ID',
            'Driver',
            'Vehicle',
            'Ride Status',
            'Payment Method',
            'Base Fare (USD)',
            'Tip (USD - Separate)',
            'Total Charged (USD)',
            'Recognized Revenue (USD)',
            'Cancellation / No-Show Reason',
          ]
        : [
            'Ride ID',
            'Booking Date',
            'Ride Date',
            'Pickup Time',
            'Customer ID',
            'Customer',
            'Pickup',
            'Destination',
            'Service Type',
            'Driver ID',
            'Driver',
            'Vehicle',
            'Ride Status',
            'Fare (USD)',
            'Recognized Revenue (USD)',
            'Cancellation / No-Show Reason',
          ];
    const escapeCsv = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
    const rows = filteredRides.map((r) =>
      (usesBookingOnly || hasSeparateFields
        ? [
            r.rideId,
            r.bookingDate,
            usesBookingOnly ? r.pickupTime : r.rideDate,
            r.customerId,
            r.customerName,
            r.pickupLocation,
            r.destinationLocation,
            r.serviceType,
            r.driverId,
            r.driverName,
            r.vehicle,
            r.status,
            r.paymentMethod || '',
            r.fare,
            r.tipUsd ?? '',
            r.totalChargedUsd ?? '',
            r.status === 'Completed' ? getRideChargedFare(r) : 0,
            r.cancellationReason || '',
          ]
        : [
            r.rideId,
            r.bookingDate,
            r.rideDate,
            r.pickupTime,
            r.customerId,
            r.customerName,
            r.pickupLocation,
            r.destinationLocation,
            r.serviceType,
            r.driverId,
            r.driverName,
            r.vehicle,
            r.status,
            r.fare,
            r.status === 'Completed' ? getRideChargedFare(r) : 0,
            r.cancellationReason || '',
          ]
      )
        .map(escapeCsv)
        .join(',')
    );
    const csvContent = [headers.map(escapeCsv).join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = statusFilter.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    a.download = `gosolid-rides-${selectedMonth}-${slug}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('All');
    setServiceFilter('All');
    setDriverFilter('All');
    setDateFrom('');
    setDateTo('');
  };

  const handleSaveStatusUpdate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRide) return;
    if (
      (draftStatus === 'Cancelled' || draftStatus === 'No-Show') &&
      !draftReason.trim()
    ) {
      setStatusEditError(
        `Please enter a reason when marking a ride as ${draftStatus}.`
      );
      return;
    }
    setStatusEditError(null);
    onUpdateRideStatus(
      selectedRide.rideId,
      draftStatus,
      draftStatus === 'Cancelled' || draftStatus === 'No-Show'
        ? draftReason.trim()
        : undefined
    );
    setStatusSavedMsg(
      `Updated ${selectedRide.rideId} to ${draftStatus}. KPIs, revenue, and reports have been recalculated.`
    );
  };

  const selectedRideFeedback = useMemo(() => {
    if (!selectedRide) return null;
    return workbook.feedback.find((f) => f.rideId === selectedRide.rideId) || null;
  }, [selectedRide, workbook.feedback]);

  const selectedRideCustomer = useMemo(() => {
    if (!selectedRide) return null;
    return workbook.customers.find((c) => c.customerId === selectedRide.customerId) || null;
  }, [selectedRide, workbook.customers]);

  const selectedRideDriver = useMemo(() => {
    if (!selectedRide) return null;
    return workbook.drivers.find((d) => d.driverId === selectedRide.driverId) || null;
  }, [selectedRide, workbook.drivers]);

  const getStatusTextClass = (status: RideStatus) => {
    switch (status) {
      case 'Completed':
        return 'text-[#15803D] font-semibold';
      case 'Scheduled':
        return 'text-[#9A7209] font-semibold';
      case 'Cancelled':
        return 'text-[#B91C1C] font-semibold';
      case 'No-Show':
        return 'text-neutral-700 font-semibold';
    }
  };

  const completedCount = filteredRides.filter((r) => r.status === 'Completed').length;
  const scheduledCount = filteredRides.filter((r) => r.status === 'Scheduled').length;
  const cancelledCount = filteredRides.filter((r) => r.status === 'Cancelled').length;
  const noShowCount = filteredRides.filter((r) => r.status === 'No-Show').length;
  const showSeparateFinancialCols = useMemo(
    () => hasSeparateFareBreakdown(workbook.rides),
    [workbook.rides]
  );

  const completedRidesFiltered = filteredRides.filter((r) => r.status === 'Completed');
  const totalCompletedRevenue = completedRidesFiltered.reduce(
    (sum, r) => sum + getRideChargedFare(r),
    0
  );
  const totalCompletedBaseFare = completedRidesFiltered.reduce(
    (sum, r) => sum + (Number.isFinite(r.fare) ? r.fare : 0),
    0
  );
  const totalCompletedTips = completedRidesFiltered.reduce(
    (sum, r) => sum + (r.tipUsd !== undefined && Number.isFinite(r.tipUsd) ? r.tipUsd : 0),
    0
  );

  const selectedPeriodLabel = useMemo(
    () => formatMonthLabel(selectedMonth, buildMonthOptions(workbook, metadata), metadata),
    [selectedMonth, workbook, metadata]
  );

  return (
    <div className="space-y-5">
      <DemoNoticeBanner
        metadata={metadata}
        extraNote={
          metadata.isLiveConnected
            ? `${metadata.dataMode} · ${selectedPeriodLabel}. Only Completed rides contribute to completed-ride revenue (${metadata.usesBookingDateAsPeriod ? 'grouped by Booking_Date & Booking_Time; ' : ''}Total_Charged_USD treated as ride fare charged excluding separately collected Tip_USD). Click any row to inspect structured trip details.`
            : `${metadata.dataMode} · ${selectedPeriodLabel}. Only Completed rides contribute to completed-ride revenue. Click any row to inspect structured trip records or test validated ride-status updates across the platform.`
        }
      />

      {/* Data Quality Check Strip */}
      <div className="bg-white border border-neutral-200/90 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          {rideQualityIssues.length === 0 ? (
            <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-[#B91C1C] shrink-0" />
          )}
          <span className="font-semibold text-neutral-900">Ride Data Quality Check:</span>
          <span className="text-neutral-600">
            {rideQualityIssues.length === 0
              ? `All ${workbook.rides.length} ride records passed validation (0 duplicate IDs, 0 missing drivers/dates, 0 invalid fares).`
              : `${rideQualityIssues.length} validation issue(s) flagged in active Rides ledger.`}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowChauffeurPanel((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#F7F6F2] border border-neutral-200 text-[#111113] rounded-md hover:border-neutral-400 transition-colors cursor-pointer"
        >
          <Users className="w-3.5 h-3.5 text-[#9A7209]" />
          {showChauffeurPanel ? 'Hide Chauffeur Performance' : 'Inspect Chauffeur Performance'}
        </button>
      </div>

      {/* Collapsible Chauffeur-Level Performance Inspection */}
      {showChauffeurPanel && (
        <section className="bg-white border border-neutral-200/90 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-neutral-200 flex items-baseline justify-between gap-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#111113]">
                Chauffeur-Level Performance ({selectedPeriodLabel})
              </h2>
              <p className="text-xs text-neutral-500">
                Click any chauffeur row to filter the ride ledger below
              </p>
            </div>
            {driverFilter !== 'All' && (
              <button
                type="button"
                onClick={() => setDriverFilter('All')}
                className="text-xs font-medium text-[#9A7209] hover:text-[#111113] cursor-pointer"
              >
                Show all chauffeurs
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600 font-semibold">
                  <th className="py-2.5 px-4">Chauffeur</th>
                  <th className="py-2.5 px-4">Primary Vehicle</th>
                  <th className="py-2.5 px-3 text-right">Bookings</th>
                  <th className="py-2.5 px-3 text-right">Completed</th>
                  <th className="py-2.5 px-3 text-right">Cancelled</th>
                  <th className="py-2.5 px-3 text-right">No-Show</th>
                  <th className="py-2.5 px-4 text-right">Completed Revenue</th>
                  <th className="py-2.5 px-4 text-right">Avg Rating</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {chauffeurPerformance.map((row) => (
                  <tr
                    key={row.driverId}
                    onClick={() =>
                      setDriverFilter((prev) => (prev === row.driverId ? 'All' : row.driverId))
                    }
                    className={`hover:bg-[#F7F6F2] cursor-pointer ${
                      driverFilter === row.driverId ? 'bg-[#C9A227]/10' : ''
                    }`}
                  >
                    <td className="py-2.5 px-4 font-semibold text-neutral-900">
                      {row.driverName}{' '}
                      <span className="font-mono-tabular font-normal text-neutral-500">
                        ({row.driverId})
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-neutral-600">{row.primaryVehicle}</td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular">{row.totalBookings}</td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-[#15803D]">
                      {row.completedRides}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular text-[#B91C1C]">
                      {row.cancelledCount}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular text-neutral-600">
                      {row.noShowCount}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold text-[#111113]">
                      {formatCurrency(row.completedRevenue)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular text-neutral-700">
                      {row.avgOverallRating !== null
                        ? `${row.avgOverallRating.toFixed(2)} (${row.feedbackCount})`
                        : 'No feedback'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Search & Filter Toolbar */}
      <div
        id="ride-ledger-section"
        className={`scroll-mt-24 bg-white rounded-lg p-4 space-y-4 ${
          focusTarget?.anchorId === 'ride-ledger-section'
            ? 'border-2 border-[#C9A227] ring-2 ring-[#C9A227]/20'
            : 'border border-neutral-200/90'
        }`}
      >
        {focusTarget?.section === 'rides' && focusTarget?.focusBanner && (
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
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Ride ID, customer, pickup, destination, driver, vehicle..."
              aria-label="Search rides"
              className="w-full pl-9 pr-8 py-2 text-sm bg-[#F7F6F2] border border-neutral-200 rounded-md focus:outline-none focus:border-[#111113]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 text-xs text-neutral-600">
              <span>From</span>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                aria-label="Filter ride date from"
                className="px-2.5 py-1.5 text-xs bg-[#F7F6F2] border border-neutral-200 rounded-md font-mono-tabular focus:outline-none focus:border-[#111113]"
              />
              <span>To</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label="Filter ride date to"
                className="px-2.5 py-1.5 text-xs bg-[#F7F6F2] border border-neutral-200 rounded-md font-mono-tabular focus:outline-none focus:border-[#111113]"
              />
            </div>

            <select
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value as 'All' | ServiceType)}
              aria-label="Filter by service type"
              className="px-3 py-2 text-xs font-medium bg-[#F7F6F2] border border-neutral-200 rounded-md text-neutral-800 focus:outline-none focus:border-[#111113]"
            >
              {SERVICE_FILTERS.map((s) => (
                <option key={s} value={s}>
                  {s === 'All' ? 'All Service Types' : s}
                </option>
              ))}
            </select>

            <select
              value={driverFilter}
              onChange={(e) => setDriverFilter(e.target.value)}
              aria-label="Filter by driver"
              className="px-3 py-2 text-xs font-medium bg-[#F7F6F2] border border-neutral-200 rounded-md text-neutral-800 focus:outline-none focus:border-[#111113]"
            >
              <option value="All">All Chauffeurs</option>
              {workbook.drivers.map((d) => (
                <option key={d.driverId} value={d.driverId}>
                  {d.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#111113] text-white rounded-md hover:bg-neutral-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#E2BE4E]" />
              Export Filtered CSV
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-neutral-100">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-neutral-100 rounded-md">
            {STATUS_FILTERS.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  statusFilter === st
                    ? 'bg-[#111113] text-white'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <div className="text-xs font-mono-tabular text-neutral-600">
            Showing <strong className="text-neutral-900">{filteredRides.length}</strong> rides (
            {completedCount} completed · {scheduledCount} scheduled · {cancelledCount} cancelled ·{' '}
            {noShowCount} no-show) · Completed revenue:{' '}
            <strong className="text-neutral-900">{formatCurrency(totalCompletedRevenue)}</strong>
            {showSeparateFinancialCols && (
              <>
                {' '}
                (Base fare {formatCurrency(totalCompletedBaseFare)} · Tips{' '}
                {formatCurrency(totalCompletedTips)} sep.)
              </>
            )}
          </div>
        </div>
      </div>

      {/* Rides Table */}
      <div className="bg-white border border-neutral-200/90 rounded-lg overflow-hidden">
        {filteredRides.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-3">
            <div className="text-sm font-medium text-neutral-900">
              No {metadata.isLiveConnected ? 'synced' : 'demonstration'} rides match the current
              search or filters.
            </div>
            <p className="text-xs text-neutral-500">
              Try clearing your search term, date range, or resetting the status, driver, or month filter.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="px-4 py-2 text-xs font-semibold bg-[#111113] text-white rounded-md hover:bg-neutral-800 transition-colors cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#111113] text-white text-xs font-medium">
                  <th className="py-3 px-4 whitespace-nowrap">Ride ID</th>
                  <th className="py-3 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('bookingDate')}
                      className="inline-flex items-center gap-1 hover:text-[#E2BE4E] cursor-pointer"
                    >
                      Booking Date
                      {sortField === 'bookingDate' ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}
                    </button>
                  </th>
                  <th className="py-3 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('rideDate')}
                      className="inline-flex items-center gap-1 hover:text-[#E2BE4E] cursor-pointer"
                    >
                      {metadata.usesBookingDateAsPeriod ? 'Booking Time' : 'Service Date'}
                      {sortField === 'rideDate' ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}
                    </button>
                  </th>
                  <th className="py-3 px-4 whitespace-nowrap">Customer</th>
                  <th className="py-3 px-4 whitespace-nowrap">Pickup</th>
                  <th className="py-3 px-4 whitespace-nowrap">Destination</th>
                  <th className="py-3 px-4 whitespace-nowrap">Driver</th>
                  <th className="py-3 px-4 whitespace-nowrap">Vehicle</th>
                  <th className="py-3 px-4 whitespace-nowrap">Ride Status</th>
                  {showSeparateFinancialCols && (
                    <>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Base Fare</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Tip (Sep.)</th>
                    </>
                  )}
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('fare')}
                      className="inline-flex items-center gap-1 hover:text-[#E2BE4E] cursor-pointer"
                    >
                      {showSeparateFinancialCols ? 'Total Charged' : 'Fare'}
                      {sortField === 'fare' ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-xs">
                {filteredRides.map((ride) => (
                  <tr
                    key={ride.rideId}
                    onClick={() => openRideDrawer(ride)}
                    className="hover:bg-[#F7F6F2] transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-4 font-mono-tabular font-semibold text-[#111113] whitespace-nowrap">
                      {ride.rideId}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-neutral-500 whitespace-nowrap">
                      {ride.bookingDate}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-neutral-700 whitespace-nowrap">
                      {metadata.usesBookingDateAsPeriod
                        ? `${ride.pickupTime} ET`
                        : `${ride.rideDate} · ${ride.pickupTime}`}
                    </td>
                    <td className="py-3 px-4 font-medium text-neutral-900 max-w-[190px] truncate">
                      {ride.customerName}
                    </td>
                    <td className="py-3 px-4 text-neutral-700 max-w-[180px] truncate">
                      {ride.pickupLocation}
                    </td>
                    <td className="py-3 px-4 text-neutral-700 max-w-[180px] truncate">
                      {ride.destinationLocation}
                    </td>
                    <td className="py-3 px-4 text-neutral-800 whitespace-nowrap">
                      {ride.driverName}
                    </td>
                    <td className="py-3 px-4 text-neutral-600 whitespace-nowrap">
                      {ride.vehicle}
                    </td>
                    <td className={`py-3 px-4 whitespace-nowrap ${getStatusTextClass(ride.status)}`}>
                      {ride.status}
                    </td>
                    {showSeparateFinancialCols && (
                      <>
                        <td className="py-3 px-4 text-right font-mono-tabular text-neutral-700 whitespace-nowrap">
                          {formatCurrency(ride.fare)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-neutral-600 whitespace-nowrap">
                          {ride.tipUsd !== undefined ? formatCurrency(ride.tipUsd) : '—'}
                        </td>
                      </>
                    )}
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#111113] whitespace-nowrap">
                      {formatCurrency(getRideChargedFare(ride))}
                      {ride.status !== 'Completed' && (
                        <span className="block text-[10px] font-normal text-neutral-400">
                          Not in rev
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Structured Ride Detail & Validated Status Editor Slide-Over */}
      {selectedRide && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex justify-end"
          onClick={() => setSelectedRideId(null)}
        >
          <div
            className="w-full max-w-lg bg-white h-full overflow-y-auto border-l border-neutral-200 p-6 flex flex-col justify-between"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-neutral-200">
                <div>
                  <div className="text-xs text-neutral-500">
                    Structured Ride Record · {metadata.dataMode}
                  </div>
                  <h3 className="font-display text-xl font-bold text-[#111113] font-mono-tabular mt-0.5">
                    {selectedRide.rideId}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedRideId(null)}
                  aria-label="Close ride detail"
                  className="p-2 text-neutral-500 hover:text-neutral-900 rounded-md hover:bg-neutral-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="text-neutral-500">Current Ride Status</div>
                  <div className={`mt-1 text-sm ${getStatusTextClass(selectedRide.status)}`}>
                    {selectedRide.status}
                  </div>
                </div>
                <div>
                  <div className="text-neutral-500">
                    {selectedRide.totalChargedUsd !== undefined
                      ? 'Total Charged (Ride Revenue)'
                      : 'Fare & Revenue Rule'}
                  </div>
                  <div className="mt-1 text-sm font-mono-tabular font-bold text-[#111113]">
                    {formatCurrency(getRideChargedFare(selectedRide))}
                  </div>
                  <div className="text-[11px] text-neutral-500">
                    {selectedRide.status === 'Completed'
                      ? 'Included in completed-ride revenue (tips excluded)'
                      : 'Excluded from completed-ride revenue'}
                  </div>
                </div>
                <div>
                  <div className="text-neutral-500">Booking Date</div>
                  <div className="mt-1 font-mono-tabular text-neutral-900">
                    {selectedRide.bookingDate}
                  </div>
                </div>
                <div>
                  <div className="text-neutral-500">
                    {metadata.usesBookingDateAsPeriod && !selectedRide.hasSeparateRideDate
                      ? 'Booking Time'
                      : 'Service Date & Time'}
                  </div>
                  <div className="mt-1 font-mono-tabular text-neutral-900">
                    {metadata.usesBookingDateAsPeriod && !selectedRide.hasSeparateRideDate
                      ? `${selectedRide.pickupTime} ET`
                      : `${selectedRide.rideDate} at ${selectedRide.pickupTime} ET`}
                  </div>
                </div>
                {(selectedRide.tipUsd !== undefined ||
                  selectedRide.totalChargedUsd !== undefined ||
                  selectedRide.paymentMethod) && (
                  <>
                    <div>
                      <div className="text-neutral-500">
                        Base Fare (Fare_USD) / Separate Tip (Tip_USD)
                      </div>
                      <div className="mt-1 font-mono-tabular text-neutral-900">
                        Base: ${selectedRide.fare.toFixed(2)} · Tip:{' '}
                        {selectedRide.tipUsd !== undefined
                          ? `$${selectedRide.tipUsd.toFixed(2)}`
                          : '—'}{' '}
                        · Charged:{' '}
                        {selectedRide.totalChargedUsd !== undefined
                          ? `$${selectedRide.totalChargedUsd.toFixed(2)}`
                          : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-neutral-500">Payment Method</div>
                      <div className="mt-1 font-mono-tabular text-neutral-900">
                        {selectedRide.paymentMethod || '—'}
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="pt-4 border-t border-neutral-200 space-y-2 text-xs">
                <div className="font-semibold text-neutral-900">Route &amp; Service Details</div>
                <div>
                  <span className="text-neutral-500">Pickup:</span>{' '}
                  <span className="text-neutral-900 font-medium">{selectedRide.pickupLocation}</span>
                </div>
                <div>
                  <span className="text-neutral-500">Destination:</span>{' '}
                  <span className="text-neutral-900 font-medium">
                    {selectedRide.destinationLocation}
                  </span>
                </div>
                <div className="text-neutral-600 font-mono-tabular">
                  {selectedRide.serviceType}
                  {selectedRide.distanceMiles > 0 ? ` · ${selectedRide.distanceMiles} est. miles` : ''} · Follow-Up:{' '}
                  {selectedRide.followUpSent === 'Yes' ? 'Yes' : 'Pending / Blank'}
                </div>
              </div>

              <div className="pt-4 border-t border-neutral-200 space-y-2 text-xs">
                <div className="font-semibold text-neutral-900">
                  Linked Customer, Chauffeur &amp; Vehicle
                </div>
                <div>
                  <span className="text-neutral-500">Customer:</span>{' '}
                  <span className="text-neutral-900 font-medium">
                    {selectedRide.customerName}
                  </span>{' '}
                  <span className="font-mono-tabular text-neutral-500">
                    ({selectedRide.customerId})
                  </span>
                  {selectedRideCustomer &&
                    (selectedRideCustomer.accountType &&
                    selectedRideCustomer.accountType !== 'Unspecified'
                      ? ` · ${selectedRideCustomer.accountType}`
                      : '')}
                  {selectedRideCustomer?.homeCity ? ` · ${selectedRideCustomer.homeCity}` : ''}
                  {(selectedRide.customerEmail || selectedRideCustomer?.email) && (
                    <span className="block text-[11px] font-mono-tabular text-neutral-500 mt-0.5">
                      {selectedRide.customerEmail || selectedRideCustomer?.email}
                      {selectedRide.customerPhone || selectedRideCustomer?.phone
                        ? ` · ${selectedRide.customerPhone || selectedRideCustomer?.phone}`
                        : ''}
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-neutral-500">Chauffeur:</span>{' '}
                  <span className="text-neutral-900 font-medium">{selectedRide.driverName}</span>{' '}
                  <span className="font-mono-tabular text-neutral-500">
                    ({selectedRide.driverId})
                  </span>
                  {selectedRideDriver?.licenseTier && (
                    <span className="text-neutral-500">
                      {' '}
                      · {selectedRideDriver.licenseTier}
                      {selectedRideDriver.status ? ` · ${selectedRideDriver.status}` : ''}
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-neutral-500">Vehicle:</span>{' '}
                  <span className="text-neutral-900 font-medium">{selectedRide.vehicle}</span>
                  {selectedRide.vehiclePlate && (
                    <span className="font-mono-tabular text-neutral-500">
                      {' '}
                      · Plate {selectedRide.vehiclePlate}
                    </span>
                  )}
                </div>
              </div>

              {selectedRide.cancellationReason && (
                <div className="pt-4 border-t border-neutral-200 text-xs">
                  <div className="font-semibold text-[#B91C1C]">Cancellation / No-Show Note</div>
                  <p className="mt-1 text-neutral-700 leading-relaxed">
                    {selectedRide.cancellationReason}
                  </p>
                </div>
              )}

              {selectedRideFeedback && (
                <div className="pt-4 border-t border-neutral-200 space-y-1.5 text-xs">
                  <div className="font-semibold text-neutral-900">
                    Linked Customer Feedback ({selectedRideFeedback.feedbackId})
                  </div>
                  <div className="font-mono-tabular text-neutral-700">
                    Overall {selectedRideFeedback.overallRating}/5 · Punctuality{' '}
                    {selectedRideFeedback.punctualityRating}/5 · Vehicle{' '}
                    {selectedRideFeedback.vehicleConditionRating}/5 · Professionalism{' '}
                    {selectedRideFeedback.driverProfessionalismRating}/5 ·{' '}
                    {selectedRideFeedback.wouldRecommend ? 'Recommends' : 'Does Not Recommend'}
                  </div>
                  <p className="text-neutral-700 italic leading-relaxed">
                    &ldquo;{selectedRideFeedback.comment}&rdquo;
                  </p>
                </div>
              )}

              {/* Validated Status Editor */}
              <form
                onSubmit={handleSaveStatusUpdate}
                className="pt-4 border-t border-neutral-200 space-y-3 bg-[#F7F6F2] p-4 rounded-md"
              >
                <div className="text-xs font-semibold text-[#111113]">
                  Update Ride Status (Local Session Simulation)
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(['Completed', 'Scheduled', 'Cancelled', 'No-Show'] as RideStatus[]).map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => {
                          setDraftStatus(st);
                          setStatusEditError(null);
                        }}
                        className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors cursor-pointer ${
                          draftStatus === st
                            ? 'bg-[#111113] text-white border-[#111113]'
                            : 'bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400'
                        }`}
                      >
                        {st}
                      </button>
                    )
                  )}
                </div>

                {(draftStatus === 'Cancelled' || draftStatus === 'No-Show') && (
                  <div>
                    <label
                      htmlFor="ride-cancel-reason"
                      className="block text-[11px] font-medium text-neutral-700 mb-1"
                    >
                      Required Cancellation / No-Show Reason
                    </label>
                    <input
                      id="ride-cancel-reason"
                      type="text"
                      value={draftReason}
                      onChange={(e) => setDraftReason(e.target.value)}
                      placeholder="Enter verified reason..."
                      className="w-full px-3 py-1.5 text-xs bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#111113]"
                    />
                  </div>
                )}

                {statusEditError && (
                  <p className="text-xs text-[#B91C1C] font-medium">{statusEditError}</p>
                )}
                {statusSavedMsg && (
                  <p className="text-xs text-[#15803D] font-medium">{statusSavedMsg}</p>
                )}

                <button
                  type="submit"
                  className="w-full py-2 text-xs font-semibold bg-[#C9A227] text-[#111113] rounded hover:bg-[#b8921f] transition-colors cursor-pointer"
                >
                  Apply Validated Status Change
                </button>
              </form>
            </div>

            <div className="pt-5 border-t border-neutral-200 mt-5">
              <button
                type="button"
                onClick={() => setSelectedRideId(null)}
                className="w-full py-2.5 text-xs font-semibold bg-[#111113] text-white rounded-md hover:bg-neutral-800 transition-colors cursor-pointer"
              >
                Close Ride Summary
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
