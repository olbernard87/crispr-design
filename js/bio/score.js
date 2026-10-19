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

