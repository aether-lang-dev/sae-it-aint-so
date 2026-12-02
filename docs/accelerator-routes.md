# Accelerator routes in sae: a review note for Paul and Nic

**Status (2026-12-02): built, tested, and OFF.** Nothing changes for any
build of sae unless someone builds it with `SAE_ACCEL_ROUTES`, and nothing
here turns that on by default anywhere. This note is what to review before
deciding whether it should be.

Accelerator routes are sae-accelerators' native Aether stand-ins for hot
JavaScript functions (that repository's README and `docs/route-abi.md`): a
build step finds a function by the content hash of its source, rewrites it
into a stub that first offers the call to a native kernel, and keeps the
original as the fallback. This change gives sae the other half: the two
globals those stubs call, the dispatcher behind them, and a route table
linked into the binary. It moves native code into sae's process that page
containment does not cover, so it is a change to the security boundary.

## The switches

| | what | default |
|---|---|---|
| `SAE_ACCEL_ROUTES=<accel build dir> ./build.sh` | builds `sae-accel` (and `sae-driver-accel`) beside `sae`: the dispatcher, the two globals, the route table | unset: not built |
| `--no-accel-routes` (on `sae-accel`) | every call falls back: the globals are there, every marked function runs its JavaScript (conformance runs) | routes on |
| `--accel-stats` (on `sae-accel`) | each route's taken / fell back counts, to stderr, when its page goes | off |

**The build switch is the compiler's, not a runtime `if`.** Everything
lives inside `when defined(SAE_ACCEL_ROUTES) { ... }` regions in
`src/sae_host.ae` (the `import accel`, the gate spec's two entries, the
DSL verb that makes them, the flags). Aether drops a losing `when` region
before type checking, so a default build compiles none of it: not the
`accel` module, not `accel/accel_route.c` (its `@source` goes with the
import), not the route table. Two struct fields (`Browser.accel_mode`,
`Page.accel`) exist in both builds and stay zero in the default one.
`build.sh` passes `-D SAE_ACCEL_ROUTES` to aetherc only when
`SAE_ACCEL_ROUTES` is set (aeb has no define of its own, so it rides on
`aether_caps`' `--with=`, the one aetherc argument `c.program` lets a build
add: a wart to fix in aeb).

What proves the default build is sae as it was (`tests/check_accel_switch.sh`,
and the lane runs below):

- every line of `src/sae_host.ae` naming the routes is inside a `when`
  region;
- the default binary's `--gate-describe` names neither global and is
  byte-identical to origin/main's; the binary holds no `sae_accel_` symbol
  and no `__ae_route` string;
- `sae-accel`'s description is the default one plus exactly two entries,
  both internal globals of every page, and the `sae.d.ts` made of it is the
  checked-in one: no page's declared surface changes, in either build;
- the gate check and the spec suites give the same results on origin/main
  and on this branch (below).

## What a page gets in the routes build

Two globals, registered by the gate spec (`route_global` in `gate_spec_`,
the page section only: a worker gets neither), marked `internal()` so
`sae.d.ts` does not declare them:

- `__ae_route(index, self, fallback, ...args)`: a marked function's body.
  Route `index`'s native code when every assumption of its spec holds, else
  `fallback.apply(self, args)`.
- `__ae_kernel(index, ...args)`: a shell route's loop. `true` when kernel
  `index` did the work, `false` when the loop must run as JavaScript.

They are **raw host functions** (aether#3970, below): C called with the
engine's own values, not the handle-and-array path page-API functions
take, because a kernel's checks read dozens of values a call. They reach
nothing but the values a page hands them and the storage of the arrays
those hold. No file, network, clock, environment or other page.

What they reveal to a page: that this sae is a routes build (two extra
globals; `spec_globals` says so: run it with `SAE_TEST_ACCEL_ROUTES=1`
against `sae-accel`), and, by timing, which of its own calls a route took.
Neither says anything about the machine or another page. A page can
overwrite or delete them (they are ordinary writable globals): its own
marked functions then fall back or throw, which only affects itself.

## How a route gets in: the hash, then the index

A route is linked into a build of sae only if `accel build` applied it:
the function's source in the package hashed as the pack's route says
(sae-accelerators' `docs/route-abi.md`; `covers` lines extend the hash to
every function a kernel transcribes). That build writes the marked bundle
(each stub calling `__ae_route(<index>, ...)` / `__ae_kernel(<index>, ...)`)
and the route table this build of sae links (`tools/accel-table.sh` turns
its `routes.ae` into `accel/table/` and `target/accel/unit/`), from the
same run, so their indices agree.

**At run time the index is not authenticated.** Any page can call either
global with any index and any arguments. That is reviewed as safe because:

1. nothing a kernel does can reach past the arrays the dispatcher hands it
   (the io facade, below), so a page calling one directly can at most have
   arithmetic done on its own numbers and typed arrays, which it could do
   in JavaScript;
2. every assumption of the spec is checked on the actual values before
   anything runs, so a call that does not look exactly like the marked
   call falls back;
3. a kernel's index cannot be used as a route's (`__ae_route` refuses a
   kernel's index; found by the adversarial tests: read as a route's spec,
   a kernel's would have been handed an io it never checked), nor a
   route's as a kernel's.

A bundle marked by a *different* `accel build` than the one linked calls
the wrong indices: its calls fail their checks and fall back (or, for a
kernel whose spec is only typed arrays and numbers, compute what that
kernel computes on them). The table carries a key (`accel.table.KEY`, the
SHA-256 of the build's `routes.ae` and kernels) for a later check that a
bundle and a table belong together; nothing reads it yet. **Decision for
you:** whether that check (say, the marker writing the key into the bundle
and the first call comparing it) is needed before this goes on.

## What a kernel may read and write

A kernel or route never sees a pointer. The dispatcher fills an `AccelIo`
(`accel/io/accel_io.h`, sae-accelerators' facade, copied) with the arrays
its spec named and their lengths, and the kernel reaches them only through
`io.f32`, `io.set_f32`, `io.f64`, ... each checked with one comparison
against what fits in that array's bytes (writes: 0 unless the spec said
`w`). Kernels are ordinary Aether, reviewed and checked in, and
`accel build` refuses any that imports more than `io` and `std.math`,
names a pointer, an extern or an annotation, and seals every function so
the compiler refuses any other name (sae-accelerators' `docs/route-abi.md`,
"What a kernel may be").

What the spec words let through, and what each checks first:

| word | lets a kernel | checked before anything runs |
|---|---|---|
| `ta:<types>` / `ta:...w` | read (write, with `w`) a typed array's storage in place | a typed array of one of those element types; not detached, not shared, not out of bounds (a resized buffer), not a DataView; `w`: its buffer not immutable; the kernel gets its length |
| `numarr`, `numarr:w` | read a copy of a dense Array of Numbers (or a typed array, read only); `:w` stores the copy back after the kernel | a fast Array (dense, no hole, every element an ordinary writable data property: no getter, not frozen, not a proxy) whose every element is a Number; the copy at most `ACCEL_COPY_MAX` (4M) numbers a call, all numarrs together; no Array copied twice; no copied typed array sharing a byte with one the kernel writes |
| `num`, `int`, `enum`, `false` | read a number, an index, one of a few strings or constants | the value is exactly that: a Number (not an object with `valueOf`), a whole number in 0..2^31-1, one of the listed strings (compared without flattening) |
| `in`/`out ... f64xN` (plain routes) | read N numbers, write N numbers back | a fast Array of at least N Numbers; outputs written straight into its storage, which nothing has touched since the check |
| `same <path> <ref>` | assume a method is the original | the method a call would find (own data properties up a chain of ordinary objects, no getter, no proxy) is that very function object |
| `closure` | assume a callback is the library's own | a bytecode function made from the named function's code inside the given function's own code (not bound, not a look-alike), whose captured variables are these very objects |
| `global Math` | assume `Math` is the original | no global `let`/`const` shadows it, and the global object's own data property holds the original |
| `absent` | assume a lookup finds nothing | no property of any kind along a chain of ordinary objects |
| `writable` | have the shell store results into those properties after the kernel | each an own writable data property of a non-proxy object: the store runs no setter and cannot fail |
| `distinct` | assume objects are not one another | they are different objects (aliasing would change what the loop sees) |
| `[k]` path steps | follow `colors[ci]` | `ci` a whole Number in range of a fast Array |

Every path step is an own data property read from the object's shape
(`JS_GetOwnDataPropertyFast`), never a getter or proxy trap; `own_data_`
asks the engine's slow way only for exotic objects that are not proxies,
and a reader that throws (an exotic object's property can) has its
exception dropped and falls back.

## The rule: anything unexpected falls back

Written at the top of `accel/accel_route.c` and held by the tests: whatever
a caller hands either global, `__ae_route` calls the fallback with the same
`this` and arguments and `__ae_kernel` answers `false`, so the page's
JavaScript runs as if nothing had happened. Nothing before that point can
be seen by a script: the checks run no getter, setter or proxy trap and
write nothing. That covers a wrong type, a missing argument, an index out
of range or of the wrong kind, a holey, frozen, proxied or too short array,
a getter, a detached or shared or resized buffer, a length a kernel's own
checks refuse, a copy too big, a refused spec (that route is disabled, the
others work), a reader's exception, and routes off.

The one exception is a kernel that breaks its contract **after writing**
(io refused an access, or it declined, having written into the page's
arrays): the JavaScript would then run on half-written arrays, so the call
throws an `InternalError` (uncatchable in quickjs-ng) and that route is
disabled for the page. That is a bug in reviewed native code, never
something a page can cause by its arguments: every kernel checks lengths
before its first write. A kernel that faults before writing anything is
disabled and the call falls back. None of the adversarial cases reached
either.

`__ae_route` with fewer than three arguments throws a `TypeError`: there is
no fallback to call.

No time budget: a native loop cannot be interrupted by the page's
deadline. The kernels here are bounded by their arrays' lengths, which
their checks bound; sae-accelerators' TODO.md has the open question.

## The engine change: aether#3970

The dispatcher used to read contrib.quickjs's private `AeQjs` struct for
the `JSContext`, and needed a patched amalgamation for
`js_get_fast_array`. aether PR
[#3970](https://github.com/aether-lang-dev/aether/pull/3970) moves both
upstream: `quickjs.raw_function(q, name, arity, fn, data, fin)` (a raw host
function, its data, a finalizer run at `dispose`, which frees a page's
route state with its runtime), `quickjs.context(q)`, and, declared in
`contrib/quickjs/aether_quickjs.h`, `JS_GetFastArray`,
`JS_GetTypedArrayData` and the shape, closure and global-lexical readers
the checks use, each compiled in the engine's own translation unit, none
running a script or throwing. Its `test_quickjs_raw.ae` holds each reader
to holes, accessors, proxies, frozen and length-extended arrays, detached,
shared, resized and immutable buffers, look-alike and bound closures,
counting getters and traps (none run).

Until it merges and is released, the routes build needs `SAE_AETHER_HOME`
pointing at an Aether tree that has it, the way sae already builds against
an unreleased dev tree (`build.sh` refuses otherwise, saying so). The
lanes below used v0.958.0 (sae's pin) with #3970's one commit on top.

## The route table: a build of sae per selection

`tools/accel-table.sh <accel build dir>` makes two things from one `accel
build`: `accel/table/module.ae` (each route's name and spec, gitignored,
compiled into sae's own unit) and `target/accel/unit/route_table.o`, the
kernels and `sae_accel_route_table` compiled as a unit of their own with
`-ffp-contract=off` (`ae build --emit=obj --export=route_table`: only that
one symbol is global), while sae itself builds `-Os`. A route must round
where JavaScript rounds: with contraction on, arm64's fused multiply-add
changed thousands of results in their last bits.

So a build of sae carries one selection's routes. The alternative, a
table of prebuilt units linked side by side (one object per route, from a
store), needs units that each keep only their own symbols global and a
store to fetch them from; one table per build needs neither, and is what a
selection already is (a team's chosen routes, built once). It also keeps
the security question to one reviewed artefact per build.

## What was tested

On cachyos (N100, Linux, Xvfb; `sae-port/instancing/routes.sh` in
thrae.js), the dynamic instancing page and its bundle four ways: **A** sae
(default build) with the bundle as written; **B** sae with the marked
bundle; **C** `sae-accel --no-accel-routes`; **D** `sae-accel`.

**Adversarial** (`sae-port/instancing/page/adversarial.ts`, 56 cases
through the marked functions and 151 straight calls of the globals), each
printing the state it leaves, what it returned or threw, and how many
getters, setters and traps ran. Every line the same A, B, C and D (the
globals' own calls: C and D), no crash, no route disabled:

- the loop (`moveInstances`, one kernel for all instances) with seeds too
  short, with a hole, a getter element, a proxy, frozen, a Float64Array,
  strings, length past its elements, 4.5M floats (over the copy cap);
  base colours a proxy or too short; `mesh.count` one past and far past
  its arrays, negative, a string, a getter; the mesh a proxy; the instance
  matrix detached, shared, a Float64Array, a plain Array, out of bounds
  after a resize; the colours null or aliasing the matrices; the dummy's
  position with a setter, read-only, or the same object as its scale; the
  colour aliasing `colors[1]`; `colors[ci]` a proxy; `ci` 1.5, -1, 1e10, a
  string; `time` NaN, a string, an object with `valueOf`; `animation.t` a
  getter, `animation` a proxy; `Math.sin` replaced; the quaternion's
  callback replaced; `decompose` replaced on the object and `compose` on
  the prototype; a pivot; another rotation order and a bogus one; and the
  honest call (taken: `--accel-stats` showed the kernel ran, 8 times, and
  fell back 46);
- `Matrix4.multiplyMatrices` (a plain route) with elements a proxy, short,
  holey, strings, a Float64Array, a getter, and a number for the other
  matrix;
- the globals called straight: no arguments, an index that is a string,
  -1, 1.5, 2^31, NaN, an object with `valueOf`; then every index 0 to 19
  bare, with junk, with proxies, with short arrays and huge counts, with
  detached buffers, as `__ae_route` with a fallback and with no function;
  `__ae_route()`, `__ae_route(0, this)`, and 10,000 arguments to each.

**The page's frames** (`sae-port/instancing/page/bench.ts`: the page's
scene and loop on a fixed clock, frame k at k/60 s, the colour sweep on a
fixed schedule, so every way makes the same frames): 

| way | JS a frame, ms (each run's median of 270 frames) | the loop | computeBoundingSphere |
|---|--:|--:|--:|
| A: sae, bundle as written | 258.6, 281.8, 303.1 | 181-213 | 77-90 |
| B: sae, marked bundle | 277.3, 303.3, 389.8 | 199-280 | 78-109 |
| C: sae-accel --no-accel-routes | 271.3, 271.6, 316.0 | 193-225 | 78-91 |
| D: sae-accel, routes on | 3.3, 7.4, 7.5, 7.5, 7.5, 7.5, 7.5, 7.6 | 2.2-6.5 | 0.42-0.80 |

cachyos (Intel N100), 2026-12-02, with another agent's sae on the host now
and then (the spread). Routes on, the frame's JavaScript is 35 to 80 times
shorter; the loop is one native call (`--accel-stats`: moveInstances 420
taken, 0 fell back; multiplyMatrices 429 taken, 0 fell back). The one 3.3 ms
run matches sae-accelerators' harness on this machine (loop 2.04 ms); the
others' loop sat at 6.3 ms, which looks like the host, not the route, and is
not explained yet. **Every batch byte-identical**: the 120 hashed frames of
each of the 17 runs (A, B, C three times, D eight) are the same lines (the
batch's FNV-1a and length, the bounding sphere, the dummy, the colour),
digest `9eccebda` every run.

The instancing page's own spec (`spec_instancing.ae`) and its reference
pose, on cachyos with the GPU helper (ae3d main, Mesa llvmpipe, Xvfb), sae
with the bundle as written against `sae-driver-accel` with the marked one:
the held pose's pixels are **byte-identical** (the grid the spec reads), and
both hold to three.js's WebGLRenderer as before: 99.73% of all pixels within
6/255, the boxes' 99.68%, median 1/255. Two things the spec found besides:

- **Routes on, the page outruns the GPU helper.** Its JavaScript takes 3.5
  ms a frame (loop 2.1 ms), the helper 122 ms a picture on llvmpipe, and
  each frame's batch is 760 KB: they piled up past the helper's 16 MB
  bound, sae killed the helper as hung ("it stopped reading its stdin: more
  than 16 MB waiting to be taken"), and the page's scene was lost, so four
  of the spec's running checks failed (the pose, drawn by a new helper,
  still matched). Not the routes' doing (a fast machine or a lighter page
  meets it too), but routes make it common: gfx's queue should drop an
  unsent batch for a newer one (the design says a page faster than the GPU
  drops frames) rather than let them pile up. Left for the gfx work.
- Routes off, one check ("paused, the picture stays where it stopped")
  failed once; the routes run did not get that far. Not looked into.

**The default build, origin/main against this branch** (ae-x64, Ubuntu
22.04, the same Aether): `--gate-describe` byte-identical (401
entries); check_gate_probes, check_page_veto, check_layers,
check_page_sandbox, check_timed_entries, check_prelude, spec_globals (web
and app), spec_webrules (three ways), spec_escape, spec_nav and the
lowerer's tests pass on both; `check_gate` fails on both, identically, on
origin/main's own gfx seal policy (`sae_gfx_scene` lists `GfxAt`,
`sae_gfx_stats` `GfxSet`, neither in the gfx space's reach), which predates
this. `tests/check_accel_switch.sh`: all seven checks pass on cachyos with
both binaries.

## Open, for you to decide

1. Whether to turn it on at all, and where: a separate `sae-accel` per
   app selection (as now), or routes in the default build.
2. The bundle/table key check (above).
3. aeb: a `c.aether_define()` in place of riding on `--with=`.
4. Kernels have no time budget (sae-accelerators TODO.md).
5. Fuzzing the dispatcher and facade under ASan/UBSan
   (sae-accelerators TODO.md); the tests here are hand-written cases.
6. Each contrib.quickjs bump should rerun `routes.sh`: the checks rely on
   quickjs-ng internals (fast arrays, typed-array storage, shapes,
   closures), now in aether's `aether_quickjs.c`.
7. The GPU helper flood above (gfx, not the routes).
8. Aether: in an entry file, `import accel_routes.a_x as a_x` (an alias
   equal to the module's own last part) leaves its functions undefined;
   tools/accel-table.sh drops the alias. Worth a fix upstream.
