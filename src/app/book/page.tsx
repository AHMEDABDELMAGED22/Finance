'use client';

import { useEffect, useState } from 'react';
import * as db from '@/db/database';
import { formatCurrency, formatDate, getToday } from '@/lib/utils';
import Modal from '@/components/Modal';
import { BookPrintPayment, BookTrack, WalletType } from '@/db/types';

/** Center label used for names he adds by hand on this page. */
const EXTRA_CENTER = 'مضاف بالاسم';

const METHODS: { id: WalletType; label: string; icon: string }[] = [
  { id: 'instapay', label: 'إنستاباي', icon: '🏦' },
  { id: 'vodafone_cash', label: 'فودافون كاش', icon: '📱' },
  { id: 'cash', label: 'كاش', icon: '💵' },
];

/** أرقام عربية زي باقي الموقع. */
function arNum(n: number): string {
  return new Intl.NumberFormat('ar-EG').format(n);
}

/** يقبل الأرقام العربي والإنجليزي. */
function normalizeDigits(s: string): string {
  return s.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

function parseAmount(s: string): number {
  const clean = normalizeDigits(s).replace(/[^\d.]/g, '');
  const n = Number(clean);
  return Number.isFinite(n) ? n : 0;
}

function methodOf(id?: WalletType) {
  return METHODS.find(m => m.id === id) ?? METHODS[0];
}

/** One track's row in the cost card: copies printed, cost per copy, and what that track costs. */
function TrackCostRow({
  label,
  copies,
  perCopy,
  subtotal,
  copiesPlaceholder,
  onCopies,
  onPerCopy,
}: {
  label: string;
  copies: string;
  perCopy: string;
  subtotal: number;
  copiesPlaceholder: string;
  onCopies: (raw: string) => void;
  onPerCopy: (raw: string) => void;
}) {
  return (
    <div className="bg-gray-50 rounded-xl p-2.5">
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[11px] font-bold text-gray-700">{label}</span>
        <span className="text-[11px] font-bold text-gray-500">{formatCurrency(subtotal)}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="text-[10px] font-bold text-gray-500">نسخ مطبوعة</span>
          <input
            inputMode="numeric"
            value={copies}
            onChange={e => onCopies(e.target.value)}
            placeholder={copiesPlaceholder}
            className="mt-1 w-full bg-white border border-gray-200 rounded-lg px-2 py-2 text-sm font-extrabold text-gray-800 text-center"
          />
        </label>
        <label className="block">
          <span className="text-[10px] font-bold text-gray-500">تكلفة النسخة</span>
          <input
            inputMode="numeric"
            value={perCopy}
            onChange={e => onPerCopy(e.target.value)}
            placeholder="٠"
            className="mt-1 w-full bg-white border border-gray-200 rounded-lg px-2 py-2 text-sm font-extrabold text-gray-800 text-center"
          />
        </label>
      </div>
    </div>
  );
}

export default function BookPage() {
  const [mounted, setMounted] = useState(false);
  const [tick, setTick] = useState(0);
  const refresh = () => setTick(t => t + 1);
  void tick;

  const [arabicPrice, setArabicPrice] = useState('');
  const [langsPrice, setLangsPrice] = useState('');
  const [arabicCopies, setArabicCopies] = useState('');
  const [langsCopies, setLangsCopies] = useState('');
  const [arabicPerCopy, setArabicPerCopy] = useState('');
  const [langsPerCopy, setLangsPerCopy] = useState('');
  const [shipping, setShipping] = useState('');
  const [coverDesign, setCoverDesign] = useState('');

  // A payment he made himself toward the printing
  const [showPay, setShowPay] = useState(false);
  const [payTarget, setPayTarget] = useState<BookPrintPayment | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState('');
  const [payMethod, setPayMethod] = useState<WalletType>('instapay');

  // Record / edit one student
  const [target, setTarget] = useState<db.BookRow | null>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('');
  const [method, setMethod] = useState<WalletType>('instapay');

  // Handing the copy over — its own fact, separate from the money
  const [deliverTarget, setDeliverTarget] = useState<db.BookRow | null>(null);
  const [deliverDate, setDeliverDate] = useState('');
  const [showReceived, setShowReceived] = useState(false);

  // Add a name by hand
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [newTrack, setNewTrack] = useState<BookTrack>('arabic');

  useEffect(() => {
    // One-time: transfers recorded before the book page touched wallets go into their wallets.
    db.migrateOldBookTransfers();
    const s = db.getBookSettings();
    setArabicPrice(typeof s.arabicPrice === 'number' ? String(s.arabicPrice) : '');
    setLangsPrice(typeof s.langsPrice === 'number' ? String(s.langsPrice) : '');
    setArabicCopies(typeof s.arabicCopies === 'number' ? String(s.arabicCopies) : '');
    setLangsCopies(typeof s.langsCopies === 'number' ? String(s.langsCopies) : '');
    setArabicPerCopy(typeof s.arabicCostPerCopy === 'number' ? String(s.arabicCostPerCopy) : '');
    setLangsPerCopy(typeof s.langsCostPerCopy === 'number' ? String(s.langsCostPerCopy) : '');
    setShipping(typeof s.shippingCost === 'number' ? String(s.shippingCost) : '');
    setCoverDesign(typeof s.coverDesignCost === 'number' ? String(s.coverDesignCost) : '');
    setMounted(true);
  }, []);

  const rows = mounted ? db.getBookRows() : [];
  const sum = mounted ? db.getBookSummary() : null;
  const printPayments = mounted ? db.getBookPrintPayments() : [];
  const bookSettings = mounted ? db.getBookSettings() : { id: 'book_settings' };
  const profitPending = mounted ? db.isBookProfitPending() : true;

  const groups: { title: string; rows: db.BookRow[] }[] = [];
  rows.forEach(r => {
    const title = r.group ? `${r.centerName} • ${r.group}` : r.centerName;
    const last = groups[groups.length - 1];
    if (last && last.title === title) last.rows.push(r);
    else {
      const found = groups.find(g => g.title === title);
      if (found) found.rows.push(r);
      else groups.push({ title, rows: [r] });
    }
  });

  const unpaid = rows.filter(r => !r.payment);
  const received = rows.filter(r => !!r.delivery);
  const notReceived = rows.filter(r => !r.delivery);
  const paidByMe = printPayments.reduce((s, p) => s + p.amount, 0);

  // التكلفة والربح: نفس حساب getBookCosts، عشان «حوّل الربح لدخل» ياخد نفس الرقم.
  const costs = mounted ? db.getBookCosts() : null;
  const collected = costs?.collected ?? 0;
  const totalCost = costs?.totalCost ?? null;
  const profit = costs?.profit ?? null;
  const noCostYet = !!costs && costs.arabicPerCopy == null && costs.langsPerCopy == null;

  const savePrice = (track: BookTrack, raw: string) => {
    const digits = normalizeDigits(raw).replace(/[^\d]/g, '');
    if (track === 'arabic') {
      setArabicPrice(digits);
      db.updateBookSettings({ arabicPrice: digits ? parseInt(digits, 10) : undefined });
    } else {
      setLangsPrice(digits);
      db.updateBookSettings({ langsPrice: digits ? parseInt(digits, 10) : undefined });
    }
    refresh();
  };

  const saveCostField = (
    field:
      | 'arabicCopies'
      | 'langsCopies'
      | 'arabicCostPerCopy'
      | 'langsCostPerCopy'
      | 'shippingCost'
      | 'coverDesignCost',
    raw: string
  ) => {
    const digits = normalizeDigits(raw).replace(/[^\d]/g, '');
    const value = digits ? parseInt(digits, 10) : undefined;
    if (field === 'arabicCopies') {
      setArabicCopies(digits);
      db.updateBookSettings({ arabicCopies: value });
    } else if (field === 'langsCopies') {
      setLangsCopies(digits);
      db.updateBookSettings({ langsCopies: value });
    } else if (field === 'arabicCostPerCopy') {
      setArabicPerCopy(digits);
      db.updateBookSettings({ arabicCostPerCopy: value });
    } else if (field === 'langsCostPerCopy') {
      setLangsPerCopy(digits);
      db.updateBookSettings({ langsCostPerCopy: value });
    } else if (field === 'shippingCost') {
      setShipping(digits);
      db.updateBookSettings({ shippingCost: value });
    } else {
      setCoverDesign(digits);
      db.updateBookSettings({ coverDesignCost: value });
    }
    refresh();
  };

  const openPay = () => {
    setPayTarget(null);
    setPayAmount('');
    setPayDate(getToday());
    setPayMethod('instapay');
    setShowPay(true);
  };

  const openPayRow = (p: BookPrintPayment) => {
    setPayTarget(p);
    setPayAmount(String(p.amount));
    setPayDate(p.date);
    setPayMethod(p.method);
    setShowPay(true);
  };

  const savePay = () => {
    const amt = parseAmount(payAmount);
    if (amt <= 0) return;
    if (payTarget) {
      db.updateBookPrintPayment(payTarget.id, { amount: amt, date: payDate || getToday(), method: payMethod });
    } else {
      db.addBookPrintPayment({ amount: amt, date: payDate || getToday(), method: payMethod });
    }
    setShowPay(false);
    refresh();
  };

  const removePay = () => {
    if (!payTarget) return;
    db.deleteBookPrintPayment(payTarget.id);
    setShowPay(false);
    refresh();
  };

  const convertProfit = () => {
    db.recognizeBookProfit();
    refresh();
  };

  const openRow = (row: db.BookRow) => {
    setTarget(row);
    setAmount(row.payment ? String(row.payment.amount) : row.price != null ? String(row.price) : '');
    setDate(row.payment?.date ?? getToday());
    setMethod(row.payment?.method ?? 'instapay');
  };

  const saveRow = () => {
    if (!target) return;
    const amt = parseAmount(amount);
    if (amt <= 0) return;
    if (target.payment) {
      db.updateBookPayment(target.payment.id, { amount: amt, date: date || getToday(), method });
    } else {
      db.addBookPayment({
        studentId: target.key,
        studentName: target.name,
        track: target.track,
        amount: amt,
        date: date || getToday(),
        method,
      });
    }
    setTarget(null);
    refresh();
  };

  const untick = () => {
    if (!target?.payment) return;
    db.deleteBookPayment(target.payment.id);
    setTarget(null);
    refresh();
  };

  const openDelivery = (row: db.BookRow) => {
    setDeliverTarget(row);
    setDeliverDate(row.delivery?.date ?? getToday());
  };

  const saveDelivery = () => {
    if (!deliverTarget) return;
    if (deliverTarget.delivery) {
      db.updateBookDelivery(deliverTarget.delivery.id, { date: deliverDate || getToday() });
    } else {
      db.addBookDelivery({
        studentId: deliverTarget.key,
        studentName: deliverTarget.name,
        date: deliverDate || getToday(),
      });
    }
    setDeliverTarget(null);
    refresh();
  };

  const removeDelivery = () => {
    if (!deliverTarget?.delivery) return;
    db.deleteBookDelivery(deliverTarget.delivery.id);
    setDeliverTarget(null);
    refresh();
  };

  const switchTrack = (row: db.BookRow) => {
    const next: BookTrack = row.track === 'arabic' ? 'langs' : 'arabic';
    db.setBookTrackOverride(row.key, next);
    // A record keeps its amount; only its track label follows the switch.
    if (row.payment) db.updateBookPayment(row.payment.id, { track: next });
    refresh();
  };

  const removeExtra = () => {
    if (!target || target.centerName !== EXTRA_CENTER) return;
    db.deleteBookExtraStudent(target.key);
    setTarget(null);
    refresh();
  };

  const addStudent = () => {
    const name = newName.trim();
    if (!name) return;
    db.addBookExtraStudent(name, newTrack);
    setNewName('');
    setNewTrack('arabic');
    setShowAdd(false);
    refresh();
  };

  if (!mounted) return null;

  return (
    <div className="px-4 pt-6 pb-24 space-y-4">
      <div>
        <h1 className="text-xl font-bold text-gray-800">📕 المذكرة</h1>
        <p className="text-sm text-gray-500">مين حوّل سعر المذكرة — كل الطلبة ما عدا أولى ثانوي</p>
      </div>

      {/* السعرين */}
      <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm space-y-3">
        <p className="text-sm font-bold text-gray-800">سعر المذكرة</p>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-[11px] font-bold text-gray-500">عربي</span>
            <input
              inputMode="numeric"
              value={arabicPrice}
              onChange={e => savePrice('arabic', e.target.value)}
              placeholder="لسه"
              className="mt-1 w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm font-extrabold text-gray-800 text-center"
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-bold text-gray-500">لغات</span>
            <input
              inputMode="numeric"
              value={langsPrice}
              onChange={e => savePrice('langs', e.target.value)}
              placeholder="لسه"
              className="mt-1 w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm font-extrabold text-gray-800 text-center"
            />
          </label>
        </div>
        <p className="text-[11px] text-gray-400">تغيير السعر مش بيغيّر اللي اتسجل قبل كده.</p>
      </div>

      {/* الإجمالي */}
      {sum && (
        <div className="bg-gray-900 text-white rounded-2xl p-4">
          <div className="flex items-end justify-between">
            <div>
              <p className="text-xs text-gray-300">اللي حوّلوا</p>
              <p className="text-3xl font-extrabold mt-1">
                {arNum(sum.paid)}
                <span className="text-base font-bold text-gray-400"> / {arNum(sum.total)}</span>
              </p>
            </div>
            <div className="text-left">
              <p className="text-xs text-gray-300">الإجمالي</p>
              <p className="text-2xl font-extrabold text-emerald-400">{formatCurrency(sum.amount)}</p>
            </div>
          </div>
          <div className="mt-3 pt-2 border-t border-white/10 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-gray-300">
            <span>
              عربي: {arNum(sum.arabicPaid)} من {arNum(sum.arabicTotal)} • {formatCurrency(sum.arabicAmount)}
            </span>
            <span>
              لغات: {arNum(sum.langsPaid)} من {arNum(sum.langsTotal)} • {formatCurrency(sum.langsAmount)}
            </span>
          </div>
          <p className="text-[10px] text-gray-400 mt-2">الفلوس بتدخل رصيد المحفظة اللي حوّل عليها على طول، بس مش بتتحسب دخل لحد ما تدوس «حوّل الربح لدخل».</p>
        </div>
      )}

      {/* استلموا الكتاب — عدّاد بيفتح لستة مين خده ومين لسه */}
      {sum && (
        <button
          onClick={() => setShowReceived(true)}
          className="w-full bg-white rounded-xl p-4 border border-gray-100 shadow-sm flex items-center justify-between text-right"
        >
          <div className="min-w-0">
            <p className="text-sm font-bold text-gray-800">📕 استلموا الكتاب</p>
            <p className="text-[11px] text-gray-400">دوس تشوف مين خد المذكرة ومين لسه ما خدهاش</p>
          </div>
          <p className="text-xl font-extrabold text-gray-800 shrink-0">
            {arNum(sum.received)}
            <span className="text-sm font-bold text-gray-400"> / {arNum(sum.total)}</span>
          </p>
        </button>
      )}

      {/* التكلفة والربح */}
      <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm space-y-3">
        <p className="text-sm font-bold text-gray-800">التكلفة والربح</p>
        <div className="space-y-2">
          <TrackCostRow
            label="عربي"
            copies={arabicCopies}
            perCopy={arabicPerCopy}
            subtotal={costs?.arabicCost ?? 0}
            copiesPlaceholder={arNum(sum?.arabicTotal ?? 0)}
            onCopies={v => saveCostField('arabicCopies', v)}
            onPerCopy={v => saveCostField('arabicCostPerCopy', v)}
          />
          <TrackCostRow
            label="لغات"
            copies={langsCopies}
            perCopy={langsPerCopy}
            subtotal={costs?.langsCost ?? 0}
            copiesPlaceholder={arNum(sum?.langsTotal ?? 0)}
            onCopies={v => saveCostField('langsCopies', v)}
            onPerCopy={v => saveCostField('langsCostPerCopy', v)}
          />
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[11px] font-bold text-gray-500">الشحن</span>
              <input
                inputMode="numeric"
                value={shipping}
                onChange={e => saveCostField('shippingCost', e.target.value)}
                placeholder="٠"
                className="mt-1 w-full bg-gray-50 border border-gray-200 rounded-lg px-2 py-2 text-sm font-extrabold text-gray-800 text-center"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-gray-500">تصميم الغلاف</span>
              <input
                inputMode="numeric"
                value={coverDesign}
                onChange={e => saveCostField('coverDesignCost', e.target.value)}
                placeholder="٠"
                className="mt-1 w-full bg-gray-50 border border-gray-200 rounded-lg px-2 py-2 text-sm font-extrabold text-gray-800 text-center"
              />
            </label>
          </div>
        </div>

        <button
          onClick={openPay}
          className="w-full bg-emerald-600 text-white py-2.5 rounded-xl text-sm font-bold"
        >
          💸 دفعت من جيبي
        </button>

        <div className="bg-gray-50 rounded-xl p-3 space-y-1.5">
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-600">التكلفة الكلية</span>
            <span className="font-bold text-gray-800">{totalCost != null ? formatCurrency(totalCost) : '—'}</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-600">المحصّل من الطلبة</span>
            <span className="font-bold text-emerald-700">{formatCurrency(collected)}</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-600">اللي دفعته من جيبي</span>
            <span className="font-bold text-red-600">
              {paidByMe > 0 ? `-${formatCurrency(paidByMe)}` : formatCurrency(0)}
            </span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-600">فاضل من التكلفة</span>
            <span className="font-bold text-gray-800">
              {totalCost == null
                ? '—'
                : totalCost - paidByMe > 0
                  ? formatCurrency(totalCost - paidByMe)
                  : 'خلصت ✓'}
            </span>
          </div>
          <div className="flex items-center justify-between text-sm border-t border-gray-200 pt-1.5">
            <span className="font-bold text-gray-700">الربح</span>
            <span
              className={`text-base font-extrabold ${
                profit == null ? 'text-gray-300' : profit >= 0 ? 'text-emerald-700' : 'text-red-600'
              }`}
            >
              {profit != null ? formatCurrency(profit) : '—'}
            </span>
          </div>
        </div>

        {profit != null && profit > 0 &&
          (profitPending ? (
            <button
              onClick={convertProfit}
              className="w-full bg-gray-900 text-white py-2.5 rounded-xl text-sm font-bold"
            >
              ⬆️ حوّل الربح لدخل ({formatCurrency(profit)})
            </button>
          ) : (
            <p className="text-[11px] text-emerald-700 font-bold text-center">
              الربح اتحوّل لدخل ✓ {formatCurrency(bookSettings.profitRecognizedAmount ?? profit)}
            </p>
          ))}

        <p className="text-[11px] text-gray-500">
          عربي: اتباع {arNum(sum?.arabicPaid ?? 0)} من {arNum(costs?.arabicCopies ?? 0)} نسخة • فاضل{' '}
          {arNum(Math.max(0, (costs?.arabicCopies ?? 0) - (sum?.arabicPaid ?? 0)))}
        </p>
        <p className="text-[11px] text-gray-500">
          لغات: اتباع {arNum(sum?.langsPaid ?? 0)} من {arNum(costs?.langsCopies ?? 0)} نسخة • فاضل{' '}
          {arNum(Math.max(0, (costs?.langsCopies ?? 0) - (sum?.langsPaid ?? 0)))}
        </p>
        {noCostYet && <p className="text-[11px] text-amber-600">اكتب تكلفة النسخة عشان الربح يتحسب.</p>}

        {printPayments.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold text-gray-500">دفعاتي على الطباعة</p>
            {printPayments.map(p => {
              const m = methodOf(p.method);
              return (
                <button
                  key={p.id}
                  onClick={() => openPayRow(p)}
                  className="w-full bg-gray-50 border border-gray-100 rounded-lg px-3 py-2 flex items-center justify-between text-right"
                >
                  <span className="text-[11px] text-gray-500">
                    {m.icon} {m.label} • {formatDate(p.date)}
                  </span>
                  <span className="text-sm font-extrabold text-red-600">-{formatCurrency(p.amount)}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {rows.length === 0 && (
        <div className="text-center py-10 text-gray-400">
          <p className="text-4xl mb-2">📕</p>
          <p>مفيش طلبة في السناتر لسه</p>
        </div>
      )}

      {/* اللستة */}
      {groups.map(g => (
        <div key={g.title} className="space-y-2">
          <p className="text-xs font-bold text-gray-500 px-1">{g.title}</p>
          {g.rows.map(row => {
            const paid = row.payment;
            const m = methodOf(paid?.method);
            return (
              <div
                key={row.key}
                className={`bg-white rounded-xl border p-3 flex items-center gap-3 ${paid ? 'border-emerald-200' : 'border-gray-100'}`}
              >
                <button
                  onClick={() => openRow(row)}
                  className={`w-10 h-10 rounded-full flex items-center justify-center text-lg font-bold shrink-0 ${
                    paid ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-400'
                  }`}
                  aria-label={paid ? 'مسجل' : 'سجل التحويل'}
                >
                  {paid ? '✓' : '○'}
                </button>

                <button
                  onClick={() => openDelivery(row)}
                  className={`w-10 h-10 rounded-full flex items-center justify-center text-base shrink-0 border-2 ${
                    row.delivery
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-white text-gray-300 border-dashed border-gray-300'
                  }`}
                  aria-label={row.delivery ? 'استلم الكتاب' : 'سجل استلام الكتاب'}
                >
                  📕
                </button>

                <button onClick={() => openRow(row)} className="flex-1 min-w-0 text-right">
                  <p className="font-bold text-sm text-gray-800 truncate">{row.name}</p>
                  <p className="text-[11px] text-gray-400 truncate">
                    {paid ? `${m.icon} ${m.label} • ${formatDate(paid.date)}` : 'لسه ما حوّلش'}
                  </p>
                  {row.delivery && (
                    <p className="text-[11px] text-sky-700 truncate">استلم الكتاب {formatDate(row.delivery.date)}</p>
                  )}
                </button>

                <div className="text-left shrink-0 space-y-1">
                  <p className={`text-sm font-extrabold ${paid ? 'text-emerald-700' : 'text-gray-300'}`}>
                    {paid ? formatCurrency(paid.amount) : row.price != null ? formatCurrency(row.price) : '—'}
                  </p>
                  <button
                    onClick={() => switchTrack(row)}
                    className="block w-full text-[10px] px-2 py-0.5 rounded-full bg-gray-50 border border-gray-200 text-gray-500"
                  >
                    {row.track === 'langs' ? 'لغات' : 'عربي'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ))}

      {/* لسه ما حوّلوش */}
      {unpaid.length > 0 && (
        <div className="bg-white rounded-xl p-4 border border-gray-100">
          <p className="text-sm font-bold text-gray-800">لسه ما حوّلوش ({arNum(unpaid.length)})</p>
          <p className="text-xs text-gray-500 mt-1 leading-relaxed">{unpaid.map(r => r.name).join(' • ')}</p>
        </div>
      )}

      {/* دفعة طباعة من جيبه */}
      <Modal isOpen={showPay} onClose={() => setShowPay(false)} title={payTarget ? 'تعديل دفعة' : 'دفعت من جيبي'}>
        <div className="space-y-4">
          <label className="block">
            <span className="text-xs font-bold text-gray-600">المبلغ</span>
            <input
              inputMode="numeric"
              value={payAmount}
              onChange={e => setPayAmount(e.target.value)}
              placeholder="اللي دفعته"
              className="mt-1 w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2.5 text-base font-extrabold text-gray-800 text-center"
            />
          </label>

          <div>
            <span className="text-xs font-bold text-gray-600">دفعت من</span>
            <div className="grid grid-cols-3 gap-2 mt-1">
              {METHODS.map(m => (
                <button
                  key={m.id}
                  onClick={() => setPayMethod(m.id)}
                  className={`py-2 rounded-lg text-xs font-bold border ${
                    payMethod === m.id
                      ? 'bg-emerald-600 text-white border-transparent'
                      : 'bg-gray-50 text-gray-600 border-gray-200'
                  }`}
                >
                  {m.icon} {m.label}
                </button>
              ))}
            </div>
          </div>

          <label className="block">
            <span className="text-xs font-bold text-gray-600">التاريخ</span>
            <input
              type="date"
              value={payDate}
              onChange={e => setPayDate(e.target.value)}
              className="mt-1 w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2.5 text-sm font-bold text-gray-800"
            />
          </label>

          <p className="text-[11px] text-gray-500 text-center leading-relaxed">
            المبلغ هيتخصم من رصيد {methodOf(payMethod).label} وهيبان في المصاريف تحت «طباعة المذكرة».
          </p>

          <button
            onClick={savePay}
            disabled={parseAmount(payAmount) <= 0}
            className="w-full bg-emerald-600 text-white py-3 rounded-xl font-bold disabled:bg-gray-200 disabled:text-gray-400"
          >
            {payTarget ? 'حفظ التعديل' : 'تم ✓'}
          </button>

          {payTarget && (
            <button onClick={removePay} className="w-full text-xs text-red-500 py-1">
              تراجع — شيل الدفعة والمبلغ يرجع للوسيلة
            </button>
          )}
        </div>
      </Modal>

      <button onClick={() => setShowAdd(true)} className="w-full text-xs text-gray-400 py-2">
        + إضافة طالب بالاسم
      </button>

      {/* سجل / عدّل تحويل */}
      <Modal isOpen={!!target} onClose={() => setTarget(null)} title={target?.payment ? 'تعديل التحويل' : 'تسجيل تحويل'}>
        {target && (
          <div className="space-y-4">
            <div className="bg-gray-50 rounded-xl p-3">
              <p className="font-bold text-gray-800">{target.name}</p>
              <p className="text-[11px] text-gray-500">
                {target.group ? `${target.centerName} • ${target.group}` : target.centerName} •{' '}
                {target.track === 'langs' ? 'لغات' : 'عربي'}
              </p>
            </div>

            <label className="block">
              <span className="text-xs font-bold text-gray-600">المبلغ</span>
              <input
                inputMode="numeric"
                value={amount}
                onChange={e => setAmount(e.target.value)}
                placeholder="سعر المذكرة"
                className="mt-1 w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2.5 text-base font-extrabold text-gray-800 text-center"
              />
            </label>

            <label className="block">
              <span className="text-xs font-bold text-gray-600">التاريخ</span>
              <input
                type="date"
                value={date}
                onChange={e => setDate(e.target.value)}
                className="mt-1 w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2.5 text-sm font-bold text-gray-800"
              />
            </label>

            <div>
              <span className="text-xs font-bold text-gray-600">طريقة التحصيل</span>
              <div className="grid grid-cols-3 gap-2 mt-1">
                {METHODS.map(m => (
                  <button
                    key={m.id}
                    onClick={() => setMethod(m.id)}
                    className={`py-2 rounded-lg text-xs font-bold border ${
                      method === m.id
                        ? 'bg-emerald-600 text-white border-transparent'
                        : 'bg-gray-50 text-gray-600 border-gray-200'
                    }`}
                  >
                    {m.icon} {m.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={saveRow}
              disabled={parseAmount(amount) <= 0}
              className="w-full bg-emerald-600 text-white py-3 rounded-xl font-bold disabled:bg-gray-200 disabled:text-gray-400"
            >
              {target.payment ? 'حفظ التعديل' : 'تم التحويل ✓'}
            </button>

            {target.payment && (
              <button onClick={untick} className="w-full text-xs text-red-500 py-1">
                تراجع — شيل التحويل ده
              </button>
            )}

            {target.centerName === EXTRA_CENTER && (
              <button onClick={removeExtra} className="w-full text-xs text-gray-400 py-1">
                🗑️ حذف الطالب من اللستة
              </button>
            )}
          </div>
        )}
      </Modal>

      {/* إضافة بالاسم */}
      <Modal isOpen={showAdd} onClose={() => setShowAdd(false)} title="إضافة طالب بالاسم">
        <div className="space-y-4">
          <label className="block">
            <span className="text-xs font-bold text-gray-600">الاسم</span>
            <input
              value={newName}
              onChange={e => setNewName(e.target.value)}
              placeholder="اسم الطالب"
              className="mt-1 w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2.5 text-sm font-bold text-gray-800"
            />
          </label>
          <div>
            <span className="text-xs font-bold text-gray-600">المسار</span>
            <div className="grid grid-cols-2 gap-2 mt-1">
              {(['arabic', 'langs'] as BookTrack[]).map(t => (
                <button
                  key={t}
                  onClick={() => setNewTrack(t)}
                  className={`py-2 rounded-lg text-xs font-bold border ${
                    newTrack === t ? 'bg-emerald-600 text-white border-transparent' : 'bg-gray-50 text-gray-600 border-gray-200'
                  }`}
                >
                  {t === 'langs' ? 'لغات' : 'عربي'}
                </button>
              ))}
            </div>
          </div>
          <button
            onClick={addStudent}
            disabled={!newName.trim()}
            className="w-full bg-emerald-600 text-white py-3 rounded-xl font-bold disabled:bg-gray-200 disabled:text-gray-400"
          >
            إضافة
          </button>
        </div>
      </Modal>

      {/* استلام نسخة بإيده — مش بيمس الفلوس */}
      <Modal isOpen={!!deliverTarget} onClose={() => setDeliverTarget(null)} title="استلام المذكرة">
        {deliverTarget && (
          <div className="space-y-4">
            <div className="bg-gray-50 rounded-xl p-3">
              <p className="font-bold text-gray-800">{deliverTarget.name}</p>
              <p className="text-[11px] text-gray-500">
                {deliverTarget.group ? `${deliverTarget.centerName} • ${deliverTarget.group}` : deliverTarget.centerName} •{' '}
                {deliverTarget.track === 'langs' ? 'لغات' : 'عربي'}
              </p>
            </div>

            <p className="text-[11px] text-gray-500 leading-relaxed">
              ده تسجيل إنه خد نسخته بإيده. مش بيمس الفلوس ولا الإجماليات، ومستقل عن التحويل.
            </p>

            <label className="block">
              <span className="text-xs font-bold text-gray-600">تاريخ الاستلام</span>
              <input
                type="date"
                value={deliverDate}
                onChange={e => setDeliverDate(e.target.value)}
                className="mt-1 w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2.5 text-sm font-bold text-gray-800"
              />
            </label>

            <button
              onClick={saveDelivery}
              className="w-full bg-sky-600 text-white py-3 rounded-xl font-bold"
            >
              {deliverTarget.delivery ? 'حفظ التعديل' : 'تم الاستلام ✓'}
            </button>

            {deliverTarget.delivery && (
              <button onClick={removeDelivery} className="w-full text-xs text-red-500 py-1">
                تراجع — شيل علامة الاستلام (التحويل مكانه)
              </button>
            )}
          </div>
        )}
      </Modal>

      {/* مين خد المذكرة ومين لسه */}
      <Modal isOpen={showReceived} onClose={() => setShowReceived(false)} title="مين استلم المذكرة">
        <div className="space-y-4">
          <div>
            <p className="text-xs font-bold text-gray-600 mb-1">معاهم الكتاب ({arNum(received.length)})</p>
            {received.length === 0 ? (
              <p className="text-xs text-gray-400">لسه محدش استلم.</p>
            ) : (
              <div className="space-y-1">
                {received.map(r => (
                  <button
                    key={r.key}
                    onClick={() => { setShowReceived(false); openDelivery(r); }}
                    className="w-full bg-gray-50 rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-right"
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-bold text-gray-800 truncate">{r.name}</span>
                      <span className="block text-[11px] text-gray-400 truncate">
                        {r.group ? `${r.centerName} • ${r.group}` : r.centerName}
                      </span>
                    </span>
                    <span className="text-left shrink-0">
                      <span className="block text-[11px] font-bold text-sky-700">{formatDate(r.delivery!.date)}</span>
                      <span className={`block text-[10px] ${r.payment ? 'text-emerald-600' : 'text-gray-400'}`}>
                        {r.payment ? 'حوّل ✓' : 'لسه ما حوّلش'}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <p className="text-xs font-bold text-gray-600 mb-1">لسه ما خدوش ({arNum(notReceived.length)})</p>
            <p className="text-xs text-gray-500 leading-relaxed">
              {notReceived.length ? notReceived.map(r => r.name).join(' • ') : 'كله خد ✓'}
            </p>
          </div>
        </div>
      </Modal>
    </div>
  );
}
