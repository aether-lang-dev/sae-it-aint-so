// Echoes (site/workers.ts): the rich clone back; a transferred megabyte
// checked byte for byte against its pattern ((i * 7) & 255); then a buffer of its own transferred back, and the order the
// numbered messages came in.
const order: number[] = [];
// The first byte that is not the pattern's, or -1.
const firstBad = (u: Uint8Array) => { for (let i = 0; i < u.length; i++) if (u[i] !== ((i * 7) & 255)) return i; return -1; };
onmessage = (ev: MessageEvent) => {
  const d = ev.data;
  if (d.kind === "rich") postMessage({ kind: "rich", v: d.v });
  else if (d.kind === "seq") order.push(d.i);
  else if (d.kind === "sum") {
    const u = new Uint8Array(d.buf);
    const bad = firstBad(u);
    postMessage({ kind: "sum", n: u.length, ok: bad < 0, bad, kept: d.buf.byteLength });
    const mine = new Uint8Array([0xca, 0xfe]).buffer;
    postMessage({ kind: "back", buf: mine, order }, [mine]);
    postMessage({ kind: "after", n: mine.byteLength });
  }
};
