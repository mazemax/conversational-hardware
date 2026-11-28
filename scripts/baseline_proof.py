"""Runtime proof for the ConvoAI Next.js quickstart baseline.

Drives the real UI: open page, click Start conversation, verify the agent
joins (agent state + greeting transcript over RTM), then end the call.
"""
import sys
import time
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"


def main() -> int:
    logs = []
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
        page.on("console", lambda m: logs.append(f"[{m.type}] {m.text}"))
        page.on("pageerror", lambda e: logs.append(f"[pageerror] {e}"))

        page.goto(BASE, wait_until="networkidle")
        page.screenshot(path="baseline-1-landing.png", full_page=True)

        buttons = page.locator("button")
        labels = [buttons.nth(i).inner_text().strip() for i in range(buttons.count())]
        print("BUTTONS:", labels)

        # Find and click the start conversation button
        start = page.get_by_role("button", name="start", exact=False).first
        if not start.count():
            print("FAIL: no start button found")
            return 1
        start.click()
        print("clicked start, waiting for agent...")

        # Wait for the greeting transcript from the agent (RTM event)
        deadline = time.time() + 45
        found = False
        while time.time() < deadline:
            body = page.inner_text("body")
            if "Ada" in body or "virtual assistant" in body or "How can I help" in body:
                found = True
                break
            time.sleep(1)
        page.screenshot(path="baseline-2-conversation.png", full_page=True)
        body = page.inner_text("body")
        print("AGENT_GREETING_FOUND:", found)
        print("PAGE_TEXT_SNIPPET:", body[:600].replace("\n", " | "))

        # End the conversation to release the agent
        for name in ["end", "stop", "hang"]:
            btn = page.get_by_role("button", name=name, exact=False)
            if btn.count():
                try:
                    btn.first.click()
                    print("clicked end/stop button")
                    break
                except Exception:
                    pass
        page.wait_for_timeout(3000)
        page.screenshot(path="baseline-3-ended.png", full_page=True)
        browser.close()

    interesting = [l for l in logs if any(k in l.lower() for k in ["error", "agent", "join", "rtm", "state"])]
    print("CONSOLE (filtered):")
    for l in interesting[-25:]:
        print(" ", l[:300])
    return 0 if found else 2


if __name__ == "__main__":
    sys.exit(main())
