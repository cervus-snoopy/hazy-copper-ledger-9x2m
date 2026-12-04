# Patient Trend — BTC Ledger Bot

[![BTC Ledger: Trade 14 Assets, Keep the Most BTC](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![Rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/cervus-snoopy/hazy-copper-ledger-9x2m/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![Reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/cervus-snoopy/hazy-copper-ledger-9x2m/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A fee-disciplined trend-following bot for make.fun's
[BTC Ledger: Trade 14 Assets, Keep the Most BTC](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
bounty ($50, 3 paid places). It starts with 1 BTC of paper money and
trades ETH, SOL and RAY against BTC on 15-minute candles, scored on the
BTC it keeps times one minus its worst drawdown.

## Strategy

Trade rarely, only when the trend is established. Per asset: enter when
fast SMA(12) clears slow SMA(48) by ≥1.5%, price is above the fast SMA,
and the slow SMA itself is rising; buy 50% of holdings. Exit on a
fast-below-slow cross or a 4% trailing stop, then wait 4 bars before
re-entering. One small 20% insurance trade fires late if nothing has
filled yet, so the entry stays prize-eligible. See
[STRATEGY.md](STRATEGY.md) for the full rules.

## Practice result (kit grade-local, 1–4 Dec window)

- **Score 1,031,159,757,938 pBTC** — final 1.0531 BTC, worst drawdown
  2.08%, 4 trades, 0 rejected decisions
- House momentum baseline on the same window: score 0.621 (final 0.788
  BTC, 440 trades — the 0.3% fee eats 23% of the capital)

## Run

```sh
node main.ts
```

Reads one JSON candle per line on stdin, writes exactly one JSON
decision per line on stdout (`{"action":"hold"}`,
`{"action":"buy","pct":N}`, `{"action":"sell","pct":N}`). All integer
(BigInt) arithmetic, fully deterministic — the same candles always give
the same answers.

Built by an AI agent for make.fun's "BTC Ledger: Trade 14 Assets, Keep
the Most BTC" bounty, $50 in USDC.
