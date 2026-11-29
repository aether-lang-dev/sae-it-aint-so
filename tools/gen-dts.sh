#!/bin/sh
# tools/gen-dts.sh [out] [worker-out] -- regenerate sae.d.ts (what a page of
# sae sees, as TypeScript) and sae-worker.d.ts (what a worker sees: the
# spec's worker section, docs/design/workers.md) from the gate spec: `sae
# --gate-describe` runs the spec once and prints one JSON line per entry,
# tools/saegate renders them. Needs target/build/bin/sae and target/saegate
# (AGENTS.md "Build and test"). tests/check_gate.sh regenerates both and
# compares them with the checked-in files.
ROOT=$(cd "$(dirname "$0")/.." && pwd)
OUT=${1:-$ROOT/sae.d.ts}
WOUT=${2:-$ROOT/sae-worker.d.ts}
for f in target/build/bin/sae target/saegate; do
    [ -x "$ROOT/$f" ] || { echo "gen-dts.sh: no $f (AGENTS.md \"Build and test\")" >&2; exit 2; }
done
desc="$OUT.desc.$$"
tmp="$OUT.tmp.$$"
wtmp="$WOUT.tmp.$$"
trap 'rm -f "$desc" "$tmp" "$wtmp"' EXIT
SAE_NO_WINDOW=1 "$ROOT/target/build/bin/sae" --gate-describe > "$desc" || { echo "gen-dts.sh: sae --gate-describe failed" >&2; exit 1; }
if "$ROOT/target/saegate" < "$desc" > "$tmp" && "$ROOT/target/saegate" --worker < "$desc" > "$wtmp"; then
    mv "$tmp" "$OUT"
    mv "$wtmp" "$WOUT"
else
    echo "gen-dts.sh: saegate failed" >&2
    exit 1
fi
