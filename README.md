# Quorvane

Rule-based signals, backtested strategies, paper trading and Binance Futures **testnet** orders. Live trading is off by default.

    Browser -> web (Vercel) -> https://engine.yourdomain.com -> your machine (backend) -> MongoDB

## 1. Requirements
- Node.js 22, a MongoDB Atlas database (or local MongoDB), and the project unzipped.
- For Cloudflare Tunnel: a Cloudflare account and a domain added to it.

## 2. Run the engine on your machine
    cd backend
    npm install
    cp .env.example .env        # Windows: copy .env.example .env
Make two secrets (run twice): `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

Edit `.env`: set `MONGODB_URI` (include a database name, e.g. `/futures`), `ENGINE_TOKEN` and `CRON_SECRET`. In Atlas, under Network Access, allow your public IP.

    npm test
    npm start
Check http://127.0.0.1:8000/api/health shows `{"ok":true}`. Also open https://fapi.binance.com/fapi/v1/ping to confirm your network reaches Binance.

## 3. Publish it: Option A, Cloudflare Tunnel (recommended)
No router changes or open ports.
1. Cloudflare dashboard > Networking > Tunnels > Create a tunnel. Name it `futures`.
2. Run the install command the dashboard shows for your operating system. Wait until the tunnel shows Healthy.
3. On the tunnel's Routes tab: Add route > Published application. Subdomain `engine`, your domain, Service URL `http://localhost:8000`.
4. Open https://engine.yourdomain.com/api/health.

Without a domain you can test with `cloudflared tunnel --url http://localhost:8000`. The address changes on every restart.

## 3. Publish it: Option B, open ports (instead of A)
1. Check your router's WAN IP matches the one a "what is my IP" site shows. If not, your ISP uses CGNAT and port forwarding will not work: use Option A.
2. Give the machine a fixed LAN IP. Forward TCP 80 and 443 on the router to it. **Do not forward 8000**: it is plain HTTP and would expose your token.
3. Point a DNS A record (or a free DuckDNS name, which handles changing IPs) at your public IP.
4. Install Caddy (it gets HTTPS certificates itself). Put this in a file named `Caddyfile`, then run `caddy run`:

        engine.yourdomain.com {
            reverse_proxy 127.0.0.1:8000
        }
5. Allow ports 80 and 443 in the firewall (Ubuntu: `sudo ufw allow 80,443/tcp`).
6. Test from mobile data, not your home Wi-Fi.

## 4. Keep it running
Turn off sleep on the machine.

    npm install -g pm2
    cd backend
    pm2 start server.js --name futures --node-args="--env-file=.env"
    pm2 save
    pm2 startup        # Linux/macOS: run the command it prints
On Windows, skip `pm2 startup` and add a Task Scheduler task (at log on) that runs `pm2 resurrect`.
Logs: `pm2 logs futures` (JSON lines, see Monitoring). After updating code: `npm install && pm2 restart futures`.
With Option B, also run Caddy as a service.

## 5. Web app and sign-in
1. In `backend/.env` set `ALLOWED_EMAILS` (comma separated). Use `*` to let anyone register. Each account has its own trades, settings and API keys. Set `KEY_SECRET`, and add keys in the app under Settings, not in `.env`.
2. SMTP: for Gmail, turn on 2-step verification and use an app password as `SMTP_PASS`.
3. Google (optional): in Google Cloud Console > APIs and services > Credentials, create an OAuth client ID of type **Web application**. Under **Authorized JavaScript origins** add every address you open the app at, for example `https://app.your-domain.com` and, for local testing, both `http://localhost:3000` and `http://localhost` (no paths, no trailing slash). Fill in the OAuth consent screen and, while it is in Testing, add your Google accounts as test users. Set the same client id as `GOOGLE_CLIENT_ID` in `backend/.env` and in the web app's environment (the button reads it at runtime, so no rebuild is needed). The engine checks Google's signature, the client id, the expiry and a verified email, then creates the account on first sign-in. The address must also be in `ALLOWED_EMAILS` unless that is `*`. If the button does not appear, open `/api/auth/config`: an empty `googleClientId` means the web app has no client id. "The given origin is not allowed" in the browser console means the address is missing from the authorized origins (changes there can take a few minutes).
4. Import the repo in Vercel with Root Directory `web`. Set `ENGINE_URL`, the same `ENGINE_TOKEN`, and `SESSION_SECRET` (32+ characters).
5. Deploy, choose Create an account, and enter the emailed code.

