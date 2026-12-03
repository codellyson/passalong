#!/bin/bash
# Records a real Claude Code session working a piece of Passalong work, unattended.
#
# The thing that stops this, if you change the prompts: `pickTodo` in the MCP server shows the
# Ready picker — "Take one of the team's Ready work for this agent?" — and waits up to ten minutes
# for a person. Its comment says it is only asked on the find_work path, when the worktree holds
# nothing. So ASK NOTHING ABOUT THE BOARD here: name the work in the prompt, so `take` has nothing
# to ask about. Six takes died learning that, five of them on an opening question that only existed
# to scroll a welcome box away.
#
# The guards below each came out of a failed take. They were each written after a take failed, and the
# first one is the one that matters.
#   - It refuses to record while an email address is on screen. Claude Code pins a welcome box
#     carrying the signed-in account's address; /clear redraws it, Ctrl-L does not move it, and it
#     leaves the viewport only once roughly twenty lines of output have pushed it off. Two takes
#     captured the address before this guard existed.
#   - tmux will not attach without a TERM it can find in terminfo.
#   - `tmux attach -r` makes the client read-only and refuses the driver's keystrokes.
#   - Waiting for the absence of "esc to interrupt" needs waiting for its appearance first, or the
#     driver decides Claude has finished before it has started.
#
# Drives the fourth Passalong cast: a real Claude Code session in the terminal, using Passalong.
#
#   asciinema rec apps/web/public/media/passalong-claude-code.cast -c ./docs/marketing/demo-cast-4.sh
#
# Unlike the other three, this one records a TUI, so it needs tmux: the recording attaches to a
# tmux session while a driver in the background types into it and watches the screen to
# know when Claude has finished. Nothing here is faked — it is one Claude Code session doing the
# work, and the only thing the driver does is type what a person would type.
#
# It needs, on this machine: tmux; `passalong setup` run (for the status line and the hooks); the
# sandbox at /tmp/passalong-demo/shop with its failing test; and that folder already trusted in
# Claude Code, so the trust prompt does not land in the take.
set -u

SESSION=pldemo
WORKDIR=/tmp/passalong-demo/shop
export PASSALONG_ACCOUNT=codellyson
export GIT_PAGER=cat PAGER=cat
# tmux refuses to attach without a TERM it can find in terminfo, and a recorder running without a
# tty of its own does not set one: "open terminal failed: terminal does not support clear".
export TERM=xterm-256color
# tmux's attach client writes "_" in place of every multibyte character unless LC_CTYPE names a
# UTF-8 locale, and this environment has LANG, LC_ALL and LC_CTYPE all empty. The server keeps the
# glyph — `capture-pane` shows it — so nothing looks wrong while recording; it is the client's
# drawing, which is exactly what gets recorded. It cost a cast of Claude Code in which every ⏺, …,
# ✻ and ↓ was an underscore, including a dangling ")" where "(42s · ↓ 6.1k tokens)" had been.
# LANG and LC_ALL alone do NOT fix it; LC_CTYPE does. `tmux -u` on the attach as well.
export LC_CTYPE=${LC_CTYPE:-en_US.UTF-8}
export LANG=${LANG:-en_US.UTF-8}

pane() { tmux capture-pane -p -t "$SESSION" 2>/dev/null; }

# Anything printed while the recorder is running lands in the cast. Notes go here instead; only the
# hard failures, which mean no cast at all, are allowed to speak on stderr.
LOG=${LOG:-/tmp/passalong-cast-driver.log}
: > "$LOG"
note() { printf '%s\n' "$1" >> "$LOG"; }

