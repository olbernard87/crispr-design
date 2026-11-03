import {RC} from "./seq.js";
export function bestExon(rows){
  return rows.filter(e=>e.score>0).sort((a,b)=>b.score-a.score||b.cl-a.cl)[0]||null;
}

function parseExons(t){
  const ss=String(t.exonStarts).split(",").filter(x=>x!=="").map(Number);
  const ee=String(t.exonEnds).split(",").filter(x=>x!=="").map(Number);
  return ss.map((s,i)=>({start:s,end:ee[i]}));
}

function codingLen(ex,cdsStart,cdsEnd){
  const a=Math.max(ex.start,cdsStart), b=Math.min(ex.end,cdsEnd);
  return Math.max(0,b-a);
}

/* Preference for where in the CDS to cut.
 *
 * The shape is evidence-based, the numbers are not. Smits et al. 2019 (Nat
 * Methods) found residual protein in about a third of verified frameshift
 * knockouts, by two mechanisms: translation reinitiation at a downstream ATG,
 * which punishes cutting too close to the 5' end, and skipping of the edited
 * exon. Lkhagvadorj et al. 2026 showed exon-1 frameshifts in Fgf10 failing to
 * give a null for exactly the reinitiation reason. The C-terminal penalty is
 * the mirror case: a truncation late in the CDS keeps most of its domains.
 *
 * The old version was a five-step staircase, so an exon at 0.149 scored 0.6
 * and one at 0.151 scored 1.0 with nothing biological in between - rounding
 * decided the order. Same intent, now continuous: flat optimum across the
 * middle, smooth cosine shoulders into the penalised ends. No publication
 * gives these breakpoints, and the interface says so.
 */
/* The flat optimum, as PERCENTAGES, because the Method page and a tooltip
   state it in prose and nothing tied the sentence to this line. It said
   "between 15 % and 55 % of the CDS" while the shoulder top here has been
   0.17 - a two-point drift that survived because tools/prose.mjs's percent
   rule never once fired (the % sat inside a group closed by \b, and % is not
   a word character). */
export const POS_FLAT=[17,55];

function posTerm(p){
  const LO0=0.04, LO1=POS_FLAT[0]/100, HI1=POS_FLAT[1]/100, HI0=0.72;  // shoulder feet and tops
  if(p<=LO0||p>=HI0) return 0;
  if(p>=LO1&&p<=HI1) return 1;
  const ramp=x=>0.5*(1-Math.cos(Math.PI*x));          // smoothstep-ish, C1 at both ends
  return p<LO1 ? ramp((p-LO0)/(LO1-LO0))
               : ramp((HI0-p)/(HI0-HI1));
}


/* The NMD-escape window on the penultimate exon. The last exon always escapes
   nonsense-mediated decay; the penultimate one escapes only when its coding
   part is shorter than this. Named because the Method page states the figure
   in prose, in both languages, and nothing tied the sentence to the line. */
/* Two catalogues, measured with this tool through the UCSC REST API on
   hg38, the day below.
   The Method page used to say RefSeq Curated is "conservative, it understates
   diversity" and GENCODE "inclusive, it overstates it", illustrated with one
   gene. The generalisation is wrong, and measuring a second gene is all it
   takes to see it: for CFTR this site reads 21 protein-coding transcripts in
   GENCODE against 1 in RefSeq Curated, and for BRCA1 368 in RefSeq Curated
   against 44 in GENCODE - NCBI has deposited hundreds of NM_0014... variants
   for that gene. Which catalogue is the fuller one depends on the gene, which
   is a more useful thing to tell a reader than a rule that holds for the
   example it was written from.
   Counts are of PROTEIN-CODING transcripts carrying the gene's own symbol,
   which is what the site filters a track down to - not of everything in the
   window. Both figures reproduced on a second pass.
   The junction is the same measurement for exon NUMBERING: on TP53 one
   junction, identical to the base, is exon 6-7 of NM_000546.6 (11 exons) and
   exon 2-3 of NM_001126116.2 (8 exons). That is what makes a vendor's exon
   number unusable without a coordinate.
   Here rather than in js/core/tips.js because the Method page states the
   numbers and js/tabs/qpcr.js states the junction: one home, two readers. */
