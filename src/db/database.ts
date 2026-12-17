// Database layer using localStorage for persistence
import { toDateStr } from '@/lib/utils';
import {
  Wallet, IncomeSource, Student, Lesson, Transaction,
  ExpenseCategory, Obligation, AppSettings,
  WalletType, TransactionType,
  CenterStudent, StudentSession, StudentPayment, CenterSettlement, CenterGroupSession, CenterCycleStats,
  CenterGroupCollection, Holding, AttendanceRecord, AttendanceCollection,
  BookSettings, BookTrack, BookExtraStudent, BookPayment, BookPrintPayment, BookDelivery
} from './types';

const STORAGE_KEYS = {
  wallets: 'mmm_wallets',
  incomeSources: 'mmm_income_sources',
  students: 'mmm_students',
  lessons: 'mmm_lessons',
  transactions: 'mmm_transactions',
  expenseCategories: 'mmm_expense_categories',
  obligations: 'mmm_obligations',
  settings: 'mmm_settings',
  holdings: 'mmm_holdings',
} as const;

/** Expenses from the book page land under this category, apart from every other expense. */
const BOOK_EXPENSE_CATEGORY = 'طباعة المذكرة';
/** Paying back a person from «عليّا لناس» books an expense under this category. */
const DEBT_EXPENSE_CATEGORY = 'سداد دين';

/** Arabic-Indic digits, the way every number on the site is written. */
function arNumber(n: number): string {
  return new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 2 }).format(n);
}

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}

function getStore<T>(key: string): T[] {
  if (typeof window === 'undefined') return [];
  const data = localStorage.getItem(key);
  return data ? JSON.parse(data) : [];
}

function setStore<T>(key: string, data: T[]): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(key, JSON.stringify(data));
}

// ==================== Wallets ====================

export function getWallets(): Wallet[] {
  const wallets = getStore<Wallet>(STORAGE_KEYS.wallets);
  if (wallets.length === 0) {
    const defaults: Wallet[] = [
      { id: 'wallet_cash', type: 'cash', name: 'كاش', balance: 0, updatedAt: new Date().toISOString() },
      { id: 'wallet_vodafone', type: 'vodafone_cash', name: 'فودافون كاش', balance: 0, updatedAt: new Date().toISOString() },
      { id: 'wallet_instapay', type: 'instapay', name: 'إنستاباي / بنك', balance: 0, updatedAt: new Date().toISOString() },
    ];
    setStore(STORAGE_KEYS.wallets, defaults);
    return defaults;
  }
  return wallets;
}

export function updateWalletBalance(walletId: string, newBalance: number): Wallet {
  const wallets = getWallets();
  const idx = wallets.findIndex(w => w.id === walletId);
  if (idx === -1) throw new Error('Wallet not found');
  const before = wallets[idx].balance;
  wallets[idx].balance = newBalance;
  wallets[idx].updatedAt = new Date().toISOString();
  setStore(STORAGE_KEYS.wallets, wallets);
  // A balance typed by hand moves real money the app never saw arrive or leave,
  // so the difference gets its own line in the transactions list.
  if (before !== newBalance) {
    addWalletAdjustment({ walletId, before, after: newBalance, date: toDateStr(new Date()) });
  }
  return wallets[idx];
}

export function adjustWalletBalance(walletId: string, amount: number): void {
  const wallets = getWallets();
  const idx = wallets.findIndex(w => w.id === walletId);
  if (idx === -1) throw new Error('Wallet not found');
  wallets[idx].balance += amount;
  wallets[idx].updatedAt = new Date().toISOString();
  setStore(STORAGE_KEYS.wallets, wallets);
}

// ==================== تسويات رصيد المحفظة ====================
// A balance typed by hand in settings is money that moved without the app seeing it.
// Each fix is kept here so the transactions list can show it and the wallet's change
// can be explained line by line.
const WALLET_ADJUSTMENTS_KEY = 'mmm_wallet_adjustments';

export interface WalletAdjustment {
  id: string;
  walletId: string;
  /** The balance before he fixed it. */
  before: number;
  /** The balance he typed. */
  after: number;
  date: string;
  createdAt: string;
}

export function getWalletAdjustments(): WalletAdjustment[] {
  return getStore<WalletAdjustment>(WALLET_ADJUSTMENTS_KEY);
}

function addWalletAdjustment(input: { walletId: string; before: number; after: number; date: string }): void {
  const list = getWalletAdjustments();
  list.push({ ...input, id: generateId(), createdAt: new Date().toISOString() });
  setStore(WALLET_ADJUSTMENTS_KEY, list);
}

// ==================== Income Sources ====================

export function getIncomeSources(): IncomeSource[] {
  // Seed the defaults only when the store was never written. An empty list means
  // the user deleted every source, and they must stay deleted.
  if (typeof window !== 'undefined' && localStorage.getItem(STORAGE_KEYS.incomeSources) === null) {
    const defaults = getDefaultIncomeSources();
    setStore(STORAGE_KEYS.incomeSources, defaults);
    return defaults;
  }
  const sources = getStore<IncomeSource>(STORAGE_KEYS.incomeSources);
  return ensureAnasMalekPackage(ensureCambridge9(sources));
}

// One-time: Ahmed asked for the Anas & Malek package price to be 1000 (was 1700). Display-only field.
const ANAS_PKG_FLAG = 'mmm_migr_anas_pkg_1000_v1';
function ensureAnasMalekPackage(sources: IncomeSource[]): IncomeSource[] {
  if (typeof window === 'undefined') return sources;
  if (localStorage.getItem(ANAS_PKG_FLAG)) return sources;
  localStorage.setItem(ANAS_PKG_FLAG, '1');
  // Also: the package is now Anas only (name only changes if still the original default name).
  let changed = false;
  const next = sources.map(s => {
    if (s.id !== 'src_anasmalek') return s;
    const u = { ...s };
    if (u.packageRate === 1700) { u.packageRate = 1000; changed = true; }
    if (u.nameAr === 'أنس ومالك - رياضيات') { u.nameAr = 'أنس'; u.name = 'Anas'; changed = true; }
    return u;
  });
  if (!changed) return sources;
  setStore(STORAGE_KEYS.incomeSources, next);
  return next;
}

// One-time addition of the Cambridge Grade 9 (Hameed) group for existing data.
// Skipped when a similar source already exists, and never re-added after the user deletes it.
const CAMBRIDGE9_FLAG = 'mmm_migr_cambridge9_v1';
function ensureCambridge9(sources: IncomeSource[]): IncomeSource[] {
  if (typeof window === 'undefined') return sources;
  if (localStorage.getItem(CAMBRIDGE9_FLAG)) return sources;
  const exists = sources.some(s => {
    const t = `${s.name || ''} ${s.nameAr || ''}`.toLowerCase();
    return s.id === 'src_cambridge9' || /حميد|hameed|hamid/.test(t) ||
      (/(cambridge|كامبريدج)/.test(t) && /(grade 9|الصف 9|الصف ٩|الصف التاسع)/.test(t));
  });
  localStorage.setItem(CAMBRIDGE9_FLAG, '1');
  if (exists) return sources;
  const added: IncomeSource = {
    id: 'src_cambridge9', name: 'Cambridge Grade 9 Math', nameAr: 'كامبريدج رياضيات الصف 9',
    type: 'online', paymentSchedule: 'bimonthly',
    isActive: true, createdAt: new Date().toISOString(),
  };
  const next = [...sources, added];
  setStore(STORAGE_KEYS.incomeSources, next);
  return next;
}

export function addIncomeSource(source: Omit<IncomeSource, 'id' | 'createdAt'>): IncomeSource {
  const sources = getIncomeSources();
  const newSource: IncomeSource = { ...source, id: generateId(), createdAt: new Date().toISOString() };
  sources.push(newSource);
  setStore(STORAGE_KEYS.incomeSources, sources);
  return newSource;
}

export function updateIncomeSource(id: string, updates: Partial<IncomeSource>): IncomeSource {
  const sources = getIncomeSources();
  const idx = sources.findIndex(s => s.id === id);
  if (idx === -1) throw new Error('Income source not found');
  sources[idx] = { ...sources[idx], ...updates };
  setStore(STORAGE_KEYS.incomeSources, sources);
  return sources[idx];
}

export function deleteIncomeSource(id: string): void {
  const sources = getIncomeSources().filter(s => s.id !== id);
  setStore(STORAGE_KEYS.incomeSources, sources);
}

/**
 * Removes a source row for good, after it was already hidden.
 * Only the source row goes: lessons keep their own student name, amounts and dates,
 * and money records are never deleted or edited. Both simply stop resolving to a source.
 */
export function hardDeleteIncomeSource(id: string): void {
  deleteIncomeSource(id);
}

/** Moves every lesson of one source to another, so none is left pointing at a deleted source. */
export function moveLessonsToSource(fromId: string, toId: string): number {
  if (!fromId || !toId || fromId === toId) return 0;
  const lessons = getLessons();
  let moved = 0;
  const next = lessons.map(l => {
    if (l.incomeSourceId !== fromId) return l;
    moved++;
    return { ...l, incomeSourceId: toId, updatedAt: new Date().toISOString() };
  });
  if (moved > 0) setStore(STORAGE_KEYS.lessons, next);
  return moved;
}

function getDefaultIncomeSources(): IncomeSource[] {
  return [
    {
      id: 'src_farouk', name: 'Al Farouk Center', nameAr: 'سنتر الفاروق',
      type: 'center_student_pays', paymentSchedule: 'per_lesson',
      commissionRate: 20,
      isActive: true, createdAt: new Date().toISOString(),
    },
    {
      id: 'src_manara', name: 'Al Manara Center', nameAr: 'سنتر المنارة',
      type: 'center_pays', paymentSchedule: 'per_lesson',
      commissionRate: 25,
      isActive: true, createdAt: new Date().toISOString(),
    },
    {
      id: 'src_roya', name: 'Roya Center', nameAr: 'سنتر رؤية',
      type: 'center_pays', paymentSchedule: 'per_lesson',
      commissionRate: 25,
      isActive: true, createdAt: new Date().toISOString(),
    },
    {
      id: 'src_4geeks', name: '4GEEKS', nameAr: '4GEEKS',
      type: 'self_collect', paymentSchedule: 'per_lesson',
      commissionRate: 0,
      roomRental: 40,
      isActive: true, createdAt: new Date().toISOString(),
    },
    {
      id: 'src_cambridge8', name: 'Cambridge Grade 8 Math', nameAr: 'كامبريدج رياضيات الصف 8',
      type: 'online', paymentSchedule: 'bimonthly',
      isActive: true, createdAt: new Date().toISOString(),
    },
    {
      id: 'src_cambridge10', name: 'Cambridge Grade 10 Math', nameAr: 'كامبريدج رياضيات الصف 10',
      type: 'online', paymentSchedule: 'bimonthly',
      isActive: true, createdAt: new Date().toISOString(),
    },
    {
      id: 'src_cambridge9', name: 'Cambridge Grade 9 Math', nameAr: 'كامبريدج رياضيات الصف 9',
      type: 'online', paymentSchedule: 'bimonthly',
      isActive: true, createdAt: new Date().toISOString(),
    },
    {
      id: 'src_yahya', name: 'Yahya - Math', nameAr: 'يحيى - رياضيات',
      type: 'online', paymentSchedule: 'bimonthly',
      isActive: true, createdAt: new Date().toISOString(),
    },
    {
      id: 'src_ismail', name: 'Ismail - Programming', nameAr: 'إسماعيل - برمجة',
      type: 'online', paymentSchedule: 'irregular',
      ratePerLesson: 150,
      isActive: true, createdAt: new Date().toISOString(),
    },
    {
      id: 'src_mohamed', name: 'Mohamed - Jordan - Programming', nameAr: 'محمد - الأردن - برمجة',
      type: 'online', paymentSchedule: 'monthly',
      monthlyRate: 1600,
      isActive: true, createdAt: new Date().toISOString(),
    },
    {
      id: 'src_anasmalek', name: 'Anas', nameAr: 'أنس',
      type: 'online', paymentSchedule: 'package',
      packageLessons: 8, packageRate: 1000,
      isActive: true, createdAt: new Date().toISOString(),
    },
  ];
}

// ==================== Students ====================

export function getStudents(): Student[] {
  return getStore<Student>(STORAGE_KEYS.students);
}

export function addStudent(student: Omit<Student, 'id' | 'createdAt'>): Student {
  const students = getStudents();
  const newStudent: Student = { ...student, id: generateId(), createdAt: new Date().toISOString() };
  students.push(newStudent);
  setStore(STORAGE_KEYS.students, students);
  return newStudent;
}

export function updateStudent(id: string, updates: Partial<Student>): Student {
  const students = getStudents();
  const idx = students.findIndex(s => s.id === id);
  if (idx === -1) throw new Error('Student not found');
  students[idx] = { ...students[idx], ...updates };
  setStore(STORAGE_KEYS.students, students);
  return students[idx];
}

export function deleteStudent(id: string): void {
  const students = getStudents().filter(s => s.id !== id);
  setStore(STORAGE_KEYS.students, students);
}

