# Workers

A page's JavaScript runs on sae's UI thread, one entry at a time, each under
the page's time limit (`SAE_PAGE_TIME_MS`, 5 s): a long synchronous call
freezes the window, and past the limit it is stopped. Heavy work that must
not block (parsing a 100,000-triangle model) goes to a **worker**: a second
JavaScript runtime on a thread of its own, sharing nothing with the page and
talking to it only by messages. This is the CSP shape (Pike's concurrent
window systems, Erlang's processes) rather than locks: no object is reachable
from two threads, so there is nothing to lock in the wrong order.

## The API (the web's, a subset)

Page:

```ts
const w = new Worker("parse.js", { name: "ply" });   // a URL, as an import resolves
w.onmessage = (ev) => use(ev.data);                   // or addEventListener("message", ...)
w.onerror = (ev) => print(ev.message);                // the worker's uncaught exception
w.postMessage({ buffer }, [buffer]);                  // buffer transferred: detached here
w.terminate();
```

Worker (`self` is its global):

```ts
onmessage = (ev) => { const r = work(ev.data); postMessage(r, [r.positions.buffer]); };
close();                                              // ends after this task
```

- **The URL** is resolved and held to the page's own rules for imports
  (`module_resolve_`): the page's origin, the app's bundle, or the page's
  folder. The script is fetched and lowered on the worker's thread, like a
  page (TypeScript is fine). It is a **classic script**: a worker that
  imports, awaits at top level, or declares `seeks` or `partition` is
  refused with an `error` event naming why. Bundle its imports (esbuild
  `--format=iife`); `{ type: "module" }` throws a TypeError. Module workers
  can come later on the page's module loader.
- **Messages are structured clones**, made in JavaScript by the prelude on
  each side: `undefined`, `null`, booleans, numbers (NaN, the infinities and
  -0 kept), bigints, strings, arrays, plain objects, `Date`, `RegExp`,
  `Map`, `Set`, the `Error` kinds, `ArrayBuffer`s, typed arrays and
  `DataView`s, with shared references and cycles kept. A function, a symbol
  or a host object (a `Worker`, an `AbortSignal`) throws a `DataCloneError`
  at `postMessage`, which sends nothing.
- **Transfer** (`postMessage(m, [buf])` or `{ transfer: [buf] }`): each
  listed `ArrayBuffer` arrives once and is **detached at the sender**
  (`byteLength` 0) as the web's are. It is a **copy with detach semantics**,
  not zero-copy: the two runtimes have their own heaps on their own threads,
  and contrib.quickjs has no way to hand a backing store from one to the
  other. A copy of a few megabytes is a few milliseconds.
- **Order**: messages arrive in the order they were sent, each direction.
- **Events**: `message`, `messageerror` (a message the receiver could not
  rebuild, its memory cap say), and on the page's `Worker` `error` (an
  uncaught exception in the worker, or a script that would not load):
  `{ message, filename }`, also printed as `sae: uncaught exception in worker
  <url>: ...`.

## What a worker can reach

Its own scope, said in the gate spec (its worker section) and generated into
`sae-worker.d.ts`: `postMessage`, `close`, `onmessage`/`onmessageerror`,
`addEventListener`/`removeEventListener`, `self`, `name`, `setTimeout`,
`setInterval`, `clearTimeout`, `clearInterval`, `print`, `Date.now`,
`performance.now`, `AbortController`/`AbortSignal`, `TextDecoder`/
`TextEncoder`, and the language's builtins.

Not: `ui`, `vg`, `gfx`, `storage`, `browserContext`, `requestAnimationFrame`,
`state` and the reactive helpers, `clipboard`, `fs`, `shell`, `sqlite`,
`documents`, `bus`, `backend`, `natives`, `Worker` (no nested workers),
and, for now, `http`. A worker has no storage, so `partition` does not
reach it. Its network is step 2 (below); until then the page fetches and
transfers the bytes, which for a page's own assets is no extra hop.
`tests/check_gate.sh` holds a worker to this list as it holds pages to
theirs.

## Threads, limits and lifetime

- **A thread and a runtime of its own** (std.worker's `run_detached`; a
  contrib.quickjs runtime with the page's memory cap). The worker's thread
  runs its loop: messages in, timers due, promise jobs, idle sleeps of 1 to
  8 ms. Messages cross through one actor of the browser's (`WorkerHub`),
  which alone touches the queues.
- **The time limit**: a worker cannot freeze the window, so its entries get
  a long limit, 5 minutes (`SAE_WORKER_TIME_MS`), not none: a runaway loop in
  a page left open is still stopped, and an honest heavy job fits. A stopped
  entry is an `error` event, as an exception is.
- **The sandbox**: every worker entry runs under a grant list that grants
  nothing (`pagegrants.deny_all`): no files, no network, no environment, as
  `docs/design/page-entry-sandbox.md` holds page entries to theirs. The
  fetching and lowering of its script are the kernel's, before any of its
  code runs.
- **Caps**: 8 live workers a page; 4096 queued messages each way a worker;
  256 MB in one message. Past one, `new Worker` or `postMessage` throws a
  RangeError and sends nothing.
- **Lifetime**: `terminate()`, `close()`, or its page going (navigation,
  reload, the window closing) ends it. Ending sets the runtime's stop cell,
  so running worker code is interrupted at its next poll; queued messages
  are dropped; the thread frees its runtime. No worker outlives its page,
  and none can post to a page that has gone (messages are keyed by the
  page's load and the worker's id, and a stale one is dropped).
- **Delivery to the page**: a UI timer of the browser's, on while any worker
  lives, takes the page's messages from the hub; each delivery is one entry
  of the page's, under the page's limit, as a timer is.

## Step 2

`http` in a worker, held to its page's grant and seeks (its own origin free,
another with `"seeks outgoing-http"`): the same request path as the page's,
answered on the worker's thread.
