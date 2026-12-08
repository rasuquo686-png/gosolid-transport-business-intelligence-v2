/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Car,
  Database,
  DollarSign,
  FileText,
  LayoutDashboard,
  Lightbulb,
  Menu,
  MessageSquareQuote,
  Workflow,
  X,
} from 'lucide-react';
import { AutomationOverviewView } from './components/AutomationOverviewView';
import { BrandLogo } from './components/BrandLogo';
import { BusinessInsightsView } from './components/BusinessInsightsView';
import { CustomerExperienceView } from './components/CustomerExperienceView';
import { DataManagementView } from './components/DataManagementView';
import { ExecutiveOverviewView } from './components/ExecutiveOverviewView';
import { FinancialAnalysisView } from './components/FinancialAnalysisView';
import { MonthlyReportsView } from './components/MonthlyReportsView';
import { RideManagementView } from './components/RideManagementView';
import { createDataProvider, validateWorkbookData } from './services/dataProvider';
import { deactivateLiveDataMode, fetchPublicLiveWorkbook } from './services/sheetsClient';
import {
  AutomationWorkflow,
  DataSourceMetadata,
  GoogleSheetsSavedConfig,
  GoogleSheetsSyncResponse,
  InsightActionStatus,
  InsightHistoryEntry,
  NavigationTarget,
  NavSection,
  RideStatus,
  SyncHistoryEntry,
  ValidationReport,
  WorkbookDataset,
} from './types/transport';
import { buildMonthOptions } from './utils/analytics';

interface NavItem {
  id: NavSection;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}

const PRIMARY_NAV_ITEMS: NavItem[] = [
  {
    id: 'overview',
    label: 'Executive Overview',
    subtitle: 'KPIs, ride volume, revenue & Maryland hub performance',
    icon: LayoutDashboard,
  },
  {
    id: 'rides',
    label: 'Ride Management',
    subtitle: 'Searchable dispatch ledger, chauffeur inspection & fare records',
    icon: Car,
  },
  {
    id: 'financial',
    label: 'Financial Analysis',
    subtitle: 'Completed-ride revenue, expense categories & unaudited operating estimate',
    icon: DollarSign,
  },
  {
    id: 'cx',
    label: 'Customer Experience',
    subtitle: 'Service ratings, chauffeur/vehicle comparisons & feedback flags',
    icon: MessageSquareQuote,
  },
  {
    id: 'insights',
    label: 'Business Insights & Recommendations',
    subtitle: 'Prioritized, data-verified observations and action tracking',
    icon: Lightbulb,
  },
  {
    id: 'reports',
    label: 'Monthly Executive Reports',
    subtitle: 'Print-ready leadership brief, TXT download & PDF export',
    icon: FileText,
  },
  {
    id: 'automation',
    label: 'Automation Overview',
    subtitle: 'Actual n8n workflow status, boundaries & Google Sheets readiness',
    icon: Workflow,
  },
];

const DATA_NAV_ITEM: NavItem = {
  id: 'data',
  label: 'Data Management',
  subtitle: 'Demo vs. Live status, JSON import, field mappings & quality validation',
  icon: Database,
};

