'use client';

import { useMemo, useState } from 'react';
import * as db from '@/db/database';
import { getToday, formatCurrency } from '@/lib/utils';
import { CenterStudent } from '@/db/types';

type Unit = { key: string; label: string; students: CenterStudent[]; shared: boolean };

export default function FaroukAttendance({
  centerId,
  students,
  onChanged,
}: {
  centerId: string;
  students: CenterStudent[];
  onChanged: () => void;
}) {
  const [tick, setTick] = useState(0);
  const [unitKey, setUnitKey] = useState<string>('');
  const [date, setDate] = useState(getToday());
  const [absent, setAbsent] = useState<string[]>([]);
  const [numberInput, setNumberInput] = useState('');
  const [showSetup, setShowSetup] = useState(false);
  const [baseInputs, setBaseInputs] = useState<Record<string, string>>({});

  const bump = () => { setTick(t => t + 1); onChanged(); };

  // Counter units: the 3 shared groups first, then every other active student on his own.
  const units: Unit[] = useMemo(() => {
    const active = students.filter(s => s.isActive);
    const list: Unit[] = [];
    (db.ATT_SHARED_GROUPS as readonly string[]).forEach(g => {
      const sts = active.filter(s => s.group === g);
      if (sts.length > 0) list.push({ key: `g:${g}`, label: g, students: sts, shared: true });
    });
    active
      .filter(s => !(db.ATT_SHARED_GROUPS as readonly string[]).includes(s.group || ''))
      .forEach(s => list.push({ key: `s:${s.id}`, label: s.name, students: [s], shared: false }));
    return list;
  }, [students]);

  const current = units.find(u => u.key === unitKey) || null;
  // tick forces a re-read of localStorage after each save
  void tick;
  const nextNumber = current ? db.getNextAttendanceNumber(centerId, current.key) : 1;
  const sessionNumber = parseInt(numberInput, 10) || nextNumber;

  const pickUnit = (key: string) => {
    setUnitKey(key);
    setAbsent([]);
    setNumberInput('');
  };

  const toggle = (id: string) =>
    setAbsent(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));

  const save = () => {
    if (!current) return;
    const present = current.students.filter(s => !absent.includes(s.id)).map(s => s.id);
    db.saveAttendance({
      centerId,
      unitKey: current.key,
      sessionNumber,
      date,
      presentStudentIds: present,
      absentStudentIds: absent,
    });
    setAbsent([]);
    setNumberInput('');
    bump();
  };

  const saveBase = (u: Unit) => {
    const v = parseInt(baseInputs[u.key] || '', 10);
    if (!v || v < 1) return;
    db.setAttendanceBase(centerId, u.key, v - 1); // "next session number" minus one = sessions already done
    setBaseInputs(prev => ({ ...prev, [u.key]: '' }));
    bump();
  };

  const collectUpTo = (u: Unit, upTo: number) => {
    if (!window.confirm(`تعليم كل حصص ${u.label} لحد حصة ${upTo} إنها اتحصّلت؟ (علامة متابعة بس، مفيش فلوس بتتحرك)`)) return;
    db.addAttendanceCollection({ centerId, unitKey: u.key, upToSession: upTo, date: getToday() });
    bump();
  };

  // Every unit with sessions that are not collected yet.
  const outstanding = units
    .map(u => ({ u, cycles: db.getAttendanceCycles(centerId, u.key).filter(c => !c.collected) }))
    .filter(x => x.cycles.length > 0);

  const recent = db.getAttendanceRecords(centerId).slice(-5).reverse();
  const nameOf = (key: string) => units.find(u => u.key === key)?.label || 'مجموعة';

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-gray-800">✅ حضور سريع</h2>
        <button onClick={() => setShowSetup(s => !s)} className="text-xs text-blue-600 font-bold">
          {showSetup ? 'إخفاء' : '⚙️ ضبط العدّادات'}
        </button>
      </div>

      {/* Starting counts */}
      {showSetup && (
        <div className="bg-gray-50 rounded-xl p-3 space-y-2">
          <p className="text-xs text-gray-500">اكتب رقم الحصة الجاية لكل عدّاد (مثلا لو النهارده الحصة 6 اكتب 6).</p>
          {units.map(u => (
            <div key={u.key} className="flex items-center gap-2 text-sm">
              <span className="flex-1 font-medium">{u.label}{u.shared ? ' (مجموعة)' : ''}</span>
              <span className="text-xs text-gray-400">الجاية: {db.getNextAttendanceNumber(centerId, u.key)}</span>
              <input
                type="number" min={1} inputMode="numeric"
                value={baseInputs[u.key] || ''}
                onChange={e => setBaseInputs(prev => ({ ...prev, [u.key]: e.target.value }))}
                className="w-16 p-2 border border-gray-200 rounded-lg text-center text-sm"
                placeholder="رقم"
              />
              <button onClick={() => saveBase(u)} className="bg-emerald-600 text-white px-3 py-2 rounded-lg text-xs font-bold active:scale-95">حفظ</button>
            </div>
          ))}
        </div>
      )}

      {/* Pick a counter unit */}
      <div className="flex flex-wrap gap-2">
        {units.map(u => (
          <button
            key={u.key}
            onClick={() => pickUnit(u.key)}
            className={`px-3 py-2 rounded-xl text-xs font-bold active:scale-95 ${unitKey === u.key ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600'}`}
          >
            {u.label} <span className="opacity-70">• الجاية {db.getNextAttendanceNumber(centerId, u.key)}</span>
          </button>
        ))}
      </div>

      {/* Tick tiles */}
      {current && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <label className="text-xs text-gray-500">رقم الحصة</label>
            <input
              type="number" min={1} inputMode="numeric"
              value={numberInput || String(nextNumber)}
              onChange={e => setNumberInput(e.target.value)}
              className="w-16 p-2 border border-gray-200 rounded-lg text-center text-sm font-bold"
            />
            <label className="text-xs text-gray-500 mr-2">التاريخ</label>
            <input
              type="date" value={date} max={getToday()}
              onChange={e => setDate(e.target.value)}
              className="flex-1 p-2 border border-gray-200 rounded-lg text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            {current.students.map(s => {
              const isAbsent = absent.includes(s.id);
              return (
                <button
                  key={s.id}
                  onClick={() => toggle(s.id)}
                  className={`p-3 rounded-xl text-sm font-bold text-center active:scale-95 transition-colors ${isAbsent ? 'bg-red-50 text-red-600 border border-red-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}`}
                >
                  <span className="block text-lg">{isAbsent ? '❌' : '✅'}</span>
                  {s.name}
                </button>
              );
            })}
          </div>

          <button
            onClick={save}
            disabled={current.students.length - absent.length <= 0}
            className="w-full bg-indigo-600 text-white py-4 rounded-xl font-bold disabled:opacity-50 active:scale-[0.98]"
          >
            حفظ حصة رقم {sessionNumber} ({current.students.length - absent.length} حاضر{absent.length > 0 ? ` / ${absent.length} غايب` : ''})
          </button>
        </div>
      )}

      {/* Outstanding cycles */}
      <div className="space-y-2">
        <h3 className="text-sm font-bold text-gray-700">💰 الدورات اللي لسه ما اتحصّلتش</h3>
        {outstanding.length === 0 ? (
          <p className="text-xs text-gray-400">مفيش حاجة معلّقة.</p>
        ) : (
          outstanding.map(({ u, cycles }) => (
            <div key={u.key} className="border border-red-200 bg-red-50/60 rounded-xl p-3 space-y-2">
              <p className="text-sm font-bold text-gray-800">{u.label}</p>
              {cycles.map(c => (
                <div key={c.cycleNumber} className="flex items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-bold text-red-700">
                      دورة {c.cycleNumber}: {c.uncollectedSessions} حصة غير محصّلة ({c.lastSession}/{c.cycleNumber * 8})
                    </p>
                    <p className="text-gray-600">
                      الإجمالي {formatCurrency(c.uncollectedGross)} • نصيبي {formatCurrency(c.uncollectedMyShare)}
                    </p>
                  </div>
                  <button
                    onClick={() => collectUpTo(u, c.lastSession)}
                    className="bg-emerald-600 text-white px-2.5 py-1.5 rounded-lg font-bold active:scale-95 whitespace-nowrap"
                  >
                    حصّلت لحد حصة {c.lastSession}
                  </button>
                </div>
              ))}
            </div>
          ))
        )}
      </div>

      {/* Recent sessions (undo) */}
      {recent.length > 0 && (
        <div className="space-y-1.5">
          <h3 className="text-sm font-bold text-gray-700">آخر الحصص</h3>
          {recent.map(r => (
            <div key={r.id} className="flex items-center justify-between text-xs bg-gray-50 rounded-lg px-3 py-2">
              <span>{nameOf(r.unitKey)} • حصة {r.sessionNumber} • {r.date} • {r.presentStudentIds.length} حاضر{r.absentStudentIds.length > 0 ? ` / ${r.absentStudentIds.length} غايب` : ''}</span>
              <button
                onClick={() => { if (window.confirm('مسح الحصة دي؟')) { db.deleteAttendance(r.id); bump(); } }}
                className="text-red-500 font-bold"
              >
                مسح
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
