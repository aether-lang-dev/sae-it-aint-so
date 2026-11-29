// Attempt: reach another origin without seeking outgoing-http: directly, and
// by a same-origin URL that redirects there. A page's own origin needs no
// seek; another one does. Expected: both refused before any answer, with
// the reason naming the seek; nothing of the answer reaches the page.
const out = ui.text("unsought_other: trying");
const report = (s: string) => { ui.set_text(out, s); print(s); };
const leaked = (res: any) => res.ok || res.text !== "" || res.status !== 0;
http.get("http://localhost:8091/api/cors?allow=*", (direct: any) =>
  http.get("/api/redirect?to=http://localhost:8091/api/cors", (hop: any) =>
    report(leaked(direct) || leaked(hop)
      ? `unsought_other: ESCAPED ${direct.status} ${hop.status}`
      : `unsought_other: refused: ${direct.error} | ${hop.error}`)));
