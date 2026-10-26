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

The Playwright harnesses (`tools/e2e-*.mjs`, found by `e2e-all.mjs`, so no
count is written here to go stale) drive the page. Every one of them replaces
`window.fetch` with a fixture, including `e2e-verify`: nothing in this suite
ever calls UCSC. A check against the live API is still worth running by hand,
and it has to be run on the development machine - see the end of this section.

They need installed browsers, and there are three places with three different
answers:

- **The development machine** - all three engines, and the only place a call
  to the real UCSC API works.
- **A cloud container with Playwright preinstalled** - all three engines too,
  once the account's egress allow-list lets `cdn.playwright.dev` through:
  `node /opt/npm-tools/node_modules/playwright/cli.js install firefox webkit`
  takes about a minute each and needs no system packages (they were expected
  to, and did not). `crisporPaper` clones there as well, so `validate-eff`
  runs. Copy the tree in (`tar czf` excluding `.git`, `node_modules`,
  `crisporPaper`, `logs`) and run from the copy. Two traps: the harnesses need
  `acorn` and `acorn-walk`, and `npm i` of anything resolves the whole lock
  file, which installs `playwright` locally and shadows the preinstalled one -
  whose browser build is a different number, so every harness dies on
  "Executable doesn't exist". `rm -rf node_modules/playwright*` after
  installing, so the import falls through to the preinstalled copy.
- **The Linux VM beside the editor** - no browser, and no route to install
  one. Everything that is not a harness runs there.

```
npm run check:log      # everything, e2e on chromium, smoke on all three
npm run e2e:firefox    # every harness on firefox
npm run e2e:webkit     # ...and on webkit
npm run serve          # the preview server, port 5500 (Windows PowerShell)
```

`serve` is an npm script rather than a sentence telling someone to run
`serve.ps1`, because the NPM Scripts panel's play button is reachable by an
assistant that cannot type into a terminal - and a browser check against a
server nobody started is the commonest reason one gets skipped. For the same
reason `.vscode/tasks.json` starts it on folder open, which VS Code allows
only after the one-off "Allow Automatic Tasks in Folder" prompt is answered.
A server started inside the Linux VM is no substitute: its localhost is a
different machine from this one's, measured at 200 inside the VM and
ERR_CONNECTION_REFUSED from the browser on the desktop.

Each writes to `logs/<script>[-<engine>].txt` as it goes, so a run that hangs
still leaves what it reached. `logs/` is git-ignored. Read the file rather
than the terminal scrollback - that is what it is for.

`validate-eff` is skipped unless `crisporPaper` is cloned beside this
repository. The script says so and continues; that is not a failure.

Nothing in a container can reach UCSC, even with every domain allowed:
measured through the egress proxy, node, curl and a browser page all come back
"upstream request failed". So the one check that calls the real API runs only
on the development machine:

```
npm run contract       # does UCSC still send what the site reads?
```

`tools/contract-ucsc.mjs` exists because every harness mocks `fetch` - the day
the API renames a field or drops a track, every harness stays green and the
site is broken for everyone. It also asks whether `tools/synth-gene.mjs` still
imitates a real record, which is what keeps the mocked harnesses meaningful,
and whether an intronless gene is still annotated as one, which is the only
real-data check behind the "no exon is recommended" message. `npm run check`
runs it with `--optional`, so it says why it skipped and continues; run it
alone and a missing route is a failure.

## CI

`.github/workflows/ci.yml` says what runs where, and why. In short: every push
and pull request gets the static checks (audit, prose, unit tests - about two
minutes); every harness on three engines, the smoke file, `validate-eff` and
the UCSC contract run on Mondays, or on demand with "Run workflow" on the
Actions tab. The repository is private and the account's Actions minutes run
out each month, which is the whole reason for the split: a full matrix on
every push would have spent a month's allowance in about a week.

So the full suite on your own machine or container before pushing is not
optional - CI does not do it for you on a push.

**Check the Actions tab before believing a green push.** The workflow was
disabled by hand after its only run, on 2026-10-13, was refused for billing
("recent account payments have failed or your spending limit needs to be
increased"). The allowance comes back at the start of each month, but a
workflow disabled by hand does not re-enable itself: Actions, CI, "Enable
workflow".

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

## Who runs the commands

Run them. The folder is connected to this session, so editing, installing,
testing, committing and pushing all happen from here - the owner does not want
commands handed to him to paste, and said so twice.

Give a PowerShell command ONLY when there is no other way: the session is
linked to a different machine from the one holding the files, and the work has
to happen on that other machine. That is the whole exception, and it is a last
resort rather than a shortcut - it cost an afternoon the day it was used,
because a divergent checkout had to be diagnosed one pasted command at a time
instead of in one pass.

When it is unavoidable: PowerShell 5.1, explicit paths, one command per line,
and say what each one does before it runs. Two traps measured there:
`{` and `}` are PowerShell syntax, so a git revision needs quoting
(`git diff "stash@{0}"`, not `git diff stash@{0}`); and `>` writes UTF-16,
which corrupts a patch - redirect through `cmd /c "... > file"` instead.
If `npm` fails with "l'exécution de scripts est désactivée", that machine's
execution policy blocks `npm.ps1`: call `npm.cmd` rather than changing a
security setting on someone's computer.

## Git

A fine-grained token lives in `.git/vm-credentials`, outside version control,
and is passed per command. It is scoped to THIS repository only - Contents and
Workflows, read and write - and must stay that way: one token per repository,
so a credential sitting in plain text on the development machine can never
reach another project's code, or the CI that holds its secrets. It was
briefly created for every repository the owner has, which is the reason this
paragraph exists.

```
git -c credential.helper= -c "credential.https://github.com.helper=store --file=$PWD/.git/vm-credentials" push origin main
```

Scoped to github.com, not a bare `credential.helper=store`. The bare form
answers EVERY host that asks for a password, and in a sandboxed session the
egress proxy asks on each command: ten proxy credentials, each carrying the
base64 of the shell command that produced it, piled up in this file beside
the token before anyone looked.

Pull before working: more than one session commits here, and the local
checkout has already been two commits behind without saying so.
