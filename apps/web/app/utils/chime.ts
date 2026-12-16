/**
 * The hub's two sounds, made for it (public/sounds): `news`, a knock handed from left to right, as
 * a notification arrives; `card`, paper landing on the board, as you move a card. On unless
 * somebody turned them off on this device.
 */
const OFF_KEY = "passalong:sound";
type Sound = "news" | "card";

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
const files: Partial<Record<Sound, Promise<AudioBuffer | null>>> = {};
let playing = 0;
let lastNews = 0;

async function load(sound: Sound, into: AudioContext) {
  const res = await fetch(`/sounds/${sound}.mp3`);
  return into.decodeAudioData(await res.arrayBuffer());
}

/** A browser plays nothing until the page has been clicked or typed in, so the first one opens it. */
export function readySound() {
  const open = () => {
    document.removeEventListener("pointerdown", open);
    document.removeEventListener("keydown", open);
    if (ctx) return;
    ctx = new AudioContext();
    void ctx.resume().then(rest);
    // A sound that doesn't load is a quiet hub, not an error.
    for (const sound of ["news", "card"] as const)
      files[sound] = load(sound, ctx).catch(() => null);
  };
  document.addEventListener("pointerdown", open);
  document.addEventListener("keydown", open);
}

/** Asleep between sounds, or an open page keeps the speakers awake. */
function rest() {
  if (!playing) void ctx?.suspend();
}

async function play(sound: Sound) {
  if (!soundOn()) return;
  const asked = Date.now();
  const buffer = await files[sound];
  if (!ctx || !buffer) return;
  playing++;
  await ctx.resume().catch(() => {});
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.onended = () => {
    playing--;
    rest();
  };
  // Held back until now by the browser: a late sound is worse than none.
  source.start(0, Date.now() - asked > 1000 ? buffer.duration : 0);
}

/** News arrived. Several at once are one sound. */
export function chime() {
  if (Date.now() - lastNews < 2000) return;
  lastNews = Date.now();
  void play("news");
}

/** You moved a card. */
export const cardSound = () => void play("card");
