// تصدير بيانات الطلبة: ملف CSV بكل طالب في السناتر الأربعة، مع مساره ودفع المذكرة.
import * as db from '@/db/database';
import { BookPayment, BookTrack, WalletType } from '@/db/types';
import { getToday } from '@/lib/utils';

/** Same four centers the centers page shows. */
const CENTER_IDS = ['src_farouk', 'src_manara', 'src_roya', 'src_4geeks'];

const METHOD_LABELS: Record<WalletType, string> = {
  instapay: 'إنستاباي',
  vodafone_cash: 'فودافون كاش',
  cash: 'كاش',
};

export const STUDENTS_CSV_HEADER = [
  'السنتر',
  'المجموعة',
  'اسم الطالب',
  'المسار',
  'دفع',
  'طريقة الدفع',
  'تاريخ الدفع',
  'السعر',
];

/** One CSV cell, quoted so commas and quotes inside a name stay put. */
function cell(value: string | number | null | undefined): string {
  const text = value == null ? '' : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

/**
 * Every active student in the four centers, one row each: center, group, name, track,
 * whether the book price was paid, how, when, and the price. First-secondary students are
 * listed too, but they do not take the book, so their payment and price cells stay empty.
 */
export function buildStudentsCsv(): { csv: string; count: number } {
  const sources = db.getIncomeSources();
  const overrides = db.getBookTrackOverrides();
  const payments: Record<string, BookPayment> = {};
  db.getBookPayments().forEach(p => { payments[p.studentId] = p; });
  const settings = db.getBookSettings();
  const priceOf = (track: BookTrack): number | null => {
    const v = track === 'langs' ? settings.langsPrice : settings.arabicPrice;
    return typeof v === 'number' && v > 0 ? v : null;
  };

  const lines: string[] = [];
  CENTER_IDS.forEach(centerId => {
    const centerName = sources.find(s => s.id === centerId)?.nameAr || centerId;
    const students = db.getCenterStudents(centerId)
      .filter(s => s.isActive)
      .sort((a, b) => (a.group || '').localeCompare(b.group || '', 'ar') || a.name.localeCompare(b.name, 'ar'));

    students.forEach(st => {
      const track: BookTrack = overrides[st.id] ?? db.bookTrackOfGroup(st.group);
      const payment = payments[st.id];
      const takesBook = db.isBookEligible(st);
      lines.push([
        centerName,
        st.group || '',
        st.name,
        track === 'langs' ? 'لغات' : 'عربي',
        payment ? 'نعم' : 'لأ',
        payment ? METHOD_LABELS[payment.method] ?? payment.method : '',
        payment ? payment.date : '',
        takesBook ? priceOf(track) ?? '' : '',
      ].map(cell).join(','));
    });
  });

  const csv = '\uFEFF' + [STUDENTS_CSV_HEADER.map(cell).join(','), ...lines].join('\r\n') + '\r\n';
  return { csv, count: lines.length };
}

/** Downloads students-export-YYYY-MM-DD.csv (UTF-8 with BOM, so Arabic opens right in Excel). */
export function downloadStudentsCsv(): number {
  const { csv, count } = buildStudentsCsv();
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `students-export-${getToday()}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return count;
}
