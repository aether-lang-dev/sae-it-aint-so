// sae's prelude: the reactive surface a page sees (state, computed, bind,
// bind_enabled, bind_hidden, each, batch, the bind`...` template) and the
// vg helpers that are JavaScript all the way down (vg.animate, vg.items,
// vg.view_box over a state). Evaluated into every page's runtime by
// api_register_ (src/sae_host.ae, "wave1/aevg"), over the host primitives
// ui._cell/_cell_get/_cell_set/_computed/_batch/_bind/_widget_kind/
// _remove_child and the vg verbs. Embedded as src/sae_prelude.c by
// tools/embed-prelude.sh; tests/check_prelude.sh keeps the two in step.
//
// A State wraps one aether-ui cell: a number, string or boolean cell holds
// the value itself (so bind() is aether-ui's own bind_text/bind_value, and
// ui_set(s.h, v) on the raw handle still reaches every binding); any other
// value (an array, an object, null) lives here and the cell is a version
// counter, bumped on every set, so observers and each() still fire.
"use strict";
(function () {
  const ui_ = ui, vg_ = vg;
  const kindOf = (v) => (typeof v === "number" ? "f" : typeof v === "string" ? "s" : typeof v === "boolean" ? "b" : "v");
  let inBatch = 0, vgDirty = false;
  const vgRefresh = () => { if (inBatch > 0) { vgDirty = true; return; } vgDirty = false; vg_.refresh(); };

  class State {
    constructor(v) {
      this.kind = kindOf(v);
      this.h = ui_._cell(this.kind === "v" ? "i" : this.kind, this.kind === "v" ? 0 : v);
      this.val = v;
      this.ver = 0;
    }
    get value() { return this.kind === "v" ? this.val : ui_._cell_get(this.kind, this.h); }
    set value(v) { this.set(v); }
    get() { return this.value; }
    set(v) {
      if (this.kind === "v") { this.val = v; ui_._cell_set("i", this.h, ++this.ver); }
      else if (kindOf(v) !== this.kind) throw new TypeError(`state: a ${this.kind === "f" ? "number" : this.kind === "s" ? "string" : "boolean"} state cannot hold a ${typeof v}`);
      else ui_._cell_set(this.kind, this.h, v);
      vgRefresh();
      return v;
    }
    update(fn) { return this.set(fn(this.value)); }
    subscribe(fn) { observe(() => fn(this.value), [this]); return this; }
    toString() { return String(this.value); }
  }
  const isState = (s) => s instanceof State;
  const cellOf = (s) => (isState(s) ? s.h : typeof s === "number" ? s : 0);

  // observe(fn, states): fn now, and whenever any of the states changes
  // (once per batch per pair of inputs: aether-ui's observer watches two).
  const observe = (fn, states) => {
    const hs = states.map(cellOf).filter((h) => h > 0);
    if (hs.length === 0) { fn(); return; }
    let first = true;
    const run = () => { if (first) { first = false; fn(); } else fn(); };
    for (let i = 0; i < hs.length; i += 2) {
      const a = hs[i], b = i + 1 < hs.length ? hs[i + 1] : 0;
      if (i === 0) ui_._computed(run, a, b);
      else ui_._computed(() => { if (!first) fn(); }, a, b);
    }
  };

  const state = (v) => new State(v);
  // computed(...states, fn): the function last, so it can be a trailing
  // block: computed(a, b) { return a.value + b.value }
  const computed = (...args) => {
    const fn = args.pop();
    const states = args;
    if (typeof fn !== "function") throw new TypeError("computed(...states, fn): fn must be a function");
    const s = new State(fn());
    let seeded = false;
    observe(() => { if (seeded) s.set(fn()); seeded = true; }, states);
    return s;
  };

  // ui.textarea(placeholder, onChange?): a multi-line field, remembered so
  // bind() binds it both ways (backends disagree on which widget is it).
  const textareas = new Set();
  const textarea = (...args) => {
    const h = ui_._textarea(...args);
    textareas.add(h);
    return h;
  };

  // bind(widget, state): the widget's text follows the state; a text field
  // and a string state are bound both ways. bind`...` is the tagged template.
  const bind = (widget, s) => {
    const h = cellOf(s);
    if (h === 0) throw new TypeError("bind(widget, state): state is not a state");
    const two = isState(s) && s.kind === "s" && (textareas.has(widget) || ui_._widget_kind(widget) === "textfield");
    ui_._bind(two ? "value" : "text", widget, h, 0);
    return widget;
  };
  const bindTemplate = (strings, values) => {
    const label = ui_.text("");
    const render = () => strings.reduce((acc, str, i) => acc + str + (i < values.length ? String(isState(values[i]) ? values[i].value : values[i]) : ""), "");
    const d = new State(render());
    observe(() => d.set(render()), values.filter(isState));
    ui_._bind("text", label, d.h, 0);
    return label;
  };
  const bindAny = function (first, ...rest) {
    if (Array.isArray(first) && Object.prototype.hasOwnProperty.call(first, "raw")) return bindTemplate(first, rest);
    return bind(first, rest[0]);
  };
  const bind_enabled = (widget, s, invert) => { ui_._bind("enabled", widget, cellOf(s), invert ? 1 : 0); return widget; };
  const bind_hidden = (widget, s, invert) => { ui_._bind("hidden", widget, cellOf(s), invert ? 1 : 0); return widget; };

  const batch = (fn) => {
    inBatch++;
    let r;
    try { r = ui_._batch(fn); } finally { inBatch--; }
    if (inBatch === 0 && vgDirty) vgRefresh();
    return r;
  };

  // each(list_state, key, render): a column of rows, one per item, keyed:
  // a row whose key stays is kept (re-rendered only if its item is another
  // object or its index moved), a row whose key goes is removed, new keys at the end are
  // appended; a reorder or an insertion in the middle rebuilds the column.
  // Inside an hstack it is a row of columns instead (a sheet's tabs). The
  // container is what each returns: ui.reorderable(each(...), cb) lets the
  // rows be dragged among themselves, cb's indexes being the list's.
  const each = (list, key, render) => {
    const keyOf = typeof key === "function" ? key : (it) => it[key];
    const across = ui_._widget_kind(ui_._top()) === "hstack";
    const container = across ? ui_.hstack(0, () => {}) : ui_.vstack(0, () => {});
    let rows = [];   // [{key, item, h}]
    const build = (item, i) => ui_.vstack(0, () => render(item, i));
    const apply = () => {
      const items = list.value || [];
      const keys = items.map(keyOf);
      const old = new Map(rows.map((r) => [r.key, r]));
      const kept = keys.filter((k) => old.has(k));
      const keptOld = rows.filter((r) => keys.includes(r.key)).map((r) => r.key);
      const incremental = kept.every((k, i) => k === keptOld[i]) && keys.slice(kept.length).every((k) => !old.has(k)) && keys.slice(0, kept.length).every((k) => old.has(k));
      if (!incremental) {
        ui_.clear(container);
        rows = [];
        ui_.into(container, () => { items.forEach((item, i) => rows.push({ key: keys[i], item, i, h: build(item, i) })); });
        return;
      }
      for (const r of rows) if (!old.has(r.key) || !keys.includes(r.key)) ui_._remove_child(container, r.h);
      const next = [];
      items.forEach((item, i) => {
        const r = old.get(keys[i]);
        if (r) {
          if (r.item !== item || r.i !== i) { ui_.clear(r.h); ui_.into(r.h, () => render(item, i)); r.item = item; r.i = i; }
          next.push(r);
        } else {
          ui_.into(container, () => next.push({ key: keys[i], item, i, h: build(item, i) }));
        }
      });
      rows = next;
    };
    observe(apply, [list]);
    return container;
  };

  Object.assign(globalThis, { state, computed, bind: bindAny, bind_enabled, bind_hidden, each, batch });
  Object.assign(ui_, { state, computed, bind: bindAny, bind_enabled, bind_hidden, each, batch, textarea });

  // --- vg over the frame clock ---
  const easings = {
    linear: (t) => t,
    ease_in: (t) => t * t,
    ease_out: (t) => 1 - (1 - t) * (1 - t),
    ease_in_out: (t) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t)),
  };
  const parseColor = (c) => {
    c = String(c || "").trim();
    let m;
    if ((m = /^#([0-9a-f]{3})$/i.exec(c))) return [...m[1]].map((x) => parseInt(x + x, 16));
    if ((m = /^#([0-9a-f]{6})$/i.exec(c))) return [1, 3, 5].map((i) => parseInt(m[1].slice(i, i + 2), 16));
    if ((m = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i.exec(c))) return [+m[1], +m[2], +m[3]];
    return null;
  };
  const lerpColor = (a, b, t) => "rgb(" + a.map((x, i) => Math.round(x + (b[i] - x) * t)).join(",") + ")";
  const tweens = new Set();
  let ticking = false;
  const tick = () => {
    const now = performance.now();
    for (const tw of tweens) {
      const t = Math.min(1, (now - tw.start) / tw.ms);
      tw.apply(tw.ease(t));
      if (t >= 1) { tweens.delete(tw); tw.finish(); }
    }
    if (tweens.size > 0) requestAnimationFrame(tick); else ticking = false;
  };
  const startTween = (tw) => {
    tweens.add(tw);
    if (!ticking) { ticking = true; requestAnimationFrame(tick); }
  };
  // vg.animate(target, { to, ms, easing, from }, done?): target is a shape
  // or group handle (to: { fill, opacity, transform via rotate/scale/
  // translate, cx, cy, r, x, y, w, h, x1, y1, x2, y2 }) or a numeric
  // state (to: a number). Returns { cancel(), done: Promise }.
  vg_.animate = (target, opts, done) => {
    const ms = opts.ms ?? 300;
    const ease = typeof opts.easing === "function" ? opts.easing : easings[opts.easing || "ease_out"] || easings.ease_out;
    let resolve;
    const promise = new Promise((r) => { resolve = r; });
    let apply, finish = () => { if (done) done(); resolve(); };
    if (isState(target)) {
      const from = opts.from ?? target.value, to = opts.to;
      apply = (t) => target.set(from + (to - from) * t);
    } else {
      const cur = vg_.get(target), from = Object.assign({}, cur, opts.from || {}), to = opts.to || {};
      const fc = parseColor(from.fill), tc = parseColor(to.fill);
      const tf = { rotate: 0, scale: 1, tx: 0, ty: 0, ...(opts.from_transform || {}) };
      apply = (t) => {
        const o = {};
        for (const k of Object.keys(to)) {
          if (k === "fill") { if (fc && tc) o.fill = lerpColor(fc, tc, t); else if (t >= 1) o.fill = to.fill; }
          else if (k === "rotate" || k === "scale" || k === "translate") { /* below */ }
          else if (typeof to[k] === "number" && typeof from[k] === "number") o[k] = from[k] + (to[k] - from[k]) * t;
          else if (t >= 1) o[k] = to[k];
        }
        if ("rotate" in to || "scale" in to || "translate" in to) {
          const r = "rotate" in to ? tf.rotate + (to.rotate - tf.rotate) * t : tf.rotate;
          const s = "scale" in to ? tf.scale + (to.scale - tf.scale) * t : tf.scale;
          const [tx0, ty0] = [tf.tx, tf.ty], [tx1, ty1] = to.translate || [tx0, ty0];
          const tx = tx0 + (tx1 - tx0) * t, ty = ty0 + (ty1 - ty0) * t;
          const c = opts.center || [0, 0];
          o.transform = (opts.base ? opts.base + " " : "") + `translate(${tx} ${ty}) rotate(${r} ${c[0]} ${c[1]}) translate(${c[0]} ${c[1]}) scale(${s}) translate(${-c[0]} ${-c[1]})`;
        }
        vg_.set(target, o);
      };
    }
    const tw = { start: performance.now(), ms, ease, apply, finish };
    startTween(tw);
    return { cancel() { tweens.delete(tw); }, done: promise };
  };

  // vg.items(list_state, key, render, update?): a data join into the open
  // group: render(item, i) draws an item's shapes (returning the handle of
  // the one to keep); update(item, h) refreshes a kept one; a gone key's
  // shape is removed. New keys draw after the kept ones.
  vg_.items = (list, key, render, update) => {
    const keyOf = typeof key === "function" ? key : (it) => it[key];
    const group = vg_.g(() => {});
    let rows = new Map();
    const apply = () => {
      const items = list.value || [];
      const keys = items.map(keyOf);
      for (const [k, r] of rows) if (!keys.includes(k)) { vg_.remove(r.h); rows.delete(k); }
      vg_.into(group, () => {
        items.forEach((item, i) => {
          const r = rows.get(keys[i]);
          if (r) { if (update) update(item, r.h, i); r.item = item; }
          else rows.set(keys[i], { item, h: render(item, i) });
        });
      });
    };
    observe(apply, [list]);
    return group;
  };

  // vg.view_box(state | fn): the scene's viewBox follows it.
  const viewBox = vg_.view_box;
  vg_.view_box = (s) => viewBox(isState(s) ? () => s.value : s);
  vg_.easings = easings;
})();

// The web's small standard objects, on every page with no seek:
// AbortController and AbortSignal (http takes a signal: see HTTP_REQ_JS in
// src/sae_host.ae), and UTF-8 TextDecoder and TextEncoder, as the WHATWG
// Encoding standard decodes and encodes (docs/page-services.md). JavaScript
// all the way down, each page's own: nothing here is shared between pages.
(function () {
  const setTimeout_ = globalThis.setTimeout;
  const abortError = () => new DOMException("signal is aborted without reason", "AbortError");
  const timeoutError = () => new DOMException("signal timed out", "TimeoutError");
  const making = Symbol("sae.abortsignal");
  const own = new WeakMap(); // signal -> { aborted, reason, listeners, onabort }

  const stateOf = (s) => {
    const st = own.get(s);
    if (!st) throw new TypeError("not an AbortSignal");
    return st;
  };
  const sameListener = (a, fn, capture) => a.fn === fn && a.capture === capture;
  const captureOf = (o) => (typeof o === "boolean" ? o : !!(o && o.capture));

  // Abort signal s with reason: once, its listeners in the order they were
  // added (onabort where it was first set), an exception in one reported and
  // not stopping the others.
  const signalAbort = (s, reason) => {
    const st = stateOf(s);
    if (st.aborted) return;
    st.aborted = true;
    st.reason = reason === undefined ? abortError() : reason;
    const ev = { type: "abort", target: s, currentTarget: s, isTrusted: true, defaultPrevented: false, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} };
    for (const l of st.listeners.slice()) {
      if (l.removed) continue;
      if (l.once) { l.removed = true; st.listeners.splice(st.listeners.indexOf(l), 1); }
      try {
        if (l.handler) { if (typeof st.onabort === "function") st.onabort.call(s, ev); }
        else if (typeof l.fn === "function") l.fn.call(s, ev);
        else if (l.fn && typeof l.fn.handleEvent === "function") l.fn.handleEvent(ev);
      } catch (e) {
        print(`sae: an abort listener threw: ${e && e.stack ? e.stack : e}`);
      }
    }
    for (const d of st.dependents) signalAbort(d, st.reason);
    st.dependents = [];
  };

  class AbortSignal {
    constructor() {
      if (arguments[0] !== making) throw new TypeError("Illegal constructor: AbortSignal is made by an AbortController, AbortSignal.abort, AbortSignal.timeout or AbortSignal.any");
      own.set(this, { aborted: false, reason: undefined, listeners: [], onabort: null, dependents: [] });
    }
    get aborted() { return stateOf(this).aborted; }
    get reason() { return stateOf(this).reason; }
    get onabort() { return stateOf(this).onabort; }
    set onabort(fn) {
      const st = stateOf(this);
      const had = st.listeners.some((l) => l.handler);
      st.onabort = typeof fn === "function" ? fn : null;
      if (st.onabort && !had) st.listeners.push({ handler: true });
      if (!st.onabort) st.listeners = st.listeners.filter((l) => !l.handler);
    }
    throwIfAborted() {
      const st = stateOf(this);
      if (st.aborted) throw st.reason;
    }
    addEventListener(type, fn, options) {
      const st = stateOf(this);
      if (type !== "abort" || fn === null || fn === undefined) return;
      const capture = captureOf(options);
      if (st.listeners.some((l) => !l.handler && sameListener(l, fn, capture))) return;
      const once = !!(options && typeof options === "object" && options.once);
      const l = { fn, capture, once };
      const sig = options && typeof options === "object" ? options.signal : undefined;
      if (sig instanceof AbortSignal) {
        if (sig.aborted) return;
        sig.addEventListener("abort", () => this.removeEventListener(type, fn, options), { once: true });
      }
      st.listeners.push(l);
    }
    removeEventListener(type, fn, options) {
      const st = stateOf(this);
      if (type !== "abort") return;
      const capture = captureOf(options);
      const i = st.listeners.findIndex((l) => !l.handler && sameListener(l, fn, capture));
      if (i >= 0) { st.listeners[i].removed = true; st.listeners.splice(i, 1); }
    }
    dispatchEvent(ev) {
      const st = stateOf(this);
      if (!ev || ev.type !== "abort") return true;
      for (const l of st.listeners.slice()) {
        if (l.handler) { if (typeof st.onabort === "function") st.onabort.call(this, ev); }
        else if (typeof l.fn === "function") l.fn.call(this, ev);
        else if (l.fn && typeof l.fn.handleEvent === "function") l.fn.handleEvent(ev);
      }
      return true;
    }
    static abort(reason) {
      const s = new AbortSignal(making);
      signalAbort(s, reason);
      return s;
    }
    static timeout(ms) {
      const n = Number(ms);
      if (!(n >= 0) || n === Infinity) throw new TypeError("AbortSignal.timeout(ms): ms must be a finite number, 0 or more");
      const s = new AbortSignal(making);
      setTimeout_(() => signalAbort(s, timeoutError()), n);
      return s;
    }
    static any(signals) {
      const s = new AbortSignal(making);
      const list = Array.from(signals);
      for (const x of list) {
        if (!(x instanceof AbortSignal)) throw new TypeError("AbortSignal.any: each item must be an AbortSignal");
        if (x.aborted) { signalAbort(s, x.reason); return s; }
      }
      for (const x of list) stateOf(x).dependents.push(s);
      return s;
    }
    get [Symbol.toStringTag]() { return "AbortSignal"; }
  }

  class AbortController {
    #signal = new AbortSignal(making);
    get signal() { return this.#signal; }
    abort(reason) { signalAbort(this.#signal, reason); }
    get [Symbol.toStringTag]() { return "AbortController"; }
  }

  // --- UTF-8 ---
  const UTF8_LABELS = ["unicode-1-1-utf-8", "unicode11utf8", "unicode20utf8", "utf-8", "utf8", "x-unicode20utf8"];
  const bytesOf = (input, what) => {
    if (input === undefined) return new Uint8Array(0);
    if (input instanceof ArrayBuffer || (typeof SharedArrayBuffer !== "undefined" && input instanceof SharedArrayBuffer)) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    throw new TypeError(`${what}: the input must be an ArrayBuffer or a view of one`);
  };

  class TextDecoder {
    #fatal; #ignoreBOM; #need = 0; #seen = 0; #cp = 0; #lower = 0x80; #upper = 0xbf; #bomDone = false; #streaming = false;
    constructor(label = "utf-8", options = {}) {
      const l = String(label).trim().toLowerCase();
      if (!UTF8_LABELS.includes(l)) throw new RangeError(`TextDecoder: sae decodes only UTF-8, not "${label}"`);
      const o = options === undefined || options === null ? {} : options;
      this.#fatal = !!o.fatal;
      this.#ignoreBOM = !!o.ignoreBOM;
    }
    get encoding() { return "utf-8"; }
    get fatal() { return this.#fatal; }
    get ignoreBOM() { return this.#ignoreBOM; }
    decode(input, options) {
      const b = bytesOf(input, "TextDecoder.decode");
      const stream = !!(options && options.stream);
      if (!this.#streaming) { this.#need = 0; this.#seen = 0; this.#cp = 0; this.#lower = 0x80; this.#upper = 0xbf; this.#bomDone = false; }
      this.#streaming = stream;
      const out = [];
      let chunk = "";
      const put = (cp) => {
        if (cp === 0xfeff && !this.#bomDone && !this.#ignoreBOM) { this.#bomDone = true; return; }
        this.#bomDone = true;
        out.push(cp);
        if (out.length >= 4096) { chunk += String.fromCodePoint.apply(null, out); out.length = 0; }
      };
      const bad = () => {
        if (this.#fatal) { this.#need = 0; this.#seen = 0; this.#streaming = false; throw new TypeError("TextDecoder: the input is not valid UTF-8"); }
        put(0xfffd);
      };
      for (let i = 0; i < b.length; i++) {
        const x = b[i];
        if (this.#need === 0) {
          if (x <= 0x7f) put(x);
          else if (x >= 0xc2 && x <= 0xdf) { this.#need = 1; this.#cp = x & 0x1f; }
          else if (x >= 0xe0 && x <= 0xef) {
            if (x === 0xe0) this.#lower = 0xa0;
            if (x === 0xed) this.#upper = 0x9f;
            this.#need = 2; this.#cp = x & 0xf;
          } else if (x >= 0xf0 && x <= 0xf4) {
            if (x === 0xf0) this.#lower = 0x90;
            if (x === 0xf4) this.#upper = 0x8f;
            this.#need = 3; this.#cp = x & 0x7;
          } else bad();
          continue;
        }
        if (x < this.#lower || x > this.#upper) {
          // The sequence so far is one error; this byte starts afresh.
          this.#need = 0; this.#seen = 0; this.#cp = 0; this.#lower = 0x80; this.#upper = 0xbf;
          bad();
          i--;
          continue;
        }
        this.#lower = 0x80; this.#upper = 0xbf;
        this.#cp = (this.#cp << 6) | (x & 0x3f);
        this.#seen++;
        if (this.#seen === this.#need) {
          const cp = this.#cp;
          this.#need = 0; this.#seen = 0; this.#cp = 0;
          put(cp);
        }
      }
      if (!stream && this.#need !== 0) {
        this.#need = 0; this.#seen = 0; this.#cp = 0; this.#lower = 0x80; this.#upper = 0xbf;
        bad();
      }
      if (!stream) this.#bomDone = false;
      return chunk + (out.length ? String.fromCodePoint.apply(null, out) : "");
    }
    get [Symbol.toStringTag]() { return "TextDecoder"; }
  }

  // The UTF-8 of s's code points, a lone surrogate as U+FFFD: [bytes, the
  // UTF-16 code units each code point took] per code point, to `put`, until
  // put says stop.
  const eachUtf8 = (s, put) => {
    for (let i = 0; i < s.length; i++) {
      let c = s.charCodeAt(i), units = 1;
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
        const d = s.charCodeAt(i + 1);
        if (d >= 0xdc00 && d <= 0xdfff) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); units = 2; }
      }
      if (c >= 0xd800 && c <= 0xdfff) c = 0xfffd;
      let enc;
      if (c < 0x80) enc = [c];
      else if (c < 0x800) enc = [0xc0 | (c >> 6), 0x80 | (c & 63)];
      else if (c < 0x10000) enc = [0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)];
      else enc = [0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)];
      if (put(enc, units) === false) return;
      i += units - 1;
    }
  };

  class TextEncoder {
    get encoding() { return "utf-8"; }
    encode(input = "") {
      const s = String(input);
      const out = [];
      eachUtf8(s, (enc) => { for (const x of enc) out.push(x); });
      return new Uint8Array(out);
    }
    encodeInto(source, destination) {
      if (!(destination instanceof Uint8Array)) throw new TypeError("TextEncoder.encodeInto: the destination must be a Uint8Array");
      const s = String(source);
      let read = 0, written = 0;
      eachUtf8(s, (enc, units) => {
        if (written + enc.length > destination.length) return false;
        for (const x of enc) destination[written++] = x;
        read += units;
        return true;
      });
      return { read, written };
    }
    get [Symbol.toStringTag]() { return "TextEncoder"; }
  }

  Object.assign(globalThis, { AbortController, AbortSignal, TextDecoder, TextEncoder });
})();
