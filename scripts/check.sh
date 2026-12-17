#!/bin/sh
# Quiet typecheck + tests. Prints only failures, else "ok".
cd "$(dirname "$0")/.." || exit 1
export PATH="$HOME/.nvm/versions/node/v26.15.1/bin:$PATH"
npx tsc --noEmit || exit 1
out=$(npx vitest run --reporter=dot 2>&1) || { echo "$out" | tail -40; exit 1; }
echo ok
