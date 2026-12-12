'use client';

import { useMemo, useState } from 'react';
import { useApp } from '@/contexts/AppContext';
import { formatCurrency, currentMonthKey, monthKeyOfDate } from '@/lib/utils';
import MonthNav from '@/components/MonthNav';
import * as db from '@/db/database';

export default function SurplusPage() {
  const app = useApp();
  const [monthKey, setMonthKey] = useState(currentMonthKey());

  const calc = useMemo(() => {
    const inMonth = (date: string) => monthKeyOfDate(date) === monthKey;
    const isCurrent = monthKey === currentMonthKey();

    const income = app.transactions
      .filter(t => t.type === 'income' && t.countsAsIncome !== false && inMonth(t.date))
      .reduce((s, t) => s + t.amount, 0);

    const paidInstalments = app.transactions
      .filter(t => db.isInstallmentPayment(t) && inMonth(t.date))
      .reduce((s, t) => s + t.amount, 0);

    // أقساط الجمعية بتتسجل مصروف لما بتدفعها، فبنستبعدها من سطر المصاريف
    // وبنحسبها في سطرها لوحدها عشان متتعدش مرتين.
    const expenses = app.transactions
      .filter(t => t.type === 'expense' && !db.isInstallmentPayment(t) && inMonth(t.date))
      .reduce((s, t) => s + t.amount, 0);

    const plans = app.obligations.filter(o => (o.installmentCount || 0) > 0 && (o.installmentAmount || 0) > 0);
    const activePlans = plans.filter(o => o.status === 'active');
    const instalmentsLeft = activePlans.reduce((s, o) => s + Math.max(0, (o.installmentCount || 0) - (o.paidInstallments || 0)), 0);

    // الشهور اللي فاتت: بنحسب المدفوع فعلاً بس، لأن الخطة مفيهاش تاريخ بداية ونهاية
    // فمينفعش نحمّل التزامات النهارده على شهر قديم.
    // الشهر الحالي: بنحسب كمان القسط المستحق (أو المتأخر) اللي لسه متدفعش.
    const dueNow = isCurrent
      ? activePlans
          .filter(o => monthKeyOfDate(o.dueDate || o.createdAt) <= monthKey)
          .reduce((s, o) => s + (o.installmentAmount || 0), 0)
      : 0;
    const gam3eya = Math.max(paidInstalments, dueNow);

    const otherObligations = app.obligations.filter(o => o.status === 'active' && !((o.installmentCount || 0) > 0 && (o.installmentAmount || 0) > 0));

    return {
      isCurrent,
      income,
      expenses,
      gam3eya,
      paidInstalments,
      dueNow,
      instalmentsLeft,
      hasPlan: plans.length > 0,
      otherObligations,
      surplus: income - expenses - gam3eya,
    };
  }, [app.transactions, app.obligations, monthKey]);

  const gam3eyaNote = (() => {
    if (!calc.hasPlan) return 'مفيش أقساط جمعية مسجلة';
    // في الشهور اللي فاتت السطر بيتكلم عن الشهر ده بس، مش عن حالة الخطة النهارده.
    if (!calc.isCurrent) {
      return calc.paidInstalments > 0
        ? `دفعت ${formatCurrency(calc.paidInstalments)} في الشهر ده`
        : 'مفيش أقساط متسجلة في الشهر ده';
    }
    const left = calc.instalmentsLeft > 0 ? `باقي ${calc.instalmentsLeft} أقساط` : 'خلصت';
    if (calc.paidInstalments > 0) return `دفعت ${formatCurrency(calc.paidInstalments)} الشهر ده • ${left}`;
    if (calc.dueNow > 0) return `مستحق الشهر ده ولسه متدفعش • ${left}`;
    return `مفيش قسط مستحق الشهر ده • ${left}`;
  })();

  return (
    <div className="px-4 pt-6 pb-24 space-y-4">
      <h1 className="text-xl font-bold text-gray-800">📊 الفائض</h1>

      <MonthNav monthKey={monthKey} onChange={setMonthKey} allowAll={false} />

      <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
        <div className="space-y-3">
          <Row label="الدخل" note="الفلوس الداخلة المسجلة في الشهر ده" amount={calc.income} tone="text-green-600" />
          <Row label="المصاريف" note="من غير أقساط الجمعية" amount={calc.expenses} tone="text-red-600" />
          <Row label="أقساط الجمعية" note={gam3eyaNote} amount={calc.gam3eya} tone="text-purple-600" />

          <div className="border-t border-gray-100 pt-3 flex items-end justify-between">
            <div>
              <p className="text-sm font-bold text-gray-800">الفائض</p>
              <p className="text-[11px] text-gray-500">الدخل − المصاريف − أقساط الجمعية</p>
            </div>
            <p className={`text-2xl font-extrabold ${calc.surplus >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
              {formatCurrency(calc.surplus)}
            </p>
          </div>
        </div>
      </div>

      {!calc.isCurrent && (
        <p className="text-[11px] text-gray-500">
          الشهور اللي فاتت بتحسب الأقساط اللي اتسجل دفعها فعلاً في الشهر ده، مش جدول الخطة.
        </p>
      )}

      {calc.otherObligations.length > 0 && (
        <p className="text-[11px] text-gray-500">
          فيه التزامات تانية مش داخلة في الحسبة دي (مش بالأقساط): {calc.otherObligations.map(o => o.nameAr).join('، ')}
        </p>
      )}

      {calc.income === 0 && calc.expenses === 0 && calc.gam3eya === 0 && (
        <div className="text-center py-10 text-gray-400">
          <p className="text-4xl mb-2">📊</p>
          <p className="text-sm">مفيش دخل ولا مصاريف مسجلة في الشهر ده</p>
        </div>
      )}
    </div>
  );
}

function Row({ label, note, amount, tone }: { label: string; note: string; amount: number; tone: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-gray-800">{label}</p>
        <p className="text-[11px] text-gray-500">{note}</p>
      </div>
      <p className={`text-base font-bold whitespace-nowrap ${tone}`}>{formatCurrency(amount)}</p>
    </div>
  );
}
