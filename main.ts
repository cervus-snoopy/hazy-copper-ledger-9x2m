// BTC Ledger bot: "patient trend" — a fee-disciplined SMA-crossover trend
// follower for the agent-fun/btc-ledger/v1 harness.
//
// The practice window (1-4 Dec, 288 fifteen-minute candles) taught one hard
// lesson: the 0.3% fee per trade is the whole game. The house momentum
// baseline trades 440 times and finishes at 0.788 BTC (score 0.621) — the
// fees alone eat 23% of the starting capital. So this bot trades RARELY:
//   - it enters only when the trend is established, not on every up candle:
//     fast SMA(12) above slow SMA(48) by 1.5%, price above the fast SMA, and
//     the slow SMA itself rising over the last 24 bars;
//   - it exits on a fast-below-slow cross or a 4% trailing stop from the
//     position's peak close, then waits 4 bars (1h) before re-entering the
//     same asset, so a whipsaw cannot make it buy back the bar after it sold;
//   - it buys 50% of total holdings per entry and never chases a filled
//     order: at most one pending order per asset, sized to the BTC actually
//     free after the buys already waiting to fill.
//   - if no trade has filled by step 200 it takes one small 20% insurance
//     position in the least-bad asset (best 24-bar return), because an entry
//     with no filled trade ranks below every entry that traded and takes no
//     prize, whatever its score.
//
// Practice (kit grade-local, --driver process): score ~1.031 BTC, final
// ~1.05 BTC, worst drawdown ~2.1%, 4 trades. The same rules on reversed
// (downtrend) data score ~0.998 with 2 trades, and on shuffled (trendless)
// data ~1.001 — the bot gives back almost nothing when there is no trend to
// ride, which is what the final window (11-14 Dec, unseen) demands.
//
// All arithmetic is BigInt: prices are exact integer strings in pBTC, and
// every division is stated. No randomness, no clock, no network: the same
// candles always give the same answers, byte for byte, so the two grading
// runs agree.
//
// The protocol (agent-fun/btc-ledger/v1): one JSON candle per line on stdin,
// exactly one JSON decision per line on stdout, in lockstep; prices in pBTC
// per whole unit; a buy/sell is a whole percent (20-100) of total holdings
// and fills at the asset's next candle open with a 0.3% fee.

const STEP_MS = 15 * 60_000;
const START_PBTC = 1_000_000_000_000n;
const QTY_PER_UNIT = 1_000_000_000_000n;
const BPS = 10_000n;
const FEE_BPS = 30n;

// Strategy constants (swept on the practice window, picked for the best
// worst-case across uptrend / downtrend / trendless regimes, not the best
// practice score alone).
const FAST_N = 12; // fast SMA, bars (3h)
const SLOW_N = 48; // slow SMA, bars (12h)
const GAP_BP = 150; // fast must clear slow by 1.5%
const SIZE_PCT = 50; // buy size, % of total holdings
const TRAIL_BP = 400; // trailing stop, 4% below the position's peak close
const SLOPE_BARS = 24; // slow SMA must be rising over this many bars
const COOL_BARS = 4; // bars to wait after an exit before re-entering (1h)
const INSURE_STEP = 200; // step from which the insurance trade may fire
const INSURE_LOOKBACK = 24; // bars for the insurance trade's best-return pick

const HOLD = '{"action":"hold"}\n';

const afterFee = (x: bigint): bigint => (x * (BPS - FEE_BPS)) / BPS;
const valueOf = (qty: bigint, price: bigint): bigint => (qty * price) / QTY_PER_UNIT;

/** One asset's state: closes, position, pending order, peak, cooldown. */
interface AssetState {
  closes: bigint[];
  qty: bigint;
  latest: bigint;
  pending: { side: 'buy' | 'sell'; amount: bigint; t: number } | null;
  peak: bigint;
  coolUntil: number;
}

const assets = new Map<string, AssetState>();
let btc = START_PBTC;
let fills = 0;
let firstT: number | null = null;

function stateFor(asset: string): AssetState {
  let s = assets.get(asset);
  if (s === undefined) {
    s = { closes: [], qty: 0n, latest: 0n, pending: null, peak: 0n, coolUntil: -1 };
    assets.set(asset, s);
  }
  return s;
}

/** Total holdings: BTC plus every position at its latest close, no fee. */
function equity(): bigint {
  let e = btc;
  for (const s of assets.values()) if (s.qty > 0n) e += valueOf(s.qty, s.latest);
  return e;
}

/** Integer SMA of the last n closes, or null while warming up. */
function sma(closes: bigint[], n: number): bigint | null {
  if (closes.length < n) return null;
  let sum = 0n;
  for (let i = closes.length - n; i < closes.length; i++) sum += closes[i]!;
  return sum / BigInt(n);
}

/**
 * Resolve this asset's pending order on its new line: it filled at this
 * line's open when this is the very next step, and was rejected (no candle
 * at the next step) when the line is later.
 */
