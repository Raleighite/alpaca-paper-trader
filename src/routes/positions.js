const express = require('express');
const router = express.Router();
const alpaca = require('../alpaca');

/**
 * GET /positions
 * All open positions from Alpaca
 */
router.get('/', async (req, res) => {
  try {
    const positions = await alpaca.getPositions();
    // Enrich with unrealized P/L summary
    const summary = positions.map(p => ({
      ticker: p.symbol,
      qty: parseFloat(p.qty),
      side: p.side,
      avg_entry: parseFloat(p.avg_entry_price),
      current_price: parseFloat(p.current_price),
      market_value: parseFloat(p.market_value),
      unrealized_pl: parseFloat(p.unrealized_pl),
      unrealized_plpc: (parseFloat(p.unrealized_plpc) * 100).toFixed(2) + '%',
      cost_basis: parseFloat(p.cost_basis),
    }));
    res.json(summary);
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

/**
 * GET /positions/:ticker
 */
router.get('/:ticker', async (req, res) => {
  try {
    const p = await alpaca.getPosition(req.params.ticker.toUpperCase());
    res.json({
      ticker: p.symbol,
      qty: parseFloat(p.qty),
      side: p.side,
      avg_entry: parseFloat(p.avg_entry_price),
      current_price: parseFloat(p.current_price),
      market_value: parseFloat(p.market_value),
      unrealized_pl: parseFloat(p.unrealized_pl),
      unrealized_plpc: (parseFloat(p.unrealized_plpc) * 100).toFixed(2) + '%',
      cost_basis: parseFloat(p.cost_basis),
    });
  } catch (err) {
    res.status(404).json({ error: `No position found for ${req.params.ticker}` });
  }
});

module.exports = router;
