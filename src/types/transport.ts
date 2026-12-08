export type NavSection =
  | 'overview'
  | 'rides'
  | 'financial'
  | 'cx'
  | 'insights'
  | 'reports'
  | 'automation'
  | 'data';

export type RideStatus = 'Completed' | 'Scheduled' | 'Cancelled' | 'No-Show';

export type ServiceType =
  | 'Airport Transfer'
  | 'Corporate Chauffeur'
  | 'Point-to-Point Private'
  | 'Hourly Charter';

export type KnownVehicleClass =
  | 'Cadillac Escalade ESV'
  | 'Chevrolet Suburban Premier'
  | 'Mercedes-Benz S580'
  | 'Lincoln Navigator L'
  | 'Mercedes-Benz Sprinter Executive';

export type VehicleClass = KnownVehicleClass | (string & {});

export type AccountType = 'Corporate' | 'Private' | 'Hospitality' | 'Unspecified';

export type KnownExpenseCategory =
  | 'Driver Payouts & Contractors'
  | 'Fuel & Charging'
  | 'Commercial Auto Insurance'
  | 'Fleet Maintenance & Detailing'
  | 'Tolls & Airport Permits'
  | 'Dispatch & Admin';

export type ExpenseCategory = KnownExpenseCategory | (string & {});

export interface Customer {
  customerId: string;
  name: string;
  accountType?: AccountType;
  homeCity?: string;
  preferredAirport?: 'BWI' | 'DCA' | 'IAD' | string;
  joinedDate?: string;
  email?: string;
  phone?: string;
}

export interface Driver {
  driverId: string;
  name: string;
  vehicle: VehicleClass;
  vehiclePlate?: string;
  licenseTier?: 'CDL-P' | 'Chauffeur Class B' | string;
  activeSince?: string;
  status?: 'Active' | 'Reserve' | string;
}

export interface Ride {
  rideId: string;
  bookingDate: string;
  rideDate: string;
  hasSeparateRideDate?: boolean;
  pickupTime: string;
  monthKey: string; // YYYY-MM
  customerId: string;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  pickupLocation: string;
  destinationLocation: string;
  serviceType: ServiceType;
  driverId: string;
  driverName: string;
  vehicle: VehicleClass;
  vehiclePlate?: string;
  status: RideStatus;
  paymentMethod?: string;
  fare: number;
  tipUsd?: number;
  totalChargedUsd?: number;
  distanceMiles: number;
  cancellationReason?: string;
  followUpSent?: 'Yes' | '';
}

export interface Expense {
  expenseId: string;
  date: string;
  monthKey: string; // YYYY-MM
  category: ExpenseCategory;
  vendor: string;
  description: string;
  amount: number;
  driverId?: string;
  paymentStatus?: string;
  vehicleRef?: string;
}

export interface FeedbackEntry {
  feedbackId: string;
  rideId: string;
  customerId: string;
  customerName: string;
  driverId: string;
  driverName: string;
  vehicle: VehicleClass;
  routeSummary: string;
  submittedDate: string;
  monthKey: string; // YYYY-MM
  overallRating: number;
  punctualityRating: number;
  vehicleConditionRating: number;
  driverProfessionalismRating: number;
  wouldRecommend: boolean;
  comment: string;
}

export interface WorkbookDataset {
  customers: Customer[];
  drivers: Driver[];
  rides: Ride[];
  expenses: Expense[];
  feedback: FeedbackEntry[];
}

export interface NavigationTarget {
  section: NavSection;
  anchorId?: string;
  rideStatusFilter?: 'All' | RideStatus | 'Cancelled & No-Show';
  rideServiceFilter?: 'All' | ServiceType;
  rideSearchQuery?: string;
  cxFilter?: 'all' | '5' | '4' | '3_or_less' | 'flagged' | 'not_recommend';
  focusBanner?: string;
  requestId?: number;
}

export interface SheetFieldMapping {
  appField: string;
  sheetColumn: string;
  dataType: string;
  required: boolean;
  notes: string;
}

export interface SheetTabSchema {
  tabName: string;
  primaryKey: string;
  columns: string[];
  fieldMappings: SheetFieldMapping[];
  schemaCaveats?: string[];
}

export interface DataSourceMetadata {
  sourceName: string;
  sourceType: 'demonstration_workbook' | 'imported_snapshot' | 'google_sheets';
  dataMode: 'Demo Mode' | 'Imported Demo Snapshot' | 'Live Data Mode';
  isLiveConnected: boolean;
  isDemonstrationData: boolean;
  periodLabel: string;
  disclaimer: string;
  spreadsheetId?: string;
  lastSyncedAt?: string;
  usesBookingDateAsPeriod?: boolean;
  externalWorkbookReference: {
    workbookName: string;
    expectedRecordCounts: {
      rides: number;
      customers: number;
      drivers: number;
      expenses: number;
      feedback: number;
    };
    additionalTabs: string[];
    connectionStatus: 'Not Connected' | 'Connected' | 'Error';
  };
  sheetSchemaMapping: SheetTabSchema[];
}

export type ValidationSeverity = 'error' | 'warning';

export interface ValidationIssue {
  id: string;
  entity: 'Rides' | 'Expenses' | 'Feedback' | 'Customers' | 'Drivers';
  severity: ValidationSeverity;
  recordId: string;
  field: string;
  message: string;
}

export interface ValidationReport {
  checkedAt: string;
  totalIssues: number;
  errorCount: number;
  warningCount: number;
  duplicateCount: number;
  missingOrInvalidCount: number;
  issues: ValidationIssue[];
  summaryByEntity: {
    entity: 'Rides' | 'Expenses' | 'Feedback' | 'Customers' | 'Drivers';
    recordCount: number;
    errorCount: number;
    warningCount: number;
  }[];
}