// ==================== Lessons ====================

export function getLessons(): Lesson[] {
  return getStore<Lesson>(STORAGE_KEYS.lessons);
}

/**
 * A completed lesson with nothing left to collect. It leaves the active lessons list
 * and sits in the archive: the record stays exactly as it is, nothing is deleted.
 */
export function isLessonSettled(lesson: Lesson): boolean {
  return lesson.status === 'completed' && lesson.amountEarned - lesson.amountReceived <= 0;
}

export function addLesson(lesson: Omit<Lesson, 'id' | 'createdAt' | 'updatedAt'>): Lesson {
  const lessons = getLessons();
  const now = new Date().toISOString();
  const newLesson: Lesson = { ...lesson, id: generateId(), createdAt: now, updatedAt: now };
  lessons.push(newLesson);
  setStore(STORAGE_KEYS.lessons, lessons);

  // If payment received, update wallet and create transaction
  if (newLesson.amountReceived > 0 && newLesson.paymentWalletId && newLesson.status === 'completed') {
    adjustWalletBalance(newLesson.paymentWalletId, newLesson.amountReceived);
    addTransaction({
      type: 'income',
      amount: newLesson.amountReceived,
      walletId: newLesson.paymentWalletId,
      incomeSourceId: newLesson.incomeSourceId,
      lessonId: newLesson.id,
      description: `درس: ${newLesson.studentName || newLesson.subject}`,
      date: newLesson.date,
    });
  }

  return newLesson;
}

export function updateLesson(id: string, updates: Partial<Lesson>): Lesson {
  const lessons = getLessons();
  const idx = lessons.findIndex(l => l.id === id);
  if (idx === -1) throw new Error('Lesson not found');
  lessons[idx] = { ...lessons[idx], ...updates, updatedAt: new Date().toISOString() };
  setStore(STORAGE_KEYS.lessons, lessons);
  return lessons[idx];
}

export function deleteLesson(id: string): void {
  const lessons = getLessons();
  const lesson = lessons.find(l => l.id === id);
  if (lesson && lesson.amountReceived > 0 && lesson.paymentWalletId) {
    // Reverse the wallet adjustment
    adjustWalletBalance(lesson.paymentWalletId, -lesson.amountReceived);
    // Remove associated transaction
    const txns = getStoredTransactions().filter(t => t.lessonId !== id);
    setStore(STORAGE_KEYS.transactions, txns);
  }
  setStore(STORAGE_KEYS.lessons, lessons.filter(l => l.id !== id));
}

/**
 * Settles whatever is still unpaid on a completed lesson: fills the received amount,
 * puts the money in the chosen wallet and books it as income.
 */
export function collectLessonRemaining(lessonId: string, walletId: string, date?: string): Lesson | null {
  const lessons = getLessons();
  const idx = lessons.findIndex(l => l.id === lessonId);
  if (idx === -1) return null;
  const lesson = lessons[idx];
  const outstanding = Math.max(0, lesson.amountEarned - lesson.amountReceived);
  if (outstanding <= 0) return lesson;

  lessons[idx] = {
    ...lesson,
    amountReceived: lesson.amountEarned,
    paymentWalletId: walletId,
    updatedAt: new Date().toISOString(),
  };
  setStore(STORAGE_KEYS.lessons, lessons);

  adjustWalletBalance(walletId, outstanding);
  addTransaction({
    type: 'income',
    amount: outstanding,
    walletId,
    incomeSourceId: lesson.incomeSourceId,
    lessonId: lesson.id,
    description: `درس: ${lesson.studentName || lesson.subject}`,
    date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : toDateStr(new Date()),
  });

  return lessons[idx];
}

/**
 * Settles the outstanding money on many completed lessons at once, the way a school
 * pays one transfer for several students. The wallet moves once with the total, and
 * each lesson keeps its own income entry so deleting a lesson still reverses its own money.
 */
export function collectLessonsBulk(lessonIds: string[], walletId: string, date: string, description: string): number {
  const lessons = getLessons();
  const wanted = new Set(lessonIds);
  const settled: { lesson: Lesson; outstanding: number }[] = [];

  const updated = lessons.map(l => {
    if (!wanted.has(l.id)) return l;
    const outstanding = Math.max(0, l.amountEarned - l.amountReceived);
    if (outstanding <= 0) return l;
    settled.push({ lesson: l, outstanding });
    return { ...l, amountReceived: l.amountEarned, paymentWalletId: walletId, updatedAt: new Date().toISOString() };
  });

  const total = settled.reduce((sum, s) => sum + s.outstanding, 0);
  if (total <= 0) return 0;

  setStore(STORAGE_KEYS.lessons, updated);
  adjustWalletBalance(walletId, total);

  settled.forEach(({ lesson, outstanding }) => {
    addTransaction({
      type: 'income',
      amount: outstanding,
      walletId,
      incomeSourceId: lesson.incomeSourceId,
      lessonId: lesson.id,
      description: `${description}: ${lesson.studentName || lesson.subject}`,
      date,
    });
  });

  return total;
}

// ==================== Transactions ====================

/** Only the rows the app wrote down. Used by everything that saves, so a built row is never stored. */
function getStoredTransactions(): Transaction[] {
  return getStore<Transaction>(STORAGE_KEYS.transactions);
}

/**
 * Every transaction, plus one line for each movement the app never wrote down itself:
 * a book transfer, a repayment in «ليا عند ناس», an amanah in «ماسكها لناس», a wallet fix.
 * So the wallet balance can be explained line by line, while income stays exactly as it was.
 */
export function getTransactions(): Transaction[] {
  reconcilePaymentsAndSettlements();
  return [...getStoredTransactions(), ...getWalletMovementRows()];
}

export function addTransaction(txn: Omit<Transaction, 'id' | 'createdAt'>): Transaction {
  const transactions = getStoredTransactions();
  const newTxn: Transaction = { ...txn, id: generateId(), createdAt: new Date().toISOString() };
  transactions.push(newTxn);
  setStore(STORAGE_KEYS.transactions, transactions);
  return newTxn;
}

/**
 * The expense that «دفع قسط» books for an instalment: «قسط 3 من 8 — الجمعية».
 * Writing and reading it go through these two helpers so the format stays in one place.
 */
export function installmentDescription(paid: number, total: number, name: string): string {
  return `قسط ${paid} من ${total} — ${name}`;
}

export function isInstallmentPayment(txn: Transaction): boolean {
  return txn.type === 'expense' && /^قسط\s+\d+\s+من\s+\d+\s+—/.test(txn.description || '');
}

export function addExpense(amount: number, category: string, walletId: string, date: string, description?: string, incomeSourceId?: string): Transaction {
  adjustWalletBalance(walletId, -amount);
  return addTransaction({
    type: 'expense',
    amount,
    category,
    walletId,
    incomeSourceId,
    date,
    description: description || category,
  });
}

export function getCenterExpenses(centerId: string): Transaction[] {
  return getTransactions().filter(t => t.type === 'expense' && (t.incomeSourceId === centerId || (centerId === 'src_4geeks' && t.category === 'إيجار قاعة')));
}

export function addIncome(amount: number, walletId: string, date: string, incomeSourceId?: string, description?: string): Transaction {
  adjustWalletBalance(walletId, amount);
  return addTransaction({
    type: 'income',
    amount,
    walletId,
    incomeSourceId,
    date,
    description: description || 'دخل',
  });
}

export function addTransfer(amount: number, fromWalletId: string, toWalletId: string, date: string, description?: string): Transaction {
  adjustWalletBalance(fromWalletId, -amount);
  adjustWalletBalance(toWalletId, amount);
  return addTransaction({
    type: 'transfer',
    amount,
    walletId: fromWalletId,
    targetWalletId: toWalletId,
    date,
    description: description || 'تحويل داخلي',
  });
}

export function updateTransaction(id: string, updates: Partial<Transaction>): Transaction {
  const txns = getStoredTransactions();
  const idx = txns.findIndex(t => t.id === id);
  if (idx === -1) throw new Error('Transaction not found');
  const old = txns[idx];

  // 1. Reverse old wallet effects
  if (old.type === 'income' && !old.noWalletEffect) {
    adjustWalletBalance(old.walletId, -old.amount);
  } else if (old.type === 'expense') {
    adjustWalletBalance(old.walletId, old.amount);
  } else if (old.type === 'transfer') {
    // A transfer to nobody is money that left the wallets (returning an amanah): only the source moves.
    adjustWalletBalance(old.walletId, old.amount);
    if (old.targetWalletId) adjustWalletBalance(old.targetWalletId, -old.amount);
  }

  // 2. Apply updates
  const updated = { ...old, ...updates };
  txns[idx] = updated;
  setStore(STORAGE_KEYS.transactions, txns);

  // 3. Apply new wallet effects
  if (updated.type === 'income' && !updated.noWalletEffect) {
    adjustWalletBalance(updated.walletId, updated.amount);
  } else if (updated.type === 'expense') {
    adjustWalletBalance(updated.walletId, -updated.amount);
  } else if (updated.type === 'transfer') {
    adjustWalletBalance(updated.walletId, -updated.amount);
    if (updated.targetWalletId) adjustWalletBalance(updated.targetWalletId, updated.amount);
  }

  return updated;
}

export function deleteTransaction(id: string): void {
  const txns = getStoredTransactions();
  const txn = txns.find(t => t.id === id);
  if (!txn) return;

  // Reverse wallet effects
  if (txn.type === 'income' && !txn.noWalletEffect) {
    adjustWalletBalance(txn.walletId, -txn.amount);
  } else if (txn.type === 'expense') {
    adjustWalletBalance(txn.walletId, txn.amount);
  } else if (txn.type === 'transfer') {
    adjustWalletBalance(txn.walletId, txn.amount);
    if (txn.targetWalletId) adjustWalletBalance(txn.targetWalletId, -txn.amount);
  }

  setStore(STORAGE_KEYS.transactions, txns.filter(t => t.id !== id));
}

// ==================== Expense Categories ====================

export function getExpenseCategories(): ExpenseCategory[] {
  const cats = getStore<ExpenseCategory>(STORAGE_KEYS.expenseCategories);
  if (cats.length === 0) {
    const defaults = getDefaultExpenseCategories();
    setStore(STORAGE_KEYS.expenseCategories, defaults);
    return defaults;
  }
  // A category added after his data existed still shows up, once.
  if (!cats.some(c => c.nameAr === BOOK_EXPENSE_CATEGORY)) {
    cats.push({ id: 'cat_book_print', name: 'Book Printing', nameAr: BOOK_EXPENSE_CATEGORY, icon: '📕', isDefault: true, createdAt: new Date().toISOString() });
    setStore(STORAGE_KEYS.expenseCategories, cats);
  }
  if (!cats.some(c => c.nameAr === DEBT_EXPENSE_CATEGORY)) {
    cats.push({ id: 'cat_debt_repay', name: 'Debt Repayment', nameAr: DEBT_EXPENSE_CATEGORY, icon: '🤝', isDefault: true, createdAt: new Date().toISOString() });
    setStore(STORAGE_KEYS.expenseCategories, cats);
  }
  return cats;
}

export function addExpenseCategory(name: string, nameAr: string, icon: string): ExpenseCategory {
  const cats = getExpenseCategories();
  const newCat: ExpenseCategory = {
    id: generateId(), name, nameAr, icon, isDefault: false, createdAt: new Date().toISOString()
  };
  cats.push(newCat);
  setStore(STORAGE_KEYS.expenseCategories, cats);
  return newCat;
}

export function deleteExpenseCategory(id: string): void {
  const cats = getExpenseCategories().filter(c => c.id !== id || c.isDefault);
  setStore(STORAGE_KEYS.expenseCategories, cats);
}

function getDefaultExpenseCategories(): ExpenseCategory[] {
  return [
    { id: 'cat_transport', name: 'Transportation', nameAr: 'مواصلات', icon: '🚗', isDefault: true, createdAt: new Date().toISOString() },
    { id: 'cat_food', name: 'Food & Drinks', nameAr: 'أكل ومشروبات', icon: '🍔', isDefault: true, createdAt: new Date().toISOString() },
    { id: 'cat_college', name: 'College', nameAr: 'كلية', icon: '🎓', isDefault: true, createdAt: new Date().toISOString() },
    { id: 'cat_shopping', name: 'Personal Shopping', nameAr: 'مشتريات شخصية', icon: '🛍️', isDefault: true, createdAt: new Date().toISOString() },
    { id: 'cat_work', name: 'Teaching / Work', nameAr: 'تدريس / شغل', icon: '💼', isDefault: true, createdAt: new Date().toISOString() },
    { id: 'cat_rental', name: 'Room Rental', nameAr: 'إيجار قاعة', icon: '🏠', isDefault: true, createdAt: new Date().toISOString() },
    { id: 'cat_center_share', name: 'Center Share', nameAr: 'نصيب السنتر', icon: '🏫', isDefault: true, createdAt: new Date().toISOString() },
    { id: 'cat_book_print', name: 'Book Printing', nameAr: BOOK_EXPENSE_CATEGORY, icon: '📕', isDefault: true, createdAt: new Date().toISOString() },
    { id: 'cat_other', name: 'Other', nameAr: 'أخرى', icon: '📦', isDefault: true, createdAt: new Date().toISOString() },
  ];
}

