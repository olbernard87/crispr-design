import {nmWords, condWords, primerCond} from "../ui/primer-conc.js";
import {SITE} from "../core/site.js";
import {buildExonModel, CATALOGUE, LOCUS_PAD} from "../bio/model.js";
import {clearNear, noGeneFound} from "../ui/genes.js";
import {dimerRisk, endPenalty, hairpinUnchecked, PRIMER_GC, primerStats, PAIRS_MAX, PAIRS_DEFAULT} from "../bio/primers.js";
import {ARM_5P_MIN, ARM_BLOCK, ARM_PRIMES, TA_QPCR, TM_MARGIN,
        badGdna, gClass, gVerdict, gWords, gdnaCall} from "../bio/gdna.js";
/* Re-exported so the suite and the other tabs keep one import path, while the
   decision itself lives at the bio layer where js/io/project.js can reach it
   without closing a cycle. */
export {ARM_5P_MIN, ARM_BLOCK, ARM_PRIMES, TA_QPCR, TM_MARGIN,
        badGdna, gVerdict, gWords, gdnaCall};
import {RC, RCk, cleanSeq} from "../bio/seq.js";
import {chip, legend as glLegend} from "../core/glossary.js";
import {END_RUN_MIN} from "../bio/primers.js";
import {identifySite} from "../bio/nucleases.js";
import {$, copy, needGene, say, today} from "../core/dom.js";
import {F, L, T, badLetters, bp, coord, qty, sF, sE, siteCompat, siteGeom, siteWhy} from "../core/i18n.js";
import {S} from "../core/state.js";
import {canonSymbol, gencodeTx, jget, locateGene, refseqTx} from "../data/ucsc.js";
import {askScope} from "../io/scope.js";
import {fitCols, glossaryBlock, leadIdx, paintSheet} from "../io/export.js";

/* Exported so the junction model can be MEASURED rather than mirrored.
   tools/synth-gene.mjs carries a spliceMine() that reproduces this function,
   and a test against that copy proves only the copy - which is how the
   minus-strand placeholder bug above survived unseen. */
/* `rc` is how a minus-strand exon is flipped. It defaults to RC(), which is
   what the real mRNA wants; the repeat mask is spliced through the same
   function with RCk() so UCSC's lower case is not flattened on the way. */
export function splice(ref,dna,winA,rc){
  const RCx=rc||RC;
  const es=String(ref.exonStarts).split(",").filter(x=>x!=="").map(Number);
  const ee=String(ref.exonEnds).split(",").filter(x=>x!=="").map(Number);
  const minus=ref.strand==="-";
  const idx=es.map((_,i)=>i).sort((a,b)=>minus?es[b]-es[a]:es[a]-es[b]);
  let mrna="", junc=[], blocks=[], acc=0;
  idx.forEach((k,n)=>{
    let seg=dna.slice(es[k]-winA,ee[k]-winA);
    if(minus) seg=RCx(seg);
    blocks.push({exon:n+1,gStart:es[k],gEnd:ee[k],mStart:acc,mEnd:acc+seg.length-1,len:seg.length});
    acc+=seg.length; mrna+=seg;
    if(n<idx.length-1){
      const nx=idx[n+1];
      const intron=minus?(es[k]-ee[nx]):(es[nx]-ee[k]);
      /* The genomic bases a primer would face if it carried on PAST the
       * junction, in TRANSCRIPT orientation so one arithmetic serves both
       * strands: contL[i] is what transcript position (at-1-i) meets on
       * genomic DNA, contR[i] what position (at+i) meets.
       *
       * This is what turns the junction check into a measurement. A forward
       * primer's 3' arm sits on the right exon and reads back into contL; a
       * reverse primer's sits on the left exon and reads forward into contR.
       * Where those bases happen to match the mRNA, the primer's perfect 3'
       * run is LONGER than its arm - on HMMR qPCR pair 2 the arm is 16 nt but
       * the last base of intron 11 coincides with the last base of exon 11,
       * so the genome offers a 17 nt perfect run. Guessing from the arm alone
       * would have put that pair one base below the priming threshold.
       *
       * Out of range reads as N, which matches nothing.
       *
       * The comment used to say "via RC()", and that was wrong: RC("") is "",
       * not "N". So on the MINUS strand an out-of-range read contributed
       * NOTHING instead of a placeholder, the string came back shorter than
       * CONT, and every index after it slid by one - which moves the measured
       * 3-prime run, which decides whether a pair is called blocked on
       * genomic DNA. Only reachable within ~8 kb of a chromosome terminus,
       * where the fetch window is clipped, so it had never been seen. The
       * plus branch always had its ||"N"; the minus branch did not. */
      const CONT=14;
      const at=i=>dna.charAt(i)||"N";          // one placeholder, both strands
      let contL="", contR="";
      for(let i=0;i<CONT;i++){
        contL+=minus?RCx(at(ee[nx]-winA+i)):at(es[nx]-winA-1-i);
        contR+=minus?RCx(at(es[k]-winA-1-i)):at(ee[k]-winA+i);
      }
      junc.push({at:acc,leftExon:n+1,rightExon:n+2,intron,contL,contR});
    }
  });
  return {mrna,junc,blocks,minus};
}

/* The search envelope, named once. These numbers were literals in the loop and
 * typed again into the no-candidate message, which tools/prose.mjs exists to
 * catch: a message quoting 200 bp while the loop searched to 180 is worse than
 * no message. The loop and the prose now read the same constants, and the
 * tests assert the constants rather than the literal spelling - the same
 * lesson the reverse-primer assertion taught earlier in this file. */
export const Q_LEN_MIN=18, Q_LEN_MAX=25;      // primer length, both primers
export const Q_TM_MIN=58, Q_TM_MAX=63;        // primer Tm window
export const Q_AMP_MIN=70, Q_AMP_MAX=200;     // cDNA amplicon, standard qPCR range
export const Q_DTM_MAX=1.5;                   // Tm difference between the two primers
export const Q_ROOM=90;                       // mRNA needed downstream of the cut

/* Choose up to three pairs, preferring genuine fallbacks.
 *
 * Pairs separated by at least 30 nt fail independently: a SNP, a repeat or a
 * secondary structure under one is unlikely to sit under the others. But that
 * rule can only be met when the usable window is wide enough, and often it is
 * not - a gene with a single exon-exon junction downstream of the cut confines
 * every valid forward primer to a few nucleotides. On RHO, 143 valid pairs
 * all start between 427 and 434, and this step used to keep ONE and drop 142
 * usable designs, leaving no way to tell "only one is possible" from "many
 * exist, all close together". The remaining slots are now filled with variants
 * and labelled as such, which is what the Sanger tab already does.
 *
 * Exported so the behaviour is tested here rather than in a copy of it. */
/* Named so the sentence that explains the shortfall cannot drift from it. */
export const FS_SEP=30;         // nt two independent pairs' forward primers must differ by

/* Locating a pair the user already holds on the spliced mRNA.
 *
 * Every branch here is a mistake a real person makes: pasting the reverse
 * primer into the forward field, pasting a primer's reverse complement,
 * designing on genomic DNA instead of the transcript, naming the wrong gene or
 * the wrong species, or holding a pair whose two primers simply do not face
 * each other on this transcript. Returning a bare "not found" for all of them
 * would send the user hunting through the wrong one, so each case gets its own
 * code and the renderer turns it into an instruction.
 *
 * Pure, so the cases are tested rather than clicked through. */
export function locatePair(mrna,F,R){
  const mr=String(mrna||"");
  const all=(hay,needle)=>{
    const at=[]; if(!needle) return at;
    for(let i=hay.indexOf(needle);i>=0;i=hay.indexOf(needle,i+1)) at.push(i);
    return at;
  };
  if(!F||F.length<12) return {error:"fwdShort",n:F?F.length:0};
  if(!R||R.length<12) return {error:"revShort",n:R?R.length:0};

  const f=all(mr,F), fRC=all(mr,RC(F));
  const r=all(mr,RC(R)), rAsIs=all(mr,R);

  /* Swapped fields first: it is the most common mistake and the most
     confusing to diagnose from a "not found". */
  if(!f.length&&fRC.length&&!r.length&&rAsIs.length) return {error:"swapped"};
  if(!f.length&&fRC.length) return {error:"fwdIsReverse"};
  if(!r.length&&rAsIs.length) return {error:"revIsForward"};
  if(!f.length) return {error:"fwdMissing"};
  if(!r.length) return {error:"revMissing"};
  if(f.length>1) return {error:"fwdMultiple",n:f.length};
  if(r.length>1) return {error:"revMultiple",n:r.length};

  const fs=f[0], fEnd=fs+F.length-1, rs=r[0], re=rs+R.length-1;
  if(re<=fEnd) return {error:"order"};
  if(rs<=fEnd) return {error:"overlap",by:fEnd-rs+1};
  return {fs,fEnd,rs,re,amp:re-fs+1};
}

/* The same measurement the design path makes, on a pair that was handed to us.
 * `dna` is optional and only sharpens the diagnosis: a primer absent from the
 * mRNA but present in the gene's genomic window is intronic, which is a very
 * different problem from a wrong gene.
 * `msk` is the mRNA with UCSC's soft-masking kept, same length and same
 * coordinates; omitted, the repeat terms read 0, which is what every caller
 * did before the masking was noticed. */
export function verifyPair(T,F,R,dna,msk){
  const loc=locatePair(T.mrna,F,R);
  if(loc.error){
    if((loc.error==="fwdMissing"||loc.error==="revMissing")&&dna){
      const seq=loc.error==="fwdMissing"?F:R;
      if(dna.indexOf(seq)>=0||dna.indexOf(RC(seq))>=0)
        return {error:loc.error==="fwdMissing"?"fwdIntronic":"revIntronic"};
    }
    return loc;
  }
  const {fs,fEnd,rs,re,amp}=loc;
  /* The conditions in force, threaded into every Tm here (primer, gDNA mis-prime
     and dimer) so the whole verdict is read at the reader's Na+/Mg2+/dNTP, not
     just the concentration. primerStats, dimerRisk and gdnaCall->primerTm all
     take the object. */
  const cond=primerCond();
  const G=gdnaCall(T.junc,fs,fEnd,rs,re,amp,T.mrna,cond);
  /* No junction anywhere between or under the primers: the pair sits inside a
     single exon, so genomic DNA gives a product of the SAME length. gWords
     reaches that conclusion from gSize === amp on its own. */
  const mF=msk?String(msk).slice(fs,fEnd+1):null;
  const mR=msk?String(msk).slice(rs,re+1):null;
  return {F:primerStats(F,cond,mF),R:primerStats(R,cond,mR),amp,fs,re,
          noJunction:!G,
          J:G?G.J:null, spanning:G?G.spanning:false,
          arm3:G?G.arm3:null, run3:G?G.run3:null, tmRun:G?G.tmRun:null,
          gTm:G?G.gTm:false, gBlock:G?G.gBlock:false, gPartial:G?G.gPartial:false,
          gSize:G?G.gSize:amp,
          dimer:(()=>{const d=dimerRisk(F,R,cond);return d.hot||d.end;})()};
}


/* The best of those, as genuinely different designs. Same separation rule as
 * pickPairs, already-chosen pairs excluded, capped at five - without the cap a
 * gene like HMMR would unfold hundreds of them. `cands` must be sorted best
 * first, which is how designQpcr holds it. */
export function pickDropped(cands,picked,cap){
  const out=[], max=cap===undefined?5:cap, taken=picked||[];
  for(const p of cands||[]){
    if(out.length===max) break;
    if(taken.indexOf(p)>=0||!badGdna(p)) continue;
    /* Separated from the OFFERED pairs as well, not just from each other.
       Measured on the synthetic plus-strand gene: without this, a set-aside
       pair sharing a forward primer with an offered one was listed, so the
       same oligo appeared twice on screen - once to order, once as a warning.
       The list is for other options, not for variants of what is already
       above it. */
    if(taken.some(q=>Math.abs(q.fs-p.fs)<FS_SEP)) continue;
    if(out.every(q=>Math.abs(q.fs-p.fs)>=FS_SEP)) out.push(p);
  }
  return out;
}

/* `want` defaults to 3 so every existing caller and test keeps its meaning;
   the tab passes the reader's choice. Independence is still settled first: two
   genuinely independent pairs beat three variants of one amplicon. */
