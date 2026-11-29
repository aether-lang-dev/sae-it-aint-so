#!/bin/sh
# The page server listens on loopback only by default, and one that cannot
# take its port says so and exits 1 rather than seeming to serve. Real
# servers on a real port; Linux (ss) or macOS (lsof).
#   tests/check_pageserver.sh [pageserver]   (default target/pageserver)
# MIT.
set -u
ROOT=$(cd "$(dirname "$0")/.." && pwd)
PS=${1:-$ROOT/target/pageserver}
PORT=${CHECK_PAGESERVER_PORT:-18093}
SITE=$ROOT/site
fail=0
say() { echo "check_pageserver: $*"; }

listeners() {
    if command -v ss >/dev/null 2>&1; then
        ss -ltnH "sport = :$PORT" | awk '{print $4}'
    else
        lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -Fn | sed -n 's/^n//p'
    fi
}

"$PS" "$SITE" "$PORT" >/dev/null 2>&1 &
first=$!
i=0
while [ $i -lt 50 ] && ! curl -s -o /dev/null "http://127.0.0.1:$PORT/"; do sleep 0.1; i=$((i + 1)); done

on=$(listeners)
case "$on" in
    127.0.0.1:$PORT) say "ok: listens on 127.0.0.1:$PORT only" ;;
    *) say "FAIL: listens on '$on', not 127.0.0.1:$PORT only"; fail=1 ;;
esac

out=$("$PS" "$SITE" "$PORT" 2>&1 &
    second=$!
    sleep 2
    if kill -0 $second 2>/dev/null; then kill $second; echo "STILL RUNNING"; fi
    wait $second 2>/dev/null
    echo "exit $?")
case "$out" in
    *"cannot listen on 127.0.0.1:$PORT"*"exit 1") say "ok: a second one on the port says why and exits 1" ;;
    *) say "FAIL: a second one on the port: $(echo "$out" | tr '\n' '|')"; fail=1 ;;
esac

kill $first 2>/dev/null
wait $first 2>/dev/null
[ $fail = 0 ] && say "all checks passed"
exit $fail
