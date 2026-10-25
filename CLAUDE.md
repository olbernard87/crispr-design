# Working on this repository

Conventions that are enforced by the test suite but not written anywhere a
newcomer would look, so each one was learned the same way: by breaking it and
being told. The suite is the authority; this file only saves you the round
trip.

## The loop, in order

```
node tools/stamp.mjs        # re-stamp the build hash after ANY source edit
node tools/test.mjs         # unit assertions
node tools/audit.js js      # imports resolve, no cycles
node tools/prose.mjs        # every number the interface states comes from code
```

`js/version.js` carries a hash of every js, css and html source file, and the
suite recomputes it. Forget `stamp.mjs` and the run fails with "...and matches
the current source", which is the suite telling you the build identifier no
longer identifies the build.

Before pushing, the whole thing, including the browser harnesses:

```
npm run check:log
```

## Where the browser harnesses can run

Seventeen Playwright harnesses drive the page, most against a mocked fetch and
`e2e-verify` against the live UCSC API. They need an installed browser, and
there are three places with three different answers:

- **The development machine** - all three engines, and the only place
  `npm run e2e:firefox` / `e2e:webkit` work.
- **A cloud container with Playwright preinstalled** - chromium only, and
  that is enough for `audit`, `prose`, `test` and all seventeen harnesses. Copy
  the tree in (`tar czf` excluding `.git`, `node_modules`, `crisporPaper`,
  `logs`), then run from the copy. Two traps: the harnesses need `acorn` and
  `acorn-walk`, and `npm i` of anything resolves the whole lock file, which
  installs `playwright` 1.56.1 locally and shadows the preinstalled one -
  whose browser build is a different number, so every harness dies on
  "Executable doesn't exist". `rm -rf node_modules/playwright*` after
  installing, so the import falls through to the preinstalled copy.
- **The Linux VM beside the editor** - no browser at all, and the Playwright
  CDN is blocked on the allow-list, so `npx playwright install` fails there
  and the harnesses cannot be made to run by trying harder. Everything that
  is not a harness runs there.

```
npm run check:log      # everything, e2e on chromium, smoke on all three
npm run e2e:firefox    # the seventeen harnesses on firefox
npm run e2e:webkit     # ...and on webkit
```

Each writes to `logs/<script>[-<engine>].txt` as it goes, so a run that hangs
still leaves what it reached. `logs/` is git-ignored. Read the file rather
than the terminal scrollback - that is what it is for.

`validate-eff` is skipped unless `crisporPaper` is cloned beside this
repository. The script says so and continues; that is not a failure.

The preview server is `npm run serve` (Windows PowerShell, port 5500). It is
an npm script rather than a sentence telling someone to run `serve.ps1`,
because the NPM Scripts panel's play button is reachable by an assistant
that cannot type into a terminal - and a browser check against a server
nobody started is the commonest reason one gets skipped.

## What the suite will refuse

- **The author's name** outside the places a byline belongs (README, NOTICE,
  CITATION.cff, the footer credit, the Apache header). The scan walks the
  whole repository including markdown, so a path containing the user name
  fails it too. Write paths relative to the repository root.
- **Eight gene symbols** scrubbed on purpose: together they were a lab's
  target list, readable before publication. Two others stay, with their
  reason recorded, because their measurements carry the coordinates that
  produced them. `tools/test.mjs` holds both lists.
- **A hand-rolled plural.** `sF` (French: plural from 2) and `sE` (English:
  plural for everything but 1) are exported from `js/core/i18n.js`. A
  `n>1?"s":""` written by hand in a message is how the English half goes
  wrong unnoticed - it reads "0 usable guide".
- **A frozen status message.** `say()` takes `(fr)=>...`, never `()=>...`, or
  a language switch cannot redraw it.

## Rules the suite cannot see, and the code expects anyway

- **A display cap is not a data cap.** Slice in the renderer, never where the
  result is stored: the exports read the same array, so a cap at the source
  silently drops rows from the workbook. Say how many of how many are shown.
- **A comment explains the defect, not the code.** Nearly every comment here
  records what went wrong, what was measured, and why the fix is shaped the
  way it is. Match that, with the numbers.
- **An assertion states a rule, not an instance.** "render.js rolls no plural
  of its own" outlives the two strings that were wrong today.
- **Commit messages are in French, without accents**, and say what was
  broken before what was changed.

## Layering

`js/bio/` reaches nobody. `js/io/` and `js/ui/` may import from it; the
reverse would close a cycle, and `tools/audit.js` fails on one. Reading a form
field belongs to `js/ui/` - the layer that owns the control - not to the
module that consumes the value. A button means "do it with what the form says
now"; an event emitted programmatically must leave the caller's own state
alone, because the harnesses emit those events themselves.

## Git

A fine-grained token limited to this repository lives in
`.git/vm-credentials`, outside version control, and is passed per command:

```
git -c credential.helper= -c credential.helper="store --file=$PWD/.git/vm-credentials" push origin main
```

Pull before working: more than one session commits here, and the local
checkout has already been two commits behind without saying so.