// ==================== Obligations ====================

export function getObligations(): Obligation[] {
  const obs = getStore<Obligation>(STORAGE_KEYS.obligations);
  if (obs.length === 0) {
    const defaults = getDefaultObligations();
    setStore(STORAGE_KEYS.obligations, defaults);
    return defaults;
  }
  return obs;
}

export function addObligation(obligation: Omit<Obligation, 'id' | 'createdAt' | 'updatedAt'>): Obligation {
  const obs = getObligations();
  const now = new Date().toISOString();
  const newOb: Obligation = { ...obligation, id: generateId(), createdAt: now, updatedAt: now };
  obs.push(newOb);
  setStore(STORAGE_KEYS.obligations, obs);
  return newOb;
}

export function updateObligation(id: string, updates: Partial<Obligation>): Obligation {
  const obs = getObligations();
  const idx = obs.findIndex(o => o.id === id);
  if (idx === -1) throw new Error('Obligation not found');
  obs[idx] = { ...obs[idx], ...updates, updatedAt: new Date().toISOString() };
  setStore(STORAGE_KEYS.obligations, obs);
  return obs[idx];
}

export function deleteObligation(id: string): void {
  const obs = getObligations().filter(o => o.id !== id);
  setStore(STORAGE_KEYS.obligations, obs);
}

export function reserveForObligation(id: string, amount: number): Obligation {
  return updateObligation(id, { reservedAmount: amount });
}

function getDefaultObligations(): Obligation[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'ob_association', name: 'Monthly Association', nameAr: 'الجمعية الشهرية',
      totalAmount: 7000, reservedAmount: 0,
      dueDate: getNextDueDate(21),
      isRecurring: true, recurringDay: 21,
      status: 'active', createdAt: now, updatedAt: now,
    },
    {
      id: 'ob_college', name: 'College Fees', nameAr: 'مصاريف الكلية',
      totalAmount: 7000, reservedAmount: 0,
      dueDate: '2027-01-15',
      isRecurring: false,
      status: 'active', createdAt: now, updatedAt: now,
    },
  ];
}

function getNextDueDate(day: number): string {
  const now = new Date();
  let date = new Date(now.getFullYear(), now.getMonth(), day);
  if (date <= now) {
    date = new Date(now.getFullYear(), now.getMonth() + 1, day);
  }
  return toDateStr(date);
}

// ==================== Settings ====================

export function getSettings(): AppSettings {
  if (typeof window === 'undefined') return { id: 'settings', darkMode: false, language: 'ar', currency: 'EGP' };
  const data = localStorage.getItem(STORAGE_KEYS.settings);
  if (!data) {
    const defaults: AppSettings = { id: 'settings', darkMode: false, language: 'ar', currency: 'EGP' };
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(defaults));
    return defaults;
  }
  return JSON.parse(data);
}

export function updateSettings(updates: Partial<AppSettings>): AppSettings {
  const settings = { ...getSettings(), ...updates };
  localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
  return settings;
}

// ==================== Analytics / Calculations ====================

export function getTotalBalance(): number {
  return getWallets().reduce((sum, w) => sum + w.balance, 0);
}

export function getTotalReserved(): number {
  return getObligations()
    .filter(o => o.status === 'active')
    .reduce((sum, o) => sum + o.reservedAmount, 0);
}

export function getOwedToCenters(): number {
  if (typeof window === 'undefined') return 0;
  const payments = getStore<StudentPayment>(CENTER_KEYS.payments);
  const settlements = getStore<CenterSettlement>(CENTER_KEYS.settlements);
  // Money he is still holding for a center = the negative side of each center's net balance.
  let owed = 0;
  getIncomeSources().forEach(src => {
    // A center that collects on his behalf can never be owed money by him.
    if (src.type === 'center_pays') return;
    const balance = computeCenterBalance(src.id, payments, settlements);
    if (balance.remaining < 0) owed += -balance.remaining;
  });
  return Math.round(owed * 100) / 100;
}

export function getAvailableBalance(): number {
  return getTotalBalance() - getTotalReserved() - getOwedToCenters();
}

export function getMonthlyIncome(year?: number, month?: number): number {
  const now = new Date();
  const y = year ?? now.getFullYear();
  const m = month ?? now.getMonth();
  return getTransactions()
    .filter(t => {
      if (t.type !== 'income' || t.countsAsIncome === false) return false;
      const d = new Date(t.date);
      return d.getFullYear() === y && d.getMonth() === m;
    })
    .reduce((sum, t) => sum + t.amount, 0);
}

export function getMonthlyExpenses(year?: number, month?: number): number {
  const now = new Date();
  const y = year ?? now.getFullYear();
  const m = month ?? now.getMonth();
  return getTransactions()
    .filter(t => {
      if (t.type !== 'expense') return false;
      const d = new Date(t.date);
      return d.getFullYear() === y && d.getMonth() === m;
    })
    .reduce((sum, t) => sum + t.amount, 0);
}

export function getOutstandingPayments(): number {
  return getLessons()
    .filter(l => l.status === 'completed')
    .reduce((sum, l) => sum + (l.amountEarned - l.amountReceived), 0);
}

export function getMonthlyExpenseBreakdown(year?: number, month?: number): Record<string, number> {
  const now = new Date();
  const y = year ?? now.getFullYear();
  const m = month ?? now.getMonth();
  const breakdown: Record<string, number> = {};
  getTransactions()
    .filter(t => {
      if (t.type !== 'expense') return false;
      const d = new Date(t.date);
      return d.getFullYear() === y && d.getMonth() === m;
    })
    .forEach(t => {
      const cat = t.category || 'أخرى';
      breakdown[cat] = (breakdown[cat] || 0) + t.amount;
    });
  return breakdown;
}

// ==================== Center Students ====================

const CENTER_KEYS = {
  students: 'mmm_center_students',
  sessions: 'mmm_student_sessions',
  payments: 'mmm_student_payments',
  settlements: 'mmm_center_settlements',
  groupSessions: 'mmm_center_group_sessions',
  cycleReady: 'mmm_center_cycle_ready',
  cycleCollected: 'mmm_center_cycle_collected',
  groupCollections: 'mmm_center_group_collections',
} as const;

export function getCenterStudents(centerId?: string): CenterStudent[] {
  const all = getStore<CenterStudent>(CENTER_KEYS.students);
  return centerId ? all.filter(s => s.centerId === centerId) : all;
}

export function addCenterStudent(student: Omit<CenterStudent, 'id' | 'createdAt' | 'updatedAt'>): CenterStudent {
  const students = getStore<CenterStudent>(CENTER_KEYS.students);
  const now = new Date().toISOString();
  const s: CenterStudent = { ...student, id: generateId(), createdAt: now, updatedAt: now };
  students.push(s);
  setStore(CENTER_KEYS.students, students);
  return s;
}

export function updateCenterStudent(id: string, updates: Partial<CenterStudent>): CenterStudent {
  const students = getStore<CenterStudent>(CENTER_KEYS.students);
  const idx = students.findIndex(s => s.id === id);
  if (idx === -1) throw new Error('Student not found');
  students[idx] = { ...students[idx], ...updates, updatedAt: new Date().toISOString() };
  setStore(CENTER_KEYS.students, students);
  return students[idx];
}

export function deleteCenterStudent(id: string): void {
  setStore(CENTER_KEYS.students, getStore<CenterStudent>(CENTER_KEYS.students).filter(s => s.id !== id));
  // Also delete related sessions and payments
  setStore(CENTER_KEYS.sessions, getStore<StudentSession>(CENTER_KEYS.sessions).filter(s => s.studentId !== id));
  setStore(CENTER_KEYS.payments, getStore<StudentPayment>(CENTER_KEYS.payments).filter(p => p.studentId !== id));
}

// ==================== Student Sessions ====================

export function getStudentSessions(centerId?: string, studentId?: string): StudentSession[] {
  let all = getStore<StudentSession>(CENTER_KEYS.sessions);
  if (centerId) all = all.filter(s => s.centerId === centerId);
  if (studentId) all = all.filter(s => s.studentId === studentId);
  return all;
}

export function addStudentSession(session: Omit<StudentSession, 'id' | 'createdAt'>): StudentSession {
  const sessions = getStore<StudentSession>(CENTER_KEYS.sessions);
  const s: StudentSession = { ...session, id: generateId(), createdAt: new Date().toISOString() };
  sessions.push(s);
  setStore(CENTER_KEYS.sessions, sessions);
  return s;
}

export function updateStudentSession(id: string, updates: Partial<StudentSession>): void {
  const sessions = getStore<StudentSession>(CENTER_KEYS.sessions);
  const idx = sessions.findIndex(s => s.id === id);
  if (idx !== -1) { sessions[idx] = { ...sessions[idx], ...updates }; setStore(CENTER_KEYS.sessions, sessions); }
}

export function deleteStudentSession(id: string): void {
  setStore(CENTER_KEYS.sessions, getStore<StudentSession>(CENTER_KEYS.sessions).filter(s => s.id !== id));
}

// ==================== Student Payments ====================

export function getStudentPayments(centerId?: string, studentId?: string): StudentPayment[] {
  let all = getStore<StudentPayment>(CENTER_KEYS.payments);
  if (centerId) all = all.filter(p => p.centerId === centerId);
  if (studentId) all = all.filter(p => p.studentId === studentId);
  return all;
}

export function addStudentPayment(payment: Omit<StudentPayment, 'id' | 'createdAt'>): StudentPayment {
  const payments = getStore<StudentPayment>(CENTER_KEYS.payments);
  const pId = generateId();
  // Split the payment from the center's rate unless the two shares were typed in.
  const split = splitPayment(payment.amount, payment.centerId, payment.myShare, payment.centerShare);
  const p: StudentPayment = { ...payment, myShare: split.myShare, centerShare: split.centerShare, id: pId, createdAt: new Date().toISOString() };

  // If he received the money, the WHOLE amount lands in the wallet.
  // The center's cut stays behind as a liability until the settlement clears it.
  if (p.receivedBy === 'me' && p.walletId) {
    const amountToWallet = p.amount;
    adjustWalletBalance(p.walletId, amountToWallet);

    const student = getCenterStudents().find(s => s.id === p.studentId);
    const center = getIncomeSources().find(s => s.id === p.centerId);
    const studentName = student?.name || 'طالب';
    const centerName = center?.nameAr || '';

    const txn = addTransaction({
      type: 'income',
      amount: amountToWallet,
      walletId: p.walletId,
      incomeSourceId: p.centerId,
      paymentId: p.id,
      date: p.date,
      description: `تحصيل: ${studentName}${centerName ? ` (${centerName})` : ''}${p.centerShare ? ` — نصيب السنتر: ${p.centerShare} ج.م` : ''}`,
    });
    p.transactionId = txn.id;
  }

  payments.push(p);
  setStore(CENTER_KEYS.payments, payments);
  return p;
}

export function deleteStudentPayment(id: string): void {
  const payments = getStore<StudentPayment>(CENTER_KEYS.payments);
  const p = payments.find(x => x.id === id);
  if (p && p.receivedBy === 'me' && p.walletId) {
    const amountToReverse = p.amount;
    adjustWalletBalance(p.walletId, -amountToReverse);

    // Remove associated transaction
    const txns = getStoredTransactions().filter(t => t.paymentId !== id && t.id !== p.transactionId);
    setStore(STORAGE_KEYS.transactions, txns);
  }
  setStore(CENTER_KEYS.payments, payments.filter(x => x.id !== id));
}

// ==================== Center Settlements ====================

export function getCenterSettlements(centerId?: string): CenterSettlement[] {
  const all = getStore<CenterSettlement>(CENTER_KEYS.settlements);
  return centerId ? all.filter(s => s.centerId === centerId) : all;
}

// ==================== Settlement math (both directions, one net number) ====================

export interface CenterBalance {
  /** What the center owes him: only the cycles it has finished collecting from every student. */
  receivable: number;
  /** Sessions given but the center has not collected from all students yet. */
  pending: number;
  /** What he owes the center: the center's cut of money he collected himself. */
  liability: number;
  /** Net cash already received from the center (negative means he paid the center). */
  settled: number;
  /** receivable - liability */
  net: number;
  /** net - settled. Positive = the center still owes him. Negative = he still owes the center. */
  remaining: number;
}

/** Split a payment using the center's stored rate; typed shares win over the derived ones. */
export function splitPayment(amount: number, centerId: string, myShare?: number, centerShare?: number): { myShare: number; centerShare: number } {
  const center = getIncomeSources().find(s => s.id === centerId);
  const rate = center?.commissionRate ?? 0;
  const derivedCenter = Math.round(amount * rate) / 100;
  const cs = centerShare != null ? centerShare : derivedCenter;
  const ms = myShare != null ? myShare : amount - cs;
  return { myShare: ms, centerShare: cs };
}

