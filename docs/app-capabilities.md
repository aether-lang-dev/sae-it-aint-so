# App capabilities: what an app may do, and what each page may name

In npm's world a script gets `fs`, the network and the shell as soon as it
runs. In sae's browser a page gets none of them: a page is untrusted code
from a URL, and the page veto (`src/sae_host.ae`) keeps the kernel out of
everything a page can call. An app (`sae --app`, or a packaged `.app`) sits
between: someone chose to install it, so it may be granted more, but only
what it says it needs, and as narrowly as it can say it.

Two sides, after Tauri v2's capabilities, Android's `uses-permission` and
Aether's `hide` (`aether/docs/hide-and-seal.md`):

| Side | Where | Enforced by | What it is |
|---|---|---|---|
| **Grants** | `app.json` `"capabilities"` (an app), or the browser's fixed rules (a web page) | the kernel: at load, and on every call | the security boundary: what the code may do at all |
| **Seeks** | `"seeks <privilege>"` lines at the top of a page | the lowerer (naming) and the kernel (at load) | what the page asks for, in words a person can read; the page fails to load, saying why, if it is not granted |

## Grants: `app.json`

```json
{
  "name": "Gitify",
  "capabilities": {
    "http":  ["https://api.github.com/"],
    "shell": { "open": ["https://github.com/"] },
    "fs":    { "read": ["$APPDATA/", "$DOCUMENTS/notes/"], "write": ["$APPDATA/"] }
  }
}
```

- **Default deny.** An app with no `"capabilities"` gets what a browser page
  gets, minus the origin its pages came from: `ui`, `vg`, `storage`,
  `browserContext`, timers. Nothing in the file system, no network, no shell.
- **`http`**: URL prefixes, the app's whole network: the server each
  names (scheme, host and port exactly; `*.` for one leftmost label), then
  its path (README, App mode, has the matching rules). Held in
  `services/net`, where every request sae makes is opened, before any
  socket and on every redirect hop. A request to anything else is refused, the
  refusal delivered as `res.ok === false` with the reason in `res.error`.
- **`shell.open`**: URL prefixes the app may hand to the system (the default
  browser for `https:`, Mail for `mailto:`).
- **`sqlite`**: databases the app owns, by name, each with its ordered
  `migrations` (files of SQL inside the app), applied at start before any
  page runs; a failing one refuses the app with the reason. The file lives in
  the app's storage folder, keyed per installed app; no page names it. Held
  in `services/sqlite`, the one module that opens a connection, with the
  escape routes (`ATTACH`, `DETACH`, `VACUUM`, `load_extension`, directory
  PRAGMAs) refused by the engine's own authorizer (README, App mode).
- **`fs.read` / `fs.write`**: directory prefixes, with `$APPDATA` (the app's
  own folder, created on first use), `$HOME`, `$DOCUMENTS`, `$DOWNLOADS`,
  `$DESKTOP` and `$TEMP` expanded. Every path is made absolute, its `.` and
  `..` taken out, and the longest part of it that exists resolved (symlinks
  followed) before it is checked, so a path cannot climb out of its root,
  not even through directories that do not exist yet (`fs.mkdir(
  "$APPDATA/../x/y")` is refused). `write` covers create, overwrite, remove and mkdir.
- **`documents`** (`{}`): the page may ask the person to pick files, and
  gets handles to what was picked; nothing else. Held in
  `services/documents`.
- **`clipboard`** (`["write"]`, `["read"]`, or both): what a page may do
  with the system clipboard beyond the browser's rule (write while the
  person clicks or types, read their paste): `"write"` at any time,
  `"read"` at any time for a page that also seeks `clipboard-read`. Held in
  `services/clipboard`.