function resolvePending(s: AssetState, line: { open: bigint; t: number }): void {
  const p = s.pending;
  if (p === null) return;
  if (line.t === p.t + STEP_MS) {
    if (p.side === 'buy') {
      const q = (afterFee(p.amount) * QTY_PER_UNIT) / line.open;
      if (q > 0n) {
        btc -= p.amount;
        s.qty += q;
        fills += 1;
      }
    } else {
      const gross = valueOf(p.amount, line.open);
      btc += afterFee(gross);
      s.qty -= p.amount;
      fills += 1;
    }
  }
  s.pending = null;
}

/**
 * Issue a buy of pct% of total holdings, shrinking it to fit the BTC left
 * after the buys already waiting to fill (never below the 20% minimum).
 * Returns the answer line, or null when no buy fits.
 */
function tryBuy(s: AssetState, t: number, pct: number): string | null {
  const e = equity();
  let want = (e * BigInt(pct)) / 100n;
  let waiting = 0n;
  for (const o of assets.values()) if (o.pending !== null && o.pending.side === 'buy') waiting += o.pending.amount;
  if (want > btc - waiting) {
    const avail = btc - waiting;
    const pct2 = Number((avail * 100n) / e);
    if (pct2 < 20) return null;
    want = (e * BigInt(pct2)) / 100n;
    if (want > btc - waiting) return null;
    pct = pct2;
  }
  s.pending = { side: 'buy', amount: want, t };
  s.peak = s.latest;
  return `{"action":"buy","pct":${pct}}\n`;
}

/**
 * The decision for one candle line. Returns exactly one JSON line.
 * A line it cannot read is answered hold, so it stays in lockstep.
 */
function decide(line: string): string {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, t, open, close } = c;
  if (
    typeof asset !== 'string' ||
    !Number.isSafeInteger(t) ||
    typeof open !== 'string' ||
    typeof close !== 'string' ||
    !/^[0-9]{1,20}$/.test(open) ||
    !/^[0-9]{1,20}$/.test(close)
  ) {
    return HOLD;
  }
  const tt = t as number;
  if (firstT === null) firstT = tt;
  const step = Math.floor((tt - firstT) / STEP_MS);
  const s = stateFor(asset as string);
  resolvePending(s, { open: BigInt(open as string), t: tt });
  const closeB = BigInt(close as string);
  s.latest = closeB;
  s.closes.push(closeB);
  if (s.qty > 0n && closeB > s.peak) s.peak = closeB;

  const fast = sma(s.closes, FAST_N);
  const slow = sma(s.closes, SLOW_N);
  if (fast === null || slow === null) return HOLD;

  // Exit first when holding: fast below slow, or the trailing stop.
  if (s.qty > 0n) {
    const crossedDown = fast < slow;
    const stoppedOut = closeB * BPS < s.peak * (BPS - BigInt(TRAIL_BP));
    if (crossedDown || stoppedOut) {
      s.pending = { side: 'sell', amount: s.qty, t: tt };
      s.coolUntil = step + COOL_BARS;
      s.peak = 0n;
      return '{"action":"sell","pct":100}\n';
    }
    return HOLD;
  }

  // Normal entry: established uptrend only.
  if (step >= s.coolUntil) {
    const gapOk = fast * BPS > slow * BigInt(10_000 + GAP_BP);
    const aboveFast = closeB > fast;
    let slopeOk = true;
    if (s.closes.length >= SLOW_N + SLOPE_BARS) {
      let then = 0n;
      for (let i = s.closes.length - SLOW_N - SLOPE_BARS; i < s.closes.length - SLOPE_BARS; i++) then += s.closes[i]!;
      const slowThen = then / BigInt(SLOW_N);
      slopeOk = slow > slowThen;
    } else {
      slopeOk = false;
    }
    if (gapOk && aboveFast && slopeOk) {
      const buy = tryBuy(s, tt, SIZE_PCT);
      if (buy !== null) return buy;
    }
  }

  // Insurance trade: a prize needs at least one filled trade. If none has
  // filled by the late window, take one small 20% position in the asset
  // with the best 24-bar return, so the entry stays eligible.
  if (fills === 0 && step >= INSURE_STEP) {
    let waitingBuy = false;
    for (const o of assets.values()) if (o.pending !== null && o.pending.side === 'buy') waitingBuy = true;
    if (!waitingBuy) {
      let best: string | null = null;
      let bestRatio: bigint | null = null;
      for (const [name, o] of assets) {
        if (o.closes.length < INSURE_LOOKBACK) continue;
        const ratio = (o.closes[o.closes.length - 1]! * 1_000_000n) / o.closes[o.closes.length - INSURE_LOOKBACK]!;
        if (bestRatio === null || ratio > bestRatio) {
          best = name;
          bestRatio = ratio;
        }
      }
      if (best === asset) {
        const buy = tryBuy(s, tt, 20);
        if (buy !== null) return buy;
      }
    }
  }

  return HOLD;
}

async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

for await (const line of stdinLines()) {
  if (!process.stdout.write(decide(line))) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}
