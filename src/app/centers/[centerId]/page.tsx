'use client';

import { useEffect, useState, useMemo, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import * as db from '@/db/database';
import { formatCurrency, formatDate, getToday, getWalletIcon } from '@/lib/utils';
import Modal from '@/components/Modal';
import CenterSessionMeter from '@/components/CenterSessionMeter';
import FaroukAttendance from '@/components/FaroukAttendance';
import { useApp } from '@/contexts/AppContext';
import { IncomeSource, CenterStudent, StudentSession, StudentPayment, CenterSettlement, CenterGroupSession, CenterCycleStats, CenterGroupCollection, Wallet, Transaction } from '@/db/types';

type Tab = 'students' | 'sessions' | 'reports' | 'settlements' | 'rentals';
type PaymentFilter = 'all' | 'paid' | 'partial' | 'unpaid' | 'unknown';

const FAROUK_GROUPS = [
  'تانية بكالوريا عربي',
  'تانية بكالوريا لغات',
  'أولى ثانوي لغات',
] as const;

/** The one group the center collects from and pays him a share of each cycle. */
const FAROUK_ARABIC_GROUP = 'تانية بكالوريا عربي';

/** Percentages with Arabic-Indic digits, to match the rest of the page. */
function arNum(n: number): string {
  return new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 2 }).format(n);
}

