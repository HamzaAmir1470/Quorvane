# Quorvane design system

This file is the brand contract for the Quorvane web app. It follows the OpenDesign package layout (`manifest.json`, `DESIGN.md`, `tokens.css`), so an OpenDesign agent, or any developer, can align new screens to it. `tokens.css` holds the values. Tailwind reads them in `tailwind.config.ts`, and `src/app/globals.css` builds the shared component classes on top.

## Product and voice

Quorvane automates crypto futures trading for people who want rules, not hunches. The interface earns trust by showing risk before reward and evidence before claims.

- Plain words, active voice, short sentences. Say "Auto trading is off", not "Auto-trade functionality disabled".
- Numbers carry their unit and their context: "1.8% today", "2.0% of 6% allowed".
- Never promise profit. Performance always appears with its drawdown, its period and its costs.
- Every state that blocks trading (halted, kill switch, live mode) says why and what fixes it.

## Colour

Dark is the default theme; light and "match my device" are in Settings. Colours are semantic, never decorative.

| Token | Role |
| --- | --- |
| `--bg`, `--surface`, `--surface2` | Page, card, inset or hover layers |
| `--line` | Borders and dividers |
| `--ink`, `--muted` | Primary text, secondary text and labels |
| `--primary` | The one action colour: primary buttons, focus ring, active navigation, links |
| `--accent` | Data highlights and Paper mode |
| `--good`, `--bad` | Long and profit, short and loss. Also Live mode (`--bad`) |
| `--warn` | Testnet mode, caution banners, drawdown above 5% |

Rules: one primary button per view. Profit and loss colours only on values that are profit or loss. Mode colours are fixed: Paper cyan, Testnet amber, Live rose.

## Typography

- Display: Sora (headings, KPI values). Body: Manrope.
- All numbers use tabular figures (`.num`, set globally with `tnum`).
- Scale: page title 24px semibold, card title 15px semibold, body 14.5px, labels 11.5px uppercase with 0.08em tracking (`.label`).
- Prices keep their exchange precision: four decimals under 1,000, two above.

## Layout and spacing

- App shell: 256px sidebar grouped as Trade, Analyze, Account; sticky glass top bar with engine status, mode chip, scanner and auto chips, and Close all on the right.
- Content width up to 1400px, 20px gaps between sections, card padding from `--pad` (compact density 0.85rem).
- Every page starts with `PageHeader`: eyebrow (the nav group), title, one line of context, actions on the right.
- Dashboard order: KPI row, equity curve with the control center, open positions, signals with strategy evidence.
- Mobile: bottom navigation with six items, cards stack, tables scroll sideways.

## Components

- `Card` (title, subtitle, action), `Kpi` (label, value, sub line, tone), `AreaChart` (equity curves with a dashed baseline), `Segmented` (two to five exclusive options), `Badge` and `.chip` (status), `Switch` (on and off settings), `Button` (primary, secondary, danger, ghost).
- Tables: uppercase 11.5px headers, right-aligned numbers, row hover, no zebra stripes.
- Empty states always say what will appear and the one step that makes it appear.
- Skeletons, not spinners, while data loads.
- `PageHeader` (eyebrow, title, one-line lead, actions on the right) opens every signed-in page, followed by a row of `Kpi` tiles where the page has numbers.
- `PlanCard`: name, tagline, price ("Price coming soon" while the price is unset), checked feature list and one action. The recommended plan gets a primary border. Used on /pricing and in Settings > Plan.
- Activity log: time, type label in its tone, plain-language action, and changed fields as `field: old → new` in small muted text.
- Guided tour: a dimmed backdrop with one highlighted element (2px primary ring) and a 360px card with step count, progress bar, Skip, Back and Next. Steps without an element show the card centred. Escape skips, arrow keys move.

## Safety and trust patterns

- Paper is the default mode. Switching to Live needs the server switch and the typed word LIVE.
- Turning on auto trading shows the risk limits in the confirmation before anything runs.
- Close all, Close position and Reset limits always confirm first; danger styling only for these.
- Halted and kill-switch banners sit above every page until resolved, each with its fix.
- The Backtest page leads with a warning that backtests do not guarantee results and shows losses, walk-forward and stress tests alongside returns.
- The public landing page shows no performance numbers and no testimonials.
- Legal pages show an amber draft banner until the owner marks them reviewed. Prices are never invented: an unset price reads "Price coming soon" and cannot be bought.
- Email alerts are opt-in per type, off by default, and never carry keys, passwords or codes. Settings shows plainly whether the server can send email.

## Motion and feedback

- Transitions 150 to 200ms on colour and position only. All motion is removed under `prefers-reduced-motion`.
- One live indicator: the pulsing engine dot. Nothing else animates on its own.
- Every action ends in a toast announced to screen readers: what happened, in one line.

## Accessibility

- Contrast meets WCAG AA in both themes. Focus is always visible (2px primary outline).
- Touch targets at least 34px (small buttons) and 42px (default).
- Switches and segmented controls use `role="switch"` and `role="radio"` with labels. Charts have an `aria-label` that states their point.
- Colour is never the only signal: long and short also show ▲ and ▼ and the words Long and Short.
