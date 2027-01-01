/**
 * Legal page drafts. Fill in the bracketed details, then have a lawyer in your country review all three documents
 * before you take payments. Set `draft` to false only after that review: it removes the draft banner.
 */
export const LEGAL = {
  draft: true,
  company: "[Company or owner name]",
  country: "[Country]",
  email: "[support email]",
  address: "[Registered address]",
  updated: "[Date of the reviewed version]",
};

export type LegalSection = { heading: string; body: string[] };
const c = LEGAL;

export const TERMS: LegalSection[] = [
  { heading: "Who we are", body: [`Quorvane is software operated by ${c.company}, ${c.address}, ${c.country} ("we"). These terms apply when you create an account or use Quorvane in any way. If you do not agree with them, do not use the service.`] },
  { heading: "What Quorvane is, and is not", body: ["Quorvane is a software tool. It scans market data, shows trading signals based on fixed rules, and can place orders on your own exchange account through API keys that you provide.", "We are not a broker, an exchange, an investment adviser or a portfolio manager. We never hold your money or crypto, and we cannot withdraw from your exchange account. Nothing in the app is investment, financial, tax or legal advice."] },
  { heading: "Who may use it", body: ["You must be at least 18 years old and able to enter a binding contract. You may not use Quorvane where crypto derivatives, automated trading or this service are not allowed, or if you are subject to sanctions.", "You are responsible for knowing and following the laws that apply to you, including any licence or registration needed to trade, and for any taxes on your results."] },
  { heading: "Your account and API keys", body: ["Keep your sign-in details private and tell us at once if you think someone else has used your account. You are responsible for activity in your account.", "Give Quorvane exchange keys with trading permission only, never withdrawal permission. We store the secret part encrypted and never show it again. You can remove keys at any time in Settings."] },
  { heading: "Your trading decisions", body: ["You choose the mode (Paper, Testnet or Live), the strategy, the risk per trade, the leverage and when automated trading is on. Orders placed by Quorvane are placed on your instruction and for your account.", "You alone are responsible for the results of trading with Quorvane, including losses. Read the Risk disclaimer before you use Testnet or Live mode."] },
  { heading: "Plans, payments and cancellation", body: ["Plans, prices and what each plan includes are shown on the pricing page. Payments are taken by our payment provider, not by us, under their terms.", "A subscription renews at the end of each billing period until you cancel it. Cancelling stops the next renewal; you keep access until the end of the period you paid for. [Refund policy to be set with your lawyer, in line with consumer law where your customers live.]", "We may change prices for future billing periods. We will tell you before a change applies to your subscription."] },
  { heading: "Acceptable use", body: ["Do not try to break, overload or get around the security or limits of the service, use it to manipulate markets, share your account, resell access without our written permission, or copy the service."] },
  { heading: "Availability and changes", body: ["We work to keep Quorvane available, but we do not promise it will run without interruption or error. Exchanges, data providers, hosting and email services can fail or change, and orders can be delayed, rejected or filled at worse prices.", "We may change, suspend or stop features. If we stop the service, we will give reasonable notice where we can."] },
  { heading: "No warranty", body: ["Quorvane is provided \"as is\" and \"as available\". To the fullest extent the law allows, we make no promise that it will be profitable, accurate, complete or fit for any purpose."] },
  { heading: "Limits on our liability", body: ["To the fullest extent the law allows, we are not liable for trading losses, lost profits, lost data or indirect losses, and our total liability for any claim is limited to the amount you paid us in the 12 months before the claim. Nothing in these terms limits liability that cannot be limited by law."] },
  { heading: "Ending your use", body: ["You can stop using Quorvane and delete your account at any time. We may suspend or close an account that breaks these terms or puts other users or the service at risk."] },
  { heading: "Law and disputes", body: [`These terms are governed by the laws of ${c.country}. [Courts or dispute process to be confirmed with your lawyer.]`] },
  { heading: "Changes to these terms", body: ["We may update these terms. We will show the date of the latest version and tell you about important changes before they apply. If you keep using Quorvane after that, the new terms apply."] },
  { heading: "Contact", body: [`Questions about these terms: ${c.email}.`] },
];