/**
 * What the center owes him.
 * - center_pays (المنارة / رؤيا): the center collects from the students and pays him only after
 *   every student has paid for that cycle, so only the cycles he marked as ready count.
 * - any other center: his share of the payments the center itself collected.
 */
export function getCenterReceivable(centerId: string, paymentsIn?: StudentPayment[]): number {
  const src = getIncomeSources().find(s => s.id === centerId);
  const rate = src?.commissionRate ?? 0;
  if (src?.type === 'center_pays') {
    // Every cycle the center has not paid for yet, at its full 8-session value.
    const collected = getCollectedCycles(centerId);
    const owed = getCenterCycleValues(centerId)
      .filter(c => !collected.includes(c.cycleNumber))
      .reduce((sum, c) => sum + c.earned, 0);
    return Math.round(owed * (100 - rate)) / 100;
  }
  const payments = paymentsIn || getStore<StudentPayment>(CENTER_KEYS.payments);
  return payments
    .filter(p => p.centerId === centerId && p.receivedBy === 'center')
    .reduce((sum, p) => sum + (p.myShare ?? (p.amount - Math.round(p.amount * rate) / 100)), 0);
}

/** Sessions already given but the center has not finished collecting for that cycle. */
export function getCenterPending(centerId: string): number {
  const src = getIncomeSources().find(s => s.id === centerId);
  if (src?.type !== 'center_pays') return 0;
  const rate = src.commissionRate ?? 0;
  const collected = getCollectedCycles(centerId);
  const open = getCenterCycleValues(centerId).filter(c => !collected.includes(c.cycleNumber));
  if (open.length === 0) return 0;
  // Everything owed except the newest cycle, which the collection card shows on its own.
  const newest = Math.max(...open.map(c => c.cycleNumber));
  const backlog = open.filter(c => c.cycleNumber !== newest).reduce((sum, c) => sum + c.earned, 0);
  return Math.round(backlog * (100 - rate)) / 100;
}

/** Cycles he flagged as "every student paid, the center owes me now". */
export function getReadyCycles(centerId: string): number[] {
  const all = getStore<{ centerId: string; cycleNumber: number }>(CENTER_KEYS.cycleReady);
  return all.filter(r => r.centerId === centerId).map(r => r.cycleNumber);
}

export function setCycleReady(centerId: string, cycleNumber: number, ready: boolean): void {
  const all = getStore<{ centerId: string; cycleNumber: number }>(CENTER_KEYS.cycleReady);
  const rest = all.filter(r => !(r.centerId === centerId && r.cycleNumber === cycleNumber));
  if (ready) rest.push({ centerId, cycleNumber });
  setStore(CENTER_KEYS.cycleReady, rest);
}

/** Cycles the center has already paid him for (he collected the lump). */
export function getCollectedCycles(centerId: string): number[] {
  const all = getStore<{ centerId: string; cycleNumber: number }>(CENTER_KEYS.cycleCollected);
  return all.filter(r => r.centerId === centerId).map(r => r.cycleNumber);
}

export function setCycleCollected(centerId: string, cycleNumber: number, collected: boolean): void {
  const all = getStore<{ centerId: string; cycleNumber: number }>(CENTER_KEYS.cycleCollected);
  const rest = all.filter(r => !(r.centerId === centerId && r.cycleNumber === cycleNumber));
  if (collected) rest.push({ centerId, cycleNumber });
  setStore(CENTER_KEYS.cycleCollected, rest);
}

/** Gross value of every 8-session cycle at this center, from the sessions he recorded. */
export function getCenterCycleValues(centerId: string): { cycleNumber: number; sessions: number; earned: number }[] {
  const groupSessions = getCenterGroupSessions(centerId);
  const students = getCenterStudents(centerId);
  const byId = new Map(students.map(s => [s.id, s]));
  const src = getIncomeSources().find(s => s.id === centerId);
  // A student's session rate; a monthly rate covers one 8-session cycle.
  const rateOf = (st?: CenterStudent) => {
    if (st?.ratePerLesson) return st.ratePerLesson;
    if (st?.monthlyRate) return st.monthlyRate / 8;
    return src?.ratePerLesson ?? 0;
  };
  const perSession = (ids: string[]) => ids.reduce((sum, id) => sum + rateOf(byId.get(id)), 0);

  const map = new Map<number, { cycleNumber: number; sessions: number; earned: number }>();

  if (groupSessions.length > 0) {
    groupSessions.forEach(g => {
      const cyc = Math.max(1, Math.ceil((g.sessionNumber || 1) / 8));
      const cur = map.get(cyc) || { cycleNumber: cyc, sessions: 0, earned: 0 };
      cur.sessions += 1;
      cur.earned += perSession(g.attendeeStudentIds);
      map.set(cyc, cur);
    });
  } else {
    const sessions = getStudentSessions(centerId).filter(s => s.status === 'completed');
    const dates = Array.from(new Set(sessions.map(s => s.date))).sort();
    const cycleOfDate = new Map<string, number>();
    dates.forEach((d, i) => cycleOfDate.set(d, Math.floor(i / 8) + 1));
    sessions.forEach(s => {
      const cyc = cycleOfDate.get(s.date) || 1;
      const cur = map.get(cyc) || { cycleNumber: cyc, sessions: 0, earned: 0 };
      cur.earned += s.amountEarned;
      map.set(cyc, cur);
    });
    map.forEach(v => {
      v.sessions = dates.filter(d => (cycleOfDate.get(d) || 1) === v.cycleNumber).length;
    });
  }

  const values = Array.from(map.values()).sort((a, b) => a.cycleNumber - b.cycleNumber);

  // At a center that pays him, a cycle is worth the full 8 sessions: the center settles the
  // whole cycle once the students have paid, even if only part of it has been given yet.
  if (src?.type === 'center_pays') {
    // Each cycle is worth 8 sessions for the students enrolled in it; a student who
    // joins from a later cycle is not counted in the earlier ones.
    return values.map(v => {
      const ids = students.filter(s => s.isActive && (s.startCycle ?? 1) <= v.cycleNumber).map(s => s.id);
      return { ...v, earned: 8 * perSession(ids) };
    });
  }

  return values;
}

/** One full cycle at a center that pays him: 8 sessions at the students' rate. */
export function getCenterFullCycleValue(centerId: string, cycleNumber = 1): { perSession: number; gross: number; share: number; studentCount: number } {
  const students = getCenterStudents(centerId).filter(s => s.isActive && (s.startCycle ?? 1) <= cycleNumber);
  const src = getIncomeSources().find(s => s.id === centerId);
  const rate = src?.commissionRate ?? 0;
  const perSession = students.reduce((sum, st) => {
    if (st.ratePerLesson) return sum + st.ratePerLesson;
    if (st.monthlyRate) return sum + st.monthlyRate / 8;
    return sum + (src?.ratePerLesson ?? 0);
  }, 0);
  const gross = 8 * perSession;
  return { perSession, gross, share: Math.round(gross * (100 - rate)) / 100, studentCount: students.length };
}

export function computeCenterBalance(centerId: string, paymentsIn?: StudentPayment[], settlementsIn?: CenterSettlement[]): CenterBalance {
  const payments = paymentsIn || getStore<StudentPayment>(CENTER_KEYS.payments);
  const settlements = settlementsIn || getStore<CenterSettlement>(CENTER_KEYS.settlements);
  const centerPayments = payments.filter(p => p.centerId === centerId);
  const receivable = getCenterReceivable(centerId, centerPayments);
  const pending = getCenterPending(centerId);
  const liability = centerPayments
    .filter(p => p.receivedBy === 'me')
    .reduce((sum, p) => sum + (p.centerShare ?? 0), 0);
  const settled = settlements
    .filter(s => s.centerId === centerId)
    .reduce((sum, s) => sum + s.amount, 0);
  const net = receivable - liability;
  return {
    receivable: Math.round(receivable * 100) / 100,
    pending: Math.round(pending * 100) / 100,
    liability: Math.round(liability * 100) / 100,
    settled: Math.round(settled * 100) / 100,
    net: Math.round(net * 100) / 100,
    remaining: Math.round((net - settled) * 100) / 100,
  };
}

export function getCenterSettlementSummary(centerId: string): CenterBalance {
  return computeCenterBalance(centerId);
}

export function addCenterSettlement(settlement: Omit<CenterSettlement, 'id' | 'createdAt'>): CenterSettlement {
  const settlements = getStore<CenterSettlement>(CENTER_KEYS.settlements);
  const sId = generateId();
  const s: CenterSettlement = { ...settlement, id: sId, createdAt: new Date().toISOString() };

  // Positive = cash received from the center, negative = cash paid to the center.
  const center = getIncomeSources().find(src => src.id === s.centerId);
  const centerName = center?.nameAr || 'سنتر';
  const isOut = s.amount < 0;
  adjustWalletBalance(s.walletId, s.amount);
  const txn = addTransaction({
    type: isOut ? 'expense' : 'income',
    amount: Math.abs(s.amount),
    category: isOut ? 'نصيب السنتر' : undefined,
    walletId: s.walletId,
    incomeSourceId: s.centerId,
    settlementId: s.id,
    date: s.date,
    description: isOut ? `دفعة للسنتر: ${centerName}` : `تسوية من: ${centerName}`,
  });
  s.transactionId = txn.id;

  settlements.push(s);
  setStore(CENTER_KEYS.settlements, settlements);
  return s;
}

export function deleteCenterSettlement(id: string): void {
  const settlements = getStore<CenterSettlement>(CENTER_KEYS.settlements);
  const s = settlements.find(x => x.id === id);
  if (s) {
    adjustWalletBalance(s.walletId, -s.amount);
    const txns = getStoredTransactions().filter(t => t.settlementId !== id && t.id !== s.transactionId);
    setStore(STORAGE_KEYS.transactions, txns);
  }
  setStore(CENTER_KEYS.settlements, settlements.filter(x => x.id !== id));
}

// ==================== Center Group Sessions (4GEEKS & classes) ====================

export function getCenterGroupSessions(centerId?: string): CenterGroupSession[] {
  const all = getStore<CenterGroupSession>(CENTER_KEYS.groupSessions);
  const filtered = centerId ? all.filter(s => s.centerId === centerId) : all;
  return filtered.sort((a, b) => b.sessionNumber - a.sessionNumber || new Date(b.date).getTime() - new Date(a.date).getTime());
}

export function addCenterGroupSession(session: Omit<CenterGroupSession, 'id' | 'createdAt'>): CenterGroupSession {
  const sessions = getStore<CenterGroupSession>(CENTER_KEYS.groupSessions);
  const newSession: CenterGroupSession = {
    ...session,
    id: generateId(),
    createdAt: new Date().toISOString(),
  };
  sessions.push(newSession);
  setStore(CENTER_KEYS.groupSessions, sessions);
  return newSession;
}

export function deleteCenterGroupSession(id: string): void {
  const sessions = getStore<CenterGroupSession>(CENTER_KEYS.groupSessions);
  setStore(CENTER_KEYS.groupSessions, sessions.filter(s => s.id !== id));
}

// ==================== Center 8-Session Cycle Tracker ====================

export function getCenterCycleStats(centerId: string): CenterCycleStats {
  const groupSessions = getCenterGroupSessions(centerId);
  const studentSessions = getStudentSessions(centerId).filter(s => s.status === 'completed');
  
  // Total distinct sessions given at this center:
  // Can be group sessions count or distinct session dates from student sessions
  const distinctDates = new Set(studentSessions.map(s => s.date));
  const totalSessions = Math.max(groupSessions.length, distinctDates.size);

  const completedCycles = Math.floor(totalSessions / 8);
  const cycleNumber = totalSessions === 0 ? 1 : Math.floor((totalSessions - 1) / 8) + 1;
  const sessionInCycle = totalSessions === 0 ? 0 : ((totalSessions - 1) % 8) + 1;
  const hasPassed8 = totalSessions >= 8;

  const payments = getStudentPayments(centerId);
  const settlements = getCenterSettlements(centerId);
  const totalSettled = settlements.reduce((sum, s) => sum + s.amount, 0);

  const isFarouk = centerId === 'src_farouk';
  const isCenterPays = centerId === 'src_manara' || centerId === 'src_roya';
  const is4Geeks = centerId === 'src_4geeks';

  let owedToMe = 0;
  let totalEarned = 0;

  const balance = computeCenterBalance(centerId, payments, settlements);
  totalEarned = studentSessions.reduce((sum, s) => sum + s.amountEarned, 0);
  if (is4Geeks) {
    const paidTotal = payments.reduce((sum, p) => sum + p.amount, 0);
    owedToMe = Math.max(0, totalEarned - paidTotal);
  } else if (isFarouk || isCenterPays) {
    owedToMe = Math.max(0, balance.remaining);
  } else {
    owedToMe = Math.max(0, totalEarned - totalSettled);
  }

  return {
    centerId,
    totalSessions,
    cycleNumber,
    sessionInCycle,
    hasPassed8,
    completedCycles,
    owedToMe,
    totalEarned,
    totalSettled,
  };
}

