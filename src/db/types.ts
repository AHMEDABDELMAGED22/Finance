export type WalletType = 'cash' | 'vodafone_cash' | 'instapay';
export type LessonStatus = 'completed' | 'cancelled' | 'postponed';
export type TransactionType = 'income' | 'expense' | 'transfer';
export type PaymentSchedule = 'per_lesson' | 'monthly' | 'bimonthly' | 'package' | 'irregular' | 'fixed_amount';
export type IncomeSourceType = 'center_student_pays' | 'center_pays' | 'self_collect' | 'online';

export interface Wallet {
  id: string;
  type: WalletType;
  name: string;
  balance: number;
  updatedAt: string;
}

export interface IncomeSource {
  id: string;
  name: string;
  nameAr: string;
  type: IncomeSourceType;
  paymentSchedule: PaymentSchedule;
  /** Percentage the center keeps from every payment (Farouk 20, Roya 25, Manara 25). */
  commissionRate?: number;
  ratePerLesson?: number;
  monthlyRate?: number;
  packageLessons?: number;
  packageRate?: number;
  /** Tracked by a plain amount, not by lessons (e.g. money Ahmed has with someone else). */
  fixedAmount?: number;
  roomRental?: number;
  notes?: string;
  isActive: boolean;
  createdAt: string;
}

export interface Student {
  id: string;
  name: string;
  nameAr: string;
  incomeSourceId: string;
  subject: string;
  ratePerLesson?: number;
  isActive: boolean;
  createdAt: string;
}

export interface Lesson {
  id: string;
  date: string;
  studentId: string;
  studentName?: string;
  subject: string;
  incomeSourceId: string;
  status: LessonStatus;
  amountEarned: number;
  amountReceived: number;
  paymentWalletId?: string;
  centerShare?: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  category?: string;
  walletId: string;
  targetWalletId?: string;
  incomeSourceId?: string;
  lessonId?: string;
  paymentId?: string;
  settlementId?: string;
  description?: string;
  date: string;
  /** An income entry whose money already reached a wallet earlier (the book), so it must not move money again. */
  noWalletEffect?: boolean;
  /** False on an incoming row that is only a money move (an old book transfer), so it stays out of income totals. */
  countsAsIncome?: boolean;
  /**
   * Set on a line built on read from another page's record (the book, «ليا عند ناس», «ماسكها لناس»,
   * a wallet fix). It is never saved: the page that owns the record still edits and deletes it there.
   */
  derivedFrom?: { label: string; href: string };
  createdAt: string;
}

export interface ExpenseCategory {
  id: string;
  name: string;
  nameAr: string;
  icon: string;
  isDefault: boolean;
  createdAt: string;
}

export interface Obligation {
  id: string;
  name: string;
  nameAr: string;
  totalAmount: number;
  reservedAmount: number;
  dueDate: string;
  isRecurring: boolean;
  recurringDay?: number;
  /** Installment plan (gam3eya, installments): total count, per-installment value, paid so far. */
  installmentCount?: number;
  installmentAmount?: number;
  paidInstallments?: number;
  status: 'active' | 'completed' | 'overdue';
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  id: string;
  darkMode: boolean;
  language: 'ar' | 'en';
  currency: string;
  lastBackup?: string;
  /** Making charge + stamp added to one gold pound, in EGP. Defaults to 616 (77 x 8). */
  goldPoundMaking?: number;
  /** What a dealer refunds per gold pound on a sealed resale, in EGP. Defaults to 192 (24 x 8). */
  goldPoundResaleRefund?: number;
}

// ==================== Center Student Management ====================

export type BillingType = 'per_lesson' | 'monthly' | 'agreed';
export type StudentPaymentStatus = 'paid' | 'partial' | 'unpaid' | 'unknown';
export type PaymentReceivedBy = 'me' | 'center';