## News feeds
Forex Factory high-impact USD events load automatically and block entries around them. For X, set `X_BEARER_TOKEN` (paid API access). Posts are only analysed when `LLM_API_KEY` is set.

## Testnet trading (optional)
1. Create API keys on the Binance Futures testnet and save them in the app under Settings. Use one-way position mode.
2. Restart the engine, switch the web app to Demo, then turn on auto-trade.
3. Check on the testnet site that every position has both a stop and a take-profit order.

Balance, profit and history in the app come from a local ledger, not your testnet account.

## Market scanner, news and compliance
- Scanner: in Settings, set "Scan the most traded pairs" to 1-100. Start with 20.
- Calendar: add events to `backend/data/calendar.json`, e.g. `[{"name":"US CPI","time":"2027-01-13T13:30:00Z","importance":"HIGH"}]`. HIGH events block entries 30 minutes either side.
- News: your own feed job must write `backend/data/news.json`: `[{"source":"x","headline":"...","body":"...","published_at":"ISO time"}]`. Set `LLM_API_KEY` to have it analysed. If the LLM call fails, entries are blocked for 15 minutes.
- Compliance: dust floor, order velocity and halts on exchange restriction errors. Press Resume to clear a halt.

## Live trading (real money)
Do this only after testnet has run cleanly. Set `LIVE_ENABLED=true` and your live keys in Settings (no withdrawal permission, IP restricted), use one-way position mode, and restart. Each order is capped at `LIVE_MAX_NOTIONAL` USDT. Watch the first trades on Binance and confirm each has a stop. Any position the bot does not know about halts new entries.

## Strategies
Settings > Strategy picks the engine. New accounts start on **Trend Swing**; accounts saved before this version keep the strategy they were running. Read the Backtest page before choosing: none of these strategies has shown a statistically reliable edge after costs yet, so use Paper or Testnet.
- **Trend Swing** (`backend/quant/trendpro.js`, `decideSwing`): trades only with the 4h trend (close and EMA50 on the same side of EMA200, ADX 20+) when a 4h candle closes beyond the prior 30 candles (5 days). Same funding, volatility-shock and Bitcoin filters as Trend Pro. Stop 2.5 ATR(4h). Half closes at 3R (take profit 1) and the stop moves to break-even; the stop trails 3 ATR(4h) behind the best price from the first candle; the rest closes at 6R (take profit 2), which sits on the exchange. Backtest: +9.0% over the test period against Bitcoin buy and hold at -43.0%, out of sample +8.2%, max drawdown 23.8%. The previous exit (no take profit 1, an 8R target) made +11.0% but left take profit 1 empty and could put a short's target below zero on volatile coins.
- **Trend Pro** (`decide`): the 1h version. Enters on a pullback into EMA20 that resumes the 4h trend, or a 48h range breakout on 1.2x volume. Stop beyond the 10h swing, 1 to 3 ATR away. Half at 1.5R and the stop moves to break-even, the rest trails 3 ATR; a 5R target sits on the exchange; a trade that has not reached 1.5R in 72 hours is closed. It trades about four times as often as Trend Swing, and fees and slippage cost it more than its edge in the backtest.
- **Original confluence** and **My patterns** (3rd touch and retest with a confirmation candle): the previous engines. Both lost almost the whole test account after costs. When My patterns is selected, the engine produces and shows only My patterns signals.

Take-profit safety (every strategy): a stop on the wrong side of entry skips the signal; a short's target is never more than a 60% fall from entry, so never zero or negative; take profit 1 is filled at 1.5R when a strategy gives none; take profit 2 always lies beyond take profit 1. Saved open positions are repaired once on the next load. Each signal records the strategy that made it, and the Command page shows only the selected strategy's signals plus any signal behind an open position.

On the testnet and live, the exchange holds the original stop and the far target. Break-even, trailing, half and time exits are the engine's: it closes at market when the mark crosses them, so they need the engine running. The exchange stop is always the backstop.

