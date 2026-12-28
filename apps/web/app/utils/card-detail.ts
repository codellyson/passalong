// Where a board card's floating detail sits, and what it says that the title does not already.

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/** Fixed to the window, by whichever edges keep it still while its height is still arriving. */
export interface DetailPlace {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

const WIDTH = 440;
/** Narrower than this is not worth reading beside the card. */
const NARROWEST = 300;
const TALLEST = 600;
const GAP = 8;

/**
 * Beside the card, on the right unless only the left has the room; where neither has, under or over
 * it. It hangs from the card's top in the upper half of the window and stands on its foot in the
 * lower half, so the full request arriving makes it longer and never moves it.
 */
export function detailPlace(card: Box, view: { width: number; height: number }): DetailPlace {
  const right = view.width - card.right - 2 * GAP;
  const left = card.left - 2 * GAP;
  const upper = (card.top + card.bottom) / 2 <= view.height / 2;

  if (Math.max(left, right) >= NARROWEST) {
    const onRight = right >= WIDTH || right >= left;
    const width = Math.min(WIDTH, onRight ? right : left);
    const x = onRight ? card.right + GAP : card.left - GAP - width;
    if (upper) {
      const top = Math.max(GAP, card.top);
      return { left: x, width, top, maxHeight: Math.min(TALLEST, view.height - top - GAP) };
    }
    const bottom = Math.max(GAP, view.height - card.bottom);
    return { left: x, width, bottom, maxHeight: Math.min(TALLEST, view.height - bottom - GAP) };
  }

  const width = Math.min(WIDTH, view.width - 2 * GAP);
  const x = Math.min(Math.max(GAP, card.left), view.width - width - GAP);
  if (upper) {
    const top = card.bottom + GAP;
    return { left: x, width, top, maxHeight: Math.min(TALLEST, view.height - top - GAP) };
  }
  const bottom = view.height - card.top + GAP;
  return { left: x, width, bottom, maxHeight: Math.min(TALLEST, card.top - 2 * GAP) };
}

/**
 * The summary, when it says more than the title. Work written without the reader has its whole
 * text as both, and the page said the same sentence three times (2026-11-07).
 */
export function ownSummary(title: string | null | undefined, summary: string | undefined): string {
  const words = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const s = (summary || "").trim();
  return s && !words(s).startsWith(words(title || "")) ? s : "";
}
