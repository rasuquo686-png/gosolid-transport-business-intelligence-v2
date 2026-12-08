import type {
  Customer,
  Driver,
  Expense,
  FeedbackEntry,
  GoogleSheetsColumnMapping,
  GoogleSheetsDiscoveredTab,
  GoogleSheetsReconciliationSummary,
  GoogleSheetsSavedConfig,
  GoogleSheetsTabSelection,
  Ride,
  RideStatus,
  ServiceType,
  ValidationIssue,
  ValidationReport,
  WorkbookDataset,
} from '../types/transport.ts';

export const DEFAULT_TAB_SELECTION: GoogleSheetsTabSelection = {
  rides: 'Rides',
  customers: 'Customers',
  drivers: 'Drivers',
  expenses: 'Expenses',
  feedback: 'Feedback',
  formResponses: 'Form Responses 1',
};

export const DEFAULT_COLUMN_MAPPINGS: GoogleSheetsColumnMapping = {
  rides: {
    rideId: 'Ride_ID',
    bookingDate: 'Booking_Date',
    bookingTime: 'Booking_Time',
    customerId: 'Customer_ID',
    customerName: 'Customer_Name',
    customerEmail: 'Customer_Email',
    customerPhone: 'Customer_Phone',
    pickupLocation: 'Pickup_Location',
    destinationLocation: 'Dropoff_Location',
    driverId: 'Driver_ID',
    driverName: 'Driver_Name',
    vehicle: 'Vehicle_Type',
    vehiclePlate: 'Vehicle_Plate',
    status: 'Ride_Status',
    paymentMethod: 'Payment_Method',
    fare: 'Fare_USD',
    tipUsd: 'Tip_USD',
    totalChargedUsd: 'Total_Charged_USD',
    followUpSent: 'Follow_Up_Sent',
    serviceType: '',
    rideDate: '',
  },
  customers: {
    customerId: 'Customer_ID',
    name: 'Customer_Name',
    email: 'Email',
    phone: 'Phone',
    accountType: '',
  },
  drivers: {
    driverId: 'Driver_ID',
    name: 'Driver_Name',
    vehicle: 'Vehicle_Type',
    vehiclePlate: 'Vehicle_Plate',
  },
  expenses: {
    expenseId: 'Expense_ID',
    date: 'Expense_Date',
    category: 'Category',
    description: 'Description',
    driverId: 'Driver_ID',
    amount: 'Amount_USD',
    paymentStatus: 'Payment_Status',
  },
  feedback: {
    feedbackId: 'Feedback_ID',
    rideId: 'Ride_ID',
    customerId: 'Customer_ID',
    customerName: 'Customer_Name',
    submittedDate: 'Feedback_Date',
    overallRating: 'Overall_Rating',
    punctualityRating: 'Punctuality_Rating',
    vehicleConditionRating: 'Vehicle_Condition_Rating',
    driverProfessionalismRating: 'Driver_Professionalism_Rating',
    wouldRecommend: 'Would_Recommend',
    comment: 'Customer_Comment',
  },
  formResponses: {
    timestamp: 'Timestamp',
    customerName: 'Customer Name',
    rideId: 'Ride ID',
    overallRating: 'How would you rate your overall experience with GoSolid Transport?',
    punctualityRating: "How would you rate the driver's punctuality?",
    vehicleConditionRating: 'How would you rate the condition of the vehicle?',
    driverProfessionalismRating: "How would you rate the driver's professionalism?",
    wouldRecommend: 'Would you recommend GoSolid Transport to others?',
    comment: 'Please share any comments or suggestions about your ride.',
  },
};

export function createDefaultSheetsConfig(): GoogleSheetsSavedConfig {
  return {
    spreadsheetInput: '',
    spreadsheetId: '',
    spreadsheetTitle: '',
    selectedTabs: { ...DEFAULT_TAB_SELECTION },
    columnMappings: {
      rides: { ...DEFAULT_COLUMN_MAPPINGS.rides },
      customers: { ...DEFAULT_COLUMN_MAPPINGS.customers },
      drivers: { ...DEFAULT_COLUMN_MAPPINGS.drivers },
      expenses: { ...DEFAULT_COLUMN_MAPPINGS.expenses },
      feedback: { ...DEFAULT_COLUMN_MAPPINGS.feedback },
      formResponses: { ...DEFAULT_COLUMN_MAPPINGS.formResponses },
    },
    includeFormResponses: false,
  };
}

const SPREADSHEET_ID_RE = /^[a-zA-Z0-9_-]{10,120}$/;

export function parseSpreadsheetId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (SPREADSHEET_ID_RE.test(trimmed)) {
    return trimmed;
  }

  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'https:' || url.hostname !== 'docs.google.com') {
      return null;
    }
    const match = url.pathname.match(/^\/spreadsheets\/d\/([a-zA-Z0-9_-]{10,120})(?:\/|$)/);
    if (match && SPREADSHEET_ID_RE.test(match[1])) {
      return match[1];
    }
    return null;
  } catch {
    return null;
  }
}

