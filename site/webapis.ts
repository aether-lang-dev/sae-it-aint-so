// The web's small standard objects every page has, with no seek:
// AbortController and AbortSignal (and http's signal option), TextDecoder and
// TextEncoder (UTF-8, as the WHATWG Encoding standard decodes it). Each case
// prints one "W <case>: <result>" line for tests/spec_webapis.ae.
const say = (k: string, v: string) => print(`W ${k}: ${v}`);
const hex = (s: string) => Array.from({ length: s.length }, (_, i) => s.charCodeAt(i).toString(16)).join(" ");
const bytes = (u: Uint8Array) => Array.from(u, (b) => b.toString(16).padStart(2, "0")).join(" ");
const tryIt = (f: () => string) => { try { return f(); } catch (e: any) { return `threw ${e && e.name}`; } };

// --- TextDecoder ---
const dec = (b: number[], o?: any) => hex(new TextDecoder("utf-8", o).decode(new Uint8Array(b)));
say("dec ascii", dec([0x68, 0x69]));
say("dec two", dec([0xc3, 0xa9]));
say("dec astral", dec([0xf0, 0x9f, 0x98, 0x80]));
say("dec bom", dec([0xef, 0xbb, 0xbf, 0x61]));
say("dec bom kept", dec([0xef, 0xbb, 0xbf, 0x61], { ignoreBOM: true }));
say("dec overlong2", dec([0xc0, 0xaf]));
say("dec overlong3", dec([0xe0, 0x80, 0xaf]));
say("dec surrogate", dec([0xed, 0xa0, 0x80]));
say("dec past max", dec([0xf4, 0x90, 0x80, 0x80]));
say("dec cut end", dec([0xe2, 0x82]));
say("dec cut mid", dec([0xe2, 0x82, 0x41]));
say("dec lone", dec([0x80, 0x41]));
say("dec ff", dec([0xff]));
say("dec fatal", tryIt(() => dec([0xff], { fatal: true })));
say("dec fatal ok", tryIt(() => dec([0xc3, 0xa9], { fatal: true })));
{
  const d = new TextDecoder();
  const a = d.decode(new Uint8Array([0xe2, 0x82]), { stream: true });
  const b = d.decode(new Uint8Array([0xac]), { stream: true });
  const c = d.decode();
  say("dec stream", `[${hex(a)}] [${hex(b)}] [${hex(c)}]`);
  const e = new TextDecoder();
  e.decode(new Uint8Array([0xf0, 0x9f]), { stream: true });
  say("dec stream cut", hex(e.decode()));
}
{
  const buf = new Uint8Array([0x7a, 0x61, 0x62, 0x63, 0x7a]);
  const td = new TextDecoder();
  say("dec views", [td.decode(buf.buffer), td.decode(buf.subarray(1, 4)), td.decode(new DataView(buf.buffer, 1, 2))].join(","));
  say("dec empty", `[${td.decode()}][${td.decode(undefined)}]`);
}
say("dec labels", [new TextDecoder().encoding, new TextDecoder("utf8").encoding, new TextDecoder(" UTF-8 ").encoding,
  tryIt(() => new TextDecoder("latin1").encoding)].join(","));
say("dec flags", `${new TextDecoder().fatal} ${new TextDecoder().ignoreBOM} ${new TextDecoder("utf-8", { fatal: true }).fatal}`);
say("dec not bytes", tryIt(() => new TextDecoder().decode("abc" as any)));

// --- TextEncoder ---
const te = new TextEncoder();
say("enc", `${te.encoding} ${bytes(te.encode("aé€😀"))}`);
say("enc lone", bytes(te.encode("x\ud800y")));
say("enc empty", `${te.encode().length} ${te.encode("") instanceof Uint8Array}`);
{
  const into = new Uint8Array(3);
  const r = te.encodeInto("a€", into);
  const into2 = new Uint8Array(8);
  const r2 = te.encodeInto("😀b", into2);
  say("enc into", `${r.read} ${r.written} ${bytes(into)}; ${r2.read} ${r2.written}`);
}
{
  const s = "plain, é, €, 😀, \u0000, ￿";
  say("round trip", String(new TextDecoder().decode(te.encode(s)) === s));
}

