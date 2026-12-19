#!/usr/bin/env bash
# Run all L1 unit tests via bun test and aggregate exit codes.
set -uo pipefail
cd "$(dirname "$0")/.."

rc=0
bun run test:worker || rc=1
bun run test:web || rc=1
bun run test:admin || rc=1
bun run test:shared || rc=1
bun run test:types || rc=1
bun run test:root || rc=1
exit "$rc"
