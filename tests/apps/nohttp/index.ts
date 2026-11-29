"seeks outgoing-http, reduced functionality without";
// A test app for spec_app_nohttp: app.json has no capabilities.http, so no
// network at all. The page can do without it, so it loads; http is there (an
// app's pages have no web origin of their own to reach), and every request
// is refused, with the reason.
const { text, btn, set_text } = ui;
text(`No http app: http is ${typeof http}`);
const tried = text("network: (not tried)");
btn("Try network", () => http.get("http://127.0.0.1:8091/api/echo?msg=x", (res: { ok: boolean; error: string }) =>
  set_text(tried, res.ok ? "network: ESCAPED" : `network: refused (${res.error})`)));
btn("Next page", () => browserContext.changePage("/second"));
btn("Needs network", () => browserContext.changePage("/needs"));
btn("Leave", () => browserContext.changePage("http://127.0.0.1:8091/"));