export function pickPairs(cands,want){
  want=Math.max(1,Math.min(PAIRS_MAX,+want||PAIRS_DEFAULT));
  const picked=[];
  for(const p of cands){ if(picked.every(q=>Math.abs(q.fs-p.fs)>=FS_SEP)) picked.push(p); if(picked.length===want) break; }
  const nIndependent=picked.length;
  if(picked.length<want) for(const p of cands){
    if(picked.length===want) break;
    if(picked.includes(p)) continue;
    // Not a different design if both oligos are the same sequence.
    if(picked.some(q=>q.F.seq===p.F.seq&&q.R.seq===p.R.seq)) continue;
    picked.push(p);
  }
  picked.forEach((p,i)=>{ p.independent=i<nIndependent; });
  return {picked,nIndependent};
}

/* A cut is a BOUNDARY between two bases, not a base - and junc.at is one too,
   being a cumulative length - so the two are only comparable if this maps a
   boundary as well. It mapped a base.
   On the plus strand the arithmetic is the same either way: both coordinates
   count the bases lying before the point. On the minus strand it is not.
   Transcript position k holds forward base gEnd-1-k, so the boundary at
   forward g - the bond between forward bases g-1 and g - falls after
   transcript base gEnd-1-g, which is mStart+(gEnd-g). Mapping it as a base
   put every minus-strand cut one base towards the 3' end, and the boundary at
   an exon's own gEnd fell outside the half-open range entirely and came back
   -1. The caller reads -1 as "intronic position": the downstream search then
   started at 0 and `J.at > cutM` passed for every junction, so a cut at the
   very end of an exon was designed around as if it were not on the mRNA.
   Both ends are inclusive here, which is right rather than sloppy: a junction
   is one boundary with two spellings - the left exon's gEnd and the right
   exon's gStart - and both must map to the same transcript boundary. They do.
   A boundary strictly inside an intron matches no block and is still -1.
   Exported so the assertion runs against this function rather than a copy of
   it: the suite's own header counts nine blocks that mirror production logic
   because it was not exported, and this is the kind of arithmetic where two
   derivations of the same misconception agree with each other. */
export function genomicToMrna(T,g){
  for(const b of T.blocks) if(g>=b.gStart&&g<=b.gEnd)
    return T.minus ? b.mStart+(b.gEnd-g) : b.mStart+(g-b.gStart);
  return -1;
}

/* The sentence that replaces "the gene may be single-exon, or the 3' region
 * too short". Four situations, each measured rather than supposed:
 * the window downstream of the cut is too short for the loop to run at all;
 * no forward primer passes composition and the 58-63 C window; forwards pass
 * but no reverse primer ever qualifies; or pairs were formed and one gate
 * killed most of them. Only the last reports a percentage, and only over the
 * pair-level counters, which share a denominator.
 *
 * Exported so the branches are tested rather than reached by clicking. */
export function emptyWhy(gate,mlen,cutM,fr,nJunc,nDown){
  const lo=cutM>=0?Math.max(0,cutM):0;
  const room=mlen-lo;
  const n=x=>x.toLocaleString(fr?"fr-FR":"en-US");
  if(!gate.fwdTried) return fr
    ?`<b>La région en aval de la coupure est trop courte.</b> Il reste ${n(room)} nt d'ARNm après la coupure, et il en faut plus de ${Q_ROOM} pour loger un amplicon de ${Q_AMP_MIN} ${bp()} et son amorce inverse. Visez une coupure plus en amont, ou un autre exon.`
    :`<b>The region downstream of the cut is too short.</b> ${n(room)} nt of mRNA remain after the cut, and more than ${Q_ROOM} are needed to fit a ${Q_AMP_MIN} ${bp()} amplicon and its reverse primer. Aim for a cut further upstream, or another exon.`;
  if(!gate.fwdOk) return fr
    ?`<b>Aucune amorce sens n'est utilisable dans cette région.</b> ${n(gate.fwdTried)} fenêtres de ${Q_LEN_MIN} à ${Q_LEN_MAX} nt ont été testées en aval de la coupure : aucune ne tient à la fois dans la fenêtre de Tm ${Q_TM_MIN}–${Q_TM_MAX} °C et dans les critères de composition — GC ${PRIMER_GC[0]}–${PRIMER_GC[1]} %, pas d'homopolymère de plus de 5. La séquence y est probablement trop riche ou trop pauvre en GC. Essayez un autre exon.`
    :`<b>No usable forward primer exists in this region.</b> ${n(gate.fwdTried)} windows of ${Q_LEN_MIN} to ${Q_LEN_MAX} nt were tested downstream of the cut, and none fits both the ${Q_TM_MIN}-${Q_TM_MAX} °C Tm window and the composition criteria - GC ${PRIMER_GC[0]}-${PRIMER_GC[1]} %, no homopolymer longer than 5. The sequence there is probably too GC-rich or too GC-poor. Try another exon.`;
  /* Two facts about the transcript are absolute, so they are stated as facts
     rather than as a share of rejections. On a single-exon gene the junction
     gate would kill every pair that reached it - but pairs killed earlier by
     dTm or by a dimer never reach it, so the measured share came out at 56 %
     on the synthetic one-exon gene. Reporting 56 % where the answer is "there
     is no junction at all" would understate it. */
  if(nJunc===0) return fr
    ?`<b>Ce transcrit n'a qu'un seul exon.</b> Il n'y a aucune jonction exon-exon à franchir, donc <b>aucune paire d'amorces ne peut distinguer l'ADN génomique de l'ADNc</b> sur ce gène : les deux donneront le même produit, de la même taille. Un traitement DNase sur l'ARN et un contrôle sans transcriptase inverse deviennent la seule garantie, et la courbe de fusion doit être examinée.`
    :`<b>This transcript has a single exon.</b> There is no exon-exon junction to cross, so <b>no primer pair can distinguish genomic DNA from cDNA</b> on this gene: both give the same product, at the same size. A DNase treatment of the RNA and a no-reverse-transcriptase control become the only guarantee, and the melt curve must be inspected.`;
  if(nDown===0) return fr
    ?`<b>Toutes les jonctions de ce transcrit sont en amont de votre coupure.</b> Il en compte ${n(nJunc)}, et aucune ne se trouve en aval, alors que les amorces doivent y être placées pour mesurer la dégradation par NMD. Visez un exon plus en amont : la coupure doit laisser au moins une jonction derrière elle.`
    :`<b>Every junction in this transcript lies upstream of your cut.</b> It has ${n(nJunc)}, and none sits downstream, where the primers must go to measure NMD decay. Aim for an exon further upstream: the cut must leave at least one junction behind it.`;
  const killed={order:gate.order,dTm:gate.dTm,dimer:gate.dimer,junction:gate.junction};
  const tot=Object.keys(killed).reduce((a,k)=>a+killed[k],0);
  if(!tot) return fr
        ?`<b>Aucune amorce inverse n'est utilisable.</b> ${n(gate.fwdOk)} amorces sens passent les critères, mais sur les ${n(gate.revNone)} combinaisons amorce sens × longueur d'amplicon testées, aucune amorce inverse de ${Q_LEN_MIN} à ${Q_LEN_MAX} nt ne tient dans la fenêtre de Tm ${Q_TM_MIN}–${Q_TM_MAX} °C. Essayez un autre exon.`
    :`<b>No usable reverse primer exists.</b> ${n(gate.fwdOk)} forward primers pass, but across the ${n(gate.revNone)} forward-primer-by-amplicon-length combinations tested, no reverse primer of ${Q_LEN_MIN} to ${Q_LEN_MAX} nt fits the ${Q_TM_MIN}-${Q_TM_MAX} °C Tm window. Try another exon.`;
  const LBL={
    order:[`le recouvrement des deux amorces`,`the two primers overlapping`],
    dTm:[`l'écart de Tm maximal de ${String(Q_DTM_MAX).replace('.',',')} °C entre les deux amorces`,`the ${Q_DTM_MAX} °C maximum Tm difference between the two primers`],
    dimer:[`le test de dimère en 3′`,`the 3′ dimer test`],
    junction:[`l'absence de jonction exon-exon entre les deux amorces`,`the absence of an exon-exon junction between the two primers`]};
  const FIX={
    order:[`Réduisez l'exigence sur l'amplicon en visant une coupure plus en amont.`,`Aim for a cut further upstream, which widens the usable amplicon window.`],
    dTm:[`La séquence disponible ne permet pas d'apparier les deux Tm. Un autre exon donnera d'autres options.`,`The available sequence cannot match the two Tm values. Another exon will give other options.`],
    dimer:[`Les amorces possibles se replient l'une sur l'autre par leur extrémité 3′. Un autre exon donnera d'autres options.`,`The possible primers fold onto each other at their 3′ ends. Another exon will give other options.`],
    junction:[`Des jonctions existent en aval de votre coupure, mais aucune ne tombe entre deux amorces valides dans un amplicon de ${Q_AMP_MIN} à ${Q_AMP_MAX} ${bp()} : elles sont trop éloignées les unes des autres. Visez un exon plus en amont, ou une coupure plus proche d'une jonction.`,
              `Junctions do exist downstream of your cut, but none falls between two valid primers inside a ${Q_AMP_MIN} to ${Q_AMP_MAX} ${bp()} amplicon: they are too far apart. Aim for an exon further upstream, or a cut closer to a junction.`]};
  let worst="order";
  for(const k in killed) if(killed[k]>killed[worst]) worst=k;
  const pct=Math.round(100*killed[worst]/tot);
  return fr
    ?`<b>Aucune paire ne satisfait toutes les contraintes à la fois.</b> La contrainte qui a éliminé le plus de combinaisons est <b>${LBL[worst][0]}</b> : ${pct} % des ${n(tot)} paires formées. ${FIX[worst][0]}`
    :`<b>No pair satisfies every constraint at once.</b> The constraint that discarded the most combinations is <b>${LBL[worst][1]}</b>: ${pct} % of the ${n(tot)} pairs formed. ${FIX[worst][1]}`;
}

/* What a run KEEPS, which is not the same as what it computed.

   Under a hydrolysis probe the answer is the junction list and the catalogue
   panel; the primer search still ran and its pair was stored anyway. Nothing
   on screen showed it - renderQpcr branches on the chemistry - but
   io/project.js asked two different questions about the same state: the qPCR
   SHEET is built only when the chemistry is not "probe", while the À
   COMMANDER block read `picked` without asking at all. So a workbook with no
   qPCR sheet in it still listed "Paire RT-qPCR n° 1 - FORWARD/REVERSE" under
   À COMMANDER. Seen on a real export: the reader was asking which TaqMan
   assay to order while holding a file that already offered him SYBR primers
   to order, designed for a chemistry he had not chosen.

   Exported so the assertion runs against the rule production uses, not
   against a copy of it. */
export const keepPairs=(chem,picked)=>chem==="probe"?[]:(picked||[]);

/* The junctions a catalogue assay may sit on: those downstream of the cut on
   the reference transcript built here. Written once because two places need
   it - the probe route, which is the whole answer there, and the SYBR route,
   which carries it alongside the pairs - and two copies of a coordinate
   convention is two chances to get the strand wrong.

   `dCut` is null when the cut is not on this transcript at all (cutM < 0);
   every junction is then listed, because nothing has been excluded and the
   panel must not claim otherwise. */
export function junctionsAfterCut(T,cutM){
  return T.junc.filter(J=>cutM<0||J.at>cutM).map(J=>{
    const L=T.blocks[J.leftExon-1], R=T.blocks[J.rightExon-1];
    return {left:J.leftExon,right:J.rightExon,intron:J.intron,mPos:J.at,
            /* UCSC exons are 0-based half-open, so the last exonic base in
               TRANSCRIPT order is gEnd on the plus strand (gEnd-1 zero-based,
               gEnd one-based) and gStart+1 on the minus strand. Reporting
               gStart gave the first INTRONIC base - one off, on every
               minus-strand gene.
               BOTH ends are reported: a donor coordinate alone does not
               identify a junction, because two junctions can share a donor
               and differ at the acceptor, and the panel tells the reader to
               match on the coordinate. Found by an outside review. */
            gPos:T.minus?L.gStart+1:L.gEnd,
            gAcc:R?(T.minus?R.gEnd:R.gStart+1):null,
            dCut:cutM>=0?J.at-cutM:null};
  });
}

