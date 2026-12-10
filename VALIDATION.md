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

## The PCR melting temperature, and the adjustable ion conditions

A separate measurement again, about the Tm the Primers and RT-qPCR tabs print
and the conditions the reader now sets for it: the primer concentration, the
monovalent salt (Na⁺), the buffer Mg²⁺ and the total dNTP.

### The model, and why it is a hybrid

The baseline is the SantaLucia 1998 nearest-neighbour set with the 1998 entropy
salt correction — Primer3's `PRIMER_TM_FORMULA=1` with
`PRIMER_SALT_CORRECTIONS=1`. Every Tm the tool has ever shown came from it, and
the three anchored reference values below still reproduce, so adding Mg²⁺ had to
leave that path untouched when no Mg²⁺ is present.

It does. Mg²⁺ enters as the **Owczarzy 2008** divalent correction (*Biochemistry*
47:5336–5353), added to the baseline as an increment on `1/Tm`:

```
1/Tm(final) = 1/Tm(SantaLucia, monovalent) + [ owczarzyDivalent − owczarzyMonovalent ]
```

Subtracting the Owczarzy *monovalent* term (`salt_correction` method 6, Owczarzy
2004) removes the part the SantaLucia baseline already accounts for, so the
monovalent salt is **not corrected twice**; what is left is the shift Mg²⁺ adds
beyond monovalent salt. At Mg²⁺ = 0 the bracket is exactly zero, `R = √[Mg²⁺]/[mon]`
falls in the first Owczarzy regime where the two terms are identical, and the
final Tm is the SantaLucia one bit-for-bit — which is what lets the historical
default ship unchanged.

The documented limitation of the hybrid: the monovalent half of the baseline is
SantaLucia 1998, not Owczarzy 2004. Measured with Biopython's `Tm_NN` at 50 mM
Na⁺, same NN table both sides so only the salt method differs (`saltcorr=5` vs
`saltcorr=6`): the two agree to **under 0.5 °C** for ordinary primers inside the
tab's GC band, reach **2.35 °C** on an AT-rich 26-mer, and diverge to ~5 °C only
for extreme-composition 20-mers the tab would never design. SantaLucia is kept
for exact Primer3 parity and backward compatibility; the divalent term, which is
the larger effect in a real PCR buffer, is the one added.

### Free Mg²⁺, not total

dNTPs chelate Mg²⁺ roughly one-for-one, so the free Mg²⁺ that stabilises the
duplex is less than the total in the tube. The tool solves the von Ahsen 2001
quadratic (*Clin Chem* 47:1956–1961), dissociation constant `Ka = 3·10⁴ M⁻¹`:

```
[Mg²⁺]free = ( −(Ka·[dNTP] − Ka·[Mg] + 1) + √((Ka·[dNTP] − Ka·[Mg] + 1)² + 4·Ka·[Mg]) ) / (2·Ka)
```

It stays positive even when [dNTP] ≥ [Mg²⁺], and the free value — not the total —
is what feeds the Owczarzy term. The interface shows the free Mg²⁺ under the
Mg²⁺ field so the reader sees the gap, because a Tm computed on *total* Mg²⁺
reads high. This is exactly the quadratic Biopython's method 7 uses internally.

### Cross-validated against a reference implementation

The divalent increment was checked against **Biopython 1.88**'s
`MeltingTemp.salt_correction`, which implements the same Owczarzy 2004 (method 6)
and Owczarzy 2008 (method 7) equations. For each test case the tool's increment
`1/Tm(withMg) − 1/Tm(monovalentOnly)` was compared with Biopython's
`salt_correction(method=7, Na, Mg, dNTPs) − salt_correction(method=6, Na)` — the
primer concentration cancels in the difference, so the two are directly
comparable. Across eight cases spanning all three Owczarzy `R`-regimes, both
GC extremes, the no-dNTP case and the [dNTP] ≥ [Mg²⁺] edge:

| case | Na⁺ mM | Mg²⁺ mM | dNTP mM | largest \|Δ\| in 1/Tm |
|---|---|---|---|---|
| all eight | 20–100 | 0.5–5 | 0–1 | **2.2·10⁻¹⁹ K⁻¹** |

