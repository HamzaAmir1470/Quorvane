"use client";
import { useEffect, useState } from "react";
import { engine, errorText } from "@/lib/api";
import { NOTIFY_KEY, useEngine, useToast } from "@/components/providers";
import { Button, Icon, cx } from "@/components/ui";

/** Desktop notifications for new signals and trades while Quorvane is open in a background tab. Stored in this browser. */
export function BrowserNotifications() {
  const toast = useToast();
  const [on, setOn] = useState(false), [supported, setSupported] = useState(true);
  useEffect(() => { setSupported(typeof Notification !== "undefined"); setOn(localStorage.getItem(NOTIFY_KEY) === "on" && typeof Notification !== "undefined" && Notification.permission === "granted"); }, []);
  async function toggle() {
    if (on) { localStorage.setItem(NOTIFY_KEY, "off"); setOn(false); return; }
    const p = await Notification.requestPermission();
    if (p !== "granted") { toast.error("The browser did not allow notifications. You can allow them in the site settings next to the address bar."); return; }
    localStorage.setItem(NOTIFY_KEY, "on"); setOn(true); toast.ok("Notifications are on for this browser while Quorvane is open.");
  }
  return (
    <div className="flex flex-wrap items-start gap-3 rounded-lg border border-line bg-surface px-4 py-3">
      <Icon name="bolt" className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold">Browser notifications</p>
        <p className="text-muted">{supported ? "A desktop notice for each new signal and trade while Quorvane is open in a background tab. The engine keeps trading on the server even when no tab is open." : "This browser does not support notifications."}</p>
      </div>
      <Button small disabled={!supported} onClick={() => void toggle()}>{on ? "Turn off" : "Turn on"}</Button>
    </div>
  );
}

/** Shows whether the server can send email, and sends one test email to the signed-in address. */
export function AlertsPanel() {
  const { state } = useEngine();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const ready = !!state?.alerts_configured;

  async function test() {
    setBusy(true);
    try { const r = await engine.testAlert(); toast.ok(`Test email sent to ${r.to}. Check your inbox and spam folder.`); }
    catch (e) { toast.error(errorText(e)); }
    setBusy(false);
  }

  return (
    <div className={cx("flex flex-wrap items-start gap-3 rounded-lg border px-4 py-3", ready ? "border-good/40 bg-good/5" : "border-warn/40 bg-warn/5")}>
      <Icon name="mail" className={cx("mt-0.5 h-5 w-5 shrink-0", ready ? "text-good" : "text-warn")} />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold">{ready ? "Email delivery is set up on the server" : "Email delivery is not set up yet"}</p>
        <p className="text-muted">
          {ready
            ? "Turn on the alerts you want below and save. Each engine cycle sends at most one summary email to your sign-in address."
            : "Your choices below are saved, but no email goes out until the server owner sets ALERTS_ENABLED=true and the SMTP settings in backend/.env."}
        </p>
      </div>
      <Button small loading={busy} disabled={!ready} onClick={() => void test()}>Send test email</Button>
    </div>
  );
}
