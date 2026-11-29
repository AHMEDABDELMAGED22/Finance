'use client';

import { useEffect, useState, useCallback } from 'react';
import { formatCurrency } from '@/lib/utils';
import Modal from '@/components/Modal';
import * as db from '@/db/database';
import { Holding, HoldingKind, MarketRates } from '@/db/types';

type KindInfo = { kind: HoldingKind; label: string; icon: string; unit: string };

const KINDS: KindInfo[] = [
  { kind: 'gold_pound', label: 'جنيه ذهب', icon: '🪙', unit: 'جنيه' },
  { kind: 'gold_21', label: 'ذهب عيار 21', icon: '🥇', unit: 'جرام' },
  { kind: 'gold_24', label: 'ذهب عيار 24', icon: '🥇', unit: 'جرام' },
  { kind: 'gold_18', label: 'ذهب عيار 18', icon: '🥇', unit: 'جرام' },
  { kind: 'usd', label: 'دولار', icon: '💵', unit: 'دولار' },
  { kind: 'custom', label: 'أصل آخر', icon: '📦', unit: 'وحدة' },
];

const RATES_CACHE_KEY = 'mmm_rates_cache';
/** Making + stamp on one gold pound (77 EGP per gram x 8), from his dealer quote. */
const DEFAULT_MAKING = 616;
/** What the dealer gives back per pound on a sealed resale (24 EGP per gram x 8). */
const DEFAULT_REFUND = 192;

function kindInfo(kind: HoldingKind): KindInfo {
  return KINDS.find(k => k.kind === kind) || KINDS[KINDS.length - 1];
}

function fmtNum(n: number): string {
  return new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 2 }).format(n);
}

/** EGP amount with an explicit number of decimals (prices need 2, totals don't). */
function fmtMoney(n: number, decimals = 0): string {
  return new Intl.NumberFormat('ar-EG', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(n) + ' ج.م';
}

function fmtPct(n: number): string {
  return new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 1 }).format(n);
}

/** Dollars are quoted with piasters, gold is not. */
function priceDecimals(kind: HoldingKind): number {
  return kind === 'usd' ? 2 : 0;
}

/** Price of one unit today, or null when we have no price for it. */
function rateFor(kind: HoldingKind, rates: MarketRates | null, making = DEFAULT_MAKING): number | null {
  if (!rates) return null;
  switch (kind) {
    // A pound is 8 grams of 21k plus the shop's making charge.
    case 'gold_pound':
      return rates.gold21 !== null
        ? Math.round((rates.gold21 * 8 + making) * 100) / 100
        : rates.goldPound;
    case 'gold_21': return rates.gold21;
    case 'gold_24': return rates.gold24;
    case 'gold_18': return rates.gold18;
    case 'usd': return rates.usdEgp;
    default: return null;
  }
}

/**
 * What he would get for one unit today. For a pound that is the gold value plus
 * only the part of the making/stamp the dealer refunds on a sealed resale.
 */
function resaleRate(kind: HoldingKind, rates: MarketRates | null, refund = DEFAULT_REFUND): number | null {
  if (!rates) return null;
  if (kind === 'gold_pound') {
    return rates.gold21 !== null
      ? Math.round((rates.gold21 * 8 + refund) * 100) / 100
      : rates.goldPound;
  }
  return rateFor(kind, rates);
}

type Valued = { holding: Holding; value: number; priced: boolean; unitPrice: number | null };

function valueOf(holding: Holding, rates: MarketRates | null, refund = DEFAULT_REFUND): Valued {
  if (holding.kind === 'custom') {
    const price = holding.manualPricePerUnit;
    if (typeof price === 'number' && price > 0) {
      return { holding, value: holding.quantity * price, priced: true, unitPrice: price };
    }
    return { holding, value: holding.quantity * holding.buyPricePerUnit, priced: false, unitPrice: null };
  }
  const price = resaleRate(holding.kind, rates, refund);
  if (price === null) {
    // No price today: show it at cost so the total stays honest, and say so.
    return { holding, value: holding.quantity * holding.buyPricePerUnit, priced: false, unitPrice: null };
  }
  return { holding, value: holding.quantity * price, priced: true, unitPrice: price };
}

