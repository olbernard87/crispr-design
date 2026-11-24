# crispr-design

Guide-RNA design for CRISPR experiments, as a single self-contained page.
Intended to run at **crispr-design.fr**.

No build step, no server, no account, no tracking. Open `index.html` and it
works. Every calculation runs in the browser; the only outbound requests go to
public scientific APIs: the UCSC Genome Browser, for transcripts and
sequences, and UniProt, for protein domains.

## What it does

| Tab | Purpose |
|---|---|
| **Design** | Picks the target exon on biology rather than position, scans it for protospacers, and ranks the survivors. |
| **Guide** | Reverse lookup: paste a spacer, find out what it actually targets. |
| **Primers** | PCR primers bracketing the cut, for Sanger reading by ICE or TIDE. |
| **Excision** | Two-guide exon removal, the fallback when no single guide will do. |
| **Base editing** | CBE/ABE targets — premature stop (iSTOP) or splice-site disruption, no double-strand break. |
| **Prime editing** | pegRNA design: spacer, scaffold, RTT and PBS, with PE3/PE3b nicking guides. |
| **RT-qPCR** | Primers on the spliced mRNA to measure knockdown. |

Species: human (hg38), mouse (mm39), rat (rn7).

Nucleases: SpCas9, SpCas9-HF1/eSpCas9 1.1, SpG, SpRY, SaCas9, SaCas9-KKH,
AsCas12a/LbCas12a. Each exon is scanned with all seven so the choice of enzyme
is made against the actual target sequence rather than by reputation.

## What it deliberately does not do

- **It does not search off-targets.** No browser can align genome-wide. The
  site ranks candidates, you run them through CRISPOR, and you bring the
  Guides and Off-targets tables back. The off-target file routinely inverts
  the ranking, which is the point of insisting on it.
- **It does not produce epegRNAs.** The stabilising 3' motif needs a linker
  computed by PegLIT, not invented.
- **It does not predict prime-editing efficiency.** No published model
  transfers between cell types with useful reliability.

## Layout

One page, native ES modules, no build step. `index.html` is markup only; the
logic lives in `js/` under a strict downward dependency rule. See
[ARCHITECTURE.md](ARCHITECTURE.md) — and `node tools/audit.js`, which fails if
that rule is broken.

Because it uses ES modules, the page must be **served over HTTP**; opening the
file directly will not work. Any static server does, including GitHub Pages.

## Verifying it

`verify.js` is an independent harness: it re-derives transcripts, nuclease
geometry and pegRNA geometry straight from UCSC sequence without reusing a
single function from `index.html`. If both were wrong in the same way,
agreement would prove nothing.

Open the page, then in the browser console:

```js
const s = document.createElement("script"); s.src = "verify.js"; document.body.appendChild(s);
```
```js
await VERIFY.all()
```

32 checks across three species, both genomic strands, all seven nucleases and
all four edit kinds, plus six malformed inputs that must stay refused.
Anything other than `failed: 0` is a regression.

### Across three browser engines

Re-measured 2026-11-24, in a Linux container, over all 22 harnesses. The
figures below are counts of assertions, not of harnesses, and they move with
the suite - this table has been behind twice already, saying 14 harnesses in
October and 21 five days ago, both true when written:

| | smoke | the 22 e2e harnesses |
|---|---|---|
| Chromium | 70 / 70 | 1019 / 1019 |
| Firefox  | 70 / 70 | 1005 / 1005 |
| WebKit   | 70 / 70 | 1019 / 1019 |

The October run was on **Windows**, with `npx playwright install chromium
firefox webkit`; these are Linux. Playwright's WebKit is not Safari on iOS on
either platform, which the paragraph below is about, so the Windows run is
worth repeating on the machine that has it.

```
npm run smoke:all                       # the boot suite, every installed engine
$env:ENGINE="firefox"; npm run e2e      # the e2e harnesses, one engine at a time
$env:ENGINE="webkit";  npm run e2e
```

Firefox runs fourteen fewer assertions than the other two: Playwright's
Firefox cannot emulate a mobile device, so `e2e-mobile` skips its two touch
viewports and says so rather than failing.

