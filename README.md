# crispr-design

Guide-RNA design for CRISPR experiments, as a single self-contained page.
Intended to run at **crispr-design.fr**.

No build step, no server, no account, no tracking. Open `index.html` and it
works. Every calculation runs in the browser; the only outbound requests go to
public scientific APIs (UCSC Genome Browser, UniProt, NCBI E-utilities,
Europe PMC).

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

## Licence

Apache License, Version 2.0 — see `LICENSE`. Copyright 2026 Olivier Bernard.

Apache-2.0 rather than MIT for the explicit patent grant, which is not
decorative in a field where methods are patented, and rather than the GPL so
that the permissively licensed tools this one is built on can borrow from it
in turn — `js/bio/` is the part worth reusing.

`js/bio/forecast-gen.js`, `js/bio/forecast-score.js` and
`data/forecast-theta.json` are ports of FORECasT and stay under their own MIT
licence (`LICENSE-FORECasT.txt`). `NOTICE` lists every third-party component,
bundled or loaded at run time.

## Status

Not yet deployed. Verified in Chromium and in WebKit 2.52 (Safari's engine);
Gecko not yet verified.
