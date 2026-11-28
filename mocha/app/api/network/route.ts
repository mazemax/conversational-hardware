/**
 * GET /api/network — the address a hardware device on the same LAN should use
 * to reach this app. The browser's window.location.origin says "localhost"
 * when opened locally, but for a device "localhost" means ITSELF — so the
 * setup panel asks the server for its real LAN IPv4 instead. Virtual adapters
 * (WSL/Hyper-V/VMware) are skipped; falls back to the request's own host.
 */
import os from 'node:os';
import { NextResponse } from 'next/server';

const VIRTUAL = /wsl|hyper-?v|vmware|virtualbox|vethernet|loopback/i;

export function GET(request: Request) {
  const nets = os.networkInterfaces();
  let lan: string | undefined;
  for (const [name, addrs] of Object.entries(nets)) {
    if (VIRTUAL.test(name)) continue;
    for (const addr of addrs ?? []) {
      if (addr.family === 'IPv4' && !addr.internal) {
        lan = addr.address;
        break;
      }
    }
    if (lan) break;
  }
  const self = new URL(request.url);
  const url = lan ? `http://${lan}:${self.port}` : self.origin;
  return NextResponse.json({ url });
}
