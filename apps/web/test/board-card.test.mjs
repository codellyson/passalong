// A board card's height is capped by its lines, not left to its words. An agent's progress note ran
// to seven lines and a project's long name to three, so one card stood a page tall.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const card = readFileSync(new URL("../app/components/hub/BoardCard.vue", import.meta.url), "utf8");

test("the title is three lines at most, who has it and the project name one each", () => {
  assert.match(card, /class="line-clamp-3 [^"]*"/, "the title, as before");
  const working = card.slice(
    card.indexOf("v-if=\"(g.stage === 'working' || g.stage === 'review') && lead\""),
  );
  assert.match(
    working.slice(0, 300),
    /class="m-0 flex min-w-0 flex-wrap items-center /,
    "the state, the face and the name line up, and the name goes under the state when it must",
  );
  // A name ran off the edge of a narrow card: it may be cut with "…", never by the card.
  assert.match(working, /<span class="min-w-0 truncate text-fg">\{\{ holder \}\}<\/span>/);
  // Cut here, whole on the floating detail (HubCardDetail) rather than in the browser's own tooltip.
  assert.doesNotMatch(card, /:title=/);
  const detail = readFileSync(
    new URL("../app/components/hub/CardDetail.vue", import.meta.url),
    "utf8",
  );
  assert.match(detail, /<AppLinked :text="word\.note" inert \/>/, "the whole note on hover");
  assert.match(
    working,
    /class="hidden min-w-0 flex-\[1_1_6rem\] truncate max-md:line-clamp-2 [^"]*@\[80rem\]:inline"/,
    "a long note is cut: to one line, or to two on a phone, which has no hover",
  );
  // The project is a chip (HubProjectChip) that keeps its name to one line, and its width: the
  // label and the age go under it. They used to squeeze it to one letter.
  assert.match(
    card,
    /<p class="m-0 flex flex-wrap [^>]*>\s*(?:<!--[\s\S]*?-->\s*)?<HubProjectChip v-if="g\.project" :project="g\.project" class="max-w-full" \/>/,
  );
  const chip = readFileSync(
    new URL("../app/components/hub/ProjectChip.vue", import.meta.url),
    "utf8",
  );
  assert.match(chip, /<span class="min-w-0 truncate">\{\{ project\.title \}\}<\/span>/);
  assert.doesNotMatch(card, /break-words">\{\{ g\.project\.title/, "the project name never wraps");
});