export async function designQpcr(){
  const fr=S.lang==="fr";
  let gene=$("qGene").value.trim(), species=$("qSpecies").value;
  /* Stripped of formatting, NOT of letters. These four handlers used to run
     .replace(/[^ACGT]/g,"") on the textarea, which deleted an N and spliced
     its flanks together - so everything downstream, identifySite included,
     searched for a molecule the user never pasted, and the refusal
     identifySite had been given could never fire. cleanSeq reports what it
     cannot place and the run stops on it. */
  const {seq:raw,bad:rawBad}=cleanSeq($("qSeq").value);
  $("qOut").innerHTML="";
  /* Cleared before the run, so a failure cannot leave the previous result in
     state. applyLang re-renders every tab that holds one, so a language switch
     after a failed run used to paint the old success back over the error. */
  S.qpcr=null; S.qpcrRun=null;
  if(!gene){ needGene("stQ"); return; }
  if(rawBad.length){ say("stQ",(fr)=>badLetters(fr,rawBad,"spacer"),true); return; }
  /* Kept whole: raw.slice(0,20) used to cut a SaCas9 or Cas12a guide down to
     SpCas9 length, and the cut it then placed fed J.at > cutM below - a
     discrete test, where 2 nt can change which junction is offered. */
  const spacer=raw;
  $("goQpcr").disabled=true;
  try{
    say("stQ",(fr)=>fr?"Construction de l'ARNm…":"Building the mRNA…");
    const loc=await locateGene(gene,species);
    if(!loc){ noGeneFound("stQ","qGene"); return; }
    const a=Math.max(0,loc.start-LOCUS_PAD), b=loc.end+LOCUS_PAD;
    let tx=await gencodeTx(gene,species,loc.chrom,a,b);
    if(!tx.length) tx=await refseqTx(gene,species,loc.chrom,a,b);
    if(!tx.length){ say("stQ",(fr)=>F().noCoding,true); return; }
    gene=canonSymbol(tx,gene);
    /* Remembered only once the annotation has confirmed it, in the spelling
       the annotation uses - so the suggestion list never teaches a typo. */
    clearNear("qGene");
    const m=buildExonModel(tx), ref=m.ref;
    const j=await jget("/getData/sequence",{genome:species,chrom:loc.chrom,start:a,end:b});
    /* UCSC serves the sequence SOFT-MASKED: lower case where RepeatMasker
       called a repeat. The site used to uppercase it on arrival and throw that
       away, so a primer sitting inside an Alu looked like any other. The case
       is kept here and spliced alongside the mRNA, so each candidate can be
       measured against the mask it actually sits on. */
    const soft=String(j.dna||"");
    const dna=soft.toUpperCase();
    const T=splice(ref,dna,a);
    const msk=splice(ref,soft,a,RCk).mrna;
    /* Nuclease inferred from the spacer itself, as on the Sanger tab. */
    const site=identifySite(dna,spacer);
    if(!site.ok){
      $("qOut").innerHTML="";
      say("stQ",(fr)=>siteWhy(site,gene,fr),true);
      return;
    }
    const cutG=a+site.cut;
    const cutM=genomicToMrna(T,cutG);
    const mr=T.mrna;
    /* The PCR conditions in force for this run, read once and threaded into
       every Tm (primer, gDNA mis-prime, dimer) and stored on the design so the
       result and its export carry the Na+/Mg2+/dNTP the numbers were computed
       at - not only the concentration, as before the ion controls existed. */
    const cond=primerCond();
    /* The hydrolysis-probe route is answered HERE, before a single primer is
       searched for, because it does not depend on one and must not fail with
       one. The search ran for both chemistries and returned early whenever it
       kept nothing - so a reader who had chosen a catalogue assay, and wanted
       only the list of junctions the tool had already computed the inputs
       for, was told instead that "no combination satisfies every constraint
       at once". A SYBR primer failure is not evidence that no commercial
       probe assay exists. Reproduced by an outside review on a mocked 80 nt
       transcript: cut at 10, junction at 40, chemistry "probe", the room gate
       stopped the search and the run came back with nothing.
       An empty junction list is a finished answer too, and the panel says so
       in the table; it is not a failure. */
    if($("qChem").value==="probe"){
      S.qpcr={gene,species,chrom:loc.chrom,ref:ref.name,cutM,mlen:mr.length,
              nExons:T.blocks.length,minus:T.minus,picked:[],site,nM:cond.nM,cond,
              nCand:0,nIndependent:0,okJunc:junctionsAfterCut(T,cutM),dropped:[],
              chem:"probe",vendor:$("qVendor").value,spacer};
      say("stQ","");
      renderQpcr();
      return;
    }
    say("stQ",(fr)=>fr?"Calcul des amorces…":"Computing primers…");

    const mk=(s,m)=>primerStats(s,cond,m);
    /* A reverse primer depends only on where it ends and how long it is, not
     * on the forward primer it is being paired with - yet it was being rebuilt
     * and re-measured inside the innermost loop, so the same few thousand
     * primers were computed 7.2 million times. On CFTR that was 23.8 s in the
     * browser. Built once per end position, on demand, it is the same set of
     * primers in the same order for 1/60th of the time.
     */
    const revCache=new Array(mr.length);
    const revFor=re=>{
      let v=revCache[re];
      if(v===undefined){
        v=[];
        for(let rl=Q_LEN_MIN;rl<=Q_LEN_MAX;rl++){
          const rs=re-rl+1; if(rs<0) continue;
          const P=mk(RC(mr.slice(rs,re+1)),msk.slice(rs,re+1));
          if(P.ok&&P.tm>=Q_TM_MIN&&P.tm<=Q_TM_MAX) v.push({P,rs});
        }
        revCache[re]=v;
      }
      return v;
    };
    const out=[];
    const lo=cutM>=0?Math.max(0,cutM):0;
    /* Which constraint emptied the pool. The Sanger tab has named its binding
     * constraint since js/tabs/primers.js:85 - a flat counter incremented at
     * every `continue` inside ONE loop level, so all counts share a
     * denominator - while this tab answered "the gene may be single-exon, or
     * the 3' region too short": a guess, with nothing measured behind it, and
     * the one thing CLAUDE.md forbids. Same idiom here so the two cannot drift.
     *
     * fwd* and revNone sit at OUTER loop levels, so they are reported as plain
     * counts and never folded into the percentage - mixing denominators would
     * make the share meaningless. The tie-break below is a preference among
     * valid reverse primers, not a rejection, so it is deliberately uncounted;
     * it can only fire once a pair has already passed every gate, which cannot
     * happen in the empty-pool case this report serves. */
    const gate={fwdTried:0,fwdOk:0,revNone:0,order:0,dTm:0,dimer:0,junction:0};
    for(let fs=lo;fs<mr.length-Q_ROOM;fs++){
      for(let fl=Q_LEN_MIN;fl<=Q_LEN_MAX;fl++){
        gate.fwdTried++;
        const F2=mk(mr.slice(fs,fs+fl),msk.slice(fs,fs+fl));
        if(!F2.ok||F2.tm<Q_TM_MIN||F2.tm>Q_TM_MAX) continue;
        gate.fwdOk++;
        for(let amp=Q_AMP_MIN;amp<=Q_AMP_MAX;amp++){
          const re=fs+amp-1;
          if(re>=mr.length) break;
          let best=null;
          const revs=revFor(re);
          if(!revs.length){ gate.revNone++; continue; }
          // Same primers, same rl order, so the tie-break below is unchanged.
          for(const {P:R2,rs} of revs){
            if(rs<=fs+fl){ gate.order++; continue; }
            if(Math.abs(F2.tm-R2.tm)>Q_DTM_MAX){ gate.dTm++; continue; }
            /* dimerRisk, not dimer3: see js/bio/primers.js - the old test
               could only see two 3' ends meeting. */
            { const d=dimerRisk(F2.seq,R2.seq,cond); if(d.hot||d.end){ gate.dimer++; continue; } }
            /* Keep the reverse primer that MATCHES the forward one best, not
               the first length that happens to pass. The loop used to break on
               the first hit, which is always the shortest acceptable primer and
               therefore the coolest one in the 58-63 window - a systematic bias
               against the term this ranking weights most heavily.
               That cure was then applied TWICE, and the second copy ran first.
               A dTm pre-selection stood here, above gdnaCall, so a reverse
               primer a fraction worse on dTm but which BLOCKS amplification
               from genomic DNA was discarded before its discrimination was
               ever measured - and the penalty below, which exists to rank
               exactly that, could not reach it. Found by an outside review,
               with a pair scoring 8.07 kept over one scoring 4.07.
               dTm is already a term in that penalty, weighted 3 and weighted
               most heavily of all, which is where the shortest-primer bias is
               really cured. Every reverse primer that passes the gates is now
               measured, and the lowest penalty wins. */
            const G=gdnaCall(T.junc,fs,fs+fl-1,rs,re,amp,mr,cond);
            if(!G){ gate.junction++; continue; }
            const J=G.J, gSize=G.gSize;
            const dCut=cutM>=0?(fs-cutM):null;
            /* 3'-end quality, which this tab computed and then ignored while
               the Sanger tab next door scored all three. A missing GC clamp, a
               homopolymer run and a GC-rich last five bases all promote
               mispriming, and qPCR is LESS forgiving of that than Sanger: a
               non-specific product is not a messy trace, it is signal. Same
               terms and weights as js/tabs/primers.js, so the two tabs cannot
               disagree about what a good primer is. */
            const ends=endPenalty(F2,R2);
            const pen=Math.abs(F2.tm-R2.tm)*3+Math.abs((F2.tm+R2.tm)/2-60)*2
              +Math.abs(amp-120)/15
              /* Ranked on the genomic discrimination that was measured, not on
                 the spanning category it used to reward: an amplicon-spanning
                 pair behind a 4 kb intron is safer than a primer-spanning pair
                 whose 3' arm is long enough to prime. The old terms gave the
                 second one a bonus and the first a penalty. */
              +(G.gBlock?0:G.gPartial?3:gSize>=2000?1:8)
              +ends
              +(dCut!=null&&dCut>=0?Math.min(dCut,2000)/800:4);
            if(best&&pen>=best.pen) continue;
            best={F:F2,R:R2,amp,fs,re,J,spanning:G.spanning,arm3:G.arm3,run3:G.run3,
                  tmRun:G.tmRun,gTm:G.gTm,
                  gBlock:G.gBlock,gPartial:G.gPartial,gSize,dCut,pen};
          }
          if(best) out.push(best);
        }
      }
    }
    if(!out.length){
      say("stQ","");
      $("qOut").innerHTML=`<div class="note warn">${emptyWhy(gate,mr.length,cutM,fr,
        T.junc.length,T.junc.filter(J=>cutM<0||J.at>cutM).length)}</div>`;
      /* A run that reaches here HAS finished - it searched every combination
         and kept none, and the box above says which constraint removed the
         most. S.qpcr stays null because there is no design to hold, so the
         export question could not tell this apart from a run that fell over,
         and told the user his analysis "did not finish" when it had. This records
         the attempt and its gene; nothing reads it as a result. */
      /* Stamped with the chemistry it failed under, so a chemistry change can
         tell a marker that still answers the question from one that does not. */
      S.qpcrRun={gene,species,empty:true,chem:$("qChem").value};
      return;
    }
    out.sort((x,y)=>x.pen-y.pen);
    const {picked,nIndependent}=pickPairs(out,+($("qCount")&&$("qCount").value)||3);
    /* Three categories layered on pickPairs' independent/not split, by the same
       forward-start metric it already uses (FS_SEP). A primer footprint is at
       most Q_LEN_MAX bases: below that the forward annealing sites physically
       overlap (very close); from one footprint up to FS_SEP the primers are
       distinct but the amplicon largely coincides (alternative); FS_SEP or more
       apart is independent, which is exactly the set pickPairs marked. Geometric
       and scaled to this tab's primer length, not asserted as a constant - the
       same reasoning the Sanger tab uses, on its own geometry. */
    const SEP_ALT=Q_LEN_MAX;
    picked.forEach((p,i)=>{
      if(p.independent){ p.sepClass="independent"; p.sepFrom=null; return; }
      const sepFrom=Math.min(...picked.slice(0,i).map(q=>Math.abs(q.fs-p.fs)));
      p.sepFrom=sepFrom;
      p.sepClass = sepFrom>=SEP_ALT ? "alternative" : "veryclose";
    });
    const nAlt=picked.filter(p=>p.sepClass==="alternative").length;
    const nVeryClose=picked.filter(p=>p.sepClass==="veryclose").length;
    /* Separation actually obtained across the kept set, on forward starts; null
       for a single pair. Read by the "independent pairs" note. */
    const sepReal=picked.length<2?null:Math.min(...picked.flatMap((a,i)=>
      picked.slice(i+1).map(b=>Math.abs(a.fs-b.fs))));
    /* The per-step tally behind the result. qPCR keeps the single best reverse
       per (forward x amplicon) slot, so `valid` is how many slots yielded a
       pair, not a raw combination count; the gate counters above are the
       per-constraint eliminations, each combination counted once at the first
       gate that stopped it. */
    const diag={fwdTried:gate.fwdTried, fwdOk:gate.fwdOk,
                killed:{revNone:gate.revNone, order:gate.order, dTm:gate.dTm,
                        dimer:gate.dimer, junction:gate.junction},
                valid:out.length, nIndependent, nAlt, nVeryClose};
    /* Pairs the ranking pushed aside because genomic DNA would amplify. Shown
     * collapsed rather than hidden, the same way the Design tab folds rejected
     * guides: the user can still choose one knowingly, which is the only honest
     * form of "let the user decide" here. A checkbox that relaxed the verdict
     * would instead let whoever forgets the DNase switch off the warning, and
     * it is the forgetful user the warning exists for.
     *
     * Same separation rule as pickPairs, so the list offers genuinely different
     * designs instead of fifty variants of one amplicon. Capped at five.
     *
     * Deliberately NOT in the Excel export and carrying no tick box: a
     * workbook listing a pair labelled "indistinguishable from the cDNA" is
     * exactly how an ordering mistake happens. */
    const dropped=pickDropped(out,picked);
    const okJunc=junctionsAfterCut(T,cutM);
    S.qpcr={gene,species,chrom:loc.chrom,ref:ref.name,cutM,mlen:mr.length,nExons:T.blocks.length,
            minus:T.minus,
            picked:keepPairs($("qChem").value,picked),site,
            nM:cond.nM,cond,
            nCand:out.length,nIndependent,nAlt,nVeryClose,sep:sepReal,diag,
            okJunc,dropped,chem:$("qChem").value,vendor:$("qVendor").value,spacer};
    say("stQ","");
    renderQpcr();
  }catch(e){ say("stQ",(fr)=>F().net+" ("+e.message+")",true); }
  finally{ $("goQpcr").disabled=false; }
}


