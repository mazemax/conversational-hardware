from playwright.sync_api import sync_playwright
import time, json, urllib.request

BASE = "http://localhost:3002"

def api(path, payload=None, method=None):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method,
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read())

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page(viewport={"width": 1440, "height": 810})

    # Intercept session start: real CTA click, but force explore mode so the
    # park-path UI (the new deliverable) is what we photograph.
    def rewrite_mode(route):
        req = route.request
        body = json.loads(req.post_data or "{}")
        body["interaction_mode"] = "explore"
        body["target_movements"] = 3
        route.continue_(method=req.method, post_data=json.dumps(body),
                        headers={**req.headers, "content-type": "application/json"})

    page.route("**/api/session", rewrite_mode)

    # --- S1: landing ---
    page.goto(BASE, wait_until="domcontentloaded")
    page.wait_for_timeout(1800)
    page.screenshot(path="D:/tmp/ui-1-landing.png")
    print("S1 landing captured")

    # --- click the real CTA -> /quest ---
    page.click("text=BEGIN THE ADVENTURE")
    page.wait_for_url("**/quest", timeout=30000)
    page.wait_for_timeout(3500)  # connecting beat + character settle
    page.screenshot(path="D:/tmp/ui-2-quest-connecting.png")
    print("S3 quest (connecting) captured")

    # grab the session id from the store's SSE... simpler: current session via API is
    # not listable; the CTA response was intercepted, so re-read it from the page.
    sid = page.evaluate("JSON.parse(window.localStorage.getItem('mocha:session') || 'null')")
    if not sid:
        # fall back: sniff the SSE session from performance entries is unreliable;
        # instead patch: the store keeps it in memory. Use telemetry without
        # sessionId (server routes to current session).
        print("no stored session id; using current-session routing")
        sid = None

    def telemetry(payload):
        if sid:
            payload = {**payload, "sessionId": sid}
        api("/api/telemetry", payload, method="POST")

    # --- one validated bout: landmark grows + diary entry + meter flash ---
    telemetry({"type":"movement","seq":1,"mode":"explore","ts":int(time.time()*1000),"inputSource":"simulator","meta":{"durationMs":3500}})
    telemetry({"type":"orientation","pitchDeg":11,"rollDeg":9,"ts":int(time.time()*1000),"inputSource":"simulator"})
    page.wait_for_timeout(2000)
    page.screenshot(path="D:/tmp/ui-3-quest-progress.png")
    print("S3 quest (1 wonder) captured")

    # --- finish: two more bouts -> completed -> auto page-turn ---
    telemetry({"type":"movement","seq":2,"mode":"explore","ts":int(time.time()*1000),"inputSource":"simulator","meta":{"durationMs":3600}})
    page.wait_for_timeout(900)
    telemetry({"type":"movement","seq":3,"mode":"explore","ts":int(time.time()*1000),"inputSource":"simulator","meta":{"durationMs":3400}})
    page.wait_for_url("**/outcome**", timeout=20000)
    page.wait_for_timeout(1500)
    page.screenshot(path="D:/tmp/ui-4-outcome.png")
    print("S4 outcome captured:", page.url)

    browser.close()