function timeLabel(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('ar-EG', { hour: '2-digit', minute: '2-digit' }).format(d);
}

function dateTimeLabel(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('ar-EG', {
    timeZone: 'Africa/Cairo',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export default function InvestmentsPage() {
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [rates, setRates] = useState<MarketRates | null>(null);
  const [ratesState, setRatesState] = useState<'loading' | 'ok' | 'error'>('loading');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Holding | null>(null);
  const [seedKind, setSeedKind] = useState<HoldingKind>('gold_pound');
  const [making, setMaking] = useState<number>(DEFAULT_MAKING);
  const [makingText, setMakingText] = useState<string>(String(DEFAULT_MAKING));
  const [refund, setRefund] = useState<number>(DEFAULT_REFUND);
  const [refundText, setRefundText] = useState<string>(String(DEFAULT_REFUND));

  const loadRates = useCallback(async () => {
    setRatesState('loading');
    // Last good snapshot from this device, so the page still works offline.
    try {
      const cached = localStorage.getItem(RATES_CACHE_KEY);
      if (cached) setRates(JSON.parse(cached) as MarketRates);
    } catch {
      // ignore a broken cache
    }
    try {
      const res = await fetch('/api/rates', { cache: 'no-store' });
      if (!res.ok) throw new Error('bad status');
      const data = (await res.json()) as MarketRates;
      setRates(data);
      setRatesState('ok');
      try {
        localStorage.setItem(RATES_CACHE_KEY, JSON.stringify(data));
      } catch {
        // ignore quota errors
      }
    } catch {
      setRatesState('error');
    }
  }, []);

  useEffect(() => {
    setHoldings(db.getHoldings());
    const settings = db.getSettings();
    if (typeof settings.goldPoundMaking === 'number' && settings.goldPoundMaking >= 0) {
      setMaking(settings.goldPoundMaking);
      setMakingText(String(settings.goldPoundMaking));
    }
    if (typeof settings.goldPoundResaleRefund === 'number' && settings.goldPoundResaleRefund >= 0) {
      setRefund(settings.goldPoundResaleRefund);
      setRefundText(String(settings.goldPoundResaleRefund));
    }
    loadRates();
  }, [loadRates]);

  const handleMakingChange = (raw: string) => {
    setMakingText(raw);
    const value = parseFloat(raw.replace(',', '.'));
    if (isNaN(value) || value < 0) return;
    setMaking(value);
    db.updateSettings({ goldPoundMaking: value });
  };

  const handleRefundChange = (raw: string) => {
    setRefundText(raw);
    const value = parseFloat(raw.replace(',', '.'));
    if (isNaN(value) || value < 0) return;
    setRefund(value);
    db.updateSettings({ goldPoundResaleRefund: value });
  };

  const valued = holdings.map(h => valueOf(h, rates, refund));
  const poundBuy = rateFor('gold_pound', rates, making);
  const poundResale = resaleRate('gold_pound', rates, refund);
  const invested = holdings.reduce((sum, h) => sum + h.quantity * h.buyPricePerUnit, 0);
  const currentValue = valued.reduce((sum, v) => sum + v.value, 0);
  const profit = currentValue - invested;
  const profitPct = invested > 0 ? (profit / invested) * 100 : 0;
  const unpriced = valued.filter(v => !v.priced).length;

  const openAdd = (kind: HoldingKind = 'gold_pound') => {
    setEditing(null);
    setShowForm(true);
    setSeedKind(kind);
  };

  const openEdit = (holding: Holding) => {
    setEditing(holding);
    setShowForm(true);
  };

  const handleSaved = () => {
    setHoldings(db.getHoldings());
    setShowForm(false);
    setEditing(null);
  };

  return (
    <div className="px-4 pt-6 pb-24 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-gray-800">📈 استثماري</h1>
        <button
          onClick={loadRates}
          className="text-sm font-medium text-emerald-600 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl active:scale-95"
        >
          {ratesState === 'loading' ? '⏳ جاري التحديث' : '🔄 تحديث الأسعار'}
        </button>
      </div>

      {/* Summary */}
      <div className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100">
        <p className="text-xs text-gray-500 mb-1">قيمة الاستثمارات النهاردة</p>
        <p className="text-3xl font-bold text-gray-800">{formatCurrency(currentValue)}</p>
        <div className="flex items-center justify-between mt-3 pt-3 border-t border-gray-50">
          <div>
            <p className="text-[11px] text-gray-400">إجمالي اللي دفعته</p>
            <p className="text-sm font-medium text-gray-700">{formatCurrency(invested)}</p>
          </div>
          {invested > 0 && (
          <div className="text-left">
            <p className="text-[11px] text-gray-400">{profit >= 0 ? 'مكسب' : 'خسارة'}</p>
            <p className={`text-sm font-bold ${profit >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
              {profit >= 0 ? '▲' : '▼'} {formatCurrency(Math.abs(profit))}
              {' '}
              <span className="text-xs font-medium">{fmtPct(Math.abs(profitPct))}٪</span>
            </p>
          </div>
          )}
        </div>
      </div>

      {/* Today's prices */}
      <div className="bg-white rounded-xl p-3 shadow-sm border border-gray-100">
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-medium text-gray-500">أسعار النهاردة</p>
          <p className="text-[10px] text-gray-400">
            {rates ? `بيانات السوق ${timeLabel(rates.updatedAt)}` : '—'}
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <PriceChip label="دولار" value={rates?.usdEgp ?? null} decimals={2} />
          <PriceChip label="جنيه ذهب" value={poundResale} />
          <PriceChip label="ذهب 21 (جرام)" value={rates?.gold21 ?? null} />
        </div>

        <div className="mt-2 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-medium text-amber-800">🌍 الأونصة عالميا (دولار)</p>
            <p className="text-sm font-bold text-amber-900" dir="ltr">
              {rates?.goldOunceUsd != null ? `$${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(rates.goldOunceUsd)}` : '—'}
            </p>
          </div>
          <p className="text-[10px] text-amber-700 mt-0.5">
            سعر الذهب العالمي (XAU/USD) للأونصة التروي — المصدر: Swissquote (سعر فوري)
            {rates?.goldOunceAt ? ` — ${dateTimeLabel(rates.goldOunceAt)}` : ''}
          </p>
        </div>

        {rates?.gold21 != null && (
          <div className="text-[10px] text-gray-500 mt-2 leading-5">
            <p>
              الجنيه شراء = {fmtMoney(rates.gold21)} × ٨ + {fmtMoney(making)} ={' '}
              <span className="font-bold text-gray-700">{fmtMoney(poundBuy ?? 0)}</span>
            </p>
            <p>
              الجنيه لو بعته مقفول = {fmtMoney(rates.gold21)} × ٨ + {fmtMoney(refund)} ={' '}
              <span className="font-bold text-emerald-700">{fmtMoney(poundResale ?? 0)}</span>
            </p>
            {rates.goldPound !== null && (
              <p>سعر السوق المعلن للجنيه: {fmtMoney(rates.goldPound)}</p>
            )}
          </div>
        )}

        <div className="mt-2 pt-2 border-t border-gray-50 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-medium text-gray-600">مصنعية + دمغة الجنيه</p>
              <p className="text-[10px] text-gray-400">٧٧ ج/جرام × ٨</p>
            </div>
            <input
              type="number"
              inputMode="decimal"
              value={makingText}
              onChange={e => handleMakingChange(e.target.value)}
              className="w-24 p-2 border border-gray-200 rounded-xl text-center text-sm font-bold outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-medium text-gray-600">المسترد لو بعته مقفول</p>
              <p className="text-[10px] text-gray-400">٢٤ ج/جرام × ٨ (مقفول) · المفتوح أقل</p>
            </div>
            <input
              type="number"
              inputMode="decimal"
              value={refundText}
              onChange={e => handleRefundChange(e.target.value)}
              className="w-24 p-2 border border-gray-200 rounded-xl text-center text-sm font-bold outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>

        {ratesState === 'error' && (
          <p className="text-[11px] text-amber-600 mt-2">
            تعذر تحديث الأسعار دلوقتي — بنحسب بآخر سعر محفوظ.
          </p>
        )}
        <p className="text-[10px] text-gray-400 mt-2">
          الدولار والجرام سعر التصريف (اللي تقدر تبيع بيه النهاردة)
          {rates?.source ? ` — ${rates.source}` : ''}
        </p>
      </div>

      {/* Holdings */}
      <section>
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-base font-bold text-gray-700">اللي معاك</h2>
          <button onClick={() => openAdd()} className="text-sm text-emerald-600 font-medium">+ إضافة</button>
        </div>

        {holdings.length === 0 ? (
          <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100 text-center space-y-3">
            <p className="text-3xl">🪙</p>
            <p className="text-sm text-gray-600">لسه مفيش حاجة مسجّلة</p>
            <p className="text-xs text-gray-400">سجّل اللي معاك من دهب أو دولار، والتطبيق يحسب قيمته النهاردة.</p>
            <div className="flex gap-2 justify-center pt-1">
              <button onClick={() => openAdd('gold_pound')}
                className="bg-emerald-600 text-white px-4 py-2 rounded-xl text-sm font-medium active:scale-95">
                + جنيه ذهب
              </button>
              <button onClick={() => openAdd('usd')}
                className="bg-gray-100 text-gray-700 px-4 py-2 rounded-xl text-sm font-medium active:scale-95">
                + دولار
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {valued.map(({ holding, value, priced, unitPrice }) => {
              const info = kindInfo(holding.kind);
              const cost = holding.quantity * holding.buyPricePerUnit;
              const diff = value - cost;
              const diffPct = cost > 0 ? (diff / cost) * 100 : 0;
              return (
                <div key={holding.id} className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <span className="text-2xl">{info.icon}</span>
                      <div>
                        <p className="text-sm font-bold text-gray-800">{holding.name}</p>
                        <p className="text-xs text-gray-500">
                          {fmtNum(holding.quantity)} {info.unit}
                          {unitPrice !== null ? ` × ${fmtMoney(unitPrice, priceDecimals(holding.kind))}` : ''}
                        </p>
                        {holding.kind === 'gold_pound' && unitPrice !== null && (
                          <p className="text-[10px] text-gray-400 mt-0.5">
                            (مقفول: جرام ٢١ × ٨ + {fmtMoney(refund)})
                            {' · '}
                            شراء النهاردة {fmtMoney(rateFor('gold_pound', rates, making) ?? 0)}
                          </p>
                        )}
                        {!priced && (
                          <p className="text-[10px] text-amber-600 mt-0.5">مفيش سعر متاح — محسوب بسعر الشراء</p>
                        )}
                      </div>
                    </div>
                    <button onClick={() => openEdit(holding)}
                      className="bg-gray-100 text-gray-600 px-2.5 py-1.5 rounded-lg text-xs font-medium hover:bg-gray-200">
                      ✏️
                    </button>
                  </div>
                  <div className="flex items-end justify-between mt-3 pt-3 border-t border-gray-50">
                    <div>
                      <p className="text-[11px] text-gray-400">دفعت</p>
                      <p className="text-sm font-medium text-gray-700">{formatCurrency(cost)}</p>
                    </div>
                    <div className="text-center">
                      <p className="text-[11px] text-gray-400">قيمته النهاردة</p>
                      <p className="text-sm font-bold text-gray-800">{formatCurrency(value)}</p>
                    </div>
                    <div className="text-left">
                      <p className="text-[11px] text-gray-400">{diff >= 0 ? 'مكسب' : 'خسارة'}</p>
                      <p className={`text-sm font-bold ${diff >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                        {diff >= 0 ? '+' : '−'}{formatCurrency(Math.abs(diff))}
                        {' '}
                        <span className="text-[10px] font-medium">{fmtPct(Math.abs(diffPct))}٪</span>
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
            {unpriced > 0 && (
              <p className="text-[11px] text-gray-400 text-center">
                {unpriced} أصل محسوب بسعر الشراء لحد ما السعر يرجع.
              </p>
            )}
          </div>
        )}
      </section>

      <p className="text-[11px] text-gray-400 text-center px-4">
        الاستثمارات سجل لقيمة اللي معاك، مش بتتخصم من المحافظ ومش بتتحسب دخل.
      </p>

      <HoldingModal
        isOpen={showForm}
        onClose={() => { setShowForm(false); setEditing(null); }}
        editing={editing}
        seedKind={seedKind}
        rates={rates}
        making={making}
        refund={refund}
        onSaved={handleSaved}
      />
    </div>
  );
}

function PriceChip({ label, value, decimals = 0 }: { label: string; value: number | null; decimals?: number }) {
  return (
    <div className="bg-gray-50 rounded-xl py-2">
      <p className="text-[10px] text-gray-500">{label}</p>
      <p className="text-sm font-bold text-gray-800">{value !== null ? fmtMoney(value, decimals) : '—'}</p>
    </div>
  );
}

function HoldingModal({
  isOpen,
  onClose,
  editing,
  seedKind,
  rates,
  making,
  refund,
  onSaved,
}: {
  isOpen: boolean;
  onClose: () => void;
  editing: Holding | null;
  seedKind: HoldingKind;
  rates: MarketRates | null;
  making: number;
  refund: number;
  onSaved: () => void;
}) {
  const [kind, setKind] = useState<HoldingKind>('gold_pound');
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [buyPrice, setBuyPrice] = useState('');
  const [buyDate, setBuyDate] = useState('');
  const [manualPrice, setManualPrice] = useState('');
  const [notes, setNotes] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Reset the form every time the modal opens.
  useEffect(() => {
    if (!isOpen) return;
    setConfirmDelete(false);
    if (editing) {
      setKind(editing.kind);
      setName(editing.name);
      setQuantity(String(editing.quantity));
      setBuyPrice(String(editing.buyPricePerUnit));
      setBuyDate(editing.buyDate || '');
      setManualPrice(editing.manualPricePerUnit ? String(editing.manualPricePerUnit) : '');
      setNotes(editing.notes || '');
    } else {
      const info = kindInfo(seedKind);
      const rate = rateFor(seedKind, rates, making);
      setKind(seedKind);
      setName(info.label);
      setQuantity('');
      setBuyPrice(rate !== null ? String(Math.round(rate)) : '');
      setBuyDate('');
      setManualPrice('');
      setNotes('');
    }
    // `rates` is read only to prefill the buy price; leaving it out of the deps
    // stops a late price fetch from wiping what he already typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editing, seedKind]);

  const pickKind = (next: HoldingKind) => {
    setKind(next);
    setName(kindInfo(next).label);
    const rate = rateFor(next, rates, making);
    if (rate !== null) setBuyPrice(String(Math.round(rate)));
  };

  const parse = (raw: string): number => parseFloat(raw.replace(',', '.'));

  const qty = parse(quantity);
  const unitPrice = kind === 'custom' ? parse(manualPrice) : (rateFor(kind, rates, making) ?? NaN);
  const resaleUnit = kind === 'custom' ? parse(manualPrice) : (resaleRate(kind, rates, refund) ?? NaN);
  const preview = !isNaN(qty) && !isNaN(resaleUnit) ? qty * resaleUnit : null;
  const canSave = name.trim().length > 0 && !isNaN(qty) && qty > 0 && !isNaN(parse(buyPrice));

  const handleSave = () => {
    if (!canSave) return;
    const payload = {
      kind,
      name: name.trim(),
      quantity: qty,
      buyPricePerUnit: parse(buyPrice),
      buyDate: buyDate || undefined,
      manualPricePerUnit: kind === 'custom' && !isNaN(parse(manualPrice)) ? parse(manualPrice) : undefined,
      notes: notes.trim() || undefined,
    };
    if (editing) {
      db.updateHolding(editing.id, payload);
    } else {
      db.addHolding(payload);
    }
    onSaved();
  };

  const handleDelete = () => {
    if (!editing) return;
    if (!confirmDelete) { setConfirmDelete(true); return; }
    db.deleteHolding(editing.id);
    onSaved();
  };

  const info = kindInfo(kind);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={editing ? 'تعديل الأصل' : 'إضافة أصل'}>
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">النوع</label>
          <div className="grid grid-cols-2 gap-2">
            {KINDS.map(k => (
              <button key={k.kind} onClick={() => pickKind(k.kind)}
                className={`p-2.5 rounded-xl text-sm font-medium border text-center transition-colors ${
                  kind === k.kind
                    ? 'bg-emerald-500 text-white border-emerald-500'
                    : 'bg-gray-50 text-gray-700 border-gray-100'
                }`}>
                {k.icon} {k.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">الاسم</label>
          <input type="text" value={name} onChange={e => setName(e.target.value)}
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">الكمية ({info.unit})</label>
            <input type="number" inputMode="decimal" value={quantity} onChange={e => setQuantity(e.target.value)}
              placeholder="0"
              className="w-full p-3 border border-gray-200 rounded-xl text-sm text-center font-bold outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">سعر الشراء للوحدة</label>
            <input type="number" inputMode="decimal" value={buyPrice} onChange={e => setBuyPrice(e.target.value)}
              placeholder="0"
              className="w-full p-3 border border-gray-200 rounded-xl text-sm text-center font-bold outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>
        </div>

        {kind === 'custom' && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">السعر الحالي للوحدة</label>
            <input type="number" inputMode="decimal" value={manualPrice} onChange={e => setManualPrice(e.target.value)}
              placeholder="0"
              className="w-full p-3 border border-gray-200 rounded-xl text-sm text-center font-bold outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">تاريخ الشراء (اختياري)</label>
          <input type="date" value={buyDate} onChange={e => setBuyDate(e.target.value)}
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500" />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">ملاحظات (اختياري)</label>
          <input type="text" value={notes} onChange={e => setNotes(e.target.value)}
            placeholder="مثال: اشتريته من التوفيق"
            className="w-full p-3 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500" />
        </div>

        <div className="bg-gray-50 rounded-xl p-3 text-center">
          <p className="text-[11px] text-gray-500">
            {kind === 'custom' ? 'السعر الحالي اللي كتبته' : 'سعر الشراء النهاردة'}
          </p>
          <p className="text-sm font-bold text-gray-800">
            {unitPrice && !isNaN(unitPrice) ? fmtMoney(unitPrice, priceDecimals(kind)) : '—'}
          </p>
          {kind === 'gold_pound' && rates?.gold21 != null && (
            <p className="text-[10px] text-gray-400 mt-1">
              شراء: {fmtMoney(rates.gold21)} × ٨ + {fmtMoney(making)}
              {' · '}
              مقفول: {fmtMoney(resaleRate('gold_pound', rates, refund) ?? 0)}
              {rates.goldPound !== null ? ` · السوق ${fmtMoney(rates.goldPound)}` : ''}
            </p>
          )}
          {preview !== null && (
            <p className="text-xs text-emerald-600 font-medium mt-1">
              القيمة لو بعته: {formatCurrency(preview)}
            </p>
          )}
          {!isNaN(qty) && !isNaN(parse(buyPrice)) && (
            <p className="text-[11px] text-gray-500 mt-0.5">
              دفعت: {formatCurrency(qty * parse(buyPrice))}
            </p>
          )}
        </div>

        <button onClick={handleSave} disabled={!canSave}
          className="w-full bg-emerald-600 text-white py-4 rounded-xl font-bold disabled:opacity-50">
          {editing ? 'حفظ التعديل' : 'إضافة'}
        </button>

        {editing && (
          <button onClick={handleDelete}
            className={`w-full py-3 rounded-xl font-medium ${
              confirmDelete ? 'bg-red-600 text-white' : 'bg-red-50 text-red-600 border border-red-200'
            }`}>
            {confirmDelete ? '⚠️ تأكيد الحذف' : '🗑️ حذف الأصل'}
          </button>
        )}
      </div>
    </Modal>
  );
}
