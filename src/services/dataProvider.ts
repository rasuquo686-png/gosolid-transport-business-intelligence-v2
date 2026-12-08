import { DEMO_WORKBOOK, PLANNED_AUTOMATIONS } from '../data/demoWorkbook';
import {
  AutomationWorkflow,
  DataSourceMetadata,
  Expense,
  ExpenseCategory,
  FeedbackEntry,
  Ride,
  RideStatus,
  ServiceType,
  SheetTabSchema,
  ValidationIssue,
  ValidationReport,
  VehicleClass,
  WorkbookDataset,
} from '../types/transport';

export interface TransportDataProvider {
  getSourceMetadata(): DataSourceMetadata;
  fetchWorkbook(): Promise<WorkbookDataset>;
  fetchAutomations(): Promise<AutomationWorkflow[]>;
}

export const SHEET_SCHEMA_BLUEPRINT: SheetTabSchema[] = [
  {
    tabName: 'Rides',
    primaryKey: 'Ride_ID',
    columns: [
      'Ride_ID',
      'Booking_Date',
      'Booking_Time',
      'Customer_ID',
      'Customer_Name',
      'Customer_Email',
      'Customer_Phone',
      'Pickup_Location',
      'Dropoff_Location',
      'Driver_ID',
      'Driver_Name',
      'Vehicle_Type',
      'Vehicle_Plate',
      'Ride_Status',
      'Payment_Method',
      'Fare_USD',
      'Tip_USD',
      'Total_Charged_USD',
      'Follow_Up_Sent',
    ],
    fieldMappings: [
      { appField: 'rideId', sheetColumn: 'Ride_ID', dataType: 'string', required: true, notes: 'Unique ride identifier (primary key)' },
      { appField: 'bookingDate', sheetColumn: 'Booking_Date', dataType: 'YYYY-MM-DD', required: true, notes: 'Booking date ONLY — do NOT map to Ride_Date or describe as service date' },
      { appField: 'bookingTime (ext) / pickupTime (demo)', sheetColumn: 'Booking_Time', dataType: 'HH:MM', required: true, notes: 'Available time field in external Rides tab; do not invent a separate service pickup time' },
      { appField: 'customerId', sheetColumn: 'Customer_ID', dataType: 'string', required: true, notes: 'Foreign key to Customers.Customer_ID' },
      { appField: 'customerName', sheetColumn: 'Customer_Name', dataType: 'string', required: true, notes: 'Customer display name on booking row' },
      { appField: 'customerEmail (ext)', sheetColumn: 'Customer_Email', dataType: 'email string', required: false, notes: 'Contact email for post-ride follow-up (external workbook field)' },
      { appField: 'customerPhone (ext)', sheetColumn: 'Customer_Phone', dataType: 'phone string', required: false, notes: 'Contact phone number (external workbook field)' },
      { appField: 'pickupLocation', sheetColumn: 'Pickup_Location', dataType: 'string', required: true, notes: 'Origin / pickup hub or address' },
      { appField: 'destinationLocation', sheetColumn: 'Dropoff_Location', dataType: 'string', required: true, notes: 'Destination / drop-off location' },
      { appField: 'driverId', sheetColumn: 'Driver_ID', dataType: 'string', required: true, notes: 'Foreign key to Drivers.Driver_ID' },
      { appField: 'driverName', sheetColumn: 'Driver_Name', dataType: 'string', required: true, notes: 'Assigned driver name' },
      { appField: 'vehicle', sheetColumn: 'Vehicle_Type', dataType: 'string', required: true, notes: 'Assigned fleet vehicle class/model' },
      { appField: 'vehiclePlate (ext)', sheetColumn: 'Vehicle_Plate', dataType: 'string', required: false, notes: 'Vehicle tag/plate identifier (external workbook field)' },
      { appField: 'status', sheetColumn: 'Ride_Status', dataType: 'Completed | Scheduled | Cancelled | No-Show', required: true, notes: 'Watched by external n8n AUTO-01 workflow' },
      { appField: 'paymentMethod (ext)', sheetColumn: 'Payment_Method', dataType: 'string', required: false, notes: 'Payment method recorded on external booking' },
      { appField: 'fare', sheetColumn: 'Fare_USD', dataType: 'number (USD)', required: true, notes: 'Base fare kept strictly separate from Tip_USD and Total_Charged_USD. Zero-fare Cancelled rides with $0 Tip_USD and $0 Total_Charged_USD are valid; zero or negative fares on Completed rides, or zero-fare rides with non-zero tips/charges or other statuses, remain flagged as errors.' },
      { appField: 'tipUsd (ext)', sheetColumn: 'Tip_USD', dataType: 'number (USD)', required: false, notes: 'Separately collected gratuity; excluded from ride fare charged (Total_Charged_USD)' },
      { appField: 'totalChargedUsd (ext)', sheetColumn: 'Total_Charged_USD', dataType: 'number (USD)', required: false, notes: 'Ride fare charged excluding separately collected tips; kept separate from Fare_USD and Tip_USD' },
      { appField: 'followUpSent', sheetColumn: 'Follow_Up_Sent', dataType: 'Yes | blank', required: false, notes: 'Checked (must be blank) and set to Yes by external n8n AUTO-01' },
    ],
    schemaCaveats: [
      'No Ride_Date column exists in the external Rides tab. Never map Booking_Date to Ride_Date or describe booking date as service date.',
      'Booking_Time is the only available time column in the external Rides tab — do not invent a separate service pickup time.',
      'Tips are collected separately from ride fares. Keep Fare_USD, Tip_USD, and Total_Charged_USD as three separate fields, treat Total_Charged_USD as ride fare charged excluding tips, and do not warn when Fare_USD + Tip_USD differs from Total_Charged_USD.',
      'Zero-fare validation rule: Cancelled rides with Fare_USD = 0, Tip_USD = 0, and Total_Charged_USD = 0 are valid. Zero or negative fares on Completed rides remain errors, and zero-fare rides with non-zero tips or charges, or other statuses, remain subject to validation.',
    ],
  },
  {
    tabName: 'Customers',
    primaryKey: 'Customer_ID',
    columns: ['Customer_ID', 'Customer_Name', 'Email', 'Phone'],
    fieldMappings: [
      { appField: 'customerId', sheetColumn: 'Customer_ID', dataType: 'string', required: true, notes: 'Unique customer ID (20 records in external workbook)' },
      { appField: 'name', sheetColumn: 'Customer_Name', dataType: 'string', required: true, notes: 'Customer or account name' },
      { appField: 'email (ext)', sheetColumn: 'Email', dataType: 'email string', required: false, notes: 'Customer email address' },
      { appField: 'phone (ext)', sheetColumn: 'Phone', dataType: 'phone string', required: false, notes: 'Customer telephone number' },
    ],
    schemaCaveats: [
      'Account_Type, Home_City, Preferred_Airport, and Joined_Date exist in the 72-ride demo dataset only and are not columns in the external Customers tab.',
    ],
  },
  {
    tabName: 'Drivers',
    primaryKey: 'Driver_ID',
    columns: ['Driver_ID', 'Driver_Name', 'Vehicle_Type', 'Vehicle_Plate'],
    fieldMappings: [
      { appField: 'driverId', sheetColumn: 'Driver_ID', dataType: 'string', required: true, notes: 'Unique driver ID (6 records in external workbook)' },
      { appField: 'name', sheetColumn: 'Driver_Name', dataType: 'string', required: true, notes: 'Driver full name' },
      { appField: 'vehicle', sheetColumn: 'Vehicle_Type', dataType: 'string', required: true, notes: 'Assigned vehicle type' },
      { appField: 'vehiclePlate (ext)', sheetColumn: 'Vehicle_Plate', dataType: 'string', required: false, notes: 'Vehicle license plate' },
    ],
    schemaCaveats: [
      'License_Tier, Active_Since, and Status are demo-dataset fields only and are not columns in the external Drivers tab.',
    ],
  },
  {
    tabName: 'Expenses',
    primaryKey: 'Expense_ID',
    columns: [
      'Expense_ID',
      'Expense_Date',
      'Category',
      'Description',
      'Driver_ID',
      'Amount_USD',
      'Payment_Status',
    ],
    fieldMappings: [
      { appField: 'expenseId', sheetColumn: 'Expense_ID', dataType: 'string', required: true, notes: 'Unique expense entry ID (90 records in external workbook)' },
      { appField: 'date', sheetColumn: 'Expense_Date', dataType: 'YYYY-MM-DD', required: true, notes: 'Recorded expense transaction date' },
      { appField: 'category', sheetColumn: 'Category', dataType: 'string', required: true, notes: 'Operating cost category' },
      { appField: 'description', sheetColumn: 'Description', dataType: 'string', required: true, notes: 'Expense memo / description' },
      { appField: 'driverId (ext)', sheetColumn: 'Driver_ID', dataType: 'string (optional)', required: false, notes: 'Optional foreign key to Drivers.Driver_ID' },
      { appField: 'amount', sheetColumn: 'Amount_USD', dataType: 'number (USD)', required: true, notes: 'Expense dollar amount' },
      { appField: 'paymentStatus (ext)', sheetColumn: 'Payment_Status', dataType: 'string', required: false, notes: 'Payment settlement status (external workbook field)' },
    ],
    schemaCaveats: [
      'Unavailable in external Expenses tab: Vendor and Vehicle Scope fields do NOT exist in the external Google Sheets Expenses tab. They appear in the demo ledger only and must not be fabricated or presented as external workbook columns.',
    ],
  },
  {
    tabName: 'Feedback',
    primaryKey: 'Feedback_ID',
    columns: [
      'Feedback_ID',
      'Ride_ID',
      'Customer_ID',
      'Customer_Name',
      'Feedback_Date',
      'Overall_Rating',
      'Punctuality_Rating',
      'Vehicle_Condition_Rating',
      'Driver_Professionalism_Rating',
      'Would_Recommend',
      'Customer_Comment',
    ],
    fieldMappings: [
      { appField: 'feedbackId', sheetColumn: 'Feedback_ID', dataType: 'string', required: true, notes: 'Unique feedback ID (95 records in external Feedback tab)' },
      { appField: 'rideId', sheetColumn: 'Ride_ID', dataType: 'string', required: true, notes: 'Foreign key to Rides.Ride_ID' },
      { appField: 'customerId', sheetColumn: 'Customer_ID', dataType: 'string', required: true, notes: 'Foreign key to Customers.Customer_ID' },
      { appField: 'customerName', sheetColumn: 'Customer_Name', dataType: 'string', required: true, notes: 'Customer name on feedback record' },
      { appField: 'submittedDate', sheetColumn: 'Feedback_Date', dataType: 'YYYY-MM-DD', required: true, notes: 'Recorded feedback date' },
      { appField: 'overallRating', sheetColumn: 'Overall_Rating', dataType: '1–5 integer', required: true, notes: 'Overall experience rating' },
      { appField: 'punctualityRating', sheetColumn: 'Punctuality_Rating', dataType: '1–5 integer', required: true, notes: 'Driver punctuality rating' },
      { appField: 'vehicleConditionRating', sheetColumn: 'Vehicle_Condition_Rating', dataType: '1–5 integer', required: true, notes: 'Vehicle condition rating' },
      { appField: 'driverProfessionalismRating', sheetColumn: 'Driver_Professionalism_Rating', dataType: '1–5 integer', required: true, notes: 'Driver professionalism rating' },
      { appField: 'wouldRecommend', sheetColumn: 'Would_Recommend', dataType: 'Yes/No | boolean', required: true, notes: 'Recommendation response' },
      { appField: 'comment', sheetColumn: 'Customer_Comment', dataType: 'string', required: false, notes: 'Verbatim passenger comment' },
    ],
    schemaCaveats: [
      'When syncing both Feedback and Form Responses 1, deduplicate by Ride_ID + Timestamp/Feedback_Date to prevent double-counting feedback responses.',
    ],
  },
  {
    tabName: 'Form Responses 1',
    primaryKey: 'Ride ID + Timestamp',
    columns: [
      'Timestamp',
      'Customer Name',
      'Ride ID',
      'How would you rate your overall experience with GoSolid Transport?',
      "How would you rate the driver's punctuality?",
      'How would you rate the condition of the vehicle?',
      "How would you rate the driver's professionalism?",
      'Would you recommend GoSolid Transport to others?',
      'Please share any comments or suggestions about your ride.',
    ],
    fieldMappings: [
      { appField: 'submittedDate', sheetColumn: 'Timestamp', dataType: 'Google Forms Timestamp', required: true, notes: 'Auto-populated submission timestamp; paired with Ride ID for deduplication' },
      { appField: 'customerName', sheetColumn: 'Customer Name', dataType: 'string', required: true, notes: 'Submitted respondent name' },
      { appField: 'rideId', sheetColumn: 'Ride ID', dataType: 'string', required: true, notes: 'Used with Timestamp to match Rides and prevent double-counting with Feedback tab' },
      { appField: 'overallRating', sheetColumn: 'How would you rate your overall experience with GoSolid Transport?', dataType: '1–5 integer', required: true, notes: 'Google Forms rating question' },
      { appField: 'punctualityRating', sheetColumn: "How would you rate the driver's punctuality?", dataType: '1–5 integer', required: true, notes: 'Google Forms rating question' },
      { appField: 'vehicleConditionRating', sheetColumn: 'How would you rate the condition of the vehicle?', dataType: '1–5 integer', required: true, notes: 'Google Forms rating question' },
      { appField: 'driverProfessionalismRating', sheetColumn: "How would you rate the driver's professionalism?", dataType: '1–5 integer', required: true, notes: 'Google Forms rating question' },
      { appField: 'wouldRecommend', sheetColumn: 'Would you recommend GoSolid Transport to others?', dataType: 'Yes | No', required: true, notes: 'Google Forms recommendation question' },
      { appField: 'comment', sheetColumn: 'Please share any comments or suggestions about your ride.', dataType: 'string', required: false, notes: 'Google Forms open-ended comment' },
    ],
    schemaCaveats: [
      'Raw Form Responses 1 rows do NOT contain Feedback_ID or Customer_ID — never invent synthetic IDs before reconciliation.',
      'Prevent double-counting between Feedback and Form Responses 1 using composite Ride_ID + Timestamp deduplication.',
    ],
  },
];

