# What this ranking is worth, measured

The Method page used to list one missing piece above all others: *no measured
efficiency feeds back into the score, so the weights are defensible without
being validated.* That was written as something to wait for — feedback from
people using the tool.

It did not have to be waited for. The measurements are already published.
Haeussler et al. 2016 (*Genome Biol* 17:148) assembled them precisely to
evaluate the predictors this tool leans on, and the tables are public.

`tools/validate-eff.mjs` re-runs that evaluation against **the shipped
modules** — `js/bio/seq.js` for the Bae out-of-frame score, `js/bio/score.js`
for the ranking itself — and reports what comes out.

## How to reproduce

```
git clone https://github.com/maximilianh/crisporPaper
node tools/validate-eff.mjs --data=crisporPaper/effData
```

Pin the commit. The figures below come from `33a8225c7bc3be7f937786f6b151ffa7d7e29e84`,
and a plain clone follows upstream's HEAD: it happens to be the same commit
today, so the command above is right today. The day it moves, the numbers
move with it and the harness reports a drift the tool did not cause. Cloning
only what is read, at that commit, is also a tenth of the download:

```
git init crisporPaper && cd crisporPaper
git remote add origin https://github.com/maximilianh/crisporPaper
git config core.sparseCheckout true
echo "effData/" > .git/info/sparse-checkout
git fetch --depth 1 --filter=blob:none origin 33a8225c7bc3be7f937786f6b151ffa7d7e29e84
git checkout FETCH_HEAD
```

The data is **not** vendored here. `crisporPaper` carries no licence file, so
redistributing its tables inside this repository would be granting a licence
nobody gave.

**Re-run on 2026-10-25** against build `5bbcc27b6a`, two days and eleven
commits after the figures below were published, and the first time the
harness has been run since. All nine anchored datasets reproduce, largest
deviation **0.0005**; the port correlation, the gate-G3 probabilities and the
out-of-frame finding are unchanged. The ranking code was not touched in those
commits, and this is what says so rather than assumes it.

## The harness is anchored before it is believed

A pipeline that cannot land on a number somebody already published has no
business reporting a new one. So the first thing the harness does is
reproduce the evaluation's own Spearman correlations for the Doench/Fusi
score (Rule Set 2), reading them from `out/effScoreComp.tsv`:

| dataset | published | here | Δ |
|---|---|---|---|
| doench2014-Hs | 0.657 | 0.657 | 0.0005 |
| wang2015_hg19 | −0.168 | −0.168 | 0.0003 |
| hart2016-Hct1161lib1Avg | 0.369 | 0.369 | 0.0004 |
| xu2015TrainHl60 | 0.485 | 0.485 | 0.0002 |
| chari2015Train293T | 0.381 | 0.381 | 0.0004 |
| morenoMateos2015 | 0.120 | 0.120 | 0.0005 |
| varshney2015 | 0.219 | 0.219 | 0.0002 |
| gagnon2014 | 0.104 | 0.104 | 0.0002 |
| farboud2015 | 0.541 | 0.541 | 0.0004 |

Nine datasets, largest deviation 0.0005. Locating the 23-mer in its context,
placing the cut three bases 5′ of the PAM, and reading the columns are all
done the way the evaluation did them.

**Two corrections were needed to get there, and they decide everything.** A
dropout screen reports a log fold change: an *effective* guide kills the cell,
so the number goes **down**. Read as if higher meant better, such a set gives
a negative correlation.

Three of these files are dropout screens and only two were negated before they
were written:

| dataset | stored as | negated where | median |
|---|---|---|---|
| `xu2015Train*` | raw fold change | by crisporPaper at scoring time (`annotateOffs.py:1860`) | −1.42 |
| `hart2016` | already negated | its own converter (`effData/hart2016/convert2.py:33`) | +2.27 |
| `wang2015_hg19` | raw fold change, essential genes only (`effData/wang2015/convert.py:42`, `:58`) | **nowhere** | −2.35 |

So `wang2015_hg19` is the same experiment as `hart2016` with the opposite
sign, and reading it unoriented is what produces a published Spearman of
**−0.168** for a predictor that scores **+0.369** on the other. Its figure
axis says plainly `Log-Fold Change` (`compEffScores.py:201`), not the `-log2`
that `xu2015` gets.

The harness therefore carries **two** maps. `ORIENT` is the direction that
makes higher mean more active, which every figure reported here needs.
`THEIRS` is what crisporPaper's own pipeline did, which is what its published
table says — it negates `xu2015Train` and nothing else. The anchor is checked
under `THEIRS`, so all nine published numbers still reproduce; the one
dataset where the two maps differ is a finding, not an error, and the harness
prints it as such.

## What the ranking is worth

All figures over **anchored datasets only** — a set this harness reads
differently from the evaluation that produced it would hide exactly inside a
mean. `doench2016_hg19` and `xu2015TrainKbm7` are reported per-dataset but
left out of the means.

The **CFD term is absent from every figure here**: it needs a genome-wide
alignment that no offline harness can do. `scoreSet` is called with `cfd`
missing, which is not a special path — it is exactly what the site does when a
pasted Guides file carries no CFD column, and the remaining weights are
renormalised.

| | sets | guides | Rule Set 2 | score S | out-of-frame alone |
|---|---|---|---|---|---|
| U6 lentiviral, mammalian cells | 5 | 11,405 | **0.412** | **0.381** | +0.003 |
| T7 in vitro, fish and worm embryos | 4 | 1,283 | 0.246 | 0.236 | −0.011 |

18,568 guide×dataset observations across 11 datasets — 16,124 distinct
sequences, mostly because `xu2015TrainHl60` and `xu2015TrainKbm7` are the same 2,076
guides read in two cell lines.

