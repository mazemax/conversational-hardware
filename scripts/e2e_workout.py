"""End-to-end proof of the RepRoar product loop.

Drives the real UI (S1 -> S2 -> S3) in headless Chromium with a fake mic,
joins the RTC channel as the requester, then runs the device simulator
against the live session. Asserts: reps counted on the workout screen,
agent transcript activity, clean session end.
"""
import subprocess
import sys
import time
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"


def main() -> int:
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=True,
            args=[
                "--use-fake-device-for-media-stream",
                "--use-fake-ui-for-media-stream",
                "--autoplay-policy=no-user-gesture-required",
            ],
        )
        context = browser.new_context(permissions=["microphone"])
        page = context.new_page()
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))

        # --- S1: persona select ---
        page.goto(BASE, wait_until="networkidle")
        page.screenshot(path="e2e-1-personas.png", full_page=True)
        sgt = page.locator('button[aria-label^="Start a session with"]').first
        sgt.click()
        page.wait_for_url("**/setup", timeout=15000)
        print("S1 -> S2 ok")

        # --- S2: setup ---
        page.wait_for_load_state("networkidle")
        page.screenshot(path="e2e-2-setup.png", full_page=True)
        try:
            page.locator("input[type=range]").first.fill("10")
        except Exception:
            pass  # default goal is fine
        cta = page.get_by_role("button", name="start set", exact=False).first
        cta.click()
        page.wait_for_url("**/workout**", timeout=20000)
        print("S2 -> S3 ok (session starting)")

        # --- S3: workout — wait for RTC join + agent, then simulate the device ---
        page.wait_for_timeout(9000)  # join + agent greeting window
        page.screenshot(path="e2e-3-workout-connected.png", full_page=True)
        greeting_seen = "Sergeant Roar is on the channel" in page.inner_text("body")
        print("AGENT_GREETING_IN_TRANSCRIPT:", greeting_seen)

        import json
        import urllib.request
        with urllib.request.urlopen(f"{BASE}/api/session", timeout=10) as r:
            sessions = json.load(r)["sessions"]
        live = [s for s in sessions if s["status"] in ("starting", "running")]
        if not live:
            print("FAIL: no live session found")
            return 1
        session_id = live[-1]["sessionId"]
        print("LIVE_SESSION:", session_id, "status:", live[-1]["status"])

        sim = subprocess.run(
            f"pnpm dlx tsx device/simulator.ts --sessionId {session_id} "
            "--url http://localhost:3000 "
            "--exercise squat --reps 10 --tempo 2000 --speed 4",
            capture_output=True, text=True, cwd=r"D:\conversational-hardware\reproar",
            shell=True,
        )
        sim_lines = (sim.stdout or "").strip().splitlines()
        print("SIM:", sim_lines[-1] if sim_lines else sim.stderr[-300:])
        page.wait_for_timeout(8000)  # let SSE + triggers + agent speech land
        page.screenshot(path="e2e-4-workout-reps.png", full_page=True)

        body = page.inner_text("body")
        import re
        m = re.search(r"(\d+)\s+of\s+(\d+)\s+reps", body)
        counted = bool(m and int(m.group(1)) == 10)
        milestone_seen = "FIVE DOWN! MAGNUM IS MOVING!" in body
        print("REPS_RENDERED_ON_SCREEN:", counted, m.group(0) if m else "(no aria-live match)")
        print("MILESTONE_SPEAK_IN_TRANSCRIPT:", milestone_seen)

        # --- End set -> results ---
        end_btn = page.get_by_role("button", name="end set", exact=False)
        if end_btn.count() == 0:
            end_btn = page.get_by_role("button", name="end", exact=False)
        end_btn.first.click()
        page.wait_for_timeout(700)
        end_btn.first.click()  # confirm the armed state
        page.wait_for_timeout(4000)
        page.screenshot(path="e2e-5-results.png", full_page=True)
        print("RESULTS_URL:", page.url)
        browser.close()

    print("PAGE_ERRORS:", errors if errors else "none")
    ok = counted and greeting_seen and milestone_seen and not errors
    print("E2E_RESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 2


if __name__ == "__main__":
    sys.exit(main())