# Claude prints "esc to interrupt" while it is working. Three clear reads in a row means it stopped.
wait_idle() {
  local quiet=0 i=0 screen
  while [ $i -lt "${1:-240}" ]; do
    screen=$(pane)
    if printf '%s' "$screen" | grep -qF "requests your input"; then
      # Claude is waiting on a person, which is not the same as having finished. Shown rather than
      # answered: a cast should not teach people to click through their own agent's questions.
      note "ELICITATION: the MCP server asked the person. Do not ask about the board here."
      return 2
    fi
    if printf '%s' "$screen" | grep -qF "esc to interrupt"; then quiet=0; else quiet=$((quiet+1)); fi
    [ $quiet -ge 3 ] && return 0
    sleep 1; i=$((i+1))
  done
  return 1
}
# Wait for something to leave the screen, rather than guessing how long it needs.
wait_gone() {
  local i=0
  while [ $i -lt "${2:-90}" ]; do
    pane | grep -qF "$1" || return 0
    sleep 1; i=$((i+1))
  done
  return 1
}
wait_for() {
  local i=0
  while [ $i -lt "${2:-90}" ]; do
    pane | grep -qF "$1" && return 0
    sleep 1; i=$((i+1))
  done
  return 1
}
# Whether Claude is working is read from the screen CHANGING, not from what it says. The working
# indicator is a random gerund with an optional counter — "Boogieing… (2s · ↓ 72 tokens)",
# "Transfiguring…", "Kneading… (running stop hook · 53s)" — and it finishes with a past tense,
# "Worked for 4s". Three takes were timed by matching "esc to interrupt", which this version of
# Claude Code never prints: the checks silently did nothing and the takes worked on the accident of
# a 25-second timeout. The spinner redraws about once a second while anything is happening, so a
# still screen means Claude has stopped, whatever words it used.
STILL_SAMPLES=${STILL_SAMPLES:-5}   # consecutive identical reads that count as stopped
SAMPLE_GAP=${SAMPLE_GAP:-1}

pane_hash() { pane | cksum; }

# Wait until the screen has been unchanged for STILL_SAMPLES reads. Returns 2 if the MCP server is
# asking the person something, which is a still screen that has NOT finished.
wait_settled() {
  local timeout=${1:-240} i=0 last="" now same=0
  while [ $i -lt "$timeout" ]; do
    if pane | grep -qF "requests your input"; then
      note "ELICITATION: the MCP server asked the person. Do not ask about the board here."
      return 2
    fi
    now=$(pane_hash)
    if [ "$now" = "$last" ]; then same=$((same+1)); else same=0; fi
    [ "$same" -ge "$STILL_SAMPLES" ] && return 0
    last=$now
    sleep "$SAMPLE_GAP"; i=$((i+SAMPLE_GAP))
  done
  return 1
}

# Wait for the screen to start moving, so a prompt that has not been picked up yet is not mistaken
# for one that has finished.
wait_started() {
  local timeout=${1:-30} i=0 base; base=$(pane_hash)
  while [ $i -lt "$timeout" ]; do
    [ "$(pane_hash)" != "$base" ] && return 0
    sleep 1; i=$((i+1))
  done
  return 1
}

wait_idle() { wait_settled "${1:-240}"; }

type_to_claude() {
  tmux send-keys -t "$SESSION" -l "$1"; sleep 0.9
  tmux send-keys -t "$SESSION" Enter
  wait_started 30 || note "the screen never moved after: $1"
}

# ---- preflight ---------------------------------------------------------------------------------
command -v tmux >/dev/null || { echo "tmux is not installed"; exit 1; }
[ -f "$WORKDIR/test.js" ] || { echo "No sandbox at $WORKDIR"; exit 1; }
grep -q '"passalong now --statusline"' "$HOME/.claude/settings.json" 2>/dev/null \
  || { echo "passalong setup has not been run: no status line, so half this cast is missing"; exit 1; }

