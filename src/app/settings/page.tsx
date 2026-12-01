'use client';

import { useState, useRef } from 'react';
import { useApp } from '@/contexts/AppContext';
import { formatCurrency, getWalletIcon, getToday } from '@/lib/utils';
import Modal from '@/components/Modal';
import * as db from '@/db/database';

export default function SettingsPage() {
  const app = useApp();
  const [editingWallet, setEditingWallet] = useState<string | null>(null);
  const [walletBalance, setWalletBalance] = useState('');
  const [showSourceModal, setShowSourceModal] = useState(false);
  const [editingSource, setEditingSource] = useState<string | null>(null);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleWalletEdit = (walletId: string) => {
    const wallet = app.wallets.find(w => w.id === walletId);
    if (wallet) {
      setWalletBalance(wallet.balance.toString());
      setEditingWallet(walletId);
    }
  };

  const handleWalletSave = () => {
    if (editingWallet) {
      const bal = parseFloat(walletBalance);
      if (!isNaN(bal)) {
        app.updateWalletBalance(editingWallet, bal);
      }
      setEditingWallet(null);
    }
  };

  const handleExport = () => {
    const data = app.exportData();
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `فلوسي-نسخة-احتياطية-${getToday()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const json = ev.target?.result as string;
      if (confirm('⚠️ هل أنت متأكد؟ سيتم استبدال جميع البيانات الحالية بالنسخة الاحتياطية.')) {
        const ok = app.importData(json);
        setImportStatus(ok ? '✅ تم استيراد البيانات بنجاح' : '❌ فشل استيراد البيانات');
        setTimeout(() => setImportStatus(null), 3000);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleClear = () => {
    if (!showClearConfirm) { setShowClearConfirm(true); return; }
    const keys = Object.keys(localStorage).filter(k => k.startsWith('mmm_'));
    keys.forEach(k => localStorage.removeItem(k));
    app.refreshData();
    setShowClearConfirm(false);
  };

  return (
    <div className="px-4 pt-6 pb-24 space-y-6">
      <h1 className="text-xl font-bold text-gray-800">⚙️ الإعدادات</h1>

      <a href="/owed" className="flex items-center justify-between bg-white rounded-xl p-4 shadow-sm border border-gray-100">
        <span className="text-sm font-bold text-gray-800">💼 فلوس ليا عند ناس</span>
        <span className="text-gray-400">‹</span>
      </a>

      {/* Wallet Management */}
      <section>
        <h2 className="text-base font-bold text-gray-700 mb-3">💰 إدارة المحافظ</h2>
        <p className="text-xs text-gray-400 mb-3">تعديل الرصيد يدوياً لمطابقة الرصيد الفعلي</p>
        <div className="space-y-2">
          {app.wallets.map(w => (
            <div key={w.id} className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
              {editingWallet === w.id ? (
                <div className="flex items-center gap-3">
                  <span className="text-xl">{getWalletIcon(w.type)}</span>
                  <div className="flex-1">
                    <p className="text-sm font-medium text-gray-700 mb-1">{w.name}</p>
                    <input type="number" value={walletBalance} onChange={e => setWalletBalance(e.target.value)}
                      className="w-full p-2 border border-emerald-300 rounded-lg text-lg font-bold text-center outline-none focus:ring-2 focus:ring-emerald-500"
                      autoFocus />
                  </div>
                  <div className="flex flex-col gap-1">
                    <button onClick={handleWalletSave}
                      className="bg-emerald-500 text-white px-3 py-1.5 rounded-lg text-sm font-medium">✓</button>
                    <button onClick={() => setEditingWallet(null)}
                      className="bg-gray-200 text-gray-600 px-3 py-1.5 rounded-lg text-sm font-medium">✕</button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="text-xl">{getWalletIcon(w.type)}</span>
                    <div>
                      <p className="text-sm font-medium text-gray-700">{w.name}</p>
                      <p className="text-lg font-bold text-gray-800">{formatCurrency(w.balance)}</p>
                    </div>
                  </div>
                  <button onClick={() => handleWalletEdit(w.id)}
                    className="bg-gray-100 text-gray-600 px-3 py-2 rounded-xl text-sm font-medium hover:bg-gray-200">
                    ✏️ تعديل
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Income Sources */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-bold text-gray-700">📊 مصادر الدخل</h2>
          <button onClick={() => setShowSourceModal(true)}
            className="text-sm text-emerald-600 font-medium">+ إضافة</button>
        </div>
        <div className="space-y-2">
          {app.incomeSources.map(s => {
            const typeLabels: Record<string, string> = {
              center_student_pays: 'سنتر — الطالب يدفع',
              center_pays: 'سنتر — السنتر يدفع',
              self_collect: 'تحصيل ذاتي',
              online: 'أونلاين',
            };
            const scheduleLabels: Record<string, string> = {
              per_lesson: 'بالحصة',
              monthly: 'شهري',
              bimonthly: 'نصف شهري (15 و 30)',
              package: 'باقة',
              irregular: 'غير منتظم',
              fixed_amount: 'بالمبلغ',
            };
            return (
              <div key={s.id}
                onClick={() => !s.isActive && setEditingSource(s.id)}
                className={`bg-white rounded-xl p-3 shadow-sm border border-gray-100 ${!s.isActive ? 'opacity-50' : ''}`}>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-800">{s.nameAr}</p>
                    <p className="text-xs text-gray-500">
                      {typeLabels[s.type] || s.type} • {scheduleLabels[s.paymentSchedule] || s.paymentSchedule}
                    </p>
                    {!s.isActive && <p className="text-[11px] text-red-500 font-medium">مخفي من القوائم — دوس للحذف النهائي</p>}
                    {s.ratePerLesson && <p className="text-xs text-emerald-600">{formatCurrency(s.ratePerLesson)} / حصة</p>}
                    {s.monthlyRate && <p className="text-xs text-emerald-600">{formatCurrency(s.monthlyRate)} / شهر</p>}
                    {s.packageRate && <p className="text-xs text-emerald-600">{formatCurrency(s.packageRate)} / {s.packageLessons} حصة</p>}
                    {s.fixedAmount !== undefined && s.paymentSchedule === 'fixed_amount' && <p className="text-xs text-emerald-600">{formatCurrency(s.fixedAmount)}</p>}
                    {s.roomRental && <p className="text-xs text-red-600">إيجار: {formatCurrency(s.roomRental)} / حصة</p>}
                  </div>
                  <div className="flex items-center gap-3">
                    <button onClick={(e) => { e.stopPropagation(); setEditingSource(s.id); }}
                      className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5 active:scale-95">
                      ✏️ تعديل
                    </button>
                    <span className={`w-3 h-3 rounded-full ${s.isActive ? 'bg-green-500' : 'bg-gray-300'}`} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Expense Categories */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-bold text-gray-700">📁 تصنيفات المصاريف</h2>
          <button onClick={() => setShowCategoryModal(true)}
            className="text-sm text-emerald-600 font-medium">+ إضافة</button>
        </div>
        <div className="flex flex-wrap gap-2">
          {app.expenseCategories.map(cat => (
            <span key={cat.id} className="bg-white px-3 py-2 rounded-xl text-sm border border-gray-100 shadow-sm">
              {cat.icon} {cat.nameAr}
            </span>
          ))}
        </div>
      </section>

      {/* Backup */}
      <section>
        <h2 className="text-base font-bold text-gray-700 mb-3">💾 النسخ الاحتياطي</h2>
        <div className="space-y-2">
          <button onClick={handleExport}
            className="w-full bg-emerald-50 text-emerald-700 py-3 rounded-xl font-medium hover:bg-emerald-100 active:scale-[0.98] border border-emerald-200">
            📥 تصدير البيانات
          </button>
          <button onClick={() => fileInputRef.current?.click()}
            className="w-full bg-blue-50 text-blue-700 py-3 rounded-xl font-medium hover:bg-blue-100 active:scale-[0.98] border border-blue-200">
            📤 استيراد نسخة احتياطية
          </button>
          <input ref={fileInputRef} type="file" accept=".json" onChange={handleImport} className="hidden" />
          {importStatus && (
            <p className={`text-sm text-center font-medium ${importStatus.includes('✅') ? 'text-green-600' : 'text-red-600'}`}>
              {importStatus}
            </p>
          )}
        </div>
      </section>

      {/* Clear Data */}
      <section>
        <h2 className="text-base font-bold text-gray-700 mb-3">⚠️ إدارة البيانات</h2>
        <button onClick={handleClear}
          className={`w-full py-3 rounded-xl font-medium transition-all ${
            showClearConfirm ? 'bg-red-600 text-white' : 'bg-red-50 text-red-600 border border-red-200'
          }`}>
          {showClearConfirm ? '⚠️ تأكيد حذف جميع البيانات نهائياً' : '🗑️ مسح جميع البيانات'}
        </button>
        {showClearConfirm && (
          <button onClick={() => setShowClearConfirm(false)}
            className="w-full mt-2 py-3 rounded-xl font-medium bg-gray-100 text-gray-600">
            إلغاء
          </button>
        )}
      </section>

      {/* About */}
      <section className="text-center py-6">
        <p className="text-lg font-bold text-emerald-600">فلوسي</p>
        <p className="text-sm text-gray-400">v1.0 — إدارة الدخل والمصاريف الشخصية</p>
      </section>

      {/* Add Category Modal */}
      <AddCategoryModal isOpen={showCategoryModal} onClose={() => setShowCategoryModal(false)} />

      {/* Add Income Source Modal */}
      <AddSourceModal isOpen={showSourceModal} onClose={() => setShowSourceModal(false)} />
      {editingSource && <EditSourceModal key={editingSource} sourceId={editingSource} onClose={() => setEditingSource(null)} />}
    </div>
  );
}

function AddCategoryModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const app = useApp();
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('📁');

  const icons = ['📁', '🎮', '💊', '🏋️', '📱', '🎁', '✈️', '🏥', '📚', '🧾', '🛠️', '💡'];

  const handleSave = () => {
    if (!name) return;
    app.addExpenseCategory(name, name, icon);
    setName(''); setIcon('📁');
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="إضافة تصنيف جديد">
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">اسم التصنيف</label>
          <input type="text" value={name} onChange={e => setName(e.target.value)} placeholder="مثال: ترفيه"
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">الأيقونة</label>
          <div className="grid grid-cols-6 gap-2">
            {icons.map(ic => (
              <button key={ic} onClick={() => setIcon(ic)}
                className={`p-3 rounded-xl text-xl text-center transition-colors ${icon === ic ? 'bg-emerald-500' : 'bg-gray-100'}`}>
                {ic}
              </button>
            ))}
          </div>
        </div>
        <button onClick={handleSave} disabled={!name}
          className="w-full bg-emerald-600 text-white py-4 rounded-xl font-bold disabled:opacity-50">
          إضافة التصنيف
        </button>
      </div>
    </Modal>
  );
}

function AddSourceModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const app = useApp();
  const [nameAr, setNameAr] = useState('');
  const [type, setType] = useState<'center_student_pays' | 'center_pays' | 'self_collect' | 'online'>('self_collect');
  const [schedule, setSchedule] = useState<'per_lesson' | 'monthly' | 'bimonthly' | 'package' | 'irregular'>('per_lesson');
  const [rate, setRate] = useState('');
  const [commission, setCommission] = useState('');
  const [roomRental, setRoomRental] = useState('');

  const isCenter = type === 'center_student_pays' || type === 'center_pays';
  const rateNum = parseFloat(rate) || 0;

  const handleSave = () => {
    if (!nameAr.trim()) return;
    const commissionNum = commission.trim() !== '' ? parseFloat(commission) : (type === 'center_student_pays' ? 20 : type === 'center_pays' ? 25 : 0);
    db.addIncomeSource({
      name: nameAr.trim(),
      nameAr: nameAr.trim(),
      type,
      paymentSchedule: schedule,
      commissionRate: isCenter ? commissionNum : 0,
      ratePerLesson: schedule === 'per_lesson' ? rateNum : undefined,
      monthlyRate: schedule === 'monthly' || schedule === 'bimonthly' ? rateNum : undefined,
      roomRental: roomRental.trim() !== '' ? parseFloat(roomRental) : undefined,
      isActive: true,
    });
    app.refreshData();
    setNameAr(''); setRate(''); setCommission(''); setRoomRental('');
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="إضافة مصدر دخل">
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">الاسم</label>
          <input type="text" value={nameAr} onChange={e => setNameAr(e.target.value)} placeholder="مثال: سنتر النور"
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500" autoFocus />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">النوع</label>
          <div className="grid grid-cols-2 gap-2">
            {[
              { v: 'self_collect' as const, l: 'تحصيل ذاتي' },
              { v: 'center_student_pays' as const, l: 'سنتر — الطالب يدفع' },
              { v: 'center_pays' as const, l: 'سنتر — السنتر يدفع' },
              { v: 'online' as const, l: 'أونلاين' },
            ].map(t => (
              <button key={t.v} onClick={() => setType(t.v)}
                className={`p-2.5 rounded-xl text-xs font-bold ${type === t.v ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-600'}`}>
                {t.l}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">طريقة الحساب</label>
          <div className="grid grid-cols-3 gap-2">
            {[
              { v: 'per_lesson' as const, l: 'بالحصة' },
              { v: 'monthly' as const, l: 'شهري' },
              { v: 'bimonthly' as const, l: 'نصف شهري' },
            ].map(t => (
              <button key={t.v} onClick={() => setSchedule(t.v)}
                className={`p-2.5 rounded-xl text-xs font-bold ${schedule === t.v ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-600'}`}>
                {t.l}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {schedule === 'per_lesson' ? 'سعر الحصة (ج.م)' : 'المبلغ الشهري (ج.م)'}
          </label>
          <input type="number" value={rate} onChange={e => setRate(e.target.value)} placeholder="0"
            className="w-full p-3 border border-gray-200 rounded-xl text-sm font-bold outline-none focus:ring-2 focus:ring-emerald-500" />
        </div>

        {isCenter && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">نسبة السنتر %</label>
            <input type="number" value={commission} onChange={e => setCommission(e.target.value)}
              placeholder={type === 'center_pays' ? '25' : '20'}
              className="w-full p-3 border border-gray-200 rounded-xl text-sm font-bold outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">إيجار القاعة لكل حصة (اختياري)</label>
          <input type="number" value={roomRental} onChange={e => setRoomRental(e.target.value)} placeholder="0"
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500" />
        </div>

        <button onClick={handleSave} disabled={!nameAr.trim()}
          className="w-full bg-emerald-600 text-white py-4 rounded-xl font-bold disabled:opacity-50">
          إضافة المصدر
        </button>
      </div>
    </Modal>
  );
}


function EditSourceModal({ sourceId, onClose }: { sourceId: string; onClose: () => void }) {
  const app = useApp();
  const src = app.incomeSources.find(x => x.id === sourceId);
  const [nameAr, setNameAr] = useState(src?.nameAr ?? '');
  const [type, setType] = useState(src?.type ?? 'online');
  const [schedule, setSchedule] = useState(src?.paymentSchedule ?? 'per_lesson');
  const [perLesson, setPerLesson] = useState(src?.ratePerLesson !== undefined ? String(src.ratePerLesson) : '');
  const [monthly, setMonthly] = useState(src?.monthlyRate !== undefined ? String(src.monthlyRate) : '');
  const [pkgRate, setPkgRate] = useState(src?.packageRate !== undefined ? String(src.packageRate) : '');
  const [pkgLessons, setPkgLessons] = useState(src?.packageLessons !== undefined ? String(src.packageLessons) : '');
  const [room, setRoom] = useState(src?.roomRental !== undefined ? String(src.roomRental) : '');
  const [fixed, setFixed] = useState(src?.fixedAmount !== undefined ? String(src.fixedAmount) : '');
  const [confirmDel, setConfirmDel] = useState(false);
  const [confirmHard, setConfirmHard] = useState(false);
  const [moveTo, setMoveTo] = useState('');
  if (!src) return null;

  const isCenter = src.type === 'center_student_pays' || src.type === 'center_pays';
  const num = (v: string, old?: number) => (v.trim() === '' ? undefined : isNaN(parseFloat(v)) ? old : parseFloat(v));

  const handleSave = () => {
    if (!nameAr.trim()) return;
    const updates: Partial<typeof src> = {
      nameAr: nameAr.trim(),
      paymentSchedule: schedule,
      ratePerLesson: num(perLesson, src.ratePerLesson),
      monthlyRate: num(monthly, src.monthlyRate),
      packageRate: num(pkgRate, src.packageRate),
      packageLessons: num(pkgLessons, src.packageLessons),
      roomRental: num(room, src.roomRental),
      fixedAmount: num(fixed, src.fixedAmount),
    };
    if (src.name === src.nameAr) updates.name = nameAr.trim();
    if (!isCenter) updates.type = type;
    db.updateIncomeSource(sourceId, updates);
    app.refreshData();
    onClose();
  };

  const linkedLessons = db.getLessons().filter(l => l.incomeSourceId === sourceId).length;
  const linkedTxns = db.getTransactions().filter(t => t.incomeSourceId === sourceId).length;
  const hasLinked = linkedLessons + linkedTxns > 0;
  const handleDelete = () => {
    if (!confirmDel) { setConfirmDel(true); return; }
    if (hasLinked) {
      db.updateIncomeSource(sourceId, { isActive: false });
    } else {
      db.deleteIncomeSource(sourceId);
    }
    app.refreshData();
    onClose();
  };
  const handleRestore = () => {
    db.updateIncomeSource(sourceId, { isActive: true });
    app.refreshData();
    onClose();
  };
  // Second, explicit step for a source that is already hidden: remove the row for good.
  const handleHardDelete = () => {
    if (!confirmHard) { setConfirmHard(true); return; }
    if (moveTo) db.moveLessonsToSource(sourceId, moveTo);
    db.hardDeleteIncomeSource(sourceId);
    app.refreshData();
    onClose();
  };
  const moveTarget = app.incomeSources.find(s => s.id === moveTo);
  const hardDeleteSummary = [
    linkedLessons > 0
      ? moveTarget
        ? `الدروس (${linkedLessons}) هتنتقل على «${moveTarget.nameAr}» وبعدها المصدر هيتشال خالص ومش هيرجع.`
        : `الدروس (${linkedLessons}) هتفضل محفوظة باسم الطالب ومبالغها زي ما هي، بس مش هتكون تابعة لأي مصدر وهتظهر في «الكل» بس.`
      : 'المصدر هيتشال خالص ومش هيرجع.',
    linkedTxns > 0 ? `الفلوس المسجلة (${linkedTxns} معاملة) مش بتتمسح.` : '',
  ].filter(Boolean).join(' ');

  const field = (label: string, value: string, set: (v: string) => void) => (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      <input type="number" inputMode="decimal" value={value} onChange={e => set(e.target.value)} placeholder="0"
        className="w-full p-3 border border-gray-200 rounded-xl text-sm font-bold outline-none focus:ring-2 focus:ring-emerald-500" />
    </div>
  );

  return (
    <Modal isOpen={true} onClose={onClose} title="تعديل مصدر الدخل">
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">الاسم</label>
          <input type="text" value={nameAr} onChange={e => setNameAr(e.target.value)}
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500" />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">النوع</label>
          <div className="grid grid-cols-2 gap-2">
            {[
              { v: 'self_collect' as const, l: 'تحصيل ذاتي' },
              { v: 'center_student_pays' as const, l: 'سنتر — الطالب يدفع' },
              { v: 'center_pays' as const, l: 'سنتر — السنتر يدفع' },
              { v: 'online' as const, l: 'أونلاين' },
            ].map(t => {
              const locked = isCenter ? t.v !== src.type : (t.v === 'center_student_pays' || t.v === 'center_pays');
              return (
                <button key={t.v} onClick={() => !locked && setType(t.v)} disabled={locked}
                  className={`p-2.5 rounded-xl text-xs font-bold ${type === t.v ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-600'} ${locked ? 'opacity-30' : ''}`}>
                  {t.l}
                </button>
              );
            })}
          </div>
          {isCenter && <p className="text-[11px] text-gray-400 mt-1">نوع السنتر ونسبته بتتغير من صفحة السنتر نفسه.</p>}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">طريقة الحساب</label>
          <div className="grid grid-cols-3 gap-2">
            {[
              { v: 'per_lesson' as const, l: 'بالحصة' },
              { v: 'monthly' as const, l: 'شهري' },
              { v: 'bimonthly' as const, l: 'نصف شهري' },
              { v: 'package' as const, l: 'باقة' },
              { v: 'irregular' as const, l: 'غير منتظم' },
              { v: 'fixed_amount' as const, l: 'بالمبلغ' },
            ].map(t => (
              <button key={t.v} onClick={() => setSchedule(t.v)}
                className={`p-2.5 rounded-xl text-xs font-bold ${schedule === t.v ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-600'}`}>
                {t.l}
              </button>
            ))}
          </div>
        </div>

        {(schedule === 'per_lesson' || schedule === 'irregular') && field('سعر الحصة (ج.م)', perLesson, setPerLesson)}
        {(schedule === 'monthly' || schedule === 'bimonthly') && field('المبلغ الشهري (ج.م)', monthly, setMonthly)}
        {schedule === 'package' && (
          <>
            {field('سعر الباقة (ج.م)', pkgRate, setPkgRate)}
            {field('عدد حصص الباقة', pkgLessons, setPkgLessons)}
          </>
        )}
        {schedule === 'fixed_amount' && field('المبلغ (ج.م)', fixed, setFixed)}
        {src.roomRental !== undefined && field('إيجار القاعة لكل حصة (ج.م)', room, setRoom)}

        <p className="text-[11px] text-gray-500">التعديل بيغيّر الأرقام المعروضة من دلوقتي. الدروس والفلوس المسجلة قبل كده ما بتتغيرش.</p>
        <button onClick={handleSave} disabled={!nameAr.trim()}
          className="w-full bg-emerald-600 text-white py-4 rounded-xl font-bold disabled:opacity-50 active:scale-[0.98]">
          حفظ التعديل
        </button>
        {!isCenter && (src.isActive ? (
          <div className="space-y-1">
            <button onClick={handleDelete}
              className={`w-full py-3 rounded-xl font-bold text-sm ${confirmDel ? 'bg-red-600 text-white' : 'bg-red-50 text-red-600 border border-red-200'}`}>
              {confirmDel ? (hasLinked ? 'تأكيد: إخفاء المصدر' : 'تأكيد الحذف') : '🗑️ حذف المصدر'}
            </button>
            {confirmDel && (
              <p className="text-[11px] text-gray-500">
                {hasLinked
                  ? `المصدر ده عليه ${linkedLessons} درس و${linkedTxns} معاملة. هيتخفى من القوائم والاختيار بس، والدروس والفلوس المسجلة بتفضل زي ما هي وتقدر ترجّعه.`
                  : 'مفيش دروس ولا فلوس مرتبطة بيه. هيتحذف نهائي.'}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <button onClick={handleRestore} className="w-full py-3 rounded-xl font-bold text-sm bg-emerald-50 text-emerald-700 border border-emerald-200">
              ↩️ إرجاع المصدر
            </button>
            <div className="border border-red-100 rounded-xl p-3 space-y-2">
              <p className="text-xs font-bold text-red-600">حذف نهائي</p>
              {linkedLessons > 0 && (
                <div>
                  <p className="text-[11px] font-medium text-gray-700 mb-1">انقل الدروس على</p>
                  <div className="flex flex-wrap gap-1.5">
                    <button onClick={() => setMoveTo('')}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold ${!moveTo ? 'bg-gray-700 text-white' : 'bg-gray-100 text-gray-600'}`}>
                      بدون نقل
                    </button>
                    {app.incomeSources.filter(s => s.id !== sourceId).map(s => (
                      <button key={s.id} onClick={() => setMoveTo(s.id)}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold ${moveTo === s.id ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-600'}`}>
                        {s.nameAr}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <button onClick={handleHardDelete}
                className={`w-full py-3 rounded-xl font-bold text-sm ${confirmHard ? 'bg-red-600 text-white' : 'bg-red-50 text-red-600 border border-red-200'}`}>
                {confirmHard ? '⚠️ تأكيد الحذف النهائي' : '🗑️ حذف نهائي'}
              </button>
              {confirmHard && <p className="text-[11px] text-gray-500">{hardDeleteSummary}</p>}
            </div>
          </div>
        ))}
        {isCenter && <p className="text-[11px] text-gray-400">السناتر مش بتتحذف من هنا.</p>}
      </div>
    </Modal>
  );
}