That is ~10⁻¹⁴ K in Tm terms — floating-point agreement, not approximate. The
free-Mg²⁺ quadratic matches Biopython's method-7 value to 10⁻⁴ mM on the same
grid.

### Defaults, and where each comes from

| parameter | default | source |
|---|---|---|
| primer concentration | 250 nM | middle of the RT-qPCR master-mix range; Primer3's 50 nM is written for endpoint PCR and reads ~2 °C low on a qPCR mix |
| Na⁺ monovalent | 50 mM | the value the tool has always computed at (the `NA_M` constant), Primer3's default; a real buffer's monovalent is mostly KCl/Tris, which enters the salt model the same way |
| Mg²⁺ | 0 mM | conservative: the one value that leaves every existing Tm untouched. The UI pushes the reader to a profile or their buffer's figure, because a Tm at 0 mM Mg²⁺ is not the annealing temperature |
| dNTP total | 0 mM | likewise; "total" is the sum of the four, 200 µM each = 0.8 mM |

Polymerase profiles pre-fill only **manufacturer-documented** values — a buffer's
Mg²⁺ is not something to guess:

| profile | Mg²⁺ (1×) | dNTP total | source |
|---|---|---|---|
| Q5 (NEB) | 2.0 mM | 0.8 mM | NEB M0491/M0493 protocol: "2.0 mM Mg²⁺ at the 1× concentration" |
| Phusion | 1.5 mM | 0.8 mM | NEB/Thermo Phusion manual: 5× HF buffer is 7.5 mM MgCl₂, 1.5 mM at 1× |
| Custom | 0 mM | 0 mM | the documented defaults, so selecting it reproduces the historical behaviour |

Na⁺ is left at 50 mM for both: NEB publishes no single monovalent total for these
buffers, so the divalent term — the documented part — is what the profile sets.

### Invalid and non-physical input

Every field falls back to its documented default rather than producing `NaN`:
a monovalent total of zero (which would break `ln`), a negative Mg²⁺ or dNTP, a
non-positive concentration, and a missing conditions object all read as the
plain default. Asserted in `tools/test.mjs`.

### What this does NOT model

- **Not Owczarzy's monovalent half** — the baseline's monovalent salt is
  SantaLucia 1998 (see the measured gap above).
- **No PCR additives.** DMSO, betaine, formamide and glycerol all move Tm and
  none is modelled; a protocol that uses them needs its own adjustment.
- **Equilibrium melting, not annealing kinetics.** The number is a thermodynamic
  Tm; the recommended annealing temperature is `Tm + a polymerase-specific
  offset`, which is a heuristic, not a measurement.
- **DNA:DNA duplex only.** The RT-qPCR gDNA mis-prime check reuses the same Tm on
  short 3′ matches, which is an approximation flagged where it is used.

### How to reproduce

The tool's own values, from the shipped module:

```
node --input-type=module -e 'import * as P from "./js/bio/primers.js";
  console.log(P.primerTm("AGCACATGACGGAGGTTGTGAGG",50));            // 58.89 monovalent, 50 nM
  console.log(P.primerTm("AGCACATGACGGAGGTTGTGAGG",{nM:250,...P.PCR_PROFILES.q5}));'  // ~66.86 Q5
```

The reference cross-check (Biopython is not vendored; install it in a throwaway
venv — it touches nothing in this repository):

```
python3 -m venv /tmp/bpenv && /tmp/bpenv/bin/pip install biopython
/tmp/bpenv/bin/python -c 'from Bio.SeqUtils import MeltingTemp as mt;
  s="AGCACATGACGGAGGTTGTGAGG";
  print(mt.salt_correction(Na=50,Mg=2,dNTPs=0.8,method=7,seq=s)
        - mt.salt_correction(Na=50,method=6,seq=s))'
```

### Where the numbers live

`primerTm`, `freeMg`, `NA_DEFAULT`/`MG_DEFAULT`/`DNTP_DEFAULT` and `PCR_PROFILES`
in `js/bio/primers.js`; the conditions are read from the form by
`js/ui/primer-conc.js` and travel with every result and export through
`condWords`. `tools/test.mjs` pins the reference Tm values, the byte-identical
default path, the free-Mg quadratic, the Owczarzy direction and the profile
values; `tools/e2e-qpcr-base.mjs` and the Sanger harness drive the controls in
the page.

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