function normalizeToken(val: string): string {
  return val.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function autoMatchTabSelection(
  tabs: GoogleSheetsDiscoveredTab[],
  current?: GoogleSheetsTabSelection
): GoogleSheetsTabSelection {
  const findTab = (preferred: string | undefined, candidates: string[]): string => {
    if (preferred && tabs.some((t) => t.title === preferred)) {
      return preferred;
    }
    for (const c of candidates) {
      const exact = tabs.find((t) => t.title.toLowerCase() === c.toLowerCase());
      if (exact) return exact.title;
    }
    for (const c of candidates) {
      const norm = normalizeToken(c);
      const fuzzy = tabs.find((t) => normalizeToken(t.title).includes(norm));
      if (fuzzy) return fuzzy.title;
    }
    return preferred || '';
  };

  return {
    rides: findTab(current?.rides, ['Rides', 'Trips', 'Bookings']),
    customers: findTab(current?.customers, ['Customers', 'Clients', 'Accounts']),
    drivers: findTab(current?.drivers, ['Drivers', 'Chauffeurs']),
    expenses: findTab(current?.expenses, ['Expenses', 'Costs', 'Ledger']),
    feedback: findTab(current?.feedback, ['Feedback', 'Customer Feedback', 'Reviews']),
    formResponses: findTab(current?.formResponses, ['Form Responses 1', 'Form Responses']),
  };
}

function matchHeader(headers: string[], configured: string, aliases: string[] = []): string {
  if (configured && headers.includes(configured)) return configured;
  if (configured) {
    const normConf = normalizeToken(configured);
    const byNorm = headers.find((h) => normalizeToken(h) === normConf);
    if (byNorm) return byNorm;
  }
  for (const alias of aliases) {
    const normAlias = normalizeToken(alias);
    const found = headers.find((h) => normalizeToken(h) === normAlias);
    if (found) return found;
  }
  return configured;
}

export function autoMatchColumnMappings(
  tabs: GoogleSheetsDiscoveredTab[],
  selection: GoogleSheetsTabSelection,
  current: GoogleSheetsColumnMapping
): GoogleSheetsColumnMapping {
  const headersFor = (tabName: string): string[] =>
    tabs.find((t) => t.title === tabName)?.headers || [];

  const ridesH = headersFor(selection.rides);
  const custH = headersFor(selection.customers);
  const drvH = headersFor(selection.drivers);
  const expH = headersFor(selection.expenses);
  const fbH = headersFor(selection.feedback);
  const formH = headersFor(selection.formResponses);

  return {
    rides: {
      rideId: matchHeader(ridesH, current.rides.rideId || 'Ride_ID', ['Ride ID', 'RideId']),
      bookingDate: matchHeader(ridesH, current.rides.bookingDate || 'Booking_Date', ['Booking Date']),
      bookingTime: matchHeader(ridesH, current.rides.bookingTime || 'Booking_Time', ['Booking Time', 'Pickup Time']),
      customerId: matchHeader(ridesH, current.rides.customerId || 'Customer_ID', ['Customer ID']),
      customerName: matchHeader(ridesH, current.rides.customerName || 'Customer_Name', ['Customer Name']),
      customerEmail: matchHeader(ridesH, current.rides.customerEmail || 'Customer_Email', ['Customer Email', 'Email']),
      customerPhone: matchHeader(ridesH, current.rides.customerPhone || 'Customer_Phone', ['Customer Phone', 'Phone']),
      pickupLocation: matchHeader(ridesH, current.rides.pickupLocation || 'Pickup_Location', ['Pickup Location', 'Origin']),
      destinationLocation: matchHeader(ridesH, current.rides.destinationLocation || 'Dropoff_Location', ['Dropoff Location', 'Destination Location']),
      driverId: matchHeader(ridesH, current.rides.driverId || 'Driver_ID', ['Driver ID']),
      driverName: matchHeader(ridesH, current.rides.driverName || 'Driver_Name', ['Driver Name']),
      vehicle: matchHeader(ridesH, current.rides.vehicle || 'Vehicle_Type', ['Vehicle Type', 'Vehicle']),
      vehiclePlate: matchHeader(ridesH, current.rides.vehiclePlate || 'Vehicle_Plate', ['Vehicle Plate', 'Plate']),
      status: matchHeader(ridesH, current.rides.status || 'Ride_Status', ['Ride Status', 'Status']),
      paymentMethod: matchHeader(ridesH, current.rides.paymentMethod || 'Payment_Method', ['Payment Method']),
      fare: matchHeader(ridesH, current.rides.fare || 'Fare_USD', ['Fare USD', 'Fare']),
      tipUsd: matchHeader(ridesH, current.rides.tipUsd || 'Tip_USD', ['Tip USD', 'Tip']),
      totalChargedUsd: matchHeader(ridesH, current.rides.totalChargedUsd || 'Total_Charged_USD', ['Total Charged USD', 'Total Charged']),
      followUpSent: matchHeader(ridesH, current.rides.followUpSent || 'Follow_Up_Sent', ['Follow Up Sent']),
      serviceType: ridesH.length > 0 ? matchHeader(ridesH, current.rides.serviceType, ['Service_Type', 'Service Type']) : current.rides.serviceType,
      rideDate: ridesH.length > 0 ? matchHeader(ridesH, current.rides.rideDate, ['Ride_Date', 'Service_Date']) : current.rides.rideDate,
    },
    customers: {
      customerId: matchHeader(custH, current.customers.customerId || 'Customer_ID', ['Customer ID']),
      name: matchHeader(custH, current.customers.name || 'Customer_Name', ['Customer Name', 'Name']),
      email: matchHeader(custH, current.customers.email || 'Email', ['Customer_Email']),
      phone: matchHeader(custH, current.customers.phone || 'Phone', ['Customer_Phone']),
      accountType: custH.length > 0 ? matchHeader(custH, current.customers.accountType, ['Account_Type', 'Account Type']) : current.customers.accountType,
    },
    drivers: {
      driverId: matchHeader(drvH, current.drivers.driverId || 'Driver_ID', ['Driver ID']),
      name: matchHeader(drvH, current.drivers.name || 'Driver_Name', ['Driver Name', 'Name']),
      vehicle: matchHeader(drvH, current.drivers.vehicle || 'Vehicle_Type', ['Vehicle Type', 'Vehicle']),
      vehiclePlate: matchHeader(drvH, current.drivers.vehiclePlate || 'Vehicle_Plate', ['Vehicle Plate']),
    },
    expenses: {
      expenseId: matchHeader(expH, current.expenses.expenseId || 'Expense_ID', ['Expense ID']),
      date: matchHeader(expH, current.expenses.date || 'Expense_Date', ['Expense Date', 'Date']),
      category: matchHeader(expH, current.expenses.category || 'Category', ['Expense_Category']),
      description: matchHeader(expH, current.expenses.description || 'Description', ['Memo', 'Notes']),
      driverId: matchHeader(expH, current.expenses.driverId || 'Driver_ID', ['Driver ID']),
      amount: matchHeader(expH, current.expenses.amount || 'Amount_USD', ['Amount USD', 'Amount']),
      paymentStatus: matchHeader(expH, current.expenses.paymentStatus || 'Payment_Status', ['Payment Status']),
    },
    feedback: {
      feedbackId: matchHeader(fbH, current.feedback.feedbackId || 'Feedback_ID', ['Feedback ID']),
      rideId: matchHeader(fbH, current.feedback.rideId || 'Ride_ID', ['Ride ID']),
      customerId: matchHeader(fbH, current.feedback.customerId || 'Customer_ID', ['Customer ID']),
      customerName: matchHeader(fbH, current.feedback.customerName || 'Customer_Name', ['Customer Name']),
      submittedDate: matchHeader(fbH, current.feedback.submittedDate || 'Feedback_Date', ['Feedback Date', 'Date']),
      overallRating: matchHeader(fbH, current.feedback.overallRating || 'Overall_Rating', ['Overall Rating']),
      punctualityRating: matchHeader(fbH, current.feedback.punctualityRating || 'Punctuality_Rating', ['Punctuality Rating']),
      vehicleConditionRating: matchHeader(fbH, current.feedback.vehicleConditionRating || 'Vehicle_Condition_Rating', ['Vehicle Condition Rating']),
      driverProfessionalismRating: matchHeader(fbH, current.feedback.driverProfessionalismRating || 'Driver_Professionalism_Rating', ['Driver Professionalism Rating']),
      wouldRecommend: matchHeader(fbH, current.feedback.wouldRecommend || 'Would_Recommend', ['Would Recommend']),
      comment: matchHeader(fbH, current.feedback.comment || 'Customer_Comment', ['Customer Comment', 'Comment']),
    },
    formResponses: {
      timestamp: matchHeader(formH, current.formResponses.timestamp || 'Timestamp', ['Submitted At']),
      customerName: matchHeader(formH, current.formResponses.customerName || 'Customer Name', ['Customer_Name']),
      rideId: matchHeader(formH, current.formResponses.rideId || 'Ride ID', ['Ride_ID']),
      overallRating: matchHeader(formH, current.formResponses.overallRating, ['Overall_Rating']),
      punctualityRating: matchHeader(formH, current.formResponses.punctualityRating, ['Punctuality_Rating']),
      vehicleConditionRating: matchHeader(formH, current.formResponses.vehicleConditionRating, ['Vehicle_Condition_Rating']),
      driverProfessionalismRating: matchHeader(formH, current.formResponses.driverProfessionalismRating, ['Driver_Professionalism_Rating']),
      wouldRecommend: matchHeader(formH, current.formResponses.wouldRecommend, ['Would_Recommend']),
      comment: matchHeader(formH, current.formResponses.comment, ['Customer_Comment']),
    },
  };
}

function parseRowsToObjects(values: string[][]): Record<string, string>[] {
  if (!values || values.length < 2) return [];
  const headers = values[0].map((h) => String(h || '').trim());
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < values.length; i++) {
    const rawRow = values[i] || [];
    const hasAnyValue = rawRow.some((cell) => String(cell ?? '').trim() !== '');
    if (!hasAnyValue) continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      const h = headers[c];
      if (!h) continue;
      obj[h] = String(rawRow[c] ?? '').trim();
    }
    rows.push(obj);
  }
  return rows;
}