export const EXTERNAL_WORKBOOK_BLUEPRINT: DataSourceMetadata['externalWorkbookReference'] = {
  workbookName: 'GoSolid Transport – Business Intelligence Database',
  expectedRecordCounts: {
    rides: 150,
    customers: 20,
    drivers: 6,
    expenses: 90,
    feedback: 95,
  },
  additionalTabs: ['START_HERE', 'Form Responses 1'],
  connectionStatus: 'Not Connected',
};

export function isValidIsoDate(val: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const dt = new Date(`${val}T00:00:00Z`);
  return !Number.isNaN(dt.getTime()) && dt.toISOString().startsWith(val);
}

export function validateWorkbookData(workbook: WorkbookDataset): ValidationReport {
  const issues: ValidationIssue[] = [];
  const checkedAt = new Date().toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const customerIds = new Set(workbook.customers.map((c) => c.customerId));
  const driverIds = new Set(workbook.drivers.map((d) => d.driverId));
  const rideIds = new Set<string>();

  // Validate Customers
  const seenCustomers = new Set<string>();
  workbook.customers.forEach((c) => {
    if (!c.customerId.trim()) {
      issues.push({
        id: `VAL-CUS-ID-${Math.random().toString(36).slice(2, 7)}`,
        entity: 'Customers',
        severity: 'error',
        recordId: '(blank)',
        field: 'customerId',
        message: 'Customer record is missing a Customer ID.',
      });
    } else if (seenCustomers.has(c.customerId)) {
      issues.push({
        id: `VAL-CUS-DUP-${c.customerId}`,
        entity: 'Customers',
        severity: 'error',
        recordId: c.customerId,
        field: 'customerId',
        message: `Duplicate Customer ID "${c.customerId}" detected.`,
      });
    }
    seenCustomers.add(c.customerId);
    if (!c.name.trim()) {
      issues.push({
        id: `VAL-CUS-NAME-${c.customerId}`,
        entity: 'Customers',
        severity: 'error',
        recordId: c.customerId,
        field: 'name',
        message: 'Customer name is blank.',
      });
    }
  });

  // Validate Drivers
  const seenDrivers = new Set<string>();
  workbook.drivers.forEach((d) => {
    if (!d.driverId.trim()) {
      issues.push({
        id: `VAL-DRV-ID-${Math.random().toString(36).slice(2, 7)}`,
        entity: 'Drivers',
        severity: 'error',
        recordId: '(blank)',
        field: 'driverId',
        message: 'Driver record is missing a Driver ID.',
      });
    } else if (seenDrivers.has(d.driverId)) {
      issues.push({
        id: `VAL-DRV-DUP-${d.driverId}`,
        entity: 'Drivers',
        severity: 'error',
        recordId: d.driverId,
        field: 'driverId',
        message: `Duplicate Driver ID "${d.driverId}" detected.`,
      });
    }
    seenDrivers.add(d.driverId);
  });

  // Validate Rides
  const seenRides = new Set<string>();
  workbook.rides.forEach((r, idx) => {
    const refId = r.rideId.trim() || `Row #${idx + 1}`;
    if (!r.rideId.trim()) {
      issues.push({
        id: `VAL-RID-ID-${idx}`,
        entity: 'Rides',
        severity: 'error',
        recordId: refId,
        field: 'rideId',
        message: 'Ride record is missing Ride ID.',
      });
    } else if (seenRides.has(r.rideId)) {
      issues.push({
        id: `VAL-RID-DUP-${r.rideId}-${idx}`,
        entity: 'Rides',
        severity: 'error',
        recordId: r.rideId,
        field: 'rideId',
        message: `Duplicate Ride ID "${r.rideId}" detected.`,
      });
    }
    seenRides.add(r.rideId);
    if (r.rideId.trim()) rideIds.add(r.rideId);

    if (!isValidIsoDate(r.bookingDate)) {
      issues.push({
        id: `VAL-RID-BDATE-${refId}`,
        entity: 'Rides',
        severity: 'error',
        recordId: refId,
        field: 'bookingDate',
        message: `Invalid booking date "${r.bookingDate}". Expected YYYY-MM-DD.`,
      });
    }
    if (!isValidIsoDate(r.rideDate)) {
      issues.push({
        id: `VAL-RID-RDATE-${refId}`,
        entity: 'Rides',
        severity: 'error',
        recordId: refId,
        field: 'rideDate',
        message: `Invalid ride date "${r.rideDate}". Expected YYYY-MM-DD.`,
      });
    }
    if (!r.driverId.trim() || !r.driverName.trim()) {
      issues.push({
        id: `VAL-RID-DRV-${refId}`,
        entity: 'Rides',
        severity: 'error',
        recordId: refId,
        field: 'driverId',
        message: 'Assigned driver is missing.',
      });
    } else if (!driverIds.has(r.driverId)) {
      issues.push({
        id: `VAL-RID-DRVREF-${refId}`,
        entity: 'Rides',
        severity: 'warning',
        recordId: refId,
        field: 'driverId',
        message: `Driver ID "${r.driverId}" does not match Drivers directory.`,
      });
    }
    if (!r.customerId.trim()) {
      issues.push({
        id: `VAL-RID-CUS-${refId}`,
        entity: 'Rides',
        severity: 'error',
        recordId: refId,
        field: 'customerId',
        message: 'Customer ID is missing.',
      });
    } else if (!customerIds.has(r.customerId)) {
      issues.push({
        id: `VAL-RID-CUSREF-${refId}`,
        entity: 'Rides',
        severity: 'warning',
        recordId: refId,
        field: 'customerId',
        message: `Customer ID "${r.customerId}" does not match Customers directory.`,
      });
    }
    const isValidZeroFareCancelled =
      r.status === 'Cancelled' &&
      r.fare === 0 &&
      (r.tipUsd === undefined || r.tipUsd === 0) &&
      (r.totalChargedUsd === undefined || r.totalChargedUsd === 0);

    if (!Number.isFinite(r.fare) || r.fare < 0 || (r.fare === 0 && !isValidZeroFareCancelled)) {
      issues.push({
        id: `VAL-RID-FARE-${refId}`,
        entity: 'Rides',
        severity: 'error',
        recordId: refId,
        field: 'fare',
        message:
          r.status === 'Completed'
            ? `Invalid fare value (${String(r.fare)}) on Completed ride. Must be greater than 0.`
            : `Invalid fare value (${String(r.fare)}) on ${r.status} ride. Must be greater than 0 unless Cancelled with $0 tip and $0 total charged.`,
      });
    }
  });

  // Validate Expenses
  const seenExpenses = new Set<string>();
  workbook.expenses.forEach((e, idx) => {
    const refId = e.expenseId.trim() || `Row #${idx + 1}`;
    if (!e.expenseId.trim()) {
      issues.push({
        id: `VAL-EXP-ID-${idx}`,
        entity: 'Expenses',
        severity: 'error',
        recordId: refId,
        field: 'expenseId',
        message: 'Expense entry is missing Expense ID.',
      });
    } else if (seenExpenses.has(e.expenseId)) {
      issues.push({
        id: `VAL-EXP-DUP-${e.expenseId}-${idx}`,
        entity: 'Expenses',
        severity: 'error',
        recordId: e.expenseId,
        field: 'expenseId',
        message: `Duplicate Expense ID "${e.expenseId}" detected.`,
      });
    }
    seenExpenses.add(e.expenseId);

    if (!isValidIsoDate(e.date)) {
      issues.push({
        id: `VAL-EXP-DATE-${refId}`,
        entity: 'Expenses',
        severity: 'error',
        recordId: refId,
        field: 'date',
        message: `Invalid expense date "${e.date}". Expected YYYY-MM-DD.`,
      });
    }
    if (!Number.isFinite(e.amount) || e.amount <= 0) {
      issues.push({
        id: `VAL-EXP-AMT-${refId}`,
        entity: 'Expenses',
        severity: 'error',
        recordId: refId,
        field: 'amount',
        message: `Invalid or missing expense amount (${String(e.amount)}).`,
      });
    }
  });

  // Validate Feedback
  const seenFeedback = new Set<string>();
  workbook.feedback.forEach((f, idx) => {
    const refId = f.feedbackId.trim() || `Row #${idx + 1}`;
    if (!f.feedbackId.trim()) {
      issues.push({
        id: `VAL-FB-ID-${idx}`,
        entity: 'Feedback',
        severity: 'error',
        recordId: refId,
        field: 'feedbackId',
        message: 'Feedback entry is missing Feedback ID.',
      });
    } else if (seenFeedback.has(f.feedbackId)) {
      issues.push({
        id: `VAL-FB-DUP-${f.feedbackId}-${idx}`,
        entity: 'Feedback',
        severity: 'error',
        recordId: f.feedbackId,
        field: 'feedbackId',
        message: `Duplicate Feedback ID "${f.feedbackId}" detected.`,
      });
    }
    seenFeedback.add(f.feedbackId);

    if (!f.rideId.trim() || !rideIds.has(f.rideId)) {
      issues.push({
        id: `VAL-FB-RIDE-${refId}`,
        entity: 'Feedback',
        severity: 'warning',
        recordId: refId,
        field: 'rideId',
        message: `Feedback Ride ID "${f.rideId || '(blank)'}" could not be matched to Rides table.`,
      });
    }
    if (!f.customerId.trim() || !customerIds.has(f.customerId)) {
      issues.push({
        id: `VAL-FB-CUS-${refId}`,
        entity: 'Feedback',
        severity: 'warning',
        recordId: refId,
        field: 'customerId',
        message: `Feedback Customer ID "${f.customerId || '(blank)'}" not found in Customers directory.`,
      });
    }
    if (!f.driverId.trim() || !driverIds.has(f.driverId)) {
      issues.push({
        id: `VAL-FB-DRV-${refId}`,
        entity: 'Feedback',
        severity: 'warning',
        recordId: refId,
        field: 'driverId',
        message: `Feedback Driver ID "${f.driverId || '(blank)'}" not found in Drivers directory.`,
      });
    }
    if (!isValidIsoDate(f.submittedDate)) {
      issues.push({
        id: `VAL-FB-DATE-${refId}`,
        entity: 'Feedback',
        severity: 'error',
        recordId: refId,
        field: 'submittedDate',
        message: `Invalid submission date "${f.submittedDate}".`,
      });
    }
    if (f.overallRating < 1 || f.overallRating > 5) {
      issues.push({
        id: `VAL-FB-RAT-${refId}`,
        entity: 'Feedback',
        severity: 'error',
        recordId: refId,
        field: 'overallRating',
        message: `Overall rating (${f.overallRating}) is outside valid 1–5 range.`,
      });
    }
  });

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const duplicateCount = issues.filter((i) => i.id.includes('-DUP-')).length;
  const missingOrInvalidCount = issues.length - duplicateCount;

  const entities: ('Rides' | 'Expenses' | 'Feedback' | 'Customers' | 'Drivers')[] = [
    'Rides',
    'Expenses',
    'Feedback',
    'Customers',
    'Drivers',
  ];
  const counts: Record<typeof entities[number], number> = {
    Rides: workbook.rides.length,
    Expenses: workbook.expenses.length,
    Feedback: workbook.feedback.length,
    Customers: workbook.customers.length,
    Drivers: workbook.drivers.length,
  };

  return {
    checkedAt,
    totalIssues: issues.length,
    errorCount,
    warningCount,
    duplicateCount,
    missingOrInvalidCount,
    issues,
    summaryByEntity: entities.map((entity) => ({
      entity,
      recordCount: counts[entity],
      errorCount: issues.filter((i) => i.entity === entity && i.severity === 'error').length,
      warningCount: issues.filter((i) => i.entity === entity && i.severity === 'warning').length,
    })),
  };
}