export interface SyncHistoryEntry {
  id: string;
  timestamp: string;
  source: string;
  mode: DataSourceMetadata['dataMode'];
  action:
    | 'Initial Load'
    | 'Manual Validation Refresh'
    | 'File Import'
    | 'Dataset Reset'
    | 'Ride Status Edit'
    | 'Google Sheets Connection Test'
    | 'Google Sheets Config Saved'
    | 'Google Sheets Sync'
    | 'Server-Managed Live Load'
    | 'Google OAuth Connected'
    | 'Google OAuth Disconnected';
  status:
    | 'Succeeded (Local)'
    | 'Succeeded (Live)'
    | 'Validation Warning'
    | 'Blocked (Not Connected)'
    | 'Sync Error';
  summary: string;
}

export type GoogleSheetsEntityKey =
  | 'rides'
  | 'customers'
  | 'drivers'
  | 'expenses'
  | 'feedback'
  | 'formResponses';

export interface GoogleSheetsTabSelection {
  rides: string;
  customers: string;
  drivers: string;
  expenses: string;
  feedback: string;
  formResponses: string;
}

export interface GoogleSheetsColumnMapping {
  rides: {
    rideId: string;
    bookingDate: string;
    bookingTime: string;
    customerId: string;
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    pickupLocation: string;
    destinationLocation: string;
    driverId: string;
    driverName: string;
    vehicle: string;
    vehiclePlate: string;
    status: string;
    paymentMethod: string;
    fare: string;
    tipUsd: string;
    totalChargedUsd: string;
    followUpSent: string;
    serviceType: string;
    rideDate: string;
  };
  customers: {
    customerId: string;
    name: string;
    email: string;
    phone: string;
    accountType: string;
  };
  drivers: {
    driverId: string;
    name: string;
    vehicle: string;
    vehiclePlate: string;
  };
  expenses: {
    expenseId: string;
    date: string;
    category: string;
    description: string;
    driverId: string;
    amount: string;
    paymentStatus: string;
  };
  feedback: {
    feedbackId: string;
    rideId: string;
    customerId: string;
    customerName: string;
    submittedDate: string;
    overallRating: string;
    punctualityRating: string;
    vehicleConditionRating: string;
    driverProfessionalismRating: string;
    wouldRecommend: string;
    comment: string;
  };
  formResponses: {
    timestamp: string;
    customerName: string;
    rideId: string;
    overallRating: string;
    punctualityRating: string;
    vehicleConditionRating: string;
    driverProfessionalismRating: string;
    wouldRecommend: string;
    comment: string;
  };
}

export interface GoogleSheetsDiscoveredTab {
  sheetId: number;
  title: string;
  index: number;
  rowCount: number;
  columnCount: number;
  headers: string[];
}

export interface GoogleSheetsSavedConfig {
  spreadsheetInput: string;
  spreadsheetId: string;
  spreadsheetTitle: string;
  selectedTabs: GoogleSheetsTabSelection;
  columnMappings: GoogleSheetsColumnMapping;
  includeFormResponses: boolean;
  updatedAt?: string;
}

export interface GoogleSheetsReconciliationSummary {
  spreadsheetId: string;
  spreadsheetTitle: string;
  syncedAt: string;
  counts: {
    rides: number;
    customers: number;
    drivers: number;
    expenses: number;
    feedback: number;
    formResponsesRaw: number;
    formResponsesMerged: number;
    formResponsesDeduplicated: number;
  };
  expectedCounts: {
    rides: number;
    customers: number;
    drivers: number;
    expenses: number;
    feedback: number;
  };
  usesBookingDateAsPeriod: boolean;
  completedFareTotalUsd: number;
  completedTipTotalUsd: number;
  completedTotalChargedUsd: number;
  zeroFareErrorCount: number;
  validZeroFareCancelledCount: number;
  missingRequiredMappings: string[];
  notes: string[];
}

export interface GoogleSheetsSyncResponse {
  workbook: WorkbookDataset;
  validation: ValidationReport;
  reconciliation: GoogleSheetsReconciliationSummary;
  discoveredTabs: GoogleSheetsDiscoveredTab[];
}

export type InsightPriority = 'High' | 'Medium' | 'Low';
export type InsightActionStatus = 'Pending' | 'In Progress' | 'Completed';

export interface BusinessInsight {
  id: string;
  category: 'Operations & Dispatch' | 'Revenue & Fleet Mix' | 'Cost Structure' | 'Customer Experience';
  priority: InsightPriority;
  title: string;
  metricHighlight: string;
  observation: string;
  whyItMatters: string;
  potentialImpact: string;
  suggestedAction: string;
  supportingFacts: string[];
  evidenceSection: NavSection;
  evidenceLabel: string;
  evidenceTarget: NavigationTarget;
}

export interface InsightHistoryEntry {
  id: string;
  timestamp: string;
  insightId: string;
  insightTitle: string;
  previousStatus: InsightActionStatus;
  newStatus: InsightActionStatus;
  periodLabel: string;
}

export type AutomationReadiness = 'Configured' | 'Tested' | 'Active';

export interface AutomationWorkflow {
  id: string;
  name: string;
  category: 'Customer Follow-Up' | 'Feedback Collection' | 'Executive Reporting' | 'Data Integration';
  readiness: AutomationReadiness;
  connectionBoundary: string;
  trigger: string;
  channel: string;
  executionState: string;
  description: string;
  steps: string[];
  futureSafeguards: string[];
  samplePayloadTitle: string;
  sampleRecipient: string;
  sampleMessagePreview: string;
  notes: string;
}
