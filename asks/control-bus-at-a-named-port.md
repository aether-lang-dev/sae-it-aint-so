# Ask (from RexxAE): the control bus at a named port, as the outside world sees an app

**DECIDED and BUILT (Paul, 2026-12-21):** 1, the port: `PORT_FOR(controlBus.name)`.
2, the key: (b), the courier file stays, for the key. 3, the wire: none of
(a)-(c) as such: `rexx` runs a person's Rexx locally (`rexx repl`), keeping the
variables there, and each `ADDRESS` command is one request whose `RC` and
`RESULT` come back; it speaks Draw's wire and sae's bus, telling them apart by
where the key came from. sae: `docs/control-bus.md` rule 3 and decision 7,
`services/portname`, `spec_app_bus`.

Written 2026-12-21 from RexxAE, for Paul to decide. Nothing in sae had
changed then. Three decisions are needed (at the end); each reverses or extends
something `docs/control-bus.md` decided on 2026-10-14.

## Motivation

RexxAE's remote example (`examples/remote`, at RexxAE `1cdbff7`) now has
one command-line controller, `rexx`, and an application, Draw, that is
reached only at a port:

```sh
DRAW_KEY=... ./build/draw/draw --port:draw shapes.txt      # 127.0.0.1:40406
./build/rexx send --port:draw row.rexx                     # Rexx, run in Draw
./build/rexx script.rexx      # a script, run here, with ADDRESS "port:draw" AUTH "draw" AS DRAW
```

`--port:NAME` is the port-calculator formula (`PORT_FOR`, a RexxAE builtin):
both ends work the number out from the name, nothing is written and
nothing is looked up. The key is the only protection: every frame each way
is sealed (aeo's `secure_channel`, as the bus does), and the key comes from
a reference (`--port:draw` reads `DRAW_KEY`; `--auth:REF` names another).

Spraedsheet is still reached the other way, by its name through sae's
courier file: `rexx at Spraedsheet FILE`, or `ADDRESS "Spraedsheet" AS
SHEET` in a script. That mixes two worlds. From outside the machine's
process list shows two processes, `rexx` and sae; "Spraedsheet" is a
plugin sae hosts in a sandbox, not something a process outside can address.
What it can address is sae, at a port.

Paul's framing (2026-12-21): inside sae the address name is not a port at
all. `spreadsheet` (`controlBus.name` in Spraedsheet's `app.json`) is a bus
name a page serves, and in time other pages reach by option (b)'s
`browserContext.post(name, ...)`. The port is sae's automatic adaptation of
that name for the outside world: sae knows from `app.json` what it should
listen at for Rexx from outside, and hands each request to the page that
serves the name.

## What is asked

That sae, in app mode with `--control-bus`, listen at
`127.0.0.1:PORT_FOR(controlBus.name)` (14919 for `spreadsheet`), so that
from outside Draw and a sae app look alike:

```sh
./build/rexx send --port:draw ...           # Draw, a process of its own
./build/rexx send --port:spreadsheet ...    # sae, which hands it to the page serving "spreadsheet"
```

and a script run by `rexx` names both the same way:

```rexx
ADDRESS "port:draw" AUTH "draw" AS DRAW
ADDRESS "port:spreadsheet" AUTH "spreadsheet" AS SHEET
```

RexxAE would then drop its by-name lookups (`rexx at NAME`, `ADDRESS
"<name>" AS X`, and `examples/remote/courier.ae`, which only reads sae's
courier file now). No RexxAE engine change is needed: the engine records an
ADDRESS target and its AUTH and leaves their meaning to the host
(`rexxae_environment_target`, `rexxae_environment_auth`), so `port:` can
mean a TCP port to `rexx` and, later, a bus name inside sae.

## Decisions needed

1. **The port.** Rule 3 binds port 0 and publishes the address in the
   courier file ("a port nobody chose": another program cannot take a
   known port first). Asked: `PORT_FOR(controlBus.name)` instead, the
   choice Draw made. A squatter on the port then gets nothing: it cannot
   open a client's frames, and its answers do not open with the key, so the
   client says so (RexxAE's process tests hold this with a squatter). Two
   apps can land on one port (the formula has 64k values); the second does
   not listen and says so, as a second Draw on the same port does.

2. **The key.** Rule 4 makes a fresh key at each launch, delivered only by
   the courier file, never in argv or the environment. Draw takes a key
   reference instead (an environment variable named after it, in
   RexxAE's `examples/remote/secrets.ae`, one function for a developer to
   replace with a keychain or a vault). Either:
   - (a) sae takes a key reference too (`--control-bus --auth:REF`, the
     bus name by default): one rule for every app, and no file; or
   - (b) the courier file stays, for the key alone, at the fixed port: rule
     4 holds, and a client reads the file only for the key.

3. **One wire.** sae's bus is sealed HTTP, a request at a time
   (`POST /api/<name>`, `{"command"}` in, `{"success", "result",
   "errorCode"}` out), with no variables kept between requests. Draw's is
   sealed lines on one connection that it keeps open, with a session per
   connection, so `rexx send do 'x = 1' do 'SAY x'` and its `repl` keep
   variables. For `rexx send --port:X` to reach both, one of:
   - (a) `rexx send` speaks both wires and tells them apart (it already
     has sae's client, `examples/remote/sheetbus.ae`);
   - (b) Draw moves to sae's wire and gives up keeping variables between
     requests; or
   - (c) sae's bus gains a session-keeping mode, a connection kept open.

## Not asked

- Option (b), messages between pages, stays as decided: later. This ask
  only says what its names would be: the same names the outside world
  reaches as ports, with no port inside sae.
- Browser mode has no bus (rule 1) and registers nothing with the
  operating system; that does not change.
- Linking RexxAE into sae is not needed for any of this: the bus forwards
  text, and the page's RexxJS runs it.

## References

- sae `docs/control-bus.md` (rules 3 to 5; section 5's decisions 1, 3, 5)
- sae `services/bus/module.ae`
- RexxAE `examples/remote/README.md`, sections "The port and the key" and
  "See also: Spraedsheet"; `tools/test_remote.sh` (the squatter checks)
