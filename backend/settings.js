const n = (key, label, value, min, max, step, unit = '', kind = 'number') => ({ key, label, help: '', kind, unit, min, max, step, options: [], advanced: false, default: value });
export const FIELDS = [
  { ...n('symbols', 'Pairs (comma separated)', 'BTCUSDT,ETHUSDT,SOLUSDT,BNBUSDT,XRPUSDT'), kind: 'text' },
  ...['5m', '15m', '30m', '1h', '4h'].map(t => ({ ...n(`tf_${t}`, `Allow ${t} signals`, ['5m', '15m', '1h'].includes(t)), kind: 'bool' })),
  ...[['use_vol', 'Volatility-scaled sizing'], ['use_trend', 'Multi-horizon trend filter'], ['use_trail', 'ATR trailing stop (paper only)'], ['use_corr', 'At most two positions per side'], ['use_meta', 'Skip trades the model expects to lose']].map(([k, label]) => ({ ...n(k, label, false), kind: 'bool' })),
  { ...n('manage_only', 'Manage open trades only (no new trades)', false), kind: 'bool' },
  { ...n('strategy', 'Strategy', 'trend_swing'), kind: 'select', help: 'Each strategy\'s backtest, with fees, slippage and funding, is on the Backtest page. None has shown a statistically reliable edge yet: use Paper or Testnet.',
    options: [{ value: 'trend_swing', label: 'Trend Swing (4h trend breakouts, trailing exit)' }, { value: 'trend_pro', label: 'Trend Pro (4h trend, 1h entries, trailing exit)' }, { value: 'confluence', label: 'Original confluence (5m to 4h scoring)' }, { value: 'pattern', label: 'My patterns (3rd touch and retest, with a confirmation candle). Only these signals.' }] },
  n('scan_top_n', 'Scan the most traded pairs (0 = only your list)', 100, 0, 100, 1, '', 'int'),
  { ...n('risk_pct', 'Risk per trade', 1, 0.25, 2, 0.05, '%'), help: 'Loss at the stop, fees included, as a share of equity.' },
  { ...n('leverage', 'Leverage', 3, 1, 20, 1, 'x', 'int'), help: 'Caps the margin a trade may use. Risk per trade is set by the stop, not by leverage. The server also enforces MAX_LEVERAGE (10 by default).' },
  n('max_positions', 'Max open positions', 5, 1, 20, 1, '', 'int'),
  n('min_confidence', 'Auto-trade minimum confidence', 0.8, 0.5, 0.9, 0.05),
  n('max_daily_loss', 'Daily loss limit', 3, 0.5, 20, 0.5, '%'),
  { ...n('max_drawdown', 'Maximum drawdown', 15, 1, 50, 0.5, '%'), help: 'Auto trading stops when equity falls this far from its peak. See the Backtest page for the drawdowns the strategy has had.' },
  n('max_total_risk', 'Total open risk limit', 6, 0.5, 30, 0.5, '%'),
  n('cooldown', 'Signal cooldown per pair', 600, 0, 86400, 60, 's', 'int'),
  ...[['alert_signals', 'New signals', 'One line per new signal, including the ones not traded. Can be frequent with many pairs.'],
    ['alert_trades', 'Trades opened', 'Pair, side, size, entry, stop and target when a trade opens.'],
    ['alert_exits', 'Trades closed', 'Stops, targets, trailing and time exits, half profits and manual closes, with the result.'],
    ['alert_risk', 'Safety limits', 'Daily loss limit, drawdown stop and trading halts.']].map(([k, label, help]) => ({ ...n(k, label, false), kind: 'bool', help, group: 'alerts' })),
];
export const defaults = () => Object.fromEntries(FIELDS.map(f => [f.key, f.default]));
const GROUPS = [
  { id: 'main', title: 'Strategy and risk', description: 'Applies to every mode: Paper, Testnet and Live.' },
  { id: 'alerts', title: 'Email alerts', description: 'Emails go to your sign-in address, at most a few an hour, as one summary per engine cycle. They never contain keys, passwords or codes.' },
];
export const schema = values => ({ groups: GROUPS.map(g => ({ ...g, fields: FIELDS.filter(f => (f.group ?? 'main') === g.id).map(({ group, ...f }) => ({ ...f, value: values[f.key] })) })) });
export function validate(values) {
  // Accept TradingView names such as BTCUSDT.P: Binance calls the same perpetual BTCUSDT.
  if (typeof values.symbols === 'string') values.symbols = values.symbols.toUpperCase().replace(/\s/g, '').replace(/\.P(?=,|$)/g, '');
  const fields = {};
  for (const [k, v] of Object.entries(values)) {
    const f = FIELDS.find(x => x.key === k);
    if (!f) fields[k] = 'Unknown setting.';
    else if (f.kind === 'bool') { if (typeof v !== 'boolean') fields[k] = 'Choose on or off.'; }
    else if (f.kind === 'text') { if (!/^[A-Z0-9]{5,20}(,[A-Z0-9]{5,20}){0,99}$/.test(v)) fields[k] = 'Use up to 100 symbols like BTCUSDT,ETHUSDT.'; }
    else if (f.kind === 'select') { if (!f.options.some(o => o.value === v)) fields[k] = 'Pick a listed option.'; }
    else if (typeof v !== 'number' || v < f.min || v > f.max || (f.kind === 'int' && !Number.isInteger(v))) fields[k] = `Enter a value from ${f.min} to ${f.max}.`;
  }
  return fields;
}
