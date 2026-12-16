export type FocusClock = {
  startedAt: number;
  endsAt: number;
  plannedSeconds: number;
  pausedRemainingMs: number | null;
  pausedAt: number | null;
  accumulatedPausedMs: number;
};

export function remainingSeconds(clock: FocusClock, now = Date.now()): number {
  return Math.max(0, Math.ceil((clock.pausedRemainingMs ?? Math.max(0, clock.endsAt - now)) / 1000));
}

export function elapsedSeconds(clock: FocusClock, now = Date.now()): number {
  if (clock.pausedRemainingMs !== null) {
    return Math.max(0, Math.floor((clock.plannedSeconds * 1000 - clock.pausedRemainingMs) / 1000));
  }
  return Math.max(0, Math.min(clock.plannedSeconds, Math.floor((now - clock.startedAt - clock.accumulatedPausedMs) / 1000)));
}

export function pauseClock<T extends FocusClock>(clock: T, now = Date.now()): T {
  if (clock.pausedRemainingMs !== null) return clock;
  return { ...clock, pausedRemainingMs: Math.max(0, clock.endsAt - now), pausedAt: now };
}

export function resumeClock<T extends FocusClock>(clock: T, now = Date.now()): T {
  if (clock.pausedRemainingMs === null) return clock;
  return {
    ...clock,
    endsAt: now + clock.pausedRemainingMs,
    pausedRemainingMs: null,
    accumulatedPausedMs: clock.accumulatedPausedMs + (clock.pausedAt === null ? 0 : Math.max(0, now - clock.pausedAt)),
    pausedAt: null,
  };
}

export type FocusSessionKind = "focus" | "short_break" | "long_break";
export type FocusTimerState = FocusClock & {
  sessionId?: string;
  intention?: string;
  sites?: string[];
  taskId: string | null;
  kind: FocusSessionKind;
};

export function createFocusTimerState(
  kind: FocusSessionKind,
  durationMinutes: number,
  taskId: string | null,
  startedAt = Date.now(),
): FocusTimerState {
  const plannedSeconds = Math.max(1, Math.round(durationMinutes * 60));
  return {
    startedAt,
    endsAt: startedAt + plannedSeconds * 1000,
    plannedSeconds,
    pausedRemainingMs: null,
    pausedAt: null,
    accumulatedPausedMs: 0,
    taskId: kind === "focus" ? taskId : null,
    kind,
  };
}

export const focusStorageKey = (profileId: string) => `pace-focus-timer:${profileId}`;
export const focusChanged = "pace-focus-changed";

export function readFocusTimer(raw: string | null): FocusTimerState | null {
  if (!raw) return null;
  try {
    const timer = JSON.parse(raw) as FocusTimerState;
    if (!timer || !["focus", "short_break", "long_break"].includes(timer.kind)
      || !Number.isFinite(timer.startedAt) || !Number.isFinite(timer.endsAt)
      || !Number.isFinite(timer.accumulatedPausedMs)
      || !Number.isFinite(timer.plannedSeconds) || timer.plannedSeconds <= 0
      || (timer.pausedRemainingMs !== null && !Number.isFinite(timer.pausedRemainingMs))
      || (timer.intention !== undefined && typeof timer.intention !== "string")
      || (timer.sites !== undefined && (!Array.isArray(timer.sites)
        || !timer.sites.every((site) => typeof site === "string")))) return null;
    return timer;
  } catch {
    return null;
  }
}
