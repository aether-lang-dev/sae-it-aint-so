"partition .";
// A page that keeps its state to its own directory, /partition/notes/:
// tests/spec_partition.ae. The pages beside and below it that claim the same
// directory share it; the rest of the origin does not see it.
const { text, btn } = ui;
text(`notes sees: ${storage.get("who") ?? "(none)"}`);
btn("Keep notes", () => { storage.set("who", "notes"); text("kept notes"); });
