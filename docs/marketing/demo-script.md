# Passalong demo script

Four recordings exist and this script covers more than they do. The
story is the loop — work comes in, somebody takes it, says how it is going, and hands it in with
proof — and every command below is a beat in that story rather than an item in a list.

Each scene gives you three things: **Type** (exactly what to run), **Shows** (what lands on
screen, so you know whether the take is good), and **Say** (one line of narration, in the product's
own plain words).

Written against passalong 1.8.0. If you update the CLI, re-read this: 1.8.0 added `wait`, dropped
`work --watch`, and changed what `reopen` and `archive` say on screen.

---

## What is covered, and what is not

Four casts are recorded. Measured against the promise the landing page makes, they cover one
clause of four. This is here so nobody has to watch all four to find that out.

> Everything your team gets lands at once and some of it gets dropped; Passalong **catches all of
> it**, **sends each request to the right person or their AI agent**, **follows it until it is done
> with proof**, and **leaves what reaches customers to your people**.

| The promise | Where it stands |
|---|---|
| Catches all of it | **Nothing.** Nothing arrives from outside a terminal in any cast: no email, no phone screenshot, no box in the hub, no alert, not even `attach`. |
| Sends it to the right person or agent | **Nothing.** Every cast is one account talking to itself. No `--to team/@handle`, no `#group`, no `assign`, no `release`. |
| Follows it until done with proof | **Covered well.** `take`, `progress`, `ask`, `wait`, `pass` with its reason, `hand-in` with evidence, `reopen`, `archive`, the runner, and a real Claude Code session. |
| Leaves what reaches customers to your people | **Nothing.** No customer thread anywhere. |

Against the five ideas in `docs/LOOP.md` §0 it is starker. Idea 5, work, is covered thoroughly.
Ideas 1 to 4 — things coming in, the agent sorting them into a project and a group, projects, and
documents — have no coverage at all. That is the half of the product that makes the next person or
agent start already knowing the product, and the `passalong-capture` skill is the thing that does
it.

### What can still be a cast

1. **Projects and documents.** The biggest hole and the most valuable. A Claude Code session
   finishing a piece of work, then running `/passalong-capture`: finding the project, reading its
   README and the page covering the area, changing what is no longer true, and adding a line to the
   Log. It is `demo-cast-4.sh`'s machinery, which works. Two cautions: it writes to a real
   project's documents, so make a throwaway project rather than touching anything real, and the
   session has to do some work first for there to be anything worth capturing — so budget two to
   three minutes, the longest cast yet.
2. **Addressing.** `--to builders/@someone`, a `#group`, `assign`, `release`. Needs a second person
   in the team, which means inviting the other account on this machine and putting its team back
   afterwards.
3. **A screenshot arriving.** `passalong attach` on a real image. It does not show intake from
   email or a phone, but it is the nearest a terminal gets.

### What cannot be a cast

The hub, a customer's email landing in the box, a phone's share sheet, a customer thread, and the
reminders for untaken and stalled work. Those are a browser and a phone, so they belong to the OBS
video, not to asciinema. The same goes for anything that depends on two people being visibly
different people: every cast so far is one account, and the handoff in `passalong-awkward.cast` is
one person playing both sides.

### Honest order of work

The documents cast first: "it gets done, with proof" is a claim other trackers also make, while
"the next person starts already knowing the product" is the one that is yours and the one nothing
currently shows. Then the OBS video for intake and the hub, since that is the first thing the
landing page claims and a terminal cannot show it. Addressing last — it is real, but it is the
clause a viewer is least likely to doubt.

---

## Before you record

### Use the right account

Two accounts are signed in on this machine:

| Name | Handle | Team | Safe to record? |
|---|---|---|---|
| `lukman` | @lukman | Khaime — 7 people, 1099 pieces of work | **No** |
| `codellyson` | @codellyson | builders — 4 pieces of work | Yes |

The `lukman` account is your real working board. Its Ready column names customers, live store
domains, teammates by name, and open security holes in production. Any frame of it is a data
leak you cannot take back once the video is published. Do not point a camera at it, including
`passalong board`, `passalong list`, the hub, or the status line while that account is current.

Record as `codellyson`. It is already the default at a terminal, so plain commands use it. Every
command also takes `--as <name>` if you need to be certain, and `PASSALONG_ACCOUNT=codellyson`
sets it for a whole shell.