function nowLabel(): string {
  return new Date().toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [focusTarget, setFocusTarget] = useState<NavigationTarget | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [workbook, setWorkbook] = useState<WorkbookDataset | null>(null);
  const [automations, setAutomations] = useState<AutomationWorkflow[]>([]);
  const [metadata, setMetadata] = useState<DataSourceMetadata | null>(null);
  const [hasLocalEdits, setHasLocalEdits] = useState(false);
  const [syncHistory, setSyncHistory] = useState<SyncHistoryEntry[]>([]);
  const [insightStatuses, setInsightStatuses] = useState<Record<string, InsightActionStatus>>({});
  const [insightHistory, setInsightHistory] = useState<InsightHistoryEntry[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [oauthNotice, setOauthNotice] = useState<{
    type: 'connected' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sectionParam = params.get('section');
    const oauthParam = params.get('oauth');
    const msgParam = params.get('message');

    if (sectionParam === 'data') {
      setActiveSection('data');
    }
    if (oauthParam === 'connected') {
      setActiveSection('data');
      setOauthNotice({
        type: 'connected',
        message:
          'Google Sheets read-only access authorized and persisted securely on the server. You will not be asked to sign in again unless access is revoked.',
      });
    } else if (oauthParam === 'error') {
      setActiveSection('data');
      setOauthNotice({
        type: 'error',
        message: msgParam || 'Google Sheets authorization did not complete.',
      });
    }
    if (sectionParam || oauthParam || msgParam) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const loadData = async () => {
      try {
        setLoading(true);
        const provider = createDataProvider();
        const meta = provider.getSourceMetadata();
        const [wb, auto, liveResp] = await Promise.all([
          provider.fetchWorkbook(),
          provider.fetchAutomations(),
          fetchPublicLiveWorkbook().catch(() => null),
        ]);
        if (!active) return;

        setAutomations(auto);
        setHasLocalEdits(false);

        if (liveResp?.isLiveActive && liveResp.syncResult) {
          const { workbook: liveWb, reconciliation, validation } = liveResp.syncResult;
          setWorkbook(liveWb);
          setMetadata({
            ...meta,
            sourceName: reconciliation.spreadsheetTitle || 'Google Sheets Workbook',
            sourceType: 'google_sheets',
            dataMode: 'Live Data Mode',
            isLiveConnected: true,
            isDemonstrationData: false,
            spreadsheetId: reconciliation.spreadsheetId,
            lastSyncedAt: liveResp.lastSyncedAt || reconciliation.syncedAt,
            usesBookingDateAsPeriod: reconciliation.usesBookingDateAsPeriod,
            periodLabel: `${reconciliation.counts.rides} Rides · ${reconciliation.counts.expenses} Expenses · ${reconciliation.counts.feedback} Feedback`,
            disclaimer: `Live Google Sheets dataset synced from "${reconciliation.spreadsheetTitle}" (${reconciliation.spreadsheetId}) on ${
              liveResp.lastSyncedAt || reconciliation.syncedAt
            }. Figures reflect unaudited operating totals calculated from the active synced workbook.`,
            externalWorkbookReference: {
              ...meta.externalWorkbookReference,
              workbookName: reconciliation.spreadsheetTitle,
              connectionStatus: 'Connected',
            },
          });
          setSyncHistory([
            {
              id: 'SYNC-INIT-LIVE',
              timestamp: nowLabel(),
              source: reconciliation.spreadsheetTitle,
              mode: 'Live Data Mode',
              action: 'Server-Managed Live Load',
              status:
                validation.errorCount === 0 ? 'Succeeded (Live)' : 'Validation Warning',
              summary: `Loaded persistent live dataset (${reconciliation.counts.rides} rides, ${reconciliation.counts.expenses} expenses, ${reconciliation.counts.feedback} feedback) automatically via server-side Google OAuth.`,
            },
          ]);
        } else {
          const validation = validateWorkbookData(wb);
          setMetadata(meta);
          setWorkbook(wb);
          setSyncHistory([
            {
              id: 'SYNC-INIT',
              timestamp: nowLabel(),
              source: meta.sourceName,
              mode: meta.dataMode,
              action: 'Initial Load',
              status:
                validation.totalIssues === 0 ? 'Succeeded (Local)' : 'Validation Warning',
              summary: `Loaded ${wb.rides.length} rides, ${wb.expenses.length} expenses, ${wb.feedback.length} feedback records (${validation.totalIssues} validation issues).`,
            },
          ]);
        }
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load demonstration workbook.');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadData();
    return () => {
      active = false;
    };
  }, []);

  const currentNav = useMemo(() => {
    if (activeSection === 'data') return DATA_NAV_ITEM;
    return PRIMARY_NAV_ITEMS.find((item) => item.id === activeSection) || PRIMARY_NAV_ITEMS[0];
  }, [activeSection]);

  useEffect(() => {
    if (!focusTarget?.anchorId) return;
    const anchorId = focusTarget.anchorId;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const el = document.getElementById(anchorId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [focusTarget]);

  const handleSelectNav = (id: NavSection) => {
    setFocusTarget(null);
    setActiveSection(id);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleNavigateTarget = (target: NavSection | NavigationTarget) => {
    const resolved: NavigationTarget =
      typeof target === 'string'
        ? { section: target, requestId: Date.now() }
        : { ...target, requestId: Date.now() };
    setActiveSection(resolved.section);
    setFocusTarget(resolved);
    setMobileMenuOpen(false);
    if (!resolved.anchorId) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const handleUpdateRideStatus = (
    rideId: string,
    newStatus: RideStatus,
    cancellationReason?: string
  ) => {
    if (!workbook || !metadata) return;
    const updatedRides = workbook.rides.map((r) =>
      r.rideId === rideId
        ? {
            ...r,
            status: newStatus,
            cancellationReason:
              newStatus === 'Cancelled' || newStatus === 'No-Show'
                ? cancellationReason
                : undefined,
          }
        : r
    );
    const updatedWorkbook: WorkbookDataset = {
      ...workbook,
      rides: updatedRides,
    };
    setWorkbook(updatedWorkbook);
    setHasLocalEdits(true);
    setSyncHistory((prev) => [
      {
        id: `SYNC-${Date.now()}`,
        timestamp: nowLabel(),
        source: metadata.sourceName,
        mode: metadata.dataMode,
        action: 'Ride Status Edit',
        status: 'Succeeded (Local)',
        summary: `Updated ${rideId} status to ${newStatus}. All KPIs and reports recalculated.`,
      },
      ...prev,
    ]);
  };

  const handleImportWorkbook = (
    newWorkbook: WorkbookDataset,
    fileName: string,
    report: ValidationReport
  ) => {
    if (!metadata) return;
    setWorkbook(newWorkbook);
    setHasLocalEdits(false);
    setSelectedMonth('all');
    setMetadata({
      ...metadata,
      sourceName: `Imported Snapshot: ${fileName}`,
      sourceType: 'imported_snapshot',
      dataMode: 'Imported Demo Snapshot',
      isLiveConnected: false,
      isDemonstrationData: true,
      periodLabel: `${newWorkbook.rides.length} Rides · ${newWorkbook.expenses.length} Expenses · ${newWorkbook.feedback.length} Feedback`,
    });
    setSyncHistory((prev) => [
      {
        id: `SYNC-${Date.now()}`,
        timestamp: nowLabel(),
        source: fileName,
        mode: 'Imported Demo Snapshot',
        action: 'File Import',
        status: report.totalIssues === 0 ? 'Succeeded (Local)' : 'Validation Warning',
        summary: `Replaced active session dataset with ${newWorkbook.rides.length} rides, ${newWorkbook.expenses.length} expenses, ${newWorkbook.feedback.length} feedback (${report.totalIssues} validation issues).`,
      },
      ...prev,
    ]);
  };

  const handleResetToDemo = async () => {
    if (metadata?.isLiveConnected) {
      await deactivateLiveDataMode().catch(() => {});
    }
    const provider = createDataProvider();
    const meta = provider.getSourceMetadata();
    const wb = await provider.fetchWorkbook();
    setMetadata(meta);
    setWorkbook(wb);
    setHasLocalEdits(false);
    setSelectedMonth('all');
    setSyncHistory((prev) => [
      {
        id: `SYNC-${Date.now()}`,
        timestamp: nowLabel(),
        source: meta.sourceName,
        mode: meta.dataMode,
        action: 'Dataset Reset',
        status: 'Succeeded (Local)',
        summary: `Restored built-in 72-ride demonstration workbook (${wb.rides.length} rides, ${wb.expenses.length} expenses, ${wb.feedback.length} feedback).`,
      },
      ...prev,
    ]);
  };

  const handleManualRefresh = (report: ValidationReport) => {
    if (!metadata) return;
    setSyncHistory((prev) => [
      {
        id: `SYNC-${Date.now()}`,
        timestamp: nowLabel(),
        source: metadata.sourceName,
        mode: metadata.dataMode,
        action: 'Manual Validation Refresh',
        status: report.totalIssues === 0 ? 'Succeeded (Local)' : 'Validation Warning',
        summary: `Validated active workbook: ${report.errorCount} error(s), ${report.warningCount} warning(s), ${report.duplicateCount} duplicate(s).`,
      },
      ...prev,
    ]);
  };

  const monthOptions = useMemo(
    () => (workbook ? buildMonthOptions(workbook, metadata) : []),
    [workbook, metadata]
  );

  const handleRecordSyncEvent = (entry: Omit<SyncHistoryEntry, 'id' | 'timestamp'>) => {
    setSyncHistory((prev) => [
      {
        id: `SYNC-${Date.now()}`,
        timestamp: nowLabel(),
        ...entry,
      },
      ...prev,
    ]);
  };

  const handleActivateLiveWorkbook = (
    syncResult: GoogleSheetsSyncResponse,
    savedConfig: GoogleSheetsSavedConfig
  ) => {
    if (!metadata) return;
    const { workbook: liveWb, reconciliation, validation } = syncResult;
    setWorkbook(liveWb);
    setHasLocalEdits(false);
    setSelectedMonth('all');
    setMetadata({
      ...metadata,
      sourceName: reconciliation.spreadsheetTitle || savedConfig.spreadsheetTitle || 'Google Sheets Workbook',
      sourceType: 'google_sheets',
      dataMode: 'Live Data Mode',
      isLiveConnected: true,
      isDemonstrationData: false,
      spreadsheetId: reconciliation.spreadsheetId,
      lastSyncedAt: reconciliation.syncedAt,
      usesBookingDateAsPeriod: reconciliation.usesBookingDateAsPeriod,
      periodLabel: `${reconciliation.counts.rides} Rides · ${reconciliation.counts.expenses} Expenses · ${reconciliation.counts.feedback} Feedback`,
      disclaimer: `Live Google Sheets dataset synced from "${reconciliation.spreadsheetTitle}" (${reconciliation.spreadsheetId}) on ${reconciliation.syncedAt}. Figures reflect unaudited operating totals calculated from the active synced workbook.`,
      externalWorkbookReference: {
        ...metadata.externalWorkbookReference,
        workbookName: reconciliation.spreadsheetTitle,
        connectionStatus: 'Connected',
      },
    });
    setSyncHistory((prev) => [
      {
        id: `SYNC-${Date.now()}`,
        timestamp: nowLabel(),
        source: reconciliation.spreadsheetTitle,
        mode: 'Live Data Mode',
        action: 'Google Sheets Sync',
        status: validation.errorCount === 0 ? 'Succeeded (Live)' : 'Validation Warning',
        summary: `Activated Live Data Mode from "${reconciliation.spreadsheetTitle}": ${reconciliation.counts.rides} rides, ${reconciliation.counts.customers} customers, ${reconciliation.counts.drivers} drivers, ${reconciliation.counts.expenses} expenses, ${reconciliation.counts.feedback} feedback.`,
      },
      ...prev,
    ]);
  };

  const handleChangeInsightStatus = (
    insightId: string,
    insightTitle: string,
    newStatus: InsightActionStatus,
    periodLabel: string
  ) => {
    const previousStatus: InsightActionStatus = insightStatuses[insightId] || 'Pending';
    if (previousStatus === newStatus) return;

    setInsightStatuses((prev) => ({ ...prev, [insightId]: newStatus }));
    setInsightHistory((prev) => [
      {
        id: `INS-HIST-${Date.now()}`,
        timestamp: nowLabel(),
        insightId,
        insightTitle,
        previousStatus,
        newStatus,
        periodLabel,
      },
      ...prev,
    ]);
  };

  const renderNavButtons = (isMobile: boolean) => (
    <>
      {PRIMARY_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive = activeSection === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => handleSelectNav(item.id)}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-md text-left font-medium transition-colors cursor-pointer ${
              isMobile ? 'text-sm' : 'text-[13px]'
            } ${
              isActive
                ? 'bg-[#1D1D22] text-[#E2BE4E]'
                : 'text-neutral-300 hover:bg-white/5 hover:text-white'
            }`}
          >
            <Icon
              className={`w-4 h-4 shrink-0 ${
                isActive ? 'text-[#E2BE4E]' : 'text-neutral-400'
              }`}
            />
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}

      <div className="pt-3 mt-3 border-t border-neutral-800/80">
        <button
          type="button"
          onClick={() => handleSelectNav(DATA_NAV_ITEM.id)}
          className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-md text-left font-medium transition-colors cursor-pointer ${
            isMobile ? 'text-sm' : 'text-[13px]'
          } ${
            activeSection === DATA_NAV_ITEM.id
              ? 'bg-[#1D1D22] text-[#E2BE4E]'
              : 'text-neutral-300 hover:bg-white/5 hover:text-white'
          }`}
        >
          <DATA_NAV_ITEM.icon
            className={`w-4 h-4 shrink-0 ${
              activeSection === DATA_NAV_ITEM.id ? 'text-[#E2BE4E]' : 'text-neutral-400'
            }`}
          />
          <span className="truncate">{DATA_NAV_ITEM.label}</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#111113] flex print-root-reset">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-68 lg:fixed lg:inset-y-0 bg-[#0D0D0F] text-white border-r border-neutral-800">
        <div className="px-5 py-6 border-b border-neutral-800/90">
          <BrandLogo variant="dark" />
        </div>

        <nav aria-label="Primary navigation" className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
          {renderNavButtons(false)}
        </nav>

        <div className="px-5 py-4 border-t border-neutral-800/90 text-[11px] text-neutral-400 space-y-1">
          <div className="font-semibold text-[#E2BE4E]">
            {metadata?.dataMode || 'Demo Mode'}
          </div>
          <div>
            {workbook
              ? `${workbook.rides.length} Rides · ${workbook.expenses.length} Expenses · ${workbook.feedback.length} Feedback`
              : 'Loading workbook...'}
          </div>
          <div>
            Google Sheets Sync:{' '}
            {metadata?.isLiveConnected ? (
              <span className="text-[#15803D] font-semibold">Connected</span>
            ) : (
              'Not Connected'
            )}
          </div>
          {metadata?.lastSyncedAt && (
            <div className="text-[10px] text-neutral-500">
              Synced: {metadata.lastSyncedAt}
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="no-print fixed inset-0 z-50 lg:hidden bg-black/50 flex"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-72 max-w-[85vw] bg-[#0D0D0F] text-white h-full flex flex-col justify-between"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="px-5 py-5 border-b border-neutral-800 flex items-center justify-between gap-3">
                <BrandLogo variant="dark" />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="p-2 text-neutral-400 hover:text-white rounded-md cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav aria-label="Mobile navigation" className="px-3 py-4 space-y-1">
                {renderNavButtons(true)}
              </nav>
            </div>
            <div className="px-5 py-4 border-t border-neutral-800 text-xs text-neutral-400 space-y-1">
              <div className="font-semibold text-[#E2BE4E]">
                {metadata?.dataMode || 'Demo Mode'}
              </div>
              <div>
                Google Sheets Sync:{' '}
                {metadata?.isLiveConnected ? 'Connected' : 'Not Connected'}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-68 flex flex-col min-w-0 print-root-reset">
        {/* Top Header */}
        <header className="no-print sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-neutral-200/90 px-4 sm:px-8 py-4">
          <div className="max-w-[1320px] mx-auto flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden p-2 -ml-2 text-neutral-700 hover:text-neutral-950 rounded-md hover:bg-neutral-100 cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="font-display text-lg sm:text-xl font-bold text-[#111113] truncate">
                  {currentNav.label}
                </h1>
                <p className="hidden sm:block text-xs text-neutral-500 truncate mt-0.5">
                  {currentNav.subtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {activeSection !== 'automation' && activeSection !== 'data' && (
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  aria-label="Select reporting month"
                  className="px-3 py-2 text-xs font-medium bg-[#F7F6F2] border border-neutral-200 rounded-md text-neutral-900 focus:outline-none focus:border-[#111113] max-w-[200px] sm:max-w-none"
                >
                  {monthOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.shortLabel === 'All Months' &&
                      (!metadata || metadata.sourceType === 'demonstration_workbook')
                        ? 'All Months (Aug–Dec 2026)'
                        : opt.label}
                    </option>
                  ))}
                </select>
              )}

              {activeSection !== 'reports' && (
                <button
                  type="button"
                  onClick={() => setActiveSection('reports')}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#111113] text-white rounded-md hover:bg-neutral-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-[#E2BE4E]" />
                  Executive Report
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Viewport Body */}
        <main className="flex-1 px-4 sm:px-8 py-6">
          <div className="max-w-[1320px] mx-auto">
            {loading && (
              <div className="space-y-4">
                <div className="h-12 bg-white border border-neutral-200 rounded-lg animate-pulse" />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {[1, 2, 3].map((n) => (
                    <div
                      key={n}
                      className="h-32 bg-white border border-neutral-200 rounded-lg animate-pulse"
                    />
                  ))}
                </div>
              </div>
            )}

            {!loading && error && (
              <div className="bg-white border border-[#B91C1C]/30 rounded-lg p-6 text-sm text-[#B91C1C]">
                Unable to load demonstration workbook: {error}
              </div>
            )}

            {!loading && !error && workbook && metadata && (
              <>
                {activeSection === 'overview' && (
                  <ExecutiveOverviewView
                    workbook={workbook}
                    selectedMonth={selectedMonth}
                    metadata={metadata}
                    onNavigate={handleNavigateTarget}
                    focusTarget={focusTarget}
                    onDismissFocus={() => setFocusTarget(null)}
                  />
                )}
                {activeSection === 'rides' && (
                  <RideManagementView
                    workbook={workbook}
                    selectedMonth={selectedMonth}
                    metadata={metadata}
                    onUpdateRideStatus={handleUpdateRideStatus}
                    focusTarget={focusTarget}
                    onDismissFocus={() => setFocusTarget(null)}
                  />
                )}
                {activeSection === 'financial' && (
                  <FinancialAnalysisView
                    workbook={workbook}
                    selectedMonth={selectedMonth}
                    metadata={metadata}
                    focusTarget={focusTarget}
                    onDismissFocus={() => setFocusTarget(null)}
                  />
                )}
                {activeSection === 'cx' && (
                  <CustomerExperienceView
                    workbook={workbook}
                    selectedMonth={selectedMonth}
                    metadata={metadata}
                    onNavigate={handleNavigateTarget}
                    focusTarget={focusTarget}
                    onDismissFocus={() => setFocusTarget(null)}
                  />
                )}
                {activeSection === 'insights' && (
                  <BusinessInsightsView
                    workbook={workbook}
                    selectedMonth={selectedMonth}
                    metadata={metadata}
                    insightStatuses={insightStatuses}
                    insightHistory={insightHistory}
                    onChangeInsightStatus={handleChangeInsightStatus}
                    onNavigate={handleNavigateTarget}
                  />
                )}
                {activeSection === 'reports' && (
                  <MonthlyReportsView
                    workbook={workbook}
                    selectedMonth={selectedMonth}
                    onSelectMonth={setSelectedMonth}
                    metadata={metadata}
                  />
                )}
                {activeSection === 'automation' && (
                  <AutomationOverviewView automations={automations} metadata={metadata} />
                )}
                {activeSection === 'data' && (
                  <DataManagementView
                    workbook={workbook}
                    metadata={metadata}
                    syncHistory={syncHistory}
                    hasLocalEdits={hasLocalEdits}
                    oauthNotice={oauthNotice}
                    onDismissOAuthNotice={() => setOauthNotice(null)}
                    onImportWorkbook={handleImportWorkbook}
                    onResetToDemo={handleResetToDemo}
                    onManualRefresh={handleManualRefresh}
                    onRecordSyncEvent={handleRecordSyncEvent}
                    onActivateLiveWorkbook={handleActivateLiveWorkbook}
                  />
                )}
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
