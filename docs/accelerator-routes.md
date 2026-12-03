# Accelerator routes in sae: a decision for Paul and Nic

## The decision

**Status:** built, tested, and off. No build of sae has routes unless
someone builds it with `SAE_ACCEL_ROUTES`. Nothing turns that on.

**What routes are.** An accelerator route runs part of a page's
JavaScript as native code, compiled from Aether, when a call allows it.
sae-accelerators (a separate repository) makes routes for functions in
packages that pages use, such as three.js. The unit it matches is always
one whole named function. It finds the function by the hash of the
function's source, so a route applies only to that exact code. It applies
the route at build time, when it bundles the page: it rewrites the
function, and keeps the original JavaScript as the fallback.

There are two kinds of route:

- **A plain route** replaces the whole body of the function. The new body
  offers the call to native code. If the call does not meet the route's
  conditions, the original function runs instead. Plain routes suit small
  functions that do only arithmetic, such as `Matrix4.multiplyMatrices`.
- **A shell route** keeps the function as JavaScript and replaces only its
  hot loops. Each loop becomes "run the native **kernel**; if it declines,
  run the loop as written". The rest of the function (allocation, method
  calls, `setAttribute` and so on) stays JavaScript. Most routes are shell
  routes: the instancing page's `moveInstances`, the drawrange page's
  particle loop, and all of the marching-cubes page's routes.

**Where routes come from.** Routes are written once for a package and
shared by every app that uses it. sae-accelerators is the public
collection, as DefinitelyTyped is for `@types`: three.js's routes are in
`packs/github.com/mrdoob/three.js/`, and any three.js app can take them.
A route keeps matching in every later release of the package in which its
function is unchanged. An app's own hot functions get routes in the app's
own repository, in the same format, and a package's owner can carry routes
for its own code. An app lists the routes it takes (its **selection**) and
pins a commit of the collection. So most of the gain for an app is
expected to come from the libraries it uses, not from its own code.

