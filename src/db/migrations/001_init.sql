CREATE TABLE IF NOT EXISTS trades (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  alpaca_id  TEXT,
  ticker     TEXT    NOT NULL,
  action     TEXT    NOT NULL CHECK(action IN ('buy','sell')),
  quantity   REAL    NOT NULL,
  order_type TEXT    NOT NULL DEFAULT 'market',
  limit_price REAL,
  price      REAL,
  notional   REAL,
  stop_level REAL,
  sector     TEXT,
  thesis     TEXT,
  status     TEXT    NOT NULL DEFAULT 'pending',  -- pending|approved|rejected|submitted|filled|cancelled
  alpaca_status TEXT,
  submitted_at TEXT,
  filled_at  TEXT,
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS approval_queue (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  trade_id   INTEGER NOT NULL REFERENCES trades(id),
  reason     TEXT,
  resolved_by TEXT,
  resolved_at TEXT,
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);
