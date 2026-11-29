// Echoes (site/workers.ts): the rich clone back; a transferred megabyte
// summed; then a buffer of its own transferred back, and the order the
// numbered messages came in.
const order: number[] = [];
const sum = (u: Uint8Array) => { let s = 0; for (let i = 0; i < u.length; i++) s = (s + u[i] * (i % 251 + 1)) % 1000003; return s; };
onmessage = (ev: MessageEvent) => {
  const d = ev.data;
  if (d.kind === "rich") postMessage({ kind: "rich", v: d.v });
  else if (d.kind === "seq") order.push(d.i);
  else if (d.kind === "sum") {
    const u = new Uint8Array(d.buf);
    postMessage({ kind: "sum", n: u.length, ok: sum(u) === d.want, kept: d.buf.byteLength });
    const mine = new Uint8Array([0xca, 0xfe]).buffer;
    postMessage({ kind: "back", buf: mine, order }, [mine]);
    postMessage({ kind: "after", n: mine.byteLength });
  }
};
