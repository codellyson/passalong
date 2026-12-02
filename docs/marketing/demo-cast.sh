#!/bin/bash
# Drives the Passalong terminal demo for asciinema, so every take is identical.
#
#   asciinema rec apps/web/public/media/passalong-terminal.cast -c ./docs/marketing/demo-cast.sh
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
mkdir -p "$DEMO_DIR"
if [ ! -d "$DEMO_DIR/.git" ]; then
  git -C "$DEMO_DIR" init -q -b main
  git -C "$DEMO_DIR" commit -q --allow-empty -m "shop" 2>/dev/null
fi
cd "$DEMO_DIR" || exit 1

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

# ---- preflight: fail before the recording rather than halfway through ---------------------------
# Run with CHECK=1 to check without recording: CHECK=1 ./docs/marketing/demo-cast.sh
preflight() {
  local bad=0
  printf 'account   '; passalong me 2>&1 | head -1 || bad=1
  printf 'team      '; passalong team 2>&1 | head -1 || bad=1
  printf 'room      '
  local probe; probe=$(passalong new "preflight — delete me" --no-edit 2>&1)
  local pid; pid=$(printf '%s' "$probe" | grep -xE '[a-z0-9]{8}' | head -1)
  if [ -n "$pid" ]; then
    passalong rm "$pid" >/dev/null 2>&1
    printf 'can write work, and the probe was deleted\n'
  else
    printf '\033[31mCANNOT write work:\033[0m\n%s\n' "$probe"; bad=1
  fi
  return $bad
}
if [ "${CHECK:-0}" = "1" ]; then preflight; exit $?; fi
preflight >/dev/null 2>&1 || { printf '\033[31mNot ready to record. Run: CHECK=1 %s\033[0m\n' "$0"; exit 1; }

clear
printf '\n'
say "Passalong — a team's work, for people and their agents." 2.2

# ---- 1. where we are ---------------------------------------------------------------------------
run "passalong team" 2.6

# ---- 2. work comes in --------------------------------------------------------------------------
act
say "Write work down in a sentence." 1.4
runcap 'passalong new "The Pay now button uses the old brand blue, and it crowds the total" --no-edit' 2.4
ID=$(printf '%s' "$CAP" | grep -oE '[a-z0-9]{8}' | head -1)
if [ -z "${ID:-}" ]; then
  printf '\n\033[31mStopped: that did not come back with an id. The line above says why.\033[0m\n'
  printf '\033[31mRun the preflight at the top of demo-cast.sh before recording again.\033[0m\n'
  exit 1
fi

# ---- 3. the board ------------------------------------------------------------------------------
act
say "What needs me, who is on what, what is ready." 1.4
run "passalong board" 4.5

# ---- 4. doing it ------------------------------------------------------------------------------
act
say "Take it: one holder at a time, and the author can see I am on it." 1.6
say "It arrives as markdown. Nothing else." 1.2
run "passalong take $ID" 4.0

say "One line as I go, so nobody has to come and ask." 1.4
run "passalong progress $ID \"Found it — the button still uses the old token. Swapping it for the brand blue.\"" 2.4

say "Handing in needs proof a person can check." 1.6
run "passalong hand-in $ID \"Button uses the brand blue, with the right spacing above the total.\" --evidence \"npm test → 48 pass, 0 fail\"" 2.8

# ---- 5. closed --------------------------------------------------------------------------------
act
say "And the loop closed — you can see the state change, not just take it on trust." 1.6
run "passalong list \"crowds the total\"" 4.2

act
say "Work is yours: plain markdown, exported whenever you want it." 1.4
run "passalong export /tmp/passalong-demo-export" 1.6
run "ls /tmp/passalong-demo-export | head -5" 3.0

act
printf '\033[1mpassalong\033[0m — npm i -g passalong\n'
printf 'passalong.dev\n\n'
sleep 3
