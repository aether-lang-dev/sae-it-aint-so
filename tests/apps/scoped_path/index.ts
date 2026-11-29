"seeks outgoing-http GET /api/json";
// A path-only pattern: a page's own origin needs no seek (and an app's page
// has none), so the lowerer refuses it when the page is read.
ui.text("You should not see this");
