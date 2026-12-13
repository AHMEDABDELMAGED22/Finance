'use client';

import Link from 'next/link';
import Modal from '@/components/Modal';
import { formatCurrency, formatDate } from '@/lib/utils';
import type { Transaction } from '@/db/types';

/**
 * A line that only shows money moving through a wallet: a book transfer, a repayment in
 * «ليا عند ناس», an amanah in «ماسكها لناس», or a wallet balance fix. The record behind it
 * lives on its own page, so it is edited and deleted from there, never from the list.
 */
export default function LedgerRowModal({
  txn,
  walletName,
  onClose,
}: {
  txn: Transaction | null;
  walletName?: string;
  onClose: () => void;
}) {
  if (!txn) return null;
  const moneyOut = txn.type === 'transfer';
  const source = txn.derivedFrom;

  return (
    <Modal isOpen={true} onClose={onClose} title="حركة على المحفظة">
      <div className="space-y-4">
        <div className="bg-gray-50 rounded-xl p-4 space-y-1 text-center">
          <p className={`text-2xl font-extrabold ${moneyOut ? 'text-red-600' : 'text-green-600'}`}>
            {moneyOut ? '-' : '+'}{formatCurrency(txn.amount)}
          </p>
          <p className="text-sm font-bold text-gray-800">{txn.description}</p>
          <p className="text-xs text-gray-500">
            {formatDate(txn.date)}{walletName ? ` • ${walletName}` : ''}
          </p>
        </div>

        {txn.countsAsIncome === false && (
          <p className="text-xs text-amber-700 bg-amber-50 rounded-lg p-2">
            دخلت المحفظة بس مش دخل، فمش محسوبة في الدخل.
          </p>
        )}
        {moneyOut && (
          <p className="text-xs text-blue-700 bg-blue-50 rounded-lg p-2">
            خرجت من المحفظة بس مش مصروف، فمش محسوبة في المصاريف.
          </p>
        )}

        <p className="text-xs text-gray-600 leading-relaxed">
          الحركة دي مسجّلة من صفحة «{source?.label || 'المحفظة'}»، وبتتعدل وبتتحذف من هناك — عشان الرصيد ما يتحركش مرتين.
        </p>

        {source?.href && (
          <Link
            href={source.href}
            className="block text-center w-full bg-emerald-600 text-white py-3 rounded-xl font-bold text-sm active:scale-[0.98]"
          >
            افتح صفحة «{source.label}»
          </Link>
        )}
      </div>
    </Modal>
  );
}