function gChip(p,fr){
  return `<span class="chip ${gClass(p)}">${gWords(p,fr)}</span>`;
}

/* The discarded pairs, folded. No tick box on purpose: this list informs a
 * choice, it does not feed the export. Whoever wants one of these copies the
 * two sequences, which is a deliberate speed bump in front of a pair the tool
 * has just said genomic DNA would amplify. */
function dropBlock(Q,fr){
  const d=Q.dropped||[];
  if(!d.length) return "";
  const rows=d.map((p,i)=>`<tr>
      <td class="num-c">${i+1}</td>
      <td class="seq">${p.F.seq}</td>
      <td class="seq">${p.R.seq}</td>
      <td class="num-c">${p.amp}</td>
      <td class="num-c">${p.J.leftExon}–${p.J.rightExon}</td>
      <td class="num-c">${p.run3==null?"—":p.run3}</td>
      <td class="num-c">${p.tmRun==null?"—":p.tmRun.toFixed(0)}</td>
      <td class="num-c">${p.gSize}</td>
      <td>${gWords(p,fr)}</td></tr>`).join("");
  return `<details style="margin-top:14px">
    <summary style="cursor:pointer;font-size:14px;color:var(--accent)">${fr
      ?`Afficher les ${d.length} paires écartées pour mauvaise discrimination de l'ADN génomique`
      :`Show the ${d.length} pairs set aside for poor genomic-DNA discrimination`}</summary>
    <p style="color:var(--fg-dim);font-size:13.5px;margin:8px 0 6px">${fr
      ?`Ces paires satisfont tous les critères d'amorce — Tm, GC, ΔTm, absence de dimère 3′ — et franchissent bien une jonction exon-exon. Elles sont écartées sur le seul point qui reste : un reliquat d'ADN génomique donnerait un produit amplifiable, parfois de la même taille que l'ADNc. Elles sont montrées pour que le choix reste le vôtre, pas pour être commandées à la légère. Elles ne figurent pas dans le fichier Excel et n'ont pas de case à cocher : si vous en retenez une, copiez les deux séquences, et prévoyez traitement DNase et contrôle sans transcriptase inverse.`
      :`These pairs meet every primer criterion — Tm, GC, ΔTm, no 3′ dimer — and do cross an exon-exon junction. They are set aside on the one remaining point: residual genomic DNA would give an amplifiable product, sometimes the same length as the cDNA. They are shown so the choice stays yours, not so they can be ordered lightly. They are absent from the Excel file and carry no tick box: if you take one, copy the two sequences, and plan a DNase treatment and a no-reverse-transcriptase control.`}</p>
    <div class="well" style="margin-top:0"><table>
      <thead><tr>
        <th class="num-c">#</th>
        <th>${fr?"Sens 5′→3′":"Forward 5′→3′"}</th>
        <th>${fr?"Inverse 5′→3′":"Reverse 5′→3′"}</th>
        <th class="num-c">${fr?"ADNc pb":"cDNA bp"}</th>
        <th class="num-c">${fr?"Jonction":"Junction"}</th>
        <th class="num-c" data-tipkey="q.arm3" tabindex="0">${fr?"Appar. 3′":"3′ match"}</th>
        <th class="num-c">Tm °C</th>
        <th class="num-c">${fr?"ADNg pb":"gDNA bp"}</th>
        <th>${fr?"Pourquoi écartée":"Why set aside"}</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
  </details>`;
}

/* The panel before anything has been designed. It used to be left exactly as
   it was, which was right while a result could only become stale by being
   old - and wrong the moment a result could become stale by answering the
   WRONG QUESTION. Switching the chemistry to a hydrolysis probe left a SYBR
   pair on screen under a form now asking for a catalogue assay. Reported:
   "when choosing Thermo Fisher TaqMan as the supplier, do not display the
   previous SYBR Green design." It is dropped rather than annotated: a primer
   pair is not a weaker answer to "which assay do I order", it is the answer
   to a different question, and leaving it up invites ordering it. */
function renderQpcrEmpty(fr){
  const out=$("qOut"); if(!out) return;
  const chem=$("qChem");
  if(!chem||chem.value!=="probe"){ out.innerHTML=""; return; }
  const V=catalogueVendor($("qVendor")&&$("qVendor").value);
  const gene=(($("qGene")&&$("qGene").value)||"").trim();
  out.innerHTML=`
    <p style="color:var(--fg-dim);font-size:13.5px;margin:4px 0 0">${fr
      ?"Sous sonde d'hydrolyse, le site ne dessine pas d'amorces : l'assay vient du catalogue d'un fournisseur. Ce qu'il peut faire, et qu'aucun catalogue ne fait, c'est dire quelles jonctions sont acceptables pour VOTRE coupure — lancez la conception pour les obtenir."
      :"Under a hydrolysis probe the site designs no primers: the assay comes from a vendor's catalogue. What it can do, and no catalogue does, is say which junctions are acceptable for YOUR cut — run the design to get them."}</p>
    ${catalogueTrap(null,fr,false)}
    ${catalogueCriteria(fr,false,V)}
    ${catalogueCaveat(fr)}
    ${gene?catalogueLink(V,gene,(($("qSpecies")&&$("qSpecies").value)||""),fr):""}`;
}

/* The chip each separation class carries. Same mapping as the Sanger tab, so a
   pair the two tabs would both call "alternative" wears the same badge: an
   independent pair is a genuine fallback, a very-close one a mere variant, and
   the middle case its own "alternative" chip. */
const CLASS_CHIP={independent:"fallback", alternative:"altpair", veryclose:"variant"};
export function renderQpcr(){
  const Q=S.qpcr;
  const fr=S.lang==="fr";
  if(!Q){ renderQpcrEmpty(fr); return; }
  if(Q.chem==="probe"){ renderQpcrCatalogue(Q,fr); return; }
  const blocks=Q.picked.map((p,i)=>{
    /* The Sanger tab has shown the 3' end verdict since it existed; this one
       computed the very same primerStats and threw the clamp and the run away.
       Same measurement, same chips, same tooltips. */
    const row=(lab,pr)=>`<tr><td><b>${lab}</b></td><td class="seq" style="white-space:normal">${pr.seq}</td>
      <td class="num-c">${pr.seq.length}</td><td class="num-c">${pr.tm.toFixed(1)}</td><td class="num-c">${pr.gc.toFixed(0)}</td>
      <td>${chip(pr.clamp?"clamp":"noclamp",fr)} ${pr.run>=END_RUN_MIN?chip("run",fr,pr.run):""} ${pr.inRepeat?chip("repeat",fr,Math.round(pr.rep*100)):""}</td></tr>`;
    return `<div class="panel" style="margin-top:14px;background:var(--bg)">
      <h3 style="font-size:14px;margin-bottom:9px;display:flex;align-items:center;gap:8px">
        <label style="display:inline-flex;align-items:center;gap:6px;font-weight:600;cursor:pointer">
          <input type="checkbox" class="qpick" data-pair="${i}"${
            !Q.chosen||Q.chosen.indexOf(i)>=0?" checked":""} style="width:auto;margin:0">
          ${fr?`Paire n° ${i+1}`:`Pair #${i+1}`}</label>
        ${i===leadIdx(Q)?chip("reco",fr):chip(CLASS_CHIP[p.sepClass]||"variant",fr)}</h3>
      <div class="well" style="margin-top:0"><table>
        <thead><tr><th></th><th>${fr?"Séquence 5′→3′":"Sequence 5′→3′"}</th><th class="num-c">nt</th><th class="num-c">Tm °C</th><th class="num-c">GC %</th><th></th></tr></thead>
        <tbody>${row("FORWARD",p.F)}${row("REVERSE",p.R)}</tbody></table></div>
      <div class="kv" style="margin-top:10px">
        <div>${fr?"Amplicon ADNc":"cDNA amplicon"} <b>${p.amp} ${bp()}</b></div>
        <div>${fr?"Jonction":"Junction"} <b>${fr?"exons":"exons"} ${p.J.leftExon}–${p.J.rightExon}</b> ${p.spanning
          ?`<span class="chip ${p.gBlock?"c-pass":p.gPartial?"c-warn":"c-fail"}" data-tipkey="q.arm3" tabindex="0">${fr
              ?`amorce à cheval — appariement 3′ de ${p.run3} nt${p.gTm?` mais Tm ${p.tmRun.toFixed(0)} °C, trop stable`:""}`
              :`primer spans — ${p.run3} nt 3′ match${p.gTm?`, but Tm ${p.tmRun.toFixed(0)} °C, too stable`:""}`}</span>`
          :chip("spans",fr)}</div>
        <div><span data-tipkey="q.gdna" tabindex="0">${fr?"Produit sur ADN génomique":"Product on gDNA"}</span> <b>${
            p.gBlock?(fr?"aucun":"none"):(p.gSize>5000?"> 5 kb":p.gSize+" "+bp())}</b> ${gChip(p,fr)}</div>
        <div>${fr?"En aval de la coupure de":"Downstream of cut by"} <b>${p.dCut==null?"—":p.dCut+" nt"}</b></div>
        <div>ΔTm <b>${Math.abs(p.F.tm-p.R.tm).toFixed(1)} °C</b></div>
      </div>
      <!-- A junction-spanning pair has no genomic product by design, so the
           genome target answers a different question from the Sanger case: it
           says whether the pair ALSO primes somewhere in the DNA. The
           transcript target is the one that shows a single cDNA band, and it
           is offered for hg38 only because that is the dropdown value actually
           measured - inventing the mouse and rat ones would be a guess. -->
      <div class="row" style="margin-top:10px">
        ${Q.species==="hg38"?`<a class="btn ghost mini-btn" target="_blank" rel="noopener"
           data-ucscq="${i}" data-tipkey="q.ucscTx" href="${pcrLink(Q.species,p.F.seq,p.R.seq,"hg38KgSeqV50")}">${fr
          ?"Vérifier cette paire — In-Silico PCR (transcrits)"
          :"Check this pair — In-Silico PCR (transcripts)"}</a>`:""}
        <a class="btn ghost mini-btn" target="_blank" rel="noopener"
           data-ucscq="${i}" data-tipkey="q.ucscGen" href="${pcrLink(Q.species,p.F.seq,p.R.seq,"genome")}">${fr
          ?"…et sur le génome":"…and on the genome"}</a>
      </div>
    </div>`;
  }).join("");

  /* The requested count against what the transcript supplied, by category -
     the three the review asked for. Independent / alternative / very close are
     computed in designQpcr from the forward-start separation; the counts come
     straight off Q. */
  const nInd=Q.nIndependent||0, nAlt=Q.nAlt||0, nVC=Q.nVeryClose||0;
  const catNote=Q.picked.length<2 ? "" : (nInd===Q.picked.length
    ? `<div class="note" style="margin-top:12px">${fr
        ?`<b>${Q.picked.length} paires indépendantes.</b> Leurs amorces sens sont séparées d'au moins <b>${Q.sep} nt</b> — plus d'une empreinte d'amorce — donc elles ne reposent pas sur les mêmes sites d'hybridation. Si l'une échoue à cause d'un SNP, d'une structure secondaire ou d'un bloc GC, les autres sont de vrais replis.`
        :`<b>${Q.picked.length} independent pairs.</b> Their forward primers are at least <b>${Q.sep} nt</b> apart — more than one primer footprint — so they do not rest on the same annealing sites. If one fails because of a SNP, secondary structure or a GC block, the others are genuine fallbacks.`}</div>`
    : `<div class="note warn" style="margin-top:12px">${fr
        ?`<b>${Q.picked.length} paires, classées par indépendance.</b> ${nInd?`<b>${nInd}</b> indépendante${sF(nInd)}`:`Aucune paire indépendante`}${nAlt?`, <b>${nAlt}</b> alternative${sF(nAlt)}`:``}${nVC?`, <b>${nVC}</b> très proche${sF(nVC)}`:``}. Une paire « alternative » n'empiète pas sur les amorces d'une autre mais couvre presque le même amplicon ; une paire « très proche » partage ses sites d'hybridation. Dans les deux cas, ce qui ferait échouer la paire recommandée — SNP, structure secondaire, bloc GC — les ferait probablement échouer aussi : ce sont des options expérimentales, pas des replis indépendants. Pour un vrai repli, ciblez une autre jonction exon-exon dans la liste ci-dessous. Les paires sont affichées quand même : le nombre demandé est rendu en entier tant qu'il existe autant de paires valides.`
        :`<b>${Q.picked.length} pairs, ranked by independence.</b> ${nInd?`<b>${nInd}</b> independent`:`No independent pair`}${nAlt?`, <b>${nAlt}</b> alternative${sE(nAlt)}`:``}${nVC?`, <b>${nVC}</b> very close`:``}. An "alternative" pair does not overlap another's primers but covers nearly the same amplicon; a "very close" pair shares its annealing sites. Either way, what would sink the recommended pair — a SNP, secondary structure, a GC block — would very likely sink these too: they are experimental options, not independent fallbacks. For a real fallback, target another exon-exon junction from the list below. The pairs are shown all the same: the number you ask for is returned in full as long as that many valid pairs exist.`}</div>`);

  /* The per-step tally, one click away. qPCR keeps the best reverse per
     (forward x amplicon) slot, so "valid" is slots that yielded a pair, and the
     eliminations are the gate counts, each combination counted at the first
     gate that stopped it. */
  const d=Q.diag||{killed:{}};
  const kd=d.killed||{};
  const diagRow=(lab,n)=>`<tr><td>${lab}</td><td class="num-c">${n==null?"—":qty(n)}</td></tr>`;
  const diagTable=!Q.diag ? "" : `<details class="more" style="margin-top:12px"><summary>${fr
      ?"Diagnostic de la sélection — combien de couples à chaque étape":"Selection diagnostic — how many pairs at each step"}</summary>
    <div class="well" style="margin-top:8px"><table><tbody>
      ${diagRow(fr?"Fenêtres sens testées":"Forward windows tested",d.fwdTried)}
      ${diagRow(fr?"Amorces sens retenues":"Forward primers kept",d.fwdOk)}
      ${diagRow(fr?"Éliminées — aucune amorce inverse":"Eliminated — no reverse primer",kd.revNone)}
      ${diagRow(fr?"Éliminées — ordre des amorces":"Eliminated — primer order",kd.order)}
      ${diagRow(fr?"Éliminées — écart de Tm":"Eliminated — Tm difference",kd.dTm)}
      ${diagRow(fr?"Éliminées — dimère 3′":"Eliminated — 3′ dimer",kd.dimer)}
      ${diagRow(fr?"Éliminées — aucune jonction franchie":"Eliminated — no junction spanned",kd.junction)}
      ${diagRow(fr?"<b>Couples valides</b>":"<b>Valid pairs</b>",d.valid)}
      ${diagRow(fr?"Couples indépendants":"Independent pairs",d.nIndependent)}
      ${diagRow(fr?"Couples alternatifs":"Alternative pairs",d.nAlt)}
      ${diagRow(fr?"Couples très proches":"Very-close pairs",d.nVeryClose)}
    </tbody></table></div>
    <div class="sorthint" style="margin-top:6px">${fr
      ?"Longueur, GC et homopolymères sont filtrés à la génération de chaque amorce : ils sont comptés dans les fenêtres testées, pas comme une élimination de couple. Chaque combinaison tombe dans une seule case, la première contrainte qui la rejette. Un seul couple, le meilleur, est retenu par position sens × longueur d'amplicon."
      :"Length, GC and homopolymers are filtered as each primer is built, so they are counted in the windows tested, not as a pair-level elimination. Each combination lands in one bin only, the first constraint that rejects it. One pair, the best, is kept per forward-position × amplicon-length slot."}</div></details>`;

  $("qOut").innerHTML=`
    <div class="kv" style="margin-top:4px">
      <div>${fr?"Transcrit":"Transcript"} <b>${Q.ref}</b></div>
      <div>${Q.nExons} ${fr?"exons":"exons"} · ${fr?"ARNm":"mRNA"} <b>${qty(Q.mlen)} nt</b></div>
      <div>${fr?"Coupure sur l'ARNm en":"Cut on mRNA at"} <b>${Q.cutM>=0?Q.cutM+" nt":(fr?"position intronique":"intronic position")}</b></div>
      ${Q.site?`<div>${fr?"Nucl\u00e9ase d\u00e9duite":"Nuclease inferred"} <b>${siteGeom(Q.site,fr)}</b></div>`:""}
    </div>
    ${Q.site?`<div class="sorthint" style="margin-top:4px">${siteCompat(Q.site,fr)}${fr
      ?" \u2014 lue sur la longueur du spacer et le PAM qui le borde, aucune nucl\u00e9ase n'est demand\u00e9e ici."
      :" \u2014 read from the spacer's length and the PAM that flanks it; no nuclease is asked for here."}</div>`:""}
    ${blocks}
    ${dropBlock(Q,fr)}
    <div class="note warn">${fr
      ?`<b>La RT-qPCR ne démontre pas un knock-out.</b> Elle mesure la quantité d'ARNm, pas la protéine. Un indel décalant le cadre crée un codon stop prématuré que le NMD dégrade, d'où la baisse attendue — c'est pourquoi ces amorces sont placées en aval de la coupure. Mais un indel en phase, ou situé dans le dernier exon, échappe au NMD : l'ARNm reste normal alors que la protéine peut être perdue. L'inverse existe aussi, un ARNm effondré avec une protéine tronquée encore active. Confirmez toujours au niveau protéique.`
      :`<b>RT-qPCR does not demonstrate a knockout.</b> It measures mRNA, not protein. A frameshifting indel creates a premature stop codon that NMD degrades, hence the expected drop — which is why these primers sit downstream of the cut. But an in-frame indel, or one in the last exon, escapes NMD: the mRNA stays normal while the protein may be lost. The reverse happens too, a collapsed mRNA with a still-active truncated protein. Always confirm at the protein level.`}</div>
    <div class="note warn" style="margin-top:12px">${hairpinUnchecked(fr)}</div>
    ${catNote}
    ${diagTable}
    ${Q.picked.some(p=>!p.gBlock&&p.gSize<700)?`<div class="note warn"><b>${fr?"Introns trop courts pour vous protéger.":"Introns too short to protect you."}</b> ${fr
      ?`Les introns de ${Q.gene} sont si petits que l'ADN génomique donnerait un produit de taille voisine de l'amplicon ADNc. Franchir une jonction exon-exon ne suffit alors pas : traitement DNase sur l'ARN et contrôle sans transcriptase inverse sont indispensables, et la courbe de fusion doit être examinée.`
      :`${Q.gene}'s introns are so small that genomic DNA would give a product close in size to the cDNA amplicon. Spanning an exon-exon junction is then not enough: DNase treatment of the RNA and a no-reverse-transcriptase control are indispensable, and the melt curve must be inspected.`}</div>`:""}
    <div class="row" style="margin-top:4px">
      <button class="btn" id="qXlsx" type="button" data-tipkey="q.export">${fr?"Exporter les paires (Excel)":"Export the pairs (Excel)"}</button>
      <span class="sorthint" id="qPickHint" style="margin:0 0 0 4px"></span></div>
    <div class="sorthint">${fr
      ?`Contrôles indispensables : échantillon sans transcriptase inverse, courbe de fusion à pic unique, et au moins deux gènes de référence validés sur vos conditions. Mêmes Tm et même formule que l'onglet Primers (SantaLucia 1998, correction divalente d'Owczarzy 2008), calculés ici à ${condWords(Q.cond,true)}. Ces amorces sont des oligos standards : n'importe quel synthétiseur les fabrique, en dessalé, échelle 25 nmol.`
      :`Essential controls: a no-reverse-transcriptase sample, a single-peak melt curve, and at least two reference genes validated for your conditions. Same Tm and formula as the Primers tab (SantaLucia 1998, Owczarzy 2008 divalent correction), computed here at ${condWords(Q.cond,false)}. These are standard oligos: any supplier makes them, desalted, 25 nmol scale.`}</div>`;
  /* Export: one row per primer, carrying every number shown on screen, so the
     file is self-contained. A sheet nobody can interpret six months later is
     worse than no sheet, hence the context block and the verdict in words
     rather than a bare size. Ticked pairs only; all of them by default. */
  /* Read from the DOM, then STORED. Every box was rendered checked and the
     selection lived nowhere else, so any redraw - a language switch is one -
     silently re-ticked the pairs the reader had excluded, and the next
     export carried them. The Sanger tab has kept its ticks in
     S.primers.chosen all along; this is the same rule. Found by an outside
     review. */
  const picked=()=>[...document.querySelectorAll(".qpick")].filter(c=>c.checked).map(c=>+c.dataset.pair);
  const hint=()=>{const n=picked().length,h=$("qPickHint");
    if(h) h.textContent=fr?`${n} paire${n>1?"s":""} sélectionnée${n>1?"s":""} sur ${Q.picked.length}`
                         :`${n} of ${Q.picked.length} pair${Q.picked.length>1?"s":""} selected`;};
  document.querySelectorAll(".qpick").forEach(c=>c.onchange=()=>{
    if(S.qpcr) S.qpcr.chosen=picked();
    hint();
  });
  hint();
  const btn=$("qXlsx");
  /* This tab writes its own workbook - only the pairs the user ticked, in a
     16-column layout nothing else uses - so it never went through the shared
     data-xl path and never asked the scope question. It was found showing
     "Exporter les paires" alone while every other tab offered the choice. The
     check for an empty selection stays BEFORE the question: being asked what to
     export and then told you selected nothing is the wrong order. */
  if(btn) btn.onclick=()=>{
    const idx=picked();
    if(!idx.length){ say("stQ",(fr)=>fr?"Cochez au moins une paire.":"Tick at least one pair.",true); return; }
    if(typeof XLSX==="undefined"){ say("stQ",(fr)=>F().dlBlocked,true); return; }
    askScope(btn,()=>writePairs(idx));
  };
  function writePairs(idx){
    /* Same decision as gChip(), in words, so the sheet and the screen cannot
       disagree about whether a pair discriminates genomic DNA. */
    const verdict=p=>gWords(p,fr);
    const head=fr
      ?["Paire","Statut","Amorce","Nom à commander","Séquence 5′→3′","Longueur nt","Tm °C","GC %","Extrémité 3′","Plus longue répétition","Séquence répétée (%)","ΔTm °C",
        "Amplicon ADNc pb","Jonction exons","Type de chevauchement","Bras 3′ au-delà de la jonction nt",
        "Appariement 3′ mesuré sur le génome nt","Tm de l'appariement 3′ °C","Produit ADN génomique pb","Verdict ADN génomique",
        "En aval de la coupure nt","Échelle","Purification"]
      :["Pair","Status","Primer","Name to order","Sequence 5′→3′","Length nt","Tm °C","GC %","3′ end","Longest run","Repeat sequence (%)","ΔTm °C",
        "cDNA amplicon bp","Exon junction","Spanning type","3′ arm past the junction nt",
        "measured 3′ match on the genome nt","3′ match Tm °C","gDNA product bp","gDNA verdict",
        "Downstream of cut nt","Scale","Purification"];
    /* The three judgements the screen shows as chips - which pair this is, and
       each primer's 3' end - travel into the file beside the measurements, and
       are filled in the chip colours. Without them the workbook recorded every
       number and none of the verdicts. */
    const term=(k,a)=>glLegend([k],fr,a?{[k]:a}:null)[0].term;
    const used=[], note=k=>{ if(used.indexOf(k)<0) used.push(k); return k; };
    const rows=[head], paint=[];
    let r=1;
    idx.forEach(i=>{
      const p=Q.picked[i], dTm=Math.abs(p.F.tm-p.R.tm).toFixed(1);
      const span=p.spanning?(fr?"amorce à cheval":"primer spans"):(fr?"amplicon à cheval":"amplicon spans");
      const gp=p.gBlock?(fr?"aucun":"none"):p.gSize;
      const sk=i===leadIdx(Q)?"reco":(CLASS_CHIP[p.sepClass]||"variant");
      [["FORWARD",p.F,"F"],["REVERSE",p.R,"R"]].forEach(([lab,pr,sfx])=>{
        const hot=pr.run>=END_RUN_MIN;
        const rp=Math.round((pr.rep||0)*100), inRep=rp>0;
        rows.push([i+1,term(note(sk)),lab,`${Q.gene}_qPCR${i+1}_${sfx}`,pr.seq,pr.seq.length,
          +pr.tm.toFixed(1),+pr.gc.toFixed(0),
          term(note(pr.clamp?"clamp":"noclamp")),hot?term(note("run"),pr.run):pr.run,
          inRep?term(note("repeat"),rp):rp,+dTm,p.amp,
          `${p.J.leftExon}-${p.J.rightExon}`,span,p.arm3==null?"":p.arm3,
          p.run3==null?"":p.run3,p.tmRun==null?"":+p.tmRun.toFixed(1),gp,verdict(p),
          p.dCut==null?"":p.dCut,"25 nmol",fr?"Dessalé standard":"Standard desalting"]);
        paint.push({r,c:1,level:sk==="reco"?"pass":(sk==="fallback"?"mut":"warn")},
                   {r,c:8,level:pr.clamp?"pass":"mut"});
        if(hot) paint.push({r,c:9,level:"warn"});
        if(inRep) paint.push({r,c:10,level:"warn"});
        r++;
      });
    });
    const ctx=[[],
      [fr?"Gène":"Gene",Q.gene],[fr?"Espèce":"Species",Q.species],
      [fr?"Transcrit de référence":"Reference transcript",Q.ref],
      [fr?"Exons":"Exons",Q.nExons],[fr?"Longueur ARNm nt":"mRNA length nt",Q.mlen],
      [fr?"Coupure sur l'ARNm nt":"Cut on mRNA nt",Q.cutM>=0?Q.cutM:(fr?"position intronique":"intronic position")],
      [fr?"sgRNA utilisé":"sgRNA used",Q.spacer||$("qSeq").value],
      [fr?"Nucléase déduite":"Nuclease inferred",Q.site?siteGeom(Q.site,fr):""],
      [fr?"Nucléases compatibles":"Compatible nucleases",Q.site?Q.site.labels.join(", "):""],
      /* Spelled out rather than just named: "SYBR Green" alone reads as the
         menu setting that was active, not as a property of the oligos in the
         sheet. They are designed for an intercalating dye - no probe binds
         between them - and that is what a reader needs six months later. */
      [fr?"Chimie":"Chemistry",Q.chem==="probe"?"TaqMan"
        :(fr?"SYBR Green — amorces conçues pour cette chimie":"SYBR Green — primers designed for this chemistry")],
      [fr?"Concentration d'amorce":"Primer concentration",nmWords(Q.nM,fr)],
      [fr?"Conditions thermodynamiques":"Thermodynamic conditions",condWords(Q.cond,fr)],
      [fr?"Source":"Source",SITE],
      [fr?"Date":"Date",today()]];
    const wb=XLSX.utils.book_new();
    const body=rows.concat(ctx);
    const gl=glossaryBlock(used,fr,body.length,{run:null,repeat:null});
    const aoa=body.concat(gl.rows);
    const ws=XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"]=fitCols(aoa);
    paintSheet(ws,paint.concat(gl.paint));
    XLSX.utils.book_append_sheet(wb,ws,"qPCR");
    try{ XLSX.writeFile(wb,`${Q.gene}_qPCR_primers_${Q.species}.xlsx`); say("stQ","");}
    catch(e){ say("stQ",(fr)=>F().dlBlocked,true); }
  }
}

/* Both search URLs below were opened in a browser and watched to come back
   with the gene's own assays before being written here - the rule this panel
   states to the reader, applied to the panel itself. The GeneGlobe one failed
   that test outright: /us/search?searchTerm=KLK14 answered with a generic
   "Discover Products" page and an EMPTY search box, so a reader who clicked
   it arrived at no results and no gene. GeneGlobe's own search produces
   /us/search/products carrying BOTH searchTerm and q, with its facets as a
   JSON `filters` object. An outside review flagged the link as "gene-only, no
   species"; driving the site showed it was broken, which the review could not
   see from the code.

   SPECIES is now carried for both. A human keyword search is the wrong
   catalogue for a mouse design, and the gene symbols collide: KLK14 answers
   with 33 human, 17 mouse and 14 rat products mixed together without it.

   Qiagen needs the PRODUCT FAMILY as well. One gene there answers with siRNA,
   dPCR copy-number and four separate qPCR families, of which only QuantiNova
   LNA Probe PCR Assays is a hydrolysis probe - QuantiNova LNA PCR Assays for
   Real-Time PCR, QuantiTect Primer Assays and RT2 qPCR Primer Assays are SYBR
   primer pairs. Sending a reader who has just chosen a hydrolysis probe to
   all of them is sending them to the other chemistry. Thermo's query is a
   TaqMan-only one already.

   Measured 2026-11-06: KLK14/Human and Gsdmd/Mouse at GeneGlobe, Gsdmd/Mouse
   and Tp53/Rat at Thermo, each from a cold navigation. */
const QIAGEN_PROBE_FAMILY="QuantiNova LNA Probe PCR Assays";
/* One way in, so an unknown or empty select value falls back in exactly one
   place, and so the URLs and the advice can be exercised as production uses
   them rather than through a copy of the table. */
export const catalogueVendor=k=>VENDORS[k]||VENDORS.thermo;
const VENDORS={
  thermo:{
    name:"Thermo Fisher — TaqMan",
    species:{hg38:"Human [Hs]",mm39:"Mouse [Mm]",rn7:"Rat [Rn]"},
    url(g,sp){
      const sel=this.species[sp];
      return "https://www.thermofisher.com/taqman/gene-expression/assay/query"
        +"?keyword="+encodeURIComponent(g)
        +(sel?"&filters="+encodeURIComponent("species/"+sel):"")
        +"&productType=ge&productSubtype=ge";
    },
    /* Thermo's own definitions, quoted from their single-tube assay page and
       their assay FAQ rather than from the lore. The panel used to say "_g1
       spans a junction but may amplify genomic DNA", which is not what Thermo
       says: a _g1 carries its primers AND probe inside one exon, exactly like
       a _s1. A reader who accepted a _g1 believing the probe crossed a
       junction would have had no genomic-DNA discrimination at all, and would
       have been reading the wrong thing for a junction this tool listed.
       Flagged by an outside review, then checked against the vendor. */
    advice:fr=>fr
      ? `<b>Suffixe de l'identifiant</b>, selon les définitions de Thermo. <b>_m1</b> : la sonde franchit une jonction exon-exon, et l'ADN génomique n'est pas détecté — c'est le seul suffixe qui satisfait les deux premiers critères. <b>_g1</b> : amorces et sonde à l'intérieur d'un seul exon, l'ADN génomique peut être détecté. <b>_s1</b> : amorces et sonde dans un seul exon, l'ADN génomique est détecté. <b>_u</b> : l'amplicon franchit une jonction mais la sonde tient dans un exon, donc la sonde ne lit pas la jonction. Un <b>H</b> final (_mH, _gH, _sH) marque un dessin fait pour discriminer des homologues proches. Thermo précise que l'ADN génomique n'est pas le substrat prévu mais que certains assays le détectent selon leur dessin : le traitement DNase et le contrôle sans transcriptase inverse restent la vérification.`
      : `<b>Assay-ID suffix</b>, as Thermo defines it. <b>_m1</b>: the probe spans an exon-exon junction and genomic DNA is not detected — the only suffix that satisfies the first two criteria. <b>_g1</b>: primers and probe lie within a single exon and genomic DNA may be detected. <b>_s1</b>: primers and probe within a single exon, and genomic DNA is detected. <b>_u</b>: the amplicon spans a junction but the probe sits inside one exon, so the probe does not read the junction. A trailing <b>H</b> (_mH, _gH, _sH) marks a design made to tell close homologues apart. Thermo adds that genomic DNA is not an intended template but that some assays detect it depending on their design: the DNase treatment and the no-RT control stay the check.`
  },
  qiagen:{
    name:"Qiagen — GeneGlobe",
    species:{hg38:"Human",mm39:"Mouse",rn7:"Rat"},
    url(g,sp){
      const sel=this.species[sp];
      const f={}; if(sel) f.species=[sel]; f.productFamily=[QIAGEN_PROBE_FAMILY];
      return "https://geneglobe.qiagen.com/us/search/products"
        +"?searchTerm="+encodeURIComponent(g)
        +"&q="+encodeURIComponent(g)
        +"&page=1&filters="+encodeURIComponent(JSON.stringify(f));
    },
    /* The Thermo suffix glossary was being shown under Qiagen too, where no
       such identifier exists: advice for one vendor printed under another is
       advice that cannot be followed. */
    advice:fr=>fr
      ? `<b>Famille de produit.</b> Chez Qiagen, seuls les <b>${QIAGEN_PROBE_FAMILY}</b> sont des sondes d'hydrolyse ; les QuantiNova LNA PCR Assays, QuantiTect Primer Assays et RT² qPCR Primer Assays sont des paires d'amorces SYBR Green, c'est-à-dire l'autre chimie. Le lien ci-dessous ne retient que la famille sonde. Qiagen ne publie pas de suffixe d'identifiant équivalent à ceux de Thermo : la jonction franchie et le nombre de transcrits couverts se lisent sur la fiche de chaque produit.`
      : `<b>Product family.</b> At Qiagen only the <b>${QIAGEN_PROBE_FAMILY}</b> are hydrolysis probes; the QuantiNova LNA PCR Assays, QuantiTect Primer Assays and RT² qPCR Primer Assays are SYBR Green primer pairs, which is the other chemistry. The link below keeps the probe family only. Qiagen publishes no assay-ID suffix matching Thermo's: the junction spanned and the transcript coverage are read off each product's own page.`
  }
};