// Reconcile any past payments or settlements created before this update
export function reconcilePaymentsAndSettlements(): void {
  if (typeof window === 'undefined') return;
  // Backfill the center commission rate for data created before it existed.
  const sources = getStore<IncomeSource>(STORAGE_KEYS.incomeSources);
  const defaultRates: Record<string, number> = { src_farouk: 20, src_manara: 25, src_roya: 25, src_4geeks: 0 };
  let sourcesModified = false;
  sources.forEach(src => {
    if (src.commissionRate == null && defaultRates[src.id] != null) {
      src.commissionRate = defaultRates[src.id];
      sourcesModified = true;
    }
    // The center's name was spelled wrong in the seed; correct data created before the fix.
    if (src.id === 'src_roya' && src.nameAr === 'سنتر رؤيا') {
      src.nameAr = 'سنتر رؤية';
      sourcesModified = true;
    }
  });
  if (sourcesModified) setStore(STORAGE_KEYS.incomeSources, sources);

  const payments = getStore<StudentPayment>(CENTER_KEYS.payments);
  const settlements = getStore<CenterSettlement>(CENTER_KEYS.settlements);
  let txns = getStore<Transaction>(STORAGE_KEYS.transactions);
  let txnsModified = false;

  payments.forEach(p => {
    if (p.receivedBy === 'me' && p.walletId && p.amount > 0) {
      const amountToWallet = p.amount;
      const hasTxn = txns.some(t => t.paymentId === p.id || (p.transactionId && t.id === p.transactionId));
      if (!hasTxn) {
        const student = getCenterStudents().find(s => s.id === p.studentId);
        const center = getIncomeSources().find(s => s.id === p.centerId);
        const studentName = student?.name || 'طالب';
        const centerName = center?.nameAr || '';
        const centerShareNote = p.centerShare && p.centerShare > 0 ? ` (نصيب السنتر منه: ${p.centerShare} ج.م)` : '';
        const newTxn: Transaction = {
          id: generateId(),
          type: 'income',
          amount: amountToWallet,
          walletId: p.walletId,
          incomeSourceId: p.centerId,
          paymentId: p.id,
          date: p.date,
          description: `تحصيل: ${studentName}${centerName ? ` (${centerName})` : ''}${centerShareNote}`,
          createdAt: p.createdAt || new Date().toISOString(),
        };
        txns.push(newTxn);
        p.transactionId = newTxn.id;
        txnsModified = true;
      }
    }
  });

  settlements.forEach(s => {
    if (s.walletId && s.amount !== 0) {
      const hasTxn = txns.some(t => t.settlementId === s.id || (s.transactionId && t.id === s.transactionId));
      if (!hasTxn) {
        const center = getIncomeSources().find(src => src.id === s.centerId);
        const centerName = center?.nameAr || 'سنتر';
        const isOut = s.amount < 0;
        const newTxn: Transaction = {
          id: generateId(),
          type: isOut ? 'expense' : 'income',
          amount: Math.abs(s.amount),
          category: isOut ? 'نصيب السنتر' : undefined,
          walletId: s.walletId,
          incomeSourceId: s.centerId,
          settlementId: s.id,
          date: s.date,
          description: isOut ? `دفعة للسنتر: ${centerName}` : `تسوية من: ${centerName}`,
          createdAt: s.createdAt || new Date().toISOString(),
        };
        txns.push(newTxn);
        s.transactionId = newTxn.id;
        txnsModified = true;
      }
    }
  });

  if (txnsModified) {
    setStore(STORAGE_KEYS.transactions, txns);
    setStore(CENTER_KEYS.payments, payments);
    setStore(CENTER_KEYS.settlements, settlements);
  }
}

// ==================== Export / Import ====================

export function exportAllData(): string {
  const data = {
    version: 3,
    exportedAt: new Date().toISOString(),
    wallets: getWallets(),
    incomeSources: getIncomeSources(),
    students: getStudents(),
    lessons: getLessons(),
    transactions: getStoredTransactions(),
    expenseCategories: getExpenseCategories(),
    obligations: getObligations(),
    settings: getSettings(),
    centerStudents: getCenterStudents(),
    studentSessions: getStudentSessions(),
    studentPayments: getStudentPayments(),
    centerSettlements: getCenterSettlements(),
    centerGroupSessions: getCenterGroupSessions(),
    holdings: getHoldings(),
    groupCollections: getGroupCollections(),
    owedLedger: getOwedLedger(),
    debtsLedger: getDebtsLedger(),
    heldLedger: getHeldLedger(),
    collectedCycles: getStore<{ centerId: string; cycleNumber: number }>(CENTER_KEYS.cycleCollected),
    bookSettings: [getBookSettings()],
    bookPayments: getBookPayments(),
    bookExtraStudents: getBookExtraStudents(),
    bookTracks: getStore<{ id: string; track: BookTrack }>(BOOK_KEYS.tracks),
    bookPrintPayments: getBookPrintPayments(),
    bookDeliveries: getBookDeliveries(),
    walletAdjustments: getWalletAdjustments(),
  };
  return JSON.stringify(data, null, 2);
}

export function importAllData(jsonString: string): boolean {
  try {
    const data = JSON.parse(jsonString);
    if (!data.version) throw new Error('Invalid backup file');
    if (data.wallets) setStore(STORAGE_KEYS.wallets, data.wallets);
    if (data.incomeSources) setStore(STORAGE_KEYS.incomeSources, data.incomeSources);
    if (data.students) setStore(STORAGE_KEYS.students, data.students);
    if (data.lessons) setStore(STORAGE_KEYS.lessons, data.lessons);
    if (data.transactions) setStore(STORAGE_KEYS.transactions, data.transactions);
    if (data.expenseCategories) setStore(STORAGE_KEYS.expenseCategories, data.expenseCategories);
    if (data.obligations) setStore(STORAGE_KEYS.obligations, data.obligations);
    if (data.settings) localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(data.settings));
    if (data.centerStudents) setStore('mmm_center_students', data.centerStudents);
    if (data.studentSessions) setStore('mmm_student_sessions', data.studentSessions);
    if (data.studentPayments) setStore('mmm_student_payments', data.studentPayments);
    if (data.centerSettlements) setStore('mmm_center_settlements', data.centerSettlements);
    if (data.centerGroupSessions) setStore('mmm_center_group_sessions', data.centerGroupSessions);
    if (data.holdings) setStore(STORAGE_KEYS.holdings, data.holdings);
    if (data.groupCollections) setStore(CENTER_KEYS.groupCollections, data.groupCollections);
    if (data.owedLedger) setStore(OWED_KEY, data.owedLedger);
    if (data.debtsLedger) setStore(DEBTS_KEY, data.debtsLedger);
    if (data.heldLedger) setStore(HELD_KEY, data.heldLedger);
    if (data.collectedCycles) setStore(CENTER_KEYS.cycleCollected, data.collectedCycles);
    if (data.bookSettings) setStore(BOOK_KEYS.settings, data.bookSettings);
    if (data.bookPayments) setStore(BOOK_KEYS.payments, data.bookPayments);
    if (data.bookExtraStudents) setStore(BOOK_KEYS.extras, data.bookExtraStudents);
    if (data.bookTracks) setStore(BOOK_KEYS.tracks, data.bookTracks);
    if (data.bookPrintPayments) setStore(BOOK_KEYS.printPayments, data.bookPrintPayments);
    if (data.bookDeliveries) setStore(BOOK_KEYS.deliveries, data.bookDeliveries);
    // Old backups have no wallet fixes in them, and the balances they carry are the truth.
    setStore(WALLET_ADJUSTMENTS_KEY, data.walletAdjustments || []);
    return true;
  } catch (e) {
    console.error('Import failed:', e);
    return false;
  }
}


// ==================== Investments ====================

export function getHoldings(): Holding[] {
  return getStore<Holding>(STORAGE_KEYS.holdings);
}

export function addHolding(holding: Omit<Holding, 'id' | 'createdAt' | 'updatedAt'>): Holding {
  const holdings = getHoldings();
  const now = new Date().toISOString();
  const item: Holding = { ...holding, id: generateId(), createdAt: now, updatedAt: now };
  holdings.push(item);
  setStore(STORAGE_KEYS.holdings, holdings);
  return item;
}

export function updateHolding(id: string, updates: Partial<Holding>): void {
  const holdings = getHoldings();
  const idx = holdings.findIndex(h => h.id === id);
  if (idx === -1) return;
  const current = holdings[idx];
  holdings[idx] = {
    ...current,
    ...updates,
    id: current.id,
    createdAt: current.createdAt,
    updatedAt: new Date().toISOString(),
  };
  setStore(STORAGE_KEYS.holdings, holdings);
}

export function deleteHolding(id: string): void {
  setStore(STORAGE_KEYS.holdings, getHoldings().filter(h => h.id !== id));
}

// ==================== Group cycles the center collected ====================