### Make a clean team to record in

`builders` has four real pieces of work in it, including the two you just created while testing.
A demo reads better on an empty board that fills up as you talk. Make one, and record inside it:

```bash
passalong team create "Demo Co" --as codellyson
```

You become its owner and it becomes the current team for that account. When you are done
recording, switch back with `passalong team use builders`.

For the two-person beats — a handoff, a question and its answer — invite your other account in,
so there are genuinely two people in the room:

```bash
passalong team invite --as codellyson
```

That prints a link. Accept it as the other account:

```bash
passalong team join <link> --as lukman
```

Now `--as lukman` is a teammate in Demo Co and nothing of Khaime's is on screen. **Afterwards, put
that account back**: `passalong team use khaime --as lukman`. If you would rather not touch the
work account at all, record the one-person version of the script and narrate the second person's
side instead; the scenes below mark which ones need two.

### The editor will open

`passalong new "…"` opens your editor on the draft before sending it, so whoever wrote the work can
add detail. Your editor is now Neovim. That is either a nice beat or a wrecked take, so decide
before you hit record:

- **Show it** — type the sentence, let Neovim open, add a line of detail, `:wq`. This is the real
  experience and it demonstrates that work is just markdown.
- **Skip it** — add `--no-edit` and the sentence goes straight out. Faster, and better for the
  scenes where the editor is not the point.

The script marks which. Pick one and stay with it; switching mid-recording looks like a glitch.

### Terminal hygiene

- 100–110 columns, 30 rows. Wider wraps the board's lines; narrower hides the right-hand columns.
- Font at 16pt or more. People watch these on phones.
- A plain prompt. Your usual prompt is fine if it is short; a two-line prompt with git status eats
  a third of the frame.
- `clear` between acts, not between commands — the point is that the previous answer is still
  visible when the next command builds on it.
- Turn off notifications. Your own status line refreshes in the background and is safe to leave on,
  but check it is not showing Khaime's counts before you start.

---

## Part 1 — The terminal

Target length 6–8 minutes. If you need a short cut, Acts 2, 3 and 4 alone are a complete demo in
about 2 minutes.

### Act 1 — Who you are, and who you are with (~40s)

**Type**
```bash
passalong accounts
```
**Shows** Both accounts with handles and emails, a `*` on the default.
**Say** "A machine can be signed in to more than one account — work and personal. The starred one
is what I get at a terminal."

**Type**
```bash
passalong me --handle codellyson
```
**Shows** Your handle confirmed.
**Say** "This is how teammates address me. One handle, used everywhere."

**Type**
```bash
passalong team
```
**Shows** Demo Co, its members, the count of work.
**Say** "A team is the unit of sharing. Everyone in it sees the same board and can move anything
on it."

### Act 2 — Work comes in (~90s)

**Type**
```bash
passalong new "The checkout button is off-brand — wrong blue, and it sits too close to the total"
```
**Shows** Neovim opens on a markdown draft with `title` and `summary` already filled from your
sentence. Add a line of detail. `:wq`. Then: the id, `"…" is Ready for demo-co`, and a link.
**Say** "I write it down in a sentence. It opens as plain markdown so I can add what the next
person needs — a path, a screenshot, what done looks like — and then it is on the board."

**Type**
```bash
passalong new "Checkout totals are wrong for UK orders" --to "demo-co/@lukman" --no-edit
```
**Shows** `"Checkout totals…" is Ready for demo-co/lukman`.
**Say** "Or I address it to one person. Team, slash, their handle."

> Get the form right. `--to` is `team`, or `team/@handle`, or `"team/#group"` — quoted, because the
> shell reads a bare `#` as a comment. A bare `--to codellyson` is read as a **team** named
> codellyson, not a person; when no such team exists the work goes out with no team and no
> recipient at all, which is what happened to the two pieces you made while testing. Check any
> target with `passalong open <id> --print` before you record it.

**Type**
```bash
passalong new ./docs/marketing/demo-script.md --draft --no-edit
```
**Shows** The file goes up as it is, `in Draft`.
**Say** "A file that is already written goes up as it is. As a draft, it waits — nobody can take it
until I say it is ready."

**Type**
```bash
passalong attach ~/Desktop/checkout-button.png
```
**Shows** A markdown image line on stdout, and the uploaded size and link.
**Say** "A screenshot is a file. It hands me back the line of markdown that points at it, which I
paste into the work."
*(Have a real screenshot on the Desktop before you record this one.)*