## Risk limits
Enforced on the server for every order: risk per trade (0.25-2%, fees included in sizing), leverage capped by `MAX_LEVERAGE` (default 10) and Settings (max 20), a stop that must sit within half the estimated liquidation distance, max open positions, total open risk, the daily loss limit and the drawdown stop. Live orders are also capped at `LIVE_MAX_NOTIONAL` USDT.

## Research backtest
    cd backend
    npm run history       # downloads 2 years of public Binance futures 5m candles and funding into backend/history (no keys)
    npm run research      # Trend Swing, Trend Pro, their settings grids, walk-forward and the two original strategies; writes data/backtest-report.json
The web app shows the report on the Backtest page. It simulates 5-minute candles with taker fees (0.05% per side), slippage (0.02%, 0.05% on stops), real 8-hour funding payments, the same sizing and limits as the engine, entries at the next open after a closed candle, and the stop first when a candle touches both levels. Results are split in sample / out of sample, re-tested walk-forward, stress-tested (double costs, the 8% drawdown kill, 0.5% risk) and compared with holding Bitcoin. `--legacy` (included in `npm run research`) adds the original strategies; it takes around half an hour for five pairs. Use `node research/run.js --data ./history` for the trend strategies only (about 30 seconds). `--cache file.json` keeps the original strategies' signals between runs.

The older `npm run backtest` (signal-only replay with optional rules) still works. Turn an optional rule on in Settings only if it improves results on the unseen period with enough trades.

## Design system
The interface follows `web/design-system/quorvane/`, a package in the OpenDesign format: `DESIGN.md` is the brand contract (voice, colour roles, type, layout, components, safety patterns, accessibility), `tokens.css` holds the colour tokens that `src/app/globals.css` imports, and `manifest.json` describes the package. Change colours in `tokens.css` only.

## Preview the interface with sample data
No MongoDB, Binance or keys needed. Nothing you click is saved or sent anywhere.

    cd backend && npm run demo          # demo engine on 127.0.0.1:8000, sample Paper account
    cd web                              # in a second terminal
    # .env.local: ENGINE_URL=http://127.0.0.1:8000, ENGINE_TOKEN=any 16+ characters, SESSION_SECRET=any 32+ characters
    npm run dev                         # open http://localhost:3000 and sign in with any email and password
The trade journal shows Trend Swing trades from the backtest report (simulated). Run `npm run research` first so `data/backtest-report.json` exists.

## Email alerts

The engine can email each user a short summary when something happens on their account. It uses the same SMTP settings as the sign-in codes.

1. In `backend/.env`, set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `SMTP_FROM`. For Gmail: turn on 2-step verification, create an app password, and use `smtp.gmail.com`, port `587`, your Gmail address as `SMTP_USER` and the app password as `SMTP_PASS`.
2. Set `ALERTS_ENABLED=true`. `ALERTS_PER_HOUR` (default 12) caps emails per user per hour. Set `WEB_URL` to your https web address to add an "Open Quorvane" link.
3. Restart the engine.
4. Each user opens Settings > Email alerts, turns on the alerts they want and saves. Then they press Send test email.

Alert types, all off by default: new signals, new trades (fills), closed trades (stop, target, trailing stop, time exit and half profit), and safety limits (daily loss or drawdown limit reached, trading halted). A safety limit that stays tripped is emailed once, not every cycle. All alerts from one engine cycle go out as one email. Emails go only to the user's sign-in address and never contain API keys, passwords or codes. If SMTP fails, trading carries on and the error goes to the engine log.

## Guided tour

New users see a short tour the first time they open the dashboard. It points at the account numbers, the control center, the mode, Signals, Pulse, Backtest, Journal, Close all and Settings. Users can skip it at any step (Skip tour or Escape), use the arrow keys, and replay it from the Tour button in the header. The steps live in `web/src/lib/tour-steps.ts`, and each one points at an element with a matching `data-tour` attribute.

## Monitoring and alerts

