#!/bin/sh
# tests/check_layers.sh — the layer rules of docs/architecture.md that the
# compiler cannot hold yet.
#
# A service's reach is its imports: services/files cannot open a URL because
# it does not import ui, services/shell cannot read a page's files because
# it imports only two fs calls. This script holds each service to its import
# list, so widening one is a reviewed change to this file, and checks that
# ui.open_url (the system URL opener) is named nowhere but services/shell,
# and client.request (an outgoing request) nowhere but services/net.
# Those member rules (open_url, print_pdf, clipboard_read/write, client.request)
# are the compiler's: the kernel imports `ui hiding (...)` and
# `std.http.client hiding (request)` (Aether 0.912.0, aether #3653), and a
# use is E0304. What is left here is that no file imports either module whole.
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"
fail=0

# The imports each service may have, exactly.
expect_imports() {   # expect_imports FILE "line|line|..."
    got=$(grep -E '^import ' "$1" | sort | tr '\n' '|')
    want=$(printf '%s' "$2" | tr '|' '\n' | sort | tr '\n' '|')
    if [ "$got" = "$want" ]; then
        echo "ok   $1 imports only: $(printf '%s' "$2" | sed 's/|/, /g')"
    else
        echo "FAIL $1 imports changed:"
        echo "       expected: $want"
        echo "       found:    $got"
        fail=1
    fi
}

expect_imports services/files/module.ae \
    "import std.fs|import std.dir|import std.string|import std.strarr|import std.sandbox|import std.encoding"
expect_imports services/documents/module.ae \
    "import std.fs|import std.string|import std.strarr|import std.sandbox|import std.encoding|import std.io (fd_open_read)"
expect_imports services/clipboard/module.ae \
    "import ui (clipboard_read, clipboard_write)|import std.string"
expect_imports services/bus/module.ae \
    "import std.tcp|import std.fs|import std.list|import std.string|import std.strarr|import std.json|import std.time (now_ms)|import services.agent_auth|import services.secure_channel|import services.portname"
expect_imports services/portname/module.ae \
    "import std.string|import std.unicode"
expect_imports services/backend/module.ae \
    "import std.os|import std.io (fd_close)|import std.ipc|import std.list|import std.string|import std.json|import std.sandbox|import services.frames"
expect_imports services/gfx/module.ae \
    "import std.list|import std.string|import std.mem|import std.bytes (string_from_ptr)|import services.backend"
expect_imports services/channel/module.ae \
    "import std.ipc|import std.io (fd_close)|import std.list|import std.string|import std.json|import services.frames"
expect_imports services/frames/module.ae \
    "import std.ipc|import std.io (fd_close)|import std.list|import std.string|import std.time (now_ms)"
expect_imports services/agent_auth/module.ae \
    "import std.nanoid|import std.cryptography (hmac_sha256_hex)|import std.string (bytes, string_length, string_char_at)"
expect_imports services/secure_channel/module.ae \
    "import std.bytes|import std.string (string_length, string_char_at, string_index_of, string_substring, string_equals, string_from_char, string_from_long, to_long)|import std.cryptography.ascon_aead128 (aead_seal, aead_open)|import std.cryptography.hkdf (hkdf)|import std.cryptography (random_bytes)|import std.time (now_ms)"
expect_imports services/pagegrants/module.ae \
    "import std.sandbox|import std.string"
expect_imports services/sandboxprobe/module.ae \
    "import std.fs|import std.os|import std.tcp|import std.string"
expect_imports services/shell/module.ae \
    "import ui (open_url)|import std.fs (read, write_atomic)|import std.string|import std.strarr"
expect_imports services/print/module.ae \
    "import ui (print_pdf)|import std.fs (write_atomic, mkdir_p)|import std.string|import std.encoding"
expect_imports services/net/module.ae \
    "import std.http.client (request, set_pool, pool_new, pool_free)|import std.string|import std.strarr"
expect_imports services/sqlite/module.ae \
    "import contrib.sqlite as engine|import std.json|import std.string|import std.strarr"

