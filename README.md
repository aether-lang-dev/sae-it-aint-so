# Sae it ain't so

A this-fat-UI browser. It fetches **pages** and renders them as real native
widgets or vector graphics, where a page is a small program (layout plus the logic behind it),
not markup. [Tsyne](https://github.com/tsyne/tsyne)-alike: this is [Tsyne's browser](https://github.com/tsyne/tsyne/blob/main/core/src/browser.ts) mode rebuilt on the Aether
stack, as proposed in `aether-ui/docs/design/tsyne-migrated.md`.

One native binary links three things:

- **QuickJS** ([quickjs-ng](https://github.com/quickjs-ng/quickjs)), through
  Aether's `contrib.quickjs`. Each page gets its own runtime, with a memory
  cap (32 MB) and a time limit on every entry into its JS (5 s), so a page
  that loops forever is stopped, not the browser. (sae began on mquickjs-ae,
  the Aether port of MicroQuickJS, and moved for modern JavaScript and those
  limits.)
- **aether-ui**: the native widget toolkit (AppKit here; GTK4 and Win32 are
  the same `ui` builders).
- **sae's host** (`src/sae_host.ae`): the browser window and the page API.

No Node, no bridge process, no IPC: a page's `ui.text("x")` is an
in-process call into aether-ui's `ui/module.ae` builders.

### Where sae fits

sae does not compete with the web. A general-purpose browser serves
pages from anywhere, built anyhow, for machines it knows nothing about.
sae is for settings where the whole chain is known:

- **A corporate setting.** The organisation controls its build pipelines.
  It can serve modules unbundled from its own origin, because the costs of
  not bundling are lower there. It can also know the CPUs and operating
  systems it runs on, and keep compiled binaries for each in its own store
  instead of building them on every machine.
- **A packaged app** (app mode, below), such as a game. Its build knows
  exactly where it runs, as a Tauri app's does. A team can pick TypeScript
  for such an app for good reasons.

Decisions about sae are made against these two settings, not against
the open web. For example, accelerator routes are a build of sae per app
selection, not a feature of every sae (docs/accelerator-routes.md).

## A page

Pages are written in modern TypeScript: what `tsc --erasableSyntaxOnly`
accepts, over ES2023 (classes, async/await, destructuring, `?.`, `??`, ...).
The browser erases the types in-process, keeping every line and column, and
QuickJS runs the rest as written. A page may `import` from its own origin
and from the `sae:` library (Modules, below); decorators are not supported
yet; see `lower/README.md` for the dialect.

```ts
interface Link { label: string; href: string }
const { text, btn } = ui;

const links: Link[] = [{ label: "About", href: "/about" }];
text(`You are at ${browserContext.currentUrl}`);
for (const link of links) {
  btn(link.label, () => browserContext.changePage(link.href));
}
```

Plain JavaScript is valid dialect too, and passes through unchanged.
`site/modern.ts` shows a class, an `async` click handler awaiting an http
request, destructuring, `?.` and `??` in one page.

Container builders take their block as the last argument, the way Aether's
trailing block works: `ui.vstack(4, fn)` makes the stack under the current
parent, runs `fn` with the stack as the parent, and pops it again even if
`fn` throws. A stack's or grid's spacing may be left out (`vstack(fn)`,
4 points). The dialect lets the block follow the call, as in Ruby, Groovy
and Aether, with no `() =>`: `f(a) { body }` is `f(a, () => { body })`, on
the same lines (`lower/README.md`, "Trailing blocks";
`docs/design/trailing-blocks.md`). It is the house style; both forms stay
legal, and a callback that takes parameters stays an arrow.

```ts
grid(4) {                             // four to a row, filled a row at a time
  equal_cells();                      // every key one size: a keypad
  [..."789+456-123*0C=/"].forEach(key);
}
```

The brace goes on the call's line (a `{` on the next line after a call is
refused as ambiguous). An editor's TypeScript service shows a syntax error
at each block opener but keeps completing and checking the calls inside;
`tools/tscheck.sh page.ts` desugars and type-checks a page against `sae.d.ts`.

The `ui` object (each builder returns its widget handle):

| | |
|---|---|
| containers | `vstack([spacing,] fn)`, `hstack([spacing,] fn)`, `wrap(fn)` (left to right, onto the next line when the width runs out: aether-ui's flow container), `grid(cols, [spacing,] fn)` (the block's widgets fill it row by row), `scroll(fn)`, `button(label, fn)` (the block styles the button) |
| widgets | `text(s)`, `btn(label, onPress)`, `divider()`, `spacer()`, `textfield(placeholder, block?)` (`onchange(fn(text))` in its block), `securefield(placeholder, onChange(text))` (its text not shown: a password; `get_text` reads it), `textarea(placeholder, onChange(text)?)` (several lines; `bind` binds it both ways to a string state) |
| modifiers (inside a block) | `margin(t, r, b, l)`, `bg_color(r, g, b, a)`, `onclick(fn)`, `ondrag(fn(phase, x, y))` (press at (x, y) in the widget, then moves and the release as offsets), `onchange(fn(text))` (in a textfield's block: every edit), `onsubmit(fn(text))` (in a field's block), `onfocuschange(fn(inside))` (focus came into the widget or left it; or `ui.on_focus_change(h, fn)`), `ui.set_focusable(h, on)` (let a stack or a vg scene's canvas take the keyboard focus, and so be a stop of Tab; `ui.focus(h)` gives it, on a scene too), `pointer_shape(name)` (the mouse pointer over the widget: "col-resize", "row-resize", "move", "grab", "pointer", "text", "crosshair", "not-allowed", "wait", "default"; or `ui.pointer_cursor(h, name)`), `equal_cells()` (in a grid: one width per column, one height per row, for all). `text(label, block)` and `textfield(placeholder, block)` take blocks of their own |
| reading and writing | `get_text(h)`, `set_text(h, s)`: synchronous, no `await` |
| rebuilding | `clear(h)` empties a `vstack`/`hstack`/`grid` the page made; `into(h, fn)` builds into it again |
| inputs and indicators | `toggle(label, onChange(on))`, `slider(min, max, initial, onChange(v))`, `picker(onChange(i))` + `picker_add(h, item)`, `progressbar(f)` + `set_progress(h, f)`; `get_`/`set_toggle`, `get_`/`set_slider`; `scrollbar(vertical, min, max, page, value, onChange(v))` (a windowing slider: the thumb is the window, page of max - min; the value is the window's start, min to max - page; native where the platform has one), `set_scrollbar(h, min, max, page, value)` (no onChange), `scrollbar_steps(h, step, pageStep)`, `get_scrollbar(h)`, `scrollbar_range(h)` → `[min, max, page]` |
| styles | `styles(sheet)`, `add_class(h, name)`, `style_id(h, name)`: see below |
| timers | `timer(ms, fn)` repeats, `after(ms, fn)` runs once, both return an id for `timer_cancel(id)`; `sleep(ms)` is a promise; `frame(fn)` runs `fn(timestamp)` on the next display frame, `frame_cancel(id)`; see Timers below |
| showing | `set_visible(h, on)`: hide a view and keep it (and its timers, vg scenes) alive |
| reactive state | `state(v)`, `computed(...states, fn)`, `bind(widget, state)`, `` bind`...${s}...` ``, `bind_enabled`, `bind_hidden`, `each(list, key, render)` (a column of rows; a row of them inside an `hstack`), `batch(fn)` (globals too: see Reactive state below); the cell-level `ui_state(v)`, `ui_set(state, v)`, `text_bound(state, prefix, suffix)` still work |
| enabling | `set_enabled(h, on)`: grey a widget out, or back |
| tooltips | `tooltip(h, text)` → h: what shows when the pointer rests on a widget the page made (aether-ui's, each backend's native tooltip); `""` takes it off. `site/tooltip.ts`, `spec_tooltip` |
| context menus | `context_menu(target, items)`: what a right click (a long press on touch) on `target` offers: a widget the page made, a vg shape's handle, or `0` for the whole page (anywhere with nothing deeper of its own). `items` is an array of `{ label, accel?, enabled?, action }` and `"-"` (a separator), read again each time the menu opens, so changing the array changes the menu. Below a divider, sae's own section: Back, Forward, Reload, View page source, Inspect, which a page cannot remove, reorder, disable or add under; an item taking one of those labels is refused, as is one with no action that is not `enabled: false`. A page with no menu still has sae's. `on_double_click(h, fn)`: a widget's double click (a double tap on touch) |
| reordering | `reorderable(h, fn(from, to))` → h: the children of a `vstack`/`hstack` the page made can be dragged among themselves; on a drop `fn` gets the child's index and the index it has after the move (a drop that moves nothing is not reported). Nothing moves by itself: the page moves the item in its state and rebuilds (`clear` + `into`, or `each` from its list). For a row built with `each`, h is the handle `each` returned; its indexes are the list's |
| menus (an installed app) | `menu(label, fn)`: a menu on the app window's native menu bar (aether-ui's: GTK4, AppKit, Win32), its items made by `fn`'s `menu_item(label, fn)`, `menu_item_accel(label, accel, fn)` (with its accelerator, the platform's own: `"Primary+S"` is Command on macOS and Ctrl elsewhere; drawn in the menu, and the key runs the item, once) and `menu_separator()`; `shortcut_chord(first, second, fn)` a two-key sequence; an item runs its `fn` as a click does. A page load's menus make one bar; a later page's replace it, and a past page's items do nothing. A web page's `menu` throws: it may not change the browser's menus. `tests/apps/menus`, `spec_app_menus`, `spec_menus_web` |
| grids | Declaratively: `datagrid(rows, cols, visRows, visCols, frozen, () => { ... })` → a handle; in its block the grid is the receiver: `cells(fn(r, c) → string)`, `headers(fn(c))`, `column_width(w)`, `column_limits(min, max)`, `on_cell_click(fn(r, c))`, `on_cell_select(fn(r, c))`, `on_cell_activate(fn(r, c))` (Return), `on_cell_edit(fn(r, c, text))` (makes it editable: F2, a double click or typing opens an editor; Return/Tab commit, Escape cancels), `edit_text(fn(r, c) → string)` (what an editor starts with, when not what the cell shows: a formula), `cell_style(fn(r, c) → string)` (a cell's style as AeCS properties: `"background: #ffe0e0; color: #b00000; font-weight: bold; text-align: end"`, and `font-style: italic`, `text-decoration: underline` or `line-through`, `font-size: 14px`, `border` and `border-top`/`-right`/`-bottom`/`-left: 1px solid #000`, `white-space: normal` (wraps), `--fill: 0.42; --fill-color: #638ec6` (a data bar; from the end when negative), `--corner: #d00` (a comment's marker)), `on_col_resize(fn(c, w))`, `on_col_move(fn(from, to))`, `on_header_click(fn(c))` (a header pressed and let go without a drag, c its model column; by handle `datagrid_on_header_click(g, fn)`). `datagrid_widget(g)` (the grid's own widget, for `a11y_*`, `tooltip` or a width: a grid's handle is not a widget), `datagrid_freeze_cols(g, n)` (n columns after the grid's own frozen ones stay put; 0 frees them), `datagrid_frozen_cols(g)`, `datagrid_selection_glide(g, ms)` (the cursor's box glides to a new cell over ms, through the cells between, decelerating; 0 jumps, as made), `datagrid_gliding(g)`, `datagrid_glide_box(g)` → `"r,c"`, `datagrid_show_header(g, on)` (the column headers shown or not), `datagrid_header_shown(g)`, `datagrid_set_view_only(g, on)` (a read view: no editor opens, one open closes unstored, and no cursor box or selection colour is drawn, the selection still moving and heard; on = false gives them back), `datagrid_view_only(g)`, `datagrid_set_row_heights(g, h)` (every row the grid's own height, as a zoom makes it; rows given their own keep theirs), `datagrid_row_heights(g)`, `datagrid_set_height(g, px)` (the rows that fit in px, at most visRows; 0 all of them), `datagrid_height(g)`. A selection of several areas (Ctrl/Cmd+click adds one): `datagrid_add_area(g, ar, ac, r, c)`, `datagrid_clear_areas(g)`, `datagrid_areas(g)` → `"ar,ac,r,c;..."`, the areas before the current one. A virtualised grid (only the shown window is widgets, so millions of rows cost nothing), a sticky header, frozen leading columns, native scrollbars (the thumb the share in view); a selection (click, arrows, Shift to extend, Ctrl+arrows to the edge of the data, Home/End, Page keys, Ctrl/Cmd+A); columns resize by dragging the grip at a header's right edge (the col-resize pointer shows over it) and move by dragging the header. By handle, each setter returning the grid: `datagrid_cells`, `datagrid_header`, `datagrid_on_click`, `datagrid_on_select`, `datagrid_on_activate`, `datagrid_on_edit`, `datagrid_on_col_resize`, `datagrid_on_col_move`, `datagrid_set_col_width(g, c, w)`, `datagrid_set_col_widths(g, w)`, `datagrid_col_limits`, `datagrid_move_col(g, from, to)`, `datagrid_fit_col(g, c)` (fit a column to its text; a double click on its grip does too), `datagrid_scroll_to(g, r, c)`, `datagrid_refresh`, `datagrid_select(g, r, c)`, `datagrid_select_range(g, ar, ac, r, c)`, `datagrid_edit(g, r, c)`, `datagrid_edit_commit`, `datagrid_edit_cancel`, `datagrid_hide_row(g, r, hidden)`, `datagrid_hide_col(g, c, hidden)` (a hidden row takes no height; scrolling, keys and selections step over it), `datagrid_freeze_rows(g, n)`, `datagrid_merge(g, r, c, rows, cols)` (one cell drawn over the rectangle; a click anywhere selects it, and reports its top-left), `datagrid_unmerge(g, r, c)`, `datagrid_set_row_height(g, r, h)`, `datagrid_fit_row(g, r)`, `datagrid_cell_tooltip(g, fn(r, c) → string)`, `datagrid_cell_picture(g, fn(r, c) → string)` (a cell's picture, its bytes as base64, drawn over it fitted to it), `datagrid_float(g, row, col, dx, dy, w, h)` → a container floating over the grid from that cell (model row and column), scrolled with it and clipped to it and at its freeze line (over the scrolling cells it goes under the frozen columns and rows as they do), `ui.into` fills it; the pointer passes through it (`datagrid_float_takes_clicks(g, f, 1)` takes it, not `click_through`); `datagrid_float_move(g, f, row, col, dx, dy, w, h)`, `datagrid_float_remove(g, f)`, `datagrid_floats(g)`, `datagrid_on_edit_cancel(g, fn(r, c))` (an editor closed with nothing stored: Escape, `datagrid_edit_cancel`, view only on; told on every backend, which a window `on_key` is not on GTK), `datagrid_on_edit_change(g, fn(text, caret))` (the open editor's text as it is typed, heard on the next turn of the loop so the caret is after it), `datagrid_edit_insert(g, text)` (at the editor's caret); and `datagrid_row_model(g, v)` (the model row shown v-th), `datagrid_merge_of(g, r, c)` → `"r,c,rows,cols"` or `""`, `datagrid_first(g)` → `[row, col]`, `datagrid_selection(g)` → `[anchorRow, anchorCol, row, col]`, `datagrid_col_width(g, c)`, `datagrid_col_model(g, c)`, `datagrid_editor(g)`, `datagrid_has_focus(g)` (the keyboard focus is in the grid, so a key `on_key` hears is the grid's, not a field's). Column numbers are on-screen ones, except that the cell function and on_cell_edit get model columns (what to show, what to store); row numbers are model rows everywhere, hidden ones included. A function of one or more parameters where the block goes is the cell function (the first form). At most 4,000 cells shown at once |
| keyboard | `on_key(fn(key, mods))`: every key while the page has the focus (names as `"Left"`, `"Return"`, `"BackSpace"`, `"a"`; mods 1 shift, 2 ctrl, 4 alt, 8 super), never a key typed into the browser's chrome; `on_submit(field, fn(text))` → field: Return in a text field; `on_drag(h, fn(phase, x, y))` → h; `focus(h)`; `key_text(name)` → the text a key name types (`"comma"` → `","`); `text_measure(h, text)` → how wide text would be in label h's font |
| accessibility | `a11y_label(h, text)`, `a11y_role(h, role)`, `a11y_description(h, text)`, `a11y_announce(h, text)`, each → h: what a screen reader calls a widget, what it is (`button`, `heading`, `group`, `image`, `list`, `listitem`, `grid`, ... `none`), the longer account read after the name, and a line it says now without moving the focus (a move made on a drawn board). h is a widget the page made or a vg scene (its handle or any shape's): a scene is one element, its canvas. aether-ui's `a11y_*`, the platform's own on GTK4, AppKit, Win32, UIKit and Android; the driver reads them at `GET /widget/{id}/a11y`. `site/a11y.ts`, `spec_a11y` |
| text and size | `text_wrapped(s, px)`: a label that wraps its words at `px`; `width(h)`, `height(h)`: a widget's laid-out size in px; `set_width(h, px)`: held at px wide; `fill_width(h)`: it takes its row's spare width, growing with the window (each takes a widget or a vg scene: a scene's canvas otherwise stretches across its row); `on_layout(h, fn(w, h))`: a stack the page made was laid out at a new size (after its allocation settles and changes, not per frame); `on_resize(fn(w, h))`: the window's content size, told once soon after and on every change (one handler a page; the window's own stack's layout, chrome included in the browser). `tests/apps/resize`, `spec_app_resize` |
| appearance | `dark_mode()`: whether the system shows dark (or the driver's POST /appearance?dark=N says so); `on_appearance(fn(dark))`: told when it flips (one handler a page). `site/form.ts`, `spec_nav` 
| interruption | `on_interrupted(fn)`: told when the page's time limit stopped an entry into its JS (a handler, or the promise jobs it queued), in an entry of its own; a stopped job never resumes and runs no `finally`, so a page holding state across an await (a queue) fails it here (one handler a page). `site/interrupted.ts`, `spec_interrupted` |

An app's databases (`"seeks database <name>"`; App mode below), every call a promise, run on an actor off the UI thread:

| | |
|---|---|
| `sqlite.<name>` | `all(sql, params?)` the rows as objects, `get(sql, params?)` the first or `null`, `run(sql, params?)` → `{ changes, lastId }`; `params` an array for `?` or an object for `$name` (a number, string, boolean or null each) |
| transactions | `transaction(async tx => { ... })`: `BEGIN`, the callback with `tx.all/get/run`, `COMMIT`, or `ROLLBACK` if it throws; resolves to the callback's value |

An app's own native modules (`"seeks native <name>"`; App mode below), Aether compiled into the app's own sae, every call a promise answered off the UI thread:

| | |
|---|---|
| `natives.<name>` | each function app.json declares for the module, `fn(text)` → a promise of the text it gives; its error rejects with an `Error`. `docs/natives.md` |

A page names only widgets it made: a handle below the page's first widget
(the address bar, the status line, the browser's own content area, a
previous page's widgets) makes `get_text`, `set_text`, `clear` and `into`
throw. Without that, `set_text` on the address bar's handle would let a page
show any URL it liked.

A modifier at a page's top level has nothing to modify (the top of the stack
is the browser's own content area), so it throws, where Aether would refuse
to compile it. `site/calculator.ts` is the design doc's calculator example.
Pages are not given `window()`: the browser owns the window.

### Reactive state: declare once, never call `set_text` again

```ts
const count = state(0);
const name = state("");
const greeting = computed(name, () => (name.value ? `Hello, ${name.value}` : "Hello, stranger"));
bind(text(""), count);                          // a label follows a state
bind(textfield("Your name"), name);   // a field and a string state, both ways
bind`Count: ${count} of ${total}`;              // the tagged template: a multi-state label
bind_enabled(goButton, busy, true);             // greyed while busy (true inverts)
bind_hidden(spinner, busy, true);               // shown while busy
each(todos, "id", (t, i) => text(`${i + 1}. ${t.title}`));   // keyed rows
batch(() => { first.set("Ada"); last.set("Lovelace"); });    // observers run once, at the end
count.set(count.value + 1);                     // or count.update(n => n + 1)
```

`state`, `computed`, `bind`, `bind_enabled`, `bind_hidden`, `each` and
`batch` are globals in every page (and on `ui`). They are **page-scoped**:
the cells, observers and bindings belong to the page's widgets and go with
them, so they need no capability. They map onto aether-ui's reactive
layer: a number, string or boolean state is one of its typed cells
(`ui_state`, `ui_state_s`, `ui_state_b`), so `bind` is its `bind_text` (and
`bind_value`, two-way, for a text field and a string state), and
`state.h` is the raw cell that `ui_set` and `text_bound` take; any other
value (an array, an object) is kept by the page and the cell counts its
versions, so observers still fire. `computed` is `computed_s` (one observer
per pair of inputs), `batch` is `ui_batch`. `each` keys its rows: a row
whose key stays is kept, and re-rendered only when its item is another
object or its index moved; a gone key's row is removed; new keys append;
a reorder rebuilds the column. A state set also re-evaluates the page's vg
bindings (below), once per batch. The JavaScript is `src/sae_prelude.js`,
embedded by `tools/embed-prelude.sh` (`tests/check_prelude.sh` keeps the
two in step). `site/reactive.ts` is the demo, `tests/spec_reactive.ae`
the spec.

### What a page holds: widgets and their callbacks

A widget's callbacks (a button's click, a field's change, a toggle, a
slider, `onclick`, `on_submit`, `on_double_click`, a context menu's items)
are functions the host keeps for it, and what each closes over. They go with
the widget: `ui.clear(h)` and the removal of a row by `each` let go of what
the widgets inside held, so a page that builds part of itself again (a row of
tabs, a panel) holds what one build does, not every build it ever made. A
handler that destroys its own widget runs to its end. Before that was so, a
spreadsheet's sheet tabs kept every callback they had ever been built with
(45,000 held, 80 MB of heap, by the end of its test run). Two numbers let a
page, or its test, see this: `performance.memoryUsed()` (bytes the page's
runtime has allocated, garbage not yet collected included; Chrome's
`performance.memory.usedJSHeapSize`) and `performance.handlesHeld()` (the
callbacks and other values the host holds for the page). `site/rebuild.ts`
and its case in `tests/spec_nav.ae`; the spreadsheet's `spec_sheet` samples
both after every case and asserts the peak.

### Timers and animation frames

```ts
ui.after(500, () => hint.hide());           // once; ui.timer(ms, fn) repeats
await ui.sleep(200);                         // a promise
const id = setTimeout((a, b) => go(a, b), 100, "x", 2);
clearTimeout(id);
const tick = (ts: number) => { draw(ts); requestAnimationFrame(tick); };
requestAnimationFrame(tick);                 // or ui.frame(tick)
```

Every page also has the web's names as globals: `setTimeout`,
`setInterval`, `clearTimeout`, `clearInterval`, `requestAnimationFrame` and
`cancelAnimationFrame`. They are sae's, not quickjs-libc's, and they are
**page-scoped services**: one queue per page, holding only that page's
timers, cancelled with the page, so they need no capability grant and are
in every page, browser or app. All the ids are the page's own and shared
(`clearTimeout` cancels a `setInterval`, `timer_cancel` a `setTimeout`).

- A one-shot (`after`, `setTimeout`, `sleep`) runs exactly once, even if its
  callback is slower than its delay or throws: it leaves the queue before its
  callback runs.
- Timers run in order of due time, then of being set; each callback is
  followed by the page's promise jobs. HTML's clamping: a negative, `NaN` or
  overflowing delay is 0, and from a timer nested more than five deep (or an
  interval past its fifth run) at least 4 ms. `ui.timer` keeps its 10 ms floor.
- `setTimeout(fn, ms, ...args)` and `setInterval` pass the extra arguments;
  a string handler is a `TypeError` (sae does not `eval` it).
- `requestAnimationFrame` (`ui.frame`) runs `fn` once, on the next display
  frame from aether-ui's frame clock (`ui.on_frame`: GTK4's frame clock,
  CADisplayLink, Choreographer, DwmFlush on Windows). Every callback in one
  frame gets the same timestamp, in fractional milliseconds on
  `performance.now()`'s clock; one that requests again runs in the next frame.
  The page holds a frame subscription only while callbacks wait.
- When the page goes, nothing more of its runs: its timers, intervals and
  frames are cancelled, and a pending `ui.sleep` promise never settles; it
  goes with the page's runtime.
- `SAE_TIME_SCALE` speeds up the clocks a page reads, not its timers.

### HTTP, on Aether's actor core

```ts
const req = http.get("/api/items", (res) => {
  if (!res.ok) { show(res.error || `HTTP ${res.status}`); return; }
  render(res.json());                      // or res.text
});
http.post("/api/items", JSON.stringify(item), "application/json", (res) => { ... });
req.cancel();                              // its callback will not run
```

`res` is `{ ok, status, text, error, json(), bytes() }`: `ok` is a 2xx answer,
`status` is 0 when nothing came back, `error` is `""` unless the request
failed or was refused; `bytes()` is the body byte for byte as a
`Uint8Array` (a model, an image: what `text` cannot carry). `http.get` and
`http.post` return `{ id, cancel() }`;
a cancelled request may still finish on its thread, but its callback won't run.

A request's blocking network call runs on a thread of its own (std.worker's
`run_detached`), so the page's UI never waits on it (the spec clicks a button
while a slow request is out), and a request held open (a long-poll, a slow
answer) holds up nothing else. It ran on a small pool of fetcher actors until
2026-11-19: a blocking call on an actor holds its scheduler core, and every
actor sharing that core with it, other requests among them. Each
finished job goes to an `HttpInbox` actor; while any are in flight, a UI
timer asks the inbox for them and runs the callbacks on the UI thread, where
the JS engine lives. A reply for a page that has since been left is
dropped.

`http.request({ method, url, headers, body, contentType }, (res) => ...)`
takes any method and request headers; `res.headers` holds the response's,
with lowercased names.

Each takes an `AbortSignal`, the web's way to cancel (every page has
`AbortController` and `AbortSignal`, and `TextDecoder` and `TextEncoder` for
UTF-8, with no seek: docs/page-services.md):

```ts
const c = new AbortController();
http.get("/api/items", (res) => { ... }, { signal: c.signal });   // post: the same, last
http.request({ url: "/api/items", signal: c.signal }, (res) => { ... });
const res = await http.fetch("/api/items", { signal: AbortSignal.timeout(5000) });
c.abort();      // the callback runs once: res.ok false, res.error "aborted: AbortError: ..."
```

A signal already aborted sends nothing; one aborted in flight gives the
callback its answer at once, and the request leaves the page's in-flight
count (unlike `cancel()`, after which the callback never runs).

### Workers

Heavy work that would freeze the window (a page's JavaScript runs on the UI
thread, each entry under a 5 s limit) goes to a `Worker`: a script of the
page's run in a runtime of its own on a thread of its own, sharing nothing
with the page and talking to it by messages (docs/design/workers.md):

```ts
const w = new Worker("parse.js");                 // resolved as an import is: this origin
w.onmessage = (ev) => use(ev.data);
w.onerror = (ev) => print(ev.message);
w.postMessage({ buffer }, [buffer]);              // a structured clone; buffer transferred
```

In the worker, `onmessage = (ev) => postMessage(work(ev.data), [out.buffer])`,
and `close()`. It has its own timers, `print`, `performance.now` and the web
objects above, and nothing of a page's: no `ui`, `vg`, `gfx`, `storage`,
`http` (the page fetches and transfers) or nested `Worker`
(`sae-worker.d.ts`). A worker is a classic script (bundle its imports); its
entries have 5 minutes each (`SAE_WORKER_TIME_MS`); a page may have 8 at
once; each ends with `terminate()`, `close()` or its page.

Where a page may reach is the kernel's decision, behind each function's seal: in
the browser, the page's own origin, and any other origin that consents to
that page with a `Sae-Allow-Origin` header on its answer (the CORS-alike,
under "Browser security rules" below); in an app, the URL prefixes its
`app.json` grants under `capabilities.http` (below, and App mode for the
matching rules), and nothing at all without them.

Anything else is refused: the callback gets `res.ok` false and the reason in
`res.error`. The request runs on an actor and its answer comes back on the
UI thread, where the callback runs. Or await it: `http.fetch(url)` and
`http.fetch(options)` return a promise of the same response object, from
the same actors, refused the same way (`res.ok` false, never a rejection):

```ts
const res = await http.fetch({ method: "POST", url: "/api/notes", body: json });
if (res.ok) render(res.json());
```

After every handler, timer, animation frame and http callback sae runs the
page's pending promise jobs, so an `await` carries on as soon as its answer
is delivered.

### Browser security rules

Thirty years of the web's security is a list of things that were ambient
and had to be fenced afterwards (`docs/roadmap.md`, section 1). sae has no
DOM, no HTML and no cookies, so most of those classes do not exist here;
these are the rules that keep them out as the browser grows, each enforced
in the kernel, each with its attempt in the escape corpus
(`tests/escape/*.ts`, `tests/spec_escape.ae`: sandbox-breakout-alike, after
Tsyne's `examples/sandbox-breakout`) and its happy path in
`tests/spec_webrules.ae`.

- **Keys typed into the chrome are not a page's.** `ui.on_key` hears a key
  only while the page has the focus (one of its own widgets, or none): what
  a person types into the address bar never reaches a page, which would
  otherwise be a keylogger for every URL typed while it is open
  (`tests/spec_keys.ae` types into the address bar and finds the page heard
  nothing).
- **Same-origin by construction.** A page's `http` reaches its own origin
  without asking: every page has `http`, and its own origin needs no seek
  (any method, as on the web). Another origin it may *request* only if it
  seeks `outgoing-http`, under the CORS-alike below; nothing else. Unsought,
  another origin is refused with `<url> is not this page's origin: another
  origin needs "seeks outgoing-http"`, logged once.
- **The CORS-alike** (roadmap 1.2; the header name is decision 3). A page
  may request another origin; sae sends `Origin: <the page's origin>` (its
  own, never one the page sets), never a `Referer`, and drops the page's own
  `Cookie` and `Authorization` on the way out. The answer reaches the page
  only if the response that ends the request carries
  `Sae-Allow-Origin: <that origin>` or `Sae-Allow-Origin: *`; otherwise the
  body, status and headers are withheld, `res.ok` is false and `res.error`
  says `<url> did not allow this page's origin <origin>: the response
  carries no Sae-Allow-Origin: <origin> (or *)`, logged once. No preflight:
  there are no cookies to protect. A redirect that leaves the origin is
  held to the same consent on the final answer, and a scope may name another
  origin (`"seeks outgoing-http GET https://tiles.example/**"`). App mode is
  unaffected: `capabilities.http` is the list, and the installer saw it.
  `tools/pageserver`'s `/api/cors?allow=<origin or *>` is the consenting
  route the specs use; `http://localhost:8091` is its second origin.
- **No ambient credentials.** No cookie jar (a `Set-Cookie` is never kept),
  no `Authorization` sae attaches on a page's behalf; a page that wants to
  be logged in holds a token in its per-origin `storage` and sends it
  itself. sae adds no header a page did not set, but `Origin` across
  origins. CSRF cannot exist.
- **No `Referer`, ever.** A page-set `Referer` or `Origin` is dropped in the
  browser.
- **No mixed content.** A page from `https:` may not fetch `http:`, from any
  origin: refused before any socket, with `mixed content: a page from https:
  may not fetch http: (<url>)`, logged once; an `https:` page's scope on an
  `http:` origin is refused before the page runs. (A redirect from `https:`
  to `http:` was already refused.) The rule's logic is held without a
  window in `tests/spec_origin_rules.ae`; the spec harness serves pages
  over `http:`, so its end-to-end attempt waits for a lane that serves the
  corpus over TLS.
- **Certificate failure is a refusal.** The TLS client fails closed; there
  is no "proceed anyway".
- **A page cannot touch the chrome.** The handle floor makes `set_text`,
  `get_text` and `clear` on the address bar, the status line or a previous
  page's widgets throw; and a web page navigates only to `http(s)` URLs
  (not to an `app:` page, which the browser would map onto a file by path,
  nor to a file), refused and logged.
- **No windows, frames, pop-ups or opener.** There is no `ui.window`, no
  `open`.
- **Navigation is a full page load.** Each page has its own runtime,
  timers, handles and storage scope; nothing survives across except
  per-origin (or per-partition) `storage`.
- **Resource caps per page:** 5 s per entry into JS and a 32 MB heap, as
  before, and now 8 http requests in flight, 256 timers and animation frames
  pending, and 4 MB of `storage` per origin (per partition, for a page
  that claims one). Over a cap the call throws a
  `TypeError` naming it (`http: this page has 8 requests in flight (the
  cap); wait for one to finish`), logged once per page per cap. The numbers
  are `ESC_*` constants at the top of the "wave1/escape" section of
  `src/sae_host.ae`. The heap cap and the 5 s limit are not calls: running
  past either ends the page's script with an `InternalError` that page
  JavaScript cannot catch (quickjs-ng 0.18), reported once; `heap` and `cpu`
  in the escape corpus hold the browser to staying alive and the next page
  to working.
- **Coarse clocks in the browser** (roadmap decision 1, implemented behind
  one switch). `performance.now()` and animation-frame timestamps are
  rounded down to 100 us in the browser; an app has full resolution.
  `SAE_COARSE_CLOCKS=0` turns it off, `=1` turns it on, in either mode.
  `Date.now()` stays whole milliseconds.
- **sae's own code runs under the page's grants while the page's code
  runs.** An entry into a page's JS (the first run, a handler, a timer, a
  promise job, a reply, a getter the host reads) puts the page's grant list
  in force on the UI thread until the entry ends (`services/pagegrants`;
  Aether's `sandbox_push`, the list lent, not copied). The list is the
  page's own storage folder, the toolkit's three environment switches, and
  each document the person picked; there is no tcp, exec or other
  environment. A slip in the kernel (a path joined from page input, a
  missing scope check) is then refused, as a missing file or an unset
  variable, instead of done: `tests/escape/kernel_slip.ts` asks the kernel
  to read, write, connect, exec and read the environment from every kind of
  entry, and a run with `AETHER_SANDBOX_AUDIT=stderr` (`tests/run_all.sh`
  sets it) logs each refusal as `AETHER_DENIED`, which fails the run unless
  a spec meant it. What a page asks of the system that is not its own to do
  (`shell.open`, a print dialog, the control bus listening) is checked at the
  call and done after the entry by a kernel tick (`later_tick_`); kernel
  ticks wait while an entry runs. `fs` is the one capability that runs
  outside the list: `services/files` resolves a page's path by looking at
  every part of it, and fences the operation to app.json's grants itself.
  This is not a process boundary: engine bugs, the HTTP request threads and
  SQLite workers (each runs with no grants), and the grants being ordinary data in
  sae's process are outside it (`docs/design/page-entry-sandbox.md`).
- **No fingerprinting surface, no code from anywhere else.** No
  `navigator`, no device details, no module loader: `import()` of any URL
  rejects (`tests/spec_globals.ae` pins the whole global surface).

### App capabilities: fs, documents, shell, and what each page may name

An app can be granted what a web page never gets, as narrowly as it can
say it, in `app.json`; the kernel enforces it on every call:

```json
"capabilities": {
  "http":  ["https://api.github.com/"],
  "shell": { "open": ["https://github.com/"] },
  "fs":    { "read": ["$DOCUMENTS/notes/"], "write": ["$APPDATA/"] },
  "documents": {}
}
```

Two ways to files, by who chooses them: `fs` is paths in folders the app
was granted (a tool that works on known places), `documents` is files the
person picks (a document app). Both are contained the same way: only a
service touches files, and each of its operations runs inside Aether's
`sandbox.enforce` with exactly what was granted or picked
(`aether/docs/containment-sandbox.md`), behind its own checks.

- `fs.read_text`, `write_text`, `read_base64`, `write_base64` (a binary file's bytes), `exists`, `list`, `mkdir`, `remove` (and
  Node's `readFileSync`, `writeFileSync`, `existsSync`, `readdirSync`):
  synchronous, within the granted folders. Every path is resolved first
  (symlinks, `..`), so it cannot climb out; a refusal throws, naming the
  grant. `$APPDATA` is the app's own folder.
- `documents.pick_open(title)` and `documents.pick_save(name)`: the
  system's picker; a promise of a handle (`name`, `read_text()`,
  `write_text(text)`, and for a binary file `read_base64()` and
  `write_base64(b64)`, its bytes as base64 text: all promises) or null
  when the person cancels. A page never sees a path, and a handle reaches
  that one file only. The spreadsheet (aether-lang-dev/spraedsheet) opens,
  saves and exports CSV and XLSX through it.
- `shell.open(url)`: hands a URL to the system (the default browser), for
  the granted prefixes.
- `printing.pdf(base64, title)`: a PDF the page made (its bytes as base64)
  to the system's print dialog, its job named `title` (aether-ui's
  `print_pdf`: AppKit's print panel, GTK's print dialog, the file's Print
  verb on Win32, UIKit's print interaction), for an app declaring
  `capabilities.print` (`{}`). The file is written in the app's data
  folder; anything that is not a PDF is refused. Under a test the request
  is recorded (the driver's `GET /printed`), not shown.
- `sqlite.<name>`: the app's databases, declared in `app.json` under
  `capabilities.sqlite` with their migrations (App mode, below).
- `clipboard.write_text(text)` and `clipboard.read_text()` (promises): for
  any page that seeks `clipboard`, a write while it handles a click or a
  key, a read while it handles the person's paste (Ctrl or Cmd+V); an app
  granted `"clipboard": ["write", "read"]` may do either at any time (a read
  also seeks `clipboard-read`). Demo 18's Ctrl+C, Ctrl+X and Ctrl+V go
  through it, to and from other apps.
- `bus.serve(handler)` and `bus.stop()`: an app declaring
  `capabilities.controlBus` may be driven by other programs on the same
  machine, while the person has started it with `--control-bus`: loopback
  only, at the port its bus name stands for (the port-calculator formula:
  14919 for `spreadsheet`), a per-launch courier key in `$APPDATA/.control-bus`, every request
  and reply sealed with it (after aeo's agent channel; docs/control-bus.md).
  Other programs send commands with `target/sae-bus <app name> <command>`
  (`tools/saebus.ae`), which does the finding and sealing. The spreadsheet
  (RexxJS/example-app-spreadsheet) run so answers its REXX scripts' commands.
  A program that starts the app itself takes the same `bus.serve` over
  sae's own stdin and stdout instead (`sae --app <dir> --control-stdio`, the
  control channel: no file, nothing listening, docs/app-backend.md);
  spraedsheet's MCP server does.
- `backend.invoke(name, arg)`, `backend.on(name, fn)`, `backend.on_gone(fn)`
  and `backend.restart()`: an app declaring `capabilities.backend` has its
  own process, which sae starts and talks to in frames, on its stdin and
  stdout or, with `"channel": "socket"`, on a socket that also carries a
  document the person picked as an open descriptor
  (`backend.invoke(name, arg, doc)`) and is contained to what app.json's
  `"sandbox"` grants (docs/app-backend.md, docs/design/ipc-backends.md).
- A web page has no `fs`, no `documents`, no `shell`, no `printing` and no `sqlite` at all.

A page says at its top which privileges it seeks, one per line:

```ts
"seeks local-filesystem";   // unlocks fs
"seeks outgoing-http";      // http past the page's own origin
"seeks open-urls";          // unlocks shell.open
"seeks print";              // unlocks printing (app.json capabilities.print)
"seeks database notes";     // unlocks sqlite.notes (one line per database)
"seeks documents";          // unlocks documents
"seeks clipboard";          // unlocks clipboard: write on a click or key, read the person's paste
"seeks clipboard-read";     // an app's clipboard read at any time (app.json grants "read")
"seeks control-bus";        // unlocks bus: other programs drive the app (app.json's controlBus, --control-bus)
"partition .";              // not a seek: its storage kept to its own directory of the origin (Storage, below)
```

`ui`, `vg`, `http` (its own origin), `storage`, `browserContext`, the
timer globals (`setTimeout` and friends, page-scoped, so never sought) and
`AbortController`, `AbortSignal`, `TextDecoder`, `TextEncoder` and `Worker` every page has; an object it does not seek it does not have, by any route
(`tests/spec_globals.ae` holds the whole global surface to a list, in both
modes). A page that
names `fs` or `shell` without seeking it is refused when it is read
(`page:4:1: fs needs "seeks local-filesystem" at the top of the page`), and
one that seeks what its context does not grant is refused before any of it
runs, saying what is missing (`seeks local-filesystem, which a web page in
the browser cannot have`). A seek can be narrowed to what the page will
actually do, and sae holds every request to it, redirects included (a
page's own origin is never held to its scopes, and a path-only scope is
refused: it would name what needs no seek):

```ts
"seeks outgoing-http GET,POST https://api.example/v1/*";   // past its own origin: these methods, these paths
"seeks local-filesystem, reduced functionality without";   // loads without it; fs is then absent
```

A function that starts `"hide fs";` (with every function inside it) may
not name `fs`. `docs/app-capabilities.md` has the whole design.

### Storage

`storage.get(key)` (a string, or `null`), `storage.set(key, value)` and
`storage.remove(key)`: values that outlive the page and the process, like
`localStorage`, under `~/.sae/storage` (`$SAE_STORAGE_DIR` overrides it;
`.sae/storage` in the working directory where there is no `$HOME`, as in an
APK). Each has its own:

- an **app**, by what identifies the installed app, never its display name
  (two apps may share one): a packaged `.app`'s bundle identifier
  (`app-id-<bundle id>`; give `tools/saepack.sh` a distinct one for each
  app), otherwise its folder, canonical and hashed
  (`app-<folder>-<hash>`: `sae --app <dir>`, and an APK, whose pages live
  in the package's own files folder);
- an **origin** in the browser, or a **partition** of it: a page whose
  top says `"partition .";` keeps its storage to its own directory of the
  origin (`"partition ..";` the one above it, `"../.."` the one above that,
  `"/"` the whole origin, the same as no line). Written exactly so, one line
  per page, among its seeks; resolved against the page's URL, and refused
  before the page runs if it climbs above the origin's root. Pages share a
  partition by the directory it resolves to, so `notes/index.ts`'s `"."`
  and `notes/sub/settings.ts`'s `".."` are one store, which the rest of the
  origin does not see. sae logs it at load (`sae: <url>: partition /notes/
  (from "..")`). It is the page's state only: `http` and imports keep the
  origin. In an app, and for a page loaded from a file, `"."` and `"/"`
  change nothing (they have their own storage already) and `".."` is
  refused. `docs/app-capabilities.md`, "Partitions";
- a **folder**, for pages loaded from files (`file-<folder>-<hash>`): the
  file system's nearest thing to a site, so pages that link to one another
  in a folder share storage and pages elsewhere do not. Per file would
  split a folder of pages that work together; one scope for every file, as
  before, let any local page read another's.

Storage kept by sae before this was keyed by an app's name (`app-<name>`)
or shared by all file pages (`file`). It is not moved: two apps with one
name shared that folder, so there is no telling whose it was. To keep an
app's data, move its old folder's files into the new one by hand. Keys are
letters, digits, `.`, `_` and `-`; a value is at most 1 MB. The file system
stays the kernel's: a page reaches only these three calls.

`SAE_TIME_SCALE=<n>` runs the clocks pages see (`Date.now`, `new Date()`,
`performance.now`) n times fast, for specs that wait on timers.

### Modules: `import`, `export` and the `sae:` library

A page may import, with plain ES syntax (so `tsc` and editors understand
it), from two places and nowhere else:

```ts
import { card, type Card } from "./lib/card.ts";     // its own origin (or bundle)
import * as cards from "/lib/card.ts";              // the same, origin-relative
import { noise, fbm2 } from "sae:noise";            // the page standard library
import { linear } from "sae:scales#sha256-...";     // optional: the bytes it expects
```

- **Where from.** In the browser, a relative or absolute path on the page's
  own origin (an absolute `http(s):` URL only if it is on that origin); in
  an app, a path inside the bundle (`./lib/x.ts`, `/lib/x.ts` or
  `app:/lib/x.ts`); for a page loaded from a file, a file in the page's own
  folder; and `sae:<name>` anywhere. Everything else is refused before any
  of the page runs, with the reason on the page and the console: another
  origin, `data:`, any other scheme, a bare name (there is no npm here), a
  path that climbs out (`..` above the bundle or folder), a module the
  server does not have (anything but a 200), an import cycle (named), and
  a `#sha256-<hex>` that does not match the fetched bytes. Dynamic
  `import()` stays refused: no loader is installed for it.
- **Before the page.** Imports are static and run first: sae fetches the
  page's whole import closure on the same path and rules as pages, lowers
  each module, runs them in dependency order into a per-page registry
  (freed with the page), then runs the page. A module runs once per page
  load, however many pages import it; its `export`s are getters on a
  namespace object, so `ns.count` reads the module's `let` as it is now,
  while `import { count }` is a copy taken when the import runs. Modules
  are `export const/let/var/function/class`, `export { a as b }`, `export
  default`, and the re-exports `export { a } from`, `export * from`,
  `export * as ns from`. A module cannot `"seeks"`; it may name what the
  page importing it sought. A page cannot `export` (nothing imports a
  page). `lower/README.md` has the rewrite, one of the lowerer's two
  rewrites that are not erasures (trailing blocks are the other).
- **The `sae:` library** (`lib/sae/`): modules sae carries, loadable in
  the browser and in apps with no capability, each hashed at build time
  into `lib/sae/MANIFEST` (`tools/hash-lib.sh`, run by `./build.sh`) and
  refused if its bytes differ. The first three, written in the dialect:
  - `sae:noise`: `value1/value2` (0..1), `perlin1/perlin2` (-1..1),
    `fbm1/fbm2(x, y, { octaves, persistence, lacunarity })`, `hash1/hash2`,
    `random(seed)` (a stream) and `noise(seed)` (all of them fixed to one
    seed); every value is a pure function of its inputs and the seed, the
    same on every machine.
  - `sae:scales` (d3-alike): `linear()`, `log()`, `band()`, `ordinal()`
    with chained `.domain()`/`.range()`, `.invert()`, `.clamp()`,
    `.ticks(n)`, `.nice()`, `.bandwidth()`/`.step()`/`.padding()`, plus
    `ticks(start, stop, count)` and `tickStep`.
  - `sae:easing`: `linear`, `easeIn/Out/InOut` × `Quad Cubic Quart Quint
    Sine Expo Circ Back Elastic Bounce`, `lerp`, `clamp01`, `tween(from,
    to, t, curve)`, `ease(name)` (by name, `"outCubic"` or
    `"easeOutCubic"`) and `names`.

  `SAE_LIB_DIR` names another library directory; otherwise sae looks
  beside its binary (`lib/sae` next to `bin/`, a `.app`'s
  `Resources/lib/sae`, or this repository's `lib/sae` above
  `target/build/bin/`). Credit: Cosyne's library tier (Tsyne) for the idea
  of a page-side library; the modules are sae's own.
- **Top-level `await`.** A page may `await` at its top level; it runs on
  from where its promise settles (its widgets built in order, handlers
  live meanwhile), and a throw after the first `await` is reported like
  any uncaught exception. A module may not (its exports are ready when the
  page runs).

A page with an import or a top-level `await` runs inside a function (the
lowerer's wrapper), so its top-level declarations are not globals; a page
with neither is the script it always was. `site/imports.ts` and
`site/import_noise.ts` are the demos, `tests/spec_imports.ae`,
`tests/spec_app_imports.ae` and `tests/check_module_rules.sh` the specs.

### Styles: a CSS-alike

After Swiby's stylesheets (its banking demo's themes) and Tsyne's
`styles()`, over aether-ui's AeCS cascade:

```ts
ui.styles({
  root:   { font_family: "monospace" },
  label:  { color: 0x5C458A },                  // a kind (Tsyne's names work)
  button: { color: "#5C458A", font_weight: "bold" },
  container: { background_color: 0xD6CFE6 },    // any vstack/hstack
  "header.label": { color: 0x6030BF },          // a class on a kind
  "#balance": { color: "#224488" },             // one widget: style_id(h, "balance")
});
```

Rules apply most specific first: `#id`, then `class.kind`, `class`, kind,
`container`, `root`. Properties: `color`, `background_color`, `font_size`,
`font_weight` / `font_style` (`"bold"` or not), `font_family`, `opacity`,
`border_radius`, `border_width`, `border_color`, `hover_color`,
`active_color`. Colours are `0xRRGGBB`, `"#rrggbb"` or `"#rgb"`. An unknown
property or a malformed colour throws, naming it.

A sheet styles the page's widgets, those already built and those built
after, and never the browser's chrome. Calling `styles()` again restyles the
page in place, which is how `site/banking.ts` switches themes. The sheet is
dropped when the page is left.

### Vector graphics: `vg`

`vg` is aether-ui's AeVG, the Aether port of Tsyne's Cosyne vector graphics
(CVG), in the same shape as `ui`: a scene or shape takes its block as the
last argument, and modifiers inside the block apply to it.

```ts
let circle = 0;
vg.scene("0 0 100 100", 300, 300, () => {
  circle = vg.circle(30, 40, 18, () => {
    vg.fill("#cc4444");
    vg.on_click((x, y) => vg.set_fill(circle, "#33aa33"));
  });
  vg.rect(58, 22, 34, 34, () => { vg.fill("#3366cc"); vg.stroke("#003366", 1); });
  vg.text(55, 90, "AeVG", () => vg.fill("#222"));
});
```

| | |
|---|---|
| scene | `scene(viewBox, w, h, fn)`: a `w` x `h` px canvas under the current `ui` container, drawing the `"x y w h"` viewBox; returns the scene's handle |
| shapes (each returns a handle) | `circle(cx, cy, r, fn?)`, `rect(x, y, w, h, fn?)`, `rrect(x, y, w, h, r, fn?)`, `ellipse(cx, cy, rx, ry, fn?)`, `line(x1, y1, x2, y2, fn?)`, `path(d, fn?)`, `polygon(points, fn?)`, `polyline(points, fn?)` (points as SVG writes them, `"x,y x,y"`, or a flat array), `text(x, y, s, fn?)`, `text_sized(x, y, size, s, fn?)`, `text_anchored(x, y, size, "start"/"middle"/"end", s, fn?)` |
| groups | `g(fn)`: its block's `fill`, `stroke`, `opacity` and `transform` reach the shapes inside it (transforms compose outer first, opacities multiply, a shape's own paint wins); `into(h, fn)` builds into a group again |
| modifiers (inside a shape's or group's block) | `fill(color)` (or `"url(#id)"`), `stroke(color, width)`, `opacity(v)`, `transform(t)`, `linecap(c)`, `linejoin(j)`, `tooltip(s)`, `cursor(c)` |
| events (inside a shape's block; viewBox units) | `on_click(fn(x, y))`, `on_double_click(fn(x, y))`, `on_hover(fn(inside))`, `on_drag(fn(x, y, dx, dy))`, `on_drag_end(fn(x, y))`, `on_scroll(fn(dx, dy))` (dy < 0 is away from the user), `on_move(fn(x, y))` (the pointer moving over the shape, a button down or not: a page's mousemove), `on_right_click(fn(x, y))` (kept; no canvas reports one yet) |
| defs (inside a scene's block) | `defs(fn)` holding `linear_gradient(id, x1, y1, x2, y2, stops, opts?)`, `radial_gradient(id, cx, cy, r, stops, opts?)` (stops `[[offset, color, opacity?], ...]`; opts `{ units, transform, href, spread, fx, fy }`), `clip_path(id, shapes, opts?)`; `css(text)` |
| bindings (in a block, or `(h, fn)` from anywhere) | `bind_fill(fn)`, `bind_stroke(fn)` (a colour or `[colour, width]`), `bind_opacity(fn)`, `bind_text(fn)`, `bind_transform(fn)`, `bind_pos(fn)` (an object of geometry: `cx`, `cy`, `r`, `x`, `y`, `w`, `h`, `x1`...), `visible_when(fn)`; re-evaluated on every state set (`refresh()` does it by hand) |
| data joins | `items(list_state, key, render(item, i) → h, update?(item, h, i))` in a group: enter, update and exit by key |
| tweens, on the frame clock | `animate(h, { to: { fill, opacity, cx, ..., rotate, scale, translate }, ms, easing, center, from }, done?)` or `animate(numberState, { to, ms })`; easings `linear`, `ease_in`, `ease_out`, `ease_in_out` or a function; returns `{ cancel(), done }` |
| zoom and pan | `view_box(state or fn)` in a scene's block: the viewBox follows it; `set_view_box(scene, vb)` |
| keys | `on_key(h, fn(key))` → h: keys pressed while the scene's canvas (h the scene or any shape of it) has the keyboard focus, by `ui.on_key`'s names (`"Left"`, `"Return"`, `"space"`, `"Escape"`, `"a"`); the canvas takes the focus when shown, clicked or touched; one function a canvas, a later call replacing it (a board played from the keyboard: `site/a11y.ts`, `spec_a11y`) |
| size | `resize(scene, w, h)`: the scene's canvas asks for w x h px from now on, in place of its size when made; its shapes, handlers and bindings stay, and it is drawn again at the new size (a page following the window: `ui.on_resize`, `tests/apps/resize`) |
| later, from anywhere | `set_fill(h, color)`, `set_stroke(h, color, width)`, `set_opacity(h, v)`, `set_text(h, s)`, `set_transform(h, t)`, `set_visible(h, on)`, `set(h, { ...props })` (several at once, one repaint), `get(h)`, `remove(h)`: change a shape or group and repaint |
| pixels | `raster(w, h, rgba, fn?)`: a w x h image element from a `Uint8Array` of RGBA8 (w*h*4 bytes), at (0, 0), one viewBox unit a pixel; `raster_update(h, rgba)` new pixels in place; `image(bytes, fn?)`: a PNG/JPEG/GIF/BMP decoded by the toolkit, at its own size; `raster_size(h)` → `[w, h]` |
| text metrics | `measure(text, size)` → `{ width, height, ascent, descent }` in px, the toolkit's own metrics for what `text` draws; `ellipsize(text, size, maxWidth)`: cut to fit, ending in `…` |
| clipping | `clip_path(id, shapes)` inside `defs(...)` (shapes as `[["circle", cx, cy, r]]`, `["rect", ...]`, `["path", d]`, ...), then `clip(id)` in a shape's or group's block: only what lies inside the outline draws |
| in a raster's or image's block | `box(x, y, w, h)` where it draws, `fit(mode)`: `"stretch"` (default), `"contain"`, `"cover"`, `"original"`; `rendering(mode)`: `"auto"` (default, smoothed) or `"pixelated"` (each pixel a crisp square when scaled); and `on_click`, `opacity`, `transform` as for any shape |

### AeVG alive: the SVG model as TypeScript

A scene is source, not a loaded file: the picture and its behaviour are one
page. sae keeps a record of each scene (`aevg/module.ae`): every group and
shape with its parent, so a group's transform, opacity and paint reach its
children when they are made and when they change (`set_transform` on a
group turns everything in it: the camera's mode dial); the defs and CSS
registered on the scene, put back when the viewBox changes (zoom and pan
rebuild the viewBox-to-canvas mapping); and the page's handlers, which the
host dispatches itself, hit-testing the topmost shape with one. While they
run, repaints are held: every `vg.set` in a click, drag, move or scroll
handler marks its scene, and the scene repaints once when the handler
returns (the spreadsheet's first grid, drawn in vg, set some sixty nodes a
column resize: a drag step went from 1.4 s to 36 ms on GTK4).
`site/aevg.ts` shows the grammar, `site/aevg_live.ts` the bindings, the data
join, tweens, events and zoom; `tests/spec_aevg.ae` reads every one back
as rendered pixels.

**Gradients**: `defs` registers them on the scene and a shape takes one
with `fill("url(#id)")`; `spec_aevg` reads a linear and a radial one back
as pixels. `clip_path` and CSS class selectors are registered and wait for
shapes to carry a clip or class attribute.

`saelower --from-svg drawing.svg [--size N] [--solid]` turns an SVG into
such a page, once (`aevg/tsemit.ae`, the same walk as aether-ui's Aether
transpiler, a TypeScript output): shapes read like the SVG, modifiers in
their blocks, groups nest (not flattened: the host cascades), `<use>` is a
group with its transform, path data normalised to absolute M/L/C/Z, each
shape's SVG id as a comment. `--solid` paints a gradient fill as its middle
stop's colour. It skips, saying so in a comment: filters, `clip-path=` on a
shape, `<image>`, `<style>`, markers and patterns.

The proof is the corpus: `tools/gen-corpus.sh` emits five W3C/CVG files as
`site/corpus_<name>.ts`, and `tests/spec_aevg_parity.ae` renders each
through the driver and measures the mean per-pixel error against librsvg's
reference PNG (`tests/lib/png_mae.py`, the measure of aether-ui's
`vg/test/svg-compare-aevg.py`): heart 1.04, beacon 1.87, compass 2.68, atom
4.49 (0 to 255; under 5 is antialiasing), and AJ_Digital_Camera 33.70, whose
body is 175 gradients that do not paint yet. `site/camera.ts` is that
camera, emitted with `--solid` and made operable (demo 1b: turn the mode
dial, press the shutter, zoom the lens, the LCD bound to state), and
`site/clock.ts` places one clock-face component four times by transforms,
its hands bound to the time; `tests/spec_camera.ae` drives both.
`site/fib_clock.ts` is aether-ui's Fibonacci clock (one golden-spiral family
for the hour lanes and the hand), its artwork built once and the time-bound
parts (readout, hot lane, hand, which spiral shows and how far it has grown)
bound to three states a timer sets each second; `tests/spec_fib_clock.ae`
pins 4:30 and 9:15 and checks the geometry. Both are written in trailing
blocks.

### Pixels from a page

```ts
const px = new Uint8Array(64 * 64 * 4);              // straight RGBA8, row-major
const life = vg.raster(64, 64, px, () => {
  vg.box(0, 0, 64, 64);
  vg.on_click((x, y) => toggle(Math.floor(x), Math.floor(y)));   // viewBox units
});
... write into px, then
vg.raster_update(life, px);                            // copied in, repainted
vg.image(pngBytes, () => { vg.box(10, 10, 40, 30); vg.fit("contain"); });
ui.image(pngBytes);                                    // the picture as a widget
```

A raster is an AeVG image element (aether-ui's `vg.image`), so it is
transformable, hit-testable and has opacity like any shape, and the scene
repaints it on `raster_update`. The host copies the page's bytes (a
`Uint8Array` or `Uint8ClampedArray`; anything else is a `TypeError`), so
the page may reuse its array at once. Budgets, per page and provisional
(roadmap decision 9): 4096 on either dimension and 32 MB of pixels in total,
decoded images included, refused with a `TypeError` that says which; a
page's rasters are freed with the page. Page-scoped, no capability.
`site/raster.ts`, `site/terrain.ts` (demo 13) and `site/life.ts` (demo 14)
use it; `tests/spec_raster.ae`, `spec_terrain.ae` and `spec_life.ae` read
the pixels back. The bytes come from `contrib.quickjs`'s `arg_bytes`
(Aether 0.801.0; `asks/quickjs-typed-array-bytes.md`, resolved).

Where a Cosyne app writes `c.circle(30, 40, 18).fill("#c44").onClick(f)`, a
sae page writes `vg.circle(30, 40, 18, () => { vg.fill("#c44"); vg.on_click(f) })`.
A shape outside `vg.scene()`, or a modifier outside a shape, throws.
`vg.set_fill`, `set_stroke`, `set_opacity` and `set_text` change a shape
after the scene is built.
`site/vg.ts` is the demo, and `tests/spec_nav.ae` checks its colours
through the driver's canvas pixel route.

A page reaches only what `api_register_` (in `src/sae_host.ae`) installs in
its runtime: the language builtins, `print`, `ui`, `vg`, `http`, `storage`
and `browserContext`, plus `fs` and `shell` in app mode only, and the
`$sae` loader object its wrapper takes when it imports (whose `m` returns
only modules the page imported statically). QuickJS's own `std`/`os`
modules are not compiled in. There is no `load()`, no file system and no
process access.

Behind that, the host's page-facing functions are walled off from the rest
of the browser (the "kernel": fetching, the file system, the environment,
the lowerer, the engine's parse/run calls). Each one opens with its own
`seal except` line (Aether's compile-time seal,
`aether/docs/hide-and-seal.md`): it names everything from outside the
function that the body may use, and the body can name nothing else, at any
depth. The names are held to the gate spec's policy: a `basis` every
function may use (the engine, the argument helpers, the widget and scene
modules) and each namespace's own `reach` (its service, its helpers), so a
file read added to, say, `vg.set_fill`'s host function is a compile error,
and listing `files` there to make it compile fails `tests/check_gate.sh`.
The helpers a seal names carry the page veto, a `hide` line that takes the
kernel out of their scope, unless the spec lists them as kernel helpers
with a reason (the clocks, storage's files, opening a request, navigation).
`tests/check_page_veto.sh` checks that every page-reachable function has
its seal (all 302 since Aether 0.931.0, the six sqlite ones the last) and
that the compiler
enforces seal and veto; it is compile-time hygiene with a reviewed helper
set, not a security boundary (the sandbox around each page entry is that).

The effects a page can ask for live in their own modules,
`services/files`, `services/documents`, `services/clipboard`, `services/bus` (with `services/agent_auth` and `services/secure_channel`, copied from aeo), `services/shell`, `services/net` and `services/stdlib`
(the `sae:` library and the import hashes), each able to reach only its
imports: only `services/shell` can name the system URL opener.
`tests/check_layers.sh` holds each service to its import list.
[docs/architecture.md](docs/architecture.md) has the layers (kernel,
services, gate, page host, guest), how each line is held, and what comes
next.

`browserContext` is Tsyne's: `changePage(url)`, `back()`, `forward()`,
`reload()` and `currentUrl`. A URL resolves against the page that asked
(`/about` is origin-relative). Navigation happens on the next turn of the
event loop, after the page's JS returns, so a click handler can navigate away
from the page its button is on. Leaving a page clears its widget subtree and
frees its context; `tests/spec_nav.ae` checks the widget census stays flat.

Pages come over HTTP (10 s timeout, up to 5 redirects followed) or from a
file. A non-200 page still runs, so a server's own 404 page renders; the
status line under the toolbar shows the status and final URL.

## Build and run

The desktop build selects AppKit on macOS, GTK4 on Linux/FreeBSD and Win32
on Windows (MSYS2 MINGW64; `docs/windows.md`, which also runs the page server
in WSL). FreeBSD builds and tests as Linux does, with the differences in
`docs/freebsd.md`.
On Debian/Ubuntu, install the GTK4 build dependencies with
`sudo apt install build-essential pkg-config libgtk-4-dev libepoxy-dev`.

The sibling checkouts are reached through symlinks at the repo root:

| link | points to | why |
|---|---|---|
| `aether-ui` | `../aether-ui` | the toolkit; its `backend/` is compiled into sae |
| `ui` | `aether-ui/ui` | so `import ui` resolves: aetherc looks up imports from the project root |
| `vg` | `aether-ui/vg` | the same for AeVG's window part (`import vg.live`) |
| `lib/vg` | `aether-ui/deps/ae2d/vg` | AeVG's drawing layer (`import vg`), which moved into ae2d in aether-ui 324cbd29; the two `vg` folders are one package. With an older aether-ui it points at nothing, and `vg` has it all |
| `ae2d` | `aether-ui/deps/ae2d/ae2d` | the 2D core vg draws with (`import ae2d.*`), aether-ui's submodule |

The `aether-ui` checkout needs its submodules: `git -C ../aether-ui submodule
update --init` (`./bootstrap.sh` does it when they are missing). Run it again
after pulling aether-ui if the submodule moved.

```sh
./build.sh                     # target/build/bin/sae
target/build/bin/sae pages/hello.js
target/build/bin/sae site/algos.ts    # algorithm theatre, including its local imports
SAE_NO_WINDOW=1 target/build/bin/sae pages/hello.js   # build the page, print timings, exit
```

In the address bar, local paths are relative to the working directory, as
on the command line. Pressing Go on `site/algos.ts` loads that same file.
Links within a page still resolve relative to that page's directory.

A development page server maps `/about` to `site/about.js`, serves
`site/404.js` with status 404 for unknown paths, and answers `/old-home` with
a 302:

```sh
(cd tools && ../../aether/build/ae build pageserver.ae -o ../target/pageserver)
target/pageserver site 8090 &
target/build/bin/sae http://127.0.0.1:8090/
```

It listens on 127.0.0.1 only; a third argument names another host
(`target/pageserver site 8090 0.0.0.0` for every interface). One that cannot
take its port (another server has it) says so and exits 1
(`tests/check_pageserver.sh`).

`./build.sh` uses the Aether tree at `$SAE_AETHER_HOME` (default `../aether`)
and the aeb in `target/toolchain/bin` if present. The engine is that tree's
`contrib/quickjs` (merged in aether#2418, after the 0.774.0 release), whose
QuickJS amalgamation `./build.sh` fetches into the tree if it is missing.

To drive the window over HTTP with the AetherUIDriver:

```sh
AETHER_UI_WITH_DRIVER=1 ./build.sh          # target/build/bin/sae-driver
AETHER_UI_TEST_PORT=9333 target/build/bin/sae-driver pages/hello.js &
curl -s localhost:9333/widgets
curl -s -X POST localhost:9333/widget/9/click
```

The driver build is a separate binary because the control server must not
ship in `sae`.

### 3D scenes: `gfx`, drawn by a GPU helper

```ts
const scene = gfx.scene(640, 480);             // at most 4 a page, 4096 px each way
vg.scene("0 0 640 480", 640, 480) { gfx.view(scene); }   // where its pictures show
gfx.submit(scene, batch);                      // a Uint8Array: the frame's ONE batch
gfx.stats(scene);                              // { frame, meshes, draws, bytes, drawn, pictures, picture_frame, draw_ms, frame_ms, error, ... }
gfx.free(scene);                               // its view goes blank, its pixels back to the page; or leave it: a page's scenes go with the page
```

A page describes its 3D frame in one buffer a frame, in ae3d's
`ae3d.batch` layout (version 3: the eye's view and lens, the tone mapping
and fog, the lights (ambient, hemisphere, directional and spot, two of them
casting shadows or projecting maps), the textures new since as image files
the GPU helper decodes, each draw's world matrix, material, map and shadow
flags, the meshes new or changed since with their vertex colours if they
have them, or as lines; aether-lang-dev/ae3d#1110, version 2 was #1109,
version 1 #1102);
no shader text, path or GPU handle comes from the page (`docs/gpu-pages.md`):
a draw names one of ae3d's own materials, the fifth its hand-made copy of
the one ShaderMaterial it draws, three.js's webgl_lights_hemisphere sky
(aether-lang-dev/ae3d#1111).
three.js's `AeRenderer` (aether-lang-dev/three.js, branch `sae-port`) writes
it, so a three.js page runs as it is. The host checks the whole batch and
holds it to the page's budgets (256 meshes and a million vertices over its
scenes, 64 textures a scene, 4096 draws and 16 MB a batch), else a `TypeError` that says why,
with nothing changed.

sae does not link ae3d. **sae-gfx** (`gfx/`, built by `gfx/build.sh` beside
sae) does the drawing in a process of its own, over std.ipc, and sends each
picture back; `gfx.view` shows it. Nothing waits in the page: a picture
comes a tick or more later, and `gfx.stats` says when (`drawn`,
`picture_frame`). A helper that dies or hangs loses its scenes
(`gfx.submit` throws why) and the browser goes on; the next `gfx.scene`
starts a new one. No process sandbox can hold a GL driver yet
(`docs/gpu-pages.md`, "Containment"), so the helper runs only when sae is
started with `--uncontained-gfx`, and says so; without it scenes are checked
and counted, not drawn. A scene's size is fixed when it is made, so a page that follows the
window (`ui.on_resize`) frees it and makes another, with a new
`gfx.view` in the same `vg.scene` (`vg.into`, `vg.resize`); the freed
scene's view gives its pixels back to the page's 32 MB of rasters
(three.js's `sae-port/cube/page`). `site/gfx.ts`; `tests/spec_nav.ae`'s "gfx";
`tests/spec_gfx_service.ae`.

### App mode: a folder of pages as an installable app

Tauri's model, on sae: the same engine without the browser chrome, the pages
bundled with it. `sae --app <dir>` opens `<dir>` as an app: no address bar,
no Back/Forward/Reload, the window titled and sized from `<dir>/app.json`:

```json
{ "name": "Sae Tasks", "start": "/", "width": 480, "height": 420,
  "capabilities": { "http": ["https://api.example.com/repos/", "https://*.example.com/"] } }
```

(all optional). `name` titles the window, `start` is the first page (an
app's own: `app:/`-relative), `width` and `height` size the window,
`memory` is its pages' heap in MB (32, a web page's, to 2048; a
spreadsheet of 100,000 cells wants some hundreds; `SAE_PAGE_MEM`, in
bytes, still comes first), and `capabilities` grants what the app may do
beyond its pages (below).
`capabilities.http` is the app's whole network, a list of URL prefixes
after Tauri's HTTP-plugin scopes:

- **Absent or empty, no network at all** (deny by default): `http` is not
  available to its pages, and a page that requires it is refused at load.
- A URL is allowed if a prefix covers it: first its server, then its path.
  Scheme, host and port must match exactly, a default port being the same
  as writing it (`https://h/` is `https://h:443/`; `http://localhost:8091/`
  is not `http://127.0.0.1:8091/`), compared parsed, not as text, so
  `https://h.com` does not cover `https://h.com.evil.test/`. Then the path
  (and query) must start with the prefix's path as written; a path with a
  `.` or `..` segment is refused. `https://*.example.com/` covers any one
  leftmost label (`api.example.com`, not `example.com` or
  `a.b.example.com`); the rest must have two labels, or be `localhost`. An
  entry sae does not understand allows nothing, and is reported at start.
- It is checked in `services/net`, the one place sae opens a request,
  before any name is looked up or socket opened, and again on every
  redirect hop (sae follows redirects itself). A refusal is `res.ok` false
  with `this app may not reach <url> (app.json capabilities.http lists
  what it may)` in `res.error` (`redirected to <url>: ...` for a hop), and
  is logged once on the console.
- `app:/` pages are not network: they load and navigate whatever the list
  says, and an app loads no page from anywhere else (`start` included).
- Browser mode has no list: a web page reaches its own origin, sought or
  not, and another origin only if it seeks `outgoing-http` and with that
  origin's consent (the CORS-alike, "Browser security
  rules").

`capabilities.sqlite` gives an app databases it owns, by name, the engine
being Aether's `contrib.sqlite` (the same one LisMusic builds for Android):

```json
"capabilities": { "sqlite": { "notes": { "migrations": ["db/001_init.sql", "db/002_tags.sql"] } } }
```

- **The name is the handle.** A page says `"seeks database notes";` and
  gets `sqlite.notes`; sae decides where the file lives (the app's storage
  folder, keyed per installed app as `storage` is, under `.sqlite/`), and no
  page ever names a path. An unsought database is absent; one app.json does
  not declare is refused at load (`seeks database nope, which this app's
  app.json does not grant`).
- **Migrations are sae's job.** At start, before any page runs, sae applies
  in order the listed scripts (paths inside the app, each a file of SQL,
  several statements allowed) the database has not seen, each in a
  transaction, recording it in `_sae_migrations`. A migration that fails
  keeps nothing and refuses the app with the reason (`sqlite notes:
  migration db/002_tags.sql failed: no such table: x`, in the window and on
  the console, exit status 1 under `SAE_NO_WINDOW`). Small starter data is
  just `INSERT`s in a migration.
- **One actor per database.** `all`, `get`, `run` and `transaction` return
  promises; each call is a job on the database's own Aether actor, off the
  UI thread, run in the order the page made them, its answer delivered on
  the UI thread (the http pattern). A slow query never freezes the window.
  A transaction holds the database: calls from other callers wait until it
  ends (the page's own plain calls join it), and a page left mid-transaction
  has it rolled back before anything else runs.
- **Values are parameters.** `?` with an array, `$name` with an object; a
  count that does not match the statement is an error, not a `NULL`. One
  statement per call. Rows come back as plain objects, `INTEGER` as a
  number, `REAL` as a number, `TEXT` as a string, `NULL` as `null` (`BLOB`
  as text in this version).
- **Escape routes off, in the engine.** Every connection has an authorizer
  that denies `ATTACH`, `DETACH` (so `VACUUM` too, which attaches a file:
  in place or `INTO`), `load_extension()` and the directory PRAGMAs
  (`temp_store_directory`, `data_store_directory`); `SQLITE_LIMIT_ATTACHED`
  is 0 and extension loading is off. A refused statement rejects with
  `not available to an app: a database is one file (...)`. This is the
  engine's answer, not a reading of the SQL: a statement handed to
  `contrib.sqlite` on the same connection is refused the same way
  (`tests/spec_sqlite_service.ae`).
- Not yet (`docs/page-services.md`, 6): bundled read-only databases and
  large seeds (versions 2 and 3), binary columns, a page-named database.

`natives` gives an app its own compiled code (`docs/natives.md`): Aether
modules in the app, declared in app.json with the functions a page may
call, each checked to need no capability at all (it computes, and reaches
nothing), and compiled into a sae of the app's own by
`tools/saehost.sh <dir>` (`target/hosts/<name>/target/build/bin/sae`).
Nothing is loaded at run time, so the same holds where no code may be
loaded (iOS). A page that seeks `native <name>` gets `natives.<name>`; on a
sae without the module, a page that can do without it has no `natives`.

Pages are `app:` URLs, mapped like the dev page server maps
a site: `app:/about` is `<dir>/about.ts` (or `.js`), `app:/` the index, a
missing page the app's own `404.ts` if it has one. `browserContext` works as
in the browser, and an app navigates only among its own pages: anything else
is refused and the page stays.

`tools/saepack.sh <dir>` packages it as a macOS `.app` (into `target/apps/`):
sae's binary, the pages under `Contents/Resources/app`, where the binary finds
them and starts in app mode with no arguments, and the non-system dylibs sae
links (Homebrew's OpenSSL, nghttp2, pcre2) copied into `Contents/Frameworks`
with their load paths rewritten, so it runs on a Mac without Homebrew. Signed
ad hoc; not notarized. `apps/tasks` is the small example
(`SAE_TEST_APP=apps/tasks tests/run_spec.sh spec_app` its spec). Three
more show an app's backend on a socket, each with a README and a spec:
`apps/docstats` (a file the person picks, read by a backend that may open
none), `apps/rexxconsole` (Rexx in a contained backend, with a time limit,
Cancel and a kill switch) and `apps/treewalk` (a long job pushing events,
with back-pressure, cancel, navigation and a crash). Two real
apps are ported: `examples/pomatez`, a Pomodoro timer from Electron/Tauri
(7.6 MB packaged), and `examples/gitify`, GitHub notifications from Electron
(7.7 MB), which talks to the GitHub API over sae's actor-backed http and is
specced against a mock GitHub Enterprise API in the page server. Each has a
README saying what is ported and what is not yet. `examples/README.md`
indexes the rest, ported from Tsyne's example apps with their licences kept.

`tools/saepack-android.sh <dir>` packages the same folder as an Android APK
(into `target/apps/`), through aether-ui's `tools/android-apk.sh`: sae built
as the library Android's activity loads, its Aether `main()` the entry as on
the desktop, and the pages packed as assets that the backend copies out to an
`app/` folder in the directory it runs the app in, where a sae started with no
arguments looks for them. `AETHER_UI_WITH_DRIVER=1` links the AetherUIDriver.
An app without `capabilities.http` gets an APK without the INTERNET permission
(`ANDROID_NO_INTERNET=1` to android-apk.sh), except with the driver, which is
a socket server and needs it.
Pages load from the bundle; an `https:` fetch from a page needs a TLS-capable
cross build (aether-crossbuild's sysroot), which the APK does not have yet.

### Testing pages: saedriver

Tsyne tests pages with `TsyneBrowserTest`; sae's equivalent is
`tests/lib/saedriver.ae`, built on aether-ui's AetherUIDriver client
(`aether-ui/tests/lib/uidriver.ae`). Specs are Aether programs using
`std.spec`, and they drive the browser as a person would: through the
address bar, the chrome's buttons and the page's own widgets.

| Tsyne | saedriver |
|---|---|
| `getTestUrl(path)` | `test_url(path)` |
| `navigate(url)` | `navigate(url)` (address bar, then Go) |
| `back()`, `forward()`, `reload()` | the same, via the chrome's buttons |
| `waitForNavigation()` | `wait_for_url(url)`, `wait_for_page(text, status)` |
| `getCurrentUrl()`, `assertUrl(url)` | `current_url()`, `assert_url(url, msg)` |
| `screenshot(path)` | `screenshot(path)` |
| `addPages`, `createBrowser`, `cleanup` | `tests/run_spec.sh` |

Beyond those: `click(label)`, `set_field(text)`, `has_text`, `assert_text`,
`assert_no_text`, `status_code`, `widget_count` (for leak checks), the vg
canvas (`vg_px_x`/`vg_px_y` map viewBox to pixels, `vg_click`, `vg_pixel`,
`wait_for_vg_pixel`) and the page's console (`wait_for_console`). Waits poll
for up to 3 s; nothing sleeps blind.

```sh
tests/run_spec.sh                 # tests/spec_nav.ae against site/
SAE_TEST_START=site/algos.ts tests/run_spec.sh spec_local_nav  # local address bar and history
tests/run_spec.sh my_spec ../my-site
```

The launcher starts `target/pageserver` on the site and `sae-driver` on port
9222 (uidriver's), then runs the spec with both driver modules on
`AETHER_LIB_DIR`. `lower/run-tests.sh` runs the lowerer's tests (needs `target/saelower`).

## Status

Done: the spike (five builders through the context stack, click handlers held
as GC roots, per-phase timings; numbers in `docs/spike-results.md`), HTTP
fetch, history and navigation, browser chrome, the page-dialect lowerer. Not
yet: more of the `ui` surface, the bytecode cache,
`class` in the dialect. Windows builds and passes 56 of
`tests/run_all.sh`'s 62 (`docs/windows.md` has the other six).

## Licence

MIT (`LICENSE`), Copyright (c) 2026 Aether Contributors collectively, as
aether-ui. Demo 18, the spreadsheet, moved to RexxJS/example-app-spreadsheet
on 2026-10-14 (its `app/`, MIT there too), with RexxJS's vendored copy;
that repository is now aether-lang-dev/spraedsheet.
