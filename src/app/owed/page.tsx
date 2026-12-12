'use client';

import { useState } from 'react';
import { formatCurrency, formatDate, getToday, getWalletIcon } from '@/lib/utils';
import Modal from '@/components/Modal';
import { useApp } from '@/contexts/AppContext';
import * as db from '@/db/database';

export default function OwedPage() {
  const app = useApp();
  const [tick, setTick] = useState(0);
  const refresh = () => { setTick(t => t + 1); app.refreshData(); };
  void tick;

  const owed = db.getOwedLedger();
  const debts = db.getDebtsLedger();
  const held = db.getHeldLedger();

  const totalOwed = owed.reduce((s, p) => s + db.owedBalance(p), 0);
  const totalDebt = debts.reduce((s, p) => s + db.debtBalance(p), 0);
  const totalHeld = held.reduce((s, p) => s + db.heldBalance(p), 0);
  const net = totalOwed - totalDebt - totalHeld;

  return (
    <div className="px-4 pt-6 pb-24 space-y-4">
      <h1 className="text-xl font-bold text-gray-800">💼 الفلوس مع الناس</h1>

      {/* Totals above the three lists */}
      <div className="bg-gray-900 text-white rounded-2xl p-4">
        <div className="grid grid-cols-3 gap-2 text-center">
          <div>
            <p className="text-[11px] text-gray-300">ليا عند ناس</p>
            <p className="text-base font-extrabold text-amber-300 mt-0.5">{formatCurrency(totalOwed)}</p>
          </div>
          <div>
            <p className="text-[11px] text-gray-300">عليّا لناس</p>
            <p className="text-base font-extrabold text-red-300 mt-0.5">{formatCurrency(totalDebt)}</p>
          </div>
          <div>
            <p className="text-[11px] text-gray-300">ماسكها لناس</p>
            <p className="text-base font-extrabold text-purple-300 mt-0.5">{formatCurrency(totalHeld)}</p>
          </div>
        </div>
        <div className="border-t border-white/10 mt-3 pt-3 flex items-center justify-between">
          <div>
            <p className="text-sm font-bold">الصافي من القوايم دي</p>
            <p className="text-[10px] text-gray-400">ليا − عليّا − ماسكها — مش كاش في إيدك</p>
          </div>
          <p className={`text-2xl font-extrabold ${net >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{formatCurrency(net)}</p>
        </div>
      </div>
      <p className="text-[11px] text-gray-400">تلات دفاتر منفصلة: مش بتدخل في الدخل. المحفظة بتتغير بس لما تختارها في الحركة.</p>

      <OwedSection people={owed} onChange={refresh} />
      <DebtsSection people={debts} onChange={refresh} />
      <HeldSection people={held} onChange={refresh} />
    </div>
  );
}

function SectionTitle({ emoji, title, hint, tone, onAdd }: {
  emoji: string; title: string; hint: string; tone: string; onAdd: () => void;
}) {
  return (
    <div className="flex items-start justify-between pt-2">
      <div>
        <p className={`text-sm font-bold ${tone}`}>{emoji} {title}</p>
        <p className="text-[11px] text-gray-400 mt-0.5">{hint}</p>
      </div>
      <button onClick={onAdd}
        className="bg-emerald-600 text-white px-3 py-1.5 rounded-xl text-xs font-medium active:scale-95 shrink-0">+ شخص</button>
    </div>
  );
}

function EmptyState({ emoji, text }: { emoji: string; text: string }) {
  return (
    <div className="text-center py-6 text-gray-400 bg-white rounded-xl border border-gray-100">
      <p className="text-2xl mb-1">{emoji}</p>
      <p className="text-xs">{text}</p>
    </div>
  );
}

// ==================== «ليا عند ناس» — كما هو ====================

function OwedSection({ people, onChange }: { people: db.OwedPerson[]; onChange: () => void }) {
  const app = useApp();
  const [showAdd, setShowAdd] = useState(false);
  const [entryFor, setEntryFor] = useState<{ id: string; kind: 'increase' | 'repay' } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      <SectionTitle emoji="💼" title="ليا عند ناس" hint="فلوس ناس عندك — مش بتدخل في الدخل" tone="text-amber-800" onAdd={() => setShowAdd(true)} />

      {people.length === 0 && <EmptyState emoji="💼" text="لسه مفيش حد" />}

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
                      <button onClick={() => { db.deleteOwedEntry(p.id, e.id); onChange(); }} className="text-xs text-red-500">{e.walletId ? 'حذف وإرجاع المحفظة' : 'حذف'}</button>
                    </div>
                  </div>
                ))}
                <button onClick={() => {
                  if (confirmDel !== p.id) { setConfirmDel(p.id); return; }
                  db.deleteOwedPerson(p.id); setConfirmDel(null); onChange();
                }} className={`w-full mt-2 py-2 rounded-lg text-xs font-bold ${confirmDel === p.id ? 'bg-red-600 text-white' : 'bg-red-50 text-red-600'}`}>
                  {confirmDel === p.id ? 'تأكيد حذف الشخص وكل حركاته (المحافظ ما بتتغيرش)' : '🗑️ حذف الشخص'}
                </button>
              </div>
            )}
          </div>
        );
      })}

      {showAdd && <AddPersonModal title="شخص جديد" amountLabel="المبلغ الحالي عنده (ج.م)" onClose={() => { setShowAdd(false); onChange(); }}
        onSave={(name, amount) => db.addOwedPerson(name, amount, getToday())} />}
      {entryFor && <EntryModal personId={entryFor.id} kind={entryFor.kind} onClose={() => { setEntryFor(null); onChange(); }} />}
    </div>
  );
}

// ==================== «عليّا لناس» — فلوس أنا مديون بيها ====================

function DebtsSection({ people, onChange }: { people: db.DebtPerson[]; onChange: () => void }) {
  const app = useApp();
  const [showAdd, setShowAdd] = useState(false);
  const [entryFor, setEntryFor] = useState<{ id: string; kind: 'increase' | 'pay' } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      <SectionTitle emoji="📉" title="عليّا لناس" hint="فلوس أنت مديون بيها — السداد بيتسجل مصروف على المحفظة" tone="text-red-700" onAdd={() => setShowAdd(true)} />

      {people.length === 0 && <EmptyState emoji="📉" text="مفيش حد مديون ليه" />}

      {people.map(p => {
        const bal = db.debtBalance(p);
        const isOpen = openId === p.id;
        return (
          <div key={p.id} className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
            <div className="flex items-center justify-between" onClick={() => setOpenId(isOpen ? null : p.id)}>
              <div>
                <p className="text-base font-bold text-gray-800">{p.name}</p>
                <p className="text-xs text-gray-400">{p.entries.length} حركة</p>
              </div>
              <div className="text-left">
                <p className={`text-xl font-extrabold ${bal > 0 ? 'text-red-600' : 'text-gray-400'}`}>{formatCurrency(bal)}</p>
                <p className="text-[10px] text-gray-400">{bal > 0 ? 'لسه عليّا' : 'خلصت'}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 mt-3">
              <button onClick={() => setEntryFor({ id: p.id, kind: 'increase' })}
                className="py-2.5 rounded-xl text-sm font-bold bg-red-50 text-red-700 border border-red-200 active:scale-95">➕ التزام جديد</button>
              <button onClick={() => setEntryFor({ id: p.id, kind: 'pay' })} disabled={bal <= 0}
                className="py-2.5 rounded-xl text-sm font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 active:scale-95 disabled:opacity-40">💵 سداد جزء</button>
            </div>
            {isOpen && (
              <div className="mt-3 border-t border-gray-100 pt-2 space-y-1.5">
                {[...p.entries].reverse().map(e => (
                  <div key={e.id} className="flex items-center justify-between text-sm">
                    <div>
                      <span className={e.kind === 'increase' ? 'text-red-700' : 'text-emerald-700'}>
                        {e.kind === 'increase' ? 'التزام' : 'سداد'}
                      </span>
                      <span className="text-xs text-gray-400"> • {formatDate(e.date)}{e.walletId ? ` • من ${app.wallets.find(w => w.id === e.walletId)?.name ?? 'محفظة'}` : ''}{e.note ? ` • ${e.note}` : ''}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">{e.kind === 'increase' ? '+' : '−'}{formatCurrency(e.amount)}</span>
                      <button onClick={() => { db.deleteDebtEntry(p.id, e.id); onChange(); }} className="text-xs text-red-500">{e.transactionId ? 'حذف وإرجاع المحفظة' : 'حذف'}</button>
                    </div>
                  </div>
                ))}
                <button onClick={() => {
                  if (confirmDel !== p.id) { setConfirmDel(p.id); return; }
                  db.deleteDebtPerson(p.id); setConfirmDel(null); onChange();
                }} className={`w-full mt-2 py-2 rounded-lg text-xs font-bold ${confirmDel === p.id ? 'bg-red-600 text-white' : 'bg-red-50 text-red-600'}`}>
                  {confirmDel === p.id ? 'تأكيد حذف الشخص وكل حركاته (السدادات هتترجع للمحفظة)' : '🗑️ حذف الشخص'}
                </button>
              </div>
            )}
          </div>
        );
      })}

      {showAdd && <AddPersonModal title="شخص مديون ليه" amountLabel="المبلغ اللي عليّا ليه (ج.م)" onClose={() => { setShowAdd(false); onChange(); }}
        onSave={(name, amount) => db.addDebtPerson(name, amount, getToday())} />}
      {entryFor && <DebtEntryModal personId={entryFor.id} kind={entryFor.kind} onClose={() => { setEntryFor(null); onChange(); }} />}
    </div>
  );
}

// ==================== «ماسكها لناس» — أمانة ====================

function HeldSection({ people, onChange }: { people: db.HeldPerson[]; onChange: () => void }) {
  const app = useApp();
  const [showAdd, setShowAdd] = useState(false);
  const [entryFor, setEntryFor] = useState<{ id: string; kind: 'receive' | 'return' } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      <SectionTitle emoji="🤝" title="ماسكها لناس" hint="أمانة مش بتاعتك — الإرجاع بيتسجل تحويل، مش مصروف" tone="text-purple-700" onAdd={() => setShowAdd(true)} />

      {people.length === 0 && <EmptyState emoji="🤝" text="مفيش أمانة ماسكها لحد" />}

      {people.map(p => {
        const bal = db.heldBalance(p);
        const isOpen = openId === p.id;
        return (
          <div key={p.id} className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
            <div className="flex items-center justify-between" onClick={() => setOpenId(isOpen ? null : p.id)}>
              <div>
                <p className="text-base font-bold text-gray-800">{p.name}</p>
                <p className="text-xs text-gray-400">{p.entries.length} حركة</p>
              </div>
              <div className="text-left">
                <p className={`text-xl font-extrabold ${bal > 0 ? 'text-purple-600' : 'text-gray-400'}`}>{formatCurrency(bal)}</p>
                <p className="text-[10px] text-gray-400">{bal > 0 ? 'ماسكها' : 'رجّعتها'}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 mt-3">
              <button onClick={() => setEntryFor({ id: p.id, kind: 'receive' })}
                className="py-2.5 rounded-xl text-sm font-bold bg-purple-50 text-purple-700 border border-purple-200 active:scale-95">➕ استلمت</button>
              <button onClick={() => setEntryFor({ id: p.id, kind: 'return' })} disabled={bal <= 0}
                className="py-2.5 rounded-xl text-sm font-bold bg-blue-50 text-blue-700 border border-blue-200 active:scale-95 disabled:opacity-40">↩️ رجّعت</button>
            </div>
            {isOpen && (
              <div className="mt-3 border-t border-gray-100 pt-2 space-y-1.5">
                {[...p.entries].reverse().map(e => (
                  <div key={e.id} className="flex items-center justify-between text-sm">
                    <div>
                      <span className={e.kind === 'receive' ? 'text-purple-700' : 'text-blue-700'}>
                        {e.kind === 'receive' ? 'استلام' : 'إرجاع'}
                      </span>
                      <span className="text-xs text-gray-400"> • {formatDate(e.date)}{e.walletId ? ` • ${e.kind === 'receive' ? 'إلى' : 'من'} ${app.wallets.find(w => w.id === e.walletId)?.name ?? 'محفظة'}` : ''}{e.note ? ` • ${e.note}` : ''}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">{e.kind === 'receive' ? '+' : '−'}{formatCurrency(e.amount)}</span>
                      <button onClick={() => { db.deleteHeldEntry(p.id, e.id); onChange(); }} className="text-xs text-red-500">{e.walletId ? 'حذف وإرجاع المحفظة' : 'حذف'}</button>
                    </div>
                  </div>
                ))}
                <button onClick={() => {
                  if (confirmDel !== p.id) { setConfirmDel(p.id); return; }
                  db.deleteHeldPerson(p.id); setConfirmDel(null); onChange();
                }} className={`w-full mt-2 py-2 rounded-lg text-xs font-bold ${confirmDel === p.id ? 'bg-red-600 text-white' : 'bg-red-50 text-red-600'}`}>
                  {confirmDel === p.id ? 'تأكيد حذف الشخص وكل حركاته (أثر المحفظة هيرجع)' : '🗑️ حذف الشخص'}
                </button>
              </div>
            )}
          </div>
        );
      })}

      {showAdd && <AddPersonModal title="شخص ماسكله أمانة" amountLabel="المبلغ اللي ماسكه (ج.م)" withWallet onClose={() => { setShowAdd(false); onChange(); }}
        onSave={(name, amount, walletId) => db.addHeldPerson(name, amount, getToday(), walletId)} />}
      {entryFor && <HeldEntryModal personId={entryFor.id} kind={entryFor.kind} onClose={() => { setEntryFor(null); onChange(); }} />}
    </div>
  );
}

// ==================== Modals ====================

function WalletPicker({ walletId, onPick, label }: { walletId: string; onPick: (id: string) => void; label: string }) {
  const app = useApp();
  return (
    <div>
      <p className="text-sm font-medium text-gray-700 mb-1">{label}</p>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => onPick('')}
          className={`p-3 rounded-xl text-center text-xs font-medium ${walletId === '' ? 'bg-gray-700 text-white' : 'bg-gray-100 text-gray-600'}`}>بدون محفظة</button>
        {app.wallets.map(w => (
          <button key={w.id} onClick={() => onPick(w.id)}
            className={`p-3 rounded-xl text-center text-xs font-medium ${walletId === w.id ? 'bg-emerald-500 text-white' : 'bg-gray-100 text-gray-600'}`}>
            <span className="text-base block">{getWalletIcon(w.type)}</span>{w.name}
          </button>
        ))}
      </div>
    </div>
  );
}

function AddPersonModal({ title, amountLabel, onSave, onClose, withWallet }: {
  title: string; amountLabel: string; onSave: (name: string, amount: number, walletId?: string) => void; onClose: () => void; withWallet?: boolean;
}) {
  const app = useApp();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [walletId, setWalletId] = useState(app.wallets[0]?.id || '');
  const save = () => {
    if (!name.trim()) return;
    onSave(name.trim(), parseFloat(amount) || 0, withWallet ? walletId : undefined);
    onClose();
  };
  return (
    <Modal isOpen={true} onClose={onClose} title={title}>
      <div className="space-y-4">
        <input type="text" value={name} onChange={e => setName(e.target.value)} placeholder="الاسم" autoFocus
          className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500" />
        <input type="number" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder={amountLabel}
          className="w-full p-3 border border-gray-200 rounded-xl text-lg font-bold text-center outline-none focus:ring-2 focus:ring-emerald-500" />
        {withWallet && <WalletPicker walletId={walletId} onPick={setWalletId} label="الفلوس داخلة على محفظة" />}
        <button onClick={save} disabled={!name.trim()}
          className="w-full bg-emerald-600 text-white py-4 rounded-xl font-bold disabled:opacity-50">حفظ</button>
      </div>
    </Modal>
  );
}

/** «ليا عند ناس»: زوّد أو دفع جزء — المحفظة اختيارية وبتتغير بس. */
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
        <WalletPicker walletId={walletId} onPick={setWalletId}
          label={kind === 'increase' ? 'الفلوس خرجت من محفظة' : 'الفلوس دخلت على محفظة'} />
        {walletId && amt > 0 && (() => {
          const w = app.wallets.find(x => x.id === walletId);
          if (!w) return null;
          const after = w.balance + (kind === 'increase' ? -amt : amt);
          return <p className={`text-xs mt-1 ${after < 0 ? 'text-red-600' : 'text-gray-500'}`}>رصيد {w.name} بعد الحركة: {formatCurrency(after)}</p>;
        })()}
        <p className="text-[11px] text-gray-400 mt-1">مش بيتحسب دخل ولا مصروف، بيغيّر رصيد المحفظة بس.</p>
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

/** «عليّا لناس»: التزام جديد من غير محفظة، أو سداد بيتسجل مصروف على المحفظة. */
function DebtEntryModal({ personId, kind, onClose }: { personId: string; kind: 'increase' | 'pay'; onClose: () => void }) {
  const app = useApp();
  const person = db.getDebtsLedger().find(p => p.id === personId);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getToday());
  const [note, setNote] = useState('');
  const [walletId, setWalletId] = useState(app.wallets[0]?.id || '');
  if (!person) return null;
  const bal = db.debtBalance(person);
  const amt = parseFloat(amount);
  const tooMuch = kind === 'pay' && amt > bal;
  const noWallet = kind === 'pay' && !walletId;
  const save = () => {
    if (!(amt > 0) || tooMuch || noWallet) return;
    db.addDebtEntry(personId, kind, amt, date || getToday(), note.trim(), kind === 'pay' ? walletId : undefined);
    app.refreshData();
    onClose();
  };
  return (
    <Modal isOpen={true} onClose={onClose} title={`${kind === 'increase' ? 'التزام جديد' : 'سداد جزء'} — ${person.name}`}>
      <div className="space-y-4">
        <p className="text-sm text-gray-500">لسه عليّا: <b>{formatCurrency(bal)}</b></p>
        <input type="number" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="المبلغ" autoFocus
          className="w-full text-3xl font-bold text-center p-4 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
        {tooMuch && <p className="text-xs text-red-600">المبلغ أكبر من اللي عليّا.</p>}
        {amt > 0 && !tooMuch && (
          <p className="text-sm text-gray-600">الباقي بعد الحركة: <b>{formatCurrency(kind === 'increase' ? bal + amt : bal - amt)}</b></p>
        )}
        {kind === 'pay' ? (
          <>
            <div>
              <p className="text-sm font-medium text-gray-700 mb-1">الفلوس هتخرج من محفظة</p>
              <div className="grid grid-cols-3 gap-2">
                {app.wallets.map(w => (
                  <button key={w.id} onClick={() => setWalletId(w.id)}
                    className={`p-3 rounded-xl text-center text-xs font-medium ${walletId === w.id ? 'bg-emerald-500 text-white' : 'bg-gray-100 text-gray-600'}`}>
                    <span className="text-base block">{getWalletIcon(w.type)}</span>{w.name}
                  </button>
                ))}
              </div>
              {amt > 0 && (() => {
                const w = app.wallets.find(x => x.id === walletId);
                if (!w) return null;
                const after = w.balance - amt;
                return <p className={`text-xs mt-1 ${after < 0 ? 'text-red-600' : 'text-gray-500'}`}>رصيد {w.name} بعد السداد: {formatCurrency(after)}</p>;
              })()}
            </div>
            <p className="text-[11px] text-gray-500">السداد بيتسجل مصروف «سداد دين» على المحفظة، وبيتحسب في مصاريف الشهر.</p>
          </>
        ) : (
          <p className="text-[11px] text-gray-500">الالتزام لوحده مش بيغيّر أي محفظة.</p>
        )}
        <input type="date" value={date} max={getToday()} onChange={e => setDate(e.target.value)}
          className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none" />
        <input type="text" value={note} onChange={e => setNote(e.target.value)} placeholder="ملاحظة (اختياري)"
          className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none" />
        <button onClick={save} disabled={!(amt > 0) || tooMuch || noWallet}
          className="w-full bg-emerald-600 text-white py-4 rounded-xl font-bold disabled:opacity-50">حفظ</button>
      </div>
    </Modal>
  );
}

/** «ماسكها لناس»: استلام بيدخل المحفظة من غير دخل، وإرجاع بيمشي تحويل مش مصروف. */
function HeldEntryModal({ personId, kind, onClose }: { personId: string; kind: 'receive' | 'return'; onClose: () => void }) {
  const app = useApp();
  const person = db.getHeldLedger().find(p => p.id === personId);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getToday());
  const [note, setNote] = useState('');
  const [walletId, setWalletId] = useState(app.wallets[0]?.id || '');
  if (!person) return null;
  const bal = db.heldBalance(person);
  const amt = parseFloat(amount);
  const tooMuch = kind === 'return' && amt > bal;
  const save = () => {
    if (!(amt > 0) || tooMuch) return;
    db.addHeldEntry(personId, kind, amt, date || getToday(), note.trim(), walletId || undefined);
    app.refreshData();
    onClose();
  };
  return (
    <Modal isOpen={true} onClose={onClose} title={`${kind === 'receive' ? 'استلمت' : 'رجّعت'} — ${person.name}`}>
      <div className="space-y-4">
        <p className="text-sm text-gray-500">ماسكها دلوقتي: <b>{formatCurrency(bal)}</b></p>
        <input type="number" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="المبلغ" autoFocus
          className="w-full text-3xl font-bold text-center p-4 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
        {tooMuch && <p className="text-xs text-red-600">المبلغ أكبر من اللي ماسكه.</p>}
        {amt > 0 && !tooMuch && (
          <p className="text-sm text-gray-600">الباقي بعد الحركة: <b>{formatCurrency(kind === 'receive' ? bal + amt : bal - amt)}</b></p>
        )}
        <WalletPicker walletId={walletId} onPick={setWalletId}
          label={kind === 'receive' ? 'الفلوس دخلت على محفظة' : 'الفلوس خرجت من محفظة'} />
        {walletId && amt > 0 && (() => {
          const w = app.wallets.find(x => x.id === walletId);
          if (!w) return null;
          const after = w.balance + (kind === 'receive' ? amt : -amt);
          return <p className={`text-xs mt-1 ${after < 0 ? 'text-red-600' : 'text-gray-500'}`}>رصيد {w.name} بعد الحركة: {formatCurrency(after)}</p>;
        })()}
        <p className="text-[11px] text-gray-500">
          {kind === 'receive'
            ? 'الاستلام بيدخل المحفظة بس، مش دخل.'
            : 'الإرجاع بيتسجل تحويل على المحفظة، مش مصروف — مش بيدخل في مصاريف الشهر.'}
        </p>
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