export interface CenterStudent {
  id: string;
  centerId: string;
  name: string;
  group?: string;
  subject?: string;
  ratePerLesson?: number;
  monthlyRate?: number;
  agreedAmount?: number;
  billingType: BillingType;
  /** First 8-session cycle this student counts in, for centers that pay per cycle. Defaults to 1. */
  startCycle?: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StudentSession {
  id: string;
  studentId: string;
  centerId: string;
  date: string;
  status: 'completed' | 'cancelled' | 'postponed';
  amountEarned: number;
  notes?: string;
  /** Set when this session was created by the quick attendance screen. */
  attendanceId?: string;
  createdAt: string;
}

export interface StudentPayment {
  id: string;
  studentId: string;
  centerId: string;
  date: string;
  amount: number;
  paymentMethod: WalletType;
  receivedBy: PaymentReceivedBy;
  walletId?: string;
  myShare?: number;
  centerShare?: number;
  transactionId?: string;
  notes?: string;
  createdAt: string;
}

export interface CenterSettlement {
  id: string;
  centerId: string;
  date: string;
  amount: number;
  walletId: string;
  transactionId?: string;
  notes?: string;
  createdAt: string;
}

export interface CenterGroupSession {
  id: string;
  centerId: string;
  sessionNumber: number;
  date: string;
  topic?: string;
  attendeeStudentIds: string[];
  roomRentalAmount?: number;
  notes?: string;
  createdAt: string;
}

export interface CenterCycleStats {
  centerId: string;
  totalSessions: number;
  cycleNumber: number;
  sessionInCycle: number;
  hasPassed8: boolean;
  completedCycles: number;
  owedToMe: number;
  totalEarned: number;
  totalSettled: number;
}


// ==================== Review book (المذكرة) ====================

/** Two prices: the Arabic-track students and the languages-track students. */
export type BookTrack = 'arabic' | 'langs';

export interface BookSettings {
  id: string;
  /** Price of one copy for the Arabic track. Empty until Ahmed sets it. */
  arabicPrice?: number;
  /** Price of one copy for the languages track. Empty until Ahmed sets it. */
  langsPrice?: number;
  /** How many Arabic copies he printed. Empty means "the same as the number of Arabic book students". */
  arabicCopies?: number;
  /** How many languages copies he printed. Empty means "the same as the number of languages book students". */
  langsCopies?: number;
  /** What one printed Arabic copy costs him. Empty counts as zero. */
  arabicCostPerCopy?: number;
  /** What one printed languages copy costs him. Empty counts as zero. */
  langsCostPerCopy?: number;
  /** Old single numbers, kept only so old settings can be moved into the Arabic track once. */
  printCopies?: number;
  costPerCopy?: number;
  /** Shipping for the printed batch, one total number. */
  shippingCost?: number;
  /** What the cover design cost him, paid once. Empty counts as zero. */
  coverDesignCost?: number;
  /** Set once he turned the book profit into income, so it only happens once. */
  profitTransactionId?: string;
  profitRecognizedAmount?: number;
  profitRecognizedDate?: string;
  updatedAt?: string;
}

/** A student added by name on the book page, for anyone not in a center's list. */
export interface BookExtraStudent {
  id: string;
  name: string;
  track: BookTrack;
  createdAt: string;
}

/** One student who transferred the book price. The amount is frozen at the moment it was recorded. */
export interface BookPayment {
  id: string;
  /** Center student id, or the extra-student id for a name added on the page. */
  studentId: string;
  studentName: string;
  track: BookTrack;
  amount: number;
  date: string;
  /** How the money reached him; the same money goes into that wallet. */
  method: WalletType;
  /** The wallet the money went into. */
  walletId?: string;
  /** True once the money was added to the wallet, so removing the record takes it back out. */
  walletApplied?: boolean;
  createdAt: string;
}

/**
 * One student who physically took a copy of the book. Kept apart from the payment on purpose:
 * he hands the copy over when the group starts, and the money comes later, or never.
 */
export interface BookDelivery {
  id: string;
  /** Center student id, or the extra-student id for a name added on the page. */
  studentId: string;
  studentName: string;
  /** The day he handed the copy over. */
  date: string;
  createdAt: string;
}

/**
 * One payment Ahmed made himself toward printing the book. The money leaves the wallet he
 * chose, and the matching expense transaction keeps it in the normal expenses list.
 */
export interface BookPrintPayment {
  id: string;
  amount: number;
  date: string;
  /** How he paid. */
  method: WalletType;
  walletId: string;
  /** The expense transaction behind it, so editing or removing it moves the money back. */
  transactionId?: string;
  createdAt: string;
}

// ==================== Investments ====================

export type HoldingKind = 'gold_pound' | 'gold_21' | 'gold_24' | 'gold_18' | 'usd' | 'custom';

export interface Holding {
  id: string;
  kind: HoldingKind;
  /** Display name, editable. Defaults to the kind's Arabic label. */
  name: string;
  quantity: number;
  /** EGP paid per unit when it was bought. */
  buyPricePerUnit: number;
  buyDate?: string;
  /** Current price per unit. Used only when kind is 'custom'. */
  manualPricePerUnit?: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

/** Market prices in EGP, fetched server-side from /api/rates. */
export interface MarketRates {
  /** What you get for 1 USD when you sell it. */
  usdEgp: number | null;
  /** Resale price of one gold pound (8 g of 21k). */
  goldPound: number | null;
  /** Resale price of one gram. */
  gold21: number | null;
  gold24: number | null;
  gold18: number | null;
  /** Where the numbers came from, for the "source" line in the UI. */
  source: string;
  updatedAt: string;
  /** World spot gold, USD per troy ounce (Swissquote public XAU/USD quote, mid of bid/ask). Null when the feed is down. */
  goldOunceUsd?: number | null;
  /** Timestamp of that quote (ISO). */
  goldOunceAt?: string | null;
}

/** One cycle the center collected from a group and owes him a share of. */
export interface CenterGroupCollection {
  id: string;
  centerId: string;
  group: string;
  date: string;
  /** What the students owed the center for that cycle. */
  grossAmount: number;
  /** His share of it, which the center pays him. */
  myShare: number;
  notes?: string;
  createdAt: string;
}

/** One attendance session saved from the quick attendance screen (Farouk). */
export interface AttendanceRecord {
  id: string;
  centerId: string;
  /** 'g:<group name>' for a shared group counter, 's:<studentId>' for an individual counter. */
  unitKey: string;
  sessionNumber: number;
  date: string;
  presentStudentIds: string[];
  absentStudentIds: string[];
  createdAt: string;
}

/** "I collected everything up to this session" marker for a counter unit. Tracking only, no wallet movement. */
export interface AttendanceCollection {
  id: string;
  centerId: string;
  unitKey: string;
  upToSession: number;
  date: string;
  notes?: string;
  createdAt: string;
}
