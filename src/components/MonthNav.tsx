'use client';

import { currentMonthKey, shiftMonthKey, monthKeyLabel } from '@/lib/utils';

/** monthKey = 'YYYY-MM', or 'all' for every month together. */
export default function MonthNav({
  monthKey,
  onChange,
  allowAll = true,
}: {
  monthKey: string;
  onChange: (key: string) => void;
  allowAll?: boolean;
}) {
  const isAll = monthKey === 'all';
  const nowKey = currentMonthKey();
  return (
    <div className="flex items-center justify-between gap-2 bg-white rounded-xl border border-gray-100 shadow-sm px-2 py-2">
      <button
        disabled={isAll}
        onClick={() => onChange(shiftMonthKey(monthKey, -1))}
        className="w-9 h-9 rounded-lg bg-gray-100 text-gray-600 font-bold disabled:opacity-40 active:scale-95"
        aria-label="الشهر السابق"
      >
        →
      </button>
      <div className="flex-1 text-center">
        <p className="text-sm font-bold text-gray-800">{isAll ? 'كل الشهور' : monthKeyLabel(monthKey)}</p>
        <div className="flex items-center justify-center gap-3 mt-0.5">
          {!isAll && monthKey !== nowKey && (
            <button onClick={() => onChange(nowKey)} className="text-[11px] text-blue-600 font-bold">الشهر الحالي</button>
          )}
          {allowAll && (
            <button onClick={() => onChange(isAll ? nowKey : 'all')} className="text-[11px] text-indigo-600 font-bold">
              {isAll ? 'رجوع لشهر' : 'كل الشهور'}
            </button>
          )}
        </div>
      </div>
      <button
        disabled={isAll || monthKey >= nowKey}
        onClick={() => onChange(shiftMonthKey(monthKey, 1))}
        className="w-9 h-9 rounded-lg bg-gray-100 text-gray-600 font-bold disabled:opacity-40 active:scale-95"
        aria-label="الشهر التالي"
      >
        ←
      </button>
    </div>
  );
}