In both kinds, the native code runs only after sae checks that the call's
values are exactly what the route expects (see "What a kernel may read and
write" and "The rule: anything unexpected falls back"). sae-accelerators'
`docs/route-abi.md` gives the details.

**Why this needs a decision.** The kernel is native code in sae's process.
Page containment does not cover it. So routes change sae's security
boundary.

**The question:** Do we let routes run in sae, and in which builds?

**Who routes are for.** sae does not compete with the web (README,
"Where sae fits"). It is for two settings where the whole chain is known:

- **A corporate pipeline.** The organisation builds its apps, chooses its
  routes, and can keep compiled kernels for each of its CPUs and operating
  systems in its own store (sae-accelerators' `docs/binary-key.md`). It may
  serve modules unbundled from its own origin.
- **A packaged app** (app mode), such as a game. One build knows its
  target, its selection of routes, and its bundle.

In both settings, the team that builds the app also builds the sae that
runs it. Nobody runs routes that someone else chose.

| Option | What it means | Risk | Gain |
|---|---|---|---|
| A. Keep them off | No change. The code stays in the tree, compiled out. | None. | None. |
| B. A separate `sae-accel` build per app selection | An app that wants routes ships `sae-accel`, built with its chosen routes. A corporate pipeline builds one per selection, from compiled units in its store; a packaged app builds its own. The default `sae` stays as it is. | Native code that the team reviewed and chose, in that team's builds only. | The instancing page: JavaScript per frame from 259-303 ms to 3.3-7.6 ms (cachyos). The terrain page: first picture at 1.1 s instead of 4.6 s, and at all on a slower machine. |
| C. Routes in every build | The default `sae` carries a route table. | Native code in every user's sae, chosen by sae's maintainers for pages they never saw. Every page gets two extra globals. | Only for a general-purpose browser, which sae is not. |

**Recommendation: B, after two conditions.**

1. **Add the bundle/table key check.** Today a bundle marked by one
   `accel build` can run against the route table of another. Most such calls
   fail their checks and fall back. But a kernel whose spec is only typed
   arrays and numbers can accept the call and compute the wrong kernel's
   result. That is a silent wrong answer, not a crash. A corporate pipeline
   makes this more likely, not less: caches, stores and unbundled modules
   are where code marked by one build meets a table from another. The fix
   is small: the marker writes the table's key into the bundle (or into
   each marked module), and the first call compares it. (Details: "How a
   route gets in".)
2. **Fuzz the dispatcher under ASan and UBSan.** The adversarial tests are
   207 hand-written cases. They found one real hole, which is fixed. A
   fuzzer finds the cases that people do not think of.

We do not recommend C. It serves only a general-purpose browser.

**A secondary decision:** whether the key check must come before B, or
can follow it. We recommend before: a wrong answer with no error is the
worst failure for a page.

**Work that B needs for the corporate setting** (engineering, not
decisions; follow-ups 7 and 8):

- `accel build` marks a bundle today. A pipeline that serves modules
  unbundled needs it to write marked modules instead, one per source
  module.
- A build of sae per selection compiles its kernels today. With a store of
  compiled units, it links the cached units for its target instead (the
  alternative under "The route table").

## The switches

| Switch | What it does | Default |
|---|---|---|
| `SAE_ACCEL_ROUTES=<accel build dir> ./build.sh` | Builds `sae-accel` and `sae-driver-accel` beside `sae`, with the dispatcher, the two globals and the route table. | Not set: not built. |
| `--no-accel-routes` (on `sae-accel`) | Every call falls back to its JavaScript. Use it for conformance runs. | Routes on. |
| `--accel-stats` (on `sae-accel`) | Prints each route's taken and fell-back counts to stderr when its page closes. | Off. |

**The build switch is a compile-time switch, not a runtime `if`.** All the
routes code is inside `when defined(SAE_ACCEL_ROUTES) { ... }` regions in
`src/sae_host.ae`. Aether removes a `when` region that does not apply
before it type-checks. So the default build compiles none of it: not the
`accel` module, not `accel/accel_route.c`, not the route table. Two struct
fields (`Browser.accel_mode`, `Page.accel`) are in both builds. They stay
zero in the default build.

`build.sh` passes `-D SAE_ACCEL_ROUTES` to aetherc only when
`SAE_ACCEL_ROUTES` is set. aeb has no define of its own, so the define goes
through `aether_caps`' `--with=`. That is a workaround (follow-up 1).

**How we know the default build did not change** (`tests/check_accel_switch.sh`
and the lane runs):

- Every line of `src/sae_host.ae` that names the routes is inside a `when`
  region.
- The default binary's `--gate-describe` names neither global. It is
  byte-identical to origin/main's (401 entries).
- The default binary has no `sae_accel_` symbol and no `__ae_route` string.
- `sae-accel`'s description is the default one plus exactly two entries.
  Both are internal globals. The `sae.d.ts` made from it is the checked-in
  one, so no page's declared surface changes in either build.
- The gate checks and spec suites give the same results with and without
  the change.

## What a page gets in the routes build

Two globals. The gate spec registers them in the page section only, so a
worker gets neither. They are marked `internal()`, so `sae.d.ts` does not
declare them.

- `__ae_route(index, self, fallback, ...args)` is the body of a marked
  function. It runs route `index` when every assumption of the route's spec
  holds. Otherwise it calls `fallback.apply(self, args)`.
- `__ae_kernel(index, ...args)` is the loop of a shell route. It returns
  `true` when kernel `index` did the work and `false` when the loop must
  run as JavaScript.

Both are raw host functions (`quickjs.raw_function`, Aether 0.964.0). They
get the engine's own values, because a kernel's checks read many values in
each call. They reach only the values a page gives them and the storage of
the arrays those values hold. They reach no file, network, clock,
environment or other page.

**What they tell a page:**

- That this sae is a routes build: two extra globals exist.
  (`spec_globals` checks this. Run it with `SAE_TEST_ACCEL_ROUTES=1`
  against `sae-accel`.)
- By timing, which of its own calls a route took.

They tell a page nothing about the machine or another page. A page can
overwrite or delete them, because they are ordinary writable globals. Then
its own marked functions fall back or throw. That affects only that page.

## How a route gets in

A route gets into a build of sae only when `accel build` applied it. That
means the function's source in the package has the hash that the route's
pack gives (sae-accelerators' `docs/route-abi.md`). `covers` lines extend
the hash to every function that a kernel copies.

One `accel build` run writes two things:

- the marked bundle, where each stub calls `__ae_route(<index>, ...)` or
  `__ae_kernel(<index>, ...)`;
- the route table that this build of sae links (`tools/accel-table.sh`
  turns its `routes.ae` into `accel/table/` and `target/accel/unit/`).

Because one run writes both, their indices agree.

**At run time, sae does not authenticate the index.** Any page can call
either global with any index and any arguments. We consider this safe for
three reasons:

1. A kernel cannot reach past the arrays that the dispatcher gives it (see
   "What a kernel may read and write"). So a page that calls a kernel
   directly can only get arithmetic done on its own numbers and typed
   arrays. It can do the same in JavaScript.
2. The dispatcher checks every assumption of the spec on the actual values
   before anything runs. A call that is not exactly like the marked call
   falls back.
3. `__ae_route` refuses a kernel's index, and `__ae_kernel` refuses a
   route's index. (The adversarial tests found this hole. It is fixed.)

**The mismatch case (decision condition 1).** A bundle marked by a
different `accel build` calls the wrong indices. Most of those calls fail
their checks and fall back. A kernel whose spec is only typed arrays and
numbers can accept the call and compute its own result instead. The table
carries a key: `accel.table.KEY`, the SHA-256 of the build's `routes.ae`
and kernels. Nothing reads the key yet.

## What a kernel may read and write

A kernel never sees a pointer. The dispatcher fills an `AccelIo`
(`accel/io/accel_io.h`, copied from sae-accelerators) with the arrays that
the spec names and their lengths. The kernel reaches them only through
`io.f32`, `io.set_f32`, `io.f64` and the like. Each access is checked with
one comparison against the array's size. A write returns 0 unless the spec
allows writes (`w`).

Kernels are ordinary Aether code. They are reviewed and checked in.
`accel build` refuses a kernel that:

- imports more than `io` and `std.math`;
- names a pointer, an extern or an annotation.

It seals every function, so the compiler refuses any other name
(sae-accelerators' `docs/route-abi.md`, "What a kernel may be").

What each spec word allows, and what the dispatcher checks first:

| Word | Lets a kernel | Checked before anything runs |
|---|---|---|
| `ta:<types>`, `ta:...w` | Read (with `w`, also write) a typed array's storage in place. | It is a typed array of one of those element types. It is not detached, not shared, not out of bounds after a resize, and not a DataView. With `w`, its buffer is not immutable. |
| `numarr`, `numarr:w` | Read a copy of a dense Array of Numbers, or of a typed array (read only). With `:w`, the copy is stored back after the kernel. | It is a fast Array: dense, no holes, every element an ordinary writable data property (no getter, not frozen, not a proxy), and every element a Number. All copies in one call total at most `ACCEL_COPY_MAX` (4M) numbers. No Array is copied twice. No copied typed array shares a byte with one that the kernel writes. |
| `num`, `int`, `enum`, `false` | Read a number, an index, one of a few strings, or a constant. | The value is exactly that: a Number (not an object with `valueOf`), a whole number in 0..2^31-1, or one of the listed strings. |
| `in`/`out ... f64xN` (plain routes) | Read N numbers and write N numbers back. | It is a fast Array of at least N Numbers. Outputs go straight into its storage, which nothing has changed since the check. |
| `same <path> <ref>` | Assume that a method is the original. | The method that a call would find is that exact function object. The lookup follows own data properties through ordinary objects only: no getter, no proxy. |
| `closure` | Assume that a callback is the library's own. | It is a bytecode function made from the named function's code, inside the given function's code. It is not bound and not a look-alike. Its captured variables are these exact objects. |
| `global Math` | Assume that `Math` is the original. | No global `let` or `const` shadows it, and the global object's own data property holds the original. |
| `absent` | Assume that a lookup finds nothing. | No property of any kind exists along a chain of ordinary objects. |
| `writable` | Let the shell store results into those properties after the kernel. | Each is an own writable data property of a non-proxy object. The store runs no setter and cannot fail. |
| `distinct` | Assume that objects are different objects. | They are different objects. (Aliasing changes what the loop sees.) |
| `[k]` path steps | Follow a path such as `colors[ci]`. | `ci` is a whole Number in the range of a fast Array. |

Every path step reads an own data property from the object's shape
(`JS_GetOwnDataPropertyFast`). It never runs a getter or a proxy trap.
`own_data_` uses the engine's slow lookup only for exotic objects that are
not proxies. If such a lookup throws, the dispatcher drops the exception
and falls back.

## The rule: anything unexpected falls back

This rule is written at the top of `accel/accel_route.c`, and the tests
hold it. For anything unexpected, `__ae_route` calls the fallback with the
same `this` and arguments, and `__ae_kernel` returns `false`. The page's
JavaScript then runs as if nothing happened.

No script can see the work done before that point. The checks run no
getter, setter or proxy trap, and they write nothing.

"Anything unexpected" includes:

- a wrong type, a missing argument, or an index out of range or of the
  wrong kind;
- an array that is holey, frozen, a proxy or too short;
- a getter;
- a buffer that is detached, shared or resized;
- a length that a kernel's own checks refuse;
- a copy that is too big;
- a spec that the dispatcher refuses (that route is disabled; the others
  still work);
- an exception from a reader;
- routes switched off.

**The one exception: a kernel that fails after it wrote.** If io refused an
access, or the kernel declined, after the kernel wrote into the page's
arrays, the JavaScript would run on half-written arrays. So the call throws
an `InternalError`, which quickjs-ng does not let a page catch, and that
route is disabled for the page. This is a bug in reviewed native code. A
page cannot cause it with its arguments, because every kernel checks
lengths before its first write. A kernel that fails before it writes
anything is disabled, and the call falls back. No adversarial case reached
either path.

`__ae_route` with fewer than three arguments throws a `TypeError`, because
it has no fallback to call.

**No time budget.** A page's deadline cannot interrupt a native loop. The
kernels here are bounded by their arrays' lengths, and their checks bound
those lengths. (Follow-up 3.)

## The engine support: Aether 0.964.0

The dispatcher needs two things from contrib.quickjs, both in Aether
0.964.0 (aether PR
[#3970](https://github.com/aether-lang-dev/aether/pull/3970)):

- `quickjs.raw_function(q, name, arity, fn, data, fin)`: a raw host
  function with its data, and a finalizer that runs at `dispose`. The
  finalizer frees a page's route state with its runtime.
  `quickjs.context(q)` gives the `JSContext`.
- `contrib/quickjs/aether_quickjs.h` declares `JS_GetFastArray`,
  `JS_GetTypedArrayData`, and the shape, closure and global-lexical readers
  that the checks use. Each is compiled in the engine's own translation
  unit. None runs a script or throws.

`test_quickjs_raw.ae` in Aether tests each reader against holes,
accessors, proxies, frozen and length-extended arrays; detached, shared,
resized and immutable buffers; look-alike and bound closures; and counting
getters and traps (none run).

`build.sh` refuses a routes build when its Aether is older than 0.964.0,
and says why.

## The route table: one build of sae per selection

`tools/accel-table.sh <accel build dir>` makes two things from one
`accel build`:

- `accel/table/module.ae`: each route's name and spec. It is gitignored and
  compiled into sae's own unit.
- `target/accel/unit/route_table.o`: the kernels and
  `sae_accel_route_table`, compiled as a separate unit
  (`ae build --emit=obj --export=route_table`, so only that one symbol is
  global).

The kernels are compiled with `-ffp-contract=off`. sae itself builds with
`-Os`. A route must round where JavaScript rounds. With contraction on,
arm64's fused multiply-add changed thousands of results in their last bits.

So one build of sae carries one selection's routes. It matches what a
selection already is: the routes that a team chose, built once. It also
keeps the security review to one artefact per build.

The alternative is a table of prebuilt units linked side by side, one
object per route, from a store. That needs units that keep only their own
symbols global, and a store. A corporate pipeline is likely to have the
store: sae-accelerators' `docs/binary-key.md` gives each compiled unit a
reproducible key, so an organisation can keep units for each of its CPUs
and operating systems. The two fit together: a build of sae per selection
can link cached units instead of compiling them (follow-up 8). The build
is still per selection, so the review is still one artefact per build.

## What we tested

All runs: cachyos (Intel N100, Linux, Xvfb), the dynamic instancing page
(`sae-port/instancing/routes.sh` in thrae.js), four ways:

- **A:** `sae` (default build), the bundle as written;
- **B:** `sae`, the marked bundle;
- **C:** `sae-accel --no-accel-routes`;
- **D:** `sae-accel`, routes on.

### Adversarial cases

`sae-port/instancing/page/adversarial.ts`: 56 cases through the marked
functions and 151 direct calls of the globals. Each case prints the state
it leaves, what it returned or threw, and how many getters, setters and
traps ran. **Every line is the same in A, B, C and D** (the direct calls:
in C and D). No crash. No route disabled.

- **The loop** (`moveInstances`, one kernel for all instances):
  - seeds too short, with a hole, a getter element, a proxy, frozen, a
    Float64Array, strings, length past its elements, 4.5M floats (over the
    copy cap);
  - base colours a proxy or too short;
  - `mesh.count` one past and far past its arrays, negative, a string, a
    getter; the mesh a proxy;
  - the instance matrix detached, shared, a Float64Array, a plain Array,
    out of bounds after a resize;
  - the colours null or aliasing the matrices;
  - the dummy's position with a setter, read-only, or the same object as
    its scale; the colour aliasing `colors[1]`; `colors[ci]` a proxy;
  - `ci` 1.5, -1, 1e10, a string; `time` NaN, a string, an object with
    `valueOf`; `animation.t` a getter, `animation` a proxy;
  - `Math.sin` replaced; the quaternion's callback replaced; `decompose`
    replaced on the object and `compose` on the prototype; a pivot; another
    rotation order and a bogus one;
  - the honest call: taken (`--accel-stats`: the kernel ran 8 times and
    fell back 46).
- **`Matrix4.multiplyMatrices`** (a plain route): elements a proxy, short,
  holey, strings, a Float64Array, a getter; a number for the other matrix.
- **The globals called directly:**
  - no arguments;
  - an index that is a string, -1, 1.5, 2^31, NaN, an object with `valueOf`;
  - every index 0 to 19: bare, with junk, with proxies, with short arrays
    and huge counts, with detached buffers, as `__ae_route` with a fallback
    and with no function;
  - `__ae_route()`, `__ae_route(0, this)`, and 10,000 arguments to each.

### The page's frames

`sae-port/instancing/page/bench.ts` runs the page's scene and loop on a
fixed clock (frame k at k/60 s) and the colour sweep on a fixed schedule.
So every way makes the same frames.

| Way | JS per frame, ms (each run's median of 270 frames) | The loop, ms | computeBoundingSphere, ms |
|---|--:|--:|--:|
| A: `sae`, bundle as written | 258.6, 281.8, 303.1 | 181-213 | 77-90 |
| B: `sae`, marked bundle | 277.3, 303.3, 389.8 | 199-280 | 78-109 |
| C: `sae-accel --no-accel-routes` | 271.3, 271.6, 316.0 | 193-225 | 78-91 |
| D: `sae-accel`, routes on | 3.3, 7.4, 7.5, 7.5, 7.5, 7.5, 7.5, 7.6 | 2.2-6.5 | 0.42-0.80 |

- With routes on, the frame's JavaScript is 35 to 80 times shorter. The
  loop is one native call (`--accel-stats`: `moveInstances` taken 420
  times and `multiplyMatrices` 429 times, none fell back).
- The 3.3 ms run matches sae-accelerators' own harness on this machine
  (loop 2.04 ms). In the other runs the loop took 6.3 ms. Another agent's
  sae was running on the host at times. We have not explained this yet.
- **Every batch is byte-identical.** The 120 hashed frames of each of the
  17 runs give the same lines (the batch's FNV-1a and length, the bounding
  sphere, the dummy, the colour): digest `9eccebda` in every run.

### The picture

`spec_instancing.ae` and its reference pose, with the GPU helper (ae3d
main, Mesa llvmpipe, Xvfb): `sae` with the bundle as written against
`sae-driver-accel` with the marked bundle.

- The held pose's pixels are **byte-identical** in both.
- Both agree with three.js's WebGLRenderer as before: 99.73% of all pixels
  within 6/255, the boxes 99.68%, median 1/255.

### The default build

On ae-x64 (Ubuntu 22.04), origin/main against the change, with the same
Aether:

- `--gate-describe` is byte-identical (401 entries);
- `check_gate`, `check_gate_probes`, `check_page_veto`, `check_layers`,
  `check_page_sandbox`, `check_timed_entries`, `check_prelude`,
  `spec_globals` (web and app), `spec_webrules` (three ways), `spec_escape`,
  `spec_nav` and the lowerer's tests give the same results on both.
- `tests/check_accel_switch.sh`: all seven checks pass on cachyos with both
  binaries.

## Problems the tests found

- **With routes on, the page outran the GPU helper.** The page's JavaScript
  took 3.5 ms per frame, the helper 122 ms per picture on llvmpipe, and each
  batch was 760 KB. The batches piled up past the helper's 16 MB bound. sae
  killed the helper as hung, and the page lost its scene. Four of the
  spec's running checks failed. (The pose, drawn by a new helper, still
  matched.) The cause was in sae's gfx queue, not in routes: a fast machine
  or a lighter page can hit it too. **Fixed in sae `93b9748`.** sae now
  hands the helper's writer a frame only when the writer has little
  waiting, and drops an unsent batch when a newer batch for the same scene
  makes it redundant (docs/gpu-pages.md, "One picture in flight a scene").
  With routes on, spec_instancing passes and the helper stays up (87
  batches dropped by frame 120, none refused).
- **One flaky check.** With routes off, "paused, the picture stays where it
  stopped" failed once. We have not investigated it.

## Follow-ups (engineering, not decisions)

1. **aeb:** add `c.aether_define()` and stop sending the define through
   `--with=`.
2. **Fuzzing:** fuzz the dispatcher and the io facade under ASan and UBSan
   (sae-accelerators TODO.md). This is decision condition 2.
3. **Time budget:** kernels have none (sae-accelerators TODO.md).
4. **contrib.quickjs bumps:** rerun `routes.sh` on each bump. The checks
   depend on quickjs-ng internals: fast arrays, typed-array storage,
   shapes and closures, now in Aether's `aether_quickjs.c`.
5. **`objarr:w` in the dispatcher:** sae-accelerators added this spec word
   for the drawrange demo's particles (named number fields of an array of
   small objects). sae's dispatcher does not handle it yet, so the drawrange
   route cannot run in sae until it does.
6. **Aether:** in an entry file, `import accel_routes.a_x as a_x` (an alias
   equal to the module's own last part) leaves the module's functions
   undefined. `tools/accel-table.sh` drops the alias as a workaround. This
   needs a fix in Aether.
7. **Marked modules, not only a bundle:** `accel build` writes marked
   modules, one per source module, for a pipeline that serves modules
   unbundled (sae-accelerators TODO.md). The key check (decision
   condition 1) then goes into each module.
8. **Linking cached units:** a build of sae per selection links compiled
   units from a store (sae-accelerators' `docs/binary-key.md`) instead of
   compiling the kernels.