export function parseImportedWorkbookJson(rawText: string): {
  workbook?: WorkbookDataset;
  errors: string[];
} {
  try {
    const parsed = JSON.parse(rawText) as Partial<WorkbookDataset>;
    const errors: string[] = [];

    if (!parsed || typeof parsed !== 'object') {
      return { errors: ['Uploaded JSON must be an object containing Rides, Expenses, and Feedback arrays.'] };
    }
    if (!Array.isArray(parsed.rides)) errors.push('Missing required "rides" array.');
    if (!Array.isArray(parsed.expenses)) errors.push('Missing required "expenses" array.');
    if (!Array.isArray(parsed.feedback)) errors.push('Missing required "feedback" array.');

    if (errors.length > 0) return { errors };

    const workbook: WorkbookDataset = {
      customers: Array.isArray(parsed.customers) ? parsed.customers : DEMO_WORKBOOK.customers,
      drivers: Array.isArray(parsed.drivers) ? parsed.drivers : DEMO_WORKBOOK.drivers,
      rides: (parsed.rides as Ride[]).map((r) => ({
        ...r,
        monthKey: r.monthKey || (r.rideDate ? r.rideDate.slice(0, 7) : ''),
        fare: Number(r.fare),
        distanceMiles: Number(r.distanceMiles || 0),
        status: (r.status || 'Scheduled') as RideStatus,
        serviceType: (r.serviceType || 'Airport Transfer') as ServiceType,
        vehicle: (r.vehicle || 'Cadillac Escalade ESV') as VehicleClass,
      })),
      expenses: (parsed.expenses as Expense[]).map((e) => ({
        ...e,
        monthKey: e.monthKey || (e.date ? e.date.slice(0, 7) : ''),
        amount: Number(e.amount),
        category: (e.category || 'Dispatch & Admin') as ExpenseCategory,
      })),
      feedback: (parsed.feedback as FeedbackEntry[]).map((f) => ({
        ...f,
        monthKey: f.monthKey || (f.submittedDate ? f.submittedDate.slice(0, 7) : ''),
        overallRating: Number(f.overallRating),
        punctualityRating: Number(f.punctualityRating),
        vehicleConditionRating: Number(f.vehicleConditionRating),
        driverProfessionalismRating: Number(f.driverProfessionalismRating),
        wouldRecommend: Boolean(f.wouldRecommend),
      })),
    };

    return { workbook, errors: [] };
  } catch (err) {
    return {
      errors: [err instanceof Error ? `JSON parse error: ${err.message}` : 'Invalid JSON file.'],
    };
  }
}

