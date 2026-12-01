'use client';

import { useState } from 'react';
import { formatCurrency, formatDate, getToday } from '@/lib/utils';
import Modal from '@/components/Modal';
import { useApp } from '@/contexts/AppContext';
import { getWalletIcon } from '@/lib/utils';
import * as db from '@/db/database';

export default function OwedPage() {
  const app = useApp();
  const [tick, setTick] = useState(0);
  const refresh = () => { setTick(t => t + 1); app.refreshData(); };
  const [showAdd, setShowAdd] = useState(false);
  const [entryFor, setEntryFor] = useState<{ id: string; kind: 'increase' | 'repay' } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  void tick;
  const people = db.getOwedLedger();
  const total = people.reduce((s, p) => s + db.owedBalance(p), 0);

  return (
    <div className="px-4 pt-6 pb-24 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-gray-800">💼 فلوس ليا</h1>
        <button onClick={() => setShowAdd(true)}
          className="bg-emerald-600 text-white px-4 py-2 rounded-xl text-sm font-medium active:scale-95">+ شخص</button>
      </div>

      <div className="bg-gray-900 text-white rounded-2xl p-4">
        <p className="text-xs text-gray-300">إجمالي فلوسك عند الناس</p>
        <p className="text-3xl font-extrabold mt-1">{formatCurrency(total)}</p>
      </div>
      <p className="text-[11px] text-gray-400">ده دفتر منفصل: مش بيدخل في الدخل. المحفظة بتتغير بس لو اخترتها في الحركة.</p>

      {people.length === 0 && (
        <div className="text-center py-10 text-gray-400"><p className="text-4xl mb-2">💼</p><p>لسه مفيش حد</p></div>
      )}

      {people.map(p => {
        const bal = db.owedBalance(p);
        const isOpen = openId === p.id;
        return (
          <div key={p.id} className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
            <div className="flex items-center justify-between" onClick={() => setOpenId(isOpen ? null : p.id)}>
              <div>
                <p className="text-base font-bold text-gray-800">{p.name}</p>
                <p className="text-xs text-gray-400">{p.entries.length} حركة</p>
              </div>
              <p className={`text-xl font-extrabold ${bal > 0 ? 'text-amber-600' : 'text-gray-400'}`}>{formatCurrency(bal)}</p>
            </div>
            <div className="grid grid-cols-2 gap-2 mt-3">
              <button onClick={() => setEntryFor({ id: p.id, kind: 'increase' })}
                className="py-2.5 rounded-xl text-sm font-bold bg-amber-50 text-amber-700 border border-amber-200 active:scale-95">➕ زوّد</button>
              <button onClick={() => setEntryFor({ id: p.id, kind: 'repay' })}
                className="py-2.5 rounded-xl text-sm font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 active:scale-95">💵 دفع جزء</button>
            </div>
            {isOpen && (
              <div className="mt-3 border-t border-gray-100 pt-2 space-y-1.5">
                {[...p.entries].reverse().map(e => (
                  <div key={e.id} className="flex items-center justify-between text-sm">
                    <div>
                      <span className={e.kind === 'increase' ? 'text-amber-700' : 'text-emerald-700'}>
                        {e.kind === 'increase' ? 'زيادة' : 'دفع'}
                      </span>
                      <span className="text-xs text-gray-400"> • {formatDate(e.date)}{e.walletId ? ` • ${e.kind === 'increase' ? 'من' : 'إلى'} ${app.wallets.find(w => w.id === e.walletId)?.name ?? 'محفظة'}` : ''}{e.note ? ` • ${e.note}` : ''}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">{e.kind === 'increase' ? '+' : '−'}{formatCurrency(e.amount)}</span>
                      <button onClick={() => { db.deleteOwedEntry(p.id, e.id); refresh(); }} className="text-xs text-red-500">{e.walletId ? 'حذف وإرجاع المحفظة' : 'حذف'}</button>
                    </div>
                  </div>
                ))}
                <button onClick={() => {
                  if (confirmDel !== p.id) { setConfirmDel(p.id); return; }
                  db.deleteOwedPerson(p.id); setConfirmDel(null); refresh();
                }} className={`w-full mt-2 py-2 rounded-lg text-xs font-bold ${confirmDel === p.id ? 'bg-red-600 text-white' : 'bg-red-50 text-red-600'}`}>
                  {confirmDel === p.id ? 'تأكيد حذف الشخص وكل حركاته (المحافظ ما بتتغيرش)' : '🗑️ حذف الشخص'}
                </button>
              </div>
            )}
          </div>
        );
      })}

      {showAdd && <AddPersonModal onClose={() => { setShowAdd(false); refresh(); }} />}
      {entryFor && <EntryModal personId={entryFor.id} kind={entryFor.kind} onClose={() => { setEntryFor(null); refresh(); }} />}
    </div>
  );
}

