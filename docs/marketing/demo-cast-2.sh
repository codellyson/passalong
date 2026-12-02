#!/bin/bash
# Drives the second Passalong cast: what happens when work does not go straight through.
#
#   asciinema rec apps/web/public/media/passalong-awkward.cast -c ./docs/marketing/demo-cast-2.sh
#
# The teammate's reply is sent by this same account from a backgrounded shell, five seconds after
# the question goes out. The reply is real and so is the wait; what is staged is that one person
# plays both sides. Record with two accounts if you want two names on screen.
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
# Run with CHECK=1 to check without recording: CHECK=1 ./docs/marketing/demo-cast-2.sh
preflight() {
  local bad=0
  printf 'team      '; passalong team 2>&1 | head -1 || bad=1
  printf 'room      '
  local probe pid
  probe=$(passalong new "preflight — delete me" --no-edit 2>&1)
  pid=$(printf '%s' "$probe" | grep -xE '[a-z0-9]{8}' | head -1)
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
say "Not every piece of work goes straight through." 2.2

# ---- A. it needs a person ----------------------------------------------------------------------
runcap 'passalong new "Checkout totals are wrong for UK orders" --no-edit' 2.2
ID=$(printf '%s' "$CAP" | grep -xE '[a-z0-9]{8}' | head -1)
if [ -z "${ID:-}" ]; then printf '\n\033[31mStopped: no id came back. The line above says why.\033[0m\n'; exit 1; fi
run "passalong take $ID" 1.2

act
say "Stuck on something only a person can answer." 1.4
run "passalong ask $ID \"Is this VAT on the whole order, or on goods only?\"" 2.2

say "So it stops and waits, still holding the work." 1.4
( sleep 5; passalong reply "$ID" "Goods only. Delivery is zero-rated." >/dev/null 2>&1 ) &
run "passalong wait $ID" 3.4

# ---- B. it is not mine -------------------------------------------------------------------------
act
say "Or it is not mine at all — and the reason is the point." 1.6
run "passalong pass $ID \"This is a tax question, not a front-end one — it needs whoever owns pricing.\"" 3.0

# ---- C. it is not right ------------------------------------------------------------------------
act
say "Finished work that is not right comes back, with why." 1.4
run "passalong take $ID" 1.0
run "passalong hand-in $ID \"VAT now applies to goods only; delivery is zero-rated.\" --evidence \"npm test → 12 pass, 0 fail\"" 2.4
run "passalong reopen $ID \"Still wrong for Jersey and Guernsey, which are outside UK VAT.\"" 3.0

# ---- D. done with ------------------------------------------------------------------------------
act
say "And when it is genuinely finished with, it goes off the board." 1.4
run "passalong archive $ID" 2.6

act
printf '\033[1mpassalong\033[0m — npm i -g passalong\n'
printf 'passalong.dev\n\n'
sleep 3
