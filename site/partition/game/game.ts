// No partition: the origin's storage, which /partition/notes/ is not.
const { text, btn } = ui;
text(`game sees: ${storage.get("who") ?? "(none)"}`);
btn("Keep game", () => { storage.set("who", "game"); text("kept game"); });