/* The three parts of the catalogue panel that do NOT depend on a finished
   design: they are true before the first run as well as after it, and the tab
   now shows them on their own when the chemistry is a hydrolysis probe and
   nothing has been designed yet. Written once, so the pre-run panel and the
   post-run panel cannot drift apart. */
function catalogueTrap(ref,fr,table){
  /* Where to look is not the same before and after a design: with no table on
     the page, "the coordinate above" pointed at nothing. */
  const where=table
    ? (fr?"au couple de coordonnées génomiques ci-dessus":"the pair of genomic coordinates above")
    : (fr?"aux coordonnées génomiques que la conception vous donnera":"the genomic coordinates the design will give you");
  return `
    <div class="note warn" style="margin-top:14px"><b>${fr?"La numérotation des exons est un piège.":"Exon numbering is a trap."}</b> ${fr
      ?`Les fournisseurs annoncent la jonction d'un assay contre <i>leur</i> transcrit de référence, qui n'est pas forcément le nôtre${ref?` (${ref})`:""}. Pour ${CATALOGUE.jGene}, une même jonction — les mêmes bases — s'appelle ${CATALOGUE.jCanonLo}–${CATALOGUE.jCanonHi} sur ${CATALOGUE.jCanon} (${CATALOGUE.jCanonExons} exons) et ${CATALOGUE.jOtherLo}–${CATALOGUE.jOtherHi} sur ${CATALOGUE.jOther} (${CATALOGUE.jOtherExons} exons). Fiez-vous ${where}, pas au numéro d'exon.`
      :`Vendors state an assay's junction against <i>their</i> reference transcript, which need not be ours${ref?` (${ref})`:""}. For ${CATALOGUE.jGene} one junction — the very same bases — is called ${CATALOGUE.jCanonLo}–${CATALOGUE.jCanonHi} on ${CATALOGUE.jCanon} (${CATALOGUE.jCanonExons} exons) and ${CATALOGUE.jOtherLo}–${CATALOGUE.jOtherHi} on ${CATALOGUE.jOther} (${CATALOGUE.jOtherExons} exons). Trust ${where}, not the exon number.`}</div>`;
}
/* `table` says whether the junction table is on the page: before a design has
   run it is not, and the first criterion must not point at something that is
   not there. `V` is the chosen vendor, because the suffix glossary is Thermo's
   and means nothing at Qiagen.

   Ordered biology first, then catalogue metadata. It used to read as a
   shopping checklist whose first two entries were a number to match and a
   suffix to prefer, with no reason given for either; an outside review called
   that putting the vendor's fields ahead of the experiment. The two rules
   that decide whether the assay measures anything now come first, and say
   why. */
