/**
 * The sound of news arriving in the hub: two soft notes, drawn rather than fetched. On unless
 * somebody turned it off on this device.
 */
const OFF_KEY = "passalong:sound";

export function soundOn(): boolean {
  try {
    return localStorage.getItem(OFF_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSound(on: boolean) {
  try {
    on ? localStorage.removeItem(OFF_KEY) : localStorage.setItem(OFF_KEY, "off");
  } catch {}
}

let ctx: AudioContext | undefined;
let last = 0;

/** A browser plays nothing until the page has been clicked or typed in, so the first one opens it. */
export function readySound() {
  const open = () => {
    document.removeEventListener("pointerdown", open);
    document.removeEventListener("keydown", open);
    ctx ??= new AudioContext();
    // Asleep between sounds, or an open page keeps the speakers awake.
    void ctx.resume().then(() => {
      if (Date.now() - last > 1000) void ctx?.suspend();
    });
  };
  document.addEventListener("pointerdown", open);
  document.addEventListener("keydown", open);
}

export async function chime() {
  const asked = Date.now();
  // Several at once are one sound.
  if (!ctx || !soundOn() || asked - last < 2000) return;
  last = asked;
  await ctx.resume();
  // Held back until now by the browser: late news is not worth a sound.
  if (Date.now() - asked > 1000) return;
  for (const [i, pitch] of [659.25, 987.77].entries()) {
    const at = ctx.currentTime + i * 0.11;
    const note = ctx.createOscillator();
    const level = ctx.createGain();
    note.frequency.value = pitch;
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(0.12, at + 0.01);
    level.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
    note.connect(level).connect(ctx.destination);
    note.start(at);
    note.stop(at + 0.5);
    if (i) note.onended = () => ctx?.suspend();
  }
}
