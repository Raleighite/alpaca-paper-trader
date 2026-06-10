# alpaca-paper-trader

Paper trading platform built on [Alpaca's API](https://alpaca.markets/). HTTP-first design — trigger trades, check positions, and pull P/L from any client or agent.

## Features

- **Alpaca Paper Trading** — market & limit orders, cancel, positions, account
- **Market data** — live quotes and OHLCV bars (free via Alpaca IEX feed)
- **Trade log** — every trade stored in SQLite with ticker, action, qty, price, thesis, stop level
- **Risk rules engine** — max position size, required stop-loss, max sector allocation
- **Approval queue** — trades above a notional threshold need explicit approval before submission

## Setup

```bash
cp .env.example .env
# Fill in ALPACA_KEY_ID and ALPACA_SECRET_KEY from your Alpaca paper account
npm install
npm start
```

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `ALPACA_KEY_ID` | — | Alpaca paper API key |
| `ALPACA_SECRET_KEY` | — | Alpaca paper secret |
| `ALPACA_PAPER` | `true` | Set `false` to use live account |
| `PORT` | `3000` | HTTP port |
| `RISK_MAX_POSITION_PCT` | `20` | Max % of equity in one position |
| `RISK_MAX_SECTOR_PCT` | `40` | Max % of equity in one sector |
| `RISK_APPROVAL_THRESHOLD` | `1000` | USD notional above which trades need approval |
| `API_KEY` | — | Optional: protect all endpoints with `X-Api-Key` header |
| `DB_PATH` | `./data/trades.db` | SQLite path |

## API Reference

### Orders

```
POST /order
{
  "ticker": "AAPL",
  "action": "buy",
  "quantity": 10,
  "order_type": "market",       // or "limit"
  "limit_price": 185.00,        // required for limit orders
  "stop_level": 178.00,         // required on every buy
  "sector": "Technology",       // optional, used for sector risk check
  "thesis": "Breakout above 50-day MA"  // optional, stored in trade log
}

→ 201 { status: "submitted", trade_id, alpaca_order }
→ 202 { status: "pending_approval", trade_id }   // if above threshold
→ 422 { error, violations[] }                     // risk rule failure
```

```
DELETE /order/:alpacaOrderId   — cancel an open order
GET    /trades                 — full trade log (?ticker=AAPL&status=filled&limit=50)
```

### Positions

```
GET /positions          — all open positions
GET /positions/:ticker  — single position
```

### Account

```
GET /account   — equity, cash, buying power, P/L summary
```

### Market Data

```
GET /market/quote/:ticker                          — latest bid/ask
GET /market/bars/:ticker?timeframe=1Day&limit=50   — OHLCV bars
```

Supported timeframes: `1Min`, `5Min`, `15Min`, `1Hour`, `1Day`

### Approval Queue

```
GET  /approval-queue                    — list pending trades
POST /approval-queue/:tradeId/approve   — approve & submit
POST /approval-queue/:tradeId/reject    — reject
```

## Hosting

Designed for [Railway](https://railway.app/) — `railway.json` included.
SQLite data is ephemeral on Railway; mount a volume at `/app/data` to persist.

For a stateless deploy, swap `better-sqlite3` for a Postgres adapter (minimal changes — only `src/db/index.js` and the raw SQL queries).

## Risk Rules

All rules are evaluated before any order hits Alpaca:

1. **Stop-loss required** — every `buy` order must include `stop_level`
2. **Max position size** — projected position value ≤ `RISK_MAX_POSITION_PCT`% of equity
3. **Max sector allocation** — projected sector value ≤ `RISK_MAX_SECTOR_PCT`% of equity
4. **Approval threshold** — orders with notional ≥ `RISK_APPROVAL_THRESHOLD` go to pending queue

Violations return `422` with a `violations[]` array. The order is not submitted.
