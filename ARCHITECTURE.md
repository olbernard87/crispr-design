# Architecture

The application was one 272 KB HTML file. It worked and it was verified, but it
could not be reviewed, diffed or reasoned about in pieces. This document records
the shape it was split into and the one rule that keeps it that shape.

## The rule

Dependencies point **downward only**:

```
app.js                  composition root — the only file that knows every layer
  └── flow.js           orchestration: runGene, chooseExon
      └── io/           crispor, export, project, share
          └── ui/       render, map, sort
              └── bio/  model, nucleases, seq, primers      data/  ucsc, uniprot, literature
                  └── core/  state, dom, i18n, tips, chrome
```

`ui` must never import from `flow` or `io`. That was the one true cycle in the
original file: `renderExons` called `chooseExon`, which called `renderExons`
back. Instead the render layer **announces intent as DOM events** and `app.js`
decides what runs:

| event | detail | emitted by |
|---|---|---|
| `exon:choose` | `{n}` | `ui/render.js`, `ui/map.js` |
| `crispor:parse` | — | `ui/render.js` |
| `crispor:file` | `{file, kind}` | `ui/render.js` |

Adding an upward import would compile and run, and would quietly reintroduce the
cycle. `tools/audit.js` exists so that it does not go unnoticed.

## Checking it

```
node tools/audit.js
```

Parses every module with acorn, and reports two things:

- **missing imports** — a name used in a module, declared in another, not
  imported. This catches the failure mode that nearly shipped during the split:
  `const L=..., F=...` declares two names in one statement, and a generator that
  reads only the first silently loses the second.
- **cycles** — any import loop at all.

Both must be empty. It needs `acorn` (`npm install acorn acorn-walk`), which is
the only development dependency and is not needed to run the site.

## No build step

Native ES modules, loaded by `<script type="module" src="js/app.js">`. No npm,
no bundler, nothing to install to work on this. The one consequence is that
`index.html` must be served over HTTP — opening it from the filesystem will fail
on module CORS. Any static server will do, and so will GitHub Pages.

## The debug seam

Module scope is not global scope, so `verify.js` cannot read the application's
state as a bare identifier. `app.js` publishes a deliberately small handle:

```js
window.__crisprDesign = { S, chooseExon, runGene, designPrime, designPrimers,
                          designQpcr, designBase, designExcision, revLookup };
```

This is a test seam, not a public API. It exists so the harness observes the
application from outside rather than reaching into module internals.

## Where things live

| Path | Holds |
|---|---|
| `core/state.js` | `S`, the single mutable application state |
| `core/dom.js` | `$`, `say`, `setStep`, `flash`, `copy` |
| `core/i18n.js` | FR/EN dictionaries, `F()` |
| `core/tips.js` | tooltip dictionary, `applyLang`, Method-tab text |
| `core/chrome.js` | status and step plumbing |
| `data/ucsc.js` | UCSC REST: gene lookup, transcripts, sequence |
| `data/uniprot.js` | protein domains, and their mapping onto exons |
| `data/literature.js` | PubMed and Europe PMC |
| `bio/seq.js` | `RC`, `GC`, Bae out-of-frame score |
| `bio/model.js` | exon model, reference-transcript choice, CDS |
| `bio/nucleases.js` | the nuclease catalogue, PAM scanning, gates |
| `bio/primers.js` | nearest-neighbour Tm, primer statistics, dimers |
| `ui/render.js` | exon, guide, CRISPOR and ranking tables |
| `ui/map.js` | the genome diagram |
| `ui/sort.js` | column sorting |
| `tabs/*.js` | one module per tab: its designer and its renderer |
| `flow.js` | `runGene`, `chooseExon` |
| `io/*.js` | CRISPOR parsing, Excel export, project export, share links |
