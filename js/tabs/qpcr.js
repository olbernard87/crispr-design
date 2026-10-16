import {buildExonModel} from "../bio/model.js";
import {clearNear, noGeneFound} from "../ui/genes.js";
import {dimer3, primerStats, primerTm} from "../bio/primers.js";
import {RC} from "../bio/seq.js";
import {$, copy, say} from "../core/dom.js";
import {F, L, T, bp} from "../core/i18n.js";
import {S} from "../core/state.js";
import {canonSymbol, gencodeTx, jget, locateGene, refseqTx} from "../data/ucsc.js";
import {askScope} from "../io/scope.js";
import {fitCols} from "../io/export.js";

function splice(ref,dna,winA){
  const es=String(ref.exonStarts).split(",").filter(x=>x!=="").map(Number);
  const ee=String(ref.exonEnds).split(",").filter(x=>x!=="").map(Number);
  const minus=ref.strand==="-";
  const idx=es.map((_,i)=>i).sort((a,b)=>minus?es[b]-es[a]:es[a]-es[b]);
  let mrna="", junc=[], blocks=[], acc=0;
  idx.forEach((k,n)=>{
    let seg=dna.slice(es[k]-winA,ee[k]-winA);
    if(minus) seg=RC(seg);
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
       * Out of range reads as N via RC(), which matches nothing. */
      const CONT=14;
      let contL="", contR="";
      for(let i=0;i<CONT;i++){
        contL+=minus?RC(dna.charAt(ee[nx]-winA+i)):(dna.charAt(es[nx]-winA-1-i)||"N");
        contR+=minus?RC(dna.charAt(es[k]-winA-1-i)):(dna.charAt(ee[k]-winA+i)||"N");
      }
      junc.push({at:acc,leftExon:n+1,rightExon:n+2,intron,contL,contR});
    }
  });
  return {mrna,junc,blocks,minus};
}

/* How a residual genomic-DNA template behaves with a candidate pair.
 *
 * A junction UNDER a primer only blocks genomic amplification when the arm on
 * that primer's 3' side is too short to prime on its own. Measured on HMMR,
 * qPCR pair 2: the forward primer GCTGAAAGGGAAGGAGGCTGAACTG differs from
 * chr5:163,478,675-163,478,750 (UCSC sequence API) at 5' positions 1, 2, 4, 5,
 * 6, 7 and 8 only - 17 perfectly matched bases remain at the 3' end. UCSC
 * In-Silico PCR duly returns a 76 bp genomic product there, the SAME length as
 * the cDNA amplicon, so neither the size nor the melt curve would reveal it.
 * The old rule took any arm of 6 nt or more on either side as proof that
 * genomic DNA could not amplify, and then reported amp + intron (3087 bp) as
 * the genomic product - the size of a product that never forms that way.
 *
 * 10 nt is the longest 3' arm that cannot prime at a 60 C anneal; 15 nt is
 * where UCSC's own perfect-3'-match threshold sits and where an n-mer's Tm
 * reaches the annealing temperature. Between the two the pair is offered but
 * labelled, because a no-RT control settles it and rejecting it outright would
 * empty the pool on genes with short introns.
 *
 * The forward primer reads 5'->3' along the mRNA, so its 3' arm is the part
 * AFTER the junction; the reverse primer is the reverse complement of the
 * mRNA, so its 3' arm is the part BEFORE it. Getting that backwards would
 * clear exactly the primers it should flag.
 *
 * Pure, and exported, so the rule is tested against the measured HMMR numbers
 * instead of against a copy of itself. */
export const ARM_BLOCK=10, ARM_PRIMES=15;

/* Length is only a proxy for the quantity that decides whether the 3' run can
 * initiate: its duplex stability at the annealing temperature. Measured with
 * this file's own Tm model, the same arm length spans 22 C across a realistic
 * 30-70 % GC range - a 10 nt run reaches 9.4 C at 30 % GC and 31.8 C at 70 %,
 * and a 10 nt run at 100 % GC reaches 47.5 C, as stable as the 17 nt run that
 * amplified HMMR's genomic DNA. So a short run is not automatically safe.
 *
 * Swept over 9-19 nt x 30-70 % GC (99 combinations), this escape overrides the
 * length bands in exactly ONE: a 14 nt run at 70 % GC, Tm 49.1 C, which the
 * bands called partial and which in fact primes.
 *
 * TA_QPCR is fixed rather than asked for. Over the same sweep, moving it from
 * 60 C to 56 C changes 2 of 99 verdicts and moving it above 60 C changes none,
 * so a form field would buy almost nothing and cost a parameter the user often
 * does not know. Two-step cycling at 60 C is also what the mastermix protocols
 * specify, and this tab designs primers to a 58-63 C Tm window to match it.
 * TM_MARGIN is the gap below Ta at which a duplex stops initiating usefully;
 * nearest-neighbour Tm is calibrated for 15-mers and longer, so on a 9-12 nt
 * run these values carry real uncertainty and the margin is deliberately wide. */
export const TA_QPCR=60, TM_MARGIN=15;

/* The search envelope, named once. These numbers were literals in the loop and
 * typed again into the no-candidate message, which tools/prose.mjs exists to
 * catch: a message quoting 200 bp while the loop searched to 180 is worse than
 * no message. The loop and the prose now read the same constants, and the
 * tests assert the constants rather than the literal spelling - the same
 * lesson the reverse-primer assertion taught earlier in this file. */
/* A junction counts as sitting under a primer when enough of the primer lies
 * on the UPSTREAM exon to make it junction-specific on cDNA - a primer with
 * only a base or two there is really a primer of the downstream exon, and
 * would amplify unspliced pre-mRNA just as happily. There is no matching floor
 * on the 3' side, and the old rule's symmetric >=6 was a defect: an arm of 4
 * or 5 nt is the textbook, maximally gDNA-resistant geometry, and requiring 6
 * dropped it from `sf`/`sr` entirely. gdnaCall then returned null, the pair was
 * reported as "both primers sit inside one exon" - false - and given the worst
 * verdict, "same length as the cDNA, indistinguishable", when in truth a 4 nt
 * 3' match cannot prime at all and there is no genomic product. In the design
 * path the same pairs were discarded and emptyWhy could then blame "no
 * exon-exon junction" while junctions sat under the primers.
 * A test asserting the old symmetry pinned the defect; it now pins the
 * asymmetry, which is what the biology asks for. */