This matters most for WebKit, which is Safari on iOS — the engine nobody can
test from a Linux container, and the one `e2e-mobile`'s screen-size checks are
actually about. Two harnesses failed there the first time, and the cause is
worth remembering: `ctx.grantPermissions(["clipboard-read","clipboard-write"])`
does not validate the names when called. It returns, and the context applies
them when a page is created — so the throw comes out of `newPage()`, past any
`try/catch` around the call that caused it.

### Against measured efficiency

`tools/validate-eff.mjs` is a different question: not "is the code correct"
but "is the ranking worth anything". It re-runs the published evaluation of
on-target predictors against the shipped modules, over 18,568 guide×dataset
observations — 16,124 distinct sequences — across 11 datasets, nine of which
reproduce a published correlation and are the only ones averaged. It
first reproduces those nine to within 0.001, then
reports what the score is worth — including the finding that the
out-of-frame term does not pay for itself. **`VALIDATION.md`** holds the
numbers, the procedure, the datasets and what none of it shows.

## Citing it

If this tool contributed to published work, cite it. `CITATION.cff` at the
root carries the reference, which is what GitHub's **Cite this repository**
button renders as APA and BibTeX. The site's footer button **Copy the
citation** hands over the same line with the running build in it:

> Bernard O. crispr-design: guide RNA design in the browser. Version 1.0.0
> (build …, …). https://crispr-design.fr

State both numbers. The **version** is what the reference names; the **build**
is a hash of every source file, so it pins the exact code a result came from
even between releases. The footer carries all three — the version, the
date and the build — because a reader who cannot see which build is on
screen cannot tell a page loaded minutes ago from one left open since
yesterday. Cite the version; quote the build when a result has to be traced.
That button and every exported workbook carry both as well.

**There is no DOI yet, and no placeholder pretending otherwise.** Archiving a
release on Zenodo (which hooks onto GitHub releases) mints one, and makes the
reference survive the domain lapsing — which matters, because a methods
section outlives a website. Once it exists, two places change and nothing
else: the `DOI:` line in `CITATION.cff`, and the `DOI` constant in
`js/ui/cite.js`.

## Licence

Apache License, Version 2.0 — see `LICENSE`. Copyright 2026 Olivier Bernard.

Apache-2.0 rather than MIT for the explicit patent grant, which is not
decorative in a field where methods are patented, and rather than the GPL so
that the permissively licensed tools this one is built on can borrow from it
in turn — `js/bio/` is the part worth reusing.

Reviewed again on 2026-11-19 and kept. One thing that review settled: if the
project ever does move to copyleft, the licence is **GPL-3.0, not GPL-2.0**.
`vendor/` redistributes two Apache-2.0 bundles — xlsx-js-style and SheetJS CE
— and the FSF has never considered Apache-2.0 compatible with GPLv2, citing
its patent termination and indemnification provisions. Apache-2.0 code goes
into GPLv3 works; into GPLv2 it does not. `CONTRIBUTING.md` asks contributors
to allow a future relicence under another OSI-approved licence, which is what
keeps that door open once contributions start arriving — without it the move
would need every contributor's agreement.

`js/bio/forecast-gen.js`, `js/bio/forecast-score.js` and
`data/forecast-theta.json` are ports of FORECasT and stay under their own MIT
licence (`LICENSE-FORECasT.txt`). `NOTICE` lists every third-party component,
bundled or loaded at run time.

## Status