export default function CenterDetailPage() {
  const app = useApp();
  const params = useParams();
  const router = useRouter();
  const centerId = params.centerId as string;

  const [source, setSource] = useState<IncomeSource | null>(null);
  const [students, setStudents] = useState<CenterStudent[]>([]);
  const [sessions, setSessions] = useState<StudentSession[]>([]);
  const [payments, setPayments] = useState<StudentPayment[]>([]);
  const [settlements, setSettlements] = useState<CenterSettlement[]>([]);
  const [groupSessions, setGroupSessions] = useState<CenterGroupSession[]>([]);
  const [groupCollections, setGroupCollections] = useState<CenterGroupCollection[]>([]);
  const [collectedCycles, setCollectedCycles] = useState<number[]>([]);
  // When the center collects an Arabic cycle the amount can differ from the
  // computed dues, so the button asks for it, prefilled with the computed one.
  const [arabicBookAmount, setArabicBookAmount] = useState<string | null>(null);
  const [rentals, setRentals] = useState<Transaction[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [mounted, setMounted] = useState(false);
  const [tab, setTab] = useState<Tab>('students');
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('all');
  const [selectedGroup, setSelectedGroup] = useState<string>('all');

  // Modals
  const [showAddStudent, setShowAddStudent] = useState(false);
  const [editStudentId, setEditStudentId] = useState<string | null>(null);
  const [expandedStudent, setExpandedStudent] = useState<string | null>(null);
  const [payStudentId, setPayStudentId] = useState<string | null>(null);
  const [sessionStudentId, setSessionStudentId] = useState<string | null>(null);
  const [showSettlement, setShowSettlement] = useState(false);
  const [showPayRental, setShowPayRental] = useState(false);
  const [showAddGroupSession, setShowAddGroupSession] = useState(false);
  const [rateInput, setRateInput] = useState('');

  // Center type helpers
  const isFarouk = centerId === 'src_farouk';
  const is4Geeks = centerId === 'src_4geeks';
  const isCenterPays = centerId === 'src_manara' || centerId === 'src_roya';

  const refresh = useCallback(() => {
    setSource(db.getIncomeSources().find(s => s.id === centerId) || null);
    setRateInput(String(db.getIncomeSources().find(s => s.id === centerId)?.commissionRate ?? 0));
    setStudents(db.getCenterStudents(centerId));
    setSessions(db.getStudentSessions(centerId));
    setPayments(db.getStudentPayments(centerId));
    setSettlements(db.getCenterSettlements(centerId));
    setGroupSessions(db.getCenterGroupSessions(centerId));
    setGroupCollections(db.getGroupCollections(centerId));
    setCollectedCycles(db.getCollectedCycles(centerId));
    setWallets(db.getWallets());
    if (centerId === 'src_4geeks') {
      setRentals(db.getCenterExpenses('src_4geeks'));
    }
  }, [centerId]);

  const handleMutation = useCallback(() => {
    refresh();
    app.refreshData();
  }, [refresh, app]);

  useEffect(() => {
    refresh();
    setMounted(true);
  }, [refresh]);

  // 8-session cycle state (used by centers that pay him per cycle)
  const cycleStats = useMemo(() => {
    return db.getCenterCycleStats(centerId);
  }, [centerId, groupSessions, sessions, payments, settlements]);
  const isCurrentCycleCollected = collectedCycles.includes(cycleStats.cycleNumber);
  const cycleValue = useMemo(() => db.getCenterFullCycleValue(centerId, cycleStats.cycleNumber), [centerId, students, source, cycleStats.cycleNumber]);

  // Per-student calculations
  const studentStats = useMemo(() => {
    const stats: Record<string, {
      totalEarned: number; totalPaid: number; remaining: number;
      paidToMe: number; paidToCenter: number; sessionsCount: number;
      status: PaymentFilter; centerCollects: boolean; centerPaysCycle: boolean; startsLater: boolean;
    }> = {};
    students.forEach(st => {
      const stSessions = sessions.filter(s => s.studentId === st.id && s.status === 'completed');
      const stPayments = payments.filter(p => p.studentId === st.id);
      const earnedFromSessions = stSessions.reduce((s, ses) => s + ses.amountEarned, 0);
      const earned = earnedFromSessions > 0 ? earnedFromSessions : (st.monthlyRate || st.agreedAmount || 0);
      const paidTotal = stPayments.reduce((s, p) => s + p.amount, 0);
      const paidToMe = stPayments.filter(p => p.receivedBy === 'me').reduce((s, p) => s + p.amount, 0);
      const paidToCenter = stPayments.filter(p => p.receivedBy === 'center').reduce((s, p) => s + p.amount, 0);
      // The Arabic group pays the center, not him, so he never records their
      // payments and there is nothing to chase per student.
      const centerCollectsForStudent = isFarouk && st.group === FAROUK_ARABIC_GROUP;
      // A student added for a later cycle does not count (or carry a due) in this one.
      const startsLater = isCenterPays && (st.startCycle ?? 1) > cycleStats.cycleNumber;
      // At a center that pays him, the center collects from the students itself, so a
      // student never carries a due here: the cycle is settled as a whole.
      const remaining = (centerCollectsForStudent || isCenterPays) ? 0 : Math.max(0, earned - paidTotal);

      let status: PaymentFilter = 'unpaid';
      if (centerCollectsForStudent) {
        status = 'unknown';
      } else if (isCenterPays) {
        status = isCurrentCycleCollected ? 'paid' : 'unknown';
      } else if (paidTotal > 0) {
        if (earned > 0) {
          if (paidTotal >= earned) {
            status = 'paid';
          } else {
            status = 'partial';
          }
        } else {
          // If student has made payments but earned is 0, they have paid!
          status = 'paid';
        }
      } else {
        // paidTotal === 0
        if (isCenterPays) {
          status = 'unknown';
        } else {
          status = 'unpaid';
        }
      }

      stats[st.id] = { totalEarned: earned, totalPaid: paidTotal, remaining, paidToMe, paidToCenter, sessionsCount: stSessions.length, status, centerCollects: centerCollectsForStudent, centerPaysCycle: isCenterPays, startsLater };
    });
    return stats;
  }, [students, sessions, payments, isCenterPays, isFarouk, isCurrentCycleCollected, cycleStats.cycleNumber]);

  // Counts of students by payment status for the filter pills
  const statusCounts = useMemo(() => {
    let active = students.filter(s => s.isActive);
    if (isFarouk && selectedGroup !== 'all') {
      if (selectedGroup === 'أخرى') {
        active = active.filter(s => !(FAROUK_GROUPS as readonly string[]).includes(s.group || ''));
      } else {
        active = active.filter(s => s.group === selectedGroup);
      }
    }
    const counts = { all: active.length, paid: 0, partial: 0, unpaid: 0, unknown: 0 };
    active.forEach(st => {
      const stStat = studentStats[st.id];
      if (stStat) {
        counts[stStat.status] = (counts[stStat.status] || 0) + 1;
      }
    });
    return counts;
  }, [students, isFarouk, selectedGroup, studentStats]);

  // Center-level summaries
  const summary = useMemo(() => {
    const totalEarned = Object.values(studentStats).reduce((s, st) => s + st.totalEarned, 0);
    const totalPaid = Object.values(studentStats).reduce((s, st) => s + st.totalPaid, 0);
    const paidToMe = Object.values(studentStats).reduce((s, st) => s + st.paidToMe, 0);
    const paidToCenter = Object.values(studentStats).reduce((s, st) => s + st.paidToCenter, 0);
    const totalSettled = settlements.reduce((s, st) => s + st.amount, 0);
    const balance = db.computeCenterBalance(centerId, payments, settlements);
    // Positive = the center still owes him, negative = he still owes the center.
    // A center-pays center collects on his behalf, so its balance can only be in his favour.
    const owedByCenter = isCenterPays ? Math.max(0, balance.remaining) : balance.remaining;
    const receivable = balance.receivable;
    const liability = balance.liability;
    const myActualReceived = paidToMe + Math.max(0, totalSettled);

    // 4GEEKS room rentals
    const totalSessions = sessions.filter(s => s.status === 'completed').length;
    const roomRentalRate = source?.roomRental || 40;
    const roomRentalDue = totalSessions * roomRentalRate;
    const roomRentalPaid = rentals.reduce((s, r) => s + r.amount, 0);
    const roomRentalRemaining = Math.max(0, roomRentalDue - roomRentalPaid);
    const netProfit = totalPaid - roomRentalPaid;

    return {
      totalEarned, totalPaid, paidToMe, paidToCenter, totalSettled, owedByCenter,
      receivable, liability, netBalance: balance.net, pending: balance.pending,
      myActualReceived, roomRentalDue, roomRentalPaid, roomRentalRemaining, netProfit, totalSessions
    };
  }, [studentStats, settlements, payments, rentals, isFarouk, is4Geeks, isCenterPays, sessions, source, centerId]);

  // Group-level stats for Al Farouk
  const faroukGroupStats = useMemo(() => {
    if (!isFarouk) return {};
    const groupMap: Record<string, { count: number; earned: number; paid: number; remaining: number }> = {};
    FAROUK_GROUPS.forEach(g => {
      groupMap[g] = { count: 0, earned: 0, paid: 0, remaining: 0 };
    });
    groupMap['أخرى'] = { count: 0, earned: 0, paid: 0, remaining: 0 };

    students.filter(s => s.isActive).forEach(st => {
      const g = (FAROUK_GROUPS as readonly string[]).includes(st.group || '') ? (st.group as string) : 'أخرى';
      const stStat = studentStats[st.id];
      if (stStat) {
        groupMap[g].count += 1;
        groupMap[g].earned += stStat.totalEarned;
        groupMap[g].paid += stStat.totalPaid;
        groupMap[g].remaining += Math.max(0, stStat.remaining);
      }
    });
    return groupMap;
  }, [isFarouk, students, studentStats]);

  // Farouk runs two ways: he collects the languages groups himself and owes the
  // center its cut, and the center collects the Arabic group and pays him his cut.
  const faroukSplit = useMemo(() => {
    if (!isFarouk) return null;
    const rate = source?.commissionRate ?? 20;
    const arabicDues = students
      .filter(st => st.isActive && st.group === FAROUK_ARABIC_GROUP)
      .reduce((sum, st) => sum + (studentStats[st.id]?.totalEarned || 0), 0);
    const arabicCycleShare = Math.round(arabicDues * (100 - rate)) / 100;
    const bookedArabic = groupCollections.reduce((sum, c) => sum + c.myShare, 0);
    const owedToMe = (summary.receivable as number) + bookedArabic;
    const owedToCenter = summary.liability as number;
    const net = owedToMe - owedToCenter - (summary.totalSettled as number);
    return { rate, arabicDues, arabicCycleShare, bookedArabic, owedToMe, owedToCenter, net };
  }, [isFarouk, source, students, studentStats, groupCollections, summary]);

  const arabicBookGross = parseFloat(arabicBookAmount || '') || 0;
  const arabicBookShare = faroukSplit ? Math.round(arabicBookGross * (100 - faroukSplit.rate)) / 100 : 0;

  const bookArabicCycle = () => {
    if (!faroukSplit || arabicBookGross <= 0) return;
    db.addGroupCollection({
      centerId,
      group: FAROUK_ARABIC_GROUP,
      date: getToday(),
      grossAmount: arabicBookGross,
      myShare: arabicBookShare,
    });
    setArabicBookAmount(null);
    handleMutation();
  };

  // Filter students (Group + Payment Status)
  const filteredStudents = useMemo(() => {
    let active = students.filter(s => s.isActive);
    if (isFarouk && selectedGroup !== 'all') {
      if (selectedGroup === 'أخرى') {
        active = active.filter(s => !(FAROUK_GROUPS as readonly string[]).includes(s.group || ''));
      } else {
        active = active.filter(s => s.group === selectedGroup);
      }
    }
    if (paymentFilter === 'all') return active;
    return active.filter(s => studentStats[s.id]?.status === paymentFilter);
  }, [students, isFarouk, selectedGroup, paymentFilter, studentStats]);

  if (!mounted || !source) return null;

  const rateBox = (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm px-3 py-2 flex items-center justify-between">
        <div>
          <p className="text-xs font-bold text-gray-700">نسبة السنتر</p>
          <p className="text-[10px] text-gray-400">تُطبق على الدفعات الجديدة فقط</p>
        </div>
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            value={rateInput}
            onChange={e => setRateInput(e.target.value)}
            className="w-16 p-2 border border-gray-200 rounded-lg text-center text-sm font-bold outline-none focus:ring-1 focus:ring-emerald-500"
          />
          <span className="text-sm text-gray-500 font-bold">%</span>
          <button
            onClick={() => { db.updateIncomeSource(centerId, { commissionRate: parseFloat(rateInput) || 0 }); handleMutation(); }}
            className="bg-emerald-600 text-white px-3 py-2 rounded-lg text-xs font-bold active:scale-95"
          >
            حفظ
          </button>
        </div>
      </div>
  );

  return (
    <div className="px-4 pt-4 pb-24 space-y-4">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button onClick={() => router.push('/centers')} className="w-9 h-9 bg-gray-100 rounded-full flex items-center justify-center text-gray-500 hover:bg-gray-200">
          →
        </button>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-bold text-gray-800">{source.nameAr}</h1>
            {isFarouk && <span className="text-[10px] bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full font-medium">3 مجموعات</span>}
            {is4Geeks && <span className="text-[10px] bg-purple-100 text-purple-800 px-2 py-0.5 rounded-full font-medium">إيجار قاعة {source.roomRental || 40} ج.م</span>}
          </div>
          <p className="text-xs text-gray-500">
            {isFarouk ? 'الطالب يدفع لي أو للسنتر — تسوية مباشرة' : is4Geeks ? 'تحصيل ذاتي — خصم إيجار القاعة' : 'السنتر يجمع الحسابات وأستلم منه مباشرة'}
          </p>
        </div>
        <button onClick={() => setShowAddStudent(true)} className="bg-emerald-600 text-white px-3 py-2 rounded-xl text-sm font-medium active:scale-95 shadow-sm">
          + طالب
        </button>
      </div>

      {!isFarouk && rateBox}

      {/* 8-Session Cycle Progress Meter & Passed 8-Sessions Owed Alert */}
      {!isFarouk && (
        <CenterSessionMeter
          stats={cycleStats}
          centerName={source.nameAr}
          settled={isCenterPays
            ? (isCurrentCycleCollected && summary.owedByCenter === 0)
            : (summary.owedByCenter === 0 && settlements.length > 0)}
          onAddSession={() => setShowAddGroupSession(true)}
          onSettle={(isCenterPays || isFarouk) ? () => setShowSettlement(true) : undefined}
        />
      )}

      {isFarouk && (
        <FaroukAttendance centerId={centerId} students={students} onChanged={handleMutation} />
      )}

      {/* Farouk: the three numbers that matter, then everything else folded */}
      {isFarouk && faroukSplit && (
        <div className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-800">ملخص حساب الفاروق</h2>
            <button
              onClick={() => setShowSettlement(true)}
              className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-lg active:scale-95"
            >
              💰 تسوية
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="bg-emerald-50 rounded-xl p-2.5 border border-emerald-100">
              <p className="text-[10px] text-emerald-700">مستحق لي (العربي)</p>
              <p className="text-sm font-bold text-emerald-700">{formatCurrency(faroukSplit.owedToMe)}</p>
            </div>
            <div className="bg-red-50 rounded-xl p-2.5 border border-red-100">
              <p className="text-[10px] text-red-700">مستحق للسنتر (اللغات)</p>
              <p className="text-sm font-bold text-red-700">{formatCurrency(faroukSplit.owedToCenter)}</p>
            </div>
            <div className={`rounded-xl p-2.5 border ${faroukSplit.net >= 0 ? 'bg-gray-50 border-gray-100' : 'bg-red-50 border-red-100'}`}>
              <p className="text-[10px] text-gray-600">الصافي</p>
              <p className={`text-sm font-bold ${faroukSplit.net >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                {faroukSplit.net >= 0 ? 'لي' : 'عليّ'} {formatCurrency(Math.abs(faroukSplit.net))}
              </p>
            </div>
          </div>
        </div>
      )}

      <FoldIf on={isFarouk} label="تفاصيل أكتر (النسبة والإجماليات وشرح الحساب)">
        {isFarouk && rateBox}
      {/* Main Center Summary Card */}
      <div className={`rounded-2xl p-4 text-white shadow-lg ${
        isFarouk ? 'bg-gradient-to-bl from-blue-700 via-indigo-700 to-indigo-800' :
        is4Geeks ? 'bg-gradient-to-bl from-purple-700 via-indigo-700 to-slate-800' :
        'bg-gradient-to-bl from-teal-700 via-emerald-700 to-emerald-800'
      }`}>
        <div className="grid grid-cols-2 gap-3 text-center">
          <div>
            <p className="text-white/70 text-[10px]">الطلبة النشطين</p>
            <p className="text-xl font-bold">{students.filter(s => s.isActive).length}</p>
          </div>
          <div>
            <p className="text-white/70 text-[10px]">{isCenterPays ? 'إجمالي حصص الطلبة' : 'إجمالي المستحق'}</p>
            <p className="text-lg font-bold">{formatCurrency(summary.totalEarned)}</p>
          </div>
          <div>
            <p className="text-white/70 text-[10px]">استلمته فعلاً في محفظتي</p>
            <p className="text-lg font-bold text-green-300">{formatCurrency(summary.myActualReceived)}</p>
          </div>

          {(isFarouk || isCenterPays) && (
            <div>
              <p className="text-amber-200 text-[10px]">{summary.owedByCenter >= 0 ? 'مستحق طرف السنتر' : 'مستحق للسنتر'}</p>
              <p className="text-lg font-bold text-amber-300">{formatCurrency(Math.abs(summary.owedByCenter))}</p>
            </div>
          )}

          {is4Geeks && (
            <>
              <div>
                <p className="text-purple-200 text-[10px]">إيجار القاعات المخصوم</p>
                <p className="text-lg font-bold text-red-300">-{formatCurrency(summary.roomRentalPaid)}</p>
              </div>
              <div className="col-span-2 pt-2 border-t border-white/10">
                <p className="text-white/80 text-xs">صافي دخل 4GEEKS بعد خصم الإيجار</p>
                <p className="text-2xl font-bold text-emerald-300">{formatCurrency(summary.netProfit)}</p>
                {summary.roomRentalRemaining > 0 && (
                  <p className="text-[11px] text-amber-200 mt-0.5">⚠️ متبقي إيجار قاعات لم يُخصم: {formatCurrency(summary.roomRentalRemaining)}</p>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Prominent Quick Actions for Roya / Manara / 4GEEKS */}
      {isCenterPays && (
        <div className="bg-emerald-50 rounded-2xl p-3 border border-emerald-200 space-y-2 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-emerald-800 font-bold">تحصيل دورات {source.nameAr}</p>
              <p className="text-[11px] text-emerald-700">
                الدورة #{cycleStats.cycleNumber} — {cycleStats.sessionInCycle} من 8 حصص
                {isCurrentCycleCollected ? ' · اتحصّلت ✓' : ''}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 text-center text-xs">
            <div className="bg-white rounded-xl p-2 border border-emerald-100">
              <p className="text-[10px] text-emerald-700">مستحق هذه الدورة (٨ حصص كاملة)</p>
              <p className="font-bold text-emerald-800">{formatCurrency(isCurrentCycleCollected ? 0 : cycleValue.share)}</p>
            </div>
            <div className="bg-white rounded-xl p-2 border border-gray-200">
              <p className="text-[10px] text-gray-500">دورات سابقة لسه متحصّلتش</p>
              <p className="font-bold text-gray-700">{formatCurrency(summary.pending as number)}</p>
            </div>
          </div>
          {cycleValue.perSession > 0 && (
            <p className="text-[10px] text-emerald-800 leading-4">
              {cycleValue.studentCount} طالب × 8 حصص × {formatCurrency(cycleValue.perSession)} = {formatCurrency(cycleValue.gross)} · نصيبك {arNum(100 - (source.commissionRate ?? 0))}٪ = {formatCurrency(cycleValue.share)}
            </p>
          )}
          {cycleValue.perSession === 0 && (
            <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-2 py-1.5 leading-4">
              مفيش سعر حصة أو شهرية متسجل للطلبة، فقيمة الدورة طلعت صفر. حدّد السعر من «تعديل» في بيانات كل طالب.
            </p>
          )}
          <button
            onClick={() => setShowSettlement(true)}
            disabled={isCurrentCycleCollected || cycleValue.share <= 0}
            className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 rounded-xl text-xs font-bold active:scale-95 shadow disabled:opacity-50"
          >
            💰 استلام دفعة من السنتر — الدورة #{cycleStats.cycleNumber}
          </button>
        </div>
      )}

      {is4Geeks && (
        <div className="bg-gradient-to-r from-purple-900 to-indigo-900 rounded-2xl p-4 text-white shadow-md space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] text-purple-200">متابعة حصص 4GEEKS</p>
              <h3 className="text-lg font-black text-white">
                {groupSessions.length > 0 ? `احنا في الحصة رقم #${groupSessions[0].sessionNumber}` : 'لم تبدأ الحصص بعد'}
              </h3>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setShowAddGroupSession(true)}
                className="bg-emerald-500 hover:bg-emerald-600 text-white px-3 py-2 rounded-xl text-xs font-bold active:scale-95 shadow transition-all flex items-center gap-1"
              >
                <span>➕</span> تسجيل حصة
              </button>
              <button
                onClick={() => setShowPayRental(true)}
                className="bg-purple-800/80 hover:bg-purple-700 text-purple-100 px-3 py-2 rounded-xl text-xs font-bold active:scale-95 border border-purple-500/40"
              >
                🏠 خصم إيجار
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center pt-2 border-t border-purple-700/60">
            <div className="bg-white/10 rounded-xl p-2">
              <p className="text-[10px] text-purple-200">أخذنا كام حصة؟</p>
              <p className="text-base font-extrabold text-white">{groupSessions.length} حصص</p>
            </div>
            <div className="bg-white/10 rounded-xl p-2">
              <p className="text-[10px] text-purple-200">الحصة القادمة</p>
              <p className="text-base font-extrabold text-amber-300">
                رقم #{groupSessions.length > 0 ? (Math.max(...groupSessions.map(s => s.sessionNumber)) + 1) : 1}
              </p>
            </div>
            <div className="bg-white/10 rounded-xl p-2">
              <p className="text-[10px] text-purple-200">آخر حصة مسجلة</p>
              <p className="text-xs font-bold text-white truncate mt-1">
                {groupSessions.length > 0 ? formatDate(groupSessions[0].date) : 'لا يوجد'}
              </p>
            </div>
          </div>

          <div className="flex justify-between items-center text-[11px] text-purple-200 bg-white/5 px-3 py-1.5 rounded-xl border border-white/10">
            <span>إيجار القاعة (40 ج/حصة): مخصوم <strong className="text-emerald-300">{formatCurrency(summary.roomRentalPaid)}</strong></span>
            {summary.roomRentalRemaining > 0 && (
              <span className="text-amber-300 font-bold">متبقي: {formatCurrency(summary.roomRentalRemaining)}</span>
            )}
          </div>
        </div>
      )}

      {/* Al Farouk account: what he owes the center and what the center owes him */}
      {isFarouk && faroukSplit && (
        <div className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-gray-700">حساب الفاروق</h2>
            <button
              onClick={() => setShowSettlement(true)}
              className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-lg active:scale-95"
            >
              💰 تسوية
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="bg-red-50 rounded-xl p-2.5 border border-red-100">
              <p className="text-[10px] text-red-700">مستحق للسنتر (اللغات)</p>
              <p className="text-base font-bold text-red-700">{formatCurrency(faroukSplit.owedToCenter)}</p>
            </div>
            <div className="bg-emerald-50 rounded-xl p-2.5 border border-emerald-100">
              <p className="text-[10px] text-emerald-700">مستحق لي (العربي)</p>
              <p className="text-base font-bold text-emerald-700">{formatCurrency(faroukSplit.owedToMe)}</p>
            </div>
          </div>
          <div className="flex items-center justify-between bg-gray-50 rounded-xl px-3 py-2">
            <p className="text-[11px] font-bold text-gray-600">الصافي</p>
            <p className={`text-sm font-bold ${faroukSplit.net >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
              {faroukSplit.net >= 0 ? 'لي' : 'عليّ'} {formatCurrency(Math.abs(faroukSplit.net))}
            </p>
          </div>
          <p className="text-[10px] text-gray-400 leading-4">
            اللغات: أنت بتحصّل من الطلبة وبتدّي السنتر {arNum(faroukSplit.rate)}٪. العربي: السنتر بيحصّل وبيّدفعلك {arNum(100 - faroukSplit.rate)}٪ بعد كل دورة.
          </p>
        </div>
      )}
      </FoldIf>

      {/* Al Farouk 3-Group Overview Card */}
      {isFarouk && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-gray-700">تقسيمة مجموعات سنتر الفاروق</h2>
            <span className="text-[10px] text-gray-400">اختر مجموعة للفلترة السريعة</span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {FAROUK_GROUPS.map((grpName, idx) => {
              const gStat = faroukGroupStats[grpName];
              const isSelected = selectedGroup === grpName;
              const badgeColors = [
                { bg: 'bg-blue-50', border: 'border-blue-200', text: 'text-blue-700', active: 'bg-blue-600 text-white' },
                { bg: 'bg-purple-50', border: 'border-purple-200', text: 'text-purple-700', active: 'bg-purple-600 text-white' },
                { bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-700', active: 'bg-emerald-600 text-white' },
              ][idx];

              return (
                <button
                  key={grpName}
                  onClick={() => setSelectedGroup(isSelected ? 'all' : grpName)}
                  className={`p-2.5 rounded-xl text-right transition-all border text-xs ${
                    isSelected ? `${badgeColors.active} shadow-md border-transparent` : `${badgeColors.bg} ${badgeColors.border} ${badgeColors.text}`
                  }`}
                >
                  <p className="font-bold leading-tight truncate">{grpName}</p>
                  <p className="text-[10px] mt-1 opacity-80">{gStat?.count || 0} طالب</p>
                  <p className="font-bold text-[11px] mt-0.5">{formatCurrency(gStat?.earned || 0)}</p>
                  {gStat && (
                    <p className="text-[10px] mt-0.5 opacity-80">
                      {grpName === FAROUK_ARABIC_GROUP
                        ? `نصيبك ${arNum(100 - (source?.commissionRate ?? 20))}٪: ${formatCurrency(Math.round(gStat.earned * (100 - (source?.commissionRate ?? 20))) / 100)}`
                        : `للسنتر ${arNum(source?.commissionRate ?? 20)}٪: ${formatCurrency(Math.round(gStat.paid * (source?.commissionRate ?? 20)) / 100)}`}
                    </p>
                  )}
                </button>
              );
            })}
          </div>

          {selectedGroup !== 'all' && (
            <div className="flex items-center justify-between bg-gray-100 px-3 py-1.5 rounded-lg text-xs">
              <span className="text-gray-700">فلترة المجموعة الحالية: <strong>{selectedGroup}</strong></span>
              <button onClick={() => setSelectedGroup('all')} className="text-blue-600 font-bold hover:underline">عرض الكل</button>
            </div>
          )}

          {/* Arabic group: one tap when the center has collected a cycle */}
          {faroukSplit && (
            <div className="bg-white rounded-xl p-3 shadow-sm border border-gray-100 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold text-gray-700">دورة العربي (٨ حصص)</p>
                  <p className="text-[10px] text-gray-500">
                    {formatCurrency(faroukSplit.arabicDues)} للسنتر · نصيبك {formatCurrency(faroukSplit.arabicCycleShare)}
                  </p>
                </div>
                {arabicBookAmount === null ? (
                  <button
                    onClick={() => setArabicBookAmount(String(faroukSplit.arabicDues))}
                    disabled={faroukSplit.arabicCycleShare <= 0}
                    className="bg-emerald-600 text-white text-[11px] font-bold px-3 py-2 rounded-xl active:scale-95 disabled:opacity-50"
                  >
                    السنتر حصّل
                  </button>
                ) : (
                  <button
                    onClick={() => setArabicBookAmount(null)}
                    className="bg-gray-100 text-gray-600 text-[11px] font-bold px-3 py-2 rounded-xl active:scale-95"
                  >
                    إلغاء
                  </button>
                )}
              </div>
              {arabicBookAmount !== null && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 space-y-2">
                  <label className="block text-[10px] font-bold text-emerald-800">اللي السنتر حصّله من المجموعة</label>
                  <input
                    type="number"
                    value={arabicBookAmount}
                    onChange={e => setArabicBookAmount(e.target.value)}
                    className="w-full p-2.5 border border-emerald-200 rounded-lg text-base font-bold text-center outline-none focus:ring-1 focus:ring-emerald-500 bg-white"
                    autoFocus
                  />
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] text-emerald-800">
                      نصيبك {arNum(100 - faroukSplit.rate)}٪: <strong>{formatCurrency(arabicBookShare)}</strong>
                    </p>
                    <button
                      onClick={bookArabicCycle}
                      disabled={arabicBookGross <= 0}
                      className="bg-emerald-600 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg active:scale-95 disabled:opacity-50"
                    >
                      سجّل
                    </button>
                  </div>
                </div>
              )}
              {groupCollections.length > 0 && (
                <div className="space-y-1">
                  {groupCollections.map(c => (
                    <div key={c.id} className="flex items-center justify-between bg-gray-50 rounded-lg px-2 py-1.5 text-[11px]">
                      <span className="text-gray-600">{formatDate(c.date)} · {formatCurrency(c.myShare)}</span>
                      <button
                        onClick={() => { db.deleteGroupCollection(c.id); handleMutation(); }}
                        className="text-red-400 hover:text-red-600 px-1"
                      >
                        🗑️
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 overflow-x-auto hide-scrollbar pb-1">
        {[
          { v: 'students' as Tab, l: `👥 الطلبة (${students.filter(s => s.isActive).length})` },
          ...(is4Geeks ? [{ v: 'sessions' as Tab, l: `📅 سجل الحصص (${groupSessions.length})` }] : []),
          ...((isFarouk || isCenterPays) ? [{ v: 'settlements' as Tab, l: '💰 تسويات السنتر' }] : []),
          ...(is4Geeks ? [{ v: 'rentals' as Tab, l: '🏠 إيجار القاعات' }] : []),
          { v: 'reports' as Tab, l: '📊 التقارير' },
        ].map(t => (
          <button
            key={t.v}
            onClick={() => setTab(t.v)}
            className={`px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${
              tab === t.v ? 'bg-indigo-600 text-white shadow-sm' : 'bg-white text-gray-600 border border-gray-200'
            }`}
          >
            {t.l}
          </button>
        ))}
      </div>

      {/* Students Tab */}
      {tab === 'students' && (
        <div className="space-y-3">
          {/* Payment Status Filter with Live Counts */}
          <div className="flex gap-1.5 overflow-x-auto hide-scrollbar pb-1">
            {[
              { v: 'all' as PaymentFilter, l: `الكل (${statusCounts.all})` },
              { v: 'paid' as PaymentFilter, l: `مدفوع بالكامل 🟢 (${statusCounts.paid})` },
              { v: 'partial' as PaymentFilter, l: `دفع جزئي 🟡 (${statusCounts.partial})` },
              { v: 'unpaid' as PaymentFilter, l: `لم يدفع 🔴 (${statusCounts.unpaid})` },
              ...((isCenterPays || isFarouk) ? [{ v: 'unknown' as PaymentFilter, l: isCenterPays ? `مستني تحصيل السنتر ⚪ (${statusCounts.unknown})` : `السنتر بيحصّل ⚪ (${statusCounts.unknown})` }] : []),
            ].map(f => (
              <button
                key={f.v}
                onClick={() => setPaymentFilter(f.v)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all ${
                  paymentFilter === f.v ? 'bg-gray-800 text-white shadow-sm' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
                }`}
              >
                {f.l}
              </button>
            ))}
          </div>

          {/* Students List */}
          {filteredStudents.length === 0 ? (
            <div className="text-center py-12 bg-white rounded-2xl border border-dashed border-gray-200 text-gray-400">
              <p className="text-4xl mb-2">👥</p>
              <p className="font-medium text-sm">لا يوجد طلبة مطابقين للفلتر</p>
              <button onClick={() => setShowAddStudent(true)} className="mt-3 bg-emerald-600 text-white px-4 py-2 rounded-xl text-xs font-bold">
                + إضافة طالب جديد
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredStudents.map(st => {
                const stat = studentStats[st.id];
                if (!stat) return null;
                const isExpanded = expandedStudent === st.id;
                const statusBadge = stat.centerCollects ? { l: 'السنتر بيحصّل ⚪', c: 'bg-gray-100 text-gray-500' }
                  : stat.startsLater ? { l: `يبدأ من الدورة #${st.startCycle} ⚪`, c: 'bg-gray-100 text-gray-500' }
                  : stat.centerPaysCycle ? (stat.status === 'paid'
                      ? { l: 'مدفوع عن طريق السنتر 🟢', c: 'bg-green-100 text-green-700' }
                      : { l: 'مستني تحصيل السنتر ⚪', c: 'bg-gray-100 text-gray-500' })
                  : stat.status === 'paid' ? { l: 'مدفوع بالكامل 🟢', c: 'bg-green-100 text-green-700' }
                  : stat.status === 'partial' ? { l: 'دفع جزئي 🟡', c: 'bg-amber-100 text-amber-700' }
                  : stat.status === 'unpaid' ? { l: 'لم يدفع 🔴', c: 'bg-red-100 text-red-700' }
                  : { l: 'غير معروف ⚪', c: 'bg-gray-100 text-gray-500' };

                return (
                  <div key={st.id} className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden transition-all">
                    <div
                      className="p-3 cursor-pointer active:bg-gray-50 flex items-center justify-between"
                      onClick={() => setExpandedStudent(isExpanded ? null : st.id)}
                    >
                      <div className="flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-bold text-gray-800 text-sm">{st.name}</p>
                          <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${statusBadge.c}`}>{statusBadge.l}</span>
                          {st.group && (
                            <span className={`text-[10px] px-2 py-0.5 rounded font-medium ${
                              st.group === 'تانية بكالوريا عربي' ? 'bg-blue-100 text-blue-800' :
                              st.group === 'تانية بكالوريا لغات' ? 'bg-purple-100 text-purple-800' :
                              st.group === 'أولى ثانوي لغات' ? 'bg-emerald-100 text-emerald-800' :
                              'bg-gray-100 text-gray-700'
                            }`}>
                              {st.group}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-gray-400 mt-0.5">
                          {st.subject ? `${st.subject} • ` : ''}
                          {stat.sessionsCount} حصص
                          {st.ratePerLesson ? ` • ${formatCurrency(st.ratePerLesson)}/حصة` : ''}
                        </p>
                      </div>

                      <div className="text-left">
                        <p className="text-sm font-bold text-gray-800">
                          {stat.totalEarned > 0 ? formatCurrency(stat.totalEarned) : (stat.totalPaid > 0 ? formatCurrency(stat.totalPaid) : '0 ج.م')}
                        </p>
                        {stat.centerCollects ? (
                          <p className="text-[11px] text-gray-400">السنتر بيحصّل</p>
                        ) : stat.startsLater ? (
                          <p className="text-[11px] text-gray-400">من الدورة #{st.startCycle}</p>
                        ) : stat.centerPaysCycle ? (
                          <p className={`text-[11px] ${stat.status === 'paid' ? 'text-green-600 font-bold' : 'text-gray-400'}`}>
                            {stat.status === 'paid' ? 'مدفوع عن طريق السنتر' : 'مستني تحصيل السنتر'}
                          </p>
                        ) : stat.remaining > 0 ? (
                          <p className="text-xs font-bold text-red-600">باقي: {formatCurrency(stat.remaining)}</p>
                        ) : stat.totalPaid > 0 ? (
                          <p className="text-[11px] font-bold text-green-600">مسدد بالكامل</p>
                        ) : stat.totalEarned > 0 ? (
                          <p className="text-[11px] font-bold text-red-600">لم يدفع</p>
                        ) : (
                          <p className="text-[11px] text-gray-400">لا مستحقات</p>
                        )}
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="border-t border-gray-100 p-3 bg-gray-50 space-y-3 animate-fade-in">
                        {/* Student Breakdown Cards */}
                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="bg-white rounded-lg p-2 border border-gray-100">
                            <p className="text-[10px] text-gray-400">إجمالي المستحق</p>
                            <p className="text-sm font-bold text-gray-700">{formatCurrency(stat.totalEarned)}</p>
                          </div>
                          {stat.centerCollects || stat.centerPaysCycle || stat.startsLater ? (
                            <div className="col-span-2 bg-white rounded-lg p-2 border border-gray-100 flex items-center justify-center">
                              <p className="text-[10px] text-gray-500 leading-4">
                                {stat.startsLater
                                  ? `الطالب هيبدأ من الدورة #${st.startCycle}، ومش داخل في حساب الدورة الحالية.`
                                  : stat.centerCollects
                                  ? 'السنتر بيحصّل من الطلبة في المجموعة، ونصيبك بينزل من زر «السنتر حصّل» بعد الدورة.'
                                  : 'السنتر بيحصّل من الطلبة، ودفعتك بتتسجل مرة واحدة لكل دورة من زر «استلام دفعة من السنتر».'}
                              </p>
                            </div>
                          ) : (
                            <>
                              <div className="bg-white rounded-lg p-2 border border-gray-100">
                                <p className="text-[10px] text-gray-400">المدفوع</p>
                                <p className="text-sm font-bold text-green-600">{formatCurrency(stat.totalPaid)}</p>
                              </div>
                              <div className="bg-white rounded-lg p-2 border border-gray-100">
                                <p className="text-[10px] text-gray-400">المتبقي</p>
                                <p className="text-sm font-bold text-red-600">{formatCurrency(Math.max(0, stat.remaining))}</p>
                              </div>
                            </>
                          )}
                        </div>

                        {!stat.centerCollects && !stat.centerPaysCycle && !stat.startsLater && stat.totalPaid === 0 && stat.totalEarned > 0 && (
                          <p className="text-[11px] text-red-600 bg-red-50 border border-red-100 rounded-lg px-2 py-1.5 leading-4">
                            مفيش أي دفعة مسجّلة على اسمه. لو دفع فعلًا، سجّلها من زرار «تسجيل دفعة» تحت.
                          </p>
                        )}

                        {isFarouk && (
                          <div className="grid grid-cols-2 gap-2 text-center text-xs">
                            <div className="bg-green-50 rounded-lg p-2 border border-green-200">
                              <p className="text-green-700 font-medium text-[10px]">دفع لي مباشرة</p>
                              <p className="text-sm font-bold text-green-800">{formatCurrency(stat.paidToMe)}</p>
                            </div>
                            <div className="bg-amber-50 rounded-lg p-2 border border-amber-200">
                              <p className="text-amber-700 font-medium text-[10px]">دفع للسنتر (مستحق لي)</p>
                              <p className="text-sm font-bold text-amber-800">{formatCurrency(stat.paidToCenter)}</p>
                            </div>
                          </div>
                        )}

                        {/* Recent Payments List */}
                        {payments.filter(p => p.studentId === st.id).length > 0 && (
                          <div>
                            <p className="text-xs font-bold text-gray-600 mb-1">سجل مدفوعات الطالب</p>
                            <div className="space-y-1">
                              {payments
                                .filter(p => p.studentId === st.id)
                                .sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                                .map(p => (
                                  <div key={p.id} className="flex justify-between items-center bg-white rounded-lg p-2 text-xs border border-gray-100">
                                    <div className="flex items-center gap-1.5">
                                      <span>{getWalletIcon(p.paymentMethod)}</span>
                                      <span className="text-gray-600">{formatDate(p.date)}</span>
                                      {isFarouk && (
                                        <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                                          p.receivedBy === 'me' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
                                        }`}>
                                          {p.receivedBy === 'me' ? 'استلمته أنا' : 'استلمه السنتر'}
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-left">
                                      <span className="font-bold text-green-600">{formatCurrency(p.amount)}</span>
                                      {p.notes && <p className="text-[10px] text-gray-400">{p.notes}</p>}
                                    </div>
                                  </div>
                                ))}
                            </div>
                          </div>
                        )}

                        {/* Quick Action Buttons for Student */}
                        <div className="flex gap-2 pt-1">
                          <button
                            onClick={() => setPayStudentId(st.id)}
                            className="flex-1 bg-green-600 hover:bg-green-700 text-white py-2.5 rounded-xl text-xs font-bold active:scale-[0.98] shadow-sm flex items-center justify-center gap-1"
                          >
                            <span>💵</span> تسجيل دفعة
                          </button>
                          {!isFarouk && (
                          <button
                            onClick={() => setSessionStudentId(st.id)}
                            className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2.5 rounded-xl text-xs font-bold active:scale-[0.98] shadow-sm flex items-center justify-center gap-1"
                          >
                            <span>📚</span> تسجيل حضور
                          </button>
                          )}
                          <button
                            onClick={() => setEditStudentId(st.id)}
                            className="bg-gray-200 hover:bg-gray-300 text-gray-700 py-2.5 px-3 rounded-xl text-xs font-bold active:scale-[0.98]"
                          >
                            ✏️ تعديل
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Settlements Tab (Farouk / Manara / Roya) */}
      {tab === 'settlements' && (isFarouk || isCenterPays) && (
        <SettlementsSection
          sourceName={source.nameAr}
          settlements={settlements}
          wallets={wallets}
          summary={summary}
          onAdd={() => setShowSettlement(true)}
          onDelete={(id) => { db.deleteCenterSettlement(id); handleMutation(); }}
        />
      )}

      {/* Rentals Tab (4GEEKS only) */}
      {tab === 'rentals' && is4Geeks && (
        <RentalsSection
          rentals={rentals}
          wallets={wallets}
          summary={summary}
          onAdd={() => setShowPayRental(true)}
          onDelete={(id) => { db.deleteTransaction(id); handleMutation(); }}
        />
      )}

      {/* Group Sessions Tab */}
      {tab === 'sessions' && (
        <GroupSessionsSection
          sessions={groupSessions}
          students={students}
          sourceName={source.nameAr}
          onAdd={isFarouk ? undefined : () => setShowAddGroupSession(true)}
          onDelete={(id) => { db.deleteCenterGroupSession(id); handleMutation(); }}
        />
      )}

      {/* Reports Tab */}
      {tab === 'reports' && (
        <ReportsSection
          studentStats={studentStats}
          students={students}
          sessions={sessions}
          summary={summary}
          isFarouk={isFarouk}
          is4Geeks={is4Geeks}
          isCenterPays={isCenterPays}
          faroukGroups={isFarouk ? faroukGroupStats : undefined}
        />
      )}

      {/* Modals */}
      {showAddStudent && <AddStudentModal centerId={centerId} onClose={() => { setShowAddStudent(false); handleMutation(); }} isFarouk={isFarouk} />}
      {editStudentId && <EditStudentModal studentId={editStudentId} onClose={() => { setEditStudentId(null); handleMutation(); }} isFarouk={isFarouk} />}
      {payStudentId && <PaymentModal studentId={payStudentId} centerId={centerId} isFarouk={isFarouk} wallets={wallets} onClose={() => { setPayStudentId(null); handleMutation(); }} />}
      {sessionStudentId && <SessionModal studentId={sessionStudentId} centerId={centerId} source={source} onClose={() => { setSessionStudentId(null); handleMutation(); }} />}
      {showSettlement && (
        <SettlementModal
          centerId={centerId}
          sourceName={source.nameAr}
          wallets={wallets}
          initialAmount={isCenterPays ? cycleValue.share : undefined}
          onSaved={isCenterPays ? () => db.setCycleCollected(centerId, cycleStats.cycleNumber, true) : undefined}
          onClose={() => { setShowSettlement(false); handleMutation(); }}
        />
      )}
      {showPayRental && <PayRentalModal source={source} wallets={wallets} onClose={() => { setShowPayRental(false); handleMutation(); }} />}
      {showAddGroupSession && (
        <AddGroupSessionModal
          centerId={centerId}
          students={students.filter(s => s.isActive)}
          existingSessions={groupSessions}
          source={source}
          wallets={wallets}
          onClose={() => { setShowAddGroupSession(false); handleMutation(); }}
        />
      )}
    </div>
  );
}

// ============== Settlements Section (Manara, Roya, Farouk) ==============
function SettlementsSection({ sourceName, settlements, wallets, summary, onAdd, onDelete }: {
  sourceName: string; settlements: CenterSettlement[]; wallets: Wallet[]; summary: Record<string, number>;
  onAdd: () => void; onDelete: (id: string) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="bg-amber-50 rounded-2xl p-4 border border-amber-200 shadow-sm space-y-3">
        <p className="text-xs text-amber-800 font-bold">حساب التسويات مع {sourceName}</p>
        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="bg-white p-3 rounded-xl border border-amber-100">
            <p className="text-[10px] text-amber-700">مستحق لي من السنتر</p>
            <p className="text-base font-bold text-amber-800">{formatCurrency(summary.receivable as number)}</p>
          </div>
          <div className="bg-white p-3 rounded-xl border border-amber-100">
            <p className="text-[10px] text-red-700">مستحق للسنتر (معايا)</p>
            <p className="text-base font-bold text-red-700">{formatCurrency(summary.liability as number)}</p>
          </div>
          <div className="bg-white p-3 rounded-xl border border-amber-100">
            <p className="text-[10px] text-blue-700">تمت تسويته</p>
            <p className="text-base font-bold text-blue-700">{formatCurrency(summary.totalSettled as number)}</p>
          </div>
          <div className="bg-white p-3 rounded-xl border border-emerald-200">
            <p className="text-[10px] text-emerald-700">الصافي المتبقي</p>
            <p className={`text-base font-bold ${(summary.owedByCenter as number) >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
              {(summary.owedByCenter as number) >= 0 ? 'لي' : 'عليّ'} {formatCurrency(Math.abs(summary.owedByCenter as number))}
            </p>
          </div>
        </div>
        <p className="text-[10px] text-amber-700 bg-white/70 rounded-lg p-2">
          التسوية الواحدة تقفل الاتجاهين: بتسجل الصافي، ولو الصافي بالسالب يعني أنت اللي بتدفع للسنتر.
        </p>
      </div>

      <button
        onClick={onAdd}
        className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-3.5 rounded-xl font-bold text-sm active:scale-[0.98] shadow flex items-center justify-center gap-2"
      >
        <span>💰</span> تسوية شهرية مع السنتر
      </button>

      <div>
        <h3 className="text-xs font-bold text-gray-700 mb-2">سجل التسويات السابقة</h3>
        {settlements.length === 0 ? (
          <div className="bg-white p-6 rounded-xl border border-dashed border-gray-200 text-center text-xs text-gray-400">
            لم تسجل أي تسويات من السنتر بعد
          </div>
        ) : (
          <div className="space-y-2">
            {settlements
              .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
              .map(s => {
                const wallet = wallets.find(w => w.id === s.walletId);
                return (
                  <div key={s.id} className="bg-white rounded-xl p-3 shadow-sm border border-gray-100 flex justify-between items-center">
                    <div>
                      <p className={`text-sm font-bold ${s.amount >= 0 ? 'text-green-600' : 'text-red-600'}`}>{s.amount >= 0 ? '+' : ''}{formatCurrency(s.amount)}</p>
                      <p className="text-xs text-gray-500">{formatDate(s.date)} • مستلم في: <strong>{wallet?.name}</strong></p>
                      {s.notes && <p className="text-[10px] text-gray-400 mt-0.5">{s.notes}</p>}
                    </div>
                    <button onClick={() => { if (confirm('هل تريد حذف هذه التسوية وتحديث رصيد المحفظة؟')) onDelete(s.id); }} className="text-red-400 hover:text-red-600 text-sm p-2">
                      🗑️
                    </button>
                  </div>
                );
              })}
          </div>
        )}
      </div>
    </div>
  );
}

// ============== Rentals Section (4GEEKS) ==============
function RentalsSection({ rentals, wallets, summary, onAdd, onDelete }: {
  rentals: Transaction[]; wallets: Wallet[]; summary: Record<string, number>;
  onAdd: () => void; onDelete: (id: string) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="bg-purple-50 rounded-2xl p-4 border border-purple-200 shadow-sm">
        <p className="text-xs text-purple-900 font-bold mb-2">متابعة إيجار قاعة 4GEEKS</p>
        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          <div className="bg-white p-2.5 rounded-xl border border-purple-100">
            <p className="text-[10px] text-gray-400">إجمالي الحصص</p>
            <p className="text-base font-bold text-gray-700">{summary.totalSessions as number} حصة</p>
          </div>
          <div className="bg-white p-2.5 rounded-xl border border-purple-100">
            <p className="text-[10px] text-gray-400">إيجار مخصوم</p>
            <p className="text-base font-bold text-green-700">{formatCurrency(summary.roomRentalPaid as number)}</p>
          </div>
          <div className="bg-white p-2.5 rounded-xl border border-purple-100">
            <p className="text-[10px] text-gray-400">متبقي خصمه</p>
            <p className="text-base font-bold text-red-600">{formatCurrency(summary.roomRentalRemaining as number)}</p>
          </div>
        </div>
      </div>

      <button
        onClick={onAdd}
        className="w-full bg-purple-600 hover:bg-purple-700 text-white py-3.5 rounded-xl font-bold text-sm active:scale-[0.98] shadow flex items-center justify-center gap-2"
      >
        <span>🏠</span> خصم ودفع إيجار القاعة
      </button>

      <div>
        <h3 className="text-xs font-bold text-gray-700 mb-2">سجل مدفوعات إيجار القاعة</h3>
        {rentals.length === 0 ? (
          <div className="bg-white p-6 rounded-xl border border-dashed border-gray-200 text-center text-xs text-gray-400">
            لم تسجل أي مدفوعات إيجار قاعة حتى الآن
          </div>
        ) : (
          <div className="space-y-2">
            {rentals
              .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
              .map(r => {
                const wallet = wallets.find(w => w.id === r.walletId);
                return (
                  <div key={r.id} className="bg-white rounded-xl p-3 shadow-sm border border-gray-100 flex justify-between items-center">
                    <div>
                      <p className="text-sm font-bold text-red-600">-{formatCurrency(r.amount)}</p>
                      <p className="text-xs text-gray-500">{formatDate(r.date)} • مدفوع من: <strong>{wallet?.name}</strong></p>
                      {r.description && <p className="text-[10px] text-gray-400">{r.description}</p>}
                    </div>
                    <button onClick={() => { if (confirm('هل تريد حذف هذا المصروف وإعادة المبلغ للمحفظة؟')) onDelete(r.id); }} className="text-red-400 hover:text-red-600 text-sm p-2">
                      🗑️
                    </button>
                  </div>
                );
              })}
          </div>
        )}
      </div>
    </div>
  );
}

// ============== Pay Rental Modal (4GEEKS) ==============
function PayRentalModal({ source, wallets, onClose }: {
  source: IncomeSource; wallets: Wallet[]; onClose: () => void;
}) {
  const [amount, setAmount] = useState((source.roomRental || 40).toString());
  const [walletId, setWalletId] = useState('wallet_cash');
  const [date, setDate] = useState(getToday());
  const [desc, setDesc] = useState('إيجار قاعة - 4GEEKS');

  const handleSave = () => {
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) return;
    db.addExpense(amt, 'إيجار قاعة', walletId, date, desc || 'إيجار قاعة 4GEEKS', 'src_4geeks');
    onClose();
  };

  return (
    <Modal isOpen={true} onClose={onClose} title="🏠 خصم إيجار قاعة 4GEEKS">
      <div className="space-y-4">
        <p className="text-xs text-purple-700 bg-purple-50 p-3 rounded-xl">
          سيتم خصم هذا المبلغ من المحفظة المحددة وتسجيله كمصروف عمل مرتبط بـ 4GEEKS.
        </p>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">قيمة إيجار القاعة (ج.م)</label>
          <input
            type="number"
            value={amount}
            onChange={e => setAmount(e.target.value)}
            className="w-full p-4 border border-gray-200 rounded-xl text-2xl font-bold text-center outline-none focus:ring-2 focus:ring-purple-500"
            autoFocus
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">دُفعت من محفظة</label>
          <div className="grid grid-cols-3 gap-2">
            {wallets.map(w => (
              <button
                key={w.id}
                onClick={() => setWalletId(w.id)}
                className={`p-2 rounded-xl text-center text-xs font-medium ${walletId === w.id ? 'bg-purple-600 text-white' : 'bg-gray-100 text-gray-600'}`}
              >
                <span className="text-sm block">{getWalletIcon(w.type)}</span>{w.name}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">تاريخ دفع الإيجار</label>
          <input
            type="date"
            value={date}
            onChange={e => setDate(e.target.value)}
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">ملاحظة أو رقم الحصة</label>
          <input
            type="text"
            value={desc}
            onChange={e => setDesc(e.target.value)}
            placeholder="مثال: إيجار قاعة حصة السبت"
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none"
          />
        </div>

        <button
          onClick={handleSave}
          disabled={!amount || parseFloat(amount) <= 0}
          className="w-full bg-purple-600 hover:bg-purple-700 text-white py-4 rounded-xl font-bold active:scale-[0.98] shadow disabled:opacity-50"
        >
          تأكيد خصم الإيجار
        </button>
      </div>
    </Modal>
  );
}

// ============== Reports Section ==============
function ReportsSection({ studentStats, students, sessions, summary, isFarouk, is4Geeks, isCenterPays, faroukGroups }: {
  studentStats: Record<string, { totalEarned: number; totalPaid: number; remaining: number; paidToMe: number; paidToCenter: number; sessionsCount: number; status: string }>;
  students: CenterStudent[]; sessions: StudentSession[]; summary: Record<string, number>; isFarouk: boolean; is4Geeks: boolean; isCenterPays: boolean;
  faroukGroups?: Record<string, { count: number; earned: number; paid: number; remaining: number }>;
}) {
  const active = students.filter(s => s.isActive);
  const unpaid = active.filter(s => studentStats[s.id]?.status === 'unpaid');
  const partial = active.filter(s => studentStats[s.id]?.status === 'partial');
  const paid = active.filter(s => studentStats[s.id]?.status === 'paid');

  return (
    <div className="space-y-4">
      {/* Al Farouk Group Breakdown Report */}
      {isFarouk && faroukGroups && (
        <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100 space-y-3">
          <h3 className="font-bold text-gray-800 text-sm">تقرير المجموعات (سنتر الفاروق)</h3>
          <div className="space-y-2">
            {Object.entries(faroukGroups).map(([gName, gStat]) => (
              <div key={gName} className="p-3 bg-gray-50 rounded-xl flex items-center justify-between text-xs">
                <div>
                  <p className="font-bold text-gray-800">{gName}</p>
                  <p className="text-gray-500 mt-0.5">{gStat.count} طالب • مستحق: {formatCurrency(gStat.earned)}</p>
                </div>
                <div className="text-left">
                  <p className="font-bold text-green-600">{formatCurrency(gStat.paid)}</p>
                  {gStat.remaining > 0 && <p className="text-red-500 font-bold">باقي: {formatCurrency(gStat.remaining)}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sessions per group this month */}
      <SessionsByGroupCard students={students} sessions={sessions} />

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-2">
        <div className="bg-red-50 rounded-xl p-3 border border-red-100 text-center">
          <p className="text-2xl font-bold text-red-700">{unpaid.length}</p>
          <p className="text-xs text-red-600">لم يدفعوا</p>
        </div>
        <div className="bg-amber-50 rounded-xl p-3 border border-amber-100 text-center">
          <p className="text-2xl font-bold text-amber-700">{partial.length}</p>
          <p className="text-xs text-amber-600">دفعوا جزئياً</p>
        </div>
        <div className="bg-green-50 rounded-xl p-3 border border-green-100 text-center">
          <p className="text-2xl font-bold text-green-700">{paid.length}</p>
          <p className="text-xs text-green-600">سددوا بالكامل</p>
        </div>
        <div className="bg-blue-50 rounded-xl p-3 border border-blue-100 text-center">
          <p className="text-2xl font-bold text-blue-700">{formatCurrency(summary.myActualReceived as number)}</p>
          <p className="text-xs text-blue-600">استلمته فعلاً</p>
        </div>
      </div>

      {/* Financial Summary */}
      <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100 space-y-2 text-sm">
        <h3 className="font-bold text-gray-700">الملخص المالي العام</h3>
        <div className="flex justify-between"><span className="text-gray-500">إجمالي المستحق على الطلبة</span><span className="font-bold">{formatCurrency(summary.totalEarned as number)}</span></div>
        <div className="flex justify-between"><span className="text-gray-500">إجمالي ما تم تحصيله</span><span className="font-bold text-green-600">{formatCurrency(summary.totalPaid as number)}</span></div>
        <div className="flex justify-between"><span className="text-gray-500">استلمته فعلاً في محفظتي</span><span className="font-bold text-blue-600">{formatCurrency(summary.myActualReceived as number)}</span></div>
        {(isFarouk || isCenterPays) && (summary.owedByCenter as number) > 0 && (
          <div className="flex justify-between"><span className="text-amber-600">مستحق طرف السنتر</span><span className="font-bold text-amber-600">{formatCurrency(summary.owedByCenter as number)}</span></div>
        )}
        {is4Geeks && (
          <>
            <div className="flex justify-between border-t border-gray-100 pt-2"><span className="text-purple-700">إيجار القاعات المخصوم</span><span className="font-bold text-purple-700">-{formatCurrency(summary.roomRentalPaid as number)}</span></div>
            <div className="flex justify-between"><span className="text-gray-700 font-bold">صافي العائد الفعلي</span><span className="font-bold text-emerald-600 text-base">{formatCurrency(summary.netProfit as number)}</span></div>
          </>
        )}
      </div>

      {/* Lists */}
      {unpaid.length > 0 && (
        <div>
          <h3 className="text-xs font-bold text-red-700 mb-1">🔴 طلبة لم يدفعوا ({unpaid.length})</h3>
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 divide-y divide-gray-50">
            {unpaid.map(s => (
              <div key={s.id} className="flex justify-between p-3 text-xs">
                <div>
                  <span className="font-bold text-gray-800">{s.name}</span>
                  {s.group && <span className="text-gray-400 mr-1.5">({s.group})</span>}
                </div>
                <span className="text-red-600 font-bold">{formatCurrency(studentStats[s.id]?.totalEarned || 0)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {partial.length > 0 && (
        <div>
          <h3 className="text-xs font-bold text-amber-700 mb-1">🟡 طلبة دفعوا جزئياً ({partial.length})</h3>
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 divide-y divide-gray-50">
            {partial.map(s => (
              <div key={s.id} className="flex justify-between p-3 text-xs">
                <div>
                  <span className="font-bold text-gray-800">{s.name}</span>
                  {s.group && <span className="text-gray-400 mr-1.5">({s.group})</span>}
                </div>
                <span className="text-amber-600 font-bold">باقي: {formatCurrency(studentStats[s.id]?.remaining || 0)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ============== Add Student Modal ==============
function AddStudentModal({ centerId, onClose, isFarouk }: { centerId: string; onClose: () => void; isFarouk: boolean }) {
  const isCycleCenter = db.getIncomeSources().find(s => s.id === centerId)?.type === 'center_pays';
  const currentCycle = db.getCenterCycleStats(centerId).cycleNumber;
  const [name, setName] = useState('');
  const [group, setGroup] = useState(isFarouk ? FAROUK_GROUPS[0] : '');
  const [subject, setSubject] = useState('');
  const [billingType, setBillingType] = useState<'per_lesson' | 'monthly' | 'agreed'>('per_lesson');
  const [rate, setRate] = useState('');
  const [startCycle, setStartCycle] = useState(String(currentCycle));

  const handleSave = () => {
    if (!name) return;
    const rateNum = parseFloat(rate) || 0;
    db.addCenterStudent({
      centerId, name, group: group || undefined, subject: subject || undefined,
      billingType,
      ratePerLesson: billingType === 'per_lesson' ? rateNum : undefined,
      monthlyRate: billingType === 'monthly' ? rateNum : undefined,
      agreedAmount: billingType === 'agreed' ? rateNum : undefined,
      startCycle: isCycleCenter ? Math.max(1, parseInt(startCycle) || 1) : undefined,
      isActive: true,
    });
    onClose();
  };

  return (
    <Modal isOpen={true} onClose={onClose} title="إضافة طالب جديد">
      <div className="space-y-3">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">اسم الطالب *</label>
          <input type="text" value={name} onChange={e => setName(e.target.value)}
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500" autoFocus />
        </div>

        {/* Group Selection */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">المجموعة / الصف</label>
          {isFarouk ? (
            <div className="space-y-2">
              <div className="grid grid-cols-1 gap-1.5">
                {FAROUK_GROUPS.map(grp => (
                  <button
                    key={grp}
                    type="button"
                    onClick={() => setGroup(grp)}
                    className={`p-2.5 rounded-xl text-right text-xs font-bold transition-all border ${
                      group === grp ? 'bg-blue-600 text-white border-transparent' : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                    }`}
                  >
                    ✓ {grp}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={group}
                onChange={e => setGroup(e.target.value)}
                placeholder="أو اكتب اسم مجموعة أخرى..."
                className="w-full p-2.5 border border-gray-200 rounded-xl text-xs outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
          ) : (
            <input
              type="text"
              value={group}
              onChange={e => setGroup(e.target.value)}
              placeholder="مثال: أولى ثانوي / المجموعة 1"
              className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500"
            />
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">المادة</label>
          <input
            type="text"
            value={subject}
            onChange={e => setSubject(e.target.value)}
            placeholder="مثال: رياضيات / برمجة"
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">طريقة الحساب</label>
          <div className="grid grid-cols-3 gap-2">
            {[
              { v: 'per_lesson' as const, l: 'بالحصة' },
              { v: 'monthly' as const, l: 'شهري' },
              { v: 'agreed' as const, l: 'مبلغ متفق' },
            ].map(b => (
              <button key={b.v} onClick={() => setBillingType(b.v)}
                className={`p-2 rounded-xl text-xs font-bold ${billingType === b.v ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600'}`}>{b.l}</button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {billingType === 'per_lesson' ? 'سعر الحصة (ج.م)' : billingType === 'monthly' ? 'المبلغ الشهري (ج.م)' : 'المبلغ المتفق عليه (ج.م)'}
          </label>
          <input type="number" value={rate} onChange={e => setRate(e.target.value)} placeholder="0"
            className="w-full p-3 border border-gray-200 rounded-xl text-lg font-bold text-center outline-none focus:ring-2 focus:ring-indigo-500" />
        </div>

        {isCycleCenter && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">يبدأ من الدورة رقم</label>
            <input type="number" min={1} value={startCycle} onChange={e => setStartCycle(e.target.value)}
              className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500" />
            <p className="text-[11px] text-gray-400 mt-1 leading-4">
              الدورة الحالية #{currentCycle}. الطالب اللي هيبدأ الشهر الجاي خلّيها {currentCycle + 1} عشان ميدخلش في حساب الدورة الحالية.
            </p>
          </div>
        )}

        <button onClick={handleSave} disabled={!name}
          className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-4 rounded-xl font-bold disabled:opacity-50 active:scale-[0.98] shadow">حفظ الطالب</button>
      </div>
    </Modal>
  );
}

// ============== Edit Student Modal ==============
function EditStudentModal({ studentId, onClose, isFarouk }: { studentId: string; onClose: () => void; isFarouk: boolean }) {
  const [student, setStudent] = useState<CenterStudent | null>(null);
  const [name, setName] = useState('');
  const [group, setGroup] = useState('');
  const [subject, setSubject] = useState('');
  const [rate, setRate] = useState('');
  const [startCycle, setStartCycle] = useState('1');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    const all = db.getCenterStudents();
    const st = all.find(s => s.id === studentId);
    if (st) {
      setStudent(st);
      setName(st.name);
      setGroup(st.group || '');
      setSubject(st.subject || '');
      setRate((st.ratePerLesson || st.monthlyRate || st.agreedAmount || 0).toString());
      setStartCycle(String(st.startCycle ?? 1));
    }
  }, [studentId]);

  if (!student) return null;
  const isCycleCenter = db.getIncomeSources().find(s => s.id === student.centerId)?.type === 'center_pays';
  const currentCycle = db.getCenterCycleStats(student.centerId).cycleNumber;

  const handleUpdate = () => {
    const rateNum = parseFloat(rate) || 0;
    db.updateCenterStudent(studentId, {
      name,
      group: group || undefined,
      subject: subject || undefined,
      ratePerLesson: student.billingType === 'per_lesson' ? rateNum : undefined,
      monthlyRate: student.billingType === 'monthly' ? rateNum : undefined,
      agreedAmount: student.billingType === 'agreed' ? rateNum : undefined,
      startCycle: isCycleCenter ? Math.max(1, parseInt(startCycle) || 1) : undefined,
    });
    onClose();
  };

  const handleToggleActive = () => {
    db.updateCenterStudent(studentId, { isActive: !student.isActive });
    onClose();
  };

  const handleDelete = () => {
    if (!confirmDelete) { setConfirmDelete(true); return; }
    db.deleteCenterStudent(studentId);
    onClose();
  };

  return (
    <Modal isOpen={true} onClose={onClose} title="تعديل بيانات الطالب">
      <div className="space-y-3">
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">الاسم</label>
          <input type="text" value={name} onChange={e => setName(e.target.value)}
            className="w-full p-2.5 border border-gray-200 rounded-xl text-sm outline-none focus:ring-1 focus:ring-indigo-500" />
        </div>

        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">المجموعة</label>
          {isFarouk ? (
            <div className="space-y-1.5">
              <div className="grid grid-cols-1 gap-1">
                {FAROUK_GROUPS.map(grp => (
                  <button
                    key={grp}
                    type="button"
                    onClick={() => setGroup(grp)}
                    className={`p-2 rounded-lg text-right text-xs font-medium border ${
                      group === grp ? 'bg-blue-600 text-white border-transparent' : 'bg-gray-50 text-gray-700 border-gray-200'
                    }`}
                  >
                    ✓ {grp}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={group}
                onChange={e => setGroup(e.target.value)}
                className="w-full p-2 border border-gray-200 rounded-lg text-xs outline-none"
              />
            </div>
          ) : (
            <input
              type="text"
              value={group}
              onChange={e => setGroup(e.target.value)}
              className="w-full p-2.5 border border-gray-200 rounded-xl text-sm outline-none"
            />
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">المادة</label>
          <input type="text" value={subject} onChange={e => setSubject(e.target.value)}
            className="w-full p-2.5 border border-gray-200 rounded-xl text-sm outline-none" />
        </div>

        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">المبلغ / سعر الحصة</label>
          <input type="number" value={rate} onChange={e => setRate(e.target.value)}
            className="w-full p-2.5 border border-gray-200 rounded-xl text-sm outline-none font-bold" />
        </div>

        {isCycleCenter && (
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">يبدأ من الدورة رقم</label>
            <input type="number" min={1} value={startCycle} onChange={e => setStartCycle(e.target.value)}
              className="w-full p-2.5 border border-gray-200 rounded-xl text-sm outline-none font-bold" />
            <p className="text-[11px] text-gray-400 mt-1 leading-4">
              الدورة الحالية #{currentCycle}. خلّيها {currentCycle + 1} لو الطالب هيبدأ الشهر الجاي.
            </p>
          </div>
        )}

        <button onClick={handleUpdate} className="w-full bg-indigo-600 text-white py-3 rounded-xl font-bold text-xs active:scale-[0.98]">
          حفظ التعديلات
        </button>

        <button onClick={handleToggleActive}
          className={`w-full py-2.5 rounded-xl font-medium text-xs ${student.isActive ? 'bg-yellow-50 text-yellow-700 border border-yellow-200' : 'bg-green-50 text-green-700 border border-green-200'}`}>
          {student.isActive ? '⏸️ إيقاف الطالب مؤقتاً' : '▶️ إعادة تفعيل الطالب'}
        </button>

        <button onClick={handleDelete}
          className={`w-full py-2.5 rounded-xl font-bold text-xs ${confirmDelete ? 'bg-red-600 text-white' : 'bg-red-50 text-red-600 border border-red-200'}`}>
          {confirmDelete ? 'تأكيد الحذف نهائياً' : '🗑️ حذف الطالب بالكامل'}
        </button>
      </div>
    </Modal>
  );
}

// ============== Payment Modal ==============
function PaymentModal({ studentId, centerId, isFarouk, wallets, onClose }: {
  studentId: string; centerId: string; isFarouk: boolean; wallets: Wallet[]; onClose: () => void;
}) {
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'cash' | 'vodafone_cash' | 'instapay'>('cash');
  const [receivedBy, setReceivedBy] = useState<'me' | 'center'>('me');
  const [walletId, setWalletId] = useState('wallet_cash');
  const [date, setDate] = useState(getToday());
  const [myShare, setMyShare] = useState('');
  const [centerShareVal, setCenterShareVal] = useState('');
  const [notes, setNotes] = useState('');

  // Auto-sync wallet with payment method
  useEffect(() => {
    if (method === 'cash') setWalletId('wallet_cash');
    else if (method === 'vodafone_cash') setWalletId('wallet_vodafone');
    else setWalletId('wallet_instapay');
  }, [method]);

  const rate = db.getIncomeSources().find(s => s.id === centerId)?.commissionRate ?? 0;
  const amtNum = parseFloat(amount) || 0;
  const derivedCenter = Math.round(amtNum * rate) / 100;
  const derivedMine = amtNum - derivedCenter;
  const receiver: 'me' | 'center' = isFarouk ? receivedBy : (centerId === 'src_4geeks' ? 'me' : 'center');

  const handleSave = () => {
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) return;
    const myShareNum = myShare.trim() !== '' ? parseFloat(myShare) : derivedMine;
    const centerShareNum = centerShareVal.trim() !== '' ? parseFloat(centerShareVal) : derivedCenter;

    db.addStudentPayment({
      studentId, centerId, date, amount: amt,
      paymentMethod: method,
      receivedBy: receiver,
      walletId: receiver === 'me' ? walletId : undefined,
      myShare: myShareNum, centerShare: centerShareNum,
      notes: notes || undefined,
    });
    onClose();
  };

  const student = db.getCenterStudents().find(s => s.id === studentId);
  const isCenterPays = centerId === 'src_manara' || centerId === 'src_roya';

  return (
    <Modal isOpen={true} onClose={onClose} title={`💵 دفعة — ${student?.name || ''}`}>
      <div className="space-y-3">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">المبلغ المدفوع (ج.م)</label>
          <input type="number" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0"
            className="w-full p-4 border border-gray-200 rounded-xl text-2xl font-bold text-center outline-none focus:ring-2 focus:ring-green-500" autoFocus />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">التاريخ</label>
          <input type="date" value={date} onChange={e => setDate(e.target.value)}
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none" />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">طريقة الدفع</label>
          <div className="grid grid-cols-3 gap-2">
            {[
              { v: 'cash' as const, l: 'نقدي', icon: '💵' },
              { v: 'vodafone_cash' as const, l: 'فودافون كاش', icon: '📱' },
              { v: 'instapay' as const, l: 'إنستاباي', icon: '🏦' },
            ].map(m => (
              <button key={m.v} onClick={() => setMethod(m.v)}
                className={`p-2 rounded-xl text-center text-xs font-bold ${method === m.v ? 'bg-green-600 text-white' : 'bg-gray-100 text-gray-600'}`}>
                <span className="text-sm block">{m.icon}</span>{m.l}
              </button>
            ))}
          </div>
        </div>

        {isFarouk && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">مَن استلم الفلوس؟</label>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => setReceivedBy('me')}
                className={`p-3 rounded-xl text-xs font-bold ${receivedBy === 'me' ? 'bg-green-600 text-white' : 'bg-gray-100 text-gray-600'}`}>
                🙋 أنا (مباشرة)
              </button>
              <button onClick={() => setReceivedBy('center')}
                className={`p-3 rounded-xl text-xs font-bold ${receivedBy === 'center' ? 'bg-amber-600 text-white' : 'bg-gray-100 text-gray-600'}`}>
                🏫 السنتر
              </button>
            </div>
          </div>
        )}

        {rate > 0 && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">نصيبي من المبلغ</label>
              <input type="number" value={myShare} onChange={e => setMyShare(e.target.value)} placeholder={String(derivedMine)}
                className="w-full p-2.5 border border-gray-200 rounded-xl text-sm outline-none focus:ring-1 focus:ring-green-500 font-bold" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">نصيب السنتر ({arNum(rate)}٪)</label>
              <input type="number" value={centerShareVal} onChange={e => setCenterShareVal(e.target.value)} placeholder={String(derivedCenter)}
                className="w-full p-2.5 border border-gray-200 rounded-xl text-sm outline-none focus:ring-1 focus:ring-green-500 font-bold" />
            </div>
            <p className="col-span-2 text-[11px] text-gray-500">
              المحسوب: لي {formatCurrency(derivedMine)} • للسنتر {formatCurrency(derivedCenter)}
            </p>
          </div>
        )}

        {receiver === 'center' && (
          <p className="text-xs text-amber-700 bg-amber-50 p-2.5 rounded-xl border border-amber-200">
            ⚠️ السنتر استلم المبلغ — هيظهر مستحق لك طرف السنتر، ومش هيتضاف لمحفظتك.
          </p>
        )}
        {receiver === 'me' && rate > 0 && (
          <p className="text-xs text-emerald-700 bg-emerald-50 p-2.5 rounded-xl border border-emerald-200">
            ℹ️ المبلغ كله هيتضاف للمحفظة، ونصيب السنتر هيفضل مستحق عليك لحد التسوية.
          </p>
        )}

        {isCenterPays && (
          <p className="text-xs text-blue-700 bg-blue-50 p-2.5 rounded-xl border border-blue-200">
            ℹ️ في هذا السنتر، السنتر هو الذي يجمع ويحاسبك مباشرة. هذه الدفعة تسجل إبراء ذمة الطالب وتظهر في حساب السنتر.
          </p>
        )}

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">ملاحظات</label>
          <input type="text" value={notes} onChange={e => setNotes(e.target.value)}
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none" />
        </div>

        <button onClick={handleSave} disabled={!amount || parseFloat(amount) <= 0}
          className="w-full bg-green-600 hover:bg-green-700 text-white py-4 rounded-xl font-bold disabled:opacity-50 active:scale-[0.98] shadow">
          حفظ الدفعة
        </button>
      </div>
    </Modal>
  );
}

// ============== Session Modal ==============
function SessionModal({ studentId, centerId, source, onClose }: {
  studentId: string; centerId: string; source: IncomeSource; onClose: () => void;
}) {
  const [date, setDate] = useState(getToday());
  const [status, setStatus] = useState<'completed' | 'cancelled' | 'postponed'>('completed');
  const [earned, setEarned] = useState('');
  const [notes, setNotes] = useState('');

  const student = db.getCenterStudents().find(s => s.id === studentId);

  useEffect(() => {
    if (student?.ratePerLesson) setEarned(student.ratePerLesson.toString());
  }, [student]);

  const handleSave = () => {
    db.addStudentSession({
      studentId, centerId, date, status,
      amountEarned: status === 'completed' ? (parseFloat(earned) || 0) : 0,
      notes: notes || undefined,
    });
    onClose();
  };

  return (
    <Modal isOpen={true} onClose={onClose} title={`📚 حصة — ${student?.name || ''}`}>
      <div className="space-y-3">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">التاريخ</label>
          <input type="date" value={date} onChange={e => setDate(e.target.value)}
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">حالة الحضور</label>
          <div className="grid grid-cols-3 gap-2">
            {[
              { v: 'completed' as const, l: 'حضر', c: 'bg-green-600' },
              { v: 'cancelled' as const, l: 'غائب', c: 'bg-red-600' },
              { v: 'postponed' as const, l: 'مؤجل', c: 'bg-yellow-600' },
            ].map(s => (
              <button key={s.v} onClick={() => setStatus(s.v)}
                className={`p-2.5 rounded-xl text-xs font-bold ${status === s.v ? `${s.c} text-white` : 'bg-gray-100 text-gray-600'}`}>{s.l}</button>
            ))}
          </div>
        </div>
        {status === 'completed' && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">المبلغ المستحق عن الحصة (ج.م)</label>
            <input type="number" value={earned} onChange={e => setEarned(e.target.value)} placeholder="0"
              className="w-full p-3 border border-gray-200 rounded-xl text-lg font-bold text-center outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
        )}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">ملاحظات الحصة</label>
          <input type="text" value={notes} onChange={e => setNotes(e.target.value)}
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none" />
        </div>
        <button onClick={handleSave}
          className="w-full bg-blue-600 hover:bg-blue-700 text-white py-4 rounded-xl font-bold active:scale-[0.98] shadow">حفظ الحصة</button>
      </div>
    </Modal>
  );
}

// ============== Settlement Modal ==============
function SettlementModal({ centerId, sourceName, wallets, onClose, initialAmount, onSaved }: {
  centerId: string; sourceName: string; wallets: Wallet[]; onClose: () => void;
  initialAmount?: number; onSaved?: () => void;
}) {
  const isCenterPaysCenter = db.getIncomeSources().find(s => s.id === centerId)?.type === 'center_pays';
  const balance = db.getCenterSettlementSummary(centerId);
  const remaining = isCenterPaysCenter ? Math.max(0, balance.remaining) : balance.remaining;
  const [amount, setAmount] = useState(() => String(initialAmount ?? Math.round(remaining * 100) / 100));
  const [walletId, setWalletId] = useState('wallet_cash');
  const [date, setDate] = useState(getToday());
  const [notes, setNotes] = useState('');

  const handleSave = () => {
    const amt = parseFloat(amount);
    if (!amt) return;
    db.addCenterSettlement({ centerId, date, amount: amt, walletId, notes: notes || undefined });
    onSaved?.();
    onClose();
  };

  return (
    <Modal isOpen={true} onClose={onClose} title={`💰 تسوية مع ${sourceName}`}>
      <div className="space-y-4">
        <div className="bg-gray-50 rounded-xl p-3 space-y-1.5 text-xs">
          <div className="flex justify-between"><span className="text-gray-500">مستحق لي من السنتر</span><span className="font-bold text-amber-700">{formatCurrency(balance.receivable)}</span></div>
          <div className="flex justify-between"><span className="text-gray-500">مستحق للسنتر (معايا)</span><span className="font-bold text-red-600">{formatCurrency(balance.liability)}</span></div>
          <div className="flex justify-between"><span className="text-gray-500">تمت تسويته قبل كده</span><span className="font-bold text-blue-600">{formatCurrency(balance.settled)}</span></div>
          <div className="flex justify-between border-t border-gray-200 pt-1.5"><span className="font-bold text-gray-700">الصافي المتبقي</span><span className={`font-bold ${remaining >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>{formatCurrency(remaining)}</span></div>
        </div>
        <p className="text-xs text-emerald-800 bg-emerald-50 p-3 rounded-xl border border-emerald-200">
          التسوية بتقفل الاتجاهين مع بعض. لو الصافي بالسالب، المبلغ هيتسجل كدفعة منك للسنتر من المحفظة اللي تختارها.
        </p>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">الصافي المستلم نقداً (ج.م) — يقدر يكون بالسالب</label>
          <input type="number" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0"
            className="w-full p-4 border border-gray-200 rounded-xl text-2xl font-bold text-center outline-none focus:ring-2 focus:ring-emerald-500" autoFocus />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">تم الاستلام في محفظة</label>
          <div className="grid grid-cols-3 gap-2">
            {wallets.map(w => (
              <button key={w.id} onClick={() => setWalletId(w.id)}
                className={`p-2.5 rounded-xl text-center text-xs font-bold ${walletId === w.id ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-600'}`}>
                <span className="text-sm block">{getWalletIcon(w.type)}</span>{w.name}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">تاريخ الاستلام</label>
          <input type="date" value={date} onChange={e => setDate(e.target.value)}
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none" />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">ملاحظات (اختياري)</label>
          <input type="text" value={notes} onChange={e => setNotes(e.target.value)} placeholder="مثال: تسوية دفعة شهر نوفمبر"
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none" />
        </div>

        <button onClick={handleSave} disabled={!amount || !parseFloat(amount)}
          className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-4 rounded-xl font-bold disabled:opacity-50 active:scale-[0.98] shadow">
          تأكيد التسوية
        </button>
      </div>
    </Modal>
  );
}

// ============== Group Sessions Section ==============
function GroupSessionsSection({
  sessions,
  students,
  sourceName,
  onAdd,
  onDelete,
}: {
  sessions: CenterGroupSession[];
  students: CenterStudent[];
  sourceName: string;
  onAdd?: () => void;
  onDelete: (id: string) => void;
}) {
  return (
    <div className="space-y-4">
      {/* Session Quick Overview Header */}
      <div className="bg-gradient-to-r from-purple-800 to-indigo-900 rounded-2xl p-4 text-white shadow-sm space-y-2">
        <div className="flex justify-between items-center">
          <div>
            <h3 className="font-extrabold text-base">سجل وجدول حصص {sourceName}</h3>
            <p className="text-xs text-purple-200 mt-0.5">
              {sessions.length > 0 ? `تم إعطاء ${sessions.length} حصص حتى الآن` : 'لا توجد حصص مسجلة بعد'}
            </p>
          </div>
          {onAdd && (
          <button
            onClick={onAdd}
            className="bg-emerald-500 hover:bg-emerald-600 text-white px-3.5 py-2 rounded-xl text-xs font-bold active:scale-95 shadow transition-all flex items-center gap-1.5"
          >
            <span>➕</span> تسجيل حصة جديدة
          </button>
          )}
        </div>

        {sessions.length > 0 && (
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-purple-700/60 text-center">
            <div className="bg-white/10 rounded-xl p-2">
              <p className="text-[10px] text-purple-200">احنا في الحصة الكام؟</p>
              <p className="text-sm font-bold text-white">الحصة #{sessions[0].sessionNumber}</p>
            </div>
            <div className="bg-white/10 rounded-xl p-2">
              <p className="text-[10px] text-purple-200">الحصة القادمة</p>
              <p className="text-sm font-bold text-amber-300">
                الحصة #{Math.max(...sessions.map(s => s.sessionNumber)) + 1}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* List of Sessions */}
      {sessions.length === 0 ? (
        <div className="text-center py-12 bg-white rounded-2xl border border-dashed border-gray-200 text-gray-400">
          <p className="text-4xl mb-2">📅</p>
          <p className="font-medium text-sm">لم يتم تسجيل أي حصة حتى الآن</p>
          <button
            onClick={onAdd}
            className="mt-3 bg-purple-600 text-white px-4 py-2 rounded-xl text-xs font-bold"
          >
            + تسجيل أول حصة
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {sessions.map(ses => {
            const attendeeStudents = students.filter(s => ses.attendeeStudentIds.includes(s.id));
            return (
              <div key={ses.id} className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 space-y-2">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="bg-purple-100 text-purple-800 text-xs px-2.5 py-1 rounded-lg font-extrabold">
                        الحصة رقم #{ses.sessionNumber}
                      </span>
                      <span className="text-xs text-gray-500 font-medium">📅 {formatDate(ses.date)}</span>
                    </div>
                    {ses.topic && (
                      <p className="font-bold text-sm text-gray-800 mt-1.5">{ses.topic}</p>
                    )}
                  </div>
                  <button
                    onClick={() => {
                      if (confirm(`هل أنت متأكد من حذف الحصة رقم #${ses.sessionNumber}؟`)) {
                        onDelete(ses.id);
                      }
                    }}
                    className="text-gray-300 hover:text-red-500 text-sm p-1 rounded-lg transition-colors"
                    title="حذف الحصة"
                  >
                    🗑️
                  </button>
                </div>

                {/* Attendees list */}
                <div className="pt-1 border-t border-gray-50">
                  <div className="flex items-center justify-between text-xs text-gray-600 mb-1.5">
                    <span className="font-medium">الطلبة الحاضرين: <strong>{attendeeStudents.length} طالب</strong></span>
                    {ses.roomRentalAmount ? (
                      <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded text-[11px] font-bold">
                        🏠 مخصوم إيجار القاعة ({ses.roomRentalAmount} ج.م)
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {attendeeStudents.map(st => (
                      <span
                        key={st.id}
                        className="bg-gray-100 text-gray-700 text-[11px] px-2 py-0.5 rounded-full font-medium"
                      >
                        ✓ {st.name}
                      </span>
                    ))}
                    {attendeeStudents.length === 0 && (
                      <span className="text-gray-400 text-xs">لم يتم تسجيل حضور طلبة</span>
                    )}
                  </div>
                </div>

                {ses.notes && (
                  <p className="text-[11px] text-gray-500 bg-gray-50 p-2 rounded-xl">
                    📝 {ses.notes}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ============== Add Group Session Modal ==============
function AddGroupSessionModal({
  centerId,
  students,
  existingSessions,
  source,
  wallets,
  onClose,
}: {
  centerId: string;
  students: CenterStudent[];
  existingSessions: CenterGroupSession[];
  source: IncomeSource;
  wallets: Wallet[];
  onClose: () => void;
}) {
  const nextNumber = existingSessions.length > 0 
    ? Math.max(...existingSessions.map(s => s.sessionNumber)) + 1 
    : 1;

  const hasRoomRental = centerId === 'src_4geeks' || Boolean(source?.roomRental && source.roomRental > 0);

  const [sessionNumber, setSessionNumber] = useState(String(nextNumber));
  const [date, setDate] = useState(getToday());
  const [topic, setTopic] = useState('');
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>(students.map(s => s.id));
  const [deductRoomRental, setDeductRoomRental] = useState(hasRoomRental);
  const [rentalWalletId, setRentalWalletId] = useState('wallet_cash');
  const [notes, setNotes] = useState('');

  const toggleStudent = (id: string) => {
    setSelectedStudentIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const selectAll = () => setSelectedStudentIds(students.map(s => s.id));
  const deselectAll = () => setSelectedStudentIds([]);

  const handleSave = () => {
    const num = parseInt(sessionNumber) || nextNumber;
    const roomRentalRate = source?.roomRental || (centerId === 'src_4geeks' ? 40 : 0);
    const rentalAmount = (hasRoomRental && deductRoomRental) ? roomRentalRate : undefined;

    // 1. Add Group Session record
    db.addCenterGroupSession({
      centerId,
      sessionNumber: num,
      date,
      topic: topic || undefined,
      attendeeStudentIds: selectedStudentIds,
      roomRentalAmount: rentalAmount,
      notes: notes || undefined,
    });

    // 2. Add individual StudentSession for each attendee so their lesson ledger updates!
    selectedStudentIds.forEach(stId => {
      const student = students.find(s => s.id === stId);
      const rate = student?.ratePerLesson || 0;
      db.addStudentSession({
        studentId: stId,
        centerId,
        date,
        amountEarned: rate,
        status: 'completed',
        notes: `حصة جماعية رقم #${num}${topic ? ` (${topic})` : ''}`,
      });
    });

    // 3. Deduct room rental as an expense transaction if chosen
    if (hasRoomRental && deductRoomRental && roomRentalRate > 0) {
      db.addExpense(
        roomRentalRate,
        'إيجار قاعة',
        rentalWalletId,
        date,
        `إيجار قاعة ${source?.nameAr || ''} - الحصة رقم #${num}`,
        centerId
      );
    }

    onClose();
  };

  return (
    <Modal isOpen={true} onClose={onClose} title={`📅 تسجيل حصة جديدة — ${source?.nameAr || 'السنتر'}`}>
      <div className="space-y-4">
        {/* Session Number & Date */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">رقم الحصة</label>
            <input
              type="number"
              value={sessionNumber}
              onChange={e => setSessionNumber(e.target.value)}
              className="w-full p-3 border border-gray-200 rounded-xl text-center font-bold text-lg outline-none focus:ring-2 focus:ring-purple-500"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">تاريخ الحصة</label>
            <input
              type="date"
              value={date}
              onChange={e => setDate(e.target.value)}
              className="w-full p-3 border border-gray-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-purple-500"
            />
          </div>
        </div>

        {/* Topic / Description */}
        <div>
          <label className="block text-xs font-bold text-gray-700 mb-1">موضوع أو عنوان الحصة (اختياري)</label>
          <input
            type="text"
            value={topic}
            onChange={e => setTopic(e.target.value)}
            placeholder="مثال: مقدمة البرمجة والمنطق البرمجي"
            className="w-full p-3 border border-gray-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-purple-500"
          />
        </div>

        {/* Attendees Checklist */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-bold text-gray-700">
              الطلبة الحاضرين ({selectedStudentIds.length} من {students.length})
            </label>
            <div className="flex gap-2 text-[11px]">
              <button type="button" onClick={selectAll} className="text-purple-600 font-bold hover:underline">
                تحديد الكل
              </button>
              <span>•</span>
              <button type="button" onClick={deselectAll} className="text-gray-500 hover:underline">
                إلغاء الكل
              </button>
            </div>
          </div>

          <div className="max-h-40 overflow-y-auto space-y-1.5 p-2 bg-gray-50 rounded-xl border border-gray-200">
            {students.length === 0 ? (
              <p className="text-xs text-gray-400 text-center py-2">لا يوجد طلبة مسجلين بعد</p>
            ) : (
              students.map(st => {
                const isChecked = selectedStudentIds.includes(st.id);
                return (
                  <label
                    key={st.id}
                    className={`flex items-center justify-between p-2 rounded-lg cursor-pointer transition-colors text-xs ${
                      isChecked ? 'bg-purple-50 border border-purple-200 text-purple-900 font-medium' : 'bg-white text-gray-600'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleStudent(st.id)}
                        className="rounded text-purple-600 focus:ring-purple-500 w-4 h-4"
                      />
                      <span>{st.name}</span>
                    </div>
                    {st.ratePerLesson ? (
                      <span className="text-[10px] text-gray-400">{formatCurrency(st.ratePerLesson)}</span>
                    ) : null}
                  </label>
                );
              })
            )}
          </div>
        </div>

        {/* Room Rental Option (Only for centers with room rental, e.g. 4GEEKS) */}
        {hasRoomRental && (
          <div className="bg-purple-50 p-3 rounded-xl border border-purple-200 space-y-2">
            <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-purple-900">
              <input
                type="checkbox"
                checked={deductRoomRental}
                onChange={e => setDeductRoomRental(e.target.checked)}
                className="rounded text-purple-600 focus:ring-purple-500 w-4 h-4"
              />
              <span>خصم إيجار القاعة لهذه الحصة ({source?.roomRental || 40} ج.م)</span>
            </label>

            {deductRoomRental && (
              <div>
                <p className="text-[11px] text-purple-700 mb-1">دفع إيجار القاعة من محفظة:</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {wallets.map(w => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => setRentalWalletId(w.id)}
                      className={`p-2 rounded-lg text-center text-[11px] font-bold transition-all ${
                        rentalWalletId === w.id ? 'bg-purple-600 text-white' : 'bg-white text-gray-700 border border-purple-100'
                      }`}
                    >
                      <span>{getWalletIcon(w.type)}</span> {w.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Notes */}
        <div>
          <label className="block text-xs font-bold text-gray-700 mb-1">ملاحظات إضافية (اختياري)</label>
          <input
            type="text"
            value={notes}
            onChange={e => setNotes(e.target.value)}
            placeholder="ملاحظات الحصة..."
            className="w-full p-3 border border-gray-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-purple-500"
          />
        </div>

        {/* Submit */}
        <button
          type="button"
          onClick={handleSave}
          className="w-full bg-purple-700 hover:bg-purple-800 text-white py-4 rounded-xl font-bold active:scale-[0.98] shadow text-sm"
        >
          ✓ حفظ الحصة وتسجيل الحضور
        </button>
      </div>
    </Modal>
  );
}


// ============== Sessions per group (month) ==============
function SessionsByGroupCard({ students, sessions }: { students: CenterStudent[]; sessions: StudentSession[] }) {
  const monthKey = (d: string) => {
    const x = new Date(d);
    return `${x.getFullYear()}-${x.getMonth()}`;
  };
  const thisMonth = monthKey(new Date().toISOString());
  const active = students.filter(s => s.isActive);
  const groups = Array.from(new Set(active.map(s => s.group || 'بدون مجموعة')));
  const rows = groups.map(g => {
    const members = active.filter(s => (s.group || 'بدون مجموعة') === g);
    const memberIds = new Set(members.map(m => m.id));
    const monthSessions = sessions.filter(s => s.status === 'completed' && memberIds.has(s.studentId) && monthKey(s.date) === thisMonth);
    const held = new Set(monthSessions.map(s => s.date)).size;
    return {
      group: g,
      held,
      members: members.map(m => ({
        id: m.id,
        name: m.name,
        attended: monthSessions.filter(s => s.studentId === m.id).length,
      })),
    };
  });

  return (
    <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-gray-800 text-sm">حصص الشهر لكل مجموعة</h3>
        <span className="text-[10px] text-gray-400">{new Date().toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' })}</span>
      </div>
      {rows.length === 0 && <p className="text-xs text-gray-400 text-center py-3">لا يوجد طلبة بعد</p>}
      {rows.map(r => (
        <div key={r.group} className="border border-gray-100 rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <p className="font-bold text-gray-800">{r.group}</p>
            <p className="text-gray-500">{r.held} حصة • {r.members.length} طالب</p>
          </div>
          <div className="space-y-1">
            {r.members.map(m => (
              <div key={m.id} className="flex items-center justify-between text-[11px] text-gray-600">
                <span>{m.name}</span>
                <span className={m.attended === r.held && r.held > 0 ? 'text-emerald-600 font-bold' : m.attended === 0 ? 'text-red-500' : 'text-amber-600 font-bold'}>
                  {m.attended} / {r.held}
                </span>
              </div>
            ))}
          </div>
        </div>
      ))}
      <p className="text-[10px] text-gray-400">الحضور بيتسجل من تاب الحصص — العدد بيتحسب من الحصص المسجلة الشهر ده.</p>
    </div>
  );
}

/** Folds its children into a closed <details> when `on` is true, otherwise renders them as they are. */
function FoldIf({ on, label, children }: { on: boolean; label: string; children: React.ReactNode }) {
  if (!on) return <>{children}</>;
  return (
    <details className="bg-gray-50 rounded-2xl border border-gray-100 px-3 py-2">
      <summary className="text-xs font-bold text-gray-600 cursor-pointer py-1">{label}</summary>
      <div className="space-y-4 mt-3 pb-1">{children}</div>
    </details>
  );
}
