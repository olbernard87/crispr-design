/* Ranking the survivors of gate G1.
 *
 * The old score was S = 40*RS2 + 25*CFD + 20*OOF + 10*EXON + 5*CONC, each term
 * normalised against its theoretical 0-100 range. Three things were wrong with
 * that, and together they made the weights close to fiction:
 *
 *   CONC was the literal constant 1, so 5 points never moved.
 *   EXON is a property of the exon, identical for every guide inside it, so a
 *     further 10 points never separated two candidates in the table.
 *   CFD is GATED at >= 50 before scoring, so survivors occupy only the upper
 *     half of its range; normalising against 0-100 wasted half of its 25
 *     points. Roughly 38 of the nominal 100 points were inert, leaving RS2 to
 *     dominate a score that looked balanced.
 *
 * So: the exon and constitutivity terms are gone from the per-guide score —
 * exon quality belongs to choosing the exon, which is a separate step — and
 * each remaining term is normalised across the SURVIVING set rather than
 * against a theoretical range. Weights are renormalised to 100 for continuity
 * with what users have already seen.
 *
 * The cost of relative normalisation is that a score is only meaningful inside
 * one run: 100 means "best of these", not "good in absolute terms". The
 * interface has to say so, and `spread` below is what lets it.
 */

/* "This guide is set aside" - one predicate, because the rule was spelled out
   eight times across five files: js/ui/render.js twice, js/ui/sort.js,
   js/io/crispor.js three times, js/io/project.js. Six of those say exactly
   this and now call it. The other two deliberately DISTINGUISH the two flags -
   the comparator orders notScored after gateFail, and the workbook prints a
   different label for each - so they keep reading the fields, and that is not
   drift.

   This is the same four-consumer drift js/bio/gdna.js was written to end: a
   decision restated at each consumer is a decision that will disagree with
   itself. */
export const setAside=g=>!!(g.gateFail||g.notScored);

/* The specificity floor of gate G1, named here because two places now state
   it: the gate in js/io/crispor.js and the sentence the guide-check tab
   writes for a single guide. A threshold spelled out in prose beside the code
   that applies it is the defect tools/prose.mjs exists to catch. */
export const CFD_MIN=50;

export const WEIGHTS={rs2:47,cfd:29,oof:24};   // 40/25/20 renormalised to 100

/* Below this many points out of 100, the order is noise rather than a result.
   Measured, not chosen: tools/sensitivity.mjs varies the weights above by a
   quarter over 4,000 draws with a fixed seed, and the order of two guides
   less than two points apart flips in 17 % of them, 7 % between two and four,
   2 % between four and six, and never beyond eight.
   It had four homes - the band that builds the ranking, the "this ranking
   separates nothing" note, the tier chip's tooltip and the sentence that
   tells the reader what to order - and four copies of a number is three
   chances for it to drift from the one that does the work. */
export const TIER_NOISE=4;

/** How many of the guides about to be ordered sit in the SAME tier as the
 *  first, and whether that is worth a sentence.
 *
 *  Extracted because tools/e2e-counts.mjs re-implemented the condition it was
 *  checking - `!S.flat && tied>1` existed twice, once in js/ui/render.js and
 *  once in the harness - and a test that rewrites the rule it tests passes
 *  the day the rule and the copy are changed to the same wrong thing. The
 *  harness now asks this function what the sentence should be and checks that
 *  the sentence agrees; the rule itself is tested directly, on hand-built
 *  rankings, in tools/test.mjs.
 *
 *  Pure, over arguments rather than over S: the ranking is the input, and
 *  that is what a test can hand it.
 *
 *  `flat` is the whole-list version of the same statement. When it has
 *  already fired, this one stays quiet: two notes saying the order is noise
 *  are worse than one. */
export function tierTie(final,nOrder,flat){
  const ranked=(final||[]).filter(g=>g&&g.finalRank);
  const top=ranked.filter(g=>g.finalRank===1)[0];
  const tied=top
    ? ranked.filter(g=>g.finalRank<=nOrder&&g.tier===top.tier).length
    : 0;
  return {tied, say:!flat&&tied>1};
}

/* What this ranking is worth against MEASURED cutting, and where it is not
   worth anything. The Method used to list this as the project's missing
   piece, waiting on feedback from users. It did not have to wait: the
   measurements are published. Haeussler et al. 2016 assembled them to
   evaluate the very predictors this tool leans on, and tools/validate-eff.mjs
   re-runs that evaluation with the modules below.

   Every figure here is produced by that harness and checked against it, so
   the sentences on the Method page cannot drift from the measurement. The
   harness first reproduces nine of the published correlations to within
   0.001, because a pipeline that cannot land on a known number has no
   business reporting a new one.

   Read the numbers as they are: the score ranks weakly, which is what every
   honest evaluation of on-target predictors finds, and the out-of-frame term
   does not earn its place against these measurements. It was never meant to
   predict CUTTING - it predicts what the repair does afterwards - but no
   dataset here measures that, so the honest statement is "unvalidated, and on
   what can be measured, slightly harmful". The CFD term is absent from these
   figures entirely: it needs a genome-wide alignment that no harness can do
   offline. */