- **`controlBus`** (`{ "name": ..., "maxRequestBytes": ... }`): other
  programs on this machine may drive the app (`bus.serve(handler)`, each
  request a string, the answer the handler's value), while the person has
  switched it on for this launch (`sae --app <dir> --control-bus`). Loopback
  only, a courier key in `$APPDATA/.control-bus` (0600) and every message
  sealed with it (docs/control-bus.md). Held in `services/bus`. Or the
  program that started the app sends the same commands over sae's stdin and
  stdout (`--control-stdio`, `services/channel`; docs/app-backend.md, "The
  control channel"): no file and nothing listening. An
  installer would say, of an app that declares it: "Other programs you run
  can control this app, while you have it switched on"; and, with `fs`,
  `documents` or `shell` too: "Other programs you run could then read and
  write your files (or open links) through this app".
- **`backend`** (`{ "program": ..., "args": [...], "deadlineMs": ... }`):
  the app's own process, which sae starts with the app and its pages reach
  with `backend.invoke` (docs/app-backend.md). On its stdin and stdout by
  default; with `"channel": "socket"` on a socket, where `"sandbox"` must
  say what it may reach (`read`, `write` and `env` grants, or `"none"`):
  sae starts it with `sandbox.spawn_socket`, which holds it to them on Linux
  and refuses to start it where it cannot, and a file the person picked
  reaches it as an open descriptor (`backend.invoke(name, arg, doc)`), never
  as a path (docs/design/ipc-backends.md). Held in `services/backend`. An
  installer would say: "This app runs a program of its own, which may read
  <the grants>"; or, for `"none"`: "... which may do anything you can".
- **Both file services are fenced by Aether too.** `services/files` runs
  each operation inside `std.sandbox`'s `enforce`, with the app's
  `fs.read`/`fs.write` roots as the sandbox's grants; `services/documents`
  with a grant for the one picked file. Their own checks come first and
  say why; the sandbox refuses whatever got past them
  (`aether/docs/containment-sandbox.md`: the contained cannot reach the
  container).
- **Refusal is an exception** for synchronous calls (`fs`), naming the
  capability and the path: `fs.read_text: outside this app's fs.read
  grant: /etc/passwd`.
- **The browser never has `fs` or `shell`**, whatever a page asks: the
  objects throw "not available to a web page". In the browser `http`
  reaches the page's own origin, sought or not, and another origin only if
  the page seeks `outgoing-http` and with that origin's consent on its
  answer (`Sae-Allow-Origin`, README "Browser security rules").

The grants are fixed when the app starts. A page cannot widen them; nothing a
page does at run time can.

## The `fs` page API

Synchronous, in-process, for the small files an app keeps (settings,
documents, caches). Node names where they fit, so porting reads naturally:

| Call | Returns |
|---|---|
| `fs.read_text(path)` | the file's text (throws if missing) |
| `fs.write_text(path, text)` | writes it atomically |
| `fs.read_base64(path)` | a binary file's bytes as base64 (padded) |
| `fs.write_base64(path, base64)` | writes those bytes atomically |
| `fs.exists(path)` | true / false |
| `fs.list(dir)` | the names in a directory |
| `fs.mkdir(dir)` | creates it and its parents |
| `fs.remove(path)` | removes a file or an empty directory |
| `fs.readFileSync(path, "utf8")`, `fs.writeFileSync(path, text)` | aliases, for code ported from Node |

Large or slow work (a directory walk, a big read) belongs on an actor, as
http does; that is a later addition.

## The `documents` page API

For a document app: the person chooses the files, so it runs everywhere a
picker does (sandboxed builds and phones included, which `fs` cannot), and
the page never sees a path. Promises throughout, since a phone's picker is
asynchronous.

| Call | Gives |
|---|---|
| `documents.pick_open(title?)` | a handle, or null if the person cancels |
| `documents.pick_save(suggested_name?)` | a handle to the file the person named, or null |
| `handle.name` | the file's name, not where it is |
| `handle.read_text()`, `handle.write_text(text)` | its text; writes it atomically |

A handle reaches that one file and nothing else: the service keeps the path
and fences each read or write to it. `docs/page-services.md` section 5 has
the design and what comes next (persisted handles, folders, phones, and a
server-backed form for pages fetched over HTTP).

## Native modules: app.json `natives`

Beside `capabilities`, an app may declare native modules: Aether files in
the app, each with the functions a page may call, compiled into the app's
own sae by `tools/saehost.sh` and reached as `natives.<name>` by a page
that seeks `native <name>`. A module must need no capability at all. The
whole design, and what holds each rule: `docs/natives.md`.

## Seeks: what a page asks for

A page says at its top which privileges it seeks, one per line, the way a
script says `"use strict"`:

```ts
"seeks outgoing-http GET,PATCH https://api.github.com/notifications/**";
"seeks open-urls";
"seeks local-filesystem, reduced functionality without";

function render(items) {
  "hide http";        // this function may not name http, though the page may
  ...
}
```

A line is `seeks <privilege> [<methods> <pattern>][, reduced functionality without]`:

- **The privilege** unlocks one page-API object:

  | Privilege | Unlocks | A web page in the browser | An app |
  |---|---|---|---|
  | `local-filesystem` | `fs` | never | if `app.json` grants `fs` |
  | `outgoing-http` | `http` past the page's own origin (`http` itself, to its own origin, every page has) | yes: others with their consent (the CORS-alike) | if `app.json` grants `http` (an app's pages have no origin of their own: all of its network) |
  | `open-urls` | `shell.open` | never | if `app.json` grants `shell.open` |
  | `database <name>` | `sqlite.<name>` (one line per database) | never | if `app.json` declares that name under `capabilities.sqlite` |
  | `documents` | `documents` | never (yet: a server-backed form is planned) | if `app.json` has `capabilities.documents` |
  | `clipboard` | `clipboard` | yes: writes during a click or a key, reads during the person's paste | the same, and more where `app.json`'s `capabilities.clipboard` grants it |
  | `clipboard-read` | reading `clipboard` at any time | never | if `app.json`'s `capabilities.clipboard` has `"read"` |
  | `control-bus` | `bus` (`serve`, `stop`) | never | if `app.json` declares `capabilities.controlBus`, on the desktop; it listens only when the person starts the app with `--control-bus` |

  `ui`, `vg`, `http` (to its own origin), `storage` and `browserContext`
  every page has; they are not sought.
- **A scope** narrows it to what the page will actually do. `database`
  takes the database's name, which is the whole privilege: `"seeks database
  notes"` and `"seeks database atlas"` are two privileges, each required or
  optional on its own. Otherwise only
  `outgoing-http` takes one so far: a comma-separated list of methods and a
  URL pattern. Several lines give several scopes; a privilege is scoped on
  every line or on none. (Scopes for the other two are designed, below, and
  refused until sae enforces them: a page cannot claim a scope sae does not
  hold it to.)
- **`, reduced functionality without`** says the page works without it,
  with less. Where it cannot be granted the page still loads, and the object
  is simply absent (`typeof fs === "undefined"`), so the page falls back.
  Without the marker a seek is required: where it cannot be granted the page
  is refused at load. A privilege is required or optional, not both.

### URL patterns

`https://api.github.com/notifications/*`. The scheme, host and port are
matched exactly (no `*` in them); the path is a glob where `*` is any run
of characters but `/` and `**` any run at all. The query and fragment are
not part of the match. A pattern names another origin's full URL: a page's
own origin needs no seek and is never held to its scopes, so a path-only
pattern (`/api/*`) is refused when the page is read (`"/api/*": a page
reaches its own origin without seeking; a scope names another origin's
full URL`).

### Checked three times

- **Naming needs seeking.** A page that does not seek a privilege has no
  object for it at all (`globalThis["f" + "s"]` is undefined too; a page
  that seeks no database has no `sqlite`, and `sqlite` holds only the
  databases sought), and
  one that names `fs`, `shell` or `sqlite`
  without a line that unlocks it is refused when it is read, at the line:
  `page.ts:12:5: fs needs "seeks local-filesystem" at the top of the page`
  (`sqlite needs "seeks database <name>" at the top of the page`).
  A misspelt privilege, a method that is not one, a malformed pattern or
  two privileges on one line are refused the same way, at the line.
- **Seeking needs granting.** Before a page runs, the kernel compares what
  it seeks with what its context grants and refuses it with the reason if
  anything required is missing: `seeks local-filesystem, which a web page in
  the browser cannot have`; `seeks open-urls, which this app's app.json does
  not grant`. A scope must lie inside the grant: an http(s) origin in the
  browser, and not `http:` from an `https:` page (`seeks outgoing-http GET
  http://tiles.example/*, mixed content: ...`), within app.json's `http`
  prefixes in an app (`seeks
  outgoing-http GET http://host/old-home, beyond what this app's app.json
  grants`). None of the page runs; nothing fails halfway. An optional
  privilege that cannot be granted, or whose scope reaches past the grant,
  is left out instead.
- **Every request is held to the scopes.** A request past the page's own
  origin that the scopes do not cover is refused like one the grant does
  not: `res.ok === false`, with `this page's seeks do not cover PUT
  http://host/api/echo` in `res.error`. One from a page that does not seek
  `outgoing-http` (or was not granted it) is refused the same way: `<url>
  is not this page's origin: another origin needs "seeks outgoing-http"`
  in the browser, `<url>: an app's page reaches the network only by seeking
  outgoing-http, where app.json grants it` in an app. Its own origin a web
  page always reaches.
  The grant is checked first and the scopes after, so a scope never widens
  anything.

**Redirects are followed by sae, one hop at a time**, and each hop is
checked against the grant and the scopes exactly as the first URL was (`res.
error`: `redirected to http://example.com/: a page may reach only its own
origin`). A 303, or a 301/302 after a POST, continues as a GET without its
body; credentials (`Authorization`, `Cookie`) are not carried to another
origin; https never redirects to http; five hops at most.

`hide a, b` at the top of any function hides those names in that function
and every function nested in it, as `hide` does in Aether.

A person reading a page's first lines sees what it reaches for, and how
far; a person reading `app.json` sees what the app may have.

## Partitions

Several pages can share an origin without being one site: `ada.github.io/notes/`
and `ada.github.io/game/` are one origin, and `storage` is kept per origin.
A page's top can keep its own state to a directory of that origin instead:

```ts
"partition .";      // its own directory
"partition ..";     // the one above it ("../.." the one above that, and so on)
"partition /";      // the whole origin: the same as no line, said
```

- **Written exactly so,** among the seeks, once per page; a trailing `/`,
  `./`, an absolute path or a sibling (`../game`) is refused at the line
  (`"partition ../game": a partition is ".", "..", "../.." (and so on) or
  "/", exactly as written`). Relative, so a page says the same thing
  wherever it is served from (`ada.github.io/notes/`, `127.0.0.1:8090/`,
  `notes.example.com/`): it can only name a directory that contains it.
- **Resolved against the page's URL**, before any of it runs; a `..` above
  the origin's root is refused then, with the reason. sae logs what it
  resolved to: `sae: https://ada.github.io/notes/sub/settings.ts: partition
  /notes/ (from "..")`.
- **Shared by what it resolves to.** `notes/index.ts`'s `"."` and
  `notes/sub/settings.ts`'s `".."` are both `/notes/`: one store. A page
  under `/notes/` that says nothing has the origin's, as `/game/` does,
  and neither sees `/notes/`'s.
- **State only.** It keys what sae keeps per origin for a page: `storage`
  (its folder, its 4 MB cap, and the page's sandbox grant over that
  folder). `http` and imports keep the origin: a page reaches its own
  origin, parent directories included, as before. Static files on a public
  host are public anyway, and sae keeps no cookies, so fetching across
  directories gives a page nothing `curl` would not; a shared store is what
  sharing an origin actually exposes.
- **In an app and for a page loaded from a file** `"."` and `"/"` change
  nothing (an app's storage is the app's own; a file page's folder is its
  origin and has its folder's storage) and are logged as such; `".."` is
  refused for a file page, which would climb above that origin, and changes
  nothing in an app.

`tests/spec_partition.ae` and the escape corpus's `other_partition` hold it.

## Memory

A web page's heap is 32 MB. A page that needs more says so at its top,
among its seeks, with a `"memory <MB>"` line (33 to 2048, one per page; a
module cannot):

```ts
"memory 512";
```

The person decides, once per origin (the storage scope: an origin, or a
file page's folder): the first time a page of it asks, it runs with 32 MB
and a bar under the address asks "This page asks for up to 512 MB of memory
(a page has 32). Allow it for <origin>?". Allow keeps the grant and loads the
page again with the heap it asked for; Not now keeps the refusal and the page
goes on as it is; neither is asked again. The answers are kept in
`<storage root>/.memory-grants` (a line per origin: its key, a tab, the
megabytes, 0 for refused), beside the origins' folders and in none of them,
so no page can write it; delete a line to be asked again. A page asking
more than its origin was granted runs with 32 MB and is not asked again. An
installed app's heap is app.json's `memory` and `SAE_PAGE_MEM` (tests) comes
first; for both the line changes nothing (logged). tests/spec_memory.ae.

## Why scopes, not reasons

A page could say *why* it wants something ("to save your settings"), but
that is the author's claim, and an author can understate it. A scope is a
claim sae enforces: `seeks outgoing-http GET https://api.github.com/user`
is not a description of what the page does with the network, it is all the
page can do with it. So the effort goes into making privileges narrow
enough to read as their own explanation, and the "reduced functionality
without" marker into something checkable: load the page with the grant
withheld and see that it works.

## Designed, not built yet

Agreed shape, in the order it is likely to land:

- **`local-filesystem` scopes**: verbs and a path glob, with no default
  verb, so "reads public keys" is something sae holds the page to:

  ```ts
  "seeks local-filesystem read ~/.ssh/*.pub, reduced functionality without";
  "seeks local-filesystem read,write ~/Documents/Pomatez/**";
  ```

  Verbs `read`, `write`, `list`, `delete`. `~` is the user's home. Globs as
  for URLs, matched on the path after it is made absolute and its symlinks
  resolved (as the files service already resolves them), so a link cannot
  lead out of a scope.
- **`open-urls` scopes**: a URL pattern, `"seeks open-urls https://github.com/*"`.
- **`app.json` in the same grammar.** An app (Tauri-style: installed, its
  capability file reviewed with it) keeps `app.json` as the fixed cap on
  every page it carries; its `capabilities` take the same verbs and
  patterns as a seek, so "this seek fits inside the grant" is one
  mechanical comparison. Today's `http` prefixes and `fs.read`/`fs.write`
  directories are the start of it.
- **Web pages granted by the person**, not only by the browser's fixed
  rules: a page asking for more than its own origin is shown its seeks, in
  their own words, and the person decides. Per-call consent ("Allow Gitify
  to read Documents?") hangs off the same lines.
- **Verifying the claims**, as an app store might: run the page with each
  optional grant withheld (saedriver) and check it loads and its core flows
  work; list where the page names each object (the lowerer knows every
  place) and what a recording service saw it touch, against its scopes.
- If a free-text reason ever appears in a consent prompt, it is shown as
  the app's own words ("Gitify says: ..."), never as sae's.

## Not yet

- `fs` on an actor for large files; file watching (macae's FSEvents).
- `notify` (desktop notifications) and `clipboard` as further capabilities.
