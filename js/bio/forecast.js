/* FORECasT, wired to a guide the user is looking at.
 *
 * The two modules beside this one are faithful ports of Allen et al. 2019
 * (Nat Biotechnol, the SelfTarget repository, MIT licensed) and are verified
 * against the reference implementation: candidate generation reproduces the
 * reference binary on 2246 targets with zero differences on every field, and
 * scoring reproduces 41652 predicted probabilities from the reference Python
 * pipeline to within 5e-10 per 1000, with no change in rank order.
 *
 * This file is the only part that knows about this site. It decides whether
 * the model applies at all, puts the sequence the right way round, and keeps
 * the weights out of the first page load.
 *
 * Why this is not offered on every guide in the Design table: one guide costs
 * about 85 ms, which is fine for the single guide the user pasted and absurd
 * across the several hundred a gene scan produces. It runs where someone has
 * already chosen a guide and wants to know what it will do.
 */
import {RC} from "./seq.js";
import {generateIndels, validateTarget} from "./forecast-gen.js";
import {predictProfile, frameshiftFraction} from "./forecast-score.js";

/* 162 KB of weights, fetched the first time somebody actually asks for a
   prediction and never on a page that only wants to design primers. */
let THETA=null, loading=null;
export async function loadTheta(){
  if(THETA) return THETA;
  if(!loading) loading=fetch("data/forecast-theta.json")
    .then(r=>{ if(!r.ok) throw new Error("HTTP "+r.status); return r.json(); })
    .then(j=>{ THETA=j; return j; })
    .catch(e=>{ loading=null; throw e; });
  return loading;
}

/* The model was trained on SpCas9 blunt cuts 3 nt from an NGG PAM. A
   staggered Cas12a cut, or a spacer of another length, is not a case it has
   ever seen, and a number produced for one would be invention. */
export function appliesTo(nz){
  if(!nz) return "nuclease";
  if(nz.stagger) return "stagger";
  if(nz.spacer!==20) return "spacer";
  if(nz.side!==3) return "side";
  return null;
}

/* The reference refuses REVERSE oligos outright, so a guide on the minus
   strand is handed the reverse complement with its coordinates moved over,
   which is exactly what its own warning tells you to do. */
export function orient(dna,pos,plus,spacerLen){
  if(plus) return {seq:dna, pamIdx:pos+spacerLen};
  return {seq:RC(dna), pamIdx:dna.length-pos};
}

/* A local window is enough: the generator trims to 50 nt either side anyway,
   and handing it a whole gene would reverse-complement tens of kilobases to
   read sixty of them. */
const PAD=70;

/* Finding the protospacer for a guide that came out of the scanner.
 *
 * The scanner's gStart is the leftmost FORWARD coordinate of the whole
 * protospacer+PAM unit, so on the minus strand it points at the PAM, not the
 * spacer. Deriving the offset from that is two lines of arithmetic that are
 * wrong in one of the two cases, and this file has no way to notice. So the
 * spacer is located by searching a window around the cut and then CHECKED
 * against the sequence: a wrong answer returns null instead of a number.
 */
export function spacerPos(seq,seqStart,g,nz){
  const SL=nz.spacer, plus=g.strand==="+";
  const want=plus?g.spacer:RC(g.spacer);
  const cutLocal=g.cut-seqStart;
  // The spacer lies within a spacer-length of its own cut, either side.
  const from=Math.max(0,cutLocal-SL-5), to=Math.min(seq.length,cutLocal+SL+5);
  const i=seq.slice(from,to).indexOf(want);
  if(i<0) return null;
  const pos=from+i;
  return seq.slice(pos,pos+SL)===want ? pos : null;
}

/** Predict for a guide from the scanner, or null if it cannot be placed. */
export async function forecastScanned(seq,seqStart,g,nz){
  const pos=spacerPos(seq,seqStart,g,nz);
  if(pos==null) return null;
  return forecastGuide(seq,pos,g.strand==="+",nz);
}

/**
 * Predict the repair outcome of one guide.
 * Returns null when the model does not apply, otherwise
 * {frameshift, top:[{label,pct}], n} with pct in percent.
 */
export async function forecastGuide(dna,pos,plus,nz){
  if(appliesTo(nz)) return null;
  const o=orient(dna,pos,plus,nz.spacer);
  const from=Math.max(0,o.pamIdx-PAD), to=Math.min(o.seq.length,o.pamIdx+PAD);
  const seq=o.seq.slice(from,to), pamIdx=o.pamIdx-from;
  if(validateTarget(seq,pamIdx)) return null;
  const theta=await loadTheta();
  const gen=generateIndels(seq,pamIdx);
  const profile=predictProfile(seq,pamIdx,gen,theta);
  const rows=Object.entries(profile).sort((a,b)=>b[1]-a[1]);
  const tot=rows.reduce((s,r)=>s+r[1],0)||1;
  return {
    frameshift: frameshiftFraction(profile),
    n: rows.length,
    top: rows.slice(0,5).map(([label,v])=>({label, pct:100*v/tot}))
  };
}
