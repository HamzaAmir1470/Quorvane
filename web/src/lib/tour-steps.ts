/** The guided tour, in order. Each target matches a data-tour attribute. A step without one shows in the middle of the screen. */
export type TourStep = { target?: string; title: string; body: string };
export const TOUR_STEPS: TourStep[] = [
  { title: "Welcome to Quorvane", body: "This short tour shows where everything lives. It takes about a minute, and you can skip it at any step. New accounts start in Paper mode, so nothing here uses real money." },
  { target: "kpis", title: "Your account at a glance", body: "Equity, today's result, open profit and loss, drawdown and open risk update every few seconds. Drawdown turns amber when it passes 5%." },
  { target: "control", title: "Control center", body: "Turn the market scanner and auto trading on or off here. With auto trading off, the engine still sends signals but places no trades." },
  { target: "mode", title: "You always see the mode", body: "Paper is simulated. Testnet uses Binance's practice exchange. Live is off until the server owner enables it, and switching to it asks you to type LIVE." },
  { target: "nav-/signals", title: "Signals", body: "Every setup the engine finds, with entry, stop and target, and the reason it was traded or skipped." },
  { target: "nav-/market", title: "Market pulse", body: "The pairs the scanner watches, ranked by trend strength, with the regime of each one." },
  { target: "nav-/backtest", title: "Backtest", body: "Strategy results on past data, after fees, slippage and funding. Past results do not promise future returns." },
  { target: "nav-/history", title: "Journal", body: "Closed trades, your realized equity curve and a scorecard for each setup, so you can see what works." },
  { target: "close-all", title: "Close all, in one press", body: "If you need out, this closes every position the bot opened and turns auto trading off. It always asks you to confirm first." },
  { target: "nav-/settings", title: "Settings and email alerts", body: "Set your risk per trade, leverage and limits. Under Email alerts, choose which events you want by email: signals, new trades, exits and safety limits." },
  { target: "tour", title: "That's the tour", body: "You can replay it any time from the Tour button in the header." },
];
