#!/usr/bin/env bash
# Is the commit this run would deploy still the newest one on its branch? Writes `current=true` or
# `current=false` to the step's outputs, and every later step of a deploy job asks for `true`.
#
# Run it inside the deploy job, once the job holds its `concurrency` lock. The lock stops two
# deploys overlapping and says nothing about their order: on 2026-12-28 an older run with slower
# checks took it after a newer one had finished, and put staging back a version.
#
# A tip that cannot be read fails the job. Skipping instead would look like a deploy that was
# not needed.
set -euo pipefail

if ! found=$(git ls-remote --exit-code origin "$GITHUB_REF"); then
  echo "::error title=Not deployed::Could not read the newest commit on $GITHUB_REF, so this run cannot tell whether $GITHUB_SHA is still it. Re-run the job."
  exit 1
fi

tip=${found%%[[:space:]]*}
if [ "$found" != "$tip"$'\t'"$GITHUB_REF" ]; then
  echo "::error title=Not deployed::Expected one commit for $GITHUB_REF and got: $found"
  exit 1
fi

if [ "$tip" = "$GITHUB_SHA" ]; then
  echo "current=true" >> "$GITHUB_OUTPUT"
  echo "$GITHUB_SHA is the newest commit on $GITHUB_REF. Deploying it."
else
  echo "current=false" >> "$GITHUB_OUTPUT"
  echo "::notice title=Deploy skipped::$GITHUB_REF has moved on to $tip, so $GITHUB_SHA was not deployed. The run for the newer commit deploys once its own checks pass."
fi