function catalogueCriteria(fr,table,V){
  const li=t=>`<li>${t}</li>`;
  const sub=t=>`<p style="color:var(--fg-dim);font-size:12.5px;margin:10px 0 2px;font-weight:600">${t}</p>`;
  const ul=t=>`<ul style="color:var(--fg-dim);font-size:13.5px;margin:0 0 4px;padding-left:19px">${t}</ul>`;
  return `
    <h3 style="font-size:14px;margin:18px 0 4px">${fr?"Critères d'acceptation":"Acceptance criteria"}</h3>
    ${sub(fr?"Ce qui décide si l'assay mesure quelque chose":"What decides whether the assay measures anything")}
    ${ul(
      li(fr
        ? `L'assay doit lire l'ARNm <b>en aval de la coupure</b> : ${table?"sa jonction doit figurer dans le tableau ci-dessus":"sa jonction doit figurer parmi les jonctions acceptables pour cette coupure — lancez la conception pour les obtenir"}. En aval, la séquence est inchangée, donc une baisse du signal est une dégradation du transcrit et non une amorce qui ne s'hybride plus sur l'allèle édité.`
        : `The assay must read the mRNA <b>downstream of the cut</b>: ${table?"its junction must appear in the table above":"its junction must be one of the junctions that suit this cut — run the design to get them"}. Downstream the sequence is unchanged, so a drop in signal is the transcript being degraded and not a primer that no longer anneals on the edited allele.`)
      +li(fr
        ? "La <b>sonde elle-même</b> doit franchir cette jonction, pas seulement l'amplicon : c'est la sonde qui donne la discrimination vis-à-vis de l'ADN génomique."
        : "The <b>probe itself</b> must span that junction, not merely the amplicon: the probe is what gives the discrimination against genomic DNA.")
      +li(fr
        ? "Aucun SNP signalé sous une amorce ou la sonde — critique sur cellules primaires de plusieurs donneurs, où une chute de signal propre à un donneur se lit comme un effet du guide."
        : "No SNP flagged under a primer or the probe — critical with primary cells from several donors, where a signal drop in one donor reads as an effect of the guide."))}
    ${sub(fr?"Ensuite, parmi ceux qui conviennent":"Then, among those that qualify")}
    ${ul(
      li(V.advice(fr))
      +li(fr?"Amplicon de 60 à 150 pb.":"Amplicon between 60 and 150 bp.")
      +li(fr
        ? "Le nombre de transcrits couverts est élevé : un assay qui ne voit que quelques isoformes manquera une partie du signal."
        : "A high transcript coverage: an assay seeing only a few isoforms will miss part of the signal."))}`;
}
function catalogueLink(V,gene,species,fr){
  return `
    <div class="row"><a class="btn" href="${V.url(gene,species)}" target="_blank" rel="noopener">${fr?`Chercher ${gene} chez ${V.name}`:`Search ${gene} at ${V.name}`}</a></div>
    <div class="sorthint">${fr
      ?"Le lien porte l'espèce de la conception, et chez Qiagen la famille sonde. Le site ne peut pas interroger ces catalogues en direct : aucun n'expose d'API publique et les requêtes cross-origin vers leurs pages sont refusées. Seuls les fournisseurs dont l'URL de recherche a été ouverte et vérifiée figurent ici."
      :"The link carries the design's species, and at Qiagen the probe family. The site cannot query these catalogues live: none exposes a public API and cross-origin requests to their pages are refused. Only vendors whose search URL was opened and checked appear here."}</div>`;
}