### Act 3 — What is on the board (~60s)

**Type**
```bash
passalong board
```
**Shows** Needs you, Being worked on, Ready, each with a count; the done count and the hub link.
**Say** "Three questions answered in one screen: what needs me, who is on what, and what is ready
for anyone to take."

**Type**
```bash
passalong list checkout
```
**Shows** The matching rows, newest first, with id, state, age, title.
**Say** "Or search it."

**Type**
```bash
passalong open <id> --print
```
**Shows** The whole piece of work as markdown in the terminal, then its link.
**Say** "Any piece of work is markdown — frontmatter and whatever the next reader needs. Drop the
print flag and it opens in the browser instead."

**Type**
```bash
passalong ready --all
```
**Shows** The draft's id, and `1 Ready`.
**Say** "Everything I have read and I am happy with goes Ready in one command."

### Act 4 — Doing it (~2 min, the heart of the demo)

**Type**
```bash
passalong take
```
**Shows** The next piece of work waiting for this repo, printed in full, then `you hold <id> — hand
it in when it is done, or pass it with the reason`.
**Say** "No id needed — it gives me the next thing waiting here. Now nobody else can take it while
I hold it, and whoever wrote it can see I am on it."

**Type**
```bash
passalong progress <id> "Found it — the button uses the old token. Swapping it for the brand blue."
```
**Shows** `<id> — still yours`.
**Say** "One line as I go. The board shows it, so nobody has to come and ask. Go quiet for thirty
minutes and it is marked as gone quiet, which is the honest state."

**Type**
```bash
passalong hand-in <id> "Button now uses the brand blue and has the right spacing above the total." \
  --evidence "npm test — 48 passing. Screenshot: https://passalong.dev/f/checkout-after.png" \
  --pr "https://github.com/demo/shop/pull/412"
```
**Shows** `<id> is Done`.
**Say** "Handing in needs proof — what I ran and what came back, a link to the change, a
screenshot. Not because anyone distrusts me, but because my word about my own work is not something
a person can check, and proof is."

**Type**
```bash
passalong board
```
**Shows** It has moved out of Being worked on; the done count is up.
**Say** "And the loop closed."

### Act 5 — When it is not straightforward (~2 min)

These are the scenes that make it a product rather than a to-do list. **Needs two accounts.**

**Ask, and get an answer.**
```bash
passalong take <id of the UK totals work> --as lukman
passalong ask <id> "Is this VAT at 20% on the whole order, or on goods only?" --as lukman
```
**Shows** `asked. It is still yours; take it again once they have replied`.
**Say** "Stuck on something only a person can answer — so it asks, keeps the work, and waits.
It does not guess and it does not drop it."

```bash
passalong reply <id> "Goods only. Delivery is zero-rated." --as codellyson
```
**Shows** `sent. Whoever holds it reads it the next time it checks in`.
**Say** "I answer; whoever is on it reads that the next time it checks in. That is the whole
conversation, kept with the work."

Then either take it again, or — new in 1.8.0 — sit on `wait`, which blocks until the answer lands
and prints it:
```bash
passalong wait <id> --as lukman
```
**Shows** The reply, with who wrote it, and a line telling whoever is working to change course if
it changes anything.
**Say** "It does not poll and it does not forget. It waits."

This is the strongest beat in the whole demo. Shoot it.

**Pass it back.**
```bash
passalong pass <id> "This is a tax question, not a front-end one — it needs whoever owns pricing." --as lukman
```
**Shows** `handed back with your reason`.
**Say** "Not mine, or I am stuck. The reason is the point: 'not me' with no reason leaves the
sender exactly where silence did."

**Reopen what is not right.**
```bash
passalong reopen <the done id> "Blue is right, but it is still touching the total on mobile." --as codellyson
```
**Shows** `is Ready again — whoever takes it next reads why`.
**Say** "Finished work that is not right goes back with why, at the top, where the next person
reads it before starting."

**Hand it to someone, or take it back.**
```bash
passalong assign <id> @lukman
passalong release <id>
```
**Shows** `is now for lukman`; then `back in Ready — whoever had it has been told`.
**Say** "I can hand it to a person, a group, or the whole team — and take it back, and they are
told either way."

> `assign` takes `@handle` on its own, with no team prefix, unlike `--to` on `new`. Use the form
> each command wants, and confirm on screen before the take counts.