Not yet deployed. The suite has now been run on all three engines: Chromium,
WebKit (Safari's engine) and Gecko (Firefox). Firefox cannot emulate a mobile
device, so `tools/e2e-mobile.mjs` skips its two touch viewports there and says
so; everything else runs on all three.

## Before deploying

Short on purpose, and each line is here because it was decided rather than
guessed.

- ~~**Self-host the spreadsheet library.**~~ Done. `xlsx-js-style` 1.2.0 now
  ships at `vendor/xlsx.bundle.js` and `index.html` points at it, so no third
  party sits in the critical path of an export or of reading a CRISPOR file.
  Self-hosting also changed what the tests exercise: three harnesses replaced
  any REMOTE `xlsx*.js` with a small stand-in, so the sheet-content assertions
  in `e2e-export` and `e2e-crispor` had only ever run against that stand-in.
  They now read real worksheets through `"!ref"` and `decode_range`. Keep it
  that way - a harness that reads `__aoa` is reading a stub.
- ~~**Self-host the fonts.**~~ Done, for the same reason. IBM Plex Sans and
  Mono ship at `vendor/fonts/`, built from the @fontsource packages with the
  subsets and `unicode-range` Google Fonts served, so nothing renders
  differently. Measured in a browser after the change: zero external requests,
  six woff2 fetched (the rest are held back by `unicode-range`), and the text
  still measures differently from serif, so it is really IBM Plex and not a
  fallback.
- **Run the suite on the three engines**, not just Chromium. This is the only
  guard against a whole class of defect - the horizontal overflow fixed in
  `2966b69` was invisible on Chromium and showed on WebKit alone. It cannot run
  in the cloud development environment, whose network allowlist refuses
  Playwright's download host, so it belongs to the machine that has the
  browsers:

      node tools/smoke-all.mjs
      ENGINE=webkit node tools/e2e-all.mjs
      ENGINE=firefox node tools/e2e-all.mjs

  In PowerShell, set `$env:ENGINE` on its own line first - 5.1 has no `&&`.
- **The Dons tab still says the sponsorship is not active.** That notice lives
  in one place so it comes out in one edit when GitHub Sponsors onboarding
  completes; check it before announcing the site.

## Deploying

The host is OVH shared hosting; the site is static, so a deploy is a file
copy over SFTP into the `www` folder of the hosting account's home directory.
That home is **not** `/home/<user>`: the console reports it under FTP-SSH as
`Chemin du repertoire home`, and for this account it is `/homez.1019/crisprc`.
`tools/deploy.mjs` carried the guessed `/home/crisprc` until it was read off
the console on 2026-11-22; every upload would have failed on the first file.
`tools/deploy.mjs` does it:

    node tools/deploy.mjs --dry-run    list what would go, touch nothing
    node tools/deploy.mjs              upload, with the preview gate ON
    node tools/deploy.mjs --go         upload and REMOVE the gate: public
    node tools/deploy.mjs --lock       put the gate back, upload nothing
    node tools/verify-live.mjs         check what the HOST does with them
    node tools/verify-live.mjs --public   ...and again once the gate is down

Two things are worth knowing before the first run.

**The list is a whitelist, on purpose.** Three crawler-and-page files at the
root, the licences, and `css/ js/ data/ vendor/` - 81 files. What is NOT in
it is the point: `.git` holds a GitHub token on both development machines,
and `tools/`, `logs/`, `node_modules/` and `crisporPaper/` have no business
at a web root. A file with an unexpected extension under one of the four
directories stops the deploy rather than riding along.

**What a deploy cannot tell you, `tools/verify-live.mjs` can.** The cache
rules sit inside `<IfModule mod_headers.c>` and are skipped in silence if OVH
does not load that module, so a deploy can look perfect and serve no
`Cache-Control` at all. That script reads the live host and reports what it
actually answers: whether the gate engages, whether the build on the wire is
the build in this tree, whether the headers arrived, whether all 81 files are
there, and - once public - whether anything outside the published list can be
fetched. That last check is skipped while the gate is up and says so, because
behind Basic auth every path answers 401 and proves nothing.

**The domain already resolves to this hosting**, so the first file written
into `www/` is live to the internet, and `robots.txt` says `Allow: /`. Until
the site is meant to be public, every deploy therefore also writes an
`.htaccess` that asks for a password over the whole tree. Publishing is then
one deliberate act - `--go` - rather than a side effect of uploading.

`--go` does not delete that file: it overwrites it with the same cache rules
and no password. Those rules belong to the public site as much as to the
gated one, and a public site with no `.htaccess` gets no `Cache-Control` at
all - which is how a browser ends up running half of one build and half of
another across 48 independently cached ES modules. The password file goes
first and the gate second, so the instant between them is a 500 rather than a
readable hash at a known path.

Credentials live in `deploy.secrets` at the repository root, copied from
`deploy.secrets.example` and git-ignored. On Linux the SFTP password reaches
ssh through `SSH_ASKPASS`, so it is never an argument and never appears in a
process list; on Windows, `sftp` prompts in the terminal instead.
