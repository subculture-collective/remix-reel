#!/bin/sh
# Runs inside the operator container. Reads PLAN lines of "step<TAB>id<TAB>engine
# arguments", runs each against the engine and prints "ok|failed<TAB>step<TAB>id".
# A film whose step fails has its remaining steps skipped.
tab=$(printf '\t')
broken=" "
while IFS="$tab" read -r step id args; do
  case "$broken" in *" $id "*) printf 'failed\t%s\t%s\n' "$step" "$id"; continue ;; esac
  # Arguments hold only flags, validated identifiers and paths built from them.
  # shellcheck disable=SC2086
  if vhness $args --notes "$REVIEW_NOTES" </dev/null >/dev/null; then
    printf 'ok\t%s\t%s\n' "$step" "$id"
  else
    printf 'failed\t%s\t%s\n' "$step" "$id"
    broken="$broken$id "
  fi
done < "$1"
