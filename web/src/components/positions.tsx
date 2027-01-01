"use client";
import { engine } from "@/lib/api";
import { money, price, signed } from "@/lib/format";
import { Badge, Button, Card, Direction, Empty } from "./ui";
import { useConfirm, useEngine } from "./providers";

export function Positions() {
  const { state, act } = useEngine();
  const confirm = useConfirm();
  const close = async (symbol: string) => {
    const r = await confirm({ title: `Close ${symbol}?`, confirmLabel: "Close position", danger: true, body: <p>This sends a market order to the exchange and cancels this position's stop loss and take profit orders.</p> });
    if (r !== null) await act(() => engine.close(symbol), `${symbol} closed`);
  };
  return (
    <Card title={`Open positions${state ? ` (${state.positions.length}/${state.max_positions})` : ""}`} id="pos">
      {!state ? <div className="h-24 animate-pulse rounded-lg bg-surface2" /> : state.positions.length === 0 ? (
        <Empty title="No open positions">Trades appear here with their stop loss status. Use Close to exit one at any time.</Empty>
      ) : (
        <div className="-mx-2 overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Open positions</caption>
            <thead><tr><th className="th">Pair</th><th className="th">Side</th><th className="th text-right">Size</th><th className="th text-right">Entry</th><th className="th text-right">Mark</th><th className="th text-right">Stop loss</th><th className="th text-right">Take profit</th><th className="th text-right">PnL (USDT)</th><th className="th">Protection</th><th className="th"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody className="divide-y divide-line">
              {state.positions.map((p) => (
                <tr key={p.symbol}>
                  <td className="td font-semibold">{p.symbol}.P</td>
                  <td className="td"><Direction side={p.side} /></td>
                  <td className="td num text-right">{money(p.qty, 4)}</td>
                  <td className="td num text-right">{price(p.entry)}</td>
                  <td className="td num text-right">{price(p.mark)}</td>
                  <td className="td num text-right text-bad">{p.stop ? price(p.stop) : "-"}{p.trailing && <div className="text-[11px] font-medium text-muted">trailing{p.hard_stop && p.hard_stop !== p.stop ? ` · backstop ${price(p.hard_stop)}` : ""}</div>}</td>
                  <td className="td num text-right text-good">{p.tp1 ? <><span className="block">{price(p.tp1)} <span className="text-[11px] text-muted">TP1</span></span><span className="block">{p.tp ? price(p.tp) : "-"} <span className="text-[11px] text-muted">TP2</span></span></> : p.tp ? price(p.tp) : "-"}</td>
                  <td className={`td num text-right font-semibold ${p.pnl >= 0 ? "text-good" : "text-bad"}`}>{signed(p.pnl, 4)}</td>
                  <td className="td">{p.protected ? <Badge tone="good">{p.trailing ? "Profit locked" : "Stop loss set"}</Badge> : <Badge tone="warn">Not managed by bot</Badge>}</td>
                  <td className="td text-right"><Button small onClick={() => void close(p.symbol)} aria-label={`Close ${p.symbol}`}>Close</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
