import {NUC} from "../bio/nucleases.js";

/* UCSC's precomputed CRISPR Targets track, used as TRIAGE and nothing else.
 *
 * What it is: every -NGG target site in the assembly, scanned once by UCSC
 * with the command-line CRISPOR and stored with an MIT specificity score.
 * hg38's copy was last built 2019-08-21. It is reachable through the same
 * REST API this app already uses for knownGene, RefSeq, the variant tracks
 * and rmsk, and UCSC's own track notes say "API access should always work"
 * for small regional queries, which is exactly an exon window.
 *
 * What it is NOT: a substitute for step 4. The score here is the MIT
 * specificity score alone, computed in 2019 against one assembly, and this
 * module deliberately does not rank, filter or gate on it. CRISPOR's own run
 * is what the ranking uses, and nothing in this file may be allowed to read
 * as "specificity checked".
 *
 * TWO LIMITS, both of which have to be SAID rather than left as an empty cell,
 * because an empty cell reads as "checked, clean" - the failure this app's
 * variant annotation already exists to prevent:
 *   1. The track is S. pyogenes -NGG only. Of the seven nucleases this site
 *      offers, five are not in it: SpG (NGN), SpRY (NRN), SaCas9 (NNGRRT),
 *      SaCas9-KKH (NNNRRT) and Cas12a (TTTV).
 *   2. Not every assembly carries it. The track is asked for and the answer
 *      taken as it comes; "this assembly has no such track" is a different
 *      sentence from "the request failed", and they are kept apart.
 */
export const CRISPR_TRACK="crisprAllTargets";

/** The track exists for one PAM. Asked of the nuclease, not of a name list,
 *  so a nuclease added later is excluded until someone looks at it. */
export const trackCovers=nucKey=>NUC(nucKey).pam==="NGG";

/* GEOMETRY, cross-checked against ours rather than assumed.
 *
 * A row spans the protospacer AND the PAM - 23 bases for SpCas9 - and marks
 * the 20mer with thickStart/thickEnd. On + the guide is at the low end and
 * the PAM follows it; on - the PAM is at the low end and the guide follows.
 * That is the same layout js/data/variants.js spans() derives from the
 * nuclease, which is why rowSpan returns it in the same shape: the two are
 * asserted equal on real rows in tools/test.mjs rather than reasoned about
 * once here. A disagreement means one of us has the strand convention wrong,
 * and silently matching the wrong 20mer is how a guide gets the specificity
 * of its neighbour. */
export function rowSpan(row){
  const s0=Number(row.thickStart), s1=Number(row.thickEnd);
  const c0=Number(row.chromStart), c1=Number(row.chromEnd);
  if(![s0,s1,c0,c1].every(Number.isFinite)) return null;
  const pamFirst=s0>c0;                       // the PAM sits below the spacer
  return {sp0:s0, sp1:s1, pam0:pamFirst?c0:s1, pam1:pamFirst?s0:c1, pamFirst};
}

/** The row for one guide, or null. Matched on the coordinate AND the sequence:
 *  the coordinate says which row, the sequence says we are reading the row we
 *  think we are. They disagree only if a strand convention is wrong somewhere,
 *  and that must surface rather than quietly return a neighbour's score. */
export function matchRow(g,rows){
  const at=(rows||[]).filter(r=>Number(r.chromStart)===g.gStart&&r.strand===g.strand);
  if(!at.length) return {row:null,found:false,disagrees:false};
  const row=at[0];
  const disagrees=String(row.guideSeq||"").toUpperCase()!==String(g.spacer||"").toUpperCase()
                ||String(row.pam||"").toUpperCase()!==String(g.pam||"").toUpperCase();
  return {row,found:true,disagrees};
}

/* The day UCSC's hg38 copy was built, from the track's own dataTime. Stated
   because a reader deciding whether to trust a pre-check needs to know it is
   a snapshot, and stated ONCE, here, so the number in the interface comes
   from the code rather than from somebody's memory of it. */
export const TRACK_BUILT="2019-08-21";

/* SCORED, OR NOT - and the difference is a fact about the sequence rather
 * than a judgement about the guide, which is the only reason this module is
 * allowed to refuse anything at all.
 *
 * The obvious test, score===0, is WRONG, and measured to be wrong on two real
 * windows of hg38 chr19:
 *   in the MSR1 satellite at 51,077,700 every row reads score 0 or 1 with
 *     scoreDesc "0" - those guides were scored, and their MIT specificity
 *     really is nil;
 *   in the AluSc8 at 51,071,700 every row also reads score 0, but scoreDesc
 *     carries "This guide sequence is not unique in the genome. The
 *     specificity scores were not determined."
 * Both are 0. A refusal keyed on the number would have called every
 * genuinely-low-specificity guide "not unique" and had no way to tell the two
 * apart - the exact failure this file exists to avoid.
 *
 * So the test is on scoreDesc, and it is "is this a number", not "does it say
 * not unique": a number means UCSC scored the guide, and anything else is
 * UCSC saying why it did not. A reason UCSC adds later is then still caught,
 * and its own words are what the reader is shown rather than ours. */
export function readScore(row){
  const d=String(row&&row.scoreDesc!=null?row.scoreDesc:"").trim();
  if(/^\d+$/.test(d)) return {scored:true, why:null};
  return {scored:false, why:d||null};
}