### Act 6 — It is your data (~30s)

**Type**
```bash
passalong export /tmp/demo-export && ls /tmp/demo-export | head
```
**Shows** `exported N → /tmp/demo-export`, then a directory of `.md` files.
**Say** "Every piece of work, as plain markdown, whenever you want it. No lock-in — there is
nothing to be locked into."

**Type**
```bash
passalong archive <id>
```
**Shows** `archived — off the board, and it no longer counts against your plan`.
**Say** "Archive takes it off the board. `rm` deletes it outright."

**Type**
```bash
passalong hub
```
**Shows** The browser opens on the board.
**Say** "And the same thing in a browser, for everyone who does not live in a terminal."
*(Check the hub is showing Demo Co, not Khaime, before this frame goes in.)*

### Act 7 — The queue runs itself (~60s, optional)

Strong material, but only record it if you have an agent script ready and a repo with real work in
it. A failed agent run on camera is worse than no agent scene.

**Type**
```bash
passalong work --once
```
**Shows** `→ <id> <title>`, the agent's output, then the finished id.
**Say** "This runs an agent on the work waiting for this repo, one piece after another. It takes
it, works, and hands it in with the commit — the same loop, nobody watching."

There is no `work --watch` in 1.8.0 — the always-on runner and its `--every` flag are gone, so
do not plan a scene around them.

### Skip in a public recording

`passalong admin create|list|grant|revoke`, `gift`, `gifts`, `ungift`. These are for whoever runs
the deployment, and `admin create` prints a token and a password link on screen. Record them
separately if you need an operator walkthrough, never in the main demo.

---

## Part 2 — Claude Code desktop

Same loop, from inside the editor, where most of the work actually happens. Target 4–5 minutes.
Have a real repo open with two or three pieces of work waiting for it.

### Scene 1 — Install it (~30s)

**Type** (in the terminal panel)
```bash
passalong setup
```
**Shows** What it installed: the capture skill, the MCP server, two hooks, a status line.
**Say** "One command teaches the editor about the team's work."

### Scene 2 — It already knows (~40s)

Start a fresh session in the repo.

**Shows** The status line showing what this worktree holds and how much needs you. The session
opens already knowing: *"4 pieces of work are ready for this repo."*
**Say** "I have not asked it anything yet. It opens knowing what is waiting here, because the work
lives with the team, not in my head."

### Scene 3 — Take it and work (~90s)

**Type** (in chat)
> Take the next piece of work and start on it.

**Shows** It calls `take`, prints the work, and begins. Then `progress` with a note as it goes.
**Say** "It takes the work — which locks it to this session, so two agents cannot both do it — reads
what the work says, and works out what done means. Nothing told it in advance; there are no
templates."

### Scene 4 — It stops to ask (~60s, the best scene you have)

Line up a piece of work with a genuine open question in it, so this happens for real.

**Shows** It calls `ask` and stops, holding the work.
**Say** "It will not guess. It asks, keeps the work, and waits."

**Type** (in the terminal panel, as the other account or from the hub)
```bash
passalong reply <id> "Goods only — delivery is zero-rated."
```

**Type** (in chat)
> Check for an answer and carry on.

**Shows** It takes the work again, reads the reply, continues.
**Say** "A person answers from a terminal, a phone, or the hub. It picks the answer up and carries
on. That is the handoff the name is about."

### Scene 5 — Hand in with proof (~45s)

**Type** (in chat)
> Hand it in.

**Shows** It calls `hand_in` with the note, the test output, and the commit. The status line and
the board update.
**Say** "Proof is not optional. What it ran, what came back, the commit. Something I can check
without reading the whole session."

### Scene 6 — What it learned, kept (~60s)

**Type** (in chat)
> /passalong-capture

**Shows** It finds the project, reads the README and the relevant page, updates what is no longer
true, adds a line to the Log, and reports which pages changed.
**Say** "The last step is the one everybody skips. What this session learned goes into the
project's pages — where the next person, or the next agent, reads it before they start. Work says
what somebody must still do. Pages say what is true now."

### Scene 7 — It will not let you walk away (~30s)

End the session while still holding something.

**Shows** The stop hook stopping you once, asking you to hand it in, pass it, or leave a note.
**Say** "Holding work and closing the laptop is how things go quiet. It asks once."

---

## Between takes

Reset the demo team without touching anything real:

```bash
passalong list --as codellyson                       # the ids in Demo Co
passalong rm <id> --as codellyson                    # one at a time, on purpose
passalong team use builders --as codellyson          # back to your own team
passalong team use khaime --as lukman                # put the work account back
```

There is no bulk delete, which is the right call for real work and a small annoyance here. Make the
demo team fresh for each full take rather than trying to rewind one.

Check before every recorded session:

- `passalong accounts` — is the star on `codellyson`?
- `passalong team` — does it say Demo Co?
- `passalong board` — is the board the small one?

All three, every time. One frame of the Khaime board in a published video is not recoverable.

---

## Recording it as a cast

The scripts that drive these recordings live next to this file. **The recordings themselves are
written straight into `apps/web/public/media/`**, which is where the site serves them from — one
copy, so a served cast can never drift from a source cast. That drift is not hypothetical: the
first recording was committed in two places and the served copy sat a version behind for an
afternoon.

Four casts, each driven by a script so one take is identical to the next.

- **`demo-cast.sh`** → `passalong-terminal.cast`, 1:49. The straight path: work written down, taken,
  progressed, handed in with proof, and the state change shown at the end.
- **`demo-cast-5.sh`** → `passalong-documents.cast`, 2:13. The half the other four leave out: a
  Claude Code session takes a piece of work, fixes it, hands it in with the test output, and then
  writes what it learned into the project's documents — so the next person picking up work on that
  product reads the rule before changing anything. See **The documents cast** below; it resets the
  project as well as the repo, and it is the only cast that writes to a project.
- **`demo-cast-4.sh`** → `passalong-claude-code.cast`, 1:23. A real Claude Code session in the
  terminal: it reads the repo, takes a named piece of work, fixes it, runs the tests, hands in with
  the evidence, and you watch the status line go from `passalong · 1 ready` to the work's id and
  back. The only cast that records a TUI, so it needs tmux, and the only one with a guard that
  refuses to record — see **The Claude Code cast** below.
- **`demo-cast-3.sh`** → `passalong-runner.cast`. The runner: a repo with a failing test, work
  written down, and `passalong work --once` starting an agent that fixes it, commits under the
  work's id, and hands in. This one genuinely lets an agent edit and commit, so it runs in a
  throwaway repo at `/tmp/passalong-demo/shop` and nowhere else. See **The sandbox** below.
- **`demo-cast-2.sh`** → `passalong-awkward.cast`, 1:53. What happens when it does not go straight
  through: a question that stops the work, the answer arriving while `wait` blocks, a pass with its
  reason, a hand-in reopened, and an archive. In this one the teammate's reply is sent by the same
  account from a backgrounded shell five seconds after the question — the reply and the wait are
  real, what is staged is one person playing both sides. Record it with two accounts if you want
  two names on screen.

`demo-cast.sh` drives the whole terminal demo: it types each command at a
readable speed, runs it for real against the server, and pauses long enough to read the answer. One
take is identical to the next, and the ids on screen are the ids the server gave.

It records as the `codellyson` account and from a small throwaway repo at
`/tmp/passalong-demo/shop`, so the work is stamped `shop@main` rather than with whatever branch of
Passalong you happen to have checked out. It never touches the work account.

Check it will survive before you record one:

```bash
CHECK=1 ./docs/marketing/demo-cast.sh
```

That prints the account, the team, and whether the plan has room for new work — the three things
that stop a take halfway. It writes a probe piece of work and deletes it again.

Record:

```bash
asciinema rec --window-size 104x30 --idle-time-limit 2 -c "$PWD/docs/marketing/demo-cast.sh" apps/web/public/media/passalong-terminal.cast
```

Watch it back:

```bash
asciinema play apps/web/public/media/passalong-terminal.cast
```

The current cast runs 1:49, at 104x30, with no errors in it. `CPS=0.02` types faster if you want
it shorter; `--idle-time-limit` caps the dead air between commands at playback.

### The Claude Code cast

`demo-cast-4.sh` records this unattended, and it took eight takes to get there. Two rules carry
most of that cost, and breaking either brings back a failure that looks like something else.

**Ask nothing about the board.** `pickTodo` in the MCP server shows the Ready picker — "Take one of
the team's Ready work for this agent?" — and then waits up to ten minutes for a person. Its comment
says it is only asked on the `find_work` path, when the worktree holds nothing. So name the work in
the prompt, and let the session read files rather than ask what is waiting. An opening question
about the board killed five takes, and it was only ever there to scroll a welcome box away.