export const CATALOGUE={
  wideGene:"CFTR",  wideGencode:21, wideRefseq:1,
  deepGene:"BRCA1", deepRefseq:368, deepGencode:44,
  jGene:"TP53",
  jCanon:"NM_000546.6",      jCanonLo:6, jCanonHi:7,  jCanonExons:11,
  jOther:"NM_001126116.2",   jOtherLo:2, jOtherHi:3,  jOtherExons:8,
  genome:"hg38", on:"2026-10-23"
};

export const NMD_PENULT_NT=50;

/* How much genomic flank is fetched on each side of the target exon, so the
   scan sees PAMs that sit just outside it. js/flow.js used a local pad=50 and
   js/ui/map.js stated "50 bp either side" in prose, in both languages, with
   nothing connecting the three. */
export const EXON_PAD=50;

/* How far either side of a gene the genomic window is fetched, so a scan
   sees what sits just outside the locus. Written out as 8000 in seven files
   and as 3000 in an eighth, with nothing saying whether that eighth was a
   decision or a typo - which is exactly the question a named constant
   answers. LOCUS_PAD is the default; the Sanger tab keeps its own, smaller
   one, now named and visible beside it. */
/* The assembly a reader is most likely to pick by mistake on the CRISPOR
   page, per genome. CRISPOR's genome list carries the previous release of
   each organism immediately beside the current one, and it remembers the
   last assembly used rather than the one this design was built on. The
   warning that tells the reader to check it named hg19 and hg38 whatever
   the species was, so a mouse or rat design was warned against a human
   assembly it could not have produced - and said nothing about mm10 or
   rn6, which are the two a mouse or rat design can actually land on. */
export const PRIOR_ASM={hg38:"hg19",mm39:"mm10",rn7:"rn6"};

export const LOCUS_PAD=8000;
/* The Sanger tab fetches a narrower window on purpose: it places two primers
   around ONE cut, so it never needs the far ends of the gene, and a smaller
   window is a smaller download on every run. Named rather than left as a
   bare 3000, which read as a typo against the seven 8000s. */
export const SANGER_PAD=3000;

