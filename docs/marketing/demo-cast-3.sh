#!/bin/bash
# Drives the third Passalong cast: the runner, working the queue with nobody watching.
#
#   asciinema rec apps/web/public/media/passalong-runner.cast -c ./docs/marketing/demo-cast-3.sh
#
# This one really does start Claude on a real repo and let it edit and commit, so it runs in a
# throwaway repo at /tmp/passalong-demo/shop with a failing test in it, and the agent is given a
# tight allowlist in that repo's agent.sh. Never point it at a repo you care about.
#
# It types each command at a readable speed, runs it for real against the server, and pauses long
# enough to read the answer. Nothing is faked; the ids on screen are the ids the server gave.
#
# It records as the codellyson account, set here rather than typed as a flag on every line, so the
# commands on screen are the ones a viewer would type. It never touches the work account.
set -u

# Work is stamped with the repo and branch it was written in, and that stamp shows on camera. So
# the cast runs from a small demo repo rather than from wherever you launched it.
DEMO_DIR=${DEMO_DIR:-/tmp/passalong-demo/shop}
if [ ! -x "$DEMO_DIR/agent.sh" ]; then
  printf 'No sandbox at %s. It needs a git repo, a failing test and an agent.sh.\n' "$DEMO_DIR"
  exit 1
fi
cd "$DEMO_DIR" || exit 1
# Back to the state where the test fails, so the agent has something real to fix.
git reset -q --hard "$(git log --format=%H --grep='Order totals' -1)"

export PASSALONG_ACCOUNT=codellyson
export CLICOLOR=1
export TERM=${TERM:-xterm-256color}
# No pagers. A recorded session is not interactive, so `git log` paging through less stops the whole
# take at "Press RETURN to continue" and waits there forever.
export GIT_PAGER=cat
export PAGER=cat

CPS=${CPS:-0.030}     # seconds per character typed
PROMPT=$'\033[32m$\033[0m '

say()  { printf '\033[90m# %s\033[0m\n' "$1"; sleep "${2:-1.6}"; }
type_line() {
  printf '%s' "$PROMPT"
  local s=$1 i
  for (( i=0; i<${#s}; i++ )); do printf '%s' "${s:$i:1}"; sleep "$CPS"; done
  printf '\n'
}
run()    { type_line "$1"; sleep 0.35; eval "$1"; printf '\n'; sleep "${2:-2}"; }
# Shows a command's answer and keeps it, so the id the server gave can be typed in the next line.
# Both streams go through one file to keep them in the order a viewer saw them.
runcap() {
  type_line "$1"; sleep 0.35
  local t; t=$(mktemp)
  eval "$1" >"$t" 2>&1
  cat "$t"
  CAP=$(cat "$t"); rm -f "$t"
  printf '\n'; sleep "${2:-2}"
}
beat()   { sleep "${1:-1}"; }
act()    { sleep 1.2; clear; printf '\n'; }

clear
printf '\n'
say "The same loop, with nobody watching it." 2.2

# ---- the problem -------------------------------------------------------------------------------
say "A real repo, with a real failing test." 1.4
run "npm test 2>&1 | tail -6" 3.4

# ---- the work ---------------------------------------------------------------------------------
act
runcap 'passalong new "Delivery is being taxed in the UK order total, and it should not be. Fix it so the tests pass." --no-edit' 2.2
ID=$(printf '%s' "$CAP" | grep -xE '[a-z0-9]{8}' | head -1)
if [ -z "${ID:-}" ]; then printf '\n\033[31mStopped: no id came back. The line above says why.\033[0m\n'; exit 1; fi

# ---- the runner --------------------------------------------------------------------------------
act
say "The runner takes the work waiting for this repo and starts an agent on it." 1.8
say "What that agent may touch is decided up front, in agent.sh — not by the agent." 2.2
run "passalong work --once --agent ./agent.sh" 3.0

# ---- what it left behind -----------------------------------------------------------------------
act
say "It committed its own change, under the id of the work." 1.6
run "git log --oneline -2" 3.0

say "And handed in, so the board knows without anyone being asked." 1.6
run "passalong list \"Delivery is being taxed\"" 3.4

act
printf '\033[1mpassalong\033[0m — npm i -g passalong\n'
printf 'passalong.dev\n\n'
sleep 3