- **Health checks:** `GET /api/health` answers when the process is up. `GET /api/ready` answers 200 only when MongoDB responds and the cycle loop is running and not failing, and 503 otherwise. Both are public and show no account data.
- **Uptime monitor:** point UptimeRobot, Better Stack or Healthchecks.io at `https://engine.yourdomain.com/api/ready`, checking every 1 to 5 minutes. Or run the built-in watchdog from a different machine: `*/5 * * * * cd /path/to/backend && node --env-file=.env scripts/watchdog.mjs` with `ENGINE_URL` and `OPS_ALERT_EMAIL` set. It emails once when the engine goes down and once when it is back.
- **Engine emails:** set `OPS_ALERT_EMAIL` (and the SMTP settings). The engine emails you when `OPS_FAIL_THRESHOLD` cycles in a row fail (default 3), when it recovers, when more than `OPS_ERROR_THRESHOLD` server errors happen in an hour (default 20), and before it exits after a crash. At most 6 of these an hour.
- **Logs:** one JSON object per line with time, level, message, request id, method, path, status and duration. Users appear as a short one-way code, never as an email, and anything that looks like a key, token or password is replaced with `[redacted]`. With pm2: `pm2 logs futures`. Use `LOG_FORMAT=pretty` to read them by hand.
- **Activity log:** every trade, settings change, API key change, mode switch, safety event, sign-in and plan change is written to the `audit` collection. Each user sees their own in Settings > Activity log and can download it as CSV. Entries older than `AUDIT_RETENTION_DAYS` (default 365) are removed automatically.

## Backups

    cd backend
    npm run backup                                     # writes backups/quorvane-<time>.qvbak.gz
    npm run restore -- backups/<file>                  # shows what is inside, changes nothing
    npm run restore -- backups/<file> --confirm RESTORE   # puts every document back

- Every collection (accounts, users, audit log) goes into one gzip file. The newest `BACKUP_KEEP` files are kept (default 14).
- Set `BACKUP_PASSPHRASE` to encrypt backups with AES-256-GCM. The users collection holds password hashes and sealed API secrets, so encrypt any copy that leaves the server, and keep the passphrase and `KEY_SECRET` somewhere safe: without `KEY_SECRET`, restored API keys cannot be decrypted.
- Schedule it, for example every 6 hours: `0 */6 * * * cd /path/to/backend && npm run backup >> backups/backup.log 2>&1`. Copy the files off the machine (cloud storage, another server) on the same schedule.
- Restore: stop the engine first. Add `--replace` to empty each collection before restoring, and `--only users,state` to restore some collections.
- MongoDB Atlas paid tiers also offer automatic cloud backups. These scripts work on the free tier too.
- Test a restore into a spare database at least once, so you know it works before you need it.

## Continuous integration

`.github/workflows/ci.yml` runs on every push to `main` and every pull request: a secret scan (`backend/scripts/check-secrets.mjs`), the backend tests, the web type check, the web tests and the production build. It needs no repository secrets. `.github/dependabot.yml` opens weekly pull requests for package updates. Push the contents of the `quorvane` folder as the repository root so GitHub finds the `.github` folder. Run `npm run check-secrets` in `backend` before you push.

## Plans and billing

- **Plans:** edit `backend/plans.json`. It holds every plan's name, price, billing interval and limits. The pricing page, Settings > Plan and the engine's limits all read it. Keep each `id` the same once people subscribe.

  | Plan | Price | Signals a day | Modes | Pairs scanned | Email alerts |
  | --- | --- | --- | --- | --- | --- |
  | Basic | $5 a month | 5 | Paper | 20 | No |
  | Pro | $17 a month | 25 | Paper, Testnet | 100 | Yes |
  | Elite | $25 a month | No limit | Paper, Testnet, Live | 200 | Yes |

  The daily signal limit keeps the strongest setups of the day, resets at midnight in `DAY_TIMEZONE`, and never stops the engine from managing open trades. Trend Swing trades on 4-hour candles, so on 20 pairs it usually finds fewer than 5 signals a day.
- **Free trial:** with billing on, a new account gets `trialDays` (7) of Basic the first time it opens the app. Set it to 0 for no trial.
- **No plan:** Basic is paid, so an account with no paid plan, no trial and no `fallbackPlan` has no plan. It can sign in, see its history and pay, but the engine makes no new signals for it and auto trading stays off. Open trades are still managed. To give unpaid accounts a plan instead, set `fallbackPlan` to that plan's id.
- **Turn billing on:** set `BILLING_ENABLED=true`. Until then every account has every feature. The first email in `ALLOWED_EMAILS` always has the top plan. `ALLOWED_EMAILS` still decides who can sign up: set it to `*` to open sign-ups.
- **What the plan controls:** daily signals, Testnet and Live, auto trading, email alerts and the number of pairs scanned. Live mode still needs `LIVE_ENABLED=true` and the typed word LIVE.