/* What a catalogue assay cannot tell the reader, on both panels. The tab was
   silent on it: a reader could run this, order a recommended assay, measure a
   clean two-log drop and write "knockout" having demonstrated no such thing.
   Raised by an outside review, which also named the CRISPR-specific failure -
   a cut that makes the targeted exon skip removes the very junction the assay
   reads, so the number moves for a reason that has nothing to do with how
   much protein is made. */
function catalogueCaveat(fr){
  return `
    <div class="note" style="margin-top:14px"><b>${fr?"Ce que la RT-qPCR ne montre pas.":"What RT-qPCR does not show."}</b> ${fr
      ?"Une baisse du transcrit est une présomption, pas une démonstration de knock-out : une protéine tronquée peut rester traduite quand le NMD ne s'engage pas, et un allèle réparé dans le cadre de lecture donne un transcrit de longueur normale. À l'inverse, un signal inchangé n'exclut pas le knock-out. Second piège, propre à CRISPR : la coupure peut provoquer le saut de l'exon ciblé. Le transcrit sans cet exon perd la jonction que votre assay franchit — le signal s'effondre alors que la protéine, parfois encore dans le cadre, continue d'être produite. Le niveau protéique et un séquençage de l'ARNm autour de la coupure restent nécessaires."
      :"A drop in transcript is a presumption, not a demonstration of knockout: a truncated protein can still be translated when NMD does not engage, and an allele repaired in frame gives a transcript of normal length. Conversely an unchanged signal does not rule a knockout out. The second trap is specific to CRISPR: the cut can make the targeted exon skip. A transcript without that exon loses the very junction your assay spans — the signal collapses while the protein, sometimes still in frame, goes on being made. Protein level and sequencing the mRNA across the cut stay necessary."}</div>`;
}

function renderQpcrCatalogue(Q,fr){
  const V=catalogueVendor(Q.vendor);
  const js=Q.okJunc;
  const rows=js.map(J=>`<tr>
      <td class="seq">${J.left}–${J.right}</td>
      <td class="num-c">${J.dCut==null?"—":"+"+J.dCut}</td>
      <td class="num-c">${J.mPos}</td>
      <td class="seq">${Q.chrom}:${coord(J.gPos)}</td>
      <td class="seq">${J.gAcc==null?"—":Q.chrom+":"+coord(J.gAcc)}</td>
      <td class="num-c">${J.intron>=1000?(J.intron/1000).toFixed(1)+" kb":J.intron+" "+bp()}</td></tr>`).join("");
  /* The prose used to claim the junctions read "downstream of the premature
     stop", which this tool does not know: where the stop falls depends on the
     indel the cell actually makes, and the filter applied here is the CUT.
     It also said upstream junctions were excluded even when the cut is not on
     this transcript at all, where nothing is excluded and every junction is
     listed. Both flagged by an outside review. */
  const why=Q.cutM>=0
    ? (fr
      ? "Un assay dont la sonde franchit l'une de ces jonctions lit l'ARNm <b>en aval de la coupure</b>, là où la séquence est inchangée : une baisse du signal y est une dégradation du transcrit et non une amorce qui ne s'hybride plus sur l'allèle édité. Les jonctions situées en amont de la coupure sont écartées pour cette raison. Où tombe exactement le codon stop prématuré dépend de l'indel obtenu et n'est pas connu ici."
      : "An assay whose probe spans one of these junctions reads the mRNA <b>downstream of the cut</b>, where the sequence is unchanged: a drop in signal there is the transcript being degraded and not a primer that no longer anneals on the edited allele. Junctions upstream of the cut are set aside for that reason. Where the premature stop codon actually falls depends on the indel obtained and is not known here.")
    : (fr
      ? "La coupure ne tombe pas sur ce transcrit : <b>aucune jonction n'a été écartée</b>, elles sont toutes listées, et la colonne « nt après coupure » est vide. Choisissez la jonction en fonction de la région que votre guide modifie réellement."
      : "The cut does not fall on this transcript: <b>no junction has been set aside</b>, they are all listed, and the “nt after cut” column is empty. Choose the junction from the region your guide actually changes.");
  /* A donor coordinate alone does not name a junction - two junctions can
     share a donor and differ at the acceptor - and a coordinate with no
     assembly, strand or base convention cannot be matched against a vendor's.
     Both raised by an outside review. */
  const conv=fr
    ? `Coordonnées 1-based sur <b>${Q.species}</b>, gène sur le brin <b>${Q.minus?"−":"+"}</b>. Donneur = dernière base exonique de l'exon de gauche ; accepteur = première base exonique de l'exon de droite, dans l'ordre du transcrit.`
    : `1-based coordinates on <b>${Q.species}</b>, gene on the <b>${Q.minus?"−":"+"}</b> strand. Donor = last exonic base of the left exon; acceptor = first exonic base of the right exon, in transcript order.`;
  $("qOut").innerHTML=`
    <div class="kv" style="margin-top:4px">
      <div>${fr?"Transcrit de référence":"Reference transcript"} <b>${Q.ref}</b></div>
      <div>${Q.nExons} ${fr?"exons":"exons"}</div>
      <div>${fr?"Coupure sur l'ARNm en":"Cut on mRNA at"} <b>${Q.cutM>=0?Q.cutM+" nt":(fr?"position intronique":"intronic")}</b></div>
      ${Q.site?`<div>${fr?"Nucléase déduite":"Nuclease inferred"} <b>${siteGeom(Q.site,fr)}</b></div>`:""}
    </div>
    <h3 style="font-size:14px;margin:16px 0 4px">${fr?`Jonctions acceptables — ${js.length} sur ${Q.nExons-1}`:`Acceptable junctions — ${js.length} of ${Q.nExons-1}`}</h3>
    <p style="color:var(--fg-dim);font-size:13px;margin:0 0 6px">${why}</p>
    <div class="well"><table>
      <thead><tr><th>${fr?"Exons":"Exons"}</th><th class="num-c">${fr?"nt après coupure":"nt after cut"}</th><th class="num-c">${fr?"position ARNm":"mRNA position"}</th><th>${fr?"donneur":"donor"}</th><th>${fr?"accepteur":"acceptor"}</th><th class="num-c">${fr?"intron":"intron"}</th></tr></thead>
      <tbody>${rows||`<tr><td colspan="6">${fr?"Aucune jonction en aval de la coupure.":"No junction downstream of the cut."}</td></tr>`}</tbody>
    </table></div>
    <div class="sorthint">${conv}</div>
    ${catalogueTrap(Q.ref,fr,true)}
    ${catalogueCriteria(fr,true,V)}
    ${catalogueCaveat(fr)}
    ${catalogueLink(V,Q.gene,Q.species,fr)}`;
}

/* ---------------- checking a pair the user already holds ---------------- */

/* UCSC's In-Silico PCR cannot be called from the browser - the hgPcr CGI sends
 * no CORS headers, measured as a bare "Failed to fetch" from localhost while
 * api.genome.ucsc.edu answers 200 - so the genome-wide question is handed to
 * the user as a prefilled link instead of guessed at. The GENCODE transcript
 * target is offered for hg38 only, because that is the dropdown value that was
 * actually measured; inventing the mouse and rat ones would be a guess. */
const PCR_ORG={hg38:"Human",mm39:"Mouse",rn7:"Rat"};
function pcrLink(species,F,R,target){
  return "https://genome.ucsc.edu/cgi-bin/hgPcr?org="+(PCR_ORG[species]||"Human")
    +"&db="+species+"&wp_target="+(target||"genome")
    +"&wp_f="+F+"&wp_r="+R+"&wp_size=20000&wp_perfect=15&wp_good=15&Submit=submit";
}

/* One instruction per way of getting it wrong. Each says what to do next, not
 * merely what failed. */
