// @vitest-environment jsdom
import "./jsdom-env";
import { setReducedMotion, pumpFrames, resetFrames } from "./jsdom-env";
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pushMock = vi.fn();
const replaceMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
}));

import ModeChip from "@/components/ModeChip";
import MochaCharacter from "@/components/MochaCharacter";
import ParkDiary, { DIARY_CAP } from "@/components/ParkDiary";
import ParkPath from "@/components/ParkPath";
import WanderPulse from "@/components/WanderPulse";
import OutcomePage from "@/app/outcome/page";
import { useMochaStore } from "@/lib/store";
import type { QuestState, StartSessionResponse } from "@/lib/types";

/** Matches elements whose whole textContent satisfies the regex. */
function textMatches(re: RegExp) {
  return (_content: string, el: Element | null) =>
    !!el && re.test(el.textContent ?? "");
}

/* ----------------------------------------------------------------------- */
/* Store fixtures                                                           */
/* ----------------------------------------------------------------------- */

function makeQuest(overrides: Partial<QuestState> = {}): QuestState {
  return {
    sessionId: "s1",
    state: "active",
    interactionMode: "explore",
    progress: 0,
    target: 3,
    inputSource: "live",
    audioPath: "web",
    createdAt: Date.now() - 60_000,
    updatedAt: Date.now(),
    ...overrides,
  };
}

function makeSession(
  overrides: Partial<StartSessionResponse> = {},
): StartSessionResponse {
  return {
    sessionId: "s1",
    channel: "mocha-quest-s1",
    uid: 1,
    rtcToken: "rtc",
    rtmToken: "rtm",
    rtmUserId: "1",
    agentId: "mocha_agent",
    persona: "mocha",
    interactionMode: "explore",
    target: 3,
    audioPath: "web",
    ...overrides,
  };
}

function setDeviceStream(pitchDeg: number, rollDeg: number, ts: number) {
  useMochaStore.setState({
    device: {
      connected: true,
      inputSource: "live",
      audioPath: "web",
      orientation: { pitchDeg, rollDeg },
      orientationAt: ts,
    },
  });
}

/** Feed a moving orientation stream for `seconds` of virtual sample time. */
function feedMovingStream(seconds: number) {
  const steps = Math.ceil(seconds * 10); // 10Hz samples
  act(() => {
    for (let i = 1; i <= steps; i++) {
      setDeviceStream(i * 6, i * 3, 1000 + i * 100);
      pumpFrames(2); // ~2 rAF frames per sample
    }
  });
}

beforeEach(() => {
  setReducedMotion(false);
  resetFrames();
  useMochaStore.setState({
    session: null,
    quest: null,
    agentState: "idle",
    turns: [],
    device: {
      connected: true,
      inputSource: "live",
      audioPath: "web",
      orientation: null,
      orientationAt: null,
    },
    connection: "live",
    speakingLevel: 0,
    micLevel: 0,
    muted: true,
    error: null,
  });
});

afterEach(() => {
  cleanup();
  resetFrames();
});

/* ----------------------------------------------------------------------- */
/* ParkPath (§6.1)                                                          */
/* ----------------------------------------------------------------------- */

describe("ParkPath", () => {
  it("renders one socket per target landmark", () => {
    const { queryAllByTestId } = render(
      <ParkPath progress={0} target={3} paused={false} />,
    );
    expect(queryAllByTestId("park-path-socket")).toHaveLength(3);
  });

  it("grows the next landmark when progress advances", () => {
    const { queryByTestId, getByTestId, getByText, rerender } = render(
      <ParkPath progress={0} target={3} paused={false} />,
    );
    expect(queryByTestId("landmark-tree")).not.toBeInTheDocument();
    rerender(<ParkPath progress={1} target={3} paused={false} />);
    expect(getByTestId("landmark-tree")).toBeInTheDocument();
    expect(getByText("The Big Tree")).toBeInTheDocument();
  });

  it("never shrinks — a progress drop keeps grown landmarks", () => {
    const { getByTestId, rerender } = render(
      <ParkPath progress={2} target={3} paused={false} />,
    );
    expect(getByTestId("landmark-tree")).toBeInTheDocument();
    rerender(<ParkPath progress={0} target={3} paused={false} />);
    expect(getByTestId("landmark-tree")).toBeInTheDocument();
    expect(getByTestId("landmark-meadow")).toBeInTheDocument();
  });

  it("announces progress in wonder units", () => {
    render(<ParkPath progress={2} target={3} paused={false} />);
    expect(
      screen.getByRole("img", { name: /2 of 3 wonders discovered/i }),
    ).toBeInTheDocument();
  });
});

