const express = require('express');
const router = express.Router();
const alpaca = require('../alpaca');
const db = require('../db');

/**
 * GET /account
 * Account balance, equity, buying power, and realized P/L from trade log
 */
router.get('/', async (req, res) => {
  try {
    const acct = await alpaca.getAccount();

    // Calculate realized P/L from filled trades in local DB
    // (Simplified: sum of sell trades minus their cost basis via avg entry)
    const fills = db.prepare(
      `SELECT ticker, action, quantity, price FROM trades WHERE status='filled' ORDER BY created_at`
    ).all();

    let realizedPL = 0;
    const costBasis = {};
    for (const t of fills) {
      if (t.action === 'buy' && t.price) {
        costBasis[t.ticker] = (costBasis[t.ticker] || 0) + t.quantity * t.price;
      } else if (t.action === 'sell' && t.price) {
        const basis = costBasis[t.ticker] ? (costBasis[t.ticker] / t.quantity) : 0;
        realizedPL += t.quantity * (t.price - basis);
      }
    }

    res.json({
      account_number: acct.account_number,
      status: acct.status,
      currency: acct.currency,
      equity: parseFloat(acct.equity),
      last_equity: parseFloat(acct.last_equity),
      cash: parseFloat(acct.cash),
      buying_power: parseFloat(acct.buying_power),
      portfolio_value: parseFloat(acct.portfolio_value),
      unrealized_pl: parseFloat(acct.equity) - parseFloat(acct.last_equity),
      realized_pl_local: parseFloat(realizedPL.toFixed(2)),
      pattern_day_trader: acct.pattern_day_trader,
      trading_blocked: acct.trading_blocked,
    });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

module.exports = router;