# ---- preflight ---------------------------------------------------------------------------------
# CHECK=1 runs these and stops, so a take never dies on something knowable in advance.
preflight() {
  local bad=0 probe pid
  printf 'tmux      '; tmux -V 2>&1 || bad=1
  printf 'sandbox   '; [ -f "$WORKDIR/test.js" ] && echo "$WORKDIR" || { echo MISSING; bad=1; }
  printf 'setup     '
  grep -q '"passalong now --statusline"' "$HOME/.claude/settings.json" 2>/dev/null \
    && echo "status line and hooks installed" || { echo "passalong setup has not been run"; bad=1; }
  printf 'team      '; (cd "$WORKDIR" && passalong team 2>&1 | head -1) || bad=1
  printf 'room      '
  probe=$(cd "$WORKDIR" && passalong new "preflight — delete me" --no-edit 2>&1)
  pid=$(printf '%s' "$probe" | grep -xE '[a-z0-9]{8}' | head -1)
  if [ -n "$pid" ]; then
    (cd "$WORKDIR" && passalong rm "$pid" >/dev/null 2>&1)
    echo "can write work, and the probe was deleted"
  else
    printf 'CANNOT write work:\n%s\n' "$probe"; bad=1
  fi
  return $bad
}
if [ "${CHECK:-0}" = "1" ]; then preflight; exit $?; fi

# ---- the work, waiting -------------------------------------------------------------------------
cd "$WORKDIR" || exit 1
git reset -q --hard "$(git log --format=%H --grep='Order totals' -1)"
ID=$(passalong new "Delivery is being taxed in the UK order total, and it should not be. Fix it so the tests pass." --no-edit 2>/dev/null | head -1)
[ -n "$ID" ] || { echo "could not write the work down"; exit 1; }

# ---- the session ------------------------------------------------------------------------------
tmux kill-session -t "$SESSION" 2>/dev/null
tmux new-session -d -s "$SESSION" -x 104 -y 30 -c "$WORKDIR" \
  "claude --permission-mode acceptEdits --allowedTools 'mcp__passalong__*,Read,Edit,Write,Bash(npm test:*),Bash(node:*)'"
tmux set -t "$SESSION" status off
tmux set -t "$SESSION" -g focus-events on 2>/dev/null
# Claude Code pins a welcome box at the top of its first screen, and that box carries the signed-in
# account's email address. /clear redraws it and Ctrl-L does not move it; it leaves the viewport
# only once enough output has pushed it off. So the first exchange happens before the camera is on:
# it scrolls the box away, and it gives the cast something to open on.
wait_for "accept edits on" 90 || { echo "Claude Code did not start"; tmux kill-session -t "$SESSION"; exit 1; }
sleep 2

has_email() { pane | grep -qE '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'; }

# Nothing here asks Passalong anything. `pickTodo` in the MCP server puts the Ready picker up on
# the find_work path — "only asked when this worktree holds nothing" — so an opening question about
# the board is the one thing that stops an unattended take. Reading the repo does not.
scroll_away() {
  local tries=0
  while [ $tries -lt 3 ]; do
    case $tries in
      0) type_to_claude "Read total.js and test.js and tell me in a few lines what this code works out and what the tests check." ;;
      *) type_to_claude "Print the numbers 1 to 22, one per line, nothing else." ;;
    esac
    wait_idle 180
    [ $? -eq 2 ] && { echo "Stopped: something asked the person." >&2; return 2; }
    sleep 2
    has_email || return 0
    tries=$((tries+1))
  done
  return 1
}
scroll_away || { tmux kill-session -t "$SESSION" 2>/dev/null; exit 1; }

# Checked, not hoped for. A published cast is selectable text: the address would be copyable.
if has_email; then
  echo "REFUSING TO RECORD: the account's email is still on screen." >&2
  tmux kill-session -t "$SESSION" 2>/dev/null
  exit 1
fi

# ---- the driver, typing what a person would type ----------------------------------------------
(
  sleep 6
  type_to_claude "Take $ID and finish it."
  wait_idle 300
  # The stop hook runs after Claude finishes, and the work-in-progress indicator is already gone by
  # then, so wait_idle returns while the hook is still going. Closing the session at that moment
  # ends the cast on a spinner. Let the hook finish and be seen.
  # A settled screen already means the stop hook has finished: while it runs, the spinner keeps
  # redrawing, so the screen is not still.
  sleep 5
  tmux kill-session -t "$SESSION" 2>/dev/null
) 2>>"$LOG" &

# ---- the camera -------------------------------------------------------------------------------
exec tmux -u attach -t "$SESSION"