export function getGroupCollections(centerId?: string): CenterGroupCollection[] {
  const all = getStore<CenterGroupCollection>(CENTER_KEYS.groupCollections);
  const list = centerId ? all.filter(c => c.centerId === centerId) : all;
  return list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

export function addGroupCollection(collection: Omit<CenterGroupCollection, 'id' | 'createdAt'>): CenterGroupCollection {
  const all = getStore<CenterGroupCollection>(CENTER_KEYS.groupCollections);
  const item: CenterGroupCollection = { ...collection, id: generateId(), createdAt: new Date().toISOString() };
  all.push(item);
  setStore(CENTER_KEYS.groupCollections, all);
  return item;
}

export function deleteGroupCollection(id: string): void {
  setStore(CENTER_KEYS.groupCollections, getStore<CenterGroupCollection>(CENTER_KEYS.groupCollections).filter(c => c.id !== id));
}

// ==================== Farouk quick attendance ====================

const ATT_KEYS = {
  records: 'mmm_att_records',
  bases: 'mmm_att_bases',
  collections: 'mmm_att_collections',
} as const;

/** Groups that share ONE session counter. Every other student counts on his own. */
export const ATT_SHARED_GROUPS = [
  'تانية بكالوريا عربي',
  'تانية بكالوريا لغات',
  'أولى ثانوي لغات',
] as const;

export function attendanceUnitKey(st: CenterStudent): string {
  return (ATT_SHARED_GROUPS as readonly string[]).includes(st.group || '') ? `g:${st.group}` : `s:${st.id}`;
}

export function getAttendanceRecords(centerId: string, unitKey?: string): AttendanceRecord[] {
  const all = getStore<AttendanceRecord>(ATT_KEYS.records).filter(r => r.centerId === centerId);
  const list = unitKey ? all.filter(r => r.unitKey === unitKey) : all;
  return list.sort((a, b) => a.sessionNumber - b.sessionNumber);
}

/** Number of sessions already done before the first recorded one (the starting count). */
export function getAttendanceBase(centerId: string, unitKey: string): number {
  const all = getStore<{ centerId: string; unitKey: string; base: number }>(ATT_KEYS.bases);
  return all.find(b => b.centerId === centerId && b.unitKey === unitKey)?.base ?? 0;
}

export function setAttendanceBase(centerId: string, unitKey: string, base: number): void {
  const all = getStore<{ centerId: string; unitKey: string; base: number }>(ATT_KEYS.bases);
  const rest = all.filter(b => !(b.centerId === centerId && b.unitKey === unitKey));
  rest.push({ centerId, unitKey, base: Math.max(0, Math.floor(base) || 0) });
  setStore(ATT_KEYS.bases, rest);
}

/** The number the next session of this counter unit should get. */
export function getNextAttendanceNumber(centerId: string, unitKey: string): number {
  const recs = getAttendanceRecords(centerId, unitKey);
  const lastRec = recs.length ? Math.max(...recs.map(r => r.sessionNumber)) : 0;
  return Math.max(getAttendanceBase(centerId, unitKey), lastRec) + 1;
}

function attendanceRateOf(st: CenterStudent | undefined, centerId: string): number {
  if (st?.ratePerLesson) return st.ratePerLesson;
  if (st?.monthlyRate) return st.monthlyRate / 8;
  return getIncomeSources().find(s => s.id === centerId)?.ratePerLesson ?? 0;
}

/**
 * Saves one session: one attendance record, plus one completed StudentSession per present
 * student (so the per-student ledger and earned totals stay consistent with the old screens).
 */
export function saveAttendance(input: {
  centerId: string; unitKey: string; sessionNumber: number; date: string;
  presentStudentIds: string[]; absentStudentIds: string[];
}): AttendanceRecord {
  const rec: AttendanceRecord = { ...input, id: generateId(), createdAt: new Date().toISOString() };
  const all = getStore<AttendanceRecord>(ATT_KEYS.records);
  all.push(rec);
  setStore(ATT_KEYS.records, all);

  const students = getCenterStudents(input.centerId);
  const sessions = getStore<StudentSession>(CENTER_KEYS.sessions);
  input.presentStudentIds.forEach(stId => {
    const st = students.find(s => s.id === stId);
    sessions.push({
      id: generateId(),
      studentId: stId,
      centerId: input.centerId,
      date: input.date,
      status: 'completed',
      amountEarned: attendanceRateOf(st, input.centerId),
      notes: `حضور - حصة رقم ${input.sessionNumber}`,
      attendanceId: rec.id,
      createdAt: new Date().toISOString(),
    });
  });
  setStore(CENTER_KEYS.sessions, sessions);
  return rec;
}

export function deleteAttendance(id: string): void {
  setStore(ATT_KEYS.records, getStore<AttendanceRecord>(ATT_KEYS.records).filter(r => r.id !== id));
  setStore(CENTER_KEYS.sessions, getStore<StudentSession>(CENTER_KEYS.sessions).filter(s => s.attendanceId !== id));
}

export function getAttendanceCollections(centerId: string, unitKey?: string): AttendanceCollection[] {
  const all = getStore<AttendanceCollection>(ATT_KEYS.collections).filter(c => c.centerId === centerId);
  return unitKey ? all.filter(c => c.unitKey === unitKey) : all;
}

export function addAttendanceCollection(input: { centerId: string; unitKey: string; upToSession: number; date: string; notes?: string }): AttendanceCollection {
  const c: AttendanceCollection = { ...input, id: generateId(), createdAt: new Date().toISOString() };
  const all = getStore<AttendanceCollection>(ATT_KEYS.collections);
  all.push(c);
  setStore(ATT_KEYS.collections, all);
  return c;
}

export function deleteAttendanceCollection(id: string): void {
  setStore(ATT_KEYS.collections, getStore<AttendanceCollection>(ATT_KEYS.collections).filter(c => c.id !== id));
}

export interface AttendanceCycleRow {
  cycleNumber: number;
  sessions: number;
  firstSession: number;
  lastSession: number;
  gross: number;
  centerShare: number;
  myShare: number;
  /** true when every session of this cycle is covered by a collection marker. */
  collected: boolean;
  /** Sessions of this cycle that are not collected yet. */
  uncollectedSessions: number;
  uncollectedGross: number;
  uncollectedMyShare: number;
}

/** Cycle-by-cycle view of one counter unit: what was given, what is collected, what is still outstanding. */
export function getAttendanceCycles(centerId: string, unitKey: string): AttendanceCycleRow[] {
  const recs = getAttendanceRecords(centerId, unitKey);
  const students = getCenterStudents(centerId);
  const covered = Math.max(0, ...getAttendanceCollections(centerId, unitKey).map(c => c.upToSession));
  const rate = getIncomeSources().find(s => s.id === centerId)?.commissionRate ?? 0;
  const round = (n: number) => Math.round(n * 100) / 100;
  const map = new Map<number, AttendanceCycleRow>();
  recs.forEach(r => {
    const cyc = Math.max(1, Math.ceil(r.sessionNumber / 8));
    const gross = r.presentStudentIds.reduce((s, id) => s + attendanceRateOf(students.find(x => x.id === id), centerId), 0);
    const row = map.get(cyc) || {
      cycleNumber: cyc, sessions: 0, firstSession: r.sessionNumber, lastSession: r.sessionNumber,
      gross: 0, centerShare: 0, myShare: 0, collected: true,
      uncollectedSessions: 0, uncollectedGross: 0, uncollectedMyShare: 0,
    };
    row.sessions += 1;
    row.firstSession = Math.min(row.firstSession, r.sessionNumber);
    row.lastSession = Math.max(row.lastSession, r.sessionNumber);
    row.gross += gross;
    if (r.sessionNumber > covered) {
      row.collected = false;
      row.uncollectedSessions += 1;
      row.uncollectedGross += gross;
    }
    map.set(cyc, row);
  });
  return Array.from(map.values())
    .map(r => ({
      ...r,
      gross: round(r.gross),
      centerShare: round(r.gross * rate / 100),
      myShare: round(r.gross * (100 - rate) / 100),
      uncollectedGross: round(r.uncollectedGross),
      uncollectedMyShare: round(r.uncollectedGross * (100 - rate) / 100),
    }))
    .sort((a, b) => a.cycleNumber - b.cycleNumber);
}


// ==================== «فلوس ليا»: running balance per person ====================
// Standalone ledger. It never touches wallets, transactions or income sources.
const OWED_KEY = 'mmm_owed_ledger';

export interface OwedEntry { id: string; kind: 'increase' | 'repay'; amount: number; date: string; note?: string; walletId?: string; }
export interface OwedPerson { id: string; name: string; entries: OwedEntry[]; createdAt: string; }

export function getOwedLedger(): OwedPerson[] {
  return getStore<OwedPerson>(OWED_KEY);
}
export function owedBalance(p: OwedPerson): number {
  return p.entries.reduce((s, e) => s + (e.kind === 'increase' ? e.amount : -e.amount), 0);
}
export function addOwedPerson(name: string, openingAmount: number, date: string): OwedPerson {
  const list = getOwedLedger();
  const person: OwedPerson = {
    id: generateId(), name, createdAt: new Date().toISOString(),
    entries: openingAmount > 0 ? [{ id: generateId(), kind: 'increase', amount: openingAmount, date, note: 'رصيد افتتاحي' }] : [],
  };
  list.push(person);
  setStore(OWED_KEY, list);
  return person;
}
export function addOwedEntry(personId: string, kind: 'increase' | 'repay', amount: number, date: string, note?: string, walletId?: string): void {
  const list = getOwedLedger();
  const p = list.find(x => x.id === personId);
  if (!p || !(amount > 0)) return;
  // «زوّد»: money left this wallet. «دفع جزء»: money landed in this wallet. Not income, no transaction row.
  if (walletId) adjustWalletBalance(walletId, kind === 'increase' ? -amount : amount);
  p.entries.push({ id: generateId(), kind, amount, date, note: note || undefined, walletId: walletId || undefined });
  setStore(OWED_KEY, list);
}
export function deleteOwedEntry(personId: string, entryId: string): void {
  const list = getOwedLedger();
  const p = list.find(x => x.id === personId);
  if (!p) return;
  const e = p.entries.find(x => x.id === entryId);
  // Deleting a single entry undoes it, including its wallet effect.
  if (e?.walletId && getWallets().some(w => w.id === e.walletId)) {
    adjustWalletBalance(e.walletId, e.kind === 'increase' ? e.amount : -e.amount);
  }
  p.entries = p.entries.filter(x => x.id !== entryId);
  setStore(OWED_KEY, list);
}
export function deleteOwedPerson(personId: string): void {
  setStore(OWED_KEY, getOwedLedger().filter(x => x.id !== personId));
}

// ==================== «عليّا لناس»: what he owes people ====================
// A debt is added with no wallet effect. Paying part of it books a real expense on the
// wallet he paid from, so it lands in the month's expenses like any other spend.
const DEBTS_KEY = 'mmm_debts_i_owe';

export interface DebtEntry {
  id: string;
  /** 'increase' adds a debt, 'pay' is a partial or full repayment. */
  kind: 'increase' | 'pay';
  amount: number;
  date: string;
  note?: string;
  /** The wallet the repayment came out of. */
  walletId?: string;
  /** The expense transaction behind a repayment, so removing it moves the money back. */
  transactionId?: string;
}
export interface DebtPerson { id: string; name: string; entries: DebtEntry[]; createdAt: string; }

export function getDebtsLedger(): DebtPerson[] {
  return getStore<DebtPerson>(DEBTS_KEY);
}
/** What is still owed to this person: debts minus what was paid back. */
export function debtBalance(p: DebtPerson): number {
  return p.entries.reduce((s, e) => s + (e.kind === 'increase' ? e.amount : -e.amount), 0);
}
export function addDebtPerson(name: string, openingAmount: number, date: string): DebtPerson {
  const list = getDebtsLedger();
  const person: DebtPerson = {
    id: generateId(), name, createdAt: new Date().toISOString(),
    entries: openingAmount > 0 ? [{ id: generateId(), kind: 'increase', amount: openingAmount, date, note: 'رصيد افتتاحي' }] : [],
  };
  list.push(person);
  setStore(DEBTS_KEY, list);
  return person;
}
export function addDebtEntry(personId: string, kind: 'increase' | 'pay', amount: number, date: string, note?: string, walletId?: string): void {
  const list = getDebtsLedger();
  const p = list.find(x => x.id === personId);
  if (!p || !(amount > 0)) return;
  let transactionId: string | undefined;
  if (kind === 'pay' && walletId && getWallets().some(w => w.id === walletId)) {
    const txn = addExpense(amount, DEBT_EXPENSE_CATEGORY, walletId, date, `سداد دين — ${p.name}`);
    transactionId = txn.id;
  }
  p.entries.push({ id: generateId(), kind, amount, date, note: note || undefined, walletId: walletId || undefined, transactionId });
  setStore(DEBTS_KEY, list);
}
export function deleteDebtEntry(personId: string, entryId: string): void {
  const list = getDebtsLedger();
  const p = list.find(x => x.id === personId);
  if (!p) return;
  const e = p.entries.find(x => x.id === entryId);
  if (!e) return;
  // Removing a repayment also removes its expense, which puts the money back in the wallet.
  if (e.transactionId) deleteTransaction(e.transactionId);
  else if (e.walletId && getWallets().some(w => w.id === e.walletId)) {
    adjustWalletBalance(e.walletId, e.kind === 'pay' ? e.amount : -e.amount);
  }
  p.entries = p.entries.filter(x => x.id !== entryId);
  setStore(DEBTS_KEY, list);
}
export function deleteDebtPerson(personId: string): void {
  const list = getDebtsLedger();
  const p = list.find(x => x.id === personId);
  if (!p) return;
  // The person's repayments took real money out of the wallets, so they go with them.
  p.entries.forEach(e => {
    if (e.transactionId) deleteTransaction(e.transactionId);
    else if (e.walletId && getWallets().some(w => w.id === e.walletId)) adjustWalletBalance(e.walletId, e.kind === 'pay' ? e.amount : -e.amount);
  });
  setStore(DEBTS_KEY, list.filter(x => x.id !== personId));
}

// ==================== «ماسكها لناس»: money he is holding for someone ====================
// An amanah, not a debt. Receiving it puts the money in a wallet but is not income;
// giving it back takes it out and is booked as a transfer, so it never shows as an expense.
const HELD_KEY = 'mmm_held_for_others';

export interface HeldEntry {
  id: string;
  /** 'receive' is money that reached him to hold, 'return' is giving it back. */
  kind: 'receive' | 'return';
  amount: number;
  date: string;
  note?: string;
  /** The wallet the money moved through. */
  walletId?: string;
  /** The transfer transaction behind a return, so removing it moves the money back. */
  transactionId?: string;
}
export interface HeldPerson { id: string; name: string; entries: HeldEntry[]; createdAt: string; }

export function getHeldLedger(): HeldPerson[] {
  return getStore<HeldPerson>(HELD_KEY);
}
/** How much of their money he is still holding. */
export function heldBalance(p: HeldPerson): number {
  return p.entries.reduce((s, e) => s + (e.kind === 'receive' ? e.amount : -e.amount), 0);
}
export function addHeldPerson(name: string, openingAmount: number, date: string, walletId?: string): HeldPerson {
  const list = getHeldLedger();
  // The money he is holding sits in a wallet, so the opening amount moves it there once.
  const hasWallet = !!walletId && getWallets().some(w => w.id === walletId);
  if (openingAmount > 0 && hasWallet && walletId) adjustWalletBalance(walletId, openingAmount);
  const person: HeldPerson = {
    id: generateId(), name, createdAt: new Date().toISOString(),
    entries: openingAmount > 0
      ? [{ id: generateId(), kind: 'receive', amount: openingAmount, date, note: 'رصيد افتتاحي', walletId: hasWallet ? walletId : undefined }]
      : [],
  };
  list.push(person);
  setStore(HELD_KEY, list);
  return person;
}
export function addHeldEntry(personId: string, kind: 'receive' | 'return', amount: number, date: string, note?: string, walletId?: string): void {
  const list = getHeldLedger();
  const p = list.find(x => x.id === personId);
  if (!p || !(amount > 0)) return;
  const hasWallet = !!walletId && getWallets().some(w => w.id === walletId);
  let transactionId: string | undefined;
  if (hasWallet && walletId) {
    if (kind === 'receive') {
      // His wallet now holds money that is not his. No income row.
      adjustWalletBalance(walletId, amount);
    } else {
      // Giving it back: the money leaves the wallet as a transfer, never an expense.
      adjustWalletBalance(walletId, -amount);
      const txn = addTransaction({
        type: 'transfer', amount, walletId, date,
        description: `إرجاع أمانة — ${p.name}`,
      });
      transactionId = txn.id;
    }
  }
  p.entries.push({ id: generateId(), kind, amount, date, note: note || undefined, walletId: walletId || undefined, transactionId });
  setStore(HELD_KEY, list);
}
export function deleteHeldEntry(personId: string, entryId: string): void {
  const list = getHeldLedger();
  const p = list.find(x => x.id === personId);
  if (!p) return;
  const e = p.entries.find(x => x.id === entryId);
  if (!e) return;
  if (e.transactionId) deleteTransaction(e.transactionId);
  else if (e.walletId && getWallets().some(w => w.id === e.walletId)) {
    adjustWalletBalance(e.walletId, e.kind === 'receive' ? -e.amount : e.amount);
  }
  p.entries = p.entries.filter(x => x.id !== entryId);
  setStore(HELD_KEY, list);
}
export function deleteHeldPerson(personId: string): void {
  const list = getHeldLedger();
  const p = list.find(x => x.id === personId);
  if (!p) return;
  p.entries.forEach(e => {
    if (e.transactionId) deleteTransaction(e.transactionId);
    else if (e.walletId && getWallets().some(w => w.id === e.walletId)) adjustWalletBalance(e.walletId, e.kind === 'receive' ? -e.amount : e.amount);
  });
  setStore(HELD_KEY, list.filter(x => x.id !== personId));
}

// ==================== المذكرة: who transferred the review-book price ====================
// Standalone: two prices of his own and one record per student. Nothing here
// touches wallets, transactions or center money.
const BOOK_KEYS = {
  settings: 'mmm_book_settings',
  payments: 'mmm_book_payments',
  extras: 'mmm_book_extra_students',
  tracks: 'mmm_book_tracks',
  printPayments: 'mmm_book_print_payments',
  deliveries: 'mmm_book_deliveries',
} as const;

// One-time prices Ahmed set: Arabic 160, languages 200 (2026-12-07). Each seed fills an
// empty value only, so a price he typed himself is never overwritten and a cleared one stays cleared.
const BOOK_ARABIC_PRICE_FLAG = 'mmm_migr_book_arabic_160_v1';
const BOOK_LANGS_PRICE_FLAG = 'mmm_migr_book_langs_200_v1';
// He paid 350 for the cover design before the field existed, so old settings get it once.
const BOOK_COVER_COST_FLAG = 'mmm_migr_book_cover_350_v1';

export function getBookSettings(): BookSettings {
  const rows = getStore<BookSettings>(BOOK_KEYS.settings);
  let current = rows[0] ?? { id: 'book_settings' };
  if (typeof window === 'undefined') return current;
  let changed = false;
  if (!localStorage.getItem(BOOK_ARABIC_PRICE_FLAG)) {
    localStorage.setItem(BOOK_ARABIC_PRICE_FLAG, '1');
    if (typeof current.arabicPrice !== 'number') {
      current = { ...current, arabicPrice: 160 };
      changed = true;
    }
  }
  if (!localStorage.getItem(BOOK_LANGS_PRICE_FLAG)) {
    localStorage.setItem(BOOK_LANGS_PRICE_FLAG, '1');
    if (typeof current.langsPrice !== 'number') {
      current = { ...current, langsPrice: 200 };
      changed = true;
    }
  }
  if (!localStorage.getItem(BOOK_COVER_COST_FLAG)) {
    localStorage.setItem(BOOK_COVER_COST_FLAG, '1');
    if (typeof current.coverDesignCost !== 'number') {
      current = { ...current, coverDesignCost: 350 };
      changed = true;
    }
  }
  // Old settings had one copies/cost pair for the whole book; it belongs to the Arabic track now,
  // so no number he typed is lost.
  if (typeof current.printCopies === 'number' || typeof current.costPerCopy === 'number') {
    const oldCopies = current.printCopies;
    const oldCost = current.costPerCopy;
    const rest: BookSettings = { ...current };
    delete rest.printCopies;
    delete rest.costPerCopy;
    current = {
      ...rest,
      arabicCopies: typeof rest.arabicCopies === 'number' ? rest.arabicCopies : oldCopies,
      arabicCostPerCopy: typeof rest.arabicCostPerCopy === 'number' ? rest.arabicCostPerCopy : oldCost,
    };
    changed = true;
  }
  if (!changed) return current;
  const seeded: BookSettings = { ...current, updatedAt: new Date().toISOString() };
  setStore(BOOK_KEYS.settings, [seeded]);
  return seeded;
}

export function updateBookSettings(updates: Partial<Pick<BookSettings, 'arabicPrice' | 'langsPrice' | 'arabicCopies' | 'langsCopies' | 'arabicCostPerCopy' | 'langsCostPerCopy' | 'shippingCost' | 'coverDesignCost' | 'profitTransactionId' | 'profitRecognizedAmount' | 'profitRecognizedDate'>>): BookSettings {
  const next: BookSettings = { ...getBookSettings(), ...updates, updatedAt: new Date().toISOString() };
  setStore(BOOK_KEYS.settings, [next]);
  return next;
}

export function getBookPayments(): BookPayment[] {
  return getStore<BookPayment>(BOOK_KEYS.payments);
}

/** The wallet a payment method came out of. */
export function walletIdForMethod(method: WalletType): string {
  const wallets = getWallets();
  return wallets.find(w => w.type === method)?.id ?? wallets[0]?.id ?? 'wallet_cash';
}

/** Every payment he made himself toward printing, newest last. */
export function getBookPrintPayments(): BookPrintPayment[] {
  return getStore<BookPrintPayment>(BOOK_KEYS.printPayments);
}

/**
 * One payment of his own toward the printing: it leaves the wallet he paid from and lands in
 * the normal expenses list under «طباعة المذكرة», so it is not a book-page-only number.
 */
export function addBookPrintPayment(input: { amount: number; date: string; method: WalletType }): BookPrintPayment {
  const walletId = walletIdForMethod(input.method);
  const txn = addExpense(input.amount, BOOK_EXPENSE_CATEGORY, walletId, input.date, BOOK_EXPENSE_CATEGORY);
  const payment: BookPrintPayment = {
    id: generateId(),
    amount: input.amount,
    date: input.date,
    method: input.method,
    walletId,
    transactionId: txn.id,
    createdAt: new Date().toISOString(),
  };
  setStore(BOOK_KEYS.printPayments, [...getBookPrintPayments(), payment]);
  return payment;
}

/** What he has paid of the printing cost out of his own money so far. */
export function getBookPrintTotal(): number {
  return getBookPrintPayments().reduce((sum, p) => sum + p.amount, 0);
}

/**
 * The same numbers the cost card shows: copies and cost per track, total cost, collected,
 * his own payments, profit. An empty copies box falls back to that track's student count and an
 * empty cost box counts as zero; the total stays unknown until he sets one cost per copy.
 */
export function getBookCosts() {
  const s = getBookSettings();
  const sum = getBookSummary();
  const arabicCopies = s.arabicCopies && s.arabicCopies > 0 ? s.arabicCopies : sum.arabicTotal;
  const langsCopies = s.langsCopies && s.langsCopies > 0 ? s.langsCopies : sum.langsTotal;
  const arabicPerCopy = typeof s.arabicCostPerCopy === 'number' && s.arabicCostPerCopy > 0 ? s.arabicCostPerCopy : null;
  const langsPerCopy = typeof s.langsCostPerCopy === 'number' && s.langsCostPerCopy > 0 ? s.langsCostPerCopy : null;
  const arabicCost = arabicPerCopy != null ? arabicCopies * arabicPerCopy : 0;
  const langsCost = langsPerCopy != null ? langsCopies * langsPerCopy : 0;
  const shipping = typeof s.shippingCost === 'number' ? s.shippingCost : 0;
  const coverDesign = typeof s.coverDesignCost === 'number' ? s.coverDesignCost : 0;
  const totalCost = arabicPerCopy != null || langsPerCopy != null ? arabicCost + langsCost + shipping + coverDesign : null;
  const collected = sum.amount;
  const paidByMe = getBookPrintTotal();
  return {
    copies: arabicCopies + langsCopies,
    arabicCopies,
    langsCopies,
    arabicPerCopy,
    langsPerCopy,
    arabicCost,
    langsCost,
    shipping,
    coverDesign,
    totalCost,
    collected,
    paidByMe,
    profit: totalCost != null ? collected - totalCost : null,
  };
}

/** True while the book profit has not been turned into income yet. */
export function isBookProfitPending(): boolean {
  const s = getBookSettings();
  if (!s.profitTransactionId) return true;
  return !getTransactions().some(t => t.id === s.profitTransactionId);
}

/**
 * Turns the book profit into one income entry, once. The money is already sitting in the
 * wallets from the transfers, so this entry records the income without moving any wallet.
 */
export function recognizeBookProfit(): Transaction | null {
  if (!isBookProfitPending()) return null;
  const costs = getBookCosts();
  if (costs.profit == null || costs.profit <= 0) return null;
  const txn = addTransaction({
    type: 'income',
    amount: costs.profit,
    walletId: '',
    category: 'المذكرة',
    description: 'ربح المذكرة',
    date: toDateStr(new Date()),
    noWalletEffect: true,
  });
  updateBookSettings({
    profitTransactionId: txn.id,
    profitRecognizedAmount: costs.profit,
    profitRecognizedDate: txn.date,
  });
  return txn;
}

/** Editing a payment moves the money with it: another wallet refunds the old one and charges the new. */
export function updateBookPrintPayment(id: string, updates: { amount: number; date: string; method: WalletType }): void {
  const list = getBookPrintPayments();
  const idx = list.findIndex(p => p.id === id);
  if (idx === -1) return;
  const old = list[idx];
  const walletId = walletIdForMethod(updates.method);
  const stillThere = !!old.transactionId && getTransactions().some(t => t.id === old.transactionId);
  if (old.transactionId && stillThere) {
    updateTransaction(old.transactionId, {
      amount: updates.amount,
      walletId,
      date: updates.date,
      category: BOOK_EXPENSE_CATEGORY,
      description: BOOK_EXPENSE_CATEGORY,
    });
  } else {
    const txn = addExpense(updates.amount, BOOK_EXPENSE_CATEGORY, walletId, updates.date, BOOK_EXPENSE_CATEGORY);
    old.transactionId = txn.id;
  }
  list[idx] = { ...old, amount: updates.amount, date: updates.date, method: updates.method, walletId };
  setStore(BOOK_KEYS.printPayments, list);
}

/** Removing a payment puts the money back in the wallet it came from. */
export function deleteBookPrintPayment(id: string): void {
  const list = getBookPrintPayments();
  const target = list.find(p => p.id === id);
  if (!target) return;
  if (target.transactionId) deleteTransaction(target.transactionId);
  setStore(BOOK_KEYS.printPayments, list.filter(p => p.id !== id));
}

/** One record per student: recording again replaces the old one, and its money follows it. */
export function addBookPayment(input: Omit<BookPayment, 'id' | 'createdAt'>): BookPayment {
  const previous = getBookPayments().find(p => p.studentId === input.studentId);
  if (previous?.walletApplied && previous.walletId) adjustWalletBalance(previous.walletId, -previous.amount);
  const list = getBookPayments().filter(p => p.studentId !== input.studentId);
  const walletId = walletIdForMethod(input.method);
  const payment: BookPayment = { ...input, id: generateId(), walletId, walletApplied: true, createdAt: new Date().toISOString() };
  adjustWalletBalance(walletId, payment.amount);
  list.push(payment);
  setStore(BOOK_KEYS.payments, list);
  return payment;
}

export function updateBookPayment(id: string, updates: Partial<Pick<BookPayment, 'amount' | 'date' | 'method' | 'track'>>): void {
  const list = getBookPayments();
  const idx = list.findIndex(p => p.id === id);
  if (idx === -1) return;
  const old = list[idx];
  const next = { ...old, ...updates };
  const walletId = walletIdForMethod(next.method);
  if (old.walletApplied && old.walletId) adjustWalletBalance(old.walletId, -old.amount);
  adjustWalletBalance(walletId, next.amount);
  list[idx] = { ...next, walletId, walletApplied: true };
  setStore(BOOK_KEYS.payments, list);
}

// ==================== استلام المذكرة ====================
// Handing a copy over is its own fact: every student gets the book when the group starts, and the
// money comes later or not at all. Nothing here touches a wallet, a total or the profit.

export function getBookDeliveries(): BookDelivery[] {
  return getStore<BookDelivery>(BOOK_KEYS.deliveries);
}

/** One delivery per student: recording again just moves its date. */
export function addBookDelivery(input: { studentId: string; studentName: string; date: string }): BookDelivery {
  const list = getBookDeliveries().filter(d => d.studentId !== input.studentId);
  const delivery: BookDelivery = { ...input, id: generateId(), createdAt: new Date().toISOString() };
  list.push(delivery);
  setStore(BOOK_KEYS.deliveries, list);
  return delivery;
}

export function updateBookDelivery(id: string, updates: Partial<Pick<BookDelivery, 'date'>>): void {
  const list = getBookDeliveries();
  const idx = list.findIndex(d => d.id === id);
  if (idx === -1) return;
  list[idx] = { ...list[idx], ...updates };
  setStore(BOOK_KEYS.deliveries, list);
}

/** Taking the tick off leaves the payment record exactly where it was. */
export function deleteBookDelivery(id: string): void {
  setStore(BOOK_KEYS.deliveries, getBookDeliveries().filter(d => d.id !== id));
}

/** Unticking a student drops his record and takes its money back out of the wallet. */
export function deleteBookPayment(id: string): void {
  const list = getBookPayments();
  const target = list.find(p => p.id === id);
  if (target?.walletApplied && target.walletId) adjustWalletBalance(target.walletId, -target.amount);
  const migrated = migratedTransactionOf(id);
  if (migrated) deleteTransaction(migrated);
  setStore(BOOK_KEYS.payments, list.filter(p => p.id !== id));
}

// One-time move of the transfers recorded before the book page touched wallets.
const BOOK_MIGRATION_KEY = 'mmm_book_old_transfers_v1';

interface BookMigrationRecord {
  at: string;
  moved: { paymentId: string; transactionId: string }[];
  skipped: string[];
}

function readBookMigration(): BookMigrationRecord | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(BOOK_MIGRATION_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as BookMigrationRecord;
  } catch {
    return null;
  }
}

