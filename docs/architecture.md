# sae's architecture: who may do what

sae runs untrusted code (a web page) and less-untrusted code (an app the
user installed) beside trusted code (sae itself), in one process. This page
is how that process is split, by who holds authority, and how each line is
held: by the compiler where Aether can say it, by a checked rule where it
cannot yet, and at run time as a backstop.

## The layers

| Layer | What it is | Holds | Can reach |
|---|---|---|---|
| **Kernel** | the event loop, navigation, fetching and lowering pages, app.json, the grant table, the http actors | all of sae's authority | everything it imports |
| **Services** | one module per effect a page can ask for: `files`, `shell`, `net` (the allowlist and opening a request), `stdlib` (the `sae:` library's files and the import hashes), later `storage`, `ui` | one effect each, checked against the grants | only their own imports |
| **Gate** (the page ABI) | one function per page-API call: unpack the JS arguments, check the page owns any handles, call the service, pack the result or throw the refusal | nothing | the services and engine values |
| **Page host** | one QuickJS runtime per page (contrib.quickjs): heap cap, time limit per entry, timers (the page's timer queue and animation-frame list, which go with it; page-scoped, so no grant), handle ownership; the only code that enters JavaScript | nothing | the gate |
| **Guest** | the page: modern TypeScript, its types erased, run by QuickJS | what its page API objects offer | the objects `api_register_` installs for its mode |

Authority flows one way: the kernel configures the services (roots, grants)
and the guest can only ask, through the gate, for what a service will do.

## How each line is held

1. **Imports, checked by the compiler.** An Aether module can name only what
   it imports. `services/files` imports `std.fs`, `std.dir`, `std.string`,
   `std.strarr` and `std.sandbox`, so it cannot open a URL, read the
   environment or reach the network; `services/documents` the same less
   `std.dir`. Both run each file operation inside `sandbox.enforce`, with
   the app's `fs` grants (files) or the one picked file (documents) as the
   sandbox's grants, so a slip in their own checks is still refused by
   Aether's. `services/shell` imports exactly `ui (open_url)` and
   `std.fs (read, write_atomic)` (the spec log). `services/net` imports one
   client call, `std.http.client (request)`: it builds requests; it cannot
   send them or reach anything else.
2. **Each gate function's seal, checked by the compiler.** Every gate
   function opens with its own `seal except <names>` line, so it can name
   nothing else at any depth; `tests/check_gate.sh` holds the names to the
   spec's `basis` and the `reach` of its namespace. The helpers a seal
   names open with the page veto, a `hide` line naming the kernel (fs, os,
   the network client, the lowerer, page lifecycle, the engine's
   parse/run), or are the spec's reviewed kernel helpers
   (`tests/check_page_veto.sh`; docs/design/gate-dsl.md, step 10). All 302
   are sealed since Aether 0.931.0.
3. **Layer rules, checked by the compiler and a script.** The kernel
   imports `ui hiding (open_url, print_pdf, clipboard_read, clipboard_write)`
   and `std.http.client hiding (request)`, so naming any of them outside
   `services/shell`, `print`, `clipboard` and `net` is E0304 (Aether 0.912.0,
   `asks/aether-hide-one-member.md`). `tests/check_layers.sh` holds each
   service to its exact import list (widening one is a reviewed change to
   that script), that no file imports `ui` or `std.http.client` without the
   `hiding` clause, and the listener, process-start and `std.dir` rules.
4. **Grants, checked at run time by the services.** Every path is resolved
   to where it leads and every URL compared with the app's grants before
   anything is touched (`docs/app-capabilities.md`).
5. **What the page seeks, checked twice.** `"seeks local-filesystem";`
   (and `outgoing-http`, `open-urls`) at the top of a page: the lowerer
   refuses a page that names `fs` or `shell` without seeking it (`http`
   every page has; past its own origin, `outgoing-http` is checked per
   request),
   and the kernel refuses, before any of it runs, a page that seeks what
   its context does not grant, saying what is missing.

### Shell: the URL opener

AppKit's URL opener is not a std call, so Aether's `std.sandbox` cannot see
it; it is held by the layers instead. Only `services/shell` can name it
(rules 1 and 3), the service opens only URLs whose prefix the app's
`app.json` grants, and a web page in the browser gets a refusal. A build
that leaves `services/shell` out has no route to the opener at all.

### services/net: the app's network allowlist

Every outgoing request sae makes (a page's http call, each redirect hop
sae follows, a page fetched in the browser) is built by
`net.open_request`, which first checks the URL against the app's
`capabilities.http` prefixes (app.json; none means no network), the
server before the path. Nothing else may build one
(rule 3), and a gate cannot name `net` or `client` (rule 2), so the check
is one function on the only route to a socket. In the browser the list is
off and a page's own-origin rule, in the kernel, applies as before. The
kernel still sends the request on its http actors; moving that into the
service too is stage 4.

## Where sae is now

| Stage | | |
|---|---|---|
| 1 | `services/files`, `services/shell` split out of the kernel; `tests/check_layers.sh` | **done** |
| 2 | per-mode objects: **done** (a web page's runtime has no `fs` or `shell` object at all). Still to do: the gate generated from one spec (argument types, capability and service per call) instead of hand-written, retiring the 75 pasted `hide` lines for one compiler-checked module boundary | next |
| 3 | the page's grant list in force around every entry into page code (page run, handlers, timers, http callbacks, getters), as a runtime backstop in std: `services/pagegrants`, pushed with the runtime's `sandbox_push` at the outermost entry (`docs/design/page-entry-sandbox.md`) | **in-process half done** (std's fs, env, exec and tcp checks on the UI thread); the LD_PRELOAD lane and counting refusals wait on Aether |
| 4 | `storage`, `ui` as services, and `net` sending as well as opening requests; the kernel stops importing what only a service needs | `net` started |
| later | the page host and guest in a separate process, sandboxed by the OS (Linux `spawn_sandboxed` and seccomp; macOS has no equivalent yet), so a memory-safety bug in the engine is contained too | |

### What stays C, and why

`src/sae_rom.c` is the stdout handle, one function; `main()` is Aether's
(`src/sae_host.ae`), so a library build of sae (Android's) has the same
entry as the desktop binary. The engine
is Aether's `contrib.quickjs`, whose C (aether_quickjs.c over QuickJS's
amalgamation) turns QuickJS's 16-byte `JSValue` into integer handles and
calls every page-API function through one dispatcher, so the page API is
all Aether, registered at run time by `api_register_`.

## Limits

- The layers stop sae's own code from reaching an effect by another route;
  they do not contain the engine. A memory-safety bug in QuickJS's C
  runs in sae's process and can do anything sae can. That is what the
  separate-process stage is for.
- CPU and memory are capped per page: each entry into its JS (the page's
  run, a handler, a timer, an animation frame, an http callback) is stopped
  after 5 s, and its heap at 32 MB.
