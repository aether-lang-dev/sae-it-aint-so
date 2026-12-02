#!/bin/sh
# tests/check_accel_switch.sh -- the accelerator routes' build switch
# (docs/accelerator-routes.md): a default build of sae has none of them, and
# a build with SAE_ACCEL_ROUTES differs from it, as a page sees it, by two
# internal globals and nothing else.
#
# (i)   the source: every line of src/sae_host.ae that names the accel module,
#       the routes' globals or their flags is inside a `when
#       defined(SAE_ACCEL_ROUTES)` region (which a default build drops before
#       type checking: none of it is compiled).
# (ii)  target/build/bin/sae (a default build): `--gate-describe` names
#       neither __ae_route nor __ae_kernel, and the binary holds no dispatcher
#       (no sae_accel_ symbol, no "__ae_route" in its strings).
# (iii) target/build/bin/sae-accel, when built (SAE_ACCEL_ROUTES=<accel build>
#       ./build.sh): its description is the default build's plus exactly the
#       two globals, each internal and on every page, and the sae.d.ts made of
#       it (tools/gen-dts.sh) is the checked-in one: no page's declared
#       surface changes. Skipped, said so, when there is no sae-accel.
#
# The routes themselves, held to the JavaScript (adversarial calls falling
# back, the instancing page's batches byte-identical), are run from
# three.js's sae-port/instancing (routes.sh): they need its marked bundle.
ROOT=$(cd "$(dirname "$0")/.." && pwd)
WORK="$ROOT/target/accel-switch"
mkdir -p "$WORK"
fails=0
ok()  { echo "ok   $1"; }
bad() { echo "FAIL $1"; fails=$((fails + 1)); }

# --- (i) the source ---
outside=$(awk '
    /^[ \t]*when defined\(SAE_ACCEL_ROUTES\) \{/ { depth = 1; next }
    depth > 0 { n = gsub(/\{/, "{"); m = gsub(/\}/, "}"); depth += n - m; next }
    { line = $0; sub(/\/\/.*/, "", line) }
    line ~ /accel\.|__ae_route|__ae_kernel|route_global|routes_mode_|ACCEL_ROUTES_OFF|ACCEL_STATS/ { print FILENAME ":" NR ": " $0 }
' "$ROOT/src/sae_host.ae")
if [ -z "$outside" ]; then
    ok "src/sae_host.ae names the routes only inside when defined(SAE_ACCEL_ROUTES)"
else
    bad "src/sae_host.ae names the routes outside when defined(SAE_ACCEL_ROUTES):"
    echo "$outside" | sed 's/^/       /'
fi

# --- (ii) the default build ---
SAE="$ROOT/target/build/bin/sae"
if [ ! -x "$SAE" ]; then
    bad "no target/build/bin/sae (./build.sh)"
else
    SAE_NO_WINDOW=1 "$SAE" --gate-describe > "$WORK/describe-off.jsonl" || bad "sae --gate-describe failed"
    if grep -q '__ae_route\|__ae_kernel' "$WORK/describe-off.jsonl"; then
        bad "the default build's gate spec names an accelerator global"
    else
        ok "the default build's gate spec names neither __ae_route nor __ae_kernel ($(wc -l < "$WORK/describe-off.jsonl" | tr -d ' ') entries)"
    fi
    syms=$(nm "$SAE" 2>/dev/null | grep -c 'sae_accel_' || true)
    strs=$(strings "$SAE" | grep -c '__ae_route\|__ae_kernel' || true)
    if [ "$syms" = 0 ] && [ "$strs" = 0 ]; then
        ok "the default binary holds no dispatcher (no sae_accel_ symbol, no __ae_route string)"
    else
        bad "the default binary holds accelerator code: $syms sae_accel_ symbols, $strs strings"
    fi
fi

# --- (iii) the routes build ---
ON="$ROOT/target/build/bin/sae-accel"
if [ ! -x "$ON" ]; then
    echo "skip the routes build: no target/build/bin/sae-accel (SAE_ACCEL_ROUTES=<accel build> ./build.sh)"
else
    SAE_NO_WINDOW=1 "$ON" --gate-describe > "$WORK/describe-on.jsonl" || bad "sae-accel --gate-describe failed"
    grep -v '"name":"__ae_route"\|"name":"__ae_kernel"' "$WORK/describe-on.jsonl" > "$WORK/describe-on-less.jsonl"
    if cmp -s "$WORK/describe-off.jsonl" "$WORK/describe-on-less.jsonl"; then
        ok "the routes build's gate spec is the default's and two entries"
    else
        bad "the routes build's gate spec differs from the default's beyond the two globals:"
        diff "$WORK/describe-off.jsonl" "$WORK/describe-on-less.jsonl" | head -10 | sed 's/^/       /'
    fi
    for g in __ae_route __ae_kernel; do
        line=$(grep "\"name\":\"$g\"" "$WORK/describe-on.jsonl")
        case "$line" in
            *'"kind":"global"'*'"when":"always"'*'"internal":1}'*) ok "$g: an internal global of every page" ;;
            *) bad "$g: not one internal global of every page: ${line:-absent}" ;;
        esac
    done
    if [ -x "$ROOT/target/saegate" ]; then
        "$ROOT/target/saegate" < "$WORK/describe-on.jsonl" > "$WORK/sae-on.d.ts" 2>/dev/null
        if cmp -s "$WORK/sae-on.d.ts" "$ROOT/sae.d.ts"; then
            ok "sae.d.ts made of the routes build's spec is the checked-in one"
        else
            bad "sae.d.ts made of the routes build's spec differs (diff sae.d.ts target/accel-switch/sae-on.d.ts)"
        fi
    else
        echo "skip sae.d.ts: no target/saegate"
    fi
fi
exit $fails
