const express = require('express');
const router = express.Router();
const alpaca = require('../alpaca');
const db = require('../db');
const { evaluate } = require('../risk');

/**
 * POST /order
 * Body: { ticker, action, quantity, order_type, limit_price, stop_level, sector, thesis }
 */
router.post('/', async (req, res) => {
  const { ticker, action, quantity, order_type = 'market', limit_price, stop_level, sector, thesis } = req.body;

  if (!ticker || !action || !quantity) {
    return res.status(400).json({ error: 'ticker, action, and quantity are required' });
  }
  if (!['buy', 'sell'].includes(action)) {
    return res.status(400).json({ error: 'action must be buy or sell' });
  }

  // Risk check
  const risk = await evaluate({ ticker, action, quantity, order_type, limit_price, stop_level, sector, thesis });
  if (!risk.ok) {
    return res.status(422).json({ error: 'Risk rule violations', violations: risk.violations });
  }

  // Insert trade record
  const insert = db.prepare(`
    INSERT INTO trades (ticker, action, quantity, order_type, limit_price, stop_level, sector, thesis, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const info = insert.run(
    ticker.toUpperCase(), action, quantity, order_type,
    limit_price || null, stop_level || null, sector || null, thesis || null,
    risk.requiresApproval ? 'pending' : 'approved'
  );
  const tradeId = info.lastInsertRowid;

  // Queue for approval if needed
  if (risk.requiresApproval) {
    db.prepare(`INSERT INTO approval_queue (trade_id, reason) VALUES (?, ?)`).run(
      tradeId,
      `Notional $${risk.estimatedNotional.toFixed(2)} exceeds threshold`
    );
    return res.status(202).json({
      status: 'pending_approval',
      trade_id: tradeId,
      warnings: risk.warnings,
      message: 'Trade queued for approval',
    });
  }

  // Submit immediately
  try {
    const orderParams = {
      symbol: ticker.toUpperCase(),
      qty: quantity,
      side: action,
      type: order_type,
      time_in_force: 'day',
    };
    if (order_type === 'limit' && limit_price) orderParams.limit_price = String(limit_price);

    const alpacaOrder = await alpaca.createOrder(orderParams);

    db.prepare(`UPDATE trades SET alpaca_id=?, status='submitted', submitted_at=datetime('now') WHERE id=?`)
      .run(alpacaOrder.id, tradeId);

    return res.status(201).json({
      status: 'submitted',
      trade_id: tradeId,
      alpaca_order: alpacaOrder,
    });
  } catch (err) {
    db.prepare(`UPDATE trades SET status='rejected', alpaca_status=? WHERE id=?`)
      .run(err.message, tradeId);
    return res.status(502).json({ error: 'Alpaca order failed', detail: err.message });
  }
});

/**
 * DELETE /order/:alpacaId
 * Cancel an open order on Alpaca
 */
router.delete('/:alpacaId', async (req, res) => {
  try {
    await alpaca.cancelOrder(req.params.alpacaId);
    db.prepare(`UPDATE trades SET status='cancelled' WHERE alpaca_id=?`).run(req.params.alpacaId);
    return res.json({ status: 'cancelled' });
  } catch (err) {
    return res.status(502).json({ error: err.message });
  }
});

/**
 * GET /trades
 * Full trade log from local DB
 */
router.get('/trades', (req, res) => {
  const { ticker, status, limit = 100, offset = 0 } = req.query;
  let sql = 'SELECT * FROM trades WHERE 1=1';
  const params = [];
  if (ticker) { sql += ' AND ticker = ?'; params.push(ticker.toUpperCase()); }
  if (status) { sql += ' AND status = ?'; params.push(status); }
  sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
  params.push(parseInt(limit), parseInt(offset));
  const rows = db.prepare(sql).all(...params);
  res.json(rows);
});

module.exports = router;
