// Work made from a project only lands in it if the sentence tells the agent which project. These pin
// that the project is named by id, and that a team project's work is addressed to its team.
import assert from "node:assert/strict";
import { test } from "node:test";
import { newProjectAsk, projectAsk, readmeAsk, startProjectAsk } from "../app/utils/asks.ts";

const project = { id: "fld123", title: "Feature Work" };

test("a project's ask names the project by title and id", () => {
  assert.match(projectAsk(project), /^Add this to Passalong: /);
  assert.match(projectAsk(project), /the Passalong app "Feature Work" \(fld123\)\.$/);
  assert.match(readmeAsk(project), /app "Feature Work" \(fld123\)/);
});

test("a team project's work goes to that team, so the project's members can see it", () => {
  assert.match(
    projectAsk({ ...project, team: "acme" }),
    /^Add this to Passalong for the team acme: /,
  );
  assert.match(newProjectAsk("acme"), /for the team acme/);
  assert.doesNotMatch(newProjectAsk(), /team/);
});

test("starting a project says what was typed and has the agent ask for the rest", () => {
  assert.equal(
    startProjectAsk({ title: "", means: "" }),
    "Start a project in Passalong, private to me. Ask me what it is for and how to tell it is done. Then break it into pieces of work and save them in the project as drafts, so I can check them first.",
  );
  const all = startProjectAsk({
    title: " Launch invoicing ",
    means: "Every customer can send one\nand get paid",
    team: { slug: "acme", name: "Acme Ltd" },
  });
  assert.match(
    all,
    /^Start a project in Passalong called "Launch invoicing", for the team Acme Ltd \(acme\)\. It is done when: Every customer can send one and get paid\. Then /,
  );
  assert.doesNotMatch(all, /Ask me/);
  assert.match(
    startProjectAsk({ title: "Hire", means: "", team: { slug: "acme" } }),
    /for the team acme\. Ask me how to tell it is done\./,
  );
});
