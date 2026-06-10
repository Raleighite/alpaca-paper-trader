/**
 * Risk Rules Engine
 *
 * Checks:
 * 1. Stop-loss required on every buy entry
 * 2. Max position size (% of portfolio equity)
 * 3. Max sector allocation (% of portfolio equity)
 */

const alpaca = require('./alpaca');
const db = require('./db');

const MAX_POSITION_PCT = parseFloat(process.env.RISK_MAX_POSITION_PCT || '20') / 100;
const MAX_SECTOR_PCT = parseFloat(process.env.RISK_MAX_SECTOR_PCT || '40') / 100;
const APPROVAL_THRESHOLD = parseFloat(process.env.RISK_APPROVAL_THRESHOLD || '1000');

/**
 * Evaluate a proposed order against risk rules.
 * Returns { ok: true } or { ok: false, violations: [...] }
 * Also returns { requiresApproval: true } when notional > threshold.
 */
async function evaluate(order) {
  const violations = [];
  const warnings = [];

  // 1. Stop-loss required on buys
  if (order.action === 'buy' && !order.stop_level) {
    violations.push('stop_level is required on every buy order');
  }

  // 2. Fetch current account equity
  let equity;
  try {
    const account = await alpaca.getAccount();
    equity = parseFloat(account.equity);
  } catch (err) {
    return { ok: false, violations: [`Failed to fetch account equity: ${err.message}`] };
  }

  // 3. Determine notional value of this order
  let notional = order.notional;
  if (!notional) {
    // Estimate: qty * limit_price, or fetch last quote
    if (order.limit_price) {
      notional = order.quantity * order.limit_price;
    } else {
      try {
        const quote = await alpaca.getLatestQuote(order.ticker);
        const price = quote.AskPrice || quote.BidPrice || 0;
        notional = order.quantity * price;
      } catch {
        notional = 0;
      }
    }
  }

  // 4. Max position size check
  const existingPosition = await getCurrentPositionValue(order.ticker);
  const projectedPositionValue = existingPosition + (order.action === 'buy' ? notional : -notional);
  const projectedPositionPct = projectedPositionValue / equity;

  if (order.action === 'buy' && projectedPositionPct > MAX_POSITION_PCT) {
    violations.push(
      `Position in ${order.ticker} would be ${(projectedPositionPct * 100).toFixed(1)}% of portfolio ` +
      `(max ${MAX_POSITION_PCT * 100}%)`
    );
  }

  // 5. Max sector allocation check
  if (order.sector && order.action === 'buy') {
    const sectorValue = await getSectorValue(order.sector);
    const projectedSectorPct = (sectorValue + notional) / equity;
    if (projectedSectorPct > MAX_SECTOR_PCT) {
      violations.push(
        `Sector "${order.sector}" would be ${(projectedSectorPct * 100).toFixed(1)}% of portfolio ` +
        `(max ${MAX_SECTOR_PCT * 100}%)`
      );
    }
  }

  // 6. Approval threshold check
  const requiresApproval = notional >= APPROVAL_THRESHOLD;
  if (requiresApproval) {
    warnings.push(`Notional $${notional.toFixed(2)} exceeds approval threshold $${APPROVAL_THRESHOLD}`);
  }

  return {
    ok: violations.length === 0,
    violations,
    warnings,
    requiresApproval,
    estimatedNotional: notional,
  };
}

async function getCurrentPositionValue(ticker) {
  try {
    const position = await alpaca.getPosition(ticker);
    return parseFloat(position.market_value) || 0;
  } catch {
    return 0; // no open position
  }
}

async function getSectorValue(sector) {
  // Sum market value of all open positions tagged with this sector in our trade log
  const rows = db.prepare(
    `SELECT DISTINCT ticker FROM trades WHERE sector = ? AND status IN ('submitted','filled')`
  ).all(sector);

  let total = 0;
  for (const row of rows) {
    total += await getCurrentPositionValue(row.ticker);
  }
  return total;
}

module.exports = { evaluate, APPROVAL_THRESHOLD };