export const PRIVACY: LegalSection[] = [
  { heading: "Who is responsible", body: [`${c.company}, ${c.address}, ${c.country}, is responsible for the personal data described here. Contact: ${c.email}.`] },
  { heading: "What we collect", body: ["Account: your email address, a salted hash of your password (never the password itself) and, if you use Google sign-in, the email Google confirms.", "Trading data: your settings, mode, signals, open positions, trade history and an activity log of changes you and the engine make.", "Exchange keys: the API key you enter and its secret, which is stored encrypted.", "Plan and payments: your plan, its status and renewal date. Card and bank details go to our payment provider and never reach our servers.", "Technical data: server logs with the time, the page or action and a shortened one-way code of your email, used to find errors."] },
  { heading: "How we use it", body: ["To run your account and the trading engine, send the sign-in codes and the email alerts you turn on, apply your plan, keep the service secure, fix problems and meet legal duties. We do not sell your data and do not use it for advertising."] },
  { heading: "Legal basis", body: ["[If you serve people in the EU, UK or similar regions: performance of our contract with you, our legitimate interest in keeping the service secure, your consent for optional emails, and legal obligations. Confirm with your lawyer.]"] },
  { heading: "Who we share it with", body: ["Only service providers that help run Quorvane, under contracts that protect your data: hosting for the web app and the engine, MongoDB Atlas for the database, our email provider for codes and alerts, our payment provider, and Binance when you connect your keys. News analysis sends public headlines to an AI provider, never your personal data.", "We may share data when the law requires it."] },
  { heading: "How long we keep it", body: ["Account and trading data: while your account exists, then deleted within [30] days of closing it, except where the law requires longer.", "Activity log: [365] days. Database backups: the newest [14] copies, then overwritten. Server logs: [30] days."] },
  { heading: "Security", body: ["Passwords are hashed, exchange secrets are encrypted, sign-in sessions are signed, and backups can be encrypted. No system is perfectly secure, so use a key without withdrawal rights and a strong, unique password."] },
  { heading: "Your rights", body: [`You can ask to see, correct, export or delete your data, or object to how we use it, by writing to ${c.email}. You can turn email alerts off in Settings at any time. You may also complain to your data protection authority.`] },
  { heading: "International transfers", body: ["Our providers may store data in other countries. [Describe the safeguards used, for example standard contractual clauses, with your lawyer.]"] },
  { heading: "Children", body: ["Quorvane is not for anyone under 18, and we do not knowingly collect their data."] },
  { heading: "Changes", body: ["We will post updates here with a new date and tell you about important changes."] },
];

export const RISK: LegalSection[] = [
  { heading: "You can lose money, quickly", body: ["Crypto futures are highly risky. Prices can move sharply in minutes. With leverage, a small price move can wipe out your margin, and positions can be liquidated. Only trade money you can afford to lose completely."] },
  { heading: "Not advice, no promise of profit", body: ["Quorvane follows fixed rules. Signals can be wrong, and losing trades and losing streaks are expected. Nothing in the app is a recommendation to buy or sell, and no result is guaranteed."] },
  { heading: "Backtests have limits", body: ["Backtests show how rules would have behaved on past data, with assumed fees, slippage and funding. Real results can be worse. Past performance does not predict future results.", "Our own research backtest found no strategy with a proven edge after costs. Treat every result as a test, not a forecast."] },
  { heading: "Automation can fail", body: ["Software bugs, server or internet outages, exchange downtime, API errors, rejected orders, slippage and price gaps can cause losses, including losses larger than your stop. A stop order does not guarantee the exit price.", "While the engine is down, Paper trades are not managed. In Testnet and Live, stop orders placed on the exchange stay active, but other exits do not run."] },
  { heading: "Testnet is not live trading", body: ["The Binance testnet uses practice funds, and its prices, liquidity and fills can differ from the real market. Good testnet results do not mean live trading will work the same way."] },
  { heading: "Live trading is your decision", body: ["Live mode stays off unless the server owner turns it on and you confirm it. Use API keys without withdrawal rights, start small, and keep risk per trade low."] },
  { heading: "Rules where you live", body: ["Crypto derivatives and automated trading are restricted or banned in some countries. You are responsible for checking that you may use them."] },
];
