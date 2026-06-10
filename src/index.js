require('dotenv').config();
const express = require('express');
const morgan = require('morgan');

const app = express();
app.use(express.json());
app.use(morgan('dev'));

// Optional API key auth
const API_KEY = process.env.API_KEY;
if (API_KEY) {
  app.use((req, res, next) => {
    const key = req.headers['x-api-key'] || req.query.api_key;
    if (key !== API_KEY) return res.status(401).json({ error: 'Unauthorized' });
    next();
  });
}

// Routes
const ordersRouter = require('./routes/orders');
app.use('/order', ordersRouter);
app.get('/trades', ordersRouter);   // convenience alias handled inside orders router

app.use('/positions', require('./routes/positions'));
app.use('/account', require('./routes/account'));
app.use('/approval-queue', require('./routes/approval'));
app.use('/market', require('./routes/market'));

// Health
app.get('/health', (req, res) => res.json({ status: 'ok', paper: process.env.ALPACA_PAPER !== 'false' }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`alpaca-paper-trader listening on :${PORT} [paper=${process.env.ALPACA_PAPER !== 'false'}]`));
