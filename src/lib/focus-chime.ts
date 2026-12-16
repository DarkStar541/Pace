import type { FocusClock } from "./focus-timer";

let audio: AudioContext | undefined;
let armed: { profileId: string; startedAt: number } | undefined;

/** Call from Start or Resume so Safari can unlock audio during the click. */
export function armFocusChime(profileId: string, timer: FocusClock) {
  try {
    if (!audio || audio.state === "closed") audio = new AudioContext();
    armed = { profileId, startedAt: timer.startedAt };
    if (audio.state !== "running") void audio.resume().catch(() => {});
  } catch {
    // Audio may be unavailable or blocked by browser settings.
  }
}

export function playFocusChime(profileId: string, timer: FocusClock) {
  if (!audio || !armed || armed.profileId !== profileId || armed.startedAt !== timer.startedAt) return;
  if (timer.pausedRemainingMs !== null || Date.now() < timer.endsAt) return;
  armed = undefined;
  if (audio.state !== "running") return;

  const start = audio.currentTime;
  for (const [index, frequency] of [523.25, 659.25, 783.99].entries()) {
    const when = start + index * 0.14;
    const note = audio.createOscillator();
    const volume = audio.createGain();
    note.frequency.value = frequency;
    volume.gain.setValueAtTime(0.001, when);
    volume.gain.exponentialRampToValueAtTime(0.12, when + 0.025);
    volume.gain.exponentialRampToValueAtTime(0.001, when + 0.35);
    note.connect(volume).connect(audio.destination);
    note.onended = () => {
      note.disconnect();
      volume.disconnect();
    };
    note.start(when);
    note.stop(when + 0.36);
  }
}