export const ARM_5P_MIN=6;

export const Q_LEN_MIN=18, Q_LEN_MAX=25;      // primer length, both primers
export const Q_TM_MIN=58, Q_TM_MAX=63;        // primer Tm window
export const Q_AMP_MIN=70, Q_AMP_MAX=200;     // cDNA amplicon, standard qPCR range
export const Q_DTM_MAX=1.5;                   // Tm difference between the two primers
export const Q_ROOM=90;                       // mRNA needed downstream of the cut

/* The perfect 3' run a straddling primer actually has on genomic DNA: its arm
 * on the far exon, plus every base beyond the junction that happens to match
 * the intron. `mr` and the junction's contL/contR are what make this a
 * measurement; without them the arm is returned unchanged, which is what the
 * threshold tests below exercise. */
function run3Fwd(J,mr,fs,fEnd){
  let n=fEnd-J.at+1;
  if(!mr||!J.contL) return n;
  const room=Math.min(J.at-fs,J.contL.length);
  for(let i=0;i<room;i++){ if(mr.charAt(J.at-1-i)!==J.contL.charAt(i)) break; n++; }
  return n;
}
function run3Rev(J,mr,rs,re){
  let n=J.at-rs;
  if(!mr||!J.contR) return n;
  const room=Math.min(re-J.at+1,J.contR.length);
  for(let i=0;i<room;i++){ if(mr.charAt(J.at+i)!==J.contR.charAt(i)) break; n++; }
  return n;
}

export function gdnaCall(junc,fs,fEnd,rs,re,amp,mr){
  /* A primer short enough to cover two junctions is disrupted twice, and the
     stretch it could still prime on is bounded by the junction CLOSEST to its
     3' end - so keep the SMALLEST arm, not the first junction found. */
  let sf=null, sr=null;
  for(const J of junc){ const a=fEnd-J.at+1;          // 3' arm, on the right exon
    if(J.at-fs>=ARM_5P_MIN&&a>=1&&(!sf||a<sf.arm3))
      sf={J,arm3:a,run3:run3Fwd(J,mr,fs,fEnd)}; }
  for(const J of junc){ const a=J.at-rs;              // 3' arm, on the left exon
    if(re-J.at+1>=ARM_5P_MIN&&a>=1&&(!sr||a<sr.arm3))
      sr={J,arm3:a,run3:run3Rev(J,mr,rs,re)}; }
  /* A junction between the two primer footprints. The bounds are inclusive of
     a junction sitting exactly against a primer's edge: the amplicon crosses
     it just the same, and the old `>fs+fl` / `<rs` pair excluded both ends. */
  const jin=junc.find(J=>J.at>fEnd&&J.at<=rs);
  const J=(sf&&sf.J)||(sr&&sr.J)||jin;
  if(!J) return null;
  /* Either primer being unable to prime kills the product, so the pair is
     judged on the SHORTER of the two 3' arms. */
  const span=[sf,sr].filter(Boolean);
  const arms=span.map(x=>x.arm3);
  const arm3=arms.length?Math.min.apply(null,arms):null;
  /* Thresholds apply to the MEASURED run, not to the arm: the run is what a
     polymerase sees. Judged on the shorter of the two primers' runs, since
     either one failing to prime kills the product. */
  const runs=span.map(x=>x.run3);
  const run3=runs.length?Math.min.apply(null,runs):null;
  /* The sequence of the governing run, so its stability can be measured rather
     than inferred. A forward primer's run ends at its 3' base; a reverse
     primer's 3' base is the LOWEST mRNA coordinate, so its run is read forward
     from rs and complemented. */
  const gov=span.length?span.reduce((a,b)=>b.run3<a.run3?b:a):null;
  let runSeq="", tmRun=null;
  if(gov&&mr){
    runSeq=(gov===sf)?mr.slice(fEnd-gov.run3+1,fEnd+1):RC(mr.slice(rs,rs+gov.run3));
    if(runSeq.length===gov.run3&&!/N/.test(runSeq)) tmRun=primerTm(runSeq);
  }
  /* A GC-rich short run can be as stable as a long one, so stability overrides
     the length bands - never the reverse. */
  const gTm=tmRun!==null&&tmRun>TA_QPCR-TM_MARGIN;
  const gBlock=run3!==null&&run3<=ARM_BLOCK&&!gTm;
  const gPartial=run3!==null&&!gBlock&&run3>ARM_BLOCK&&run3<ARM_PRIMES&&!gTm;
  /* Only introns BETWEEN the primer footprints lengthen a genomic product. A
     junction under a primer that still primes does not: its 5' flap is copied
     in the second cycle, so the product keeps its cDNA-like length. */
  const inside=junc.filter(x=>x.at>fEnd&&x.at<=rs)
    .reduce((s,x)=>s+(x.intron>0?x.intron:0),0);
  /* amp travels with the verdict: gWords() compares gSize against it to decide
     whether a genomic product is indistinguishable from the cDNA one, and a
     caller handing a bare gdnaCall result to gWords used to get `undefined`
     there, so the comparison silently became NaN and fell through to a milder
     verdict. */
  return {J,arm3,run3,tmRun,gTm,amp,spanning:!!(sf||sr),gBlock,gPartial,
          gSize:gBlock?amp+(J.intron>0?J.intron:0):amp+inside};
}

/* Choose up to three pairs, preferring genuine fallbacks.
 *
 * Pairs separated by at least 30 nt fail independently: a SNP, a repeat or a
 * secondary structure under one is unlikely to sit under the others. But that
 * rule can only be met when the usable window is wide enough, and often it is
 * not - a gene with a single exon-exon junction downstream of the cut confines
 * every valid forward primer to a few nucleotides. On SAXO2, 143 valid pairs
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
 * different problem from a wrong gene. */