**Never trust the screen to be clean.** Claude Code pins a welcome box carrying the signed-in
account's email address. `/clear` redraws it, Ctrl-L does not move it, and it leaves the viewport
only once roughly twenty lines of output have pushed it off. The script scrolls it away with a
question about the repo, then **checks** for anything shaped like an email and refuses to record if
one is there. Two takes captured the address before that guard existed. These casts are published as
selectable text: the address would be copyable off the page.

**Do not read the screen for words.** Whether Claude is working is read from the screen *changing*,
not from what it says. Its working indicator is a random gerund with an optional counter —
`· Boogieing… (2s · ↓ 72 tokens)`, `✶ Boogieing…` with no counter, `Kneading… (running stop hook ·
53s)` — and it finishes in the past tense, `Worked for 4s`. Three takes were timed by matching "esc
to interrupt", which this version of Claude Code never prints: the checks silently did nothing, and
those takes only worked on the accident of a 25-second timeout. The driver now hashes the pane and
treats five identical reads as stopped, since the spinner redraws about once a second while
anything is happening, the stop hook included. An empty driver log means the detector worked; notes
in it mean it fell back on a timeout.

The one case where a still screen lies is the Ready picker, which is why that check stays explicit.

Three smaller things, each learned by watching a take fail: tmux will not attach without a `TERM` it
can find in terminfo; `tmux attach -r` makes the client read-only and silently refuses the driver's
keystrokes; and everything the script prints lands in the recording, so its own notes go to a log
file at `/tmp/passalong-cast-driver.log`.

One blemish remains, and it is small: the opening frames carry an unrelated connector's "1 MCP
server needs authentication" line, which is a connector on this machine rather than anything to do
with Passalong.

### The documents cast

Five takes, and four of the five failures were about the session being asked something or noticing
something, not about the writing. Three rules.

**Keep the work held into the capture.** The skill's first step is `find_work`, and the server
shows the Ready picker on that path only when the session holds nothing —
`now.held.length ? "" : pickTodo(...)`. Ask for the work and the write-up in one prompt and it
stays held throughout, so the picker never appears. Splitting them means saying "do not hand it in
yet" to keep the hold, and the session honours that to the end: one take wrote the documents,
refused to hand in, and spent its last forty seconds explaining that the work would go back to the
queue. The loop has to close on camera.

**Spell the whole job out.** Anything left open gets a question rather than an answer. "Make the
tests pass, then pass it along" produced a menu of five readings and the cast ended on it. Name the
steps and their order. `wait_settled` now treats Claude Code's own question — `Enter to select` —
the way it treats the picker: a still screen that has not finished, so the take aborts loudly
instead of ending on a menu nobody chose from.

**Reset the project, not just the repo.** This is the one that is easy to miss, because the take
looks fine until you read the last twenty seconds. Documents survive a take, and the next take's
session reads them: one correctly observed that the Log already described this exact bug being
fixed earlier that day, that duplicate copies of the work were piling up, and that *something must
keep reverting `total.js`* — which this script does. Right about the product, useless as a
recording. `reset_project` deletes the project's documents and the finished copies of the demo's
work before each take.

Two notes on the API, since both cost a wrong parser: `find_projects` with a `query` returns
`documents` as a **count**, and only `find_projects` with the project's **id** returns the list,
in a different shape — `{project, readme, documents, files, work, children, breadcrumbs}`. And
there is **no way to delete a project**, only its documents, which is why this cast uses the `shop`
project that Passalong made itself and never creates one.

### Shooting it live instead

The live version is still the better *demo*, because the picker is worth showing: the pause where a
person accepts their agent's request to take team work says something a script pressing Accept
cannot. Shoot it in kitty with OBS and answer the prompts yourself.

**Before you hit record**

- Claude Code's welcome box carries your account's email address. It survives `/clear` and Ctrl-L,
  and only leaves the screen once about twenty lines of output have pushed it off. Open the session,
  ask it something small, and let the answer scroll the box away **before** you start recording.
- `passalong setup` must have run: the status line and the hooks are half of what this scene shows.
- Work in the throwaway repo, not in anything real. An agent with edit rights is about to commit.
- With two accounts signed in, set `PASSALONG_ACCOUNT` before launching, or the MCP server will
  stop and ask which account it is acting as.

