# STRATEGY.md — Patient Trend (BTC Ledger)

## The idea in one line

Trade rarely, only when the trend is established, and let the 0.3% fee —
not the market — decide how often to act.

## What the practice window taught

The practice window (1–4 Dec 2026, 288 fifteen-minute candles) is an
uptrend for all three assets vs BTC (ETH +9.5%, SOL +7.1%, RAY +9.9%), yet
the house momentum baseline finishes at **0.788 BTC, score 0.621**: it
trades 440 times and the fees alone eat 23% of the starting capital. The
fee is the whole game. Any strategy that trades on every candle loses to
one that waits.

## Rules

Per asset (ETH, SOL, RAY independently), on closes quoted in BTC:

- **Enter** only when all three hold: fast SMA(12) clears slow SMA(48) by
  ≥1.5%, the close is above the fast SMA, and the slow SMA itself is
  rising over the last 24 bars. Buy **50% of total holdings**.
- **Exit** on a fast-below-slow cross **or** a 4% trailing stop below the
  position's peak close. Sell 100%. Then wait 4 bars (1h) before
  re-entering the same asset, so a whipsaw cannot buy back the bar after
  the sale.
- **At most one pending order per asset**, sized to the BTC actually free
  after the buys already waiting to fill (a buy that would exceed the free
  BTC is shrunk, never below the 20% minimum, else skipped).
- **Insurance trade:** a prize needs at least one filled trade. If none
  has filled by step 200, take one small 20% position in the asset with
  the best 24-bar return, so the entry stays prize-eligible even in a
  trendless or falling final window.

## Ledger

The bot tracks its own BTC balance, positions and pending orders with the
harness's exact integer math (pBTC, floor divisions, 0.3% fee), so it
always knows what a buy may spend. All arithmetic is BigInt; no floats,
no randomness, no clock — the same candles always give the same answers.

## Measured results (practice window, kit grade-local)

- **Score 1,031,159,757,938 pBTC** (final 1.0531 BTC, worst drawdown
  2.08%, 4 trades, 0 rejected decisions) — vs house momentum 0.621.
- Same rules on reversed (downtrend) data: **0.998**, 2 trades.
- Same rules on shuffled (trendless) data: **~1.001**.
- The bot gives back almost nothing when there is no trend to ride, which
  is what the unseen final window (11–14 Dec) demands. The final window
  decides the prize; the practice numbers above are not a promise.

## What it does not do

No leverage, no shorting, no martingale, no all-in. It never holds more
than it can afford to lose to a 4% trailing stop, and it never trades
just to look busy.