export class DemoWorkbookProvider implements TransportDataProvider {
  getSourceMetadata(): DataSourceMetadata {
    return {
      sourceName: 'GoSolid Transport App Demonstration Workbook',
      sourceType: 'demonstration_workbook',
      dataMode: 'Demo Mode',
      isLiveConnected: false,
      isDemonstrationData: true,
      periodLabel: 'Aug 2026 – Dec 2026 (72 Rides · 26 Expenses · 36 Feedback)',
      disclaimer:
        'Demonstration dataset for platform evaluation (72 rides, 16 customers, 7 drivers, 26 expenses, 36 feedback entries). Kept strictly separate from the external 150-ride Google Sheets workbook until an authorized live connection is established.',
      externalWorkbookReference: EXTERNAL_WORKBOOK_BLUEPRINT,
      sheetSchemaMapping: SHEET_SCHEMA_BLUEPRINT,
    };
  }

  async fetchWorkbook(): Promise<WorkbookDataset> {
    return Promise.resolve({
      customers: DEMO_WORKBOOK.customers.map((c) => ({ ...c })),
      drivers: DEMO_WORKBOOK.drivers.map((d) => ({ ...d })),
      rides: DEMO_WORKBOOK.rides.map((r) => ({ ...r })),
      expenses: DEMO_WORKBOOK.expenses.map((e) => ({ ...e })),
      feedback: DEMO_WORKBOOK.feedback.map((f) => ({ ...f })),
    });
  }

  async fetchAutomations(): Promise<AutomationWorkflow[]> {
    return Promise.resolve(PLANNED_AUTOMATIONS);
  }
}

export function createDataProvider(): TransportDataProvider {
  return new DemoWorkbookProvider();
}