export function verifyPair(T,F,R,dna){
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
  const G=gdnaCall(T.junc,fs,fEnd,rs,re,amp,T.mrna);
  /* No junction anywhere between or under the primers: the pair sits inside a
     single exon, so genomic DNA gives a product of the SAME length. gWords
     reaches that conclusion from gSize === amp on its own. */
  return {F:primerStats(F),R:primerStats(R),amp,fs,re,
          noJunction:!G,
          J:G?G.J:null, spanning:G?G.spanning:false,
          arm3:G?G.arm3:null, run3:G?G.run3:null, tmRun:G?G.tmRun:null,
          gTm:G?G.gTm:false, gBlock:G?G.gBlock:false, gPartial:G?G.gPartial:false,
          gSize:G?G.gSize:amp,
          dimer:dimer3(F,R)};
}

/* A pair is set aside for genomic-DNA reasons when a residual gDNA template
 * would give an amplifiable product: either the 3' match is too stable to be
 * blocked, or nothing blocks it and the product is short enough to amplify.
 * Exported so the rule is tested here rather than in a copy of it. */
export const badGdna=p=>!!(p.gTm||(!p.gBlock&&p.gSize<2000));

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

export function pickPairs(cands){
  const picked=[];
  for(const p of cands){ if(picked.every(q=>Math.abs(q.fs-p.fs)>=FS_SEP)) picked.push(p); if(picked.length===3) break; }
  const nIndependent=picked.length;
  if(picked.length<3) for(const p of cands){
    if(picked.length===3) break;
    if(picked.includes(p)) continue;
    // Not a different design if both oligos are the same sequence.
    if(picked.some(q=>q.F.seq===p.F.seq&&q.R.seq===p.R.seq)) continue;
    picked.push(p);
  }
  picked.forEach((p,i)=>{ p.independent=i<nIndependent; });
  return {picked,nIndependent};
}

