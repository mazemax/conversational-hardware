/**
 * Device console over the Web Serial API (Chrome/Edge).
 *
 * Talks to the Mocha firmware's USB command console (115200, line-terminated)
 * documented in firmware/mocha-turn/README.md — so the facilitator can
 * configure Wi-Fi telemetry, mode, and thresholds from the app itself
 * instead of a terminal. Line parsers are pure and unit-tested.
 */

export interface WifiStatus {
  connected: boolean;
  ip?: string;
  rssi?: number;
  url?: string;
}

export interface ConsoleEvent {
  kind:
    | "wifi-status"
    | "wifi-connected"
    | "wifi-disconnected"
    | "credentials-saved"
    | "url-saved"
    | "session-saved"
    | "session-cleared"
    | "quest-state"
    | "post-failed"
    | "usage";
  status?: WifiStatus;
  ip?: string;
  rssi?: number;
  ssid?: string;
  url?: string;
  session?: string;
  state?: string;
  detail?: string;
  raw: string;
}

const STATUS_RE = /WIFI status connected=(\d) ip=(\S+) rssi=(-?\d+) url=(\S+)/;
const CONNECTED_RE = /WIFI connected ip=(\S+)\s+rssi=(-?\d+)/;
const DISCONNECTED_RE = /WIFI disconnected reason=(\d+)/;
const CREDENTIALS_RE = /WIFI credentials saved ssid=(\S+), connecting/;
const URL_SAVED_RE = /WIFI url=(\S+)/;
const SESSION_SAVED_RE = /WIFI session=(\S+)/;
const SESSION_CLEARED_RE = /WIFI session cleared/;
const QUEST_RE = /QUEST state=(\S+)/;
const POST_FAILED_RE = /WIFI (?:post failed: .*|post status=\d+.*)/;

/** Parse one console line into a structured event (null when not recognized). */
export function parseConsoleLine(line: string): ConsoleEvent | null {
  const raw = line.trim();
  let m = STATUS_RE.exec(raw);
  if (m) {
    return {
      kind: "wifi-status",
      status: { connected: m[1] === "1", ip: m[2], rssi: Number(m[3]), url: m[4] },
      raw,
    };
  }
  m = CONNECTED_RE.exec(raw);
  if (m) {
    return { kind: "wifi-connected", ip: m[1], rssi: Number(m[2]), raw };
  }
  if (DISCONNECTED_RE.test(raw)) return { kind: "wifi-disconnected", raw };
  m = CREDENTIALS_RE.exec(raw);
  if (m) return { kind: "credentials-saved", ssid: m[1], raw };
  m = URL_SAVED_RE.exec(raw);
  if (m) return { kind: "url-saved", url: m[1], raw };
  m = SESSION_SAVED_RE.exec(raw);
  if (m) return { kind: "session-saved", session: m[1], raw };
  if (SESSION_CLEARED_RE.test(raw)) return { kind: "session-cleared", raw };
  m = QUEST_RE.exec(raw);
  if (m) return { kind: "quest-state", state: m[1], raw };
  if (POST_FAILED_RE.test(raw)) return { kind: "post-failed", detail: raw, raw };
  if (/WIFI (no credentials|no url|usage:)/.test(raw)) {
    return { kind: "usage", detail: raw, raw };
  }
  return null;
}

/** Fold console events into the latest known Wi-Fi status. */
export function reduceStatus(
  current: WifiStatus | null,
  event: ConsoleEvent,
): WifiStatus | null {
  const base: WifiStatus = current ?? { connected: false };
  switch (event.kind) {
    case "wifi-status":
      return event.status ?? current;
    case "wifi-connected":
      return { ...base, connected: true, ip: event.ip, rssi: event.rssi };
    case "wifi-disconnected":
      return { ...base, connected: false };
    case "url-saved":
      return { ...base, url: event.url };
    default:
      return current;
  }
}

// ---------------------------------------------------------------------------
// Browser client (Web Serial)
// ---------------------------------------------------------------------------

/** Minimal Web Serial surface (the DOM lib ships no SerialPort types). */
interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readonly readable: ReadableStream<Uint8Array> | null;
  readonly writable: WritableStream<Uint8Array> | null;
}

type LineHandler = (line: string) => void;

export class DeviceSerial {
  private port: SerialPortLike | null = null;
  private opened = false;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private handlers = new Set<LineHandler>();
  private disconnectHandlers = new Set<() => void>();
  private buffer = "";

  static supported(): boolean {
    return typeof navigator !== "undefined" && "serial" in navigator;
  }

  /** True only when the port is open — a picked-but-failed port does NOT count. */
  get connected(): boolean {
    return this.opened;
  }

  /** Fires when the link drops mid-session (unplug, reboot, OS release). */
  onDisconnect(handler: () => void): () => void {
    this.disconnectHandlers.add(handler);
    return () => this.disconnectHandlers.delete(handler);
  }

  private notifyDisconnect(): void {
    this.opened = false;
    this.disconnectHandlers.forEach((h) => h());
  }

  async connect(): Promise<void> {
    if (!DeviceSerial.supported()) throw new Error("Web Serial not supported in this browser");
    if (this.opened) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const nav = navigator as any;
    const port = (await nav.serial.requestPort()) as SerialPortLike;
    try {
      await port.open({ baudRate: 115200 });
    } catch (error) {
      // A picked-but-unopened port must not linger: it would make every later
      // connect() a no-op (this.port set) while send() throws — the zombie
      // state behind "Save Wi-Fi did nothing".
      this.port = null;
      throw error;
    }
    this.port = port;
    this.opened = true;
    void this.readLoop();
  }

  async disconnect(): Promise<void> {
    this.opened = false;
    try {
      await this.reader?.cancel();
    } catch {
      /* already closed */
    }
    try {
      await this.port?.close();
    } catch {
      /* already closed */
    }
    this.reader = null;
    this.port = null;
    this.buffer = "";
  }

  onLine(handler: LineHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  send(command: string): void {
    if (!this.opened || !this.port?.writable) throw new Error("Device not connected");
    const writable = this.port.writable;
    const writer = writable.getWriter();
    writer
      .write(new TextEncoder().encode(command + "\r\n"))
      .finally(() => writer.releaseLock());
  }

  private async readLoop(): Promise<void> {
    if (!this.port?.readable) return;
    this.reader = this.port.readable.getReader();
    try {
      for (;;) {
        const { value, done } = await this.reader.read();
        if (done) break;
        if (value) this.consume(new TextDecoder().decode(value));
      }
    } catch {
      /* link lost mid-session */
    }
    this.notifyDisconnect();
  }

  private consume(chunk: string): void {
    this.buffer += chunk;
    let idx: number;
    while ((idx = this.buffer.indexOf("\n")) >= 0) {
      const line = this.buffer.slice(0, idx).replace(/\r$/, "");
      this.buffer = this.buffer.slice(idx + 1);
      if (line.trim()) this.handlers.forEach((h) => h(line));
    }
  }
}

/** Convenience: the URL the device should reach this app at. */
export function defaultServerUrl(): string {
  if (typeof window === "undefined") return "http://localhost:3000";
  return window.location.origin;
}