function AddPersonModal({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const save = () => {
    if (!name.trim()) return;
    db.addOwedPerson(name.trim(), parseFloat(amount) || 0, getToday());
    onClose();
  };
  return (
    <Modal isOpen={true} onClose={onClose} title="شخص جديد">
      <div className="space-y-4">
        <input type="text" value={name} onChange={e => setName(e.target.value)} placeholder="الاسم" autoFocus
          className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500" />
        <input type="number" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="المبلغ الحالي عنده (ج.م)"
          className="w-full p-3 border border-gray-200 rounded-xl text-lg font-bold text-center outline-none focus:ring-2 focus:ring-emerald-500" />
        <button onClick={save} disabled={!name.trim()}
          className="w-full bg-emerald-600 text-white py-4 rounded-xl font-bold disabled:opacity-50">حفظ</button>
      </div>
    </Modal>
  );
}

function EntryModal({ personId, kind, onClose }: { personId: string; kind: 'increase' | 'repay'; onClose: () => void }) {
  const person = db.getOwedLedger().find(p => p.id === personId);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getToday());
  const [note, setNote] = useState('');
  const [walletId, setWalletId] = useState('');
  const app = useApp();
  if (!person) return null;
  const bal = db.owedBalance(person);
  const amt = parseFloat(amount);
  const tooMuch = kind === 'repay' && amt > bal;
  const save = () => {
    if (!(amt > 0) || tooMuch) return;
    db.addOwedEntry(personId, kind, amt, date || getToday(), note.trim(), walletId || undefined);
    app.refreshData();
    onClose();
  };
  return (
    <Modal isOpen={true} onClose={onClose} title={`${kind === 'increase' ? 'زوّد' : 'دفع جزء'} — ${person.name}`}>
      <div className="space-y-4">
        <p className="text-sm text-gray-500">الرصيد الحالي: <b>{formatCurrency(bal)}</b></p>
        <input type="number" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="المبلغ" autoFocus
          className="w-full text-3xl font-bold text-center p-4 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
        {tooMuch && <p className="text-xs text-red-600">المبلغ أكبر من الرصيد.</p>}
        {amt > 0 && !tooMuch && (
          <p className="text-sm text-gray-600">الرصيد بعد الحركة: <b>{formatCurrency(kind === 'increase' ? bal + amt : bal - amt)}</b></p>
        )}
        <div>
          <p className="text-sm font-medium text-gray-700 mb-1">{kind === 'increase' ? 'الفلوس خرجت من محفظة' : 'الفلوس دخلت على محفظة'}</p>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setWalletId('')}
              className={`p-3 rounded-xl text-center text-xs font-medium ${walletId === '' ? 'bg-gray-700 text-white' : 'bg-gray-100 text-gray-600'}`}>بدون محفظة</button>
            {app.wallets.map(w => (
              <button key={w.id} onClick={() => setWalletId(w.id)}
                className={`p-3 rounded-xl text-center text-xs font-medium ${walletId === w.id ? 'bg-emerald-500 text-white' : 'bg-gray-100 text-gray-600'}`}>
                <span className="text-base block">{getWalletIcon(w.type)}</span>{w.name}
              </button>
            ))}
          </div>
          {walletId && amt > 0 && (() => {
            const w = app.wallets.find(x => x.id === walletId);
            if (!w) return null;
            const after = w.balance + (kind === 'increase' ? -amt : amt);
            return <p className={`text-xs mt-1 ${after < 0 ? 'text-red-600' : 'text-gray-500'}`}>رصيد {w.name} بعد الحركة: {formatCurrency(after)}</p>;
          })()}
          <p className="text-[11px] text-gray-400 mt-1">مش بيتحسب دخل ولا مصروف، بيغيّر رصيد المحفظة بس.</p>
        </div>
        <input type="date" value={date} max={getToday()} onChange={e => setDate(e.target.value)}
          className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none" />
        <input type="text" value={note} onChange={e => setNote(e.target.value)} placeholder="ملاحظة (اختياري)"
          className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none" />
        <button onClick={save} disabled={!(amt > 0) || tooMuch}
          className="w-full bg-emerald-600 text-white py-4 rounded-xl font-bold disabled:opacity-50">حفظ</button>
      </div>
    </Modal>
  );
}
