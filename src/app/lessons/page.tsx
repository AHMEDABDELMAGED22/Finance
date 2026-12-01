'use client';

import { useState, useMemo, useEffect } from 'react';
import { useApp } from '@/contexts/AppContext';
import { formatCurrency, formatDate, getToday, getWalletIcon, getStatusLabel, getStatusColor } from '@/lib/utils';
import Modal from '@/components/Modal';
import * as db from '@/db/database';

export default function LessonsPage() {
  const app = useApp();
  const [filterSource, setFilterSource] = useState('all');
  const [showArchive, setShowArchive] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingLesson, setEditingLesson] = useState<string | null>(null);
  const [collectingLesson, setCollectingLesson] = useState<string | null>(null);
  const [showAcademyModal, setShowAcademyModal] = useState(false);
  const [curYear, setCurYear] = useState(2026);
  const [curMonth, setCurMonth] = useState(0);

  useEffect(() => {
    const n = new Date();
    setCurYear(n.getFullYear());
    setCurMonth(n.getMonth());
  }, []);

  const filteredLessons = useMemo(() => {
    let lessons = [...app.lessons].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    if (filterSource !== 'all') {
      lessons = lessons.filter(l => l.incomeSourceId === filterSource);
    }
    return lessons;
  }, [app.lessons, filterSource]);

  // الدروس المسددة باقيها بتخرج من القايمة الأساسية وبتتحسب في الأرشيف.
  const settledLessons = useMemo(() => filteredLessons.filter(db.isLessonSettled), [filteredLessons]);
  const listLessons = useMemo(
    () => (showArchive ? settledLessons : filteredLessons.filter(l => !db.isLessonSettled(l))),
    [filteredLessons, settledLessons, showArchive]
  );

  const monthLessons = filteredLessons.filter(l => {
    const d = new Date(l.date);
    return d.getFullYear() === curYear && d.getMonth() === curMonth;
  });

  const completedCount = monthLessons.filter(l => l.status === 'completed').length;
  const totalEarned = monthLessons.filter(l => l.status === 'completed').reduce((s, l) => s + l.amountEarned, 0);
  const totalReceived = monthLessons.filter(l => l.status === 'completed').reduce((s, l) => s + l.amountReceived, 0);
  const outstanding = totalEarned - totalReceived;

  // Period summaries for bimonthly sources
  const bimonthlyStats = useMemo(() => {
    const sources = app.incomeSources.filter(s => s.paymentSchedule === 'bimonthly' && s.isActive);
    const today = new Date();
    const day = today.getDate();
    const periodLabel = day <= 15 ? '1 - 15' : `16 - ${new Date(curYear, curMonth + 1, 0).getDate()}`;
    return sources.map(src => {
      const srcLessons = app.lessons.filter(l => {
        const d = new Date(l.date);
        if (d.getFullYear() !== curYear || d.getMonth() !== curMonth) return false;
        if (l.incomeSourceId !== src.id) return false;
        if (day <= 15) return d.getDate() <= 15;
        return d.getDate() > 15;
      }).filter(l => l.status === 'completed');
      return {
        source: src,
        period: periodLabel,
        count: srcLessons.length,
        earned: srcLessons.reduce((s, l) => s + l.amountEarned, 0),
        received: srcLessons.reduce((s, l) => s + l.amountReceived, 0),
      };
    });
  }, [app.lessons, app.incomeSources, curYear, curMonth]);

  // Package stats (Anas & Malek)
  const packageStats = useMemo(() => {
    const sources = app.incomeSources.filter(s => s.paymentSchedule === 'package' && s.isActive);
    return sources.map(src => {
      const allLessons = app.lessons.filter(l => l.incomeSourceId === src.id && l.status === 'completed');
      const totalCompleted = allLessons.length;
      const packageSize = src.packageLessons || 8;
      const currentPackageLessons = totalCompleted % packageSize || (totalCompleted > 0 ? packageSize : 0);
      return { source: src, totalCompleted, currentPackageLessons, packageSize, packageRate: src.packageRate || 0 };
    });
  }, [app.lessons, app.incomeSources]);

  return (
    <div className="px-4 pt-6 pb-24 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-gray-800">📚 الدروس</h1>
        <button onClick={() => setShowAddModal(true)}
          className="bg-emerald-600 text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-emerald-700 active:scale-95">
          + إضافة درس
        </button>
      </div>

      {app.outstandingPayments > 0 && (
        <button onClick={() => setShowAcademyModal(true)}
          className="w-full bg-amber-500 hover:bg-amber-600 text-white py-3 rounded-xl text-sm font-bold active:scale-[0.98] shadow-sm flex items-center justify-center gap-2">
          استلمت من الأكاديمية (دفعة واحدة)
        </button>
      )}

      {/* Month Summary */}
      <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
        <h3 className="text-sm font-medium text-gray-500 mb-3">ملخص الشهر الحالي</h3>
        <div className="grid grid-cols-2 gap-3">
          <div className="text-center">
            <p className="text-2xl font-bold text-emerald-600">{completedCount}</p>
            <p className="text-xs text-gray-500">درس مكتمل</p>
          </div>
          <div className="text-center">
            <p className="text-2xl font-bold text-green-600">{formatCurrency(totalEarned)}</p>
            <p className="text-xs text-gray-500">إجمالي المستحق</p>
          </div>
          <div className="text-center">
            <p className="text-2xl font-bold text-blue-600">{formatCurrency(totalReceived)}</p>
            <p className="text-xs text-gray-500">تم استلامه</p>
          </div>
          <div className="text-center">
            <p className={`text-2xl font-bold ${outstanding > 0 ? 'text-amber-600' : 'text-gray-400'}`}>{formatCurrency(outstanding)}</p>
            <p className="text-xs text-gray-500">باقي لم يُستلم</p>
          </div>
        </div>
      </div>

      {/* Bimonthly Period Summaries */}
      {bimonthlyStats.length > 0 && (
        <div>
          <h3 className="text-sm font-bold text-gray-700 mb-2">فترات الدفع (15 و 30)</h3>
          <div className="space-y-2">
            {bimonthlyStats.map(s => (
              <div key={s.source.id} className="bg-white rounded-xl p-3 shadow-sm border border-gray-100">
                <div className="flex justify-between items-center">
                  <div>
                    <p className="text-sm font-medium text-gray-800">{s.source.nameAr}</p>
                    <p className="text-xs text-gray-500">الفترة: {s.period} • {s.count} دروس</p>
                  </div>
                  <div className="text-left">
                    <p className="text-sm font-bold text-green-600">{formatCurrency(s.earned)}</p>
                    {s.earned > s.received && <p className="text-xs text-amber-600">باقي: {formatCurrency(s.earned - s.received)}</p>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Package Stats */}
      {packageStats.length > 0 && (
        <div>
          <h3 className="text-sm font-bold text-gray-700 mb-2">باقات الدروس</h3>
          {packageStats.map(s => (
            <div key={s.source.id} className="bg-white rounded-xl p-3 shadow-sm border border-gray-100">
              <div className="flex justify-between items-center mb-2">
                <p className="text-sm font-medium text-gray-800">{s.source.nameAr}</p>
                <p className="text-sm font-bold text-blue-600">{formatCurrency(s.packageRate)} / {s.packageSize} دروس</p>
              </div>
              <div className="w-full bg-gray-100 rounded-full h-3">
                <div className="bg-blue-500 h-3 rounded-full transition-all" style={{ width: `${(s.currentPackageLessons / s.packageSize) * 100}%` }} />
              </div>
              <p className="text-xs text-gray-500 mt-1">{s.currentPackageLessons} من {s.packageSize} دروس في الباقة الحالية</p>
            </div>
          ))}
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex gap-2 overflow-x-auto hide-scrollbar pb-1">
        <button onClick={() => setFilterSource('all')}
          className={`px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${filterSource === 'all' ? 'bg-emerald-500 text-white' : 'bg-white text-gray-600 border border-gray-200'}`}>
          الكل
        </button>
        {app.incomeSources.filter(s => s.isActive && s.paymentSchedule !== 'fixed_amount').map(s => (
          <button key={s.id} onClick={() => setFilterSource(s.id)}
            className={`px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${filterSource === s.id ? 'bg-emerald-500 text-white' : 'bg-white text-gray-600 border border-gray-200'}`}>
            {s.nameAr}
          </button>
        ))}
        <button onClick={() => setShowArchive(v => !v)}
          className={`px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${showArchive ? 'bg-gray-700 text-white' : 'bg-white text-gray-600 border border-gray-200'}`}>
          🗄️ الأرشيف{settledLessons.length > 0 ? ` (${settledLessons.length})` : ''}
        </button>
      </div>

      {showArchive && (
        <p className="text-[11px] text-gray-500">دي الدروس اللي باقيها خلص. محفوظة زي ما هي، وبتشوفها هنا وقت ما تحتاج.</p>
      )}

      {/* Lessons List */}
      <div className="space-y-2">
        {listLessons.length === 0 ? (
          <div className="text-center py-12 text-gray-400">
            <p className="text-4xl mb-2">📚</p>
            <p>{showArchive ? 'مفيش دروس في الأرشيف' : 'لا توجد دروس بعد'}</p>
          </div>
        ) : (
          listLessons.map(lesson => {
            const source = app.incomeSources.find(s => s.id === lesson.incomeSourceId);
            const outstanding = lesson.amountEarned - lesson.amountReceived;
            return (
              <div key={lesson.id} onClick={() => setEditingLesson(lesson.id)}
                className="bg-white rounded-xl p-4 shadow-sm border border-gray-100 active:bg-gray-50 cursor-pointer">
                <div className="flex justify-between items-start">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <p className="text-sm font-medium text-gray-800">{lesson.studentName || lesson.subject}</p>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${getStatusColor(lesson.status)}`}>
                        {getStatusLabel(lesson.status)}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500">{source?.nameAr} • {formatDate(lesson.date)}</p>
                    {lesson.notes && <p className="text-xs text-gray-400 mt-1">{lesson.notes}</p>}
                  </div>
                  <div className="text-left">
                    {lesson.status === 'completed' && (
                      <>
                        <p className="text-sm font-bold text-green-600">{formatCurrency(lesson.amountEarned)}</p>
                        {outstanding > 0 && (
                          <p className="text-xs text-amber-600">باقي: {formatCurrency(outstanding)}</p>
                        )}
                        {outstanding > 0 && (
                          <button
                            onClick={(e) => { e.stopPropagation(); setCollectingLesson(lesson.id); }}
                            className="mt-1.5 bg-emerald-600 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg active:scale-95"
                          >
                            💵 استلمت الباقي
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add Modal */}
      <AddLessonModal isOpen={showAddModal} onClose={() => setShowAddModal(false)} />

      {/* Edit Modal */}
      {editingLesson && (
        <EditLessonModal lessonId={editingLesson} onClose={() => setEditingLesson(null)} />
      )}

      {/* Collect the rest of a lesson's money */}
      {collectingLesson && (
        <CollectLessonModal lessonId={collectingLesson} onClose={() => setCollectingLesson(null)} />
      )}

      {/* Collect everything an academy owes in one transfer */}
      {showAcademyModal && (
        <CollectFromAcademyModal onClose={() => setShowAcademyModal(false)} />
      )}
    </div>
  );
}

function AddLessonModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const app = useApp();
  const [date, setDate] = useState(getToday());
  const [sourceId, setSourceId] = useState('');
  const [studentName, setStudentName] = useState('');
  const [subject, setSubject] = useState('');
  const [status, setStatus] = useState<'completed' | 'cancelled' | 'postponed'>('completed');
  const [earned, setEarned] = useState('');
  const [received, setReceived] = useState('');
  const [centerShare, setCenterShare] = useState('');
  const [walletId, setWalletId] = useState('wallet_cash');
  const [notes, setNotes] = useState('');

  const selectedSource = app.incomeSources.find(s => s.id === sourceId);
  const showCenterShare = selectedSource && (selectedSource.type === 'center_student_pays' || selectedSource.type === 'self_collect');

  const handleSave = () => {
    if (!sourceId || !studentName) return;
    app.addLesson({
      date, studentId: '', studentName, subject,
      incomeSourceId: sourceId, status,
      amountEarned: parseFloat(earned) || 0,
      amountReceived: status === 'completed' ? (parseFloat(received) || 0) : 0,
      paymentWalletId: parseFloat(received) > 0 && status === 'completed' ? walletId : undefined,
      centerShare: parseFloat(centerShare) || 0, notes,
    });
    setStudentName(''); setSubject(''); setEarned(''); setReceived('');
    setCenterShare(''); setNotes(''); setStatus('completed'); setSourceId('');
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="تسجيل درس جديد">
      <div className="space-y-3">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">التاريخ</label>
          <input type="date" value={date} onChange={e => setDate(e.target.value)}
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">مصدر الدخل *</label>
          <select value={sourceId} onChange={e => setSourceId(e.target.value)}
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500">
            <option value="">— اختر —</option>
            {app.incomeSources.filter(s => s.isActive && s.paymentSchedule !== 'fixed_amount').map(s => (
              <option key={s.id} value={s.id}>{s.nameAr}</option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">اسم الطالب *</label>
            <input type="text" value={studentName} onChange={e => setStudentName(e.target.value)}
              className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">المادة</label>
            <input type="text" value={subject} onChange={e => setSubject(e.target.value)}
              className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">الحالة</label>
          <div className="grid grid-cols-3 gap-2">
            {[
              { v: 'completed' as const, l: 'مكتمل', c: 'bg-green-500' },
              { v: 'cancelled' as const, l: 'ملغي', c: 'bg-red-500' },
              { v: 'postponed' as const, l: 'مؤجل', c: 'bg-yellow-500' },
            ].map(s => (
              <button key={s.v} onClick={() => setStatus(s.v)}
                className={`p-2 rounded-xl text-sm font-medium transition-colors ${status === s.v ? `${s.c} text-white` : 'bg-gray-100 text-gray-600'}`}>
                {s.l}
              </button>
            ))}
          </div>
        </div>
        {status === 'completed' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">المبلغ المستحق</label>
                <input type="number" value={earned} onChange={e => setEarned(e.target.value)} placeholder="0"
                  className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">المبلغ المستلم</label>
                <input type="number" value={received} onChange={e => setReceived(e.target.value)} placeholder="0"
                  className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
            </div>
            {showCenterShare && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">نصيب السنتر / الإيجار</label>
                <input type="number" value={centerShare} onChange={e => setCenterShare(e.target.value)} placeholder="0"
                  className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
            )}
            {parseFloat(received) > 0 && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">طريقة الاستلام</label>
                <div className="grid grid-cols-3 gap-2">
                  {app.wallets.map(w => (
                    <button key={w.id} onClick={() => setWalletId(w.id)}
                      className={`p-2 rounded-xl text-center text-xs font-medium transition-colors ${walletId === w.id ? 'bg-emerald-500 text-white' : 'bg-gray-100 text-gray-600'}`}>
                      <span className="text-sm block">{getWalletIcon(w.type)}</span>{w.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">ملاحظات</label>
          <input type="text" value={notes} onChange={e => setNotes(e.target.value)}
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500" />
        </div>
        <button onClick={handleSave}
          className="w-full bg-blue-600 text-white py-4 rounded-xl font-bold text-base active:scale-[0.98] transition-all disabled:opacity-50"
          disabled={!sourceId || !studentName}>
          حفظ الدرس
        </button>
      </div>
    </Modal>
  );
}

function EditLessonModal({ lessonId, onClose }: { lessonId: string; onClose: () => void }) {
  const app = useApp();
  const lesson = app.lessons.find(l => l.id === lessonId);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editEarned, setEditEarned] = useState<string>(lesson ? String(lesson.amountEarned) : '');

  if (!lesson) return null;

  const source = app.incomeSources.find(s => s.id === lesson.incomeSourceId);
  const newEarned = parseFloat(editEarned);
  const earnedValid = !isNaN(newEarned) && newEarned >= lesson.amountReceived;
  const earnedChanged = !isNaN(newEarned) && newEarned !== lesson.amountEarned;
  const handleSaveEarned = () => {
    if (!earnedValid || !earnedChanged) return;
    app.updateLesson(lessonId, { amountEarned: newEarned });
    onClose();
  };

  const handleDelete = () => {
    if (!confirmDelete) { setConfirmDelete(true); return; }
    app.deleteLesson(lessonId);
    onClose();
  };

  return (
    <Modal isOpen={true} onClose={onClose} title="تفاصيل الدرس">
      <div className="space-y-3">
        <div className="bg-gray-50 rounded-xl p-4 space-y-2">
          <div className="flex justify-between">
            <span className="text-sm text-gray-500">التاريخ</span>
            <span className="text-sm font-medium">{formatDate(lesson.date)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-sm text-gray-500">الطالب</span>
            <span className="text-sm font-medium">{lesson.studentName}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-sm text-gray-500">المصدر</span>
            <span className="text-sm font-medium">{source?.nameAr}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-sm text-gray-500">المادة</span>
            <span className="text-sm font-medium">{lesson.subject || '—'}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-sm text-gray-500">الحالة</span>
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${getStatusColor(lesson.status)}`}>{getStatusLabel(lesson.status)}</span>
          </div>
          {lesson.status === 'completed' && (
            <>
              <div className="flex justify-between">
                <span className="text-sm text-gray-500">المستحق</span>
                <span className="text-sm font-bold text-green-600">{formatCurrency(lesson.amountEarned)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-gray-500">المستلم</span>
                <span className="text-sm font-bold text-blue-600">{formatCurrency(lesson.amountReceived)}</span>
              </div>
              {lesson.amountEarned > lesson.amountReceived && (
                <div className="flex justify-between">
                  <span className="text-sm text-gray-500">باقي</span>
                  <span className="text-sm font-bold text-amber-600">{formatCurrency(lesson.amountEarned - lesson.amountReceived)}</span>
                </div>
              )}
            </>
          )}
          {lesson.notes && (
            <div className="flex justify-between">
              <span className="text-sm text-gray-500">ملاحظات</span>
              <span className="text-sm">{lesson.notes}</span>
            </div>
          )}
        </div>
        {lesson.status === 'completed' && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 space-y-2">
            <label className="block text-sm font-bold text-gray-700">تعديل المبلغ المستحق</label>
            <input type="number" inputMode="decimal" value={editEarned} onChange={e => setEditEarned(e.target.value)}
              className="w-full p-3 border border-gray-200 rounded-xl text-lg font-bold text-center outline-none focus:ring-2 focus:ring-emerald-500" />
            {!isNaN(newEarned) && newEarned < lesson.amountReceived && (
              <p className="text-xs text-red-600">المبلغ أقل من المستلم ({formatCurrency(lesson.amountReceived)}). مينفعش.</p>
            )}
            <button onClick={handleSaveEarned} disabled={!earnedValid || !earnedChanged}
              className="w-full bg-emerald-600 text-white py-3 rounded-xl font-bold disabled:opacity-40 active:scale-[0.98]">
              حفظ المبلغ
            </button>
            <p className="text-[11px] text-gray-500">بيغيّر المستحق بس. المستلم والمحافظ ما بيتغيروش.</p>
          </div>
        )}
        <button onClick={handleDelete}
          className={`w-full py-3 rounded-xl font-bold text-base transition-all ${confirmDelete ? 'bg-red-600 text-white' : 'bg-red-50 text-red-600 border border-red-200'}`}>
          {confirmDelete ? 'تأكيد الحذف' : '🗑️ حذف الدرس'}
        </button>
      </div>
    </Modal>
  );
}

// ============== Collect the remaining amount of a lesson ==============
function CollectLessonModal({ lessonId, onClose }: { lessonId: string; onClose: () => void }) {
  const app = useApp();
  const lesson = app.lessons.find(l => l.id === lessonId);
  const [walletId, setWalletId] = useState('wallet_cash');
  const [receiptDate, setReceiptDate] = useState(getToday());

  if (!lesson) return null;

  const outstanding = Math.max(0, lesson.amountEarned - lesson.amountReceived);

  const handleSave = () => {
    db.collectLessonRemaining(lessonId, walletId, receiptDate || getToday());
    app.refreshData();
    onClose();
  };

  return (
    <Modal isOpen={true} onClose={onClose} title="💵 استلام الباقي">
      <div className="space-y-4">
        <div className="bg-gray-50 rounded-xl p-3 space-y-1.5 text-sm">
          <div className="flex justify-between">
            <span className="text-gray-500">الطالب</span>
            <span className="font-medium">{lesson.studentName || lesson.subject}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-500">المستحق</span>
            <span className="font-bold text-green-600">{formatCurrency(lesson.amountEarned)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-500">المستلم قبل كده</span>
            <span className="font-bold text-blue-600">{formatCurrency(lesson.amountReceived)}</span>
          </div>
          <div className="flex justify-between border-t border-gray-200 pt-1.5">
            <span className="font-bold text-gray-700">هتستلم دلوقتي</span>
            <span className="font-extrabold text-amber-600">{formatCurrency(outstanding)}</span>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">الفلوس داخلة على محفظة</label>
          <div className="grid grid-cols-3 gap-2">
            {app.wallets.map(w => (
              <button key={w.id} onClick={() => setWalletId(w.id)}
                className={`p-2.5 rounded-xl text-center text-xs font-medium transition-colors ${walletId === w.id ? 'bg-emerald-500 text-white' : 'bg-gray-100 text-gray-600'}`}>
                <span className="text-sm block">{getWalletIcon(w.type)}</span>{w.name}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">تاريخ الاستلام</label>
          <input
            type="date"
            value={receiptDate}
            max={getToday()}
            onChange={(e) => setReceiptDate(e.target.value)}
            className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-3 text-sm"
          />
          <p className="text-[11px] text-gray-400 mt-1">تقدر تختار أي يوم قديم. الفلوس هتتحسب على شهر التاريخ ده.</p>
        </div>

        <button onClick={handleSave} disabled={outstanding <= 0 || !receiptDate}
          className="w-full bg-emerald-600 text-white py-4 rounded-xl font-bold disabled:opacity-50 active:scale-[0.98]">
          تأكيد الاستلام
        </button>
      </div>
    </Modal>
  );
}

// ============== Collect one transfer that covers many lessons ==============
function CollectFromAcademyModal({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const [walletId, setWalletId] = useState('wallet_cash');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  // Every source that still has unpaid lessons, with how much is left on it.
  const openSources = useMemo(() => {
    return app.incomeSources
      .map(src => {
        const open = app.lessons.filter(l => l.incomeSourceId === src.id && l.status === 'completed' && l.amountEarned > l.amountReceived);
        const amount = open.reduce((sum, l) => sum + (l.amountEarned - l.amountReceived), 0);
        return { id: src.id, name: src.nameAr, type: src.type, count: open.length, amount };
      })
      .filter(s => s.count > 0);
  }, [app.incomeSources, app.lessons]);

  // Default: the sources the academy pays for (online), otherwise everything unpaid.
  const [selected, setSelected] = useState<string[]>(() => {
    const online = openSources.filter(s => s.type === 'online').map(s => s.id);
    return online.length > 0 ? online : openSources.map(s => s.id);
  });

  const included = app.lessons.filter(l =>
    l.status === 'completed' &&
    l.amountEarned > l.amountReceived &&
    selected.includes(l.incomeSourceId) &&
    (!from || l.date >= from) &&
    (!to || l.date <= to)
  );
  const total = included.reduce((sum, l) => sum + (l.amountEarned - l.amountReceived), 0);

  const toggle = (id: string) =>
    setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);

  const handleSave = () => {
    if (total <= 0) return;
    db.collectLessonsBulk(included.map(l => l.id), walletId, getToday(), 'استلام من الأكاديمية');
    app.refreshData();
    onClose();
  };

  return (
    <Modal isOpen={true} onClose={onClose} title="استلام من الأكاديمية">
      <div className="space-y-4">
        <p className="text-xs text-gray-500 leading-4">
          اختار الجهات اللي الأكاديمية بتدفع عنها، وكل درس لسه فيه باقي هيتقفل مرة واحدة.
        </p>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-sm font-medium text-gray-700">الجهات / المجموعات</label>
            <button onClick={() => setSelected(selected.length === openSources.length ? [] : openSources.map(s => s.id))}
              className="text-[11px] text-emerald-600 font-bold">
              {selected.length === openSources.length ? 'إلغاء الكل' : 'تحديد الكل'}
            </button>
          </div>
          <div className="space-y-1.5 max-h-52 overflow-y-auto">
            {openSources.map(s => {
              const on = selected.includes(s.id);
              return (
                <button key={s.id} onClick={() => toggle(s.id)}
                  className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-xs text-right ${on ? 'bg-emerald-50 border-emerald-300' : 'bg-gray-50 border-gray-200'}`}>
                  <span className="flex items-center gap-2">
                    <span className={`w-4 h-4 rounded border flex items-center justify-center ${on ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-gray-300'}`}>{on ? '✓' : ''}</span>
                    <span className="font-bold text-gray-700">{s.name}</span>
                  </span>
                  <span className="text-gray-500">{s.count} درس · {formatCurrency(s.amount)}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">من تاريخ / إلى تاريخ (اختياري)</label>
          <div className="grid grid-cols-2 gap-2">
            <input type="date" value={from} onChange={e => setFrom(e.target.value)}
              className="w-full p-2.5 border border-gray-200 rounded-xl text-xs outline-none" />
            <input type="date" value={to} onChange={e => setTo(e.target.value)}
              className="w-full p-2.5 border border-gray-200 rounded-xl text-xs outline-none" />
          </div>
          <p className="text-[11px] text-gray-400 mt-1">سيبهم فاضيين لو عايز كل اللي لسه متحصلش.</p>
        </div>

        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] text-amber-800">هتستلم دلوقتي ({included.length} درس)</p>
            <p className="text-xl font-extrabold text-amber-700">{formatCurrency(total)}</p>
          </div>
          <span className="text-2xl">💵</span>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">الفلوس داخلة على محفظة</label>
          <div className="grid grid-cols-3 gap-2">
            {app.wallets.map(w => (
              <button key={w.id} onClick={() => setWalletId(w.id)}
                className={`p-2.5 rounded-xl text-center text-xs font-medium transition-colors ${walletId === w.id ? 'bg-emerald-500 text-white' : 'bg-gray-100 text-gray-600'}`}>
                <span className="text-sm block">{getWalletIcon(w.type)}</span>{w.name}
              </button>
            ))}
          </div>
        </div>

        <button onClick={handleSave} disabled={total <= 0}
          className="w-full bg-emerald-600 text-white py-4 rounded-xl font-bold disabled:opacity-50 active:scale-[0.98]">
          تأكيد استلام {formatCurrency(total)}
        </button>
      </div>
    </Modal>
  );
}