function locateMsg(code,v,fr,gene,ref){
  const M={
    fwdShort:fr?`L'amorce sens fait ${v.n} nt. Il en faut au moins 12 pour la localiser sans ambiguïté — collez la séquence complète.`
               :`The forward primer is ${v.n} nt. At least 12 are needed to locate it unambiguously — paste the full sequence.`,
    revShort:fr?`L'amorce inverse fait ${v.n} nt. Il en faut au moins 12 — collez la séquence complète.`
               :`The reverse primer is ${v.n} nt. At least 12 are needed — paste the full sequence.`,
    swapped:fr?"Vos deux champs sont inversés : ce que vous avez mis en « sens » est l'amorce inverse, et réciproquement. Échangez-les."
              :"Your two fields are swapped: what you entered as the forward primer is the reverse one, and vice versa. Swap them.",
    fwdIsReverse:fr?"L'amorce sens que vous avez collée correspond au brin opposé. Soit c'est en réalité une amorce inverse, soit vous avez collé son complémentaire inverse."
                   :"The forward primer you pasted matches the opposite strand. Either it is in fact a reverse primer, or you pasted its reverse complement.",
    revForward:"",
    revIsForward:fr?"L'amorce inverse que vous avez collée correspond au brin de l'ARNm. Une amorce inverse doit être donnée dans son sens 5′→3′, donc complémentaire inverse du transcrit."
                   :"The reverse primer you pasted matches the mRNA strand. A reverse primer must be given 5′→3′, i.e. the reverse complement of the transcript.",
    fwdIntronic:fr?`L'amorce sens est présente dans la séquence génomique de ${gene} mais absente de l'ARNm épissé : elle est intronique. Elle convient à une PCR sur ADN génomique, pas à une RT-qPCR.`
                  :`The forward primer is present in ${gene}'s genomic sequence but absent from the spliced mRNA: it is intronic. It suits a genomic-DNA PCR, not an RT-qPCR.`,
    revIntronic:fr?`L'amorce inverse est présente dans la séquence génomique de ${gene} mais absente de l'ARNm épissé : elle est intronique. Elle convient à une PCR sur ADN génomique, pas à une RT-qPCR.`
                  :`The reverse primer is present in ${gene}'s genomic sequence but absent from the spliced mRNA: it is intronic. It suits a genomic-DNA PCR, not an RT-qPCR.`,
    fwdMissing:fr?`L'amorce sens est introuvable sur le transcrit ${ref} de ${gene}, et absente de la région génomique du gène. Vérifiez dans cet ordre : le gène, l'espèce, puis la séquence elle-même. Si votre paire vise un autre isoforme, ce transcrit de référence n'est peut-être pas le bon.`
                 :`The forward primer cannot be found on ${gene}'s ${ref} transcript, nor in the gene's genomic region. Check in this order: the gene, the species, then the sequence itself. If your pair targets another isoform, this reference transcript may not be the right one.`,
    revMissing:fr?`L'amorce inverse est introuvable sur le transcrit ${ref} de ${gene}, et absente de la région génomique du gène. Vérifiez le gène, l'espèce, puis la séquence.`
                 :`The reverse primer cannot be found on ${gene}'s ${ref} transcript, nor in the gene's genomic region. Check the gene, the species, then the sequence.`,
    fwdMultiple:fr?`L'amorce sens s'apparie ${v.n} fois sur ce transcrit : elle est trop courte ou tombe dans une répétition, donc l'amplicon n'est pas défini. Une amorce qui hybride à plusieurs endroits du même ARNm n'est pas utilisable.`
                  :`The forward primer matches ${v.n} times on this transcript: it is too short or sits in a repeat, so the amplicon is undefined. A primer annealing at several places on the same mRNA is not usable.`,
    revMultiple:fr?`L'amorce inverse s'apparie ${v.n} fois sur ce transcrit : trop courte ou répétée, l'amplicon n'est pas défini.`
                  :`The reverse primer matches ${v.n} times on this transcript: too short or in a repeat, so the amplicon is undefined.`,
    order:fr?"Sur ce transcrit, l'amorce inverse hybride en amont de l'amorce sens. Les deux ne se font pas face : aucun amplicon n'est produit. Vérifiez que vous n'avez pas échangé les champs."
            :"On this transcript the reverse primer anneals upstream of the forward one. The two do not face each other, so no amplicon is produced. Check that you have not swapped the fields.",
    overlap:fr?`Vos deux amorces se chevauchent sur ${v.by} nt. Elles s'hybrideront l'une à l'autre plutôt qu'au transcrit.`
              :`Your two primers overlap by ${v.by} nt. They will anneal to each other rather than to the transcript.`
  };
  return M[code]||(fr?"Localisation impossible.":"Could not be located.");
}

export async function verifyPrimers(){
  const fr=S.lang==="fr";
  let gene=$("vGene").value.trim();
  const species=$("vSpecies").value;
  /* Named vF, not F. It was F, which shadows the imported translation
     function for the whole of this function - so the two error paths below,
     F().noCoding and F().net, called a string and threw "F is not a
     function". An empty coding catalogue and a dropped network each left
     "Building the mRNA..." on screen with no result and no message: the two
     cases where the reader most needs one. Found by an outside review. */
  const {seq:vF,bad:fBad}=cleanSeq($("vF").value);
  const {seq:vR,bad:rBad}=cleanSeq($("vR").value);
  const vBad=[...new Set(fBad.concat(rBad))];
  $("vOut").innerHTML="";
  S.verify=null;
  if(!gene){ needGene("stV"); return; }
  if(!vF||!vR){ say("stV",(fr)=>fr?"Collez les deux amorces.":"Paste both primers.",true); return; }
  if(vBad.length){ say("stV",(fr)=>badLetters(fr,vBad,"primer"),true); return; }
  $("goVerify").disabled=true;
  try{
    say("stV",(fr)=>fr?"Construction de l'ARNm…":"Building the mRNA…");
    const loc=await locateGene(gene,species);
    if(!loc){ noGeneFound("stV","vGene"); return; }
    const a=Math.max(0,loc.start-LOCUS_PAD), b=loc.end+LOCUS_PAD;
    let tx=await gencodeTx(gene,species,loc.chrom,a,b);
    if(!tx.length) tx=await refseqTx(gene,species,loc.chrom,a,b);
    if(!tx.length){ say("stV",(fr)=>F().noCoding,true); return; }
    gene=canonSymbol(tx,gene);
    clearNear("vGene");
    const m=buildExonModel(tx), ref=m.ref;
    const j=await jget("/getData/sequence",{genome:species,chrom:loc.chrom,start:a,end:b});
    const soft=String(j.dna||"");
    const dna=soft.toUpperCase();
    const T=splice(ref,dna,a);
    const V=verifyPair(T,vF,vR,dna,splice(ref,soft,a,RCk).mrna);
    say("stV","");
    /* The outcome is STORED whether it succeeded or failed, and rendered from
       that store - the error included. Keeping only successes there left the
       previous result in S.verify, and applyLang re-renders every tab that
       holds one, so switching language after a failed check painted a stale
       success over the error message. Found by tools/e2e-verify.mjs. */
    S.verify={gene,species,ref:ref.name,nExons:T.blocks.length,mlen:T.mrna.length,F:vF,R:vR,V};
    renderVerify();
  }catch(e){ say("stV",(fr)=>F().net+" ("+e.message+")",true); }
  finally{ $("goVerify").disabled=false; }
}

export function renderVerify(){
  const Vs=S.verify; if(!Vs) return;
  const fr=S.lang==="fr", p=Vs.V;
  if(p.error){
    $("vOut").innerHTML=`<div class="note warn"><b>${fr
      ?"Ces amorces n'ont pas pu être localisées."
      :"These primers could not be located."}</b> `
      +locateMsg(p.error,p,fr,Vs.gene,Vs.ref)+`</div>`;
    return;
  }
  const row=(lab,pr)=>`<tr><td><b>${lab}</b></td><td class="seq">${pr.seq}</td>
    <td class="num-c">${pr.seq.length}</td><td class="num-c">${pr.tm.toFixed(1)}</td>
    <td class="num-c">${Math.round(pr.gc)}</td>
    <td>${pr.ok?"":`<span class="chip c-warn">${fr?"hors critères du site":"outside the site's criteria"}</span>`}</td></tr>`;
  const dTm=Math.abs(p.F.tm-p.R.tm);
  $("vOut").innerHTML=`
    <div class="kv" style="margin-top:4px">
      <div>${fr?"Transcrit":"Transcript"} <b>${Vs.ref}</b></div>
      <div>${Vs.nExons} ${fr?"exons":"exons"} · ${fr?"ARNm":"mRNA"} <b>${qty(Vs.mlen)} nt</b></div>
      <div>${fr?"Amplicon ADNc":"cDNA amplicon"} <b>${p.amp} ${bp()}</b></div>
    </div>
    <div class="well" style="margin-top:10px"><table>
      <thead><tr><th></th><th>${fr?"Séquence 5′→3′":"Sequence 5′→3′"}</th><th class="num-c">nt</th>
        <th class="num-c">Tm °C</th><th class="num-c">GC %</th><th></th></tr></thead>
      <tbody>${row("FORWARD",p.F)}${row("REVERSE",p.R)}</tbody></table></div>
    <div class="kv" style="margin-top:10px">
      <div>${fr?"Jonction franchie":"Junction crossed"} <b>${p.noJunction
          ?(fr?"aucune":"none")
          :`${fr?"exons":"exons"} ${p.J.leftExon}–${p.J.rightExon}`}</b> ${p.noJunction
          ?`<span class="chip c-fail">${fr?"les deux amorces tiennent dans un seul exon":"both primers sit inside one exon"}</span>`
          :(p.spanning?`<span class="chip ${p.gBlock?"c-pass":p.gPartial?"c-warn":"c-fail"}" data-tipkey="q.arm3" tabindex="0">${fr
              ?`amorce à cheval — appariement 3′ de ${p.run3} nt${p.tmRun==null?"":`, Tm ${p.tmRun.toFixed(0)} °C`}`
              :`primer spans — ${p.run3} nt 3′ match${p.tmRun==null?"":`, Tm ${p.tmRun.toFixed(0)} °C`}`}</span>`
            :chip("spans",fr))}</div>
      <div><span data-tipkey="q.gdna" tabindex="0">${fr?"Produit sur ADN génomique":"Product on gDNA"}</span> <b>${
          p.gBlock?(fr?"aucun":"none"):(p.gSize>5000?"> 5 kb":p.gSize+" "+bp())}</b> ${gChip(p,fr)}</div>
      <div>ΔTm <b>${dTm.toFixed(1)} °C</b> ${dTm>Q_DTM_MAX?`<span class="chip c-warn">${fr?`écart supérieur à ${String(Q_DTM_MAX).replace(".",",")} °C`:`over ${Q_DTM_MAX} °C apart`}</span>`:""}</div>
      ${p.dimer?`<div><span class="chip c-fail">${fr?"dimère en 3′ entre les deux amorces":"3′ dimer between the two primers"}</span></div>`:""}
    </div>
    <div class="note"><b>${fr?"Ce que cette vérification ne fait pas.":"What this check does not do."}</b> ${fr
      ?`Elle ne regarde que ${Vs.gene} : elle ne dit rien d'un appariement ailleurs dans le génome ou sur un autre transcrit. Aucun navigateur ne peut poser cette question — le CGI d'UCSC refuse les requêtes venues d'un autre site. Les deux liens ci-dessous la posent pour vous, amorces déjà remplies. Elle ne vérifie pas non plus que l'amplicon tombe en aval de votre coupure : c'est le formulaire du haut qui s'en occupe, sgRNA à l'appui.`
      :`It looks only at ${Vs.gene}: it says nothing about annealing elsewhere in the genome or on another transcript. No browser can ask that question — UCSC's CGI refuses cross-site requests. The two links below ask it for you, primers already filled in. It also does not check that the amplicon falls downstream of your cut: the form above does that, given an sgRNA.`}</div>
    <div class="row" style="margin-top:4px">
      <a class="btn ghost" target="_blank" rel="noopener" data-tipkey="q.ucscGen" href="${pcrLink(Vs.species,Vs.F,Vs.R,"genome")}">${fr?"In-Silico PCR — génome entier":"In-Silico PCR — whole genome"}</a>
      ${Vs.species==="hg38"?`<a class="btn ghost" target="_blank" rel="noopener" data-tipkey="q.ucscTx" href="${pcrLink(Vs.species,Vs.F,Vs.R,"hg38KgSeqV50")}">${fr?"In-Silico PCR — transcrits GENCODE":"In-Silico PCR — GENCODE transcripts"}</a>`:""}
      <a class="btn ghost" target="_blank" rel="noopener" href="https://www.ncbi.nlm.nih.gov/tools/primer-blast/">${fr?"Primer-BLAST (à remplir à la main)":"Primer-BLAST (fill in by hand)"}</a>
    </div>`;
}
