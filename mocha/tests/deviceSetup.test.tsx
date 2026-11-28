// @vitest-environment jsdom
import "./jsdom-env";
import { setReducedMotion } from "./jsdom-env";
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import {
  parseConsoleLine,
  reduceStatus,
  type WifiStatus,
} from "@/lib/deviceSerial";
import { DeviceSetupHost } from "@/components/DeviceSetup";

/* parseConsoleLine (pure) -------------------------------------------------- */

describe("parseConsoleLine", () => {
  it("parses wifistatus output", () => {
    const event = parseConsoleLine("I (123) WIFI: WIFI status connected=1 ip=192.168.1.42 rssi=-52 url=http://172.24.61.123:3002");
    expect(event?.kind).toBe("wifi-status");
    expect(event?.status).toEqual({
      connected: true,
      ip: "192.168.1.42",
      rssi: -52,
      url: "http://172.24.61.123:3002",
    });
  });

  it("parses disconnected status (ip shown as -)", () => {
    const event = parseConsoleLine("I (123) WIFI: WIFI status connected=0 ip=-- rssi=-88 url=-");
    expect(event?.status?.connected).toBe(false);
  });

  it("parses connected and disconnected events", () => {
    expect(parseConsoleLine("I (1) WIFI: WIFI connected ip=10.0.0.7 rssi=-45")?.kind).toBe("wifi-connected");
    expect(parseConsoleLine("I (2) WIFI: WIFI disconnected reason=201")?.kind).toBe("wifi-disconnected");
  });

  it("parses saves: credentials, url, session, clear", () => {
    expect(parseConsoleLine("I (1) WIFI: WIFI credentials saved ssid=ParkNet, connecting")?.ssid).toBe("ParkNet");
    expect(parseConsoleLine("I (1) WIFI: WIFI url=http://host:3002")?.url).toBe("http://host:3002");
    expect(parseConsoleLine("I (1) WIFI: WIFI session=abc-123")?.session).toBe("abc-123");
    expect(parseConsoleLine("I (1) WIFI: WIFI session cleared")?.kind).toBe("session-cleared");
  });

  it("parses quest state, post failures and usage hints", () => {
    expect(parseConsoleLine("I (1) WIFI: QUEST state=active")?.state).toBe("active");
    expect(parseConsoleLine("I (1) WIFI: WIFI post failed: ESP_ERR (failures=3)")?.kind).toBe("post-failed");
    expect(parseConsoleLine("I (1) WIFI: WIFI post status=409 body={}")?.kind).toBe("post-failed");
    expect(parseConsoleLine("I (1) WIFI: WIFI no credentials; use: wifi <ssid> <password>")?.kind).toBe("usage");
  });

  it("returns null for unrelated firmware lines", () => {
    expect(parseConsoleLine("I (105343) mocha_tilt: ORIENT pitch=-0.5 roll=0.5 tilt=2.0")).toBeNull();
    expect(parseConsoleLine("I (105483) mocha_explore: EXPLORE score=0.01 moving=0 bout=0")).toBeNull();
    expect(parseConsoleLine("")).toBeNull();
  });
});

describe("reduceStatus", () => {
  it("folds events into the latest known status", () => {
    let status: WifiStatus | null = null;
    status = reduceStatus(status, parseConsoleLine("I (1) WIFI: WIFI status connected=0 ip=-- rssi=-90 url=-")!);
    expect(status?.connected).toBe(false);
    status = reduceStatus(status, parseConsoleLine("I (2) WIFI: WIFI connected ip=10.0.0.7 rssi=-45")!);
    expect(status).toMatchObject({ connected: true, ip: "10.0.0.7", rssi: -45 });
    status = reduceStatus(status, parseConsoleLine("I (3) WIFI: WIFI url=http://host:3002")!);
    expect(status?.url).toBe("http://host:3002");
    status = reduceStatus(status, parseConsoleLine("I (4) WIFI: WIFI disconnected reason=8")!);
    expect(status?.connected).toBe(false);
    expect(status?.ip).toBe("10.0.0.7"); // keeps last known ip
  });
});

/* DeviceSetup component ----------------------------------------------------- */

describe("DeviceSetup", () => {
  beforeEach(() => {
    cleanup();
    // jsdom has no Web Serial API by default.
    delete (navigator as unknown as Record<string, unknown>).serial;
  });

  it("opens from the host button and reports unsupported browsers", () => {
    render(<DeviceSetupHost />);
    fireEvent.click(screen.getByRole("button", { name: /set up device/i }));
    expect(screen.getByRole("dialog", { name: /device setup/i })).toBeInTheDocument();
    expect(screen.getByText(/no Web Serial API/i)).toBeInTheDocument();
  });

  it("shows the connect flow when Web Serial is available", () => {
    (navigator as unknown as Record<string, unknown>).serial = {};
    render(<DeviceSetupHost />);
    fireEvent.click(screen.getByRole("button", { name: /set up device/i }));
    expect(screen.getByRole("button", { name: /connect device/i })).toBeInTheDocument();
    expect(screen.queryByText(/no Web Serial API/i)).not.toBeInTheDocument();
  });

  it("closes via the close button", async () => {
    setReducedMotion(true); // exit becomes a short fade
    render(<DeviceSetupHost />);
    fireEvent.click(screen.getByRole("button", { name: /set up device/i }));
    const dialog = screen.getByRole("dialog", { name: /device setup/i });

    fireEvent.click(screen.getByRole("button", { name: /close device setup/i }));
    expect(screen.getByRole("button", { name: /set up device/i })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    // The exit fade runs to its end state (AnimatePresence's DOM removal is
    // framer-internal and does not fire under jsdom — style is the contract).
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
    expect(dialog.style.opacity).toBe("0");
  });
});
