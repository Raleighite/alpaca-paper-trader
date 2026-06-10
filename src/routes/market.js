const express = require('express');
const router = express.Router();
const alpaca = require('../alpaca');

/**
 * GET /market/quote/:ticker
 * Latest bid/ask quote
 */
router.get('/quote/:ticker', async (req, res) => {
  try {
    const quote = await alpaca.getLatestQuote(req.params.ticker.toUpperCase());
    res.json({
      ticker: req.params.ticker.toUpperCase(),
      ask: quote.AskPrice,
      bid: quote.BidPrice,
      ask_size: quote.AskSize,
      bid_size: quote.BidSize,
      timestamp: quote.Timestamp,
    });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

/**
 * GET /market/bars/:ticker
 * OHLCV bars
 * Query params: timeframe (1Min|5Min|15Min|1Hour|1Day), limit (default 50)
 */
router.get('/bars/:ticker', async (req, res) => {
  const { timeframe = '1Day', limit = 50 } = req.query;
  try {
    const barsIterator = alpaca.getBarsV2(
      req.params.ticker.toUpperCase(),
      {
        timeframe,
        limit: parseInt(limit),
        feed: 'iex',
      }
    );

    const bars = [];
    for await (const bar of barsIterator) {
      bars.push({
        t: bar.Timestamp,
        o: bar.OpenPrice,
        h: bar.HighPrice,
        l: bar.LowPrice,
        c: bar.ClosePrice,
        v: bar.Volume,
      });
    }
    res.json({ ticker: req.params.ticker.toUpperCase(), timeframe, bars });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

module.exports = router;