function genomicToMrna(T,g){
  for(const b of T.blocks) if(g>=b.gStart&&g<b.gEnd)
    return T.minus ? b.mStart+(b.gEnd-1-g) : b.mStart+(g-b.gStart);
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
    ?`<b>La région en aval de la coupure est trop courte.</b> Il reste ${n(room)} nt d'ARNm après la coupure, et il en faut au moins ${Q_ROOM} pour loger un amplicon de ${Q_AMP_MIN} ${bp()} et son amorce inverse. Visez une coupure plus en amont, ou un autre exon.`
    :`<b>The region downstream of the cut is too short.</b> ${n(room)} nt of mRNA remain after the cut, and at least ${Q_ROOM} are needed to fit a ${Q_AMP_MIN} ${bp()} amplicon and its reverse primer. Aim for a cut further upstream, or another exon.`;
  if(!gate.fwdOk) return fr
    ?`<b>Aucune amorce sens n'est utilisable dans cette région.</b> ${n(gate.fwdTried)} fenêtres de ${Q_LEN_MIN} à ${Q_LEN_MAX} nt ont été testées en aval de la coupure : aucune ne tient à la fois dans la fenêtre de Tm ${Q_TM_MIN}–${Q_TM_MAX} °C et dans les critères de composition — GC 35–65 %, pas d'homopolymère de plus de 5. La séquence y est probablement trop riche ou trop pauvre en GC. Essayez un autre exon.`
    :`<b>No usable forward primer exists in this region.</b> ${n(gate.fwdTried)} windows of ${Q_LEN_MIN} to ${Q_LEN_MAX} nt were tested downstream of the cut, and none fits both the ${Q_TM_MIN}-${Q_TM_MAX} C Tm window and the composition criteria - GC 35-65 %, no homopolymer longer than 5. The sequence there is probably too GC-rich or too GC-poor. Try another exon.`;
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
    ?`<b>Aucune amorce inverse n'est utilisable.</b> ${n(gate.fwdOk)} amorces sens passent les critères, mais sur les ${n(gate.revNone)} positions d'extrémité testées, aucune amorce inverse de ${Q_LEN_MIN} à ${Q_LEN_MAX} nt ne tient dans la fenêtre de Tm ${Q_TM_MIN}–${Q_TM_MAX} °C. Essayez un autre exon.`
    :`<b>No usable reverse primer exists.</b> ${n(gate.fwdOk)} forward primers pass, but across the ${n(gate.revNone)} end positions tested, no reverse primer of ${Q_LEN_MIN} to ${Q_LEN_MAX} nt fits the ${Q_TM_MIN}-${Q_TM_MAX} C Tm window. Try another exon.`;
  const LBL={
    order:[`le recouvrement des deux amorces`,`the two primers overlapping`],
    dTm:[`l'écart de Tm maximal de ${String(Q_DTM_MAX).replace('.',',')} °C entre les deux amorces`,`the ${Q_DTM_MAX} C maximum Tm difference between the two primers`],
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

export async function designQpcr(){
  const fr=S.lang==="fr";
  let gene=$("qGene").value.trim(), species=$("qSpecies").value;
  const raw=$("qSeq").value.toUpperCase().replace(/[^ACGT]/g,"");
  $("qOut").innerHTML="";
  if(!gene){ say("stQ",fr?"Renseignez un gène.":"Enter a gene.",true); return; }
  if(raw.length<20){ say("stQ",fr?`sgRNA trop court : ${raw.length} nt, 20 minimum.`:`sgRNA too short: ${raw.length} nt, 20 required.`,true); return; }
  const spacer=raw.slice(0,20);
  $("goQpcr").disabled=true;
  try{
    say("stQ",fr?"Construction de l'ARNm…":"Building the mRNA…");
    const loc=await locateGene(gene,species);
    if(!loc){ noGeneFound("stQ","qGene"); return; }
    const a=Math.max(0,loc.start-8000), b=loc.end+8000;
    let tx=await gencodeTx(gene,species,loc.chrom,a,b);
    if(!tx.length) tx=await refseqTx(gene,species,loc.chrom,a,b);
    if(!tx.length){ say("stQ",F().noCoding,true); return; }
    gene=canonSymbol(tx,gene);
    /* Remembered only once the annotation has confirmed it, in the spelling
       the annotation uses - so the suggestion list never teaches a typo. */
    clearNear("qGene");
    const m=buildExonModel(tx), ref=m.ref;
    const j=await jget("/getData/sequence",{genome:species,chrom:loc.chrom,start:a,end:b});
    const dna=String(j.dna||"").toUpperCase();
    const T=splice(ref,dna,a);
    const f=dna.indexOf(spacer), r=dna.indexOf(RC(spacer));
    if(f<0&&r<0){ say("stQ",fr?`sgRNA absent de ${gene}.`:`sgRNA not found in ${gene}.`,true); return; }
    const plus=f>=0, pos=plus?f:r;
    const cutG=a+(plus?pos+17:pos+2);
    const cutM=genomicToMrna(T,cutG);
    const mr=T.mrna;
    say("stQ",fr?"Calcul des amorces…":"Computing primers…");

    const mk=(s)=>primerStats(s);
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
          const P=mk(RC(mr.slice(rs,re+1)));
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
        const F2=mk(mr.slice(fs,fs+fl));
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
            if(dimer3(F2.seq,R2.seq)){ gate.dimer++; continue; }
            /* Keep the reverse primer that MATCHES the forward one best, not
               the first length that happens to pass. The loop used to break on
               the first hit, which is always the shortest acceptable primer and
               therefore the coolest one in the 58-63 window - a systematic bias
               against the term this ranking weights most heavily. */
            if(best&&Math.abs(F2.tm-R2.tm)>=Math.abs(F2.tm-best.R.tm)) continue;
            const G=gdnaCall(T.junc,fs,fs+fl-1,rs,re,amp,mr);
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
            const ends=(F2.clamp?0:1)+(R2.clamp?0:1)
                      +(F2.run>=4?1.5:0)+(R2.run>=4?1.5:0)
                      +(F2.last5>3?1:0)+(R2.last5>3?1:0);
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
      return;
    }
    out.sort((x,y)=>x.pen-y.pen);
    const {picked,nIndependent}=pickPairs(out);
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
    const okJunc=T.junc.filter(J=>cutM<0||J.at>cutM).map(J=>{
      const L=T.blocks[J.leftExon-1];
      return {left:J.leftExon,right:J.rightExon,intron:J.intron,mPos:J.at,
              gPos:T.minus?L.gStart:L.gEnd, dCut:cutM>=0?J.at-cutM:null};
    });
    S.qpcr={gene,species,chrom:loc.chrom,ref:ref.name,cutM,mlen:mr.length,nExons:T.blocks.length,picked,
            nCand:out.length,nIndependent,
            okJunc,dropped,chem:$("qChem").value,vendor:$("qVendor").value,spacer};
    say("stQ","");
    renderQpcr();
  }catch(e){ say("stQ",F().net+" ("+e.message+")",true); }
  finally{ $("goQpcr").disabled=false; }
}

/* The verdict a residual genomic template deserves. Size alone used to decide
 * it, on a size that assumed the junction always blocked priming - so a pair
 * whose genomic product is the SAME length as its cDNA product was reported as
 * "genomic DNA not amplified". Measured counter-example: HMMR qPCR pair 2,
 * cDNA 76 bp, genomic 76 bp at chr5:163,478,675+163,478,750. */
/* One verdict, in words, for the chip, the Excel sheet and the list of
 * discarded pairs. It used to exist twice - once as HTML in gChip and once as
 * text in writePairs - which is two places for the same six branches to drift
 * apart. */
export function gWords(p,fr){
  /* The stability override only EXPLAINS a verdict when the match is short
     enough that its length would have cleared it. On a long match the length
     bands already say it primes, and the honest verdict is the size one -
     measured on HMMR's 17 nt match, where this branch used to announce
     "primes despite a short match" about a match that is not short. */
  if(p.gTm&&p.run3<ARM_PRIMES) return fr
    ?`amorce malgré un appariement court — Tm ${p.tmRun.toFixed(0)} °C à ${TA_QPCR} °C : DNase et contrôle sans RT obligatoires`
    :`primes despite a short match — Tm ${p.tmRun.toFixed(0)} °C at ${TA_QPCR} °C: DNase and a no-RT control are mandatory`;
  if(p.gBlock) return fr
    ?`ADN génomique non amplifié — ${p.run3} nt appariés en 3′, trop peu pour amorcer`
    :`genomic DNA not amplified — ${p.run3} nt matched at the 3′ end, too few to prime`;
  if(p.gPartial) return fr
    ?`discrimination partielle — ${p.run3} nt appariés en 3′, contrôle sans RT indispensable`
    :`partial discrimination — ${p.run3} nt matched at the 3′ end, a no-RT control is indispensable`;
  if(p.gSize>=2000) return fr
    ?"trop long pour être amplifié en qPCR":"too long to amplify under qPCR cycling";
  if(p.gSize<=p.amp+20) return fr
    ?"même taille que l’ADNc — indiscernable : DNase et contrôle sans RT obligatoires"
    :"same length as the cDNA — indistinguishable: DNase and a no-RT control are mandatory";
  if(p.gSize>=700) return fr?"amplification possible":"amplification possible";
  return fr?"amplifiable — DNase obligatoire":"amplifiable — DNase required";
}

function gClass(p){
  if(p.gTm&&p.run3<ARM_PRIMES) return "c-fail";
  if(p.gBlock) return "c-pass";
  if(p.gPartial) return "c-warn";
  if(p.gSize>=2000) return "c-pass";
  if(p.gSize<=p.amp+20) return "c-fail";
  return p.gSize>=700?"c-warn":"c-fail";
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

export function renderQpcr(){
  const Q=S.qpcr; if(!Q) return;
  const fr=S.lang==="fr";
  if(Q.chem==="probe"){ renderQpcrCatalogue(Q,fr); return; }
  const blocks=Q.picked.map((p,i)=>{
    const row=(lab,pr)=>`<tr><td><b>${lab}</b></td><td class="seq" style="white-space:normal">${pr.seq}</td>
      <td class="num-c">${pr.seq.length}</td><td class="num-c">${pr.tm.toFixed(1)}</td><td class="num-c">${pr.gc.toFixed(0)}</td></tr>`;
    return `<div class="panel" style="margin-top:14px;background:var(--bg)">
      <h3 style="font-size:14px;margin-bottom:9px;display:flex;align-items:center;gap:8px">
        <label style="display:inline-flex;align-items:center;gap:6px;font-weight:600;cursor:pointer">
          <input type="checkbox" class="qpick" data-pair="${i}" checked style="width:auto;margin:0">
          ${fr?`Paire n° ${i+1}`:`Pair #${i+1}`}</label>
        ${i===0?'<span class="chip c-pass">'+(fr?"recommandée":"recommended")+'</span>':''}
        ${i>0?(p.independent
          ?`<span class="chip c-mut">${fr?"repli indépendant":"independent fallback"}</span>`
          :`<span class="chip c-warn">${fr?"variante":"variant"}</span>`):''}</h3>
      <div class="well" style="margin-top:0"><table>
        <thead><tr><th></th><th>${fr?"Séquence 5′→3′":"Sequence 5′→3′"}</th><th class="num-c">nt</th><th class="num-c">Tm °C</th><th class="num-c">GC %</th></tr></thead>
        <tbody>${row("FORWARD",p.F)}${row("REVERSE",p.R)}</tbody></table></div>
      <div class="kv" style="margin-top:10px">
        <div>${fr?"Amplicon ADNc":"cDNA amplicon"} <b>${p.amp} ${bp()}</b></div>
        <div>${fr?"Jonction":"Junction"} <b>${fr?"exons":"exons"} ${p.J.leftExon}–${p.J.rightExon}</b> ${p.spanning
          ?`<span class="chip ${p.gBlock?"c-pass":p.gPartial?"c-warn":"c-fail"}" data-tipkey="q.arm3" tabindex="0">${fr
              ?`amorce à cheval — appariement 3′ de ${p.run3} nt${p.gTm?` mais Tm ${p.tmRun.toFixed(0)} °C, trop stable`:""}`
              :`primer spans — ${p.run3} nt 3′ match${p.gTm?`, but Tm ${p.tmRun.toFixed(0)} °C, too stable`:""}`}</span>`
          :`<span class="chip c-warn">${fr?"amplicon à cheval":"amplicon spans"}</span>`}</div>
        <div><span data-tipkey="q.gdna" tabindex="0">${fr?"Produit sur ADN génomique":"Product on gDNA"}</span> <b>${
            p.gBlock?(fr?"aucun":"none"):(p.gSize>5000?"> 5 kb":p.gSize+" "+bp())}</b> ${gChip(p,fr)}</div>
        <div>${fr?"En aval de la coupure de":"Downstream of cut by"} <b>${p.dCut==null?"—":p.dCut+" nt"}</b></div>
        <div>ΔTm <b>${Math.abs(p.F.tm-p.R.tm).toFixed(1)} °C</b></div>
      </div>
    </div>`;
  }).join("");
  $("qOut").innerHTML=`
    <div class="kv" style="margin-top:4px">
      <div>${fr?"Transcrit":"Transcript"} <b>${Q.ref}</b></div>
      <div>${Q.nExons} ${fr?"exons":"exons"} · ${fr?"ARNm":"mRNA"} <b>${Q.mlen.toLocaleString("en-US")} nt</b></div>
      <div>${fr?"Coupure sur l'ARNm en":"Cut on mRNA at"} <b>${Q.cutM>=0?Q.cutM+" nt":(fr?"position intronique":"intronic position")}</b></div>
    </div>
    ${blocks}
    ${dropBlock(Q,fr)}
    <div class="note warn">${fr
      ?`<b>La RT-qPCR ne démontre pas un knock-out.</b> Elle mesure la quantité d'ARNm, pas la protéine. Un indel décalant le cadre crée un codon stop prématuré que le NMD dégrade, d'où la baisse attendue — c'est pourquoi ces amorces sont placées en aval de la coupure. Mais un indel en phase, ou situé dans le dernier exon, échappe au NMD : l'ARNm reste normal alors que la protéine peut être perdue. L'inverse existe aussi, un ARNm effondré avec une protéine tronquée encore active. Confirmez toujours au niveau protéique.`
      :`<b>RT-qPCR does not demonstrate a knockout.</b> It measures mRNA, not protein. A frameshifting indel creates a premature stop codon that NMD degrades, hence the expected drop — which is why these primers sit downstream of the cut. But an in-frame indel, or one in the last exon, escapes NMD: the mRNA stays normal while the protein may be lost. The reverse happens too, a collapsed mRNA with a still-active truncated protein. Always confirm at the protein level.`}</div>
    ${Q.nIndependent<Q.picked.length?`<div class="note warn">${fr
      ?`<b>Ces paires ne sont pas des replis indépendants.</b> ${Q.nCand} paires satisfont tous les critères, mais leurs amorces sens démarrent toutes à moins de ${FS_SEP} nt les unes des autres : ${Q.gene} n'offre qu'une fenêtre étroite en aval de la coupure, le plus souvent parce qu'une seule jonction exon-exon s'y trouve. Les paires au-delà de la n° ${Q.nIndependent} sont donc des <b>variantes du même amplicon</b> : si la première échoue pour une raison liée à la région — SNP, structure secondaire, bloc GC — les autres échoueront aussi. Pour un vrai repli, ciblez une autre jonction dans la liste ci-dessous.`
      :`<b>These pairs are not independent fallbacks.</b> ${Q.nCand} pairs meet every criterion, but their forward primers all start within ${FS_SEP} nt of one another: ${Q.gene} offers only a narrow window downstream of the cut, usually because just one exon-exon junction lies there. Pairs beyond number ${Q.nIndependent} are therefore <b>variants of the same amplicon</b>: if the first fails for a reason tied to the region — a SNP, secondary structure, a GC block — the others will fail too. For a genuine fallback, target another junction from the list below.`}</div>`:""}
    ${Q.picked.some(p=>!p.gBlock&&p.gSize<700)?`<div class="note warn"><b>${fr?"Introns trop courts pour vous protéger.":"Introns too short to protect you."}</b> ${fr
      ?`Les introns de ${Q.gene} sont si petits que l'ADN génomique donnerait un produit de taille voisine de l'amplicon ADNc. Franchir une jonction exon-exon ne suffit alors pas : traitement DNase sur l'ARN et contrôle sans transcriptase inverse sont indispensables, et la courbe de fusion doit être examinée.`
      :`${Q.gene}'s introns are so small that genomic DNA would give a product close in size to the cDNA amplicon. Spanning an exon-exon junction is then not enough: DNase treatment of the RNA and a no-reverse-transcriptase control are indispensable, and the melt curve must be inspected.`}</div>`:""}
    <div class="row" style="margin-top:4px">
      <button class="btn" id="qXlsx" type="button" data-tipkey="q.export">${fr?"Exporter les paires (Excel)":"Export the pairs (Excel)"}</button>
      <span class="sorthint" id="qPickHint" style="margin:0 0 0 4px"></span></div>
    <div class="sorthint">${fr
      ?"Contrôles indispensables : échantillon sans transcriptase inverse, courbe de fusion à pic unique, et au moins deux gènes de référence validés sur vos conditions. Mêmes Tm et même formule que l'onglet Primers. Ces amorces sont des oligos standards : n'importe quel synthétiseur les fabrique, en dessalé, échelle 25 nmol."
      :"Essential controls: a no-reverse-transcriptase sample, a single-peak melt curve, and at least two reference genes validated for your conditions. Same Tm and formula as the Primers tab. These are standard oligos: any supplier makes them, desalted, 25 nmol scale."}</div>`;
  /* Export: one row per primer, carrying every number shown on screen, so the
     file is self-contained. A sheet nobody can interpret six months later is
     worse than no sheet, hence the context block and the verdict in words
     rather than a bare size. Ticked pairs only; all of them by default. */
  const picked=()=>[...document.querySelectorAll(".qpick")].filter(c=>c.checked).map(c=>+c.dataset.pair);
  const hint=()=>{const n=picked().length,h=$("qPickHint");
    if(h) h.textContent=fr?`${n} paire${n>1?"s":""} sélectionnée${n>1?"s":""} sur ${Q.picked.length}`
                         :`${n} of ${Q.picked.length} pair${Q.picked.length>1?"s":""} selected`;};
  document.querySelectorAll(".qpick").forEach(c=>c.onchange=hint);
  hint();
  const btn=$("qXlsx");
  /* This tab writes its own workbook - only the pairs the user ticked, in a
     16-column layout nothing else uses - so it never went through the shared
     data-xl path and never asked the scope question. Olivier found it showing
     "Exporter les paires" alone while every other tab offered the choice. The
     check for an empty selection stays BEFORE the question: being asked what to
     export and then told you selected nothing is the wrong order. */
  if(btn) btn.onclick=()=>{
    const idx=picked();
    if(!idx.length){ say("stQ",fr?"Cochez au moins une paire.":"Tick at least one pair.",true); return; }
    if(typeof XLSX==="undefined"){ say("stQ",F().dlBlocked,true); return; }
    askScope(btn,()=>writePairs(idx));
  };
  function writePairs(idx){
    /* Same decision as gChip(), in words, so the sheet and the screen cannot
       disagree about whether a pair discriminates genomic DNA. */
    const verdict=p=>gWords(p,fr);
    const head=fr
      ?["Paire","Amorce","Nom à commander","Séquence 5′→3′","Longueur nt","Tm °C","GC %","ΔTm °C",
        "Amplicon ADNc pb","Jonction exons","Type de chevauchement","Bras 3′ au-delà de la jonction nt",
        "Appariement 3′ mesuré sur le génome nt","Tm de l'appariement 3′ °C","Produit ADN génomique pb","Verdict ADN génomique",
        "En aval de la coupure nt","Échelle","Purification"]
      :["Pair","Primer","Name to order","Sequence 5′→3′","Length nt","Tm °C","GC %","ΔTm °C",
        "cDNA amplicon bp","Exon junction","Spanning type","3′ arm past the junction nt",
        "measured 3′ match on the genome nt","3′ match Tm °C","gDNA product bp","gDNA verdict",
        "Downstream of cut nt","Scale","Purification"];
    const rows=[head];
    idx.forEach(i=>{
      const p=Q.picked[i], dTm=Math.abs(p.F.tm-p.R.tm).toFixed(1);
      const span=p.spanning?(fr?"amorce à cheval":"primer spans"):(fr?"amplicon à cheval":"amplicon spans");
      const gp=p.gBlock?(fr?"aucun":"none"):p.gSize;
      [["FORWARD",p.F,"F"],["REVERSE",p.R,"R"]].forEach(([lab,pr,sfx])=>{
        rows.push([i+1,lab,`${Q.gene}_qPCR${i+1}_${sfx}`,pr.seq,pr.seq.length,
          +pr.tm.toFixed(1),+pr.gc.toFixed(0),+dTm,p.amp,
          `${p.J.leftExon}-${p.J.rightExon}`,span,p.arm3==null?"":p.arm3,
          p.run3==null?"":p.run3,p.tmRun==null?"":+p.tmRun.toFixed(1),gp,verdict(p),
          p.dCut==null?"":p.dCut,"25 nmol",fr?"Dessalé standard":"Standard desalting"]);
      });
    });
    const ctx=[[],
      [fr?"Gène":"Gene",Q.gene],[fr?"Espèce":"Species",Q.species],
      [fr?"Transcrit de référence":"Reference transcript",Q.ref],
      [fr?"Exons":"Exons",Q.nExons],[fr?"Longueur ARNm nt":"mRNA length nt",Q.mlen],
      [fr?"Coupure sur l'ARNm nt":"Cut on mRNA nt",Q.cutM>=0?Q.cutM:(fr?"position intronique":"intronic position")],
      [fr?"sgRNA utilisé":"sgRNA used",Q.spacer||$("qSeq").value],
      [fr?"Chimie":"Chemistry",Q.chem==="probe"?"TaqMan":"SYBR Green"],
      [fr?"Source":"Source","crispr-design.fr"],
      [fr?"Date":"Date",new Date().toISOString().slice(0,10)]];
    const wb=XLSX.utils.book_new();
    const ws=XLSX.utils.aoa_to_sheet(rows.concat(ctx));
    ws["!cols"]=fitCols(rows.concat(ctx));
    XLSX.utils.book_append_sheet(wb,ws,"qPCR");
    try{ XLSX.writeFile(wb,`${Q.gene}_qPCR_primers_${Q.species}.xlsx`); say("stQ","");}
    catch(e){ say("stQ",F().dlBlocked,true); }
  }
}

const VENDORS={
  thermo:{name:"Thermo Fisher — TaqMan",
    url:g=>`https://www.thermofisher.com/taqman/gene-expression/assay/query?keyword=${encodeURIComponent(g)}&productType=ge&productSubtype=ge`},
  qiagen:{name:"Qiagen — GeneGlobe",
    url:g=>`https://geneglobe.qiagen.com/us/search?searchTerm=${encodeURIComponent(g)}`}
};

function renderQpcrCatalogue(Q,fr){
  const V=VENDORS[Q.vendor]||VENDORS.thermo;
  const js=Q.okJunc;
  const rows=js.map(J=>`<tr>
      <td class="seq">${J.left}–${J.right}</td>
      <td class="num-c">${J.dCut==null?"—":"+"+J.dCut}</td>
      <td class="num-c">${J.mPos}</td>
      <td class="seq">${Q.chrom}:${(J.gPos).toLocaleString("en-US")}</td>
      <td class="num-c">${J.intron>=1000?(J.intron/1000).toFixed(1)+" kb":J.intron+" "+bp()}</td></tr>`).join("");
  $("qOut").innerHTML=`
    <div class="kv" style="margin-top:4px">
      <div>${fr?"Transcrit de référence":"Reference transcript"} <b>${Q.ref}</b></div>
      <div>${Q.nExons} ${fr?"exons":"exons"}</div>
      <div>${fr?"Coupure sur l'ARNm en":"Cut on mRNA at"} <b>${Q.cutM>=0?Q.cutM+" nt":(fr?"position intronique":"intronic")}</b></div>
    </div>
    <h3 style="font-size:14px;margin:16px 0 4px">${fr?`Jonctions acceptables — ${js.length} sur ${Q.nExons-1}`:`Acceptable junctions — ${js.length} of ${Q.nExons-1}`}</h3>
    <p style="color:var(--fg-dim);font-size:13px;margin:0 0 6px">${fr
      ?"Un assay dont la sonde franchit l'une de ces jonctions lit l'ARNm en aval du codon stop prématuré, là où la dégradation par NMD se mesure. Les jonctions situées en amont de la coupure sont exclues."
      :"An assay whose probe spans one of these junctions reads the mRNA downstream of the premature stop, where NMD decay shows. Junctions upstream of the cut are excluded."}</p>
    <div class="well"><table>
      <thead><tr><th>${fr?"Exons":"Exons"}</th><th class="num-c">${fr?"nt après coupure":"nt after cut"}</th><th class="num-c">${fr?"position ARNm":"mRNA position"}</th><th>${fr?"coordonnée génomique":"genomic coordinate"}</th><th class="num-c">${fr?"intron":"intron"}</th></tr></thead>
      <tbody>${rows||`<tr><td colspan="5">${fr?"Aucune jonction en aval de la coupure.":"No junction downstream of the cut."}</td></tr>`}</tbody>
    </table></div>
    <div class="note warn" style="margin-top:14px"><b>${fr?"La numérotation des exons est un piège.":"Exon numbering is a trap."}</b> ${fr
      ?`Les fournisseurs annoncent la jonction d'un assay contre <i>leur</i> transcrit de référence, qui n'est pas forcément le nôtre (${Q.ref}). Pour GSDMD, la même jonction s'appelle 10–11 sur NM_024736.7 et 13–14 sur NM_001166237.1. Fiez-vous à la coordonnée génomique ci-dessus, pas au numéro d'exon.`
      :`Vendors state an assay's junction against <i>their</i> reference transcript, which need not be ours (${Q.ref}). For GSDMD the same junction is called 10–11 on NM_024736.7 and 13–14 on NM_001166237.1. Trust the genomic coordinate above, not the exon number.`}</div>
    <h3 style="font-size:14px;margin:18px 0 4px">${fr?"Critères d'acceptation":"Acceptance criteria"}</h3>
    <ul style="color:var(--fg-dim);font-size:13.5px;margin:0 0 12px;padding-left:19px">
      <li>${fr?"La jonction annoncée figure dans le tableau ci-dessus.":"The stated junction appears in the table above."}</li>
      <li>${fr?"Suffixe <b>_m1</b> de préférence : la sonde franchit une jonction et l'ADN génomique n'est pas détecté. <b>_g1</b> franchit une jonction mais peut amplifier l'ADN génomique, <b>_s1</b> tient dans un seul exon et l'amplifie toujours.":"Prefer the <b>_m1</b> suffix: the probe spans a junction and genomic DNA is not detected. <b>_g1</b> spans a junction but may amplify genomic DNA, <b>_s1</b> sits within one exon and always amplifies it."}</li>
      <li>${fr?"Amplicon de 60 à 150 pb.":"Amplicon between 60 and 150 bp."}</li>
      <li>${fr?"Aucun SNP signalé sous une amorce ou la sonde — critique sur cellules primaires de plusieurs donneurs.":"No SNP flagged under a primer or the probe — critical with primary cells from several donors."}</li>
      <li>${fr?"Le nombre de transcrits couverts est élevé : un assay qui ne voit que quelques isoformes manquera une partie du signal.":"A high transcript coverage: an assay seeing only a few isoforms will miss part of the signal."}</li>
    </ul>
    <div class="row"><a class="btn" href="${V.url(Q.gene)}" target="_blank" rel="noopener">${fr?`Chercher ${Q.gene} chez ${V.name}`:`Search ${Q.gene} at ${V.name}`}</a></div>
    <div class="sorthint">${fr
      ?"Le site ne peut pas interroger ces catalogues en direct : aucun n'expose d'API publique et les requêtes cross-origin vers leurs pages sont refusées. Seuls les fournisseurs dont l'URL de recherche a été testée figurent ici."
      :"The site cannot query these catalogues live: none exposes a public API and cross-origin requests to their pages are refused. Only vendors whose search URL was tested appear here."}</div>`;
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
  const F=$("vF").value.toUpperCase().replace(/[^ACGT]/g,"");
  const R=$("vR").value.toUpperCase().replace(/[^ACGT]/g,"");
  $("vOut").innerHTML="";
  S.verify=null;
  if(!gene){ say("stV",fr?"Renseignez un gène.":"Enter a gene.",true); return; }
  if(!F||!R){ say("stV",fr?"Collez les deux amorces.":"Paste both primers.",true); return; }
  $("goVerify").disabled=true;
  try{
    say("stV",fr?"Construction de l'ARNm…":"Building the mRNA…");
    const loc=await locateGene(gene,species);
    if(!loc){ noGeneFound("stV","vGene"); return; }
    const a=Math.max(0,loc.start-8000), b=loc.end+8000;
    let tx=await gencodeTx(gene,species,loc.chrom,a,b);
    if(!tx.length) tx=await refseqTx(gene,species,loc.chrom,a,b);
    if(!tx.length){ say("stV",F().noCoding,true); return; }
    gene=canonSymbol(tx,gene);
    clearNear("vGene");
    const m=buildExonModel(tx), ref=m.ref;
    const j=await jget("/getData/sequence",{genome:species,chrom:loc.chrom,start:a,end:b});
    const dna=String(j.dna||"").toUpperCase();
    const T=splice(ref,dna,a);
    const V=verifyPair(T,F,R,dna);
    say("stV","");
    /* The outcome is STORED whether it succeeded or failed, and rendered from
       that store - the error included. Keeping only successes there left the
       previous result in S.verify, and applyLang re-renders every tab that
       holds one, so switching language after a failed check painted a stale
       success over the error message. Found by tools/e2e-verify.mjs. */
    S.verify={gene,species,ref:ref.name,nExons:T.blocks.length,mlen:T.mrna.length,F,R,V};
    renderVerify();
  }catch(e){ say("stV",F().net+" ("+e.message+")",true); }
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
      <div>${Vs.nExons} ${fr?"exons":"exons"} · ${fr?"ARNm":"mRNA"} <b>${Vs.mlen.toLocaleString("en-US")} nt</b></div>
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
            :`<span class="chip c-warn">${fr?"amplicon à cheval":"amplicon spans"}</span>`)}</div>
      <div><span data-tipkey="q.gdna" tabindex="0">${fr?"Produit sur ADN génomique":"Product on gDNA"}</span> <b>${
          p.gBlock?(fr?"aucun":"none"):(p.gSize>5000?"> 5 kb":p.gSize+" "+bp())}</b> ${gChip(p,fr)}</div>
      <div>ΔTm <b>${dTm.toFixed(1)} °C</b> ${dTm>1.5?`<span class="chip c-warn">${fr?"écart supérieur à 1,5 °C":"over 1.5 °C apart"}</span>`:""}</div>
      ${p.dimer?`<div><span class="chip c-fail">${fr?"dimère en 3′ entre les deux amorces":"3′ dimer between the two primers"}</span></div>`:""}
    </div>
    <div class="note"><b>${fr?"Ce que cette vérification ne fait pas.":"What this check does not do."}</b> ${fr
      ?`Elle ne regarde que ${Vs.gene} : elle ne dit rien d'un appariement ailleurs dans le génome ou sur un autre transcrit. Aucun navigateur ne peut poser cette question — le CGI d'UCSC refuse les requêtes venues d'un autre site. Les deux liens ci-dessous la posent pour vous, amorces déjà remplies. Elle ne vérifie pas non plus que l'amplicon tombe en aval de votre coupure : c'est le formulaire du haut qui s'en occupe, sgRNA à l'appui.`
      :`It looks only at ${Vs.gene}: it says nothing about annealing elsewhere in the genome or on another transcript. No browser can ask that question — UCSC's CGI refuses cross-site requests. The two links below ask it for you, primers already filled in. It also does not check that the amplicon falls downstream of your cut: the form above does that, given an sgRNA.`}</div>
    <div class="row" style="margin-top:4px">
      <a class="btn ghost" target="_blank" rel="noopener" href="${pcrLink(Vs.species,Vs.F,Vs.R,"genome")}">${fr?"In-Silico PCR — génome entier":"In-Silico PCR — whole genome"}</a>
      ${Vs.species==="hg38"?`<a class="btn ghost" target="_blank" rel="noopener" href="${pcrLink(Vs.species,Vs.F,Vs.R,"hg38KgSeqV50")}">${fr?"In-Silico PCR — transcrits GENCODE":"In-Silico PCR — GENCODE transcripts"}</a>`:""}
      <a class="btn ghost" target="_blank" rel="noopener" href="https://www.ncbi.nlm.nih.gov/tools/primer-blast/">${fr?"Primer-BLAST (à remplir à la main)":"Primer-BLAST (fill in by hand)"}</a>
    </div>`;
}
