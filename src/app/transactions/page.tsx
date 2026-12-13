'use client';

import { useState, useMemo, useEffect } from 'react';
import { useApp } from '@/contexts/AppContext';
import { formatCurrency, formatDate, getToday, getMonthName, getWalletIcon, currentMonthKey, monthKeyOfDate, monthKeyLabel } from '@/lib/utils';
import Modal from '@/components/Modal';
import MonthNav from '@/components/MonthNav';
import LedgerRowModal from '@/components/LedgerRowModal';
import { isLedgerRow } from '@/db/database';
import type { Transaction } from '@/db/types';

export default function TransactionsPage() {
  const app = useApp();
  const [filter, setFilter] = useState<'all' | 'income' | 'expense' | 'transfer' | 'moves'>('all');
  const [showIncomeModal, setShowIncomeModal] = useState(false);
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [showFab, setShowFab] = useState(false);
  const [editTxnId, setEditTxnId] = useState<string | null>(null);
  const [infoTxnId, setInfoTxnId] = useState<string | null>(null);
  const [monthKey, setMonthKey] = useState<string>('');
  useEffect(() => { setMonthKey(currentMonthKey()); }, []);

  const monthTransactions = useMemo(() => {
    if (!monthKey) return [];
    return app.transactions
      .filter(t => monthKey === 'all' || monthKeyOfDate(t.date) === monthKey)
      .sort((a, b) => {
        const dateDiff = new Date(b.date).getTime() - new Date(a.date).getTime();
        if (dateDiff !== 0) return dateDiff;
        const bCreated = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        const aCreated = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        return bCreated - aCreated;
      });
  }, [app.transactions, monthKey]);

  // الدخل والمصاريف والصافي لكل شهر (لجدول "كل الشهور")
  const perMonth = useMemo(() => {
    const map: Record<string, { income: number; expenses: number }> = {};
    app.transactions.forEach(t => {
      const k = monthKeyOfDate(t.date);
      if (!k) return;
      if (!map[k]) map[k] = { income: 0, expenses: 0 };
      if (t.type === 'income' && t.countsAsIncome !== false) map[k].income += t.amount;
      if (t.type === 'expense') map[k].expenses += t.amount;
    });
    return Object.entries(map).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [app.transactions]);

  // «حركات المحفظة»: money that moved a wallet without being income or an expense.
  const isMoneyMove = (t: Transaction) => isLedgerRow(t) || (t.type === 'transfer' && !t.targetWalletId);
  const filtered = filter === 'all'
    ? monthTransactions
    : monthTransactions.filter(t => {
      if (filter === 'income') return t.type === 'income' && t.countsAsIncome !== false;
      if (filter === 'expense') return t.type === 'expense';
      if (filter === 'transfer') return t.type === 'transfer' && !!t.targetWalletId;
      return isMoneyMove(t);
    });

  // Money that reached the wallets this month without being income (book, repayments, amanah).
  const movedIn = monthTransactions
    .filter(t => isLedgerRow(t) && t.type === 'income')
    .reduce((s, t) => s + t.amount, 0);

  const income = monthTransactions.filter(t => t.type === 'income' && t.countsAsIncome !== false).reduce((s, t) => s + t.amount, 0);
  const expenses = monthTransactions.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const net = income - expenses;

  // Expense breakdown
  const expenseBreakdown = useMemo(() => {
    const breakdown: { category: string; amount: number; icon: string }[] = [];
    const catMap: Record<string, number> = {};
    monthTransactions.filter(t => t.type === 'expense').forEach(t => {
      const cat = t.category || 'أخرى';
      catMap[cat] = (catMap[cat] || 0) + t.amount;
    });
    Object.entries(catMap).sort((a, b) => b[1] - a[1]).forEach(([cat, amount]) => {
      const catObj = app.expenseCategories.find(c => c.nameAr === cat);
      breakdown.push({ category: cat, amount, icon: catObj?.icon || '📦' });
    });
    return breakdown;
  }, [monthTransactions, app.expenseCategories]);

  // Group by date
  const groupedByDate = useMemo(() => {
    const groups: Record<string, typeof filtered> = {};
    filtered.forEach(t => {
      const dateKey = t.date;
      if (!groups[dateKey]) groups[dateKey] = [];
      groups[dateKey].push(t);
    });
    return Object.entries(groups).sort((a, b) => new Date(b[0]).getTime() - new Date(a[0]).getTime());
  }, [filtered]);

  const infoTxn = infoTxnId ? app.transactions.find(t => t.id === infoTxnId) || null : null;

  const handleDelete = (id: string) => {
    if (confirm('هل أنت متأكد من حذف هذه المعاملة؟')) {
      app.deleteTransaction(id);
    }
  };

  return (
    <div className="px-4 pt-6 pb-24 space-y-4">
      <h1 className="text-xl font-bold text-gray-800">💸 المعاملات</h1>

      <MonthNav monthKey={monthKey || currentMonthKey()} onChange={setMonthKey} />

      {/* Monthly Overview */}
      <div className="grid grid-cols-3 gap-2">
        <div className="bg-green-50 rounded-xl p-3 text-center border border-green-100">
          <p className="text-xs text-green-700 mb-1">الدخل</p>
          <p className="text-sm font-bold text-green-700">{formatCurrency(income)}</p>
        </div>
        <div className="bg-red-50 rounded-xl p-3 text-center border border-red-100">
          <p className="text-xs text-red-700 mb-1">المصاريف</p>
          <p className="text-sm font-bold text-red-700">{formatCurrency(expenses)}</p>
        </div>
        <div className={`rounded-xl p-3 text-center border ${net >= 0 ? 'bg-emerald-50 border-emerald-100' : 'bg-red-50 border-red-100'}`}>
          <p className={`text-xs mb-1 ${net >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>الصافي</p>
          <p className={`text-sm font-bold ${net >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>{formatCurrency(net)}</p>
        </div>
      </div>

      {movedIn > 0 && (
        <p className="text-[11px] text-gray-500 text-center -mt-1">
          فيه {formatCurrency(movedIn)} دخلت المحافظ الشهر ده ومش محسوبة دخل — باينة تحت في «حركات المحفظة».
        </p>
      )}

      {monthKey === 'all' && (
        <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100 space-y-2">
          <h3 className="text-sm font-bold text-gray-700">الدخل والمصاريف لكل شهر</h3>
          {perMonth.map(([k, v]) => (
            <button
              key={k}
              onClick={() => setMonthKey(k)}
              className="w-full flex items-center justify-between text-xs bg-gray-50 rounded-lg px-3 py-2 active:scale-[0.99]"
            >
              <span className="font-bold text-gray-700">{monthKeyLabel(k)}</span>
              <span className="text-green-600 font-bold">+{formatCurrency(v.income)}</span>
              <span className="text-red-600 font-bold">-{formatCurrency(v.expenses)}</span>
            </button>
          ))}
        </div>
      )}

      {/* Expense Breakdown */}
      {expenseBreakdown.length > 0 && (
        <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
          <h3 className="text-sm font-medium text-gray-500 mb-3">تفاصيل المصاريف</h3>
          <div className="space-y-2">
            {expenseBreakdown.map(item => (
              <div key={item.category} className="flex items-center gap-3">
                <span className="text-lg w-6">{item.icon}</span>
                <div className="flex-1">
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-gray-700">{item.category}</span>
                    <span className="font-medium text-gray-800">{formatCurrency(item.amount)}</span>
                  </div>
                  <div className="w-full bg-gray-100 rounded-full h-1.5">
                    <div className="bg-red-400 h-1.5 rounded-full" style={{ width: `${expenses > 0 ? (item.amount / expenses) * 100 : 0}%` }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { v: 'all' as const, l: 'الكل' },
          { v: 'income' as const, l: 'دخل' },
          { v: 'expense' as const, l: 'مصاريف' },
          { v: 'transfer' as const, l: 'تحويلات' },
          { v: 'moves' as const, l: 'حركات المحفظة' },
        ].map(f => (
          <button key={f.v} onClick={() => setFilter(f.v)}
            className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${filter === f.v ? 'bg-emerald-500 text-white' : 'bg-white text-gray-600 border border-gray-200'}`}>
            {f.l}
          </button>
        ))}
      </div>

      {filter === 'moves' && (
        <p className="text-[11px] text-gray-500 leading-relaxed">
          فلوس دخلت أو خرجت من المحافظ بس مش دخل ولا مصروف — عشان تعرف الرصيد اتغيّر من إيه.
        </p>
      )}

      {/* Transactions List */}
      {groupedByDate.length === 0 ? (
        <div className="text-center py-12 text-gray-400">
          <p className="text-4xl mb-2">💸</p>
          <p>لا توجد معاملات في الفترة دي</p>
        </div>
      ) : (
        groupedByDate.map(([date, txns]) => (
          <div key={date}>
            <p className="text-xs font-medium text-gray-400 mb-1 px-1">{formatDate(date)}</p>
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 divide-y divide-gray-50">
              {txns.map(txn => {
                const wallet = app.wallets.find(w => w.id === txn.walletId);
                const targetWallet = txn.targetWalletId ? app.wallets.find(w => w.id === txn.targetWalletId) : null;
                const moneyOut = txn.type === 'transfer' && !txn.targetWalletId;
                const ledger = isLedgerRow(txn);
                return (
                  <div key={txn.id} className="flex items-center justify-between p-3 cursor-pointer active:bg-gray-50"
                    onClick={() => (ledger ? setInfoTxnId(txn.id) : setEditTxnId(txn.id))}>
                    <div className="flex items-center gap-3 flex-1">
                      <span className="text-lg">{txn.type === 'income' ? '⬇️' : txn.type === 'expense' ? '⬆️' : '🔄'}</span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-sm font-medium text-gray-800 truncate">{txn.description}</p>
                          {txn.countsAsIncome === false && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 font-bold shrink-0">مش دخل</span>
                          )}
                          {moneyOut && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 font-bold shrink-0">مش مصروف</span>
                          )}
                        </div>
                        <p className="text-xs text-gray-400">
                          {txn.type === 'transfer' && targetWallet
                            ? `${wallet?.name} ← ${targetWallet.name}`
                            : wallet?.name}
                          {txn.category && ` • ${txn.category}`}
                        </p>
                      </div>
                    </div>
                    <span className={`text-sm font-bold ${txn.type === 'income' ? 'text-green-600' : txn.type === 'expense' ? 'text-red-600' : 'text-blue-600'}`}>
                      {txn.type === 'expense' || moneyOut ? '-' : txn.type === 'income' ? '+' : ''}{formatCurrency(txn.amount)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ))
      )}

      {/* FAB */}
      <div className="fixed bottom-20 left-4 z-50">
        {showFab && (
          <div className="mb-3 space-y-2 animate-slide-up">
            <button onClick={() => { setShowIncomeModal(true); setShowFab(false); }}
              className="w-full bg-green-500 text-white px-4 py-2.5 rounded-xl text-sm font-medium shadow-lg flex items-center gap-2">
              ➕ إضافة دخل
            </button>
            <button onClick={() => { setShowExpenseModal(true); setShowFab(false); }}
              className="w-full bg-red-500 text-white px-4 py-2.5 rounded-xl text-sm font-medium shadow-lg flex items-center gap-2">
              ➖ إضافة مصروف
            </button>
            <button onClick={() => { setShowTransferModal(true); setShowFab(false); }}
              className="w-full bg-purple-500 text-white px-4 py-2.5 rounded-xl text-sm font-medium shadow-lg flex items-center gap-2">
              🔄 تحويل
            </button>
          </div>
        )}
        <button onClick={() => setShowFab(!showFab)}
          className={`w-14 h-14 rounded-full shadow-lg flex items-center justify-center text-white text-2xl transition-all ${showFab ? 'bg-gray-600 rotate-45' : 'bg-emerald-600'}`}>
          +
        </button>
      </div>

      {/* Modals */}
      <IncomeModal isOpen={showIncomeModal} onClose={() => setShowIncomeModal(false)} />
      <ExpenseModal isOpen={showExpenseModal} onClose={() => setShowExpenseModal(false)} />
      <TransferModal isOpen={showTransferModal} onClose={() => setShowTransferModal(false)} />
      {editTxnId && <EditTransactionModal txnId={editTxnId} onClose={() => { setEditTxnId(null); }} />}
      {infoTxn && (
        <LedgerRowModal
          txn={infoTxn}
          walletName={app.wallets.find(w => w.id === infoTxn.walletId)?.name}
          onClose={() => setInfoTxnId(null)}
        />
      )}
    </div>
  );
}

function IncomeModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const app = useApp();
  const [amount, setAmount] = useState('');
  const [walletId, setWalletId] = useState('wallet_cash');
  const [sourceId, setSourceId] = useState('');
  const [date, setDate] = useState(getToday());
  const [desc, setDesc] = useState('');
  const handleSave = () => {
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) return;
    app.addIncome(amt, walletId, date, sourceId || undefined, desc || undefined);
    setAmount(''); setDesc(''); setSourceId(''); onClose();
  };
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="إضافة دخل">
      <div className="space-y-4">
        <input type="number" value={amount} onChange={e => setAmount(e.target.value)} placeholder="المبلغ"
          className="w-full text-3xl font-bold text-center p-4 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none" />
        <div className="grid grid-cols-3 gap-2">
          {app.wallets.map(w => (
            <button key={w.id} onClick={() => setWalletId(w.id)}
              className={`p-3 rounded-xl text-center text-sm font-medium ${walletId === w.id ? 'bg-emerald-500 text-white' : 'bg-gray-100 text-gray-600'}`}>
              <span className="text-lg block">{getWalletIcon(w.type)}</span>{w.name}
            </button>
          ))}
        </div>
        <select value={sourceId} onChange={e => setSourceId(e.target.value)}
          className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none">
          <option value="">مصدر الدخل (اختياري)</option>
          {app.incomeSources.filter(s => s.isActive).map(s => <option key={s.id} value={s.id}>{s.nameAr}</option>)}
        </select>
        {app.incomeSources.find(s => s.id === sourceId)?.paymentSchedule === 'bimonthly' && (
          <p className="text-xs text-amber-700 bg-amber-50 rounded-lg p-2">
            ده بيسجل فلوس داخلة بس، ومش بيقفل «باقي» الدروس. لاستلام فلوس الأكاديمية: من صفحة الدروس اضغط «استلمت من الأكاديمية».
          </p>
        )}
        <input type="date" value={date} onChange={e => setDate(e.target.value)}
          className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none" />
        <input type="text" value={desc} onChange={e => setDesc(e.target.value)} placeholder="وصف (اختياري)"
          className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none" />
        <button onClick={handleSave} disabled={!amount || parseFloat(amount) <= 0}
          className="w-full bg-emerald-600 text-white py-4 rounded-xl font-bold disabled:opacity-50">حفظ</button>
      </div>
    </Modal>
  );
}

function ExpenseModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const app = useApp();
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('');
  const [walletId, setWalletId] = useState('wallet_cash');
  const [date, setDate] = useState(getToday());
  const [desc, setDesc] = useState('');
  const handleSave = () => {
    const amt = parseFloat(amount);
    if (!amt || amt <= 0 || !category) return;
    app.addExpense(amt, category, walletId, date, desc || undefined);
    setAmount(''); setCategory(''); setDesc(''); onClose();
  };
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="إضافة مصروف">
      <div className="space-y-4">
        <input type="number" value={amount} onChange={e => setAmount(e.target.value)} placeholder="المبلغ"
          className="w-full text-3xl font-bold text-center p-4 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none" />
        <div className="grid grid-cols-3 gap-2">
          {app.expenseCategories.map(cat => (
            <button key={cat.id} onClick={() => setCategory(cat.nameAr)}
              className={`p-3 rounded-xl text-center text-xs font-medium ${category === cat.nameAr ? 'bg-emerald-500 text-white' : 'bg-gray-100 text-gray-600'}`}>
              <span className="text-lg block">{cat.icon}</span>{cat.nameAr}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {app.wallets.map(w => (
            <button key={w.id} onClick={() => setWalletId(w.id)}
              className={`p-3 rounded-xl text-center text-sm font-medium ${walletId === w.id ? 'bg-emerald-500 text-white' : 'bg-gray-100 text-gray-600'}`}>
              <span className="text-lg block">{getWalletIcon(w.type)}</span>{w.name}
            </button>
          ))}
        </div>
        <input type="date" value={date} onChange={e => setDate(e.target.value)}
          className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none" />
        <input type="text" value={desc} onChange={e => setDesc(e.target.value)} placeholder="وصف (اختياري)"
          className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none" />
        <button onClick={handleSave} disabled={!amount || parseFloat(amount) <= 0 || !category}
          className="w-full bg-red-600 text-white py-4 rounded-xl font-bold disabled:opacity-50">حفظ</button>
      </div>
    </Modal>
  );
}

function TransferModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const app = useApp();
  const [amount, setAmount] = useState('');
  const [fromId, setFromId] = useState('wallet_cash');
  const [toId, setToId] = useState('wallet_vodafone');
  const [date, setDate] = useState(getToday());
  const [desc, setDesc] = useState('');
  const handleSave = () => {
    const amt = parseFloat(amount);
    if (!amt || amt <= 0 || fromId === toId) return;
    app.addTransfer(amt, fromId, toId, date, desc || undefined);
    setAmount(''); setDesc(''); onClose();
  };
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="تحويل بين المحافظ">
      <div className="space-y-4">
        <input type="number" value={amount} onChange={e => setAmount(e.target.value)} placeholder="المبلغ"
          className="w-full text-3xl font-bold text-center p-4 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none" />
        <div>
          <p className="text-sm text-gray-500 mb-1">من</p>
          <div className="grid grid-cols-3 gap-2">
            {app.wallets.map(w => (
              <button key={w.id} onClick={() => { setFromId(w.id); if (toId === w.id) setToId(app.wallets.find(x => x.id !== w.id)?.id || ''); }}
                className={`p-3 rounded-xl text-center text-xs font-medium ${fromId === w.id ? 'bg-red-500 text-white' : 'bg-gray-100 text-gray-600'}`}>
                <span className="text-lg block">{getWalletIcon(w.type)}</span>{w.name}
              </button>
            ))}
          </div>
        </div>
        <div className="text-center text-xl">⬇️</div>
        <div>
          <p className="text-sm text-gray-500 mb-1">إلى</p>
          <div className="grid grid-cols-3 gap-2">
            {app.wallets.filter(w => w.id !== fromId).map(w => (
              <button key={w.id} onClick={() => setToId(w.id)}
                className={`p-3 rounded-xl text-center text-xs font-medium ${toId === w.id ? 'bg-green-500 text-white' : 'bg-gray-100 text-gray-600'}`}>
                <span className="text-lg block">{getWalletIcon(w.type)}</span>{w.name}
              </button>
            ))}
          </div>
        </div>
        <input type="date" value={date} onChange={e => setDate(e.target.value)}
          className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none" />
        <p className="text-xs text-gray-400 text-center">⚠️ التحويل الداخلي لن يُحسب كدخل أو مصروف</p>
        <button onClick={handleSave} disabled={!amount || parseFloat(amount) <= 0 || fromId === toId}
          className="w-full bg-purple-600 text-white py-4 rounded-xl font-bold disabled:opacity-50">تنفيذ التحويل</button>
      </div>
    </Modal>
  );
}


// ============== Edit Transaction Modal ==============
function EditTransactionModal({ txnId, onClose }: { txnId: string; onClose: () => void }) {
  const app = useApp();
  const txn = app.transactions.find(t => t.id === txnId);

  const [amount, setAmount] = useState(txn?.amount?.toString() || '');
  const [category, setCategory] = useState(txn?.category || '');
  const [walletId, setWalletId] = useState(txn?.walletId || 'wallet_cash');
  const [targetWalletId, setTargetWalletId] = useState(txn?.targetWalletId || '');
  const [date, setDate] = useState(txn?.date || getToday());
  const [desc, setDesc] = useState(txn?.description || '');
  const [sourceId, setSourceId] = useState(txn?.incomeSourceId || '');
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!txn) return null;

  const isIncome = txn.type === 'income';
  const isExpense = txn.type === 'expense';
  const isTransfer = txn.type === 'transfer';

  const handleSave = () => {
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) return;

    const updates: Record<string, unknown> = {
      amount: amt,
      date,
      description: desc || undefined,
    };

    if (isIncome) {
      updates.walletId = walletId;
      updates.incomeSourceId = sourceId || undefined;
    } else if (isExpense) {
      updates.walletId = walletId;
      updates.category = category;
    } else if (isTransfer) {
      updates.walletId = walletId;
      updates.targetWalletId = targetWalletId;
    }

    app.updateTransaction(txnId, updates);
    onClose();
  };

  const handleDelete = () => {
    if (!confirmDelete) { setConfirmDelete(true); return; }
    app.deleteTransaction(txnId);
    onClose();
  };

  const title = isIncome ? 'تعديل الدخل' : isExpense ? 'تعديل المصروف' : 'تعديل التحويل';
  const color = isIncome ? 'emerald' : isExpense ? 'red' : 'purple';

  return (
    <Modal isOpen={true} onClose={onClose} title={`✏️ ${title}`}>
      <div className="space-y-4">
        {/* Amount */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">المبلغ (ج.م)</label>
          <input type="number" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0"
            className={`w-full text-2xl font-bold text-center p-4 border border-gray-200 rounded-xl focus:ring-2 focus:ring-${color}-500 outline-none`} />
        </div>

        {/* Wallet */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">{isTransfer ? 'من' : 'المحفظة'}</label>
          <div className="grid grid-cols-3 gap-2">
            {app.wallets.map(w => (
              <button key={w.id} onClick={() => setWalletId(w.id)}
                className={`p-2 rounded-xl text-center text-xs font-medium transition-colors ${walletId === w.id ? `bg-${color}-500 text-white` : 'bg-gray-100 text-gray-600'}`}>
                <span className="text-sm block">{getWalletIcon(w.type)}</span>{w.name}
              </button>
            ))}
          </div>
        </div>

        {/* Transfer: target wallet */}
        {isTransfer && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">إلى</label>
            <div className="grid grid-cols-3 gap-2">
              {app.wallets.filter(w => w.id !== walletId).map(w => (
                <button key={w.id} onClick={() => setTargetWalletId(w.id)}
                  className={`p-2 rounded-xl text-center text-xs font-medium transition-colors ${targetWalletId === w.id ? 'bg-green-500 text-white' : 'bg-gray-100 text-gray-600'}`}>
                  <span className="text-sm block">{getWalletIcon(w.type)}</span>{w.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Expense: category */}
        {isExpense && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">التصنيف</label>
            <div className="grid grid-cols-3 gap-2">
              {app.expenseCategories.map(cat => (
                <button key={cat.id} onClick={() => setCategory(cat.nameAr)}
                  className={`p-2 rounded-xl text-center text-xs font-medium transition-colors ${category === cat.nameAr ? 'bg-red-500 text-white' : 'bg-gray-100 text-gray-600'}`}>
                  <span className="text-lg block">{cat.icon}</span>{cat.nameAr}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Income: source */}
        {isIncome && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">مصدر الدخل</label>
            <select value={sourceId} onChange={e => setSourceId(e.target.value)}
              className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none">
              <option value="">— اختياري —</option>
              {app.incomeSources.filter(s => s.isActive).map(s => <option key={s.id} value={s.id}>{s.nameAr}</option>)}
            </select>
          </div>
        )}

        {/* Date */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">التاريخ</label>
          <input type="date" value={date} onChange={e => setDate(e.target.value)}
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none" />
        </div>

        {/* Description */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">الوصف</label>
          <input type="text" value={desc} onChange={e => setDesc(e.target.value)}
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none" />
        </div>

        {/* Save */}
        <button onClick={handleSave} disabled={!amount || parseFloat(amount) <= 0}
          className={`w-full bg-${color}-600 text-white py-4 rounded-xl font-bold disabled:opacity-50 active:scale-[0.98]`}>
          حفظ التعديلات
        </button>

        {/* Delete */}
        <button onClick={handleDelete}
          className={`w-full py-3 rounded-xl font-bold text-sm transition-all ${confirmDelete ? 'bg-red-600 text-white' : 'bg-red-50 text-red-600 border border-red-200'}`}>
          {confirmDelete ? '⚠️ تأكيد الحذف نهائياً' : '🗑️ حذف المعاملة'}
        </button>
      </div>
    </Modal>
  );
}
