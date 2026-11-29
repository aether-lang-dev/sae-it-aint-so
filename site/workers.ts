// Workers (docs/design/workers.md), for tests/spec_workers.ae: each check
// prints "K <what>: <result>". A worker is a script of this page's, run in a
// runtime of its own on a thread of its own; the page and it share nothing
// and talk by structured clones, ArrayBuffers transferred (detached at the
// sender). The worker scripts are site/workers/*.ts.
const { text, set_text, btn } = ui;
const say = (what: string, result: string) => print(`K ${what}: ${result}`);
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, "0")).join(" ");

let pokes = 0;
const poked = text("poked 0");
btn("Poke", () => { pokes++; set_text(poked, `poked ${pokes}`); });
text("workers: ready");

// The scope a worker has, and has not.
const scope = new Worker("workers/scope.ts", { name: "scoped" });
scope.onmessage = (ev: any) => { say("scope", ev.data); scope.terminate(); };

// Messages both ways: a clone of everything structured clone keeps.
const echo = new Worker("workers/echo.ts");
let back = "";
const shared = { n: 1 };
const rich: any = {
  s: "é😀\u0000x", n: 1.5, nan: NaN, inf: -Infinity, z: -0, big: 123456789012345678901234567890n, u: undefined, nul: null,
  arr: [1, , "three"], date: new Date(86400000), re: /a+b/gi, map: new Map<any, any>([[1, "one"], ["k", { deep: true }]]),
  set: new Set([1, "two"]), err: new RangeError("too far"), boxed: new String("boxed"),
  f32: new Float32Array([1.5, -2.25]), dv: new DataView(new Uint8Array([9, 8, 7, 6]).buffer, 1, 2),
  a: shared, b: shared,
};
rich.self = rich;
echo.onmessage = (ev: any) => {
  const d = ev.data;
  if (d.kind === "rich") {
    const v = d.v;
    say("clone", [v.s === "é😀\u0000x", v.n, Object.is(v.nan, NaN), v.inf, Object.is(v.z, -0), v.big === rich.big,
      "u" in v && v.u === undefined, v.nul === null, v.arr.length, 1 in v.arr, v.arr[2], v.date.getTime(), v.re.source + "/" + v.re.flags,
      v.map.get(1), v.map.get("k").deep, [...v.set].join("+"), v.err instanceof RangeError, v.err.message, String(v.boxed),
      Array.from(v.f32).join(","), v.dv.byteLength + "@" + v.dv.byteOffset + "=" + v.dv.getUint8(0), v.a === v.b, v.self === v].join(" "));
    // Transferred: a megabyte, detached here once sent. Its pattern, byte i
    // (i * 7) & 255, repeats every 256 bytes: written once and doubled, so the
    // page does no megabyte-long loop of its own (that is the worker's to do:
    // under load a page's loop that long can run past its entry's limit).
    const big = new Uint8Array(1048576);
    for (let i = 0; i < 256; i++) big[i] = (i * 7) & 255;
    for (let n = 256; n < big.length; n *= 2) big.copyWithin(n, 0, n);
    echo.postMessage({ kind: "sum", buf: big.buffer }, [big.buffer]);
    say("transfer sent", `byteLength here ${big.buffer.byteLength}, view length ${big.length}`);
  } else if (d.kind === "sum") {
    say("transfer", `${d.n} bytes, ${d.ok ? "every byte as sent" : `byte ${d.bad} differs`}, worker kept ${d.kept}`);
  } else if (d.kind === "back") {
    back = `${hex(d.buf)}`;
    say("echo order", d.order.join(","));
  } else if (d.kind === "after") {
    say("transfer back", `${back}, the worker's own byteLength ${d.n}`);
    echo.terminate();
  }
};
echo.postMessage({ kind: "rich", v: rich });
for (let i = 0; i < 5; i++) echo.postMessage({ kind: "seq", i });

// Refused at postMessage: nothing is sent.
const refused = (what: string, v: any, t?: any) => {
  try { echo.postMessage(v, t); say(`refuse ${what}`, "sent"); } catch (e: any) { say(`refuse ${what}`, `${e.name}: ${e.message}`); }
};
refused("function", { f() {} });
refused("symbol", Symbol("s"));
refused("promise", Promise.resolve(1));
const once = new ArrayBuffer(2);
refused("twice", once, [once, once]);
refused("not a buffer", 1, [new Uint8Array(1)]);

// Errors: an uncaught exception in a handler, a script that is not there,
// one that imports, and one that seeks.
const thrower = new Worker("workers/throw.ts");
thrower.onerror = (ev: any) => { say("error event", `${ev.type} ${ev.message} in ${ev.filename}`); };
thrower.onmessage = (ev: any) => { say("after error", ev.data); thrower.terminate(); };
thrower.postMessage("boom");
thrower.postMessage("still here?");
const missing = new Worker("workers/no_such.ts");
missing.onerror = (ev: any) => say("missing", ev.message.replace(/http:\/\/[^/]+/, "<origin>"));
const importer = new Worker("workers/imports.ts");
importer.onerror = (ev: any) => say("imports", ev.message.replace(/http:\/\/[^/]+/, "<origin>"));
try { new Worker("workers/echo.ts", { type: "module" } as any); say("module", "made"); } catch (e: any) { say("module", `${e.name}`); }
try { new Worker("http://example.com/w.ts"); say("other origin", "made"); } catch (e: any) { say("other origin", `${e.name}`); }

// terminate(): a ticking worker stops at once; nothing more is heard.
const ticker = new Worker("workers/tick.ts");
let ticks = 0;
ticker.onmessage = () => {
  ticks++;
  if (ticks === 3) {
    ticker.terminate();
    const at = ticks;
    setTimeout(() => say("terminate", ticks === at ? `stopped after ${at}` : `still ticking (${ticks})`), 400);
  }
};

// Busy (when "Busy" is clicked): the worker computes for 8 s (past a page
// entry's 5 s limit) while the page's timer keeps ticking and its button
// answers.
let pageTicks = 0;
btn("Busy", () => startBusy());
function startBusy() {
const iv = setInterval(() => { pageTicks++; }, 100);
const busy = new Worker("workers/busy.ts");
busy.onmessage = (ev: any) => {
  if (ev.data.started) { say("busy", "started"); return; }
  clearInterval(iv);
  say("busy done", `worker ${ev.data.ms >= 8000 ? "ran 8 s" : `ran ${ev.data.ms} ms`}, page ticks ${pageTicks >= 40 ? "40 or more" : pageTicks}, pokes ${pokes}`);
  busy.terminate();
  caps();
};
busy.onerror = (ev: any) => say("busy done", `error ${ev.message}`);
}

// The caps: workers a page has at once, and messages queued for one.
function caps() {
  const made: Worker[] = [];
  let why = "";
  try { for (let i = 0; i < 20; i++) made.push(new Worker("workers/stall.ts")); } catch (e: any) { why = e.name; }
  say("worker cap", `${made.length} then ${why}`);
  let sent = 0;
  why = "";
  try { for (let i = 0; i < 5000; i++) { made[0].postMessage(i); sent++; } } catch (e: any) { why = e.name; }
  say("queue cap", `${sent} then ${why}`);
  for (const w of made) w.terminate();
  // The one that outlives this page (spec: navigating away stops it).
  const spin = new Worker("workers/spin.ts");
  spin.onmessage = (ev: any) => say("spin", ev.data);
}
