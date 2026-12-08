import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Database,
  Download,
  FileSpreadsheet,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { parseImportedWorkbookJson, validateWorkbookData } from '../services/dataProvider';
import { initOwnerAuth, signInOwnerWithGoogle, signOutOwner } from '../services/googleAuth';
import {
  SheetsApiError,
  activateLiveDataMode,
  createAdminSession,
  deleteAdminSession,
  disconnectGoogleSheetsOAuth,
  fetchSheetsStatus,
  saveSheetsConfig,
  startGoogleSheetsOAuth,
  syncSheetsWorkbook,
  testSheetsConnection,
  type SheetsConnectionStatus,
} from '../services/sheetsClient';
import {
  autoMatchColumnMappings,
  createDefaultSheetsConfig,
  parseSpreadsheetId,
} from '../services/sheetsReconciler';
import {
  DataSourceMetadata,
  GoogleSheetsColumnMapping,
  GoogleSheetsDiscoveredTab,
  GoogleSheetsEntityKey,
  GoogleSheetsSavedConfig,
  GoogleSheetsSyncResponse,
  GoogleSheetsTabSelection,
  SyncHistoryEntry,
  ValidationReport,
  WorkbookDataset,
} from '../types/transport';

interface DataManagementViewProps {
  workbook: WorkbookDataset;
  metadata: DataSourceMetadata;
  syncHistory: SyncHistoryEntry[];
  hasLocalEdits: boolean;
  oauthNotice?: { type: 'connected' | 'error'; message: string } | null;
  onDismissOAuthNotice?: () => void;
  onImportWorkbook: (newWorkbook: WorkbookDataset, fileName: string, report: ValidationReport) => void;
  onResetToDemo: () => void;
  onManualRefresh: (report: ValidationReport) => void;
  onRecordSyncEvent: (entry: Omit<SyncHistoryEntry, 'id' | 'timestamp'>) => void;
  onActivateLiveWorkbook: (
    syncResult: GoogleSheetsSyncResponse,
    savedConfig: GoogleSheetsSavedConfig
  ) => void;
}

const MAPPING_FIELD_DEFS: Record<
  GoogleSheetsEntityKey,
  {
    label: string;
    tabKey: keyof GoogleSheetsTabSelection;
    fields: { key: string; label: string; required?: boolean; hint?: string }[];
  }
> = {
  rides: {
    label: 'Rides',
    tabKey: 'rides',
    fields: [
      { key: 'rideId', label: 'rideId', required: true, hint: 'Ride_ID (primary key)' },
      { key: 'bookingDate', label: 'bookingDate', required: true, hint: 'Booking_Date (YYYY-MM-DD)' },
      { key: 'bookingTime', label: 'bookingTime', required: true, hint: 'Booking_Time' },
      { key: 'customerId', label: 'customerId', required: true, hint: 'Customer_ID' },
      { key: 'customerName', label: 'customerName', required: true, hint: 'Customer_Name' },
      { key: 'customerEmail', label: 'customerEmail', hint: 'Customer_Email' },
      { key: 'customerPhone', label: 'customerPhone', hint: 'Customer_Phone' },
      { key: 'pickupLocation', label: 'pickupLocation', required: true, hint: 'Pickup_Location' },
      { key: 'destinationLocation', label: 'destinationLocation', required: true, hint: 'Dropoff_Location' },
      { key: 'driverId', label: 'driverId', required: true, hint: 'Driver_ID' },
      { key: 'driverName', label: 'driverName', required: true, hint: 'Driver_Name' },
      { key: 'vehicle', label: 'vehicle', required: true, hint: 'Vehicle_Type' },
      { key: 'vehiclePlate', label: 'vehiclePlate', hint: 'Vehicle_Plate' },
      { key: 'status', label: 'status', required: true, hint: 'Ride_Status' },
      { key: 'paymentMethod', label: 'paymentMethod', hint: 'Payment_Method' },
      { key: 'fare', label: 'fare', required: true, hint: 'Fare_USD (base fare)' },
      { key: 'tipUsd', label: 'tipUsd', hint: 'Tip_USD (collected separately)' },
      { key: 'totalChargedUsd', label: 'totalChargedUsd', hint: 'Total_Charged_USD (ride fare charged, excl. tips)' },
      { key: 'followUpSent', label: 'followUpSent', hint: 'Follow_Up_Sent' },
      { key: 'serviceType', label: 'serviceType', hint: 'Optional (inferred from route if blank)' },
      { key: 'rideDate', label: 'rideDate', hint: 'Optional (leave blank if no Ride_Date column)' },
    ],
  },
  customers: {
    label: 'Customers',
    tabKey: 'customers',
    fields: [
      { key: 'customerId', label: 'customerId', required: true, hint: 'Customer_ID' },
      { key: 'name', label: 'name', required: true, hint: 'Customer_Name' },
      { key: 'email', label: 'email', hint: 'Email' },
      { key: 'phone', label: 'phone', hint: 'Phone' },
      { key: 'accountType', label: 'accountType', hint: 'Optional (if present in sheet)' },
    ],
  },
  drivers: {
    label: 'Drivers',
    tabKey: 'drivers',
    fields: [
      { key: 'driverId', label: 'driverId', required: true, hint: 'Driver_ID' },
      { key: 'name', label: 'name', required: true, hint: 'Driver_Name' },
      { key: 'vehicle', label: 'vehicle', required: true, hint: 'Vehicle_Type' },
      { key: 'vehiclePlate', label: 'vehiclePlate', hint: 'Vehicle_Plate' },
    ],
  },
  expenses: {
    label: 'Expenses',
    tabKey: 'expenses',
    fields: [
      { key: 'expenseId', label: 'expenseId', required: true, hint: 'Expense_ID' },
      { key: 'date', label: 'date', required: true, hint: 'Expense_Date' },
      { key: 'category', label: 'category', required: true, hint: 'Category' },
      { key: 'description', label: 'description', required: true, hint: 'Description' },
      { key: 'driverId', label: 'driverId', hint: 'Driver_ID (optional FK)' },
      { key: 'amount', label: 'amount', required: true, hint: 'Amount_USD' },
      { key: 'paymentStatus', label: 'paymentStatus', hint: 'Payment_Status' },
    ],
  },
  feedback: {
    label: 'Customer Feedback',
    tabKey: 'feedback',
    fields: [
      { key: 'feedbackId', label: 'feedbackId', required: true, hint: 'Feedback_ID' },
      { key: 'rideId', label: 'rideId', required: true, hint: 'Ride_ID' },
      { key: 'customerId', label: 'customerId', hint: 'Customer_ID' },
      { key: 'customerName', label: 'customerName', hint: 'Customer_Name' },
      { key: 'submittedDate', label: 'submittedDate', required: true, hint: 'Feedback_Date' },
      { key: 'overallRating', label: 'overallRating', required: true, hint: 'Overall_Rating' },
      { key: 'punctualityRating', label: 'punctualityRating', required: true, hint: 'Punctuality_Rating' },
      { key: 'vehicleConditionRating', label: 'vehicleConditionRating', required: true, hint: 'Vehicle_Condition_Rating' },
      { key: 'driverProfessionalismRating', label: 'driverProfessionalismRating', required: true, hint: 'Driver_Professionalism_Rating' },
      { key: 'wouldRecommend', label: 'wouldRecommend', required: true, hint: 'Would_Recommend' },
      { key: 'comment', label: 'comment', hint: 'Customer_Comment' },
    ],
  },
  formResponses: {
    label: 'Form Responses 1',
    tabKey: 'formResponses',
    fields: [
      { key: 'timestamp', label: 'submittedDate', required: true, hint: 'Timestamp' },
      { key: 'customerName', label: 'customerName', required: true, hint: 'Customer Name' },
      { key: 'rideId', label: 'rideId', required: true, hint: 'Ride ID (used to deduplicate)' },
      { key: 'overallRating', label: 'overallRating', required: true, hint: 'Overall question header' },
      { key: 'punctualityRating', label: 'punctualityRating', required: true, hint: 'Punctuality question header' },
      { key: 'vehicleConditionRating', label: 'vehicleConditionRating', required: true, hint: 'Vehicle condition question' },
      { key: 'driverProfessionalismRating', label: 'driverProfessionalismRating', required: true, hint: 'Professionalism question' },
      { key: 'wouldRecommend', label: 'wouldRecommend', required: true, hint: 'Recommendation question' },
      { key: 'comment', label: 'comment', hint: 'Comments question header' },
    ],
  },
};