### Safepay, JazzCash and Easypaisa

A provider appears at checkout once all its values are set in `backend/.env` and `ENGINE_PUBLIC_URL` is your engine's public https address. `PAYMENTS_MODE=sandbox` (the default) sends every payment to the provider's test system. Users pick Card (Safepay), JazzCash or Easypaisa on the plan card in Settings > Plan.

- **Currency:** prices are in US dollars. Safepay charges the dollar price by card. JazzCash and Easypaisa charge in rupees at `PKR_PER_USD`, rounded up to a whole rupee, and the user sees the rupee amount before paying. JazzCash and Easypaisa stay off until `PKR_PER_USD` is set. The rate does not update itself, so change it when the market rate moves.
- **Renewals:**
  - **Card (Safepay):** renews automatically through Safepay Subscriptions. Create a monthly plan for each Quorvane plan in the Safepay dashboard (Subscriptions > Plans) at the same dollar price, and put the ids in `SAFEPAY_PLAN_BASIC`, `SAFEPAY_PLAN_PRO` and `SAFEPAY_PLAN_ELITE`. Safepay charges the card each month and retries failed charges. Its signed webhooks extend the plan, mark a failed charge, or end the subscription. Without a plan id, card payments for that plan are one-time.
  - **JazzCash and Easypaisa:** no automatic charges. Both offer tokenized or direct-debit payments only to merchants they approve separately, and not in their public sandboxes. These users renew from a link that the engine emails 3 days before the plan ends, on the day it is due, and twice during the grace period.
- **Grace period:** a late renewal keeps the plan working for `graceDays` (7). After that the account has no plan until it pays. Settings, trades and the activity log are kept.
- **Cancel any time:** Settings > Plan > Turn renewal off. The plan keeps the time already paid for and ends on its date, with no grace period. For a card subscription the engine also asks Safepay to cancel it, using `SAFEPAY_SUBSCRIPTION_CANCEL_PATH` (the cancel call's path from Safepay's API reference, with `{id}`). Until you set that path, turning renewal off emails `OPS_ALERT_EMAIL` to cancel the subscription in the Safepay dashboard. Do that promptly so the card is not charged again.
- **Reminder emails:** the engine checks every hour and sends each email once per billing period. `npm run renewals` runs the same check by hand. Emails use the SMTP settings and never ask for card details.

Setup:

1. **Get sandbox credentials.** Safepay: the sandbox API key, secret key and a webhook shared secret from the developer dashboard, plus the subscription plan ids. JazzCash: a sandbox merchant ID, password and integrity salt. Easypaisa: a sandbox store ID, hash key and the transaction-inquiry username, password and account number.
2. **Set the addresses in each dashboard:**
   - Safepay webhook: `https://engine.yourdomain.com/api/pay/safepay/webhook` (subscribe to `payment.succeeded` and the `subscription.*` events)
   - JazzCash return URL: `https://engine.yourdomain.com/api/pay/jazzcash/return`
   - Easypaisa postback URL: `https://engine.yourdomain.com/api/pay/easypaisa/return`
3. **Set `PKR_PER_USD`**, turn billing on, restart, and pay with each provider's test wallet or card.
4. **Check the result:** the plan changes in Settings > Plan, the payment shows under Payments, and Settings > Activity log records it.
5. **Test a renewal:** in the Safepay sandbox, let a subscription renew or fail and check the plan date and emails. For JazzCash and Easypaisa, set a test account's `planRenews` to two days from now in MongoDB and run `npm run renewals`.
6. **Go live** only after every provider works end to end in sandbox: switch to live credentials and set `PAYMENTS_MODE=live`.

How a payment is checked: every order is stored in the `payments` collection first. A plan is granted only when the provider's answer passes its check (JazzCash: the HMAC-SHA256 secure hash. Easypaisa: a server-to-server transaction inquiry, because its redirect is not signed. Safepay: the reporter API for one-time payments, and the HMAC-SHA512 webhook signature for subscriptions), the order and amount match, and the order is still pending. A webhook delivered twice is handled once. A wrong amount is held for review. Paying again before a plan ends adds a full month on top.