**The shots, in order**

1. **It already knows.** The status line reads `passalong · 1 ready` before you have typed
   anything. *Say:* "I have not asked it anything yet. It knows what is waiting here, because the
   work lives with the team rather than in my head."
2. **Ask it to take the work.** Type: *Take the next piece of work and finish it.* The MCP prompt
   appears. **Let it sit for a beat before you answer.** *Say:* "It will not take work out of the
   team's queue without asking. I say yes." Then Accept.
3. **The status line changes.** It now shows the work's id, `▸ zgp9rgsk`. *Say:* "That is what this
   session is holding. Nobody else can take it while I have it."
4. **The work itself.** The diff appears inline, then the tests run. Say nothing; let it work.
5. **The hand-in.** It calls passalong with the note and the evidence. *Say:* "Handing in needs
   proof — what it ran and what came back."
6. **The stop hook.** End the session while still holding something and it stops you once, asking
   you to hand in, pass it, or leave a note. *Say:* "Walking away still holding work is how things
   go quiet. It asks once."

**Recording settings:** kitty at 104 columns by 30 rows and 16pt or larger, OBS capturing that
window only, nothing else on the desktop. Check the top of the frame for your email before you
publish, every time.

### The sandbox the runner cast needs

`demo-cast-3.sh` will not run without `/tmp/passalong-demo/shop`, which holds four things:

- `total.js` — works out a UK order total, and taxes delivery when it should not.
- `test.js` — two `node:test` cases, one of which fails because of that.
- `package.json` — `"test": "node --test"`.
- `agent.sh` — the agent the runner starts, and the only thing deciding what it may touch.

The repo needs a commit whose message contains "Order totals", because the cast resets to it so the
test is failing again at the start of every take.

`agent.sh` is the part worth reading before you record:

```sh
exec claude -p "$@" \
  --permission-mode acceptEdits \
  --strict-mcp-config \
  --mcp-config '{"mcpServers":{"passalong":{"command":"passalong","args":["mcp"],"env":{"PASSALONG_ACCOUNT":"codellyson"}}}}' \
  --allowedTools "mcp__passalong__*,Read,Edit,Write,Bash(npm test:*),Bash(node:*),Bash(git add:*),Bash(git commit:*),Bash(git log:*)"
```

Three things in there are load-bearing, each learned by watching a run fail without it:

- **The prompt comes first.** `--allowedTools` takes any number of values and will swallow it.
- **`--mcp-config` with `--strict-mcp-config`.** Without them the agent reaches for whatever MCP
  servers the machine happens to have. On the first attempt it found Passalong as a hosted
  connector, whose tools are named `mcp__claude_ai_Passalong__*`, so an allowlist of
  `mcp__passalong__*` matched nothing: it fixed the code, committed, and then could not hand in or
  even post a blocked note. Giving it its own stdio server fixes the names and shuts out
  everything else.
- **`PASSALONG_ACCOUNT` in the server's env.** With two accounts signed in and nothing saying
  which, an unattended agent is refused and told to ask a person — correct behaviour, and a bad
  thing to discover mid-take.

Never point this cast at a repo you care about. It hands an agent edit and commit rights and walks
away, which is the whole point of the scene.

### Putting it on the site

The cast is a text file, a few kilobytes, and needs a player. Two ways:

- **Self-hosted**, which keeps it on your own domain: `npm i asciinema-player`, serve the `.cast`
  as a static file, and mount the player on the page. This is the one to use on passalong.dev.
- **asciinema.org**, with `asciinema upload`. One command, but it publishes to a public page on
  someone else's site, so read the cast first and decide if you want it there.

Either way, read the cast once before it goes out. It is plain text, so what is in it is exactly
what a viewer can copy out — including every id, link and account name on screen.

---

## The pitch, in case you need it on camera

> A team's work, for people and their agents. Work comes in — a customer's email, a screenshot from
> a phone, a line in the hub — and whoever does it takes it: one holder at a time, a note as it
> goes, and a hand-in with proof. What gets learned goes into the project's pages, so the next
> person or agent starts knowing it. It is plain markdown, and you can export all of it.

Three sentences if you only get three:

1. One holder at a time, so nothing is done twice and nothing is nobody's.
2. Handing in needs proof, so "done" is something a person can check.
3. Agents use exactly the same loop as people — same work, same board, same rules.