export const DataManagementView: React.FC<DataManagementViewProps> = ({
  workbook,
  metadata,
  syncHistory,
  hasLocalEdits,
  oauthNotice,
  onDismissOAuthNotice,
  onImportWorkbook,
  onResetToDemo,
  onManualRefresh,
  onRecordSyncEvent,
  onActivateLiveWorkbook,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedSchemaTab, setSelectedSchemaTab] = useState<string>(
    metadata.sheetSchemaMapping[0]?.tabName || 'Rides'
  );
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    workbook: WorkbookDataset;
    report: ValidationReport;
  } | null>(null);

  // Owner identity + server-side Google Sheets OAuth status (no Sheets OAuth tokens in browser)
  const [ownerUser, setOwnerUser] = useState<User | null>(null);
  const [sheetsStatus, setSheetsStatus] = useState<SheetsConnectionStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);
  const [oauthStarting, setOauthStarting] = useState(false);
  const [pendingOAuthUrl, setPendingOAuthUrl] = useState<string | null>(null);

  // Google Sheets configuration & discovery state
  const [sheetsConfig, setSheetsConfig] = useState<GoogleSheetsSavedConfig>(() =>
    createDefaultSheetsConfig()
  );
  const [configLoaded, setConfigLoaded] = useState(false);
  const [discoveredTabs, setDiscoveredTabs] = useState<GoogleSheetsDiscoveredTab[]>([]);
  const [connectionTestedAt, setConnectionTestedAt] = useState<string | null>(null);
  const [mappingEntityTab, setMappingEntityTab] = useState<GoogleSheetsEntityKey>('rides');

  // Action & feedback states
  const [testingConn, setTestingConn] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [syncingSheets, setSyncingSheets] = useState(false);
  const [activatingLive, setActivatingLive] = useState(false);
  const [sheetsError, setSheetsError] = useState<string | null>(null);
  const [sheetsStatusMsg, setSheetsStatusMsg] = useState<string | null>(null);
  const [stagedSync, setStagedSync] = useState<GoogleSheetsSyncResponse | null>(null);

  const refreshServerStatus = async () => {
    try {
      const status = await fetchSheetsStatus();
      setSheetsStatus(status);
      if (status.savedConfig) {
        setSheetsConfig(status.savedConfig);
      }
      setConfigLoaded(true);
    } catch {
      setConfigLoaded(true);
    } finally {
      setStatusLoading(false);
    }
  };

  useEffect(() => {
    const unsubscribe = initOwnerAuth((user) => {
      setOwnerUser(user);
      void refreshServerStatus();
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    void refreshServerStatus();
  }, []);

  useEffect(() => {
    if (!oauthNotice) return;
    if (oauthNotice.type === 'connected') {
      setSheetsStatusMsg(oauthNotice.message);
      setSheetsError(null);
      void refreshServerStatus();
    } else {
      setSheetsError(oauthNotice.message);
    }
  }, [oauthNotice]);

  const isAdmin = Boolean(sheetsStatus?.isAdmin);
  const googleConnected = Boolean(sheetsStatus?.googleConnected);
  const needsReauth = Boolean(sheetsStatus?.needsReauth);
  const envDiag = sheetsStatus?.envDiagnostics;

  const validationReport = useMemo(() => validateWorkbookData(workbook), [workbook]);

  const activeSchemaTab = useMemo(
    () =>
      metadata.sheetSchemaMapping.find((s) => s.tabName === selectedSchemaTab) ||
      metadata.sheetSchemaMapping[0],
    [metadata.sheetSchemaMapping, selectedSchemaTab]
  );

  const parsedSpreadsheetId = useMemo(
    () => parseSpreadsheetId(sheetsConfig.spreadsheetInput || sheetsConfig.spreadsheetId),
    [sheetsConfig.spreadsheetInput, sheetsConfig.spreadsheetId]
  );

  const stagedZeroFareRides = useMemo(() => {
    if (!stagedSync) return [];
    return stagedSync.workbook.rides.filter((r) => !Number.isFinite(r.fare) || r.fare <= 0);
  }, [stagedSync]);

  const stagedZeroFareStatusCounts = useMemo(() => {
    const counts = { Completed: 0, Scheduled: 0, Cancelled: 0, 'No-Show': 0 };
    for (const r of stagedZeroFareRides) {
      counts[r.status] = (counts[r.status] || 0) + 1;
    }
    return counts;
  }, [stagedZeroFareRides]);

  const handleOwnerSignIn = async () => {
    setAuthLoading(true);
    setSheetsError(null);
    setSheetsStatusMsg(null);
    onDismissOAuthNotice?.();
    try {
      const session = await signInOwnerWithGoogle();
      setOwnerUser(session.user);
      const adminSession = await createAdminSession(session.idToken);
      await refreshServerStatus();
      setSheetsStatusMsg(
        `Signed in as authorized GoSolid owner (${adminSession.email || session.user.email || 'Admin'}).`
      );
    } catch (err) {
      await signOutOwner().catch(() => {});
      setOwnerUser(null);
      setSheetsError(
        err instanceof Error ? err.message : 'Owner authentication failed or was cancelled.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleOwnerSignOut = async () => {
    setAuthLoading(true);
    setSheetsError(null);
    setPendingOAuthUrl(null);
    onDismissOAuthNotice?.();
    try {
      await deleteAdminSession().catch(() => {});
      await signOutOwner();
      setOwnerUser(null);
      setStagedSync(null);
      await refreshServerStatus();
      setSheetsStatusMsg('Signed out of owner management session.');
    } catch (err) {
      setSheetsError(err instanceof Error ? err.message : 'Failed to sign out.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAuthorizeGoogleSheetsOnce = async () => {
    setOauthStarting(true);
    setSheetsError(null);
    setSheetsStatusMsg(null);
    setPendingOAuthUrl(null);
    onDismissOAuthNotice?.();
    try {
      const authUrl = await startGoogleSheetsOAuth();
      if (window.top === window.self) {
        window.location.assign(authUrl);
      } else {
        setPendingOAuthUrl(authUrl);
        setSheetsStatusMsg(
          'Click "Continue to Google Consent" below to authorize Google Sheets in a top-level tab, then refresh status once redirected.'
        );
      }
    } catch (err) {
      setSheetsError(
        err instanceof Error ? err.message : 'Unable to start server-side Google OAuth flow.'
      );
    } finally {
      setOauthStarting(false);
    }
  };

  const handleDisconnectGoogleSheets = async () => {
    setOauthStarting(true);
    setSheetsError(null);
    setSheetsStatusMsg(null);
    setPendingOAuthUrl(null);
    try {
      await disconnectGoogleSheetsOAuth();
      setStagedSync(null);
      await refreshServerStatus();
      if (metadata.isLiveConnected) {
        onResetToDemo();
      }
      setSheetsStatusMsg(
        'Disconnected Google Sheets and removed the persisted server refresh token.'
      );
      onRecordSyncEvent({
        source: sheetsConfig.spreadsheetTitle || 'Google Sheets',
        mode: 'Demo Mode',
        action: 'Google OAuth Disconnected',
        status: 'Succeeded (Local)',
        summary: 'Revoked and deleted stored server-side Google Sheets refresh token.',
      });
    } catch (err) {
      setSheetsError(
        err instanceof Error ? err.message : 'Failed to disconnect Google Sheets authorization.'
      );
    } finally {
      setOauthStarting(false);
    }
  };

  const handleServerError = (err: unknown): string => {
    if (err instanceof SheetsApiError && err.needsReauth) {
      void refreshServerStatus();
    }
    return err instanceof Error ? err.message : 'Google Sheets request failed.';
  };

  const handleTestConnection = async () => {
    setSheetsError(null);
    setSheetsStatusMsg(null);

    if (!googleConnected) {
      setSheetsError('Authorize your GoSolid Google account once first to enable read-only access.');
      return;
    }
    if (!parsedSpreadsheetId) {
      setSheetsError(
        'Enter a valid Google Sheets workbook URL (https://docs.google.com/spreadsheets/d/...) or Spreadsheet ID.'
      );
      return;
    }

    setTestingConn(true);
    try {
      const resp = await testSheetsConnection({
        spreadsheetInput: sheetsConfig.spreadsheetInput || parsedSpreadsheetId,
        selectedTabs: sheetsConfig.selectedTabs,
        columnMappings: sheetsConfig.columnMappings,
      });
      setDiscoveredTabs(resp.tabs);
      setConnectionTestedAt(resp.testedAt);
      setSheetsConfig((prev) => ({
        ...prev,
        spreadsheetId: resp.spreadsheetId,
        spreadsheetTitle: resp.spreadsheetTitle,
        selectedTabs: resp.suggestedTabs,
        columnMappings: resp.suggestedMappings,
      }));
      setSheetsStatusMsg(
        `Connected to "${resp.spreadsheetTitle}" (${resp.tabs.length} worksheet tabs discovered) using persistent server authorization. Tabs and column headers have been auto-matched below.`
      );
      onRecordSyncEvent({
        source: resp.spreadsheetTitle,
        mode: metadata.dataMode,
        action: 'Google Sheets Connection Test',
        status: 'Succeeded (Live)',
        summary: `Verified read access to "${resp.spreadsheetTitle}" (${resp.spreadsheetId}) with ${resp.tabs.length} worksheet tab(s).`,
      });
    } catch (err) {
      const msg = handleServerError(err);
      setSheetsError(msg);
      onRecordSyncEvent({
        source: sheetsConfig.spreadsheetTitle || parsedSpreadsheetId || 'Google Sheets',
        mode: metadata.dataMode,
        action: 'Google Sheets Connection Test',
        status: 'Sync Error',
        summary: msg,
      });
    } finally {
      setTestingConn(false);
    }
  };

  const handleSaveConfig = async () => {
    setSheetsError(null);
    setSheetsStatusMsg(null);
    setSavingConfig(true);
    try {
      const saved = await saveSheetsConfig({
        ...sheetsConfig,
        spreadsheetId: parsedSpreadsheetId || sheetsConfig.spreadsheetId,
      });
      setSheetsConfig(saved);
      setSheetsStatusMsg(
        `Saved Google Sheets workbook configuration${saved.updatedAt ? ` (${saved.updatedAt})` : ''}.`
      );
      onRecordSyncEvent({
        source: saved.spreadsheetTitle || saved.spreadsheetId || 'Google Sheets Config',
        mode: metadata.dataMode,
        action: 'Google Sheets Config Saved',
        status: 'Succeeded (Local)',
        summary: `Saved spreadsheet ID (${saved.spreadsheetId || 'unset'}), worksheet tab selections, and column mappings to persistent server config.`,
      });
    } catch (err) {
      setSheetsError(err instanceof Error ? err.message : 'Unable to save configuration.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSyncWorkbook = async (autoActivateIfValid = false) => {
    setSheetsError(null);
    setSheetsStatusMsg(null);

    if (!googleConnected) {
      setSheetsError(
        'Business Google account authorization is required or needs renewal before syncing.'
      );
      return;
    }
    if (!parsedSpreadsheetId) {
      setSheetsError(
        'Enter a valid Google Sheets workbook URL or Spreadsheet ID before syncing.'
      );
      return;
    }

    setSyncingSheets(true);
    try {
      const result = await syncSheetsWorkbook({
        spreadsheetInput: sheetsConfig.spreadsheetInput || parsedSpreadsheetId,
        selectedTabs: sheetsConfig.selectedTabs,
        columnMappings: sheetsConfig.columnMappings,
        includeFormResponses: sheetsConfig.includeFormResponses,
        refreshActiveLive: autoActivateIfValid && metadata.isLiveConnected,
      });
      setDiscoveredTabs(result.discoveredTabs);
      setSheetsConfig((prev) => ({
        ...prev,
        spreadsheetId: result.reconciliation.spreadsheetId,
        spreadsheetTitle: result.reconciliation.spreadsheetTitle,
      }));
      setStagedSync(result);

      const { counts } = result.reconciliation;
      const canAutoActivate =
        autoActivateIfValid &&
        metadata.isLiveConnected &&
        result.validation.errorCount === 0 &&
        result.reconciliation.missingRequiredMappings.length === 0;

      if (canAutoActivate) {
        onActivateLiveWorkbook(result, sheetsConfig);
        setStagedSync(null);
        await refreshServerStatus();
        setSheetsStatusMsg(
          `Refreshed live Google Sheets workbook "${result.reconciliation.spreadsheetTitle}" (${counts.rides} rides, ${counts.customers} customers, ${counts.drivers} drivers, ${counts.expenses} expenses, ${counts.feedback} feedback).`
        );
      } else {
        setSheetsStatusMsg(
          `Synced ${counts.rides} rides, ${counts.customers} customers, ${counts.drivers} drivers, ${counts.expenses} expenses, and ${counts.feedback} feedback records from "${result.reconciliation.spreadsheetTitle}". Review the Reconciliation & Validation Preview below before activating Live Data Mode.`
        );
        onRecordSyncEvent({
          source: result.reconciliation.spreadsheetTitle,
          mode: metadata.dataMode,
          action: 'Google Sheets Sync',
          status:
            result.validation.errorCount === 0 ? 'Succeeded (Live)' : 'Validation Warning',
          summary: `Fetched ${counts.rides} rides, ${counts.customers} customers, ${counts.drivers} drivers, ${counts.expenses} expenses, ${counts.feedback} feedback (${result.validation.errorCount} error(s), ${result.validation.warningCount} warning(s)).`,
        });
      }
    } catch (err) {
      const msg = handleServerError(err);
      setSheetsError(msg);
      onRecordSyncEvent({
        source: sheetsConfig.spreadsheetTitle || parsedSpreadsheetId || 'Google Sheets',
        mode: metadata.dataMode,
        action: 'Google Sheets Sync',
        status: 'Sync Error',
        summary: msg,
      });
    } finally {
      setSyncingSheets(false);
    }
  };

  const handleConfirmActivateLive = async () => {
    if (!stagedSync) return;
    setActivatingLive(true);
    setSheetsError(null);
    try {
      const activated = await activateLiveDataMode({
        spreadsheetInput: sheetsConfig.spreadsheetInput || parsedSpreadsheetId || '',
        selectedTabs: sheetsConfig.selectedTabs,
        columnMappings: sheetsConfig.columnMappings,
        includeFormResponses: sheetsConfig.includeFormResponses,
      });
      setSheetsConfig(activated.savedConfig);
      onActivateLiveWorkbook(activated.syncResult, activated.savedConfig);
      await refreshServerStatus();
      setSheetsStatusMsg(
        `Live Data Mode active and persisted for all dashboard viewers using "${activated.syncResult.reconciliation.spreadsheetTitle}".`
      );
      setStagedSync(null);
    } catch (err) {
      setSheetsError(handleServerError(err));
    } finally {
      setActivatingLive(false);
    }
  };

  const handleAutoMatchHeaders = () => {
    if (discoveredTabs.length === 0) return;
    setSheetsConfig((prev) => ({
      ...prev,
      columnMappings: autoMatchColumnMappings(
        discoveredTabs,
        prev.selectedTabs,
        prev.columnMappings
      ),
    }));
    setSheetsStatusMsg('Re-matched column mappings against discovered worksheet headers.');
  };

  const handleTabSelectionChange = (tabKey: keyof GoogleSheetsTabSelection, tabTitle: string) => {
    setSheetsConfig((prev) => {
      const nextTabs = { ...prev.selectedTabs, [tabKey]: tabTitle };
      const nextMappings =
        discoveredTabs.length > 0
          ? autoMatchColumnMappings(discoveredTabs, nextTabs, prev.columnMappings)
          : prev.columnMappings;
      return {
        ...prev,
        selectedTabs: nextTabs,
        columnMappings: nextMappings,
      };
    });
  };

  const handleMappingFieldChange = (
    entity: GoogleSheetsEntityKey,
    fieldKey: string,
    sheetCol: string
  ) => {
    setSheetsConfig((prev) => ({
      ...prev,
      columnMappings: {
        ...prev.columnMappings,
        [entity]: {
          ...(prev.columnMappings[entity] as Record<string, string>),
          [fieldKey]: sheetCol,
        },
      } as GoogleSheetsColumnMapping,
    }));
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportErrors([]);
    setPendingImport(null);

    try {
      const text = await file.text();
      const parsed = parseImportedWorkbookJson(text);
      if (!parsed.workbook || parsed.errors.length > 0) {
        setImportErrors(parsed.errors);
        return;
      }
      const report = validateWorkbookData(parsed.workbook);
      setPendingImport({
        fileName: file.name,
        workbook: parsed.workbook,
        report,
      });
    } catch (err) {
      setImportErrors([
        err instanceof Error ? err.message : 'Unable to read uploaded workbook file.',
      ]);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmImport = () => {
    if (!pendingImport) return;
    onImportWorkbook(pendingImport.workbook, pendingImport.fileName, pendingImport.report);
    setPendingImport(null);
  };

  const handleDownloadJsonSnapshot = () => {
    const json = JSON.stringify(workbook, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'gosolid-demonstration-workbook-template.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeMappingDef = MAPPING_FIELD_DEFS[mappingEntityTab];
  const selectedTabForMapping = sheetsConfig.selectedTabs[activeMappingDef.tabKey];
  const discoveredHeadersForActiveTab = useMemo(
    () => discoveredTabs.find((t) => t.title === selectedTabForMapping)?.headers || [],
    [discoveredTabs, selectedTabForMapping]
  );

  return (
    <div className="space-y-6">
      {/* Mode & Security Posture Header */}
      <div className="bg-[#111113] text-white rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-[#E2BE4E]" />
            <h2 className="font-display text-sm font-semibold text-white">
              Active Mode: {metadata.dataMode} · Live Google Sheets Sync:{' '}
              {metadata.isLiveConnected
                ? `Connected (${metadata.sourceName})`
                : 'Not Connected'}
            </h2>
          </div>
          <p className="text-xs text-neutral-300 leading-relaxed max-w-3xl">
            {metadata.disclaimer} Google Sheets OAuth refresh tokens are encrypted at rest on the
            server in Upstash Redis and automatically refreshed server-side; client secrets and
            OAuth tokens are never exposed to the browser.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onManualRefresh(validationReport)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#1D1D22] border border-neutral-700 text-white rounded-md hover:border-[#E2BE4E] transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#E2BE4E]" />
            Run Validation Check
          </button>

          {isAdmin && (hasLocalEdits || metadata.sourceType !== 'demonstration_workbook') && (
            <button
              type="button"
              onClick={onResetToDemo}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#C9A227] text-[#111113] rounded-md hover:bg-[#b8921f] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {metadata.isLiveConnected ? 'Revert Live Mode to Demo' : 'Restore Built-in Demo Dataset'}
            </button>
          )}
        </div>
      </div>

      {/* Live Google Sheets Integration Panel */}
      <section className="bg-white border border-neutral-200/90 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-4 bg-[#111113] text-white">
          <div className="flex items-center gap-2.5">
            <Cloud className="w-4 h-4 text-[#E2BE4E]" />
            <div>
              <h3 className="font-display text-base font-semibold text-white">
                Google Sheets Live Integration
              </h3>
              <p className="text-xs text-neutral-300">
                One-time owner Google OAuth (<code>spreadsheets.readonly</code>), encrypted Upstash
                Redis refresh token persistence, and server-managed live data delivery
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs font-mono-tabular">
            <span
              className={`font-semibold ${
                metadata.isLiveConnected
                  ? 'text-[#15803D]'
                  : googleConnected
                  ? 'text-[#E2BE4E]'
                  : needsReauth
                  ? 'text-[#B91C1C]'
                  : 'text-neutral-300'
              }`}
            >
              {metadata.isLiveConnected
                ? 'Status: Live Mode Active'
                : googleConnected
                ? 'Status: Google Authorized (Demo Mode Active)'
                : needsReauth
                ? 'Status: Re-Authorization Required'
                : 'Status: Not Connected'}
            </span>
            {metadata.lastSyncedAt && (
              <span className="text-neutral-400">· Last sync: {metadata.lastSyncedAt}</span>
            )}
          </div>
        </div>

        <div className="p-6 space-y-6">
          {/* Owner / Admin Gate */}
          {!statusLoading && !isAdmin && (
            <div className="bg-[#F7F6F2] border border-neutral-200 rounded-md p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#111113] flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-[#9A7209]" />
                  Owner / Administrator Connection Management
                </div>
                <p className="text-xs text-neutral-600 leading-relaxed max-w-2xl">
                  Public dashboard viewers never need to sign in to Google. Only the authorized
                  GoSolid Transport business owner can connect Google Sheets, edit column
                  mappings, sync workbooks, or activate Live Data Mode.
                </p>
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono-tabular text-neutral-600 pt-1">
                  <span>
                    Server Persistence:{' '}
                    <strong className="text-[#111113]">
                      {sheetsStatus?.persistenceConfigured ? 'Configured (Upstash Redis)' : 'Not Configured'}
                    </strong>
                  </span>
                  <span>·</span>
                  <span>
                    Google Sheets OAuth:{' '}
                    <strong className="text-[#111113]">
                      {googleConnected
                        ? 'Authorized'
                        : needsReauth
                        ? 'Re-Authorization Needed'
                        : 'Not Connected'}
                    </strong>
                  </span>
                  {sheetsStatus && !sheetsStatus.adminConfigured && (
                    <>
                      <span>·</span>
                      <span className="text-[#B91C1C] font-semibold">
                        ADMIN_OWNER_EMAIL env var missing on server
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="shrink-0 flex flex-col items-start md:items-end gap-2">
                {ownerUser ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-[#B91C1C] font-medium">
                      Signed in as {ownerUser.email} (not an authorized owner)
                    </span>
                    <button
                      type="button"
                      onClick={handleOwnerSignOut}
                      disabled={authLoading}
                      className="px-3 py-1.5 text-xs font-medium bg-white border border-neutral-300 rounded hover:bg-neutral-50 cursor-pointer"
                    >
                      Sign Out
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleOwnerSignIn}
                    disabled={authLoading}
                    className="inline-flex items-center gap-2.5 px-4 py-2 bg-[#111113] text-white text-xs font-semibold rounded-md hover:bg-neutral-800 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {authLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E2BE4E]" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5 text-[#E2BE4E]" />
                    )}
                    Sign In as GoSolid Owner
                  </button>
                )}
              </div>
            </div>
          )}

          {sheetsError && !isAdmin && (
            <div className="border border-[#B91C1C]/30 bg-[#B91C1C]/5 text-[#B91C1C] rounded-md p-3.5 text-xs flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="leading-relaxed">{sheetsError}</div>
            </div>
          )}

          {sheetsStatusMsg && !isAdmin && (
            <div className="border border-[#15803D]/30 bg-[#15803D]/5 text-[#15803D] rounded-md p-3.5 text-xs flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="leading-relaxed">{sheetsStatusMsg}</div>
            </div>
          )}

          {isAdmin && (
            <>
              {/* Owner Session Bar + Server Persistence / Env Diagnostics */}
              <div className="bg-[#F7F6F2] border border-neutral-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs space-y-0.5">
                  <div className="font-semibold text-[#111113] flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#15803D]" />
                    Owner Management Session Active ({sheetsStatus?.adminEmail || ownerUser?.email})
                  </div>
                  <div className="text-[11px] text-neutral-600">
                    Storage Backend:{' '}
                    <span className="font-mono-tabular font-semibold text-[#111113]">
                      {envDiag?.upstashConfigured
                        ? 'Upstash Redis (Encrypted Server Persistence Ready)'
                        : 'Unconfigured — Upstash Redis Required for Production Persistence'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleOwnerSignOut}
                  disabled={authLoading}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-white border border-neutral-300 text-neutral-800 rounded hover:bg-neutral-50 cursor-pointer disabled:opacity-50"
                >
                  <LogOut className="w-3 h-3" />
                  Sign Out Owner
                </button>
              </div>

              {envDiag && envDiag.missingEnvVars.length > 0 && (
                <div className="border border-[#9A7209]/40 bg-[#C9A227]/10 text-[#111113] rounded-md p-4 text-xs space-y-1.5">
                  <div className="font-semibold flex items-center gap-1.5 text-[#9A7209]">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    Missing Server / Vercel Environment Variables ({envDiag.missingEnvVars.length})
                  </div>
                  <p className="text-neutral-700 leading-relaxed">
                    Persistent Google Sheets authorization requires these server-side Vercel
                    environment variables (never prefix these with <code>VITE_</code>):
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1 font-mono-tabular text-[11px]">
                    {envDiag.missingEnvVars.map((envName) => (
                      <span
                        key={envName}
                        className="px-2 py-0.5 bg-white border border-neutral-300 rounded text-[#B91C1C] font-semibold"
                      >
                        {envName}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {sheetsStatus?.storageError && (
                <div className="border border-[#B91C1C]/30 bg-[#B91C1C]/5 text-[#B91C1C] rounded-md p-3.5 text-xs">
                  Persistent Storage Error: {sheetsStatus.storageError}
                </div>
              )}

              {/* Step 1: One-Time Google OAuth + Step 2: Workbook URL/ID */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-5 bg-[#F7F6F2] border border-neutral-200 rounded-md p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-[#111113] flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-[#9A7209]" />
                      1. Business Google Account (One-Time)
                    </div>
                    <span
                      className={`text-[11px] font-semibold ${
                        googleConnected
                          ? 'text-[#15803D]'
                          : needsReauth
                          ? 'text-[#B91C1C]'
                          : 'text-neutral-500'
                      }`}
                    >
                      {googleConnected
                        ? 'Connected (Persistent)'
                        : needsReauth
                        ? 'Re-Authorization Required'
                        : 'Authorization Required'}
                    </span>
                  </div>

                  {googleConnected ? (
                    <div className="space-y-2.5">
                      <div className="bg-white border border-[#15803D]/30 rounded p-3 text-xs space-y-1">
                        <div className="font-semibold text-[#111113]">
                          Persistent Read-Only Connection Active
                        </div>
                        <div className="text-neutral-700 font-mono-tabular">
                          {sheetsStatus?.authorizedGoogleEmail || 'Authorized Business Account'}
                        </div>
                        <div className="text-[11px] text-neutral-500">
                          Scope: <code>spreadsheets.readonly</code> · Encrypted refresh token stored
                          in Upstash Redis{sheetsStatus?.connectedAt ? ` (${sheetsStatus.connectedAt})` : ''}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleDisconnectGoogleSheets}
                          disabled={oauthStarting}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#B91C1C] bg-white border border-[#B91C1C]/30 rounded hover:bg-[#B91C1C]/5 cursor-pointer disabled:opacity-50"
                        >
                          <LogOut className="w-3 h-3" />
                          Disconnect Google Sheets
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <p className="text-xs text-neutral-600 leading-relaxed">
                        {needsReauth
                          ? sheetsStatus?.oauthLastError ||
                            'Google revoked or expired the previous refresh token. Authorize once to restore persistent sync.'
                          : 'Authorize your GoSolid Google account once via server-side OAuth. The encrypted refresh token is saved in Upstash Redis so you and public viewers stay connected across refreshes and restarts.'}
                      </p>
                      <button
                        type="button"
                        onClick={handleAuthorizeGoogleSheetsOnce}
                        disabled={
                          oauthStarting ||
                          !envDiag?.upstashConfigured ||
                          !envDiag?.googleOAuthConfigured ||
                          !envDiag?.encryptionKeyConfigured
                        }
                        aria-label="Authorize Business Google Account"
                        className="inline-flex items-center gap-3 h-10 px-3.5 bg-white border border-[#747775] rounded-[4px] text-[#1F1F1F] text-sm font-medium hover:bg-neutral-50 hover:shadow-xs transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {oauthStarting ? (
                          <Loader2 className="w-4 h-4 animate-spin text-[#1F1F1F]" />
                        ) : (
                          <svg
                            width="18"
                            height="18"
                            viewBox="0 0 48 48"
                            aria-hidden="true"
                            className="shrink-0"
                          >
                            <path
                              fill="#EA4335"
                              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                            />
                            <path
                              fill="#4285F4"
                              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                            />
                            <path
                              fill="#FBBC05"
                              d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                            />
                            <path
                              fill="#34A853"
                              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                            />
                          </svg>
                        )}
                        <span>
                          {needsReauth
                            ? 'Re-Authorize Business Google Account'
                            : 'Authorize Google Sheets (One-Time)'}
                        </span>
                      </button>

                      {pendingOAuthUrl && (
                        <div className="pt-1 flex flex-wrap items-center gap-2">
                          <a
                            href={pendingOAuthUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#111113] text-white rounded hover:bg-neutral-800"
                          >
                            Continue to Google Consent &rarr;
                          </a>
                          <button
                            type="button"
                            onClick={() => void refreshServerStatus()}
                            className="px-2.5 py-1.5 text-xs font-medium bg-white border border-neutral-300 rounded hover:bg-neutral-50 cursor-pointer"
                          >
                            Refresh Status
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Step 2: Workbook URL / ID & Controls */}
                <div className="lg:col-span-7 space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="sheets-url-input"
                      className="text-xs font-semibold text-[#111113] flex items-center gap-1.5"
                    >
                      <Link2 className="w-3.5 h-3.5 text-[#9A7209]" />
                      2. Google Sheets Workbook URL or Spreadsheet ID
                    </label>
                    <input
                      id="sheets-url-input"
                      type="text"
                      value={sheetsConfig.spreadsheetInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSheetsConfig((prev) => ({
                          ...prev,
                          spreadsheetInput: val,
                          spreadsheetId: parseSpreadsheetId(val) || '',
                        }));
                      }}
                      placeholder="https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit"
                      disabled={!configLoaded}
                      className="w-full px-3.5 py-2.5 text-xs font-mono-tabular bg-[#F7F6F2] border border-neutral-300 rounded-md text-[#111113] focus:outline-none focus:border-[#111113]"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500">
                      <span>
                        {parsedSpreadsheetId
                          ? `Parsed Spreadsheet ID: ${parsedSpreadsheetId}`
                          : 'Paste the full Google Sheets URL or the Spreadsheet ID'}
                      </span>
                      {sheetsConfig.spreadsheetTitle && (
                        <span className="font-semibold text-[#111113]">
                          Workbook: {sheetsConfig.spreadsheetTitle}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleTestConnection}
                      disabled={testingConn || !googleConnected || !parsedSpreadsheetId}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-neutral-300 text-[#111113] rounded-md hover:bg-neutral-50 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {testingConn ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5 text-[#9A7209]" />
                      )}
                      Test Connection
                    </button>

                    <button
                      type="button"
                      onClick={handleSaveConfig}
                      disabled={savingConfig || !configLoaded}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-neutral-300 text-[#111113] rounded-md hover:bg-neutral-50 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {savingConfig ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5 text-neutral-700" />
                      )}
                      Save Configuration
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSyncWorkbook(false)}
                      disabled={syncingSheets || !googleConnected || !parsedSpreadsheetId}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#111113] text-white rounded-md hover:bg-neutral-800 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {syncingSheets ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E2BE4E]" />
                      ) : (
                        <Cloud className="w-3.5 h-3.5 text-[#E2BE4E]" />
                      )}
                      Sync Now
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSyncWorkbook(true)}
                      disabled={syncingSheets || !googleConnected || !parsedSpreadsheetId}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#C9A227] text-[#111113] rounded-md hover:bg-[#b8921f] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${syncingSheets ? 'animate-spin' : ''}`} />
                      Refresh Data
                    </button>
                  </div>

                  {connectionTestedAt && (
                    <div className="text-[11px] font-mono-tabular text-neutral-500">
                      Last connection test: {connectionTestedAt}
                      {sheetsConfig.updatedAt ? ` · Saved config: ${sheetsConfig.updatedAt}` : ''}
                    </div>
                  )}
                </div>
              </div>

          {isAdmin && sheetsError && (
            <div className="border border-[#B91C1C]/30 bg-[#B91C1C]/5 text-[#B91C1C] rounded-md p-3.5 text-xs flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Google Sheets Error</div>
                <div className="mt-0.5 leading-relaxed">{sheetsError}</div>
              </div>
            </div>
          )}

          {isAdmin && sheetsStatusMsg && (
            <div className="border border-[#15803D]/30 bg-[#15803D]/5 text-[#15803D] rounded-md p-3.5 text-xs flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="leading-relaxed">{sheetsStatusMsg}</div>
            </div>
          )}

              {/* Step 3: Worksheet Tab Selection */}
          <div className="border border-neutral-200 rounded-md p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#111113]">
                  3. Worksheet Tab Selection
                </div>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  {discoveredTabs.length > 0
                    ? `Discovered ${discoveredTabs.length} tab(s): ${discoveredTabs.map((t) => t.title).join(', ')}`
                    : 'Run Test Connection to populate tabs directly from your spreadsheet, or enter exact tab names below.'}
                </p>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sheetsConfig.includeFormResponses}
                  onChange={(e) =>
                    setSheetsConfig((prev) => ({
                      ...prev,
                      includeFormResponses: e.target.checked,
                    }))
                  }
                  className="rounded border-neutral-300 accent-[#111113]"
                />
                <span>
                  Include &amp; deduplicate <code>Form Responses 1</code>
                </span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {(
                [
                  { key: 'rides', label: 'Rides Tab' },
                  { key: 'customers', label: 'Customers Tab' },
                  { key: 'drivers', label: 'Drivers Tab' },
                  { key: 'expenses', label: 'Expenses Tab' },
                  { key: 'feedback', label: 'Customer Feedback Tab' },
                  { key: 'formResponses', label: 'Form Responses Tab (Optional)' },
                ] as { key: keyof GoogleSheetsTabSelection; label: string }[]
              ).map((item) => {
                const disabled = item.key === 'formResponses' && !sheetsConfig.includeFormResponses;
                return (
                  <div key={item.key} className="space-y-1">
                    <label
                      htmlFor={`tab-select-${item.key}`}
                      className="block text-[11px] font-medium text-neutral-600"
                    >
                      {item.label}
                    </label>
                    {discoveredTabs.length > 0 ? (
                      <select
                        id={`tab-select-${item.key}`}
                        value={sheetsConfig.selectedTabs[item.key]}
                        disabled={disabled}
                        onChange={(e) => handleTabSelectionChange(item.key, e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs bg-[#F7F6F2] border border-neutral-200 rounded text-[#111113] focus:outline-none focus:border-[#111113] disabled:opacity-50"
                      >
                        <option value="">-- Select worksheet tab --</option>
                        {discoveredTabs.map((t) => (
                          <option key={t.title} value={t.title}>
                            {t.title} ({t.headers.length} cols)
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        id={`tab-select-${item.key}`}
                        type="text"
                        value={sheetsConfig.selectedTabs[item.key]}
                        disabled={disabled}
                        onChange={(e) => handleTabSelectionChange(item.key, e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-[#F7F6F2] border border-neutral-200 rounded text-[#111113] focus:outline-none focus:border-[#111113] disabled:opacity-50"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Step 4: Column Mapping Editor */}
          <div className="border border-neutral-200 rounded-md overflow-hidden">
            <div className="px-4 py-3 bg-[#F7F6F2] border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#111113]">
                  4. Workbook Column Mapping ({activeMappingDef.label} &rarr; Tab:{' '}
                  <span className="font-mono-tabular text-[#9A7209]">
                    {selectedTabForMapping || '(unselected)'}
                  </span>
                  )
                </div>
                <p className="text-[11px] text-neutral-500">
                  Defaults match the external 150-ride GoSolid workbook columns. Adjust any column
                  header if your sheet uses different column names.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {discoveredTabs.length > 0 && (
                  <button
                    type="button"
                    onClick={handleAutoMatchHeaders}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-white border border-neutral-300 text-[#111113] rounded hover:bg-neutral-50 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3 text-[#9A7209]" />
                    Auto-Match Headers
                  </button>
                )}

                <div className="flex flex-wrap items-center gap-1 p-1 bg-neutral-200/70 rounded">
                  {(Object.keys(MAPPING_FIELD_DEFS) as GoogleSheetsEntityKey[]).map((key) => {
                    if (key === 'formResponses' && !sheetsConfig.includeFormResponses) return null;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setMappingEntityTab(key)}
                        className={`px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                          mappingEntityTab === key
                            ? 'bg-[#111113] text-white'
                            : 'text-neutral-700 hover:text-neutral-950'
                        }`}
                      >
                        {MAPPING_FIELD_DEFS[key].label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-80 overflow-y-auto">
              {activeMappingDef.fields.map((field) => {
                const currentVal =
                  (sheetsConfig.columnMappings[mappingEntityTab] as Record<string, string>)[
                    field.key
                  ] || '';
                const datalistId = `headers-${mappingEntityTab}-${field.key}`;
                return (
                  <div key={field.key} className="space-y-1">
                    <label
                      htmlFor={`map-${mappingEntityTab}-${field.key}`}
                      className="flex items-center justify-between text-[11px]"
                    >
                      <span className="font-mono-tabular font-semibold text-[#111113]">
                        {field.label}
                        {field.required && <span className="text-[#B91C1C]"> *</span>}
                      </span>
                      {field.hint && (
                        <span className="text-neutral-400 truncate max-w-[140px]">
                          {field.hint}
                        </span>
                      )}
                    </label>
                    <input
                      id={`map-${mappingEntityTab}-${field.key}`}
                      type="text"
                      list={datalistId}
                      value={currentVal}
                      onChange={(e) =>
                        handleMappingFieldChange(mappingEntityTab, field.key, e.target.value)
                      }
                      placeholder={field.required ? 'Required sheet column' : 'Optional (blank if N/A)'}
                      className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-white border border-neutral-200 rounded text-[#111113] focus:outline-none focus:border-[#111113]"
                    />
                    {discoveredHeadersForActiveTab.length > 0 && (
                      <datalist id={datalistId}>
                        {discoveredHeadersForActiveTab.map((h) => (
                          <option key={h} value={h} />
                        ))}
                      </datalist>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Step 5: Staged Sync Reconciliation & Validation Preview (Safeguard before replacing Demo Dataset) */}
          {stagedSync && (
            <div className="border-2 border-[#C9A227] bg-[#F7F6F2] rounded-lg p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-[#9A7209]">
                    Pre-Activation Reconciliation &amp; Validation Check
                  </div>
                  <h4 className="font-display text-base font-bold text-[#111113] mt-0.5">
                    Ready to Activate &ldquo;{stagedSync.reconciliation.spreadsheetTitle}&rdquo;
                  </h4>
                  <p className="text-xs text-neutral-600 mt-0.5">
                    Synced at {stagedSync.reconciliation.syncedAt}. Active dashboard remains on{' '}
                    <strong>{metadata.dataMode}</strong> until you confirm below.
                  </p>
                </div>

                <div className="text-xs font-mono-tabular text-right">
                  <div
                    className={
                      stagedSync.validation.errorCount === 0
                        ? 'text-[#15803D] font-semibold'
                        : 'text-[#B91C1C] font-semibold'
                    }
                  >
                    {stagedSync.validation.errorCount} Errors ·{' '}
                    {stagedSync.validation.warningCount} Warnings
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center bg-white border border-neutral-200 rounded-md p-3 text-xs">
                <div>
                  <div className="font-mono-tabular font-bold text-base text-[#111113]">
                    {stagedSync.reconciliation.counts.rides}
                  </div>
                  <div className="text-[11px] text-neutral-500">Rides</div>
                </div>
                <div>
                  <div className="font-mono-tabular font-bold text-base text-[#111113]">
                    {stagedSync.reconciliation.counts.customers}
                  </div>
                  <div className="text-[11px] text-neutral-500">Customers</div>
                </div>
                <div>
                  <div className="font-mono-tabular font-bold text-base text-[#111113]">
                    {stagedSync.reconciliation.counts.drivers}
                  </div>
                  <div className="text-[11px] text-neutral-500">Drivers</div>
                </div>
                <div>
                  <div className="font-mono-tabular font-bold text-base text-[#111113]">
                    {stagedSync.reconciliation.counts.expenses}
                  </div>
                  <div className="text-[11px] text-neutral-500">Expenses</div>
                </div>
                <div>
                  <div className="font-mono-tabular font-bold text-base text-[#111113]">
                    {stagedSync.reconciliation.counts.feedback}
                  </div>
                  <div className="text-[11px] text-neutral-500">Feedback</div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="bg-white border border-neutral-200 rounded p-3">
                  <div className="text-neutral-500">Completed Base Fare (Fare_USD)</div>
                  <div className="font-mono-tabular font-bold text-sm text-[#111113] mt-0.5">
                    ${stagedSync.reconciliation.completedFareTotalUsd.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </div>
                </div>
                <div className="bg-white border border-neutral-200 rounded p-3">
                  <div className="text-neutral-500">Separately Collected Tips (Tip_USD)</div>
                  <div className="font-mono-tabular font-bold text-sm text-[#111113] mt-0.5">
                    ${stagedSync.reconciliation.completedTipTotalUsd.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </div>
                </div>
                <div className="bg-white border border-neutral-200 rounded p-3">
                  <div className="text-neutral-500">
                    Total Charged — Ride Fare (Total_Charged_USD)
                  </div>
                  <div className="font-mono-tabular font-bold text-sm text-[#111113] mt-0.5">
                    ${stagedSync.reconciliation.completedTotalChargedUsd.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </div>
                </div>
              </div>

              {stagedSync.reconciliation.notes.length > 0 && (
                <ul className="list-disc pl-5 text-xs text-neutral-700 space-y-1">
                  {stagedSync.reconciliation.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              )}

              {stagedSync.reconciliation.missingRequiredMappings.length > 0 && (
                <div className="bg-[#B91C1C]/10 border border-[#B91C1C]/30 rounded p-3 text-xs text-[#B91C1C]">
                  <ShieldAlert className="w-4 h-4 inline mr-1.5" />
                  Missing required column mappings:{' '}
                  {stagedSync.reconciliation.missingRequiredMappings.join(', ')}
                </div>
              )}

              {stagedZeroFareRides.length > 0 && (
                <div
                  className={`bg-white border rounded-md overflow-hidden ${
                    stagedSync.reconciliation.zeroFareErrorCount > 0
                      ? 'border-[#B91C1C]/30'
                      : 'border-[#15803D]/30'
                  }`}
                >
                  <div
                    className={`px-3.5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs ${
                      stagedSync.reconciliation.zeroFareErrorCount > 0
                        ? 'bg-[#B91C1C]/5 border-[#B91C1C]/20'
                        : 'bg-[#15803D]/5 border-[#15803D]/20'
                    }`}
                  >
                    <div>
                      <span className="font-semibold text-[#111113]">
                        Zero-Fare Audit Table ({stagedZeroFareRides.length} records with Fare_USD
                        &le; 0 · {stagedSync.reconciliation.validZeroFareCancelledCount} valid
                        Cancelled · {stagedSync.reconciliation.zeroFareErrorCount} error
                        {stagedSync.reconciliation.zeroFareErrorCount === 1 ? '' : 's'})
                      </span>
                      <p className="text-[11px] text-neutral-600 mt-0.5">
                        Original Google Sheets values preserved unmodified. Cancelled rides with $0
                        Fare_USD, $0 Tip_USD, and $0 Total_Charged_USD are treated as valid.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-tabular">
                      <span className="text-[#B91C1C] font-semibold">
                        Completed: {stagedZeroFareStatusCounts.Completed}
                      </span>
                      <span>·</span>
                      <span className="text-[#9A7209] font-semibold">
                        Scheduled: {stagedZeroFareStatusCounts.Scheduled}
                      </span>
                      <span>·</span>
                      <span className="text-[#15803D] font-semibold">
                        Cancelled: {stagedZeroFareStatusCounts.Cancelled}
                      </span>
                      <span>·</span>
                      <span className="text-neutral-700 font-semibold">
                        No-Show: {stagedZeroFareStatusCounts['No-Show']}
                      </span>
                    </div>
                  </div>
                  <div className="max-h-64 overflow-y-auto overflow-x-auto">
                    <table className="w-full text-left text-[11px] border-collapse">
                      <thead>
                        <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                          <th className="py-2 px-3 whitespace-nowrap">Ride_ID</th>
                          <th className="py-2 px-3 whitespace-nowrap">Booking_Date</th>
                          <th className="py-2 px-3 whitespace-nowrap">Customer_Name</th>
                          <th className="py-2 px-3 whitespace-nowrap">Ride_Status</th>
                          <th className="py-2 px-3 text-right whitespace-nowrap">Fare_USD</th>
                          <th className="py-2 px-3 text-right whitespace-nowrap">Tip_USD</th>
                          <th className="py-2 px-3 text-right whitespace-nowrap">
                            Total_Charged_USD
                          </th>
                          <th className="py-2 px-3">Validation Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-100">
                        {stagedZeroFareRides.map((r) => {
                          const isValidZeroCancelled =
                            r.status === 'Cancelled' &&
                            r.fare === 0 &&
                            (r.tipUsd === undefined || r.tipUsd === 0) &&
                            (r.totalChargedUsd === undefined || r.totalChargedUsd === 0);
                          let assessment = '';
                          let assessmentCls = 'text-neutral-700';
                          if (isValidZeroCancelled) {
                            assessment =
                              'Valid (Cancelled ride with $0 Fare_USD, $0 Tip_USD, $0 Total_Charged_USD)';
                            assessmentCls = 'text-[#15803D] font-semibold';
                          } else if (r.status === 'Completed') {
                            assessment = 'Error — Completed trip requires Fare_USD > 0';
                            assessmentCls = 'text-[#B91C1C] font-semibold';
                          } else {
                            assessment = `Error — Invalid Fare_USD (${String(r.fare)}) on ${r.status} ride`;
                            assessmentCls = 'text-[#B91C1C] font-semibold';
                          }

                          return (
                            <tr key={r.rideId || `${r.bookingDate}-${r.customerName}`}>
                              <td className="py-1.5 px-3 font-mono-tabular font-semibold text-[#111113] whitespace-nowrap">
                                {r.rideId || '(blank)'}
                              </td>
                              <td className="py-1.5 px-3 font-mono-tabular text-neutral-600 whitespace-nowrap">
                                {r.bookingDate || '(blank)'}
                              </td>
                              <td className="py-1.5 px-3 text-neutral-800 whitespace-nowrap">
                                {r.customerName || '(blank)'}
                              </td>
                              <td
                                className={`py-1.5 px-3 font-semibold whitespace-nowrap ${
                                  r.status === 'Completed'
                                    ? 'text-[#B91C1C]'
                                    : r.status === 'Scheduled'
                                    ? 'text-[#9A7209]'
                                    : 'text-neutral-700'
                                }`}
                              >
                                {r.status}
                              </td>
                              <td className="py-1.5 px-3 text-right font-mono-tabular whitespace-nowrap">
                                {Number.isFinite(r.fare) ? `$${r.fare.toFixed(2)}` : String(r.fare)}
                              </td>
                              <td className="py-1.5 px-3 text-right font-mono-tabular whitespace-nowrap">
                                {r.tipUsd !== undefined ? `$${r.tipUsd.toFixed(2)}` : '—'}
                              </td>
                              <td className="py-1.5 px-3 text-right font-mono-tabular whitespace-nowrap">
                                {r.totalChargedUsd !== undefined
                                  ? `$${r.totalChargedUsd.toFixed(2)}`
                                  : '—'}
                              </td>
                              <td className={`py-1.5 px-3 ${assessmentCls}`}>{assessment}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {stagedSync.validation.issues.length > 0 && (
                <div className="bg-white border border-neutral-200 rounded max-h-44 overflow-y-auto">
                  <table className="w-full text-left text-[11px] border-collapse">
                    <thead>
                      <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                        <th className="py-2 px-3">Entity</th>
                        <th className="py-2 px-3">Severity</th>
                        <th className="py-2 px-3">Record</th>
                        <th className="py-2 px-3">Message</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {stagedSync.validation.issues.slice(0, 25).map((iss) => (
                        <tr key={iss.id}>
                          <td className="py-1.5 px-3 font-medium">{iss.entity}</td>
                          <td
                            className={`py-1.5 px-3 font-semibold ${
                              iss.severity === 'error' ? 'text-[#B91C1C]' : 'text-[#9A7209]'
                            }`}
                          >
                            {iss.severity.toUpperCase()}
                          </td>
                          <td className="py-1.5 px-3 font-mono-tabular">{iss.recordId}</td>
                          <td className="py-1.5 px-3 text-neutral-700">{iss.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleConfirmActivateLive}
                  disabled={
                    activatingLive ||
                    stagedSync.validation.errorCount > 0 ||
                    stagedSync.reconciliation.missingRequiredMappings.length > 0
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#111113] text-white rounded-md hover:bg-neutral-800 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {activatingLive && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E2BE4E]" />}
                  Activate Live Data Mode
                </button>
                <button
                  type="button"
                  onClick={() => setStagedSync(null)}
                  className="px-4 py-2 text-xs font-medium bg-white border border-neutral-300 text-neutral-700 rounded-md hover:bg-neutral-50 cursor-pointer"
                >
                  Cancel (Keep Current Dataset)
                </button>
                {stagedSync.validation.errorCount > 0 && (
                  <span className="text-xs text-[#B91C1C]">
                    Resolve validation errors or check column mappings before activating Live Data
                    Mode.
                  </span>
                )}
              </div>
            </div>
          )}
            </>
          )}
        </div>
      </section>

      {/* Active App Dataset vs Separate External Google Sheets Workbook */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-neutral-200/90 rounded-lg p-6 space-y-4">
          <div className="flex items-baseline justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-[#111113]">
                Active Platform Dataset ({metadata.dataMode})
              </h3>
              <p className="text-xs text-neutral-500 mt-0.5">{metadata.sourceName}</p>
            </div>
            <span className="text-xs font-semibold text-[#15803D]">Active in Session</span>
          </div>

          <div className="grid grid-cols-5 gap-2 text-center bg-[#F7F6F2] p-3.5 rounded-md text-xs">
            <div>
              <div className="font-mono-tabular font-bold text-lg text-[#111113]">
                {workbook.rides.length}
              </div>
              <div className="text-[11px] text-neutral-500">Rides</div>
            </div>
            <div>
              <div className="font-mono-tabular font-bold text-lg text-[#111113]">
                {workbook.customers.length}
              </div>
              <div className="text-[11px] text-neutral-500">Customers</div>
            </div>
            <div>
              <div className="font-mono-tabular font-bold text-lg text-[#111113]">
                {workbook.drivers.length}
              </div>
              <div className="text-[11px] text-neutral-500">Drivers</div>
            </div>
            <div>
              <div className="font-mono-tabular font-bold text-lg text-[#111113]">
                {workbook.expenses.length}
              </div>
              <div className="text-[11px] text-neutral-500">Expenses</div>
            </div>
            <div>
              <div className="font-mono-tabular font-bold text-lg text-[#111113]">
                {workbook.feedback.length}
              </div>
              <div className="text-[11px] text-neutral-500">Feedback</div>
            </div>
          </div>

          <p className="text-xs text-neutral-600 leading-relaxed">
            All seven dashboard sections reconcile strictly against this single active dataset.
            Demonstration records are kept isolated and never silently merged with external workbooks.
          </p>
        </div>

        <div className="bg-white border border-neutral-200/90 rounded-lg p-6 space-y-4">
          <div className="flex items-baseline justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-[#111113]">
                External Google Sheets Workbook (Target Blueprint)
              </h3>
              <p className="text-xs text-neutral-500 mt-0.5">
                {metadata.isLiveConnected
                  ? metadata.sourceName
                  : metadata.externalWorkbookReference.workbookName}
              </p>
            </div>
            <span
              className={`text-xs font-semibold ${
                metadata.isLiveConnected ? 'text-[#15803D]' : 'text-[#B91C1C]'
              }`}
            >
              {metadata.externalWorkbookReference.connectionStatus}
            </span>
          </div>

          <div className="grid grid-cols-5 gap-2 text-center bg-neutral-50 border border-neutral-200 p-3.5 rounded-md text-xs">
            <div>
              <div className="font-mono-tabular font-bold text-lg text-neutral-700">
                {metadata.isLiveConnected
                  ? workbook.rides.length
                  : metadata.externalWorkbookReference.expectedRecordCounts.rides}
              </div>
              <div className="text-[11px] text-neutral-500">Rides</div>
            </div>
            <div>
              <div className="font-mono-tabular font-bold text-lg text-neutral-700">
                {metadata.isLiveConnected
                  ? workbook.customers.length
                  : metadata.externalWorkbookReference.expectedRecordCounts.customers}
              </div>
              <div className="text-[11px] text-neutral-500">Customers</div>
            </div>
            <div>
              <div className="font-mono-tabular font-bold text-lg text-neutral-700">
                {metadata.isLiveConnected
                  ? workbook.drivers.length
                  : metadata.externalWorkbookReference.expectedRecordCounts.drivers}
              </div>
              <div className="text-[11px] text-neutral-500">Drivers</div>
            </div>
            <div>
              <div className="font-mono-tabular font-bold text-lg text-neutral-700">
                {metadata.isLiveConnected
                  ? workbook.expenses.length
                  : metadata.externalWorkbookReference.expectedRecordCounts.expenses}
              </div>
              <div className="text-[11px] text-neutral-500">Expenses</div>
            </div>
            <div>
              <div className="font-mono-tabular font-bold text-lg text-neutral-700">
                {metadata.isLiveConnected
                  ? workbook.feedback.length
                  : metadata.externalWorkbookReference.expectedRecordCounts.feedback}
              </div>
              <div className="text-[11px] text-neutral-500">Feedback</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-neutral-600">
              Additional tabs: {metadata.externalWorkbookReference.additionalTabs.join(', ')}
            </span>
            {metadata.lastSyncedAt && (
              <span className="text-xs font-mono-tabular text-neutral-500">
                Last synced: {metadata.lastSyncedAt}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Data Import & Snapshot Replacement */}
      <section className="bg-white border border-neutral-200/90 rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-[#111113]">
              Workbook Snapshot Import &amp; Export
            </h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              Upload a validated JSON workbook export to test replacement in-session without
              silently merging datasets
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleDownloadJsonSnapshot}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-neutral-300 text-neutral-900 rounded-md hover:bg-neutral-50 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download JSON Template
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
              aria-label="Upload workbook JSON file"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#111113] text-white rounded-md hover:bg-neutral-800 transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#E2BE4E]" />
              Upload Workbook JSON
            </button>
          </div>
        </div>

        {importErrors.length > 0 && (
          <div className="border border-[#B91C1C]/30 bg-[#B91C1C]/5 rounded-md p-4 space-y-1 text-xs text-[#B91C1C]">
            <div className="font-semibold">Import Validation Errors</div>
            <ul className="list-disc pl-5 space-y-0.5">
              {importErrors.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {pendingImport && (
          <div className="border border-[#C9A227] bg-[#F7F6F2] rounded-md p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-[#111113]">
                Ready to Replace Active Dataset with &ldquo;{pendingImport.fileName}&rdquo;
              </div>
              <span className="font-mono-tabular text-neutral-600">
                {pendingImport.workbook.rides.length} rides ·{' '}
                {pendingImport.workbook.expenses.length} expenses ·{' '}
                {pendingImport.workbook.feedback.length} feedback ·{' '}
                {pendingImport.report.totalIssues} validation issue(s)
              </span>
            </div>
            <p className="text-neutral-600">
              Confirming will replace the active dataset in this browser session. It will not merge
              with the existing workbook.
            </p>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleConfirmImport}
                className="px-4 py-2 font-semibold bg-[#111113] text-white rounded hover:bg-neutral-800 cursor-pointer"
              >
                Confirm Dataset Replacement
              </button>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="px-4 py-2 font-medium bg-white border border-neutral-300 text-neutral-700 rounded hover:bg-neutral-50 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Data Validation & Quality Checks */}
      <section className="bg-white border border-neutral-200/90 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            {validationReport.totalIssues === 0 ? (
              <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-[#B91C1C]" />
            )}
            <div>
              <h3 className="font-display text-base font-semibold text-[#111113]">
                Active Dataset Audit ({workbook.rides.length}-Ride {metadata.dataMode} Dataset)
              </h3>
              <p className="text-xs text-neutral-500">
                {metadata.isLiveConnected
                  ? 'Audits the active live-synced Google Sheets records'
                  : 'Audits the active in-session demonstration records only — does NOT validate a disconnected external Google Sheets workbook'}{' '}
                · Last checked: {validationReport.checkedAt} · Duplicates:{' '}
                {validationReport.duplicateCount} · Missing/Invalid:{' '}
                {validationReport.missingOrInvalidCount}
              </p>
            </div>
          </div>
          <div className="text-xs font-mono-tabular">
            <span
              className={
                validationReport.errorCount === 0
                  ? 'text-[#15803D] font-semibold'
                  : 'text-[#B91C1C] font-semibold'
              }
            >
              {validationReport.errorCount} Errors
            </span>
            <span className="mx-2 text-neutral-300">·</span>
            <span className="text-neutral-700 font-semibold">
              {validationReport.warningCount} Warnings
            </span>
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {validationReport.summaryByEntity.map((row) => (
              <div key={row.entity} className="border border-neutral-200 rounded-md p-3 text-xs">
                <div className="font-semibold text-[#111113]">{row.entity}</div>
                <div className="font-mono-tabular text-neutral-600 mt-1">
                  {row.recordCount} records
                </div>
                <div className="font-mono-tabular text-[11px] mt-1">
                  <span
                    className={
                      row.errorCount === 0 ? 'text-[#15803D]' : 'text-[#B91C1C] font-semibold'
                    }
                  >
                    {row.errorCount} errors
                  </span>
                  {' · '}
                  <span className="text-neutral-500">{row.warningCount} warn</span>
                </div>
              </div>
            ))}
          </div>

          {validationReport.issues.length === 0 ? (
            <div className="text-xs text-[#15803D] bg-[#15803D]/5 border border-[#15803D]/20 rounded-md p-3.5 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>
                Active {workbook.rides.length}-ride workbook passed schema, uniqueness, date format,
                fare/amount, and referential integrity checks.
              </span>
            </div>
          ) : (
            <div className="overflow-x-auto border border-neutral-200 rounded-md">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600 font-semibold">
                    <th className="py-2.5 px-4">Entity</th>
                    <th className="py-2.5 px-4">Severity</th>
                    <th className="py-2.5 px-4">Record ID</th>
                    <th className="py-2.5 px-4">Field</th>
                    <th className="py-2.5 px-4">Issue Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {validationReport.issues.map((iss) => (
                    <tr key={iss.id}>
                      <td className="py-2.5 px-4 font-medium text-neutral-900">{iss.entity}</td>
                      <td
                        className={`py-2.5 px-4 font-semibold ${
                          iss.severity === 'error' ? 'text-[#B91C1C]' : 'text-[#9A7209]'
                        }`}
                      >
                        {iss.severity.toUpperCase()}
                      </td>
                      <td className="py-2.5 px-4 font-mono-tabular">{iss.recordId}</td>
                      <td className="py-2.5 px-4 font-mono-tabular text-neutral-600">
                        {iss.field}
                      </td>
                      <td className="py-2.5 px-4 text-neutral-700">{iss.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Field & Column Mapping Reference */}
      <section className="bg-white border border-neutral-200/90 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-[#9A7209]" />
            <div>
              <h3 className="font-display text-base font-semibold text-[#111113]">
                Field &amp; Column Mapping Contract
              </h3>
              <p className="text-xs text-neutral-500">
                Standard reconciliation rules for Google Sheets &amp; Google Forms tab columns
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-neutral-100 rounded-md">
            {metadata.sheetSchemaMapping.map((tab) => (
              <button
                key={tab.tabName}
                type="button"
                onClick={() => setSelectedSchemaTab(tab.tabName)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  selectedSchemaTab === tab.tabName
                    ? 'bg-[#111113] text-white'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {tab.tabName}
              </button>
            ))}
          </div>
        </div>

        {activeSchemaTab && (
          <div className="space-y-0">
            {activeSchemaTab.schemaCaveats && activeSchemaTab.schemaCaveats.length > 0 && (
              <div className="px-6 py-3 bg-[#F7F6F2] border-b border-neutral-200 text-xs space-y-1">
                <div className="font-semibold text-[#9A7209]">
                  External Workbook Mapping Notes ({activeSchemaTab.tabName})
                </div>
                <ul className="list-disc pl-4 space-y-0.5 text-neutral-700">
                  {activeSchemaTab.schemaCaveats.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600 font-semibold">
                    <th className="py-2.5 px-6">App Property / Target</th>
                    <th className="py-2.5 px-4">External Workbook Column</th>
                    <th className="py-2.5 px-4">Expected Format</th>
                    <th className="py-2.5 px-4">Required</th>
                    <th className="py-2.5 px-6">Mapping &amp; Reconciliation Rule</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {activeSchemaTab.fieldMappings.map((m) => (
                    <tr key={`${m.appField}-${m.sheetColumn}`} className="hover:bg-[#F7F6F2]">
                      <td className="py-2.5 px-6 font-mono-tabular font-semibold text-[#111113]">
                        {m.appField}
                      </td>
                      <td className="py-2.5 px-4 font-mono-tabular text-[#9A7209] font-medium">
                        {m.sheetColumn}
                      </td>
                      <td className="py-2.5 px-4 font-mono-tabular text-neutral-600">
                        {m.dataType}
                      </td>
                      <td className="py-2.5 px-4 text-neutral-700">
                        {m.required ? 'Required' : 'Optional'}
                      </td>
                      <td className="py-2.5 px-6 text-neutral-600">{m.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Sync & Validation History */}
      <section className="bg-white border border-neutral-200/90 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-[#111113]">
              Sync &amp; Validation History
            </h3>
            <p className="text-xs text-neutral-500">
              Chronological audit log of workbook loads, validation checks, imports, and Google
              Sheets sync operations
            </p>
          </div>
          <span className="text-xs font-mono-tabular text-neutral-500">
            {syncHistory.length} event{syncHistory.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600 font-semibold">
                <th className="py-2.5 px-6">Timestamp</th>
                <th className="py-2.5 px-4">Mode</th>
                <th className="py-2.5 px-4">Action</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-6">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {syncHistory.map((ev) => (
                <tr key={ev.id} className="hover:bg-[#F7F6F2]">
                  <td className="py-2.5 px-6 font-mono-tabular text-neutral-600 whitespace-nowrap">
                    {ev.timestamp}
                  </td>
                  <td className="py-2.5 px-4 text-neutral-800 whitespace-nowrap">{ev.mode}</td>
                  <td className="py-2.5 px-4 font-medium text-neutral-900 whitespace-nowrap">
                    {ev.action}
                  </td>
                  <td
                    className={`py-2.5 px-4 font-semibold whitespace-nowrap ${
                      ev.status === 'Succeeded (Local)' || ev.status === 'Succeeded (Live)'
                        ? 'text-[#15803D]'
                        : ev.status === 'Validation Warning'
                        ? 'text-[#9A7209]'
                        : 'text-[#B91C1C]'
                    }`}
                  >
                    {ev.status}
                  </td>
                  <td className="py-2.5 px-6 text-neutral-600">{ev.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