/** The transaction created for an old transfer, so removing that transfer also removes it. */
export function migratedTransactionOf(paymentId: string): string | undefined {
  return readBookMigration()?.moved.find(m => m.paymentId === paymentId)?.transactionId;
}

/**
 * Transfers recorded before the book page touched wallets never reached one. This moves each of
 * them into its wallet once, with a labelled row he can delete, and never runs again. The transfer
 * records themselves are left exactly as they are, and income stays as it was.
 */
export function migrateOldBookTransfers(): { moved: number; skipped: number } {
  if (typeof window === 'undefined') return { moved: 0, skipped: 0 };
  if (localStorage.getItem(BOOK_MIGRATION_KEY)) return { moved: 0, skipped: 0 };
  // Two tabs opening together: the second one waits instead of moving the money twice.
  const lockKey = `${BOOK_MIGRATION_KEY}_lock`;
  const lock = Number(localStorage.getItem(lockKey) || 0);
  if (lock && Date.now() - lock < 60000) return { moved: 0, skipped: 0 };
  localStorage.setItem(lockKey, String(Date.now()));

  const old = getBookPayments().filter(p => !p.walletApplied && typeof p.amount === 'number' && p.amount > 0);
  const moved: { paymentId: string; transactionId: string }[] = [];
  const skipped: string[] = [];
  old.forEach(p => {
    if (!p.method) {
      skipped.push(p.id);
      return;
    }
    const walletId = walletIdForMethod(p.method);
    const txn = addTransaction({
      type: 'income',
      amount: p.amount,
      walletId,
      category: 'المذكرة',
      description: 'مذكرة — تحويل قديم (مش داخل في الدخل)',
      date: p.date || toDateStr(new Date()),
      countsAsIncome: false,
    });
    adjustWalletBalance(walletId, p.amount);
    moved.push({ paymentId: p.id, transactionId: txn.id });
  });

  const record: BookMigrationRecord = { at: new Date().toISOString(), moved, skipped };
  localStorage.setItem(BOOK_MIGRATION_KEY, JSON.stringify(record));
  localStorage.removeItem(lockKey);
  return { moved: moved.length, skipped: skipped.length };
}

