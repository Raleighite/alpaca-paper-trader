const express = require('express');
const router = express.Router();
const alpaca = require('../alpaca');
const db = require('../db');

/**
 * GET /approval-queue
 * List all pending trades awaiting approval
 */
router.get('/', (req, res) => {
  const rows = db.prepare(`
    SELECT t.*, aq.reason, aq.id as queue_id
    FROM approval_queue aq
    JOIN trades t ON t.id = aq.trade_id
    WHERE t.status = 'pending'
    ORDER BY aq.created_at DESC
  `).all();
  res.json(rows);
});

/**
 * POST /approval-queue/:tradeId/approve
 * Approve and submit a pending trade
 */
router.post('/:tradeId/approve', async (req, res) => {
  const tradeId = parseInt(req.params.tradeId);
  const trade = db.prepare(`SELECT * FROM trades WHERE id = ? AND status = 'pending'`).get(tradeId);
  if (!trade) return res.status(404).json({ error: 'Pending trade not found' });

  try {
    const orderParams = {
      symbol: trade.ticker,
      qty: trade.quantity,
      side: trade.action,
      type: trade.order_type,
      time_in_force: 'day',
    };
    if (trade.order_type === 'limit' && trade.limit_price) {
      orderParams.limit_price = String(trade.limit_price);
    }

    const alpacaOrder = await alpaca.createOrder(orderParams);

    db.prepare(`UPDATE trades SET alpaca_id=?, status='submitted', submitted_at=datetime('now') WHERE id=?`)
      .run(alpacaOrder.id, tradeId);
    db.prepare(`UPDATE approval_queue SET resolved_by='approved', resolved_at=datetime('now') WHERE trade_id=?`)
      .run(tradeId);

    return res.json({ status: 'submitted', trade_id: tradeId, alpaca_order: alpacaOrder });
  } catch (err) {
    return res.status(502).json({ error: 'Alpaca order failed', detail: err.message });
  }
});

/**
 * POST /approval-queue/:tradeId/reject
 * Reject a pending trade
 */
router.post('/:tradeId/reject', (req, res) => {
  const tradeId = parseInt(req.params.tradeId);
  const trade = db.prepare(`SELECT * FROM trades WHERE id = ? AND status = 'pending'`).get(tradeId);
  if (!trade) return res.status(404).json({ error: 'Pending trade not found' });

  db.prepare(`UPDATE trades SET status='rejected' WHERE id=?`).run(tradeId);
  db.prepare(`UPDATE approval_queue SET resolved_by='rejected', resolved_at=datetime('now') WHERE trade_id=?`)
    .run(tradeId);

  res.json({ status: 'rejected', trade_id: tradeId });
});

module.exports = router;
