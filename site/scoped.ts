"seeks outgoing-http GET http://localhost:8091/api/cors";
"seeks outgoing-http GET http://localhost:8091/api/redirect";
// Scoped seeks: past its own origin this page may make exactly the requests
// its first lines name, method and path, and nothing else (here the page
// server under its other name, which consents with Sae-Allow-Origin). Its
// own origin needs no seek and is never held to the scopes. A redirect is
// held to the same scopes at every hop. docs/app-capabilities.md.
const { text, btn, set_text } = ui;

interface Res { ok: boolean; status: number; text: string; error: string }

const FAR = "http://localhost:8091";
text("Scoped requests");
const out = text("scoped: (none)");
const show = (label: string) => (res: Res) =>
  set_text(out, `${label}: ${res.ok ? `ok ${res.status}` : `refused (${res.error})`}`);

btn("Own origin GET", () => http.get("/api/headers", show("own origin GET")));
btn("Own origin PUT", () => http.request({ method: "PUT", url: "/api/headers" }, show("own origin PUT")));
btn("Sought GET", () => http.get(`${FAR}/api/cors?allow=*`, show("sought GET")));
btn("Unsought path", () => http.get(`${FAR}/api/json`, show("unsought path")));
btn("Unsought method", () => http.request({ method: "PUT", url: `${FAR}/api/cors` }, show("unsought method")));
btn("Redirect within", () => http.get(`${FAR}/api/redirect?to=${FAR}/api/cors?allow=*`, show("redirect within")));
btn("Redirect beyond", () => http.get(`${FAR}/api/redirect?to=${FAR}/api/json`, show("redirect beyond")));
btn("Home", () => browserContext.changePage("/"));
