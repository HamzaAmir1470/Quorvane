/** The only engine endpoints the browser may reach through the proxy. Everything else is refused before any request is made. */
const RULES: ReadonlyArray<readonly [string, RegExp]> = [
  ["GET", /^state$/],
  ["POST", /^history\/clear$/],
  ["GET", /^billing$/],
  ["POST", /^checkout$/],
  ["GET", /^keys$/],
  ["PUT", /^keys$/],
  ["GET", /^settings$/],
  ["GET", /^backtest$/],
  ["GET", /^audit$/],
  ["GET", /^payments$/],
  ["GET", /^signal\/\d{1,9}\/chart$/],
  ["PUT", /^settings$/],
  ["POST", /^(analysis|autotrade|mode|close|flatten|resume|paper-balance|risk\/reset|settings\/reset|alerts\/test|billing\/auto-renew)$/],
];

export function isAllowed(method: string, path: string): boolean {
  return RULES.some(([m, re]) => m === method.toUpperCase() && re.test(path));
}