export function buildExonModel(tx){
  // reference transcript = longest CDS
  const withLen=tx.map(t=>{
    const ex=parseExons(t);
    const cl=ex.reduce((a,e)=>a+codingLen(e,t.cdsStart,t.cdsEnd),0);
    return {t,ex,cl};
  }).sort((a,b)=>b.cl-a.cl);
  // Reference transcript, in descending order of authority:
  //   MANE Select       — RefSeq and Ensembl agreed on it (human only)
  //   Ensembl_canonical — GENCODE's representative, for mouse
  //   RefSeq Select     — the RefSeq representative, hg38 and mm39
  //   longest CDS       — last resort, and the only option on rn7
  // This is not cosmetic: the reference transcript fixes exon numbering and
  // every c. coordinate the site reports. Falling through to "longest CDS"
  // picks isoforms no database considers canonical, which also silently
  // disables the UniProt domain weighting when the lengths disagree.
  const pick=withLen.find(o=>o.t.mane) ? {o:withLen.find(o=>o.t.mane),how:"mane"}
           : withLen.find(o=>o.t.canon) ? {o:withLen.find(o=>o.t.canon),how:"canon"}
           : {o:withLen[0],how:"longest"};
  const ref=pick.o;
  const minus=ref.t.strand==="-";
  const ordered=ref.ex.slice().sort((a,b)=>minus?b.start-a.start:a.start-b.start);
  const totalCds=ref.cl;
  let cum=0;
  const rows=ordered.map((e,i)=>{
    const cl=codingLen(e,ref.t.cdsStart,ref.t.cdsEnd);
    const before=cum; cum+=cl;   // CDS offset, needed to map amino acids onto exons
    const nTx=withLen.filter(o=>o.ex.some(x=>{
      const ov=Math.min(x.end,e.end)-Math.max(x.start,e.start);
      return ov>0 && ov>=0.5*(e.end-e.start);
    })).length;
    const frac=nTx/withLen.length;
    const isLast=i===ordered.length-1;
    const isPenult=i===ordered.length-2;
    const pos=totalCds? (before+cl/2)/totalCds : 0;
    const len=e.end-e.start;
    const mod3=cl>0 ? (cl%3!==0) : (len%3!==0);
    /* The distance that decides NMD escape runs from the premature stop to
       the LAST exon-exon junction, and for a stop inside the penultimate exon
       that is everything downstream of it IN that exon - 3' UTR included.
       This test used the exon's CODING length, which is the same number only
       when the exon is coding all the way to its junction. Give the
       penultimate exon 30 nt of CDS followed by 200 nt of 3' UTR, as happens
       whenever the normal stop sits there, and the real span is 230 nt: well
       outside the window, yet the exon was flagged as escaping and scored to
       zero. The error threw away a usable exon rather than recommending a bad
       one, which is why nothing complained.
       Measured in transcript orientation from the first coding base of the
       exon to its downstream junction, so a fully coding exon keeps exactly
       the span it had. The 5' UTR is excluded: it cannot enlarge the
       targetable region.
       What a short span supports is the WHOLE-EXON exclusion - every stop the
       exon can produce lies inside the escape window. A long span only means
       that blanket exclusion is unsupported; individual guides cutting close
       to the junction can still escape, which is a per-guide question this
       flag does not answer. */
    const escSpan = cl>0
      ? (minus ? Math.min(e.end,ref.t.cdsEnd)-e.start
               : e.end-Math.max(e.start,ref.t.cdsStart))
      : 0;
    const nmdRisk=isLast || (isPenult && cl>0 && escSpan<NMD_PENULT_NT);
    let sc=0.5*frac + 0.3*(mod3?1:0) + 0.2*posTerm(pos);
    if(nmdRisk) sc=0;
    if(cl===0) sc=0;
    return {n:i+1,start:e.start,end:e.end,len,cl,escSpan,nTx,nTot:withLen.length,frac,pos,mod3,isLast,nmdRisk,
            cdsBefore:before,score:sc,base:sc,dom:[],afterAll:false};
  });
  return {ref:ref.t,rows,all:withLen,totalCds,refHow:pick.how};
}

/* How the reference transcript was chosen, in words. It was declared here,
   called by NOTHING, and spelled out again in three places - the exon table,
   the Prime editing header and the Excel sheet. The sheet was the worst of
   the three: it wrote the raw code, so a workbook said "canon" where the
   screen said "canonique". The three values come from the pick at :71-73 and
   are the only ones that exist. */
export function refHowLabel(how,fr){
  return how==="mane"    ? "MANE Select"
       : how==="canon"   ? (fr?"canonique":"canonical")
       : (fr?"plus long CDS":"longest CDS");
}

export function buildCds(ref,rows,dna,winA){
  let seq="",map=[];
  const minus=ref.strand==="-";
  rows.forEach(e=>{
    if(e.cl<=0) return;
    const a=Math.max(e.start,ref.cdsStart), b=Math.min(e.end,ref.cdsEnd);
    const idx=[];
    for(let g=a;g<b;g++) idx.push(g);
    if(minus) idx.reverse();
    idx.forEach(g=>{
      const ch=dna[g-winA];
      if(ch==null) return;
      /* RC(), not a fourth inlined complement map. This copy had no N entry,
         so an N in the reference reached "N" through the ||"N" default by
         luck rather than by rule - and a map that forgets a base is how a
         complement silently becomes wrong. */
      seq+= minus ? RC(ch) : ch;
      map.push({g,exon:e.n});
    });
  });
  return {seq,map,minus};
}