# contrib.sqlite (the engine) only in services/sqlite: every statement an app
# runs goes through the one module that opens a connection with the escape
# routes off (the authorizer, no attached databases, no extension loading).
hits=$(grep -rnE '^import contrib\.sqlite' --include='*.ae' src services lower tools gen 2>/dev/null \
      | grep -v '^services/sqlite/' || true)
if [ -n "$hits" ]; then
    echo "FAIL contrib.sqlite imported outside services/sqlite:"
    echo "$hits" | sed 's/^/       /'
    fail=1
else
    echo "ok   contrib.sqlite is imported only in services/sqlite"
fi
expect_imports services/stdlib/module.ae \
    "import std.fs (read, exists)|import std.string|import std.strarr|import std.cryptography (sha256_hex)"

# Listening for connections only in services/bus: the control bus is the
# one place sae accepts them, under its rules (docs/control-bus.md).
hits=$(grep -rnE '(tcp\.(listen|listen_on|accept)|tcp_listen(_on)?_raw|tcp_accept_raw|server_create)[[:space:]]*\(' \
        --include='*.ae' src services lower 2>/dev/null \
      | grep -v '^services/bus/' | grep -vE '^[^:]+:[0-9]+:[[:space:]]*//' || true)
if [ -n "$hits" ]; then
    echo "FAIL a listener outside services/bus:"
    echo "$hits" | sed 's/^/       /'
    fail=1
else
    echo "ok   sae listens only in services/bus"
fi

# Starting a program only in services/backend: the app's own backend
# (docs/app-backend.md) is the one process sae starts, under its rules. (The
# one exception is services/sandboxprobe, a test's probe that runs `true`
# to see exec refused; the kernel installs it only for a test.)
hits=$(grep -rnE '(os\.(run|run_stdio|run_socket|run_pipe|run_capture|run_full|run_supervised|run_pipe_drain_and_wait|spawn_proc|spawn_proc_to|exec)|sandbox\.(spawn_socket|spawn_socket_uncontained|spawn_sandboxed))[[:space:]]*\(' \
        --include='*.ae' src services lower 2>/dev/null \
      | grep -v '^services/backend/' | grep -v '^services/sandboxprobe/' | grep -vE '^[^:]+:[0-9]+:[[:space:]]*//' || true)
if [ -n "$hits" ]; then
    echo "FAIL a program started outside services/backend:"
    echo "$hits" | sed 's/^/       /'
    fail=1
else
    echo "ok   sae starts a program only in services/backend"
fi
# Who may name ui.open_url, ui.print_pdf, ui.clipboard_read/write and
# client.request is the compiler's rule (E0304): outside services/shell,
# print, clipboard and net, a file importing ui or std.http.client must say
# `hiding (...)` with each of them, so dropping a name from the list is a
# reviewed change here. (A grep for a use would only repeat the compiler.)
check_hiding() {   # check_hiding MODULE-REGEX LABEL NAME...
    mod=$1; label=$2; shift 2
    files=$(grep -rlE "^import $mod( |\$)" --include='*.ae' src services lower tools aevg 2>/dev/null || true)
    for f in $files; do
        case $f in services/shell/*|services/print/*|services/clipboard/*|services/net/*) continue;; esac
        line=$(grep -E "^import $mod( |\$)" "$f" | head -1)
        bad=""
        for n in "$@"; do
            case $line in *hiding*"$n"*) ;; *) bad="$bad $n";; esac
        done
        if [ -n "$bad" ]; then
            echo "FAIL $f: '$line' does not hide$bad"
            fail=1
        else
            echo "ok   $f hides $label"
        fi
    done
}
check_hiding 'ui' 'ui.open_url, print_pdf, clipboard_read/write' open_url print_pdf clipboard_read clipboard_write
check_hiding 'std\.http\.client' 'client.request' request

# The kernel does not list directories; services/files does, for pages.
if grep -qE '^import std\.dir' src/sae_host.ae; then
    echo "FAIL src/sae_host.ae imports std.dir (directory listing belongs to services/files)"
    fail=1
else
    echo "ok   the kernel does not import std.dir"
fi

exit $fail
