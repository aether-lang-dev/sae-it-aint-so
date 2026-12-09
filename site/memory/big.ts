"memory 96";
// A page that asks for more memory than a web page's 32 MB (a "memory"
// line): tests/spec_memory.ae. It needs about 48 MB: until its origin is
// granted the 96 it asks for, its script is ended at the heap's limit and
// the last line never shows.
const { text } = ui;
text("a big page");
const blocks: Uint8Array[] = [];
for (let i = 0; i < 48; i++) blocks.push(new Uint8Array(1048576).fill(i));
text(`held ${blocks.length} MB`);