export const VALIDATION={
  guides:18568, sets:11,        // placed in their context, across 11 datasets
  anchor:9,                     // published correlations reproduced
  /* DISTINCT sequences, beside the observation count. Two of the eleven sets
     are the same guides read in a second cell line, so 18 568 is a count of
     guide x dataset observations and not of guides - which is what
     VALIDATION.md always said and what the Method page, until now, did not.
     Measured by tools/validate-eff.mjs, not taken from the prose: the prose
     said 16 303. */
  distinct:16124,
  u6Sets:5,  u6Guides:11405, u6Rs2:0.41, u6S:0.38,
  /* The SAME means, weighted by the number of guides in each set. The
     unweighted figure is a mean of per-dataset correlations; printed beside
     a guide count it reads as a correlation over those guides, and the two
     differ most where it matters - farboud2015 (n=50, rho 0.54) carries the
     same weight as morenoMateos2015 (n=1020, rho 0.12). Both are published
     now, and the page says which is which. */
  u6Rs2W:0.36, u6SW:0.34,
  t7Sets:4,  t7Guides:1283,  t7Rs2:0.25, t7S:0.24,
  t7Rs2W:0.14, t7SW:0.13,
  oofHelps:2, oofOf:9, oofCost:0.02,
  gcSets:8,  gcWin:0.62,
  /* The smallest and largest out-of-band groups behind that figure. Two of
     the eight sets put 5 and 6 guides outside the band and carry the same
     weight in the mean as a group of 355 - which the page now states instead
     of offering "8 of 8 datasets agree" as if the eight were comparable. */
  gcOutMin:5, gcOutMax:355,        // P(a guide inside the GC band beats one outside)
  portLo:0.76, portHi:0.83, portSame:7.4, // our Bae against CRISPOR's
  /* Of the eleven sets, nine reproduce a published Spearman and only those
     nine are averaged. The two left out are doench2016_hg19 - the largest U6
     screen here, 3 804 guides, and among the weakest - and xu2015TrainKbm7,
     the same guides as xu2015TrainHl60 in a second cell line. The page did
     not say so; four different denominators appeared across four paragraphs
     with nothing to explain the gaps. */
  excluded:2,
  source:"crisporPaper 33a8225", on:"2026-10-23"
};

const finite=v=>v!=null&&isFinite(v);

/** Min and max of one term across the set, ignoring missing values. */
function range(rows,key){
  const v=rows.map(r=>r[key]).filter(finite);
  if(!v.length) return null;
  return {lo:Math.min(...v), hi:Math.max(...v)};
}

/**
 * Scores guides relative to each other.
 * @param rows array of {rs2, cfd, oof} (missing values allowed)
 * @returns {{scores:number[], spread:number, flat:boolean, terms:object}}
 *   spread = max - min of the final score across the set.
 */
/* `w` exists so the weights can be varied from outside without copying this
   function. tools/sensitivity.mjs does exactly that: a harness that
   reimplemented the scoring would measure the harness, not the tool. The
   default is the shipped weighting, so every caller in the app is
   unaffected. */
export function scoreSet(rows,w){
  const W=w||WEIGHTS;
  const keys=["rs2","cfd","oof"];
  const rg={}; keys.forEach(k=>{ rg[k]=range(rows,k); });
  const total=keys.reduce((a,k)=>a+W[k],0);

  const scores=rows.map(r=>{
    let s=0, used=0;
    for(const k of keys){
      const g=rg[k];
      if(!g||!finite(r[k])) continue;          // a missing term scores nothing
      // A term where every survivor is equal carries no information; giving it
      // a flat 0.5 would just add a constant, so it is dropped from both the
      // numerator and the weight total.
      if(g.hi===g.lo) continue;
      s += W[k]*((r[k]-g.lo)/(g.hi-g.lo));
      used += W[k];
    }
    return used ? s*(total/used)/total*100 : 0;
  });

  const spread=scores.length?Math.max(...scores)-Math.min(...scores):0;
  return {scores, spread, flat:spread<1e-9,
          terms:Object.fromEntries(keys.map(k=>[k,rg[k]]))};
}

/* There was an exported tiers(scores,eps) here. It was called by NOTHING in
   js/ - verified by grep - while carrying two live assertions, so the repo
   shipped a tier function that looked tested and was never used.

   Worse than merely dead: it is the SCORE-ONLY rule, with no risk-class term.
   The tier rule the app actually applies is in js/io/crispor.js, and the
   comment there records the bug this one has - tiers computed from score alone
   put tier 1 on a guide demoted to rank 5 and tier 2 on rank 1, so the two
   labels on screen contradicted each other. Leaving a plausible-looking
   tiers() in bio/ is an invitation to wire it back up and reintroduce that.

   Removed with its two assertions rather than kept and labelled: a function
   nothing calls cannot be kept honest by a comment. The live rule is still a
   mirror in tools/test.mjs (see the inventory at the top of that file); the
   fix for that is extraction, not a second tier function here. */

