"partition ..";
// One directory down, claiming the one above: /partition/notes/, the same
// partition as ../notes.ts's ".", so the same storage.
const { text } = ui;
text(`settings sees: ${storage.get("who") ?? "(none)"}`);