**Read that as it is.** A Spearman near 0.38 means the ranking carries real
but weak information: it is a preselection, not a verdict, which is what the
Method already says and what every honest evaluation of on-target predictors
finds.

## Three findings worth acting on

### The out-of-frame term does not earn its 24 %

Adding the out-of-frame term to Rule Set 2 improves the ranking on **2 of 9**
anchored datasets, and costs **0.022** of Spearman on average.

This is not quite the indictment it looks like. The term was never meant to
predict *cutting* — it predicts what the repair does afterwards. No dataset
here measures that. So the honest statement is: **unvalidated, and on what can
be measured, slightly harmful.** Whether to keep it, reweight it or drop it is
a scientific decision, and this file does not take it.

### The GC band (35–75 %) is supported — as the warning it is

Across the 8 datasets that contain guides on both sides of the band, a guide
*inside* it out-performs one outside **62 %** of the time (mean of the
per-dataset common-language effect size; 0.5 would mean the band separates
nothing). **8 of 8** datasets fall on the same side.

| dataset | inside | outside | P(inside > outside) |
|---|---|---|---|
| doench2016_hg19 | 3449 | 355 | 0.634 |
| doench2014-Hs | 778 | 103 | 0.709 |
| xu2015TrainHl60 | 1993 | 83 | 0.651 |
| xu2015TrainKbm7 | 1993 | 83 | 0.666 |
| chari2015Train293T | 1183 | 51 | 0.545 |
| morenoMateos2015 | 987 | 33 | 0.567 |
| gagnon2014 | 105 | 6 | 0.664 |
| farboud2015 | 45 | 5 | 0.549 |

### The Bae port is the same model read at a different position

`js/io/crispor.js` says in prose that our out-of-frame score and CRISPOR's are
the same model answering at different positions — CRISPOR splits at the first
base of the PAM, this tool splits at the double-strand break three nucleotides
upstream. That claim is now measured on 18,568 guide×dataset observations — 16,124
distinct sequences: Spearman **0.756 to 0.825** across the 11 datasets, with
only **7.4 %** of values agreeing to within half a point. Dropping the
duplicated pair (`xu2015TrainKbm7` is `xu2015TrainHl60`'s guides in another
cell line, and the out-of-frame score depends on sequence alone) leaves
7.355 %, which still displays as 7.4.

Strongly correlated, and not the same number. Both halves of the claim hold.

## What this does NOT show

- **Nothing about specificity.** The CFD term, 29 % of the score, is not
  measured here at all.
- **Nothing about the delivery the user chose.** Every anchored U6 set is a
  lentiviral screen in mammalian cells. For RNP, no dataset here applies.
- **Nothing causal about the weights.** That Rule Set 2 alone out-ranks the
  full S score on these datasets does not establish the best weighting; it
  establishes that the out-of-frame term is not paying for itself *against
  these measurements*.
- **The T7 sets are a weak negative control.** 0.246 against 0.412 for U6 is lower,
  but with four small datasets and `farboud2015` (n = 50) at 0.541 the
  variance is large. The clearest single comparison is the largest T7 set,
  `morenoMateos2015` (n = 1020) at 0.120.

## Where the numbers live

`VALIDATION` in `js/bio/score.js`, at the precision the Method page displays
them. The harness checks every one of them against its own run and exits
non-zero on any drift, so a sentence on the site cannot quietly stop matching
the measurement behind it.

## The two transcript catalogues

A separate measurement, and not part of the efficiency validation above: it
concerns what the Method page is allowed to *say* about GENCODE and RefSeq
Curated.

The page used to state a rule — RefSeq Curated is the conservative catalogue
and understates diversity, GENCODE the inclusive one and overstates it — and
illustrated it with a single gene. Measuring a second gene reverses it.

Read with this site, through the UCSC REST API, on hg38, 2026-10-23, counting
**protein-coding transcripts carrying the gene's own symbol** (which is what
the site filters a track down to, not everything in the window):

| gene  | GENCODE | RefSeq Curated | fuller catalogue |
|-------|--------:|---------------:|------------------|
| CFTR  |      21 |              1 | GENCODE          |
| BRCA1 |      44 |            368 | RefSeq Curated   |

BRCA1 is not an anomaly of the counter: all 368 carry the symbol BRCA1 and are
NCBI's mass-deposited `NM_0014…` variants. Both figures reproduced on a second
pass.

So the honest statement is the one the page now makes: the two catalogues
disagree, and *which* of them is fuller is a property of the gene.

The same section needs an exon-numbering example. On TP53 one junction — the
same bases on the genome — is exon **6–7** of `NM_000546.6` (11 exons) and
exon **2–3** of `NM_001126116.2` (8 exons). That is why a vendor's exon number
is unusable without a coordinate, which is what the RT-qPCR tab tells the
reader.

### Where these numbers live

`CATALOGUE` in `js/bio/model.js`, with the assembly and the day they were
read. The Method page, the `ex.src` tooltip and the RT-qPCR junction note all
interpolate it; `tools/test.mjs` refuses a set of figures that does not run in
opposite directions, and `tools/e2e-tips.mjs` checks they reach the rendered
page in both languages.

### How to re-measure

These come from the live UCSC API, which `tools/` cannot reach from a sandbox.
Re-measure them from the site itself, in a browser console on any page of it:

```js
const D = window.__crisprDesign, S = D.S;
const run = async (gene, annot) => {
  document.getElementById("gene").value = gene;
  document.getElementById("species").value = "hg38";
  document.getElementById("annot").value = annot;
  await D.runGene();
  return { primary: S.src, n: S.tx.length, other: S.alt.source, nOther: S.alt.n };
};
console.log(await run("CFTR", "gencode"), await run("BRCA1", "refseq"));
```