These integrations follow each provider's public integration guide. Field names change between versions, so compare them with the guide your account manager sends before going live. The addresses can be overridden with `SAFEPAY_HOST`, `SAFEPAY_CHECKOUT_URL`, `SAFEPAY_SUBSCRIBE_URL`, `JAZZCASH_CHECKOUT_URL` and `EASYPAISA_HOST`.

### Other ways to take payment

- A hosted payment link: put it in the plan's `checkout.url`.
- Whop: set `"provider": "whop"` in plans.json, each plan's `checkout.providerPlanId`, `WHOP_API_KEY`, and a webhook to `/api/webhooks/whop` for `payment.succeeded` with its secret in `WHOP_WEBHOOK_SECRET`.
- Any other provider: send signed Standard Webhooks to `/api/webhooks/billing` with `BILLING_WEBHOOK_SECRET`. Body: `{ "type": "subscription.updated", "data": { "email", "plan", "status", "current_period_end", "id" } }`.
- Manual billing: `npm run set-plan -- someone@example.com pro 31` gives that account the plan for 31 days. Add `--cancel` to end it.


## Landing page results

The landing page shows the Trend Swing backtest next to holding Bitcoin: the equity curve, monthly results, the largest drop and the checks against luck, labelled as hypothetical. The numbers come from `web/src/data/performance.json`, built from the research report. After a new `npm run research`, refresh it with `cd backend && npm run performance` (it reads `./history` for the Bitcoin line), then rebuild the web app.

## SEO

- Set `SITE_URL` in the web app's environment to its public address (for example `https://quorvane.com`). Canonical links, the sitemap, `robots.txt`, Open Graph and Twitter cards and structured data all use it. Without it the Vercel production address is used.
- Indexed: `/welcome`, `/pricing`, `/terms`, `/privacy` and `/risk`. Not indexed: the signed-in app, `/login` and the API.
- `/sitemap.xml`, `/robots.txt`, `/manifest.webmanifest`, `/opengraph-image` and `/twitter-image` are generated at build time.
- Structured data: Organization, WebSite, SoftwareApplication and FAQPage on the landing page, and breadcrumbs on pricing. No ratings, reviews or prices are claimed.
- After deploying, add the site to Google Search Console and Bing Webmaster Tools and submit `https://your-domain/sitemap.xml`.

## Legal pages

`/terms`, `/privacy` and `/risk` are drafts written for this product. Fill in the bracketed details in `web/src/lib/legal.ts`, have a lawyer in your country review all three before you take payments, and then set `draft: false` to remove the draft banner. Automated trading for other people may also need a licence where you or your customers live: ask about that in the same review. The sign-up form links to all three pages.

## Background running
Scanning and trading run on the engine server (`server.js`, every `CYCLE_SECONDS`), not in the browser. Switching tabs, closing the tab or locking the phone stops nothing. While the tab is in the background it refreshes every 30 seconds instead of 5 and catches up as soon as you come back. Settings > Email alerts has **Browser notifications** for a desktop notice of each new signal and trade while a Quorvane tab is open. If no scan has finished for three cycles, the app shows a notice to check that the engine process is running. On Vercel serverless there is no loop: the cron schedule decides how often it runs.

## Android app
The `android` folder holds a small Android app that opens Quorvane full screen in the phone's Chrome, so Google sign-in works. See `android/README.md` for installing the preview APK, hiding the address bar with `ANDROID_CERT_SHA256`, and building your own signed APK with the **Android app** GitHub workflow.

## Troubleshooting
- "Cannot reach the trading engine": check `pm2 status`, then the health URL.
- "Engine refused the connection": the two `ENGINE_TOKEN` values differ.
- Error 502 from Cloudflare: the engine is not running on port 8000.
- "The engine is busy": another request or engine cycle currently owns that account's write lock. Wait briefly and retry; background cycles skip accounts already being updated.
- `MongoServerSelectionError` or `ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR`: Atlas could not establish a TLS connection to a primary. Check that the cluster is running, the server's current public IP is allowed in Atlas Network Access, outbound TCP port 27017 is available, and `MONGODB_URI` is correct. Keep TLS certificate verification enabled.

## Limits
Stops and targets are checked once per cycle (`CYCLE_SECONDS`), and not at all while the machine is off. Not ported from the Python engine: the IOC/FOK expiry ratio (this version sends no such orders) and most of the original tests.
