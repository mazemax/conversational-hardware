"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import {
  DeviceSerial,
  defaultServerUrl,
  parseConsoleLine,
  reduceStatus,
  type ConsoleEvent,
  type WifiStatus,
} from "@/lib/deviceSerial";
import { springSoft } from "./motion";

/**
 * DeviceSetup — facilitator panel for configuring the Mocha handheld over
 * its USB console (Web Serial API, Chrome/Edge). Replaces the terminal:
 * Wi-Fi credentials, app URL, interaction mode, and runtime movement
 * threshold are sent as the firmware's own console commands
 * (firmware/mocha-turn/README.md). Wi-Fi telemetry and the USB bridge must
 * never run at once — the panel warns when connected.
 */

const CONSOLE_TAIL = 6;

export default function DeviceSetup({ onClose }: { onClose: () => void }) {
  const reduced = useReducedMotion() ?? false;
  const serialRef = useRef<DeviceSerial | null>(null);
  const [supported] = useState(() => DeviceSerial.supported());
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ssid, setSsid] = useState("");
  const [password, setPassword] = useState("");
  const [serverUrl, setServerUrl] = useState(() => defaultServerUrl());
  const [mode, setMode] = useState<"explore" | "tilt">("explore");
  const [threshold, setThreshold] = useState("0.35");
  const [status, setStatus] = useState<WifiStatus | null>(null);
  const [lines, setLines] = useState<string[]>([]);

  const pushLines = useCallback((incoming: string[]) => {
    setLines((prev) => [...prev, ...incoming].slice(-CONSOLE_TAIL));
  }, []);

  const handleLine = useCallback(
    (line: string) => {
      const event: ConsoleEvent | null = parseConsoleLine(line);
      if (event) setStatus((prev) => reduceStatus(prev, event));
      pushLines([line]);
    },
    [pushLines],
  );

  // App address: the server reports its LAN address (/api/network) because
  // window.location.origin says "localhost" when opened locally — and for a
  // device, localhost means itself.
  useEffect(() => {
    let alive = true;
    fetch('/api/network')
      .then((res) => (res.ok ? res.json() : null))
      .then((n: { url?: string } | null) => {
        if (alive && n?.url) setServerUrl(n.url);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      void serialRef.current?.disconnect();
    };
  }, []);

  async function toggleConnect() {
    if (!serialRef.current) serialRef.current = new DeviceSerial();
    const serial = serialRef.current;
    setBusy(true);
    try {
      if (connected) {
        await serial.disconnect();
        setConnected(false);
      } else {
        await serial.connect();
        serial.onLine(handleLine);
        serial.onDisconnect(() => {
          setConnected(false);
          pushLines(["! USB link lost — reconnect to continue"]);
        });
        setConnected(true);
        try {
          serial.send("wifistatus");
        } catch {
          /* read-only probe; status refresh covers it */
        }
      }
    } catch (error) {
      pushLines([`! ${error instanceof Error ? error.message : String(error)}`]);
      setConnected(false);
    } finally {
      setBusy(false);
    }
  }

  function send(command: string) {
    const serial = serialRef.current;
    if (!serial?.connected) {
      pushLines(["! not connected — connect the device first"]);
      return;
    }
    try {
      serial.send(command);
      pushLines([`> ${command.split(" ")[0]} …`]);
    } catch (error) {
      pushLines([`! ${error instanceof Error ? error.message : String(error)}`]);
    }
  }

  const field =
    "w-full rounded-xl border border-ink/15 bg-panel/80 px-3 py-2 font-body text-sm text-ink placeholder:text-muted/60 focus:border-gold focus:outline-none";
  const btn =
    "rounded-xl px-3 py-2 text-[13px] font-bold uppercase tracking-[0.08em] transition-colors";
  const btnGold = cn(btn, "bg-gold text-ink hover:bg-gold-hot");
  const btnGhost = cn(btn, "border border-ink/15 text-muted hover:border-ink/30 hover:text-ink");

  return (
    <motion.div
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.98 }}
      transition={reduced ? { duration: 0.12 } : { ...springSoft }}
      role="dialog"
      aria-label="Device setup"
      className="fixed bottom-24 right-4 z-50 flex w-[340px] flex-col gap-3 rounded-2xl border border-ink/10 bg-panel p-4 shadow-panel"
    >
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-[0.08em] text-muted">
          <span
            className={cn(
              "h-2 w-2 rounded-full",
              connected ? "bg-leaf" : "bg-muted/50",
            )}
            aria-hidden
          />
          Device setup
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close device setup"
          className="rounded-full px-2 text-muted hover:text-ink"
        >
          ✕
        </button>
      </div>

      {!supported && (
        <p className="rounded-xl bg-ember/10 px-3 py-2 font-body text-xs text-ember">
          This browser has no Web Serial API — use Chrome or Edge on the machine
          the device is plugged into.
        </p>
      )}

      {supported && (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => void toggleConnect()}
            className={cn(btnGhost, "w-full", connected && "border-leaf text-leaf")}
          >
            {busy ? "Working…" : connected ? "Disconnect USB console" : "Connect device (USB)"}
          </button>

          {connected && (
            <>
              <div className="flex flex-col gap-2">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
                    Wi-Fi network
                  </span>
                  <input
                    value={ssid}
                    onChange={(e) => setSsid(e.target.value)}
                    placeholder="Network name (SSID)"
                    className={field}
                    autoComplete="off"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
                    Password
                  </span>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Wi-Fi password"
                    className={field}
                    autoComplete="off"
                  />
                </label>
                <button
                  type="button"
                  disabled={!ssid || !password}
                  onClick={() => send(`wifi ${ssid} ${password}`)}
                  className={btnGold}
                >
                  Save Wi-Fi to device
                </button>
              </div>

              <div className="flex flex-col gap-2">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
                    App address
                  </span>
                  <input
                    value={serverUrl}
                    onChange={(e) => setServerUrl(e.target.value)}
                    className={field}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </label>
                <button
                  type="button"
                  disabled={!serverUrl.startsWith("http")}
                  onClick={() => send(`url ${serverUrl}`)}
                  className={btnGhost}
                >
                  Save app address
                </button>
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
                  Interaction mode
                </span>
                <div className="flex gap-2" role="radiogroup" aria-label="Interaction mode">
                  {(["explore", "tilt"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      role="radio"
                      aria-checked={mode === m}
                      onClick={() => {
                        setMode(m);
                        send(`mode ${m}`);
                      }}
                      className={cn(
                        btnGhost,
                        "flex-1",
                        mode === m && "border-gold bg-gold/15 text-gold",
                      )}
                    >
                      {m === "explore" ? "Walking together" : "Wheel turns"}
                    </button>
                  ))}
                </div>
                <label className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
                    Walk threshold
                  </span>
                  <span className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0.2}
                      max={0.6}
                      step={0.05}
                      value={threshold}
                      onChange={(e) => setThreshold(e.target.value)}
                      className={cn(field, "w-20")}
                      aria-label="Movement threshold"
                    />
                    <button
                      type="button"
                      onClick={() => send(`explore ${threshold}`)}
                      className={btnGhost}
                    >
                      Set
                    </button>
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => send("session clear")}
                  className={btnGhost}
                >
                  Follow current session
                </button>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-ink/10 bg-panel/70 px-3 py-2">
                <div className="font-body text-xs text-ink">
                  <p className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        status?.connected ? "bg-leaf" : "bg-ember/60",
                      )}
                      aria-hidden
                    />
                    {status?.connected
                      ? `Connected${status.ip ? ` · ${status.ip}` : ""}${status.rssi !== undefined ? ` · ${status.rssi} dBm` : ""}`
                      : "Not on Wi-Fi yet"}
                  </p>
                  {status?.url && <p className="mt-0.5 truncate text-muted">{status.url}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => send("wifistatus")}
                  className={cn(btnGhost, "shrink-0")}
                >
                  Refresh
                </button>
              </div>

              <ol
                aria-label="Device console output"
                className="flex max-h-28 flex-col gap-0.5 overflow-y-auto rounded-xl bg-ink/5 p-2 font-mono text-[10px] text-ink/70"
              >
                {lines.map((line, i) => (
                  <li key={`${i}-${line.slice(0, 12)}`} className="truncate">
                    {line}
                  </li>
                ))}
              </ol>

              <p className="font-body text-[11px] italic text-muted">
                When Wi-Fi shows connected, unplug is safe — and do not run the USB
                bridge at the same time or movements post twice.
              </p>
            </>
          )}
        </>
      )}
    </motion.div>
  );
}

export function DeviceSetupHost() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="rounded-full border border-ink/15 bg-panel/70 px-4 py-1.5 font-body text-sm font-semibold text-muted transition-colors hover:border-ink/30 hover:text-ink"
      >
        ⚙ set up device
      </button>
      <AnimatePresence>
        {open && <DeviceSetup onClose={() => setOpen(false)} />}
      </AnimatePresence>
    </>
  );
}