/* ----------------------------------------------------------------------- */
/* WanderPulse (§6.3) — honesty rules                                       */
/* ----------------------------------------------------------------------- */

describe("WanderPulse", () => {
  it("is hidden when there is no orientation stream", () => {
    render(<WanderPulse paused={false} />);
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("fills from the live movement stream", () => {
    setDeviceStream(0, 0, 1000);
    render(<WanderPulse paused={false} />);
    const meter = screen.getByRole("progressbar");
    feedMovingStream(2);
    expect(Number(meter.getAttribute("aria-valuenow"))).toBeGreaterThan(20);
  });

  it("desaturates and ribbons while paused, still showing real data", () => {
    setDeviceStream(0, 0, 1000);
    render(<WanderPulse paused />);
    expect(screen.getByRole("progressbar")).toHaveStyle({
      filter: "saturate(0.4)",
    });
    expect(screen.getByText("resting")).toBeInTheDocument();
  });
});

/* ----------------------------------------------------------------------- */
/* ModeChip (§9)                                                            */
/* ----------------------------------------------------------------------- */

describe("ModeChip", () => {
  it("labels the explore mode as Walking together", () => {
    render(<ModeChip mode="explore" />);
    expect(screen.getByText("Walking together")).toBeInTheDocument();
  });

  it("labels the tilt mode as Wheel turns", () => {
    render(<ModeChip mode="tilt" />);
    expect(screen.getByText("Wheel turns")).toBeInTheDocument();
  });

  it("switchable mode exposes both options with the active one checked", () => {
    useMochaStore.setState({ session: makeSession() });
    render(<ModeChip mode="explore" switchable />);
    expect(screen.getByRole("radio", { name: /wheel turns/i })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /walking together/i })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });
});

/* ----------------------------------------------------------------------- */
/* MochaCharacter (§4) — pose switching                                     */
/* ----------------------------------------------------------------------- */

describe("MochaCharacter pose switching", () => {
  it("reflects the agent state in the accessible label", () => {
    const { rerender } = render(
      <MochaCharacter agentState="idle" questState={null} />,
    );
    expect(screen.getByRole("img", { name: /mocha the dog$/i })).toBeInTheDocument();
    rerender(<MochaCharacter agentState="listening" questState={null} />);
    expect(
      screen.getByRole("img", { name: /mocha the dog, listening/i }),
    ).toBeInTheDocument();
    rerender(<MochaCharacter agentState="speaking" questState={null} />);
    expect(
      screen.getByRole("img", { name: /mocha the dog, speaking/i }),
    ).toBeInTheDocument();
  });

  it("walking-with-you: the explore stream drives the trot pose", () => {
    useMochaStore.setState({ quest: makeQuest() });
    setDeviceStream(0, 0, 1000);
    render(<MochaCharacter agentState="idle" questState="active" />);
    feedMovingStream(1);
    expect(
      screen.getByRole("img", { name: /walking with you/i }),
    ).toBeInTheDocument();
  });

  it("sniffing-around: ≥3s of reported stillness while active", () => {
    useMochaStore.setState({ quest: makeQuest() });
    setDeviceStream(10, 5, 1000);
    render(<MochaCharacter agentState="idle" questState="active" />);
    act(() => {
      pumpFrames(30); // register the stream as present
      pumpFrames(220); // ~3.5s of reported stillness
    });
    expect(
      screen.getByRole("img", { name: /sniffing around/i }),
    ).toBeInTheDocument();
  });

  it("tilt mode never enters the explore stream poses", () => {
    useMochaStore.setState({ quest: makeQuest({ interactionMode: "tilt" }) });
    setDeviceStream(0, 0, 1000);
    render(<MochaCharacter agentState="idle" questState="active" />);
    feedMovingStream(1);
    act(() => pumpFrames(240));
    expect(
      screen.queryByRole("img", { name: /walking with you|sniffing around/i }),
    ).not.toBeInTheDocument();
  });

  it("paused overrides the stream pose — a resting dog is not trotting", () => {
    useMochaStore.setState({ quest: makeQuest({ state: "paused" }) });
    setDeviceStream(0, 0, 1000);
    render(<MochaCharacter agentState="idle" questState="paused" />);
    feedMovingStream(1);
    expect(screen.getByRole("img", { name: /resting/i })).toBeInTheDocument();
  });
});

/* ----------------------------------------------------------------------- */
/* ParkDiary (§6.4)                                                         */
/* ----------------------------------------------------------------------- */

describe("ParkDiary", () => {
  it("stamps one entry per validated movement", () => {
    const { rerender } = render(<ParkDiary progress={0} target={3} />);
    expect(screen.getByText(/walk gently with me/i)).toBeInTheDocument();
    rerender(<ParkDiary progress={1} target={3} />);
    expect(screen.getByText(/Wonder 1 — The Big Tree/i)).toBeInTheDocument();
    rerender(<ParkDiary progress={2} target={3} />);
    expect(screen.getByText(/Wonder 2 — The Flower Meadow/i)).toBeInTheDocument();
  });

  it("caps the list however high progress climbs", () => {
    const { rerender } = render(<ParkDiary progress={0} target={5} />);
    rerender(<ParkDiary progress={20} target={5} />);
    expect(screen.getAllByText(/^Wonder \d+ —/)).toHaveLength(DIARY_CAP);
  });
});

/* ----------------------------------------------------------------------- */
/* S4 Outcome (§5-S4) — two warm endings, zero deficit framing             */
/* ----------------------------------------------------------------------- */

describe("Outcome page", () => {
  it("completed renders The Whole Park! with wonder copy", () => {
    setReducedMotion(true);
    useMochaStore.setState({
      quest: makeQuest({ state: "completed", progress: 3, target: 3 }),
      session: makeSession(),
    });
    render(<OutcomePage />);
    expect(
      screen.getByRole("heading", { name: /the whole park!/i }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(textMatches(/of 3 wonders/)).length,
    ).toBeGreaterThan(0);
  });

  it("ended renders Every Step Counts with honoured progress", () => {
    setReducedMotion(true);
    useMochaStore.setState({
      quest: makeQuest({ state: "stopped", progress: 1, target: 3 }),
      session: makeSession(),
    });
    render(<OutcomePage />);
    expect(
      screen.getByRole("heading", { name: /every step counts/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/you discovered 1 wonder/i)).toBeInTheDocument();
    expect(screen.getByText(/the park will be here/i)).toBeInTheDocument();
  });

  it("never uses failure framing in either variant", () => {
    setReducedMotion(true);
    useMochaStore.setState({
      quest: makeQuest({ state: "stopped", progress: 1, target: 4 }),
      session: makeSession(),
    });
    const { container, rerender } = render(<OutcomePage />);
    expect(container.textContent).not.toMatch(
      /fail|didn.?t complete|unfinished|incomplete|only 1|just 1|missed/i,
    );
    useMochaStore.setState({
      quest: makeQuest({ state: "completed", progress: 4, target: 4 }),
    });
    rerender(<OutcomePage />);
    expect(container.textContent).not.toMatch(/fail|incomplete|missed/i);
  });

  it("tilt variant speaks in turns of the wheel", () => {
    setReducedMotion(true);
    useMochaStore.setState({
      quest: makeQuest({
        state: "completed",
        interactionMode: "tilt",
        progress: 3,
        target: 3,
      }),
      session: makeSession({ interactionMode: "tilt" }),
    });
    render(<OutcomePage />);
    expect(
      screen.getAllByText(textMatches(/of 3 turns/)).length,
    ).toBeGreaterThan(0);
  });
});

/* ----------------------------------------------------------------------- */
/* Reduced motion (§3/§12) — full content parity                            */
/* ----------------------------------------------------------------------- */

describe("reduced motion", () => {
  beforeEach(() => {
    setReducedMotion(true);
  });

  it("keeps park-path content parity with static landmarks", () => {
    const { getByTestId, getByText } = render(
      <ParkPath progress={2} target={3} paused={false} />,
    );
    expect(getByTestId("landmark-tree")).toBeInTheDocument();
    expect(getByText("The Big Tree")).toBeInTheDocument();
    expect(getByTestId("landmark-meadow")).toBeInTheDocument();
  });

  it("keeps the movement meter rendered and honest under reduced motion", () => {
    setDeviceStream(0, 0, 1000);
    render(<WanderPulse paused={false} />);
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  it("MochaCharacter renders a static pose without the stream poses", () => {
    useMochaStore.setState({ quest: makeQuest() });
    setDeviceStream(0, 0, 1000);
    render(<MochaCharacter agentState="idle" questState="active" />);
    act(() => pumpFrames(60));
    expect(
      screen.getByRole("img", { name: /mocha the dog$/i }),
    ).toBeInTheDocument();
  });
});
