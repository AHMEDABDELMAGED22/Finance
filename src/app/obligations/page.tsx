'use client';

import { useState } from 'react';
import { useApp } from '@/contexts/AppContext';
import { formatCurrency, formatDate, getToday, getDaysUntil } from '@/lib/utils';
import Modal from '@/components/Modal';

export default function ObligationsPage() {
  const app = useApp();
  const [showAddModal, setShowAddModal] = useState(false);
  const [reserveId, setReserveId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [payInstallmentId, setPayInstallmentId] = useState<string | null>(null);

  const activeObs = app.obligations.filter(o => o.status === 'active');
  const completedObs = app.obligations.filter(o => o.status === 'completed');

  const totalRequired = activeObs.reduce((s, o) => s + o.totalAmount, 0);
  const totalReserved = activeObs.reduce((s, o) => s + o.reservedAmount, 0);
  const remaining = totalRequired - totalReserved;

  const handleComplete = (id: string) => {
    const ob = app.obligations.find(o => o.id === id);
    if (!ob) return;
    app.updateObligation(id, { status: 'completed', reservedAmount: 0 });
    // If recurring, create next month's
    if (ob.isRecurring && ob.recurringDay && !ob.installmentCount) {
      const now = new Date();
      const nextDate = new Date(now.getFullYear(), now.getMonth() + 1, ob.recurringDay);
      app.addObligation({
        name: ob.name, nameAr: ob.nameAr,
        totalAmount: ob.totalAmount, reservedAmount: 0,
        dueDate: nextDate.toISOString().split('T')[0],
        isRecurring: true, recurringDay: ob.recurringDay,
        status: 'active',
      });
    }
  };

  return (
    <div className="px-4 pt-6 pb-24 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-gray-800">📋 الالتزامات</h1>
        <button onClick={() => setShowAddModal(true)}
          className="bg-emerald-600 text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-emerald-700 active:scale-95">
          + إضافة
        </button>
      </div>

      {/* Summary */}
      <div className="bg-gradient-to-bl from-blue-600 to-blue-700 rounded-2xl p-5 text-white shadow-lg">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <p className="text-blue-200 text-xs mb-0.5">إجمالي الالتزامات</p>
            <p className="text-xl font-bold">{formatCurrency(totalRequired)}</p>
          </div>
          <div>
            <p className="text-blue-200 text-xs mb-0.5">تم حجزه</p>
            <p className="text-xl font-bold">{formatCurrency(totalReserved)}</p>
          </div>
          <div>
            <p className="text-blue-200 text-xs mb-0.5">باقي للحجز</p>
            <p className="text-xl font-bold">{formatCurrency(remaining)}</p>
          </div>
          <div>
            <p className="text-blue-200 text-xs mb-0.5">المتاح بعد الحجز</p>
            <p className="text-xl font-bold">{formatCurrency(app.availableBalance)}</p>
          </div>
        </div>
      </div>

      {/* Active Obligations */}
      {activeObs.length === 0 ? (
        <div className="text-center py-12 text-gray-400">
          <p className="text-4xl mb-2">✅</p>
          <p>لا توجد التزامات نشطة</p>
        </div>
      ) : (
        <div className="space-y-3">
          {activeObs.map(ob => {
            const days = getDaysUntil(ob.dueDate);
            const totalInst = ob.installmentCount || 0;
            const paidInst = ob.paidInstallments || 0;
            const isInstallment = totalInst > 0 && !!ob.installmentAmount;
            const progress = isInstallment
              ? (paidInst / totalInst) * 100
              : (ob.totalAmount > 0 ? (ob.reservedAmount / ob.totalAmount) * 100 : 0);
            const isUrgent = days <= 7 && days >= 0;
            const isOverdue = days < 0;
            const isFullyReserved = ob.reservedAmount >= ob.totalAmount;

            return (
              <div key={ob.id}
                className={`bg-white rounded-xl p-4 shadow-sm border-2 transition-colors ${
                  isOverdue ? 'border-red-300 bg-red-50' :
                  isUrgent ? 'border-amber-300 bg-amber-50' :
                  isFullyReserved ? 'border-green-300 bg-green-50' :
                  'border-gray-100'
                }`}>
                <div className="flex justify-between items-start mb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-bold text-gray-800">{ob.nameAr}</p>
                      {isInstallment && <span className="text-xs bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full">🧾 أقساط</span>}
                      {ob.isRecurring && !isInstallment && <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">🔄 شهري</span>}
                    </div>
                    <p className={`text-xs mt-0.5 ${isOverdue ? 'text-red-600 font-medium' : isUrgent ? 'text-amber-600' : 'text-gray-500'}`}>
                      {isOverdue ? `⚠️ متأخر ${Math.abs(days)} يوم` :
                       days === 0 ? '⚠️ اليوم!' :
                       `📅 بعد ${days} يوم — ${formatDate(ob.dueDate)}`}
                    </p>
                  </div>
                  <p className="text-lg font-bold text-gray-800">{formatCurrency(ob.totalAmount)}</p>
                </div>

                {/* Progress */}
                {isInstallment ? (
                  <div className="mb-3 space-y-2">
                    <div className="bg-purple-50 border border-purple-200 rounded-xl p-3">
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xl">💰</span>
                          <div>
                            <p className="text-sm font-black text-purple-900">
                              دفعت {paidInst} من {totalInst} أقساط
                            </p>
                            <p className="text-xs font-bold text-purple-700">
                              باقي {Math.max(0, totalInst - paidInst)} أقساط ({formatCurrency(Math.max(0, (totalInst - paidInst) * (ob.installmentAmount || 0)))})
                            </p>
                          </div>
                        </div>
                        <div className="text-left bg-white px-2.5 py-1 rounded-lg border border-purple-100 shadow-xs">
                          <span className="text-[10px] text-gray-400 block font-medium">القسط</span>
                          <span className="text-xs font-black text-gray-800">{formatCurrency(ob.installmentAmount || 0)}</span>
                        </div>
                      </div>

                      {/* Visual segmented installments bar */}
                      <div className="grid grid-cols-10 gap-1 pt-1">
                        {Array.from({ length: totalInst }).map((_, i) => (
                          <div
                            key={i}
                            className={`h-2.5 rounded-full transition-all ${
                              i < paidInst ? 'bg-purple-600' : 'bg-gray-200'
                            }`}
                            title={`قسط ${i + 1} من ${totalInst} ${i < paidInst ? '(مدفوع)' : '(متبقي)'}`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="mb-3">
                    <div className="w-full bg-gray-200 rounded-full h-3">
                      <div className={`h-3 rounded-full transition-all ${isFullyReserved ? 'bg-green-500' : 'bg-blue-500'}`}
                        style={{ width: `${Math.min(progress, 100)}%` }} />
                    </div>
                    <div className="flex justify-between mt-1">
                      <p className="text-xs text-gray-500">محجوز: {formatCurrency(ob.reservedAmount)}</p>
                      <p className="text-xs text-gray-500">باقي: {formatCurrency(Math.max(0, ob.totalAmount - ob.reservedAmount))}</p>
                    </div>
                  </div>
                )}

                {/* Actions */}
                <div className="flex gap-2">
                  {isInstallment && (
                    <button onClick={() => setPayInstallmentId(ob.id)}
                      className="flex-1 bg-emerald-50 text-emerald-700 py-2.5 rounded-xl text-sm font-medium hover:bg-emerald-100 active:scale-[0.98]">
                      💸 دفع قسط
                    </button>
                  )}
                  <button onClick={() => setReserveId(ob.id)}
                    className="flex-1 bg-blue-50 text-blue-700 py-2.5 rounded-xl text-sm font-medium hover:bg-blue-100 active:scale-[0.98]">
                    🔒 حجز مبلغ
                  </button>
                  <button onClick={() => handleComplete(ob.id)}
                    className="bg-green-50 text-green-700 py-2.5 px-4 rounded-xl text-sm font-medium hover:bg-green-100 active:scale-[0.98]">
                    ✅
                  </button>
                  <button onClick={() => setEditId(ob.id)}
                    className="bg-gray-50 text-gray-700 py-2.5 px-4 rounded-xl text-sm font-medium hover:bg-gray-100 active:scale-[0.98]">
                    ✏️
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Completed */}
      {completedObs.length > 0 && (
        <div>
          <h3 className="text-sm font-bold text-gray-500 mb-2">التزامات مكتملة</h3>
          <div className="space-y-2">
            {completedObs.slice(0, 5).map(ob => (
              <div key={ob.id} className="bg-gray-50 rounded-xl p-3 border border-gray-100 opacity-60">
                <div className="flex justify-between items-center">
                  <p className="text-sm text-gray-600">{ob.nameAr}</p>
                  <p className="text-sm font-medium text-gray-500 line-through">{formatCurrency(ob.totalAmount)}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modals */}
      <AddObligationModal isOpen={showAddModal} onClose={() => setShowAddModal(false)} />
      {reserveId && <ReserveModal obligationId={reserveId} onClose={() => setReserveId(null)} />}
      {editId && <EditObligationModal obligationId={editId} onClose={() => setEditId(null)} />}
      {payInstallmentId && <PayInstallmentModal obligationId={payInstallmentId} onClose={() => setPayInstallmentId(null)} />}
    </div>
  );
}

function AddObligationModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const app = useApp();
  const [nameAr, setNameAr] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurringDay, setRecurringDay] = useState('');
  const [isInstallment, setIsInstallment] = useState(false);
  const [installmentCount, setInstallmentCount] = useState('');
  const [installmentAmount, setInstallmentAmount] = useState('');
  const [notes, setNotes] = useState('');

  const instCount = parseInt(installmentCount) || 0;
  const instAmount = parseFloat(installmentAmount) || 0;
  const computedTotal = isInstallment ? instCount * instAmount : parseFloat(amount) || 0;

  const handleSave = () => {
    if (!nameAr || !dueDate || computedTotal <= 0) return;
    app.addObligation({
      name: nameAr, nameAr,
      totalAmount: computedTotal,
      reservedAmount: 0,
      dueDate,
      isRecurring: isInstallment ? false : isRecurring,
      recurringDay: parseInt(recurringDay) || undefined,
      installmentCount: isInstallment ? instCount : undefined,
      installmentAmount: isInstallment ? instAmount : undefined,
      paidInstallments: isInstallment ? 0 : undefined,
      status: 'active', notes,
    });
    setNameAr(''); setAmount(''); setDueDate(''); setIsRecurring(false);
    setRecurringDay(''); setNotes(''); setIsInstallment(false);
    setInstallmentCount(''); setInstallmentAmount('');
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="إضافة التزام جديد">
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">اسم الالتزام *</label>
          <input type="text" value={nameAr} onChange={e => setNameAr(e.target.value)} placeholder="مثال: الجمعية الشهرية"
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500" />
        </div>
        <div className="flex items-center gap-3">
          <button onClick={() => setIsInstallment(!isInstallment)}
            className={`w-12 h-7 rounded-full transition-colors relative ${isInstallment ? 'bg-purple-500' : 'bg-gray-300'}`}>
            <span className={`absolute top-0.5 w-6 h-6 bg-white rounded-full shadow transition-all ${isInstallment ? 'left-5' : 'left-0.5'}`} />
          </button>
          <span className="text-sm text-gray-700">التزام بالأقساط (جمعية / تقسيط)</span>
        </div>
        {isInstallment ? (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">عدد الأقساط *</label>
              <input type="number" value={installmentCount} onChange={e => setInstallmentCount(e.target.value)} placeholder="10"
                className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500 text-center font-bold" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">قيمة القسط *</label>
              <input type="number" value={installmentAmount} onChange={e => setInstallmentAmount(e.target.value)} placeholder="0"
                className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500 text-center font-bold" />
            </div>
            <div className="col-span-2 text-center text-xs text-gray-500">
              الإجمالي: <span className="font-bold text-gray-700">{formatCurrency(computedTotal)}</span>
            </div>
          </div>
        ) : (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">المبلغ (ج.م) *</label>
            <input type="number" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0"
              className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500 text-xl font-bold text-center" />
          </div>
        )}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">تاريخ الاستحقاق *</label>
          <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)}
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500" />
        </div>
        {!isInstallment && (
        <div className="flex items-center gap-3">
          <button onClick={() => setIsRecurring(!isRecurring)}
            className={`w-12 h-7 rounded-full transition-colors relative ${isRecurring ? 'bg-emerald-500' : 'bg-gray-300'}`}>
            <span className={`absolute top-0.5 w-6 h-6 bg-white rounded-full shadow transition-all ${isRecurring ? 'left-5' : 'left-0.5'}`} />
          </button>
          <span className="text-sm text-gray-700">التزام شهري متكرر</span>
        </div>
        )}
        {isRecurring && !isInstallment && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">يوم الاستحقاق الشهري</label>
            <input type="number" min="1" max="31" value={recurringDay} onChange={e => setRecurringDay(e.target.value)} placeholder="21"
              className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>
        )}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">ملاحظات</label>
          <input type="text" value={notes} onChange={e => setNotes(e.target.value)}
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500" />
        </div>
        <button onClick={handleSave} disabled={!nameAr || !dueDate || computedTotal <= 0}
          className="w-full bg-emerald-600 text-white py-4 rounded-xl font-bold disabled:opacity-50 active:scale-[0.98]">
          حفظ الالتزام
        </button>
      </div>
    </Modal>
  );
}

function ReserveModal({ obligationId, onClose }: { obligationId: string; onClose: () => void }) {
  const app = useApp();
  const ob = app.obligations.find(o => o.id === obligationId);
  const [amount, setAmount] = useState(ob?.reservedAmount?.toString() || '0');

  if (!ob) return null;

  const handleSave = () => {
    const amt = parseFloat(amount) || 0;
    app.reserveForObligation(obligationId, Math.min(amt, ob.totalAmount));
    onClose();
  };

  const remaining = ob.totalAmount - (parseFloat(amount) || 0);

  return (
    <Modal isOpen={true} onClose={onClose} title={`حجز مبلغ — ${ob.nameAr}`}>
      <div className="space-y-4">
        <div className="bg-blue-50 rounded-xl p-4 border border-blue-100">
          <p className="text-sm text-blue-700 mb-2">💡 هذا مبلغ محجوز فقط، لن يتم تحويله فعلياً من محفظتك</p>
          <p className="text-xs text-blue-600">يُخصم من الرصيد المتاح للإنفاق فقط</p>
        </div>

        <div className="text-center">
          <p className="text-sm text-gray-500 mb-1">المبلغ المطلوب</p>
          <p className="text-2xl font-bold text-gray-800">{formatCurrency(ob.totalAmount)}</p>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">المبلغ المحجوز</label>
          <input type="number" value={amount} onChange={e => setAmount(e.target.value)}
            min="0" max={ob.totalAmount.toString()}
            className="w-full p-4 border border-gray-200 rounded-xl text-2xl font-bold text-center outline-none focus:ring-2 focus:ring-blue-500" />
        </div>

        {/* Quick buttons */}
        <div className="grid grid-cols-4 gap-2">
          {[0.25, 0.5, 0.75, 1].map(pct => (
            <button key={pct} onClick={() => setAmount(Math.round(ob.totalAmount * pct).toString())}
              className="bg-gray-100 py-2 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-200">
              {pct * 100}%
            </button>
          ))}
        </div>

        {/* Slider */}
        <input type="range" min="0" max={ob.totalAmount} value={parseFloat(amount) || 0}
          onChange={e => setAmount(e.target.value)}
          className="w-full accent-blue-500" />

        <div className="flex justify-between text-sm">
          <span className="text-gray-500">باقي: {formatCurrency(Math.max(0, remaining))}</span>
          <span className={`font-medium ${remaining <= 0 ? 'text-green-600' : 'text-blue-600'}`}>
            {remaining <= 0 ? '✅ محجوز بالكامل' : `${Math.round(((parseFloat(amount) || 0) / ob.totalAmount) * 100)}%`}
          </span>
        </div>

        <button onClick={handleSave}
          className="w-full bg-blue-600 text-white py-4 rounded-xl font-bold active:scale-[0.98]">
          حفظ الحجز
        </button>
      </div>
    </Modal>
  );
}

function EditObligationModal({ obligationId, onClose }: { obligationId: string; onClose: () => void }) {
  const app = useApp();
  const ob = app.obligations.find(o => o.id === obligationId);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [nameAr, setNameAr] = useState(ob?.nameAr || '');
  const [dueDate, setDueDate] = useState(ob?.dueDate || '');
  const [installmentCount, setInstallmentCount] = useState(String(ob?.installmentCount || ''));
  const [installmentAmount, setInstallmentAmount] = useState(String(ob?.installmentAmount || ''));
  const [paidInstallments, setPaidInstallments] = useState(String(ob?.paidInstallments ?? ''));
  const [amount, setAmount] = useState(String(ob?.totalAmount || ''));
  const [notes, setNotes] = useState(ob?.notes || '');

  if (!ob) return null;

  const isInstallment = Boolean(ob.installmentCount && ob.installmentCount > 0);
  const instCount = parseInt(installmentCount) || 0;
  const instAmount = parseFloat(installmentAmount) || 0;
  const computedTotal = isInstallment ? instCount * instAmount : parseFloat(amount) || 0;

  const handleUpdate = () => {
    if (!nameAr || !dueDate || computedTotal <= 0) return;
    const paidCount = isInstallment ? (parseInt(paidInstallments) || 0) : undefined;
    app.updateObligation(obligationId, {
      nameAr,
      name: nameAr,
      dueDate,
      notes,
      totalAmount: computedTotal,
      installmentCount: isInstallment ? instCount : undefined,
      installmentAmount: isInstallment ? instAmount : undefined,
      paidInstallments: paidCount,
      status: (isInstallment && paidCount !== undefined && paidCount >= instCount) ? 'completed' : ob.status,
    });
    onClose();
  };

  const handleDelete = () => {
    if (!confirmDelete) { setConfirmDelete(true); return; }
    app.deleteObligation(obligationId);
    onClose();
  };

  return (
    <Modal isOpen={true} onClose={onClose} title="تعديل الالتزام">
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">اسم الالتزام *</label>
          <input type="text" value={nameAr} onChange={e => setNameAr(e.target.value)}
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500" />
        </div>

        {isInstallment ? (
          <div className="bg-purple-50 p-3.5 rounded-xl border border-purple-100 space-y-3">
            <p className="text-xs font-bold text-purple-900">🧾 بيانات خطة الأقساط</p>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-purple-800 mb-1">إجمالي الأقساط</label>
                <input type="number" value={installmentCount} onChange={e => setInstallmentCount(e.target.value)}
                  className="w-full p-2.5 border border-purple-200 rounded-xl text-sm font-bold text-center bg-white" />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-purple-800 mb-1">المدفوع منها</label>
                <input type="number" value={paidInstallments} onChange={e => setPaidInstallments(e.target.value)}
                  className="w-full p-2.5 border border-purple-200 rounded-xl text-sm font-bold text-center bg-white text-emerald-600" />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-purple-800 mb-1">قيمة القسط</label>
                <input type="number" value={installmentAmount} onChange={e => setInstallmentAmount(e.target.value)}
                  className="w-full p-2.5 border border-purple-200 rounded-xl text-sm font-bold text-center bg-white" />
              </div>
            </div>
            <div className="flex justify-between text-xs text-purple-700 font-semibold pt-1">
              <span>متبقي: {Math.max(0, instCount - (parseInt(paidInstallments) || 0))} أقساط</span>
              <span>الإجمالي: {formatCurrency(computedTotal)}</span>
            </div>
          </div>
        ) : (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">المبلغ الإجمالي (ج.م) *</label>
            <input type="number" value={amount} onChange={e => setAmount(e.target.value)}
              className="w-full p-3 border border-gray-200 rounded-xl text-lg font-bold text-center outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">تاريخ الاستحقاق *</label>
          <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)}
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500" />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">ملاحظات</label>
          <input type="text" value={notes} onChange={e => setNotes(e.target.value)}
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none" />
        </div>

        <button onClick={handleUpdate} disabled={!nameAr || !dueDate || computedTotal <= 0}
          className="w-full bg-emerald-600 text-white py-3.5 rounded-xl font-bold disabled:opacity-50 active:scale-[0.98]">
          حفظ التعديلات
        </button>

        <button onClick={handleDelete}
          className={`w-full py-2.5 rounded-xl font-bold text-sm transition-all ${confirmDelete ? 'bg-red-600 text-white' : 'bg-red-50 text-red-600 border border-red-200'}`}>
          {confirmDelete ? 'تأكيد الحذف نهائياً' : '🗑️ حذف الالتزام'}
        </button>
      </div>
    </Modal>
  );
}


function PayInstallmentModal({ obligationId, onClose }: { obligationId: string; onClose: () => void }) {
  const app = useApp();
  const ob = app.obligations.find(o => o.id === obligationId);
  const [amount, setAmount] = useState(ob?.installmentAmount ? String(ob.installmentAmount) : '');
  const [walletId, setWalletId] = useState(app.wallets[0]?.id || 'wallet_cash');
  const [date, setDate] = useState(getToday());

  if (!ob) return null;

  const totalInst = ob.installmentCount || 0;
  const paidInst = ob.paidInstallments || 0;
  const left = Math.max(0, totalInst - paidInst);

  const handleSave = () => {
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) return;
    const newPaid = paidInst + 1;
    app.addExpense(amt, 'أخرى', walletId, date, `قسط ${newPaid} من ${totalInst} — ${ob.nameAr}`);
    const nextDue = new Date(ob.dueDate);
    nextDue.setMonth(nextDue.getMonth() + 1);
    app.updateObligation(ob.id, {
      paidInstallments: newPaid,
      reservedAmount: Math.max(0, ob.reservedAmount - amt),
      dueDate: nextDue.toISOString().split('T')[0],
      status: newPaid >= totalInst ? 'completed' : 'active',
    });
    onClose();
  };

  return (
    <Modal isOpen={true} onClose={onClose} title={`دفع قسط — ${ob.nameAr}`}>
      <div className="space-y-4">
        <div className="bg-purple-50 rounded-xl p-3 border border-purple-100 text-xs text-purple-800">
          مدفوع {paidInst} من {totalInst} • باقي {left} أقساط
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">قيمة القسط (ج.م)</label>
          <input type="number" value={amount} onChange={e => setAmount(e.target.value)}
            className="w-full p-4 border border-gray-200 rounded-xl text-2xl font-bold text-center outline-none focus:ring-2 focus:ring-emerald-500" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">من محفظة</label>
          <div className="grid grid-cols-3 gap-2">
            {app.wallets.map(w => (
              <button key={w.id} onClick={() => setWalletId(w.id)}
                className={`p-2.5 rounded-xl text-center text-xs font-bold ${walletId === w.id ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-600'}`}>
                {w.name}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">تاريخ الدفع</label>
          <input type="date" value={date} onChange={e => setDate(e.target.value)}
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none" />
        </div>
        <button onClick={handleSave} disabled={!amount || parseFloat(amount) <= 0}
          className="w-full bg-emerald-600 text-white py-4 rounded-xl font-bold disabled:opacity-50 active:scale-[0.98]">
          تسجيل دفع القسط
        </button>
      </div>
    </Modal>
  );
}
