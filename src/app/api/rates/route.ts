import { NextResponse } from 'next/server';
import type { MarketRates } from '@/db/types';

// Prices move slowly; one fetch every 10 minutes is plenty and keeps us far
// below the free-tier limits of both sources.
const TTL_MS = 10 * 60 * 1000;

let cache: { at: number; data: MarketRates } | null = null;

async function getJson(url: string, timeoutMs = 8000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { accept: 'application/json', 'user-agent': 'falousi/1.0' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function num(value: unknown): number | null {
  return typeof value === 'number' && isFinite(value) && value > 0 ? Math.round(value * 100) / 100 : null;
}

/** Resale price: what a shop pays you for the gold today. */
function sellPrice(asset: any): number | null {
  return num(asset?.directions?.sell?.best?.value);
}

/** What a bank pays you for the foreign cash. */
function buyPrice(asset: any): number | null {
  return num(asset?.directions?.buy?.best?.value);
}

function worldPrice(asset: any): number | null {
  return num(asset?.global?.value);
}

/** Daleelak: one keyless feed with the Egyptian market prices. */
async function fromDaleelak(rates: MarketRates): Promise<boolean> {
  const feed = await getJson('https://getdaleelak.com/api/v1/feed.json');
  const assets: any[] = Array.isArray(feed?.assets) ? feed.assets : [];
  const byId = (id: string) => assets.find(a => a && a.id === id);

  const usd = byId('USD-EGP');
  const g24 = byId('GOLD24K-EGP');
  const g21 = byId('GOLD21K-EGP');
  const pound = byId('GOLDPOUND-EGP');

  rates.usdEgp = buyPrice(usd) ?? worldPrice(usd);
  rates.gold24 = sellPrice(g24) ?? worldPrice(g24);
  rates.gold21 = sellPrice(g21) ?? worldPrice(g21);
  rates.goldPound = sellPrice(pound) ?? worldPrice(pound);

  if (typeof feed?.generatedAt === 'string') rates.updatedAt = feed.generatedAt;
  return rates.usdEgp !== null || rates.gold21 !== null;
}

/**
 * World spot gold (XAU/USD) in USD per troy ounce, as the mid of Swissquote's public bid/ask quote.
 * This is a spot (interbank) quote, close to Kitco / goldprice.org, not a futures price.
 */
async function fromGoldOunce(rates: MarketRates): Promise<boolean> {
  const feed = await getJson('https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/XAU/USD');
  const platform = Array.isArray(feed) ? feed.find((f: any) => f?.topo?.platform === 'SwissquoteCapitalMarkets') ?? feed[0] : null;
  const quote = platform?.spreadProfilePrices?.find((p: any) => p?.spreadProfile === 'premium') ?? platform?.spreadProfilePrices?.[0];
  const bid = num(quote?.bid);
  const ask = num(quote?.ask);
  if (bid === null || ask === null || ask < bid || ask - bid > 5) return false;
  rates.goldOunceUsd = Math.round(((bid + ask) / 2) * 100) / 100;
  const ts = typeof platform?.ts === 'number' ? new Date(platform.ts) : new Date();
  rates.goldOunceAt = isNaN(ts.getTime()) ? new Date().toISOString() : ts.toISOString();
  return true;
}

/** Fallback: world spot gold in EGP per gram (24k). */
async function fromSpot(rates: MarketRates): Promise<boolean> {
  const spot = await getJson('https://xaus.com/api/v1/spot?currency=EGP&unit=gram');
  const gram24 = num(spot?.xau?.price);
  if (gram24 === null) return false;
  rates.gold24 = rates.gold24 ?? gram24;
  rates.gold21 = rates.gold21 ?? num((gram24 * 21) / 24);
  rates.updatedAt = new Date().toISOString();
  return true;
}

/** Fallback: USD/EGP reference rate. */
async function fromFx(rates: MarketRates): Promise<boolean> {
  const fx = await getJson('https://open.er-api.com/v6/latest/USD');
  const egp = num(fx?.rates?.EGP);
  if (egp === null) return false;
  rates.usdEgp = rates.usdEgp ?? egp;
  rates.updatedAt = new Date().toISOString();
  return true;
}

export async function GET() {
  const now = Date.now();
  if (cache && now - cache.at < TTL_MS) {
    return NextResponse.json(cache.data, {
      headers: { 'cache-control': 'public, max-age=300, stale-while-revalidate=900' },
    });
  }

  const rates: MarketRates = {
    usdEgp: null,
    goldPound: null,
    gold21: null,
    gold24: null,
    gold18: null,
    goldOunceUsd: null,
    goldOunceAt: null,
    source: '',
    updatedAt: new Date().toISOString(),
  };

  const used: string[] = [];
  let fromMarket = false;

  // The world ounce price is separate from the Egyptian prices: if it fails, nothing else changes.
  try {
    await fromGoldOunce(rates);
  } catch {
    // leave goldOunceUsd as null
  }

  try {
    fromMarket = await fromDaleelak(rates);
    if (fromMarket) used.push('Daleelak');
  } catch {
    fromMarket = false;
  }

  if (rates.gold24 === null) {
    try {
      if (await fromSpot(rates)) used.push('xaus');
    } catch {
      // keep whatever we already have
    }
  }

  if (rates.usdEgp === null) {
    try {
      if (await fromFx(rates)) used.push('er-api');
    } catch {
      // keep whatever we already have
    }
  }

  // Fill the karats and the pound from whatever we did get.
  if (rates.gold24 !== null) {
    if (rates.gold21 === null) rates.gold21 = num((rates.gold24 * 21) / 24);
    rates.gold18 = num((rates.gold24 * 18) / 24);
  }
  if (rates.goldPound === null && rates.gold21 !== null) {
    // A gold pound is 8 grams of 21k.
    rates.goldPound = num(rates.gold21 * 8);
  }

  if (rates.gold21 === null && rates.usdEgp === null) {
    return NextResponse.json(
      { error: 'rates_unavailable' },
      { status: 503, headers: { 'cache-control': 'no-store' } }
    );
  }

  rates.source = used.length > 0 ? used.join(' + ') : 'unknown';
  if (!fromMarket && rates.source === '') rates.source = 'fallback';

  cache = { at: now, data: rates };
  return NextResponse.json(rates, {
    headers: { 'cache-control': 'public, max-age=300, stale-while-revalidate=900' },
  });
}