export function getBookExtraStudents(): BookExtraStudent[] {
  return getStore<BookExtraStudent>(BOOK_KEYS.extras);
}

export function addBookExtraStudent(name: string, track: BookTrack): BookExtraStudent {
  const list = getBookExtraStudents();
  const student: BookExtraStudent = { id: generateId(), name, track, createdAt: new Date().toISOString() };
  list.push(student);
  setStore(BOOK_KEYS.extras, list);
  return student;
}

export function deleteBookExtraStudent(id: string): void {
  setStore(BOOK_KEYS.extras, getBookExtraStudents().filter(s => s.id !== id));
  setStore(BOOK_KEYS.deliveries, getBookDeliveries().filter(d => d.studentId !== id));
  getBookPayments()
    .filter(p => p.studentId === id)
    .forEach(p => {
      if (p.walletApplied && p.walletId) adjustWalletBalance(p.walletId, -p.amount);
      const migrated = migratedTransactionOf(p.id);
      if (migrated) deleteTransaction(migrated);
    });
  setStore(BOOK_KEYS.payments, getBookPayments().filter(p => p.studentId !== id));
}

/** Per-student track, for a student whose group is empty or the group is mixed. */
export function getBookTrackOverrides(): Record<string, BookTrack> {
  const map: Record<string, BookTrack> = {};
  getStore<{ id: string; track: BookTrack }>(BOOK_KEYS.tracks).forEach(r => {
    if (r && r.id) map[r.id] = r.track;
  });
  return map;
}

export function setBookTrackOverride(id: string, track: BookTrack): void {
  const rows = getStore<{ id: string; track: BookTrack }>(BOOK_KEYS.tracks).filter(r => r.id !== id);
  rows.push({ id, track });
  setStore(BOOK_KEYS.tracks, rows);
}

/** «أولى ثانوي» is the one group that does not take the book. */
const BOOK_EXCLUDED_GROUP = /أولى\s*ثانوي|اولى\s*ثانوي/;

export function isBookEligible(st: CenterStudent): boolean {
  return st.isActive && !BOOK_EXCLUDED_GROUP.test(st.group || '');
}

/** Arabic track unless the group says لغات. */
export function bookTrackOfGroup(group?: string): BookTrack {
  return /لغات/.test(group || '') ? 'langs' : 'arabic';
}

export interface BookRow {
  /** Center student id, or the extra-student id for a name added on the page. */
  key: string;
  name: string;
  group?: string;
  centerName: string;
  track: BookTrack;
  price: number | null;
  payment?: BookPayment;
  /** The copy he handed over. Nothing to do with the payment above. */
  delivery?: BookDelivery;
}

function bookPriceFor(track: BookTrack, settings: BookSettings): number | null {
  const v = track === 'langs' ? settings.langsPrice : settings.arabicPrice;
  return typeof v === 'number' && v > 0 ? v : null;
}

/** Every student who takes the book, from the four centers' lists, plus names added by hand. */
export function getBookRows(): BookRow[] {
  const settings = getBookSettings();
  const overrides = getBookTrackOverrides();
  const payments = getBookPayments();
  const byStudent: Record<string, BookPayment> = {};
  payments.forEach(p => { byStudent[p.studentId] = p; });
  const byDelivery: Record<string, BookDelivery> = {};
  getBookDeliveries().forEach(d => { byDelivery[d.studentId] = d; });
  const sourceName = (id: string) => getIncomeSources().find(s => s.id === id)?.nameAr || '';

  const rows: BookRow[] = getCenterStudents()
    .filter(isBookEligible)
    .map(st => {
      const track = overrides[st.id] ?? bookTrackOfGroup(st.group);
      return {
        key: st.id,
        name: st.name,
        group: st.group,
        centerName: sourceName(st.centerId),
        track,
        price: bookPriceFor(track, settings),
        payment: byStudent[st.id],
        delivery: byDelivery[st.id],
      };
    });

  getBookExtraStudents().forEach(ex => {
    const track = overrides[ex.id] ?? ex.track;
    rows.push({
      key: ex.id,
      name: ex.name,
      group: undefined,
      centerName: 'مضاف بالاسم',
      track,
      price: bookPriceFor(track, settings),
      payment: byStudent[ex.id],
      delivery: byDelivery[ex.id],
    });
  });

  return rows;
}

export function getBookSummary() {
  const rows = getBookRows();
  const paidRows = rows.filter(r => !!r.payment);
  const sumOf = (list: BookRow[]) => list.reduce((s, r) => s + (r.payment?.amount || 0), 0);
  const arabicAll = rows.filter(r => r.track === 'arabic');
  const langsAll = rows.filter(r => r.track === 'langs');
  // The breakdown counts the track the money was recorded under, not the current one.
  const arabicPaid = paidRows.filter(r => (r.payment?.track ?? r.track) === 'arabic');
  const langsPaid = paidRows.filter(r => (r.payment?.track ?? r.track) === 'langs');
  return {
    total: rows.length,
    paid: paidRows.length,
    // Who physically has the book. Counted on its own so it never moves the money numbers.
    received: rows.filter(r => !!r.delivery).length,
    amount: sumOf(paidRows),
    arabicTotal: arabicAll.length,
    langsTotal: langsAll.length,
    arabicPaid: arabicPaid.length,
    langsPaid: langsPaid.length,
    arabicAmount: sumOf(arabicPaid),
    langsAmount: sumOf(langsPaid),
  };
}


// ==================== سطور حركة الفلوس في المحافظ ====================
// The book page, «ليا عند ناس», «ماسكها لناس» and a wallet fix all move real money without
// writing a transaction of their own. Their records stay the source of truth, so the lines are
// built from them on read: one line per movement, labelled with where it came from. Nothing is
// stored, so the page that owns the record still edits and deletes it, and the wallet can never
// move twice.

export const LEDGER_ROW_PREFIX = 'wallet-move:';

/** True on a line built on read from another page's record, not saved in the transactions list. */
export function isLedgerRow(txn: Transaction): boolean {
  return txn.id.startsWith(LEDGER_ROW_PREFIX);
}

interface WalletMovement {
  key: string;
  amount: number;
  walletId: string;
  date: string;
  description: string;
  category: string;
  createdAt?: string;
  source: { label: string; href: string };
}

/** Money that reached a wallet without being income: a book transfer, a repayment, an amanah. */
function moneyInRow(m: WalletMovement): Transaction {
  return {
    id: `${LEDGER_ROW_PREFIX}${m.key}`,
    type: 'income',
    amount: m.amount,
    walletId: m.walletId,
    date: m.date,
    description: m.description,
    category: m.category,
    countsAsIncome: false,
    createdAt: m.createdAt || `${m.date}T00:00:00.000Z`,
    derivedFrom: m.source,
  };
}

/** Money that left a wallet without being an expense: a loan, a wallet fix. A transfer to nobody. */
function moneyOutRow(m: WalletMovement): Transaction {
  return {
    id: `${LEDGER_ROW_PREFIX}${m.key}`,
    type: 'transfer',
    amount: m.amount,
    walletId: m.walletId,
    date: m.date,
    description: m.description,
    category: m.category,
    createdAt: m.createdAt || `${m.date}T00:00:00.000Z`,
    derivedFrom: m.source,
  };
}

function getWalletMovementRows(): Transaction[] {
  if (typeof window === 'undefined') return [];
  const rows: Transaction[] = [];
  const wallets = getWallets();
  const hasWallet = (id?: string) => !!id && wallets.some(w => w.id === id);

  // المذكرة: every student transfer that reached a wallet.
  getBookPayments().forEach(p => {
    const walletId = p.walletId;
    if (!p.walletApplied || !walletId || !hasWallet(walletId) || !(p.amount > 0)) return;
    // A transfer recorded before the book page touched wallets already has its own saved line.
    if (migratedTransactionOf(p.id)) return;
    rows.push(moneyInRow({
      key: `book:${p.id}`,
      amount: p.amount,
      walletId,
      date: p.date,
      description: `مذكرة — تحويل من ${p.studentName}`,
      category: 'المذكرة',
      createdAt: p.createdAt,
      source: { label: 'المذكرة', href: '/book' },
    }));
  });

  // «ليا عند ناس»: a repayment comes in, an increase is money that left as a loan.
  getOwedLedger().forEach(person => {
    person.entries.forEach(e => {
      const walletId = e.walletId;
      if (!walletId || !hasWallet(walletId) || !(e.amount > 0)) return;
      const shared = {
        key: `owed:${person.id}:${e.id}`,
        amount: e.amount,
        walletId,
        date: e.date,
        category: 'فلوس ليا عند ناس',
        source: { label: 'فلوس ليا عند ناس', href: '/owed' },
      };
      rows.push(e.kind === 'repay'
        ? moneyInRow({ ...shared, description: `سداد من ${person.name}` })
        : moneyOutRow({ ...shared, description: `خرجت لـ ${person.name}` }));
    });
  });

  // «ماسكها لناس»: receiving an amanah. Giving it back already books its own transfer line.
  getHeldLedger().forEach(person => {
    person.entries.forEach(e => {
      const walletId = e.walletId;
      if (e.kind !== 'receive' || !walletId || !hasWallet(walletId) || !(e.amount > 0)) return;
      rows.push(moneyInRow({
        key: `held:${person.id}:${e.id}`,
        amount: e.amount,
        walletId,
        date: e.date,
        description: `أمانة من ${person.name} — مش فلوسك`,
        category: 'ماسكها لناس',
        source: { label: 'ماسكها لناس', href: '/owed' },
      }));
    });
  });

  // A wallet balance he typed by hand in settings.
  getWalletAdjustments().forEach(a => {
    const delta = a.after - a.before;
    if (delta === 0 || !hasWallet(a.walletId)) return;
    const shared = {
      key: `adjust:${a.id}`,
      amount: Math.abs(delta),
      walletId: a.walletId,
      date: a.date,
      description: `تسوية رصيد المحفظة (من ${arNumber(a.before)} لـ ${arNumber(a.after)})`,
      category: 'تسوية محفظة',
      createdAt: a.createdAt,
      source: { label: 'الإعدادات', href: '/settings' },
    };
    rows.push(delta > 0 ? moneyInRow(shared) : moneyOutRow(shared));
  });

  return rows;
}