// --- AbortController and AbortSignal ---
{
  const c = new AbortController();
  const seen: string[] = [];
  c.signal.onabort = (e: any) => seen.push(`on ${e.type}`);
  c.signal.addEventListener("abort", (e: any) => seen.push(`listener ${e.target === c.signal}`));
  const gone = () => seen.push("removed one ran");
  c.signal.addEventListener("abort", gone);
  c.signal.removeEventListener("abort", gone);
  c.signal.addEventListener("abort", { handleEvent: () => seen.push("object") } as any, { once: true });
  const before = c.signal.aborted;
  c.abort();
  c.abort();
  say("abort", `${before} ${c.signal.aborted} ${c.signal.reason.name} ${c.signal.reason instanceof DOMException} ${seen.join(", ")}`);
  say("abort throws", tryIt(() => { c.signal.throwIfAborted(); return "no"; }));
}
{
  const c = new AbortController();
  c.abort("why");
  say("abort reason", `${c.signal.reason} ${tryIt(() => { c.signal.throwIfAborted(); return "no"; })}`);
  say("not aborted throws", tryIt(() => { new AbortController().signal.throwIfAborted(); return "no"; }));
}
say("signal ctor", tryIt(() => { new (AbortSignal as any)(); return "made"; }));
say("signal abort", `${AbortSignal.abort().aborted} ${AbortSignal.abort().reason.name} ${AbortSignal.abort(7).reason}`);
{
  const a = new AbortController(), b = new AbortController();
  const any = AbortSignal.any([a.signal, b.signal]);
  let fired = 0;
  any.addEventListener("abort", () => fired++);
  b.abort("b went");
  a.abort("a went");
  say("any", `${any.aborted} ${any.reason} ${fired}`);
  say("any already", `${AbortSignal.any([new AbortController().signal, AbortSignal.abort("first")]).reason}`);
  say("any none", `${AbortSignal.any([]).aborted}`);
}
{
  const t0 = Date.now();
  const s = AbortSignal.timeout(80);
  s.addEventListener("abort", () => say("timeout", `${s.aborted} ${s.reason.name} ${Date.now() - t0 >= 70}`));
  say("timeout before", String(s.aborted));
}

// --- http, with a signal ---
{
  const c = new AbortController();
  c.abort();
  http.get("/api/hits?k=pre", (res: sae.HttpResponse) => {
    say("http before", `${res.ok} ${res.status} ${res.error}`);
    http.get("/api/hits?k=pre&count=1", (r2: sae.HttpResponse) => say("http before sent", r2.text));
  }, { signal: c.signal });
}
{
  const c = new AbortController();
  let calls = 0;
  const t0 = Date.now();
  http.request({ url: "/api/slow?ms=3000&n=mid", signal: c.signal }, (res: sae.HttpResponse) => {
    calls++;
    say("http mid", `${res.ok} ${res.status} ${res.error} ${Date.now() - t0 < 2000}`);
    setTimeout(() => say("http mid calls", String(calls)), 3500);
  });
  setTimeout(() => c.abort("enough"), 100);
}
{
  const c = new AbortController();
  http.fetch("/api/slow?ms=3000&n=fetch", { signal: c.signal }).then((res: sae.HttpResponse) => say("http fetch", `${res.ok} ${res.error}`));
  setTimeout(() => c.abort(), 50);
  http.get("/api/echo?msg=after", (res: sae.HttpResponse) => say("http unaborted", res.text), { signal: new AbortController().signal });
}
// Aborted requests leave the page's in-flight cap (8) at once, though they
// still run on their threads: once the requests above are answered, ten slow
// ones started and aborted, then eight more are let through.
setTimeout(() => {
  for (let i = 0; i < 10; i++) {
    const c = new AbortController();
    http.get(`/api/slow?ms=2000&n=cap${i}`, () => {}, { signal: c.signal });
    c.abort();
  }
  let n = 0;
  try { for (let i = 0; i < 8; i++) { http.get(`/api/echo?msg=${i}`, () => {}); n++; } } catch (e: any) { /* the cap */ }
  say("http cap", String(n));
}, 4000);
ui.text("webapis: ready");