function cell(row: Record<string, string>, colName: string): string {
  if (!colName) return '';
  if (colName in row) return row[colName];
  const norm = normalizeToken(colName);
  for (const key of Object.keys(row)) {
    if (normalizeToken(key) === norm) return row[key];
  }
  return '';
}

export function normalizeIsoDate(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const y = isoMatch[1];
    const m = isoMatch[2].padStart(2, '0');
    const d = isoMatch[3].padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const usMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (usMatch) {
    const m = usMatch[1].padStart(2, '0');
    const d = usMatch[2].padStart(2, '0');
    const y = usMatch[3];
    return `${y}-${m}-${d}`;
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return s;
}

function normalizeTime24(raw: string): string {
  const s = raw.trim();
  if (!s) return '09:00';
  const ampm = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);
  if (ampm) {
    let h = parseInt(ampm[1], 10);
    const min = ampm[2];
    const mer = ampm[3].toUpperCase();
    if (mer === 'PM' && h < 12) h += 12;
    if (mer === 'AM' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${min}`;
  }
  const h24 = s.match(/^(\d{1,2}):(\d{2})/);
  if (h24) {
    return `${h24[1].padStart(2, '0')}:${h24[2]}`;
  }
  return s;
}

function parseCurrencyNumber(raw: string): number {
  const cleaned = raw.replace(/[$,\s]/g, '');
  if (!cleaned) return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : NaN;
}

function parseRatingNumber(raw: string): number {
  const cleaned = raw.trim();
  if (!cleaned) return NaN;
  const match = cleaned.match(/^(\d+(?:\.\d+)?)/);
  if (!match) return NaN;
  const num = Number(match[1]);
  return Number.isFinite(num) ? num : NaN;
}

function parseRecommendBoolean(raw: string): boolean {
  const v = raw.trim().toLowerCase();
  return v === 'yes' || v === 'true' || v === 'y' || v === '1';
}

function normalizeRideStatus(raw: string): RideStatus {
  const v = raw.trim().toLowerCase();
  if (v === 'completed' || v === 'complete') return 'Completed';
  if (v === 'scheduled' || v === 'upcoming' || v === 'confirmed') return 'Scheduled';
  if (v === 'cancelled' || v === 'canceled') return 'Cancelled';
  if (v === 'no-show' || v === 'no show' || v === 'noshow') return 'No-Show';
  return 'Scheduled';
}

function inferServiceType(explicit: string, pickup: string, dropoff: string): ServiceType {
  const e = explicit.trim().toLowerCase();
  if (e.includes('airport')) return 'Airport Transfer';
  if (e.includes('hourly') || e.includes('charter')) return 'Hourly Charter';
  if (e.includes('corporate')) return 'Corporate Chauffeur';
  if (e.includes('point')) return 'Point-to-Point Private';

  const combined = `${pickup} ${dropoff}`.toLowerCase();
  if (
    /\b(bwi|dca|iad)\b/.test(combined) ||
    combined.includes('airport') ||
    combined.includes('marshall') ||
    combined.includes('reagan') ||
    combined.includes('dulles')
  ) {
    return 'Airport Transfer';
  }
  if (combined.includes('charter') || combined.includes('hourly')) {
    return 'Hourly Charter';
  }
  if (combined.includes('station') || combined.includes('conference') || combined.includes('office')) {
    return 'Corporate Chauffeur';
  }
  return 'Point-to-Point Private';
}

function inferAirportTag(location: string): string {
  const upper = location.toUpperCase();
  if (upper.includes('(BWI)') || /\bBWI\b/.test(upper)) return 'BWI';
  if (upper.includes('(DCA)') || /\bDCA\b/.test(upper) || upper.includes('REAGAN')) return 'DCA';
  if (upper.includes('(IAD)') || /\bIAD\b/.test(upper) || upper.includes('DULLES')) return 'IAD';
  return location.split(',')[0].trim();
}

function isValidIsoDateStrict(val: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const dt = new Date(`${val}T00:00:00Z`);
  return !Number.isNaN(dt.getTime()) && dt.toISOString().startsWith(val);
}

export function validateLiveWorkbook(workbook: WorkbookDataset): ValidationReport {
  const issues: ValidationIssue[] = [];
  const checkedAt = new Date().toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const customerIds = new Set(workbook.customers.map((c) => c.customerId));
  const driverIds = new Set(workbook.drivers.map((d) => d.driverId));
  const rideIds = new Set<string>();

  const seenCustomers = new Set<string>();
  workbook.customers.forEach((c, idx) => {
    const refId = c.customerId.trim() || `Row #${idx + 1}`;
    if (!c.customerId.trim()) {
      issues.push({
        id: `VAL-CUS-ID-${idx}`,
        entity: 'Customers',
        severity: 'error',
        recordId: '(blank)',
        field: 'customerId',
        message: 'Customer record is missing Customer_ID.',
      });
    } else if (seenCustomers.has(c.customerId)) {
      issues.push({
        id: `VAL-CUS-DUP-${c.customerId}-${idx}`,
        entity: 'Customers',
        severity: 'error',
        recordId: c.customerId,
        field: 'customerId',
        message: `Duplicate Customer_ID "${c.customerId}" detected.`,
      });
    }
    seenCustomers.add(c.customerId);
    if (!c.name.trim()) {
      issues.push({
        id: `VAL-CUS-NAME-${refId}`,
        entity: 'Customers',
        severity: 'error',
        recordId: refId,
        field: 'name',
        message: 'Customer_Name is blank.',
      });
    }
  });

  const seenDrivers = new Set<string>();
  workbook.drivers.forEach((d, idx) => {
    if (!d.driverId.trim()) {
      issues.push({
        id: `VAL-DRV-ID-${idx}`,
        entity: 'Drivers',
        severity: 'error',
        recordId: '(blank)',
        field: 'driverId',
        message: 'Driver record is missing Driver_ID.',
      });
    } else if (seenDrivers.has(d.driverId)) {
      issues.push({
        id: `VAL-DRV-DUP-${d.driverId}-${idx}`,
        entity: 'Drivers',
        severity: 'error',
        recordId: d.driverId,
        field: 'driverId',
        message: `Duplicate Driver_ID "${d.driverId}" detected.`,
      });
    }
    seenDrivers.add(d.driverId);
  });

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
        message: 'Ride record is missing Ride_ID.',
      });
    } else if (seenRides.has(r.rideId)) {
      issues.push({
        id: `VAL-RID-DUP-${r.rideId}-${idx}`,
        entity: 'Rides',
        severity: 'error',
        recordId: r.rideId,
        field: 'rideId',
        message: `Duplicate Ride_ID "${r.rideId}" detected.`,
      });
    }
    seenRides.add(r.rideId);
    if (r.rideId.trim()) rideIds.add(r.rideId);

    if (!isValidIsoDateStrict(r.bookingDate)) {
      issues.push({
        id: `VAL-RID-BDATE-${refId}-${idx}`,
        entity: 'Rides',
        severity: 'error',
        recordId: refId,
        field: 'bookingDate',
        message: `Invalid Booking_Date "${r.bookingDate}". Expected YYYY-MM-DD.`,
      });
    }
    if (!r.driverId.trim() || !r.driverName.trim()) {
      issues.push({
        id: `VAL-RID-DRV-${refId}-${idx}`,
        entity: 'Rides',
        severity: 'error',
        recordId: refId,
        field: 'driverId',
        message: 'Assigned driver is missing.',
      });
    } else if (!driverIds.has(r.driverId)) {
      issues.push({
        id: `VAL-RID-DRVREF-${refId}-${idx}`,
        entity: 'Rides',
        severity: 'warning',
        recordId: refId,
        field: 'driverId',
        message: `Driver_ID "${r.driverId}" does not match Drivers tab.`,
      });
    }
    if (!r.customerId.trim()) {
      issues.push({
        id: `VAL-RID-CUS-${refId}-${idx}`,
        entity: 'Rides',
        severity: 'error',
        recordId: refId,
        field: 'customerId',
        message: 'Customer_ID is missing.',
      });
    } else if (!customerIds.has(r.customerId)) {
      issues.push({
        id: `VAL-RID-CUSREF-${refId}-${idx}`,
        entity: 'Rides',
        severity: 'warning',
        recordId: refId,
        field: 'customerId',
        message: `Customer_ID "${r.customerId}" does not match Customers tab.`,
      });
    }
    const isValidZeroFareCancelled =
      r.status === 'Cancelled' &&
      r.fare === 0 &&
      (r.tipUsd === undefined || r.tipUsd === 0) &&
      (r.totalChargedUsd === undefined || r.totalChargedUsd === 0);

    if (!Number.isFinite(r.fare) || r.fare < 0 || (r.fare === 0 && !isValidZeroFareCancelled)) {
      issues.push({
        id: `VAL-RID-FARE-${refId}-${idx}`,
        entity: 'Rides',
        severity: 'error',
        recordId: refId,
        field: 'fare',
        message:
          r.status === 'Completed'
            ? `Invalid Fare_USD value (${String(r.fare)}) on Completed ride. Must be greater than 0.`
            : `Invalid Fare_USD value (${String(r.fare)}) on ${r.status} ride. Must be greater than 0 unless Cancelled with $0 Tip_USD and $0 Total_Charged_USD.`,
      });
    }
  });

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
        message: 'Expense entry is missing Expense_ID.',
      });
    } else if (seenExpenses.has(e.expenseId)) {
      issues.push({
        id: `VAL-EXP-DUP-${e.expenseId}-${idx}`,
        entity: 'Expenses',
        severity: 'error',
        recordId: e.expenseId,
        field: 'expenseId',
        message: `Duplicate Expense_ID "${e.expenseId}" detected.`,
      });
    }
    seenExpenses.add(e.expenseId);

    if (!isValidIsoDateStrict(e.date)) {
      issues.push({
        id: `VAL-EXP-DATE-${refId}-${idx}`,
        entity: 'Expenses',
        severity: 'error',
        recordId: refId,
        field: 'date',
        message: `Invalid Expense_Date "${e.date}". Expected YYYY-MM-DD.`,
      });
    }
    if (!Number.isFinite(e.amount) || e.amount <= 0) {
      issues.push({
        id: `VAL-EXP-AMT-${refId}-${idx}`,
        entity: 'Expenses',
        severity: 'error',
        recordId: refId,
        field: 'amount',
        message: `Invalid Amount_USD (${String(e.amount)}).`,
      });
    }
  });

  const seenFeedback = new Set<string>();
  workbook.feedback.forEach((f, idx) => {
    const refId = f.feedbackId.trim() || `Row #${idx + 1}`;
    if (!f.feedbackId.trim()) {
      issues.push({
        id: `VAL-FB-ID-${idx}`,
        entity: 'Feedback',
        severity: 'warning',
        recordId: refId,
        field: 'feedbackId',
        message: 'Feedback entry is missing Feedback_ID (may originate from Form Responses 1).',
      });
    } else if (seenFeedback.has(f.feedbackId)) {
      issues.push({
        id: `VAL-FB-DUP-${f.feedbackId}-${idx}`,
        entity: 'Feedback',
        severity: 'error',
        recordId: f.feedbackId,
        field: 'feedbackId',
        message: `Duplicate Feedback_ID "${f.feedbackId}" detected.`,
      });
    }
    if (f.feedbackId.trim()) seenFeedback.add(f.feedbackId);

    if (!f.rideId.trim() || !rideIds.has(f.rideId)) {
      issues.push({
        id: `VAL-FB-RIDE-${refId}-${idx}`,
        entity: 'Feedback',
        severity: 'warning',
        recordId: refId,
        field: 'rideId',
        message: `Feedback Ride_ID "${f.rideId || '(blank)'}" could not be matched to Rides tab.`,
      });
    }
    if (!isValidIsoDateStrict(f.submittedDate)) {
      issues.push({
        id: `VAL-FB-DATE-${refId}-${idx}`,
        entity: 'Feedback',
        severity: 'error',
        recordId: refId,
        field: 'submittedDate',
        message: `Invalid Feedback_Date "${f.submittedDate}".`,
      });
    }
    if (!Number.isFinite(f.overallRating) || f.overallRating < 1 || f.overallRating > 5) {
      issues.push({
        id: `VAL-FB-RAT-${refId}-${idx}`,
        entity: 'Feedback',
        severity: 'error',
        recordId: refId,
        field: 'overallRating',
        message: `Overall_Rating (${String(f.overallRating)}) is outside 1–5 range.`,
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

export interface ReconcileInput {
  spreadsheetId: string;
  spreadsheetTitle: string;
  columnMappings: GoogleSheetsColumnMapping;
  includeFormResponses: boolean;
  valuesByTab: {
    rides: string[][];
    customers: string[][];
    drivers: string[][];
    expenses: string[][];
    feedback: string[][];
    formResponses?: string[][];
  };
}

export function reconcileGoogleSheetsValues(input: ReconcileInput): {
  workbook: WorkbookDataset;
  validation: ValidationReport;
  reconciliation: GoogleSheetsReconciliationSummary;
} {
  const { spreadsheetId, spreadsheetTitle, columnMappings, includeFormResponses, valuesByTab } =
    input;
  const m = columnMappings;

  const customerObjs = parseRowsToObjects(valuesByTab.customers);
  const driverObjs = parseRowsToObjects(valuesByTab.drivers);
  const rideObjs = parseRowsToObjects(valuesByTab.rides);
  const expenseObjs = parseRowsToObjects(valuesByTab.expenses);
  const feedbackObjs = parseRowsToObjects(valuesByTab.feedback);
  const formObjs =
    includeFormResponses && valuesByTab.formResponses
      ? parseRowsToObjects(valuesByTab.formResponses)
      : [];

  const customers: Customer[] = customerObjs.map((row) => {
    const acct = cell(row, m.customers.accountType);
    const normalizedAcct =
      acct === 'Corporate' || acct === 'Private' || acct === 'Hospitality'
        ? acct
        : undefined;
    return {
      customerId: cell(row, m.customers.customerId),
      name: cell(row, m.customers.name),
      email: cell(row, m.customers.email) || undefined,
      phone: cell(row, m.customers.phone) || undefined,
      accountType: normalizedAcct || 'Unspecified',
    };
  });

  const drivers: Driver[] = driverObjs.map((row) => ({
    driverId: cell(row, m.drivers.driverId),
    name: cell(row, m.drivers.name),
    vehicle: cell(row, m.drivers.vehicle) || 'Unassigned Vehicle',
    vehiclePlate: cell(row, m.drivers.vehiclePlate) || undefined,
    status: 'Active',
  }));

  const usesSeparateRideDate = Boolean(
    m.rides.rideDate && rideObjs.some((r) => cell(r, m.rides.rideDate) !== '')
  );

  const rides: Ride[] = rideObjs.map((row) => {
    const rideId = cell(row, m.rides.rideId);
    const bookingDate = normalizeIsoDate(cell(row, m.rides.bookingDate));
    const explicitRideDate = usesSeparateRideDate
      ? normalizeIsoDate(cell(row, m.rides.rideDate))
      : '';
    const effectivePeriodDate = explicitRideDate || bookingDate;
    const pickupLocation = cell(row, m.rides.pickupLocation);
    const destinationLocation = cell(row, m.rides.destinationLocation);
    const fare = parseCurrencyNumber(cell(row, m.rides.fare));
    const rawTip = cell(row, m.rides.tipUsd);
    const tipUsd = rawTip !== '' ? parseCurrencyNumber(rawTip) : undefined;
    const rawTotal = cell(row, m.rides.totalChargedUsd);
    const totalChargedUsd = rawTotal !== '' ? parseCurrencyNumber(rawTotal) : undefined;

    const followUpRaw = cell(row, m.rides.followUpSent).toLowerCase();

    return {
      rideId,
      bookingDate,
      rideDate: effectivePeriodDate,
      hasSeparateRideDate: usesSeparateRideDate,
      pickupTime: normalizeTime24(cell(row, m.rides.bookingTime)),
      monthKey: isValidIsoDateStrict(effectivePeriodDate) ? effectivePeriodDate.slice(0, 7) : '',
      customerId: cell(row, m.rides.customerId),
      customerName: cell(row, m.rides.customerName),
      customerEmail: cell(row, m.rides.customerEmail) || undefined,
      customerPhone: cell(row, m.rides.customerPhone) || undefined,
      pickupLocation,
      destinationLocation,
      serviceType: inferServiceType(
        cell(row, m.rides.serviceType),
        pickupLocation,
        destinationLocation
      ),
      driverId: cell(row, m.rides.driverId),
      driverName: cell(row, m.rides.driverName),
      vehicle: cell(row, m.rides.vehicle) || 'Unassigned Vehicle',
      vehiclePlate: cell(row, m.rides.vehiclePlate) || undefined,
      status: normalizeRideStatus(cell(row, m.rides.status)),
      paymentMethod: cell(row, m.rides.paymentMethod) || undefined,
      fare,
      tipUsd: tipUsd !== undefined && Number.isFinite(tipUsd) ? tipUsd : undefined,
      totalChargedUsd:
        totalChargedUsd !== undefined && Number.isFinite(totalChargedUsd)
          ? totalChargedUsd
          : undefined,
      distanceMiles: 0,
      followUpSent: followUpRaw === 'yes' || followUpRaw === 'true' ? 'Yes' : '',
    };
  });

  const rideMap = new Map(rides.map((r) => [r.rideId, r]));
  const driverMap = new Map(drivers.map((d) => [d.driverId, d]));

  const expenses: Expense[] = expenseObjs.map((row) => {
    const date = normalizeIsoDate(cell(row, m.expenses.date));
    const driverId = cell(row, m.expenses.driverId);
    const paymentStatus = cell(row, m.expenses.paymentStatus);
    const drv = driverId ? driverMap.get(driverId) : undefined;
    return {
      expenseId: cell(row, m.expenses.expenseId),
      date,
      monthKey: isValidIsoDateStrict(date) ? date.slice(0, 7) : '',
      category: cell(row, m.expenses.category) || 'Uncategorized',
      vendor: paymentStatus ? `Status: ${paymentStatus}` : 'External Sheet Entry',
      description: cell(row, m.expenses.description),
      amount: parseCurrencyNumber(cell(row, m.expenses.amount)),
      driverId: driverId || undefined,
      paymentStatus: paymentStatus || undefined,
      vehicleRef: drv?.vehicle,
    };
  });

  const feedbackDedupKeys = new Set<string>();
  const feedback: FeedbackEntry[] = feedbackObjs.map((row) => {
    const rideId = cell(row, m.feedback.rideId);
    const ride = rideMap.get(rideId);
    const submittedDate = normalizeIsoDate(cell(row, m.feedback.submittedDate));
    if (rideId) {
      feedbackDedupKeys.add(`${rideId.toUpperCase()}|${submittedDate}`);
    }
    const routeSummary = ride
      ? `${inferAirportTag(ride.pickupLocation)} to ${inferAirportTag(ride.destinationLocation)}`
      : 'Route unavailable';

    return {
      feedbackId: cell(row, m.feedback.feedbackId),
      rideId,
      customerId: cell(row, m.feedback.customerId) || ride?.customerId || '',
      customerName: cell(row, m.feedback.customerName) || ride?.customerName || '',
      driverId: ride?.driverId || '',
      driverName: ride?.driverName || 'Unassigned',
      vehicle: ride?.vehicle || 'Unknown Vehicle',
      routeSummary,
      submittedDate,
      monthKey: isValidIsoDateStrict(submittedDate) ? submittedDate.slice(0, 7) : '',
      overallRating: parseRatingNumber(cell(row, m.feedback.overallRating)),
      punctualityRating: parseRatingNumber(cell(row, m.feedback.punctualityRating)),
      vehicleConditionRating: parseRatingNumber(cell(row, m.feedback.vehicleConditionRating)),
      driverProfessionalismRating: parseRatingNumber(
        cell(row, m.feedback.driverProfessionalismRating)
      ),
      wouldRecommend: parseRecommendBoolean(cell(row, m.feedback.wouldRecommend)),
      comment: cell(row, m.feedback.comment),
    };
  });

  let formResponsesMerged = 0;
  let formResponsesDeduplicated = 0;

  formObjs.forEach((row, idx) => {
    const rideId = cell(row, m.formResponses.rideId);
    const submittedDate = normalizeIsoDate(cell(row, m.formResponses.timestamp));
    const dedupKey = `${rideId.toUpperCase()}|${submittedDate}`;
    if (rideId && feedbackDedupKeys.has(dedupKey)) {
      formResponsesDeduplicated += 1;
      return;
    }
    feedbackDedupKeys.add(dedupKey);
    formResponsesMerged += 1;
    const ride = rideMap.get(rideId);
    const routeSummary = ride
      ? `${inferAirportTag(ride.pickupLocation)} to ${inferAirportTag(ride.destinationLocation)}`
      : 'Route unavailable';

    feedback.push({
      feedbackId: `FORM-${idx + 1}`,
      rideId,
      customerId: ride?.customerId || '',
      customerName: cell(row, m.formResponses.customerName) || ride?.customerName || '',
      driverId: ride?.driverId || '',
      driverName: ride?.driverName || 'Unassigned',
      vehicle: ride?.vehicle || 'Unknown Vehicle',
      routeSummary,
      submittedDate,
      monthKey: isValidIsoDateStrict(submittedDate) ? submittedDate.slice(0, 7) : '',
      overallRating: parseRatingNumber(cell(row, m.formResponses.overallRating)),
      punctualityRating: parseRatingNumber(cell(row, m.formResponses.punctualityRating)),
      vehicleConditionRating: parseRatingNumber(
        cell(row, m.formResponses.vehicleConditionRating)
      ),
      driverProfessionalismRating: parseRatingNumber(
        cell(row, m.formResponses.driverProfessionalismRating)
      ),
      wouldRecommend: parseRecommendBoolean(cell(row, m.formResponses.wouldRecommend)),
      comment: cell(row, m.formResponses.comment),
    });
  });

  const workbook: WorkbookDataset = {
    customers,
    drivers,
    rides,
    expenses,
    feedback,
  };

  const validation = validateLiveWorkbook(workbook);

  const completedRides = rides.filter((r) => r.status === 'Completed');
  const completedFareTotalUsd = completedRides.reduce(
    (sum, r) => sum + (Number.isFinite(r.fare) ? r.fare : 0),
    0
  );
  const completedTipTotalUsd = completedRides.reduce(
    (sum, r) => sum + (r.tipUsd !== undefined && Number.isFinite(r.tipUsd) ? r.tipUsd : 0),
    0
  );
  const completedTotalChargedUsd = completedRides.reduce(
    (sum, r) =>
      sum +
      (r.totalChargedUsd !== undefined && Number.isFinite(r.totalChargedUsd)
        ? r.totalChargedUsd
        : Number.isFinite(r.fare)
        ? r.fare
        : 0),
    0
  );
  const isValidZeroFareCancelledRide = (r: Ride) =>
    r.status === 'Cancelled' &&
    r.fare === 0 &&
    (r.tipUsd === undefined || r.tipUsd === 0) &&
    (r.totalChargedUsd === undefined || r.totalChargedUsd === 0);

  const validZeroFareCancelledCount = rides.filter(isValidZeroFareCancelledRide).length;
  const zeroFareErrorCount = rides.filter(
    (r) => !Number.isFinite(r.fare) || r.fare < 0 || (r.fare === 0 && !isValidZeroFareCancelledRide(r))
  ).length;

  const missingRequiredMappings: string[] = [];
  if (!m.rides.rideId) missingRequiredMappings.push('Rides: Ride_ID');
  if (!m.rides.bookingDate) missingRequiredMappings.push('Rides: Booking_Date');
  if (!m.rides.fare) missingRequiredMappings.push('Rides: Fare_USD');
  if (!m.expenses.expenseId) missingRequiredMappings.push('Expenses: Expense_ID');
  if (!m.expenses.amount) missingRequiredMappings.push('Expenses: Amount_USD');

  const notes: string[] = [];
  if (!usesSeparateRideDate) {
    notes.push(
      'Rides tab uses Booking_Date and Booking_Time for reporting-period grouping (no separate Ride_Date column is mapped).'
    );
  }
  notes.push(
    'Tips are collected separately from ride fares: Fare_USD (base fare), Tip_USD (separate tips), and Total_Charged_USD (ride fare charged, excluding tips) are preserved as three separate fields.'
  );
  notes.push(
    'Completed-ride revenue uses Total_Charged_USD on Completed rides (falling back to Fare_USD only if Total_Charged_USD is absent), excluding separately collected Tip_USD.'
  );
  if (validZeroFareCancelledCount > 0) {
    notes.push(
      `${validZeroFareCancelledCount} Cancelled ride row(s) with Fare_USD = $0, Tip_USD = $0, and Total_Charged_USD = $0 are treated as valid records (original values preserved unchanged).`
    );
  }
  if (zeroFareErrorCount > 0) {
    notes.push(
      `${zeroFareErrorCount} ride row(s) have zero or negative Fare_USD requiring correction (all Completed rides must have Fare_USD > 0).`
    );
  }
  if (includeFormResponses) {
    notes.push(
      `Form Responses 1 checked: ${formResponsesMerged} new row(s) merged, ${formResponsesDeduplicated} duplicate(s) skipped.`
    );
  }

  const reconciliation: GoogleSheetsReconciliationSummary = {
    spreadsheetId,
    spreadsheetTitle,
    syncedAt: new Date().toLocaleString('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }),
    counts: {
      rides: rides.length,
      customers: customers.length,
      drivers: drivers.length,
      expenses: expenses.length,
      feedback: feedback.length,
      formResponsesRaw: formObjs.length,
      formResponsesMerged,
      formResponsesDeduplicated,
    },
    expectedCounts: {
      rides: 150,
      customers: 20,
      drivers: 6,
      expenses: 90,
      feedback: 95,
    },
    usesBookingDateAsPeriod: !usesSeparateRideDate,
    completedFareTotalUsd,
    completedTipTotalUsd,
    completedTotalChargedUsd,
    zeroFareErrorCount,
    validZeroFareCancelledCount,
    missingRequiredMappings,
    notes,
  };

  return { workbook, validation, reconciliation };
}
