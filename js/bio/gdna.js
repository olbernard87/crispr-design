/* Whether residual genomic DNA would be amplified by a candidate primer pair,
 * and what to tell the user about it.
 *
 * This lives at the bio layer, below io/, because FOUR consumers need the same
 * answer and one of them cannot reach js/tabs/: js/io/project.js is imported by
 * js/io/scope.js, which js/tabs/qpcr.js imports, so an upward import would
 * close a cycle that tools/audit.js exists to catch. Before this module the
 * verdict existed in three places - HTML in the chip, text in the per-tab
 * sheet, and four hand-written branches in the project workbook - and they had
 * drifted: the workbook labelled the most dangerous pair type, a genomic
 * product the same length as the cDNA, with the single word "none", dropping
 * the mandatory DNase and no-RT instruction. A fourth consumer, the decision to
 * set a pair aside, keyed on a different field again and could file a pair
 * under "genomic DNA would amplify" while the screen showed, in green, that it
 * could not.
 *
 * So the decision is made ONCE, as a key, and the words, the colour, the short
 * label and the alarm all derive from it. A new consumer reads the key.
 */
import {primerTm} from "./primers.js";
import {RC} from "./seq.js";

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

/* A junction counts as sitting under a primer when enough of the primer lies on
 * the UPSTREAM exon to make it junction-specific on cDNA - a primer with only a
 * base or two there is really a primer of the downstream exon, and would
 * amplify unspliced pre-mRNA just as happily. There is no matching floor on the
 * 3' side, and the old symmetric >=6 was a defect: an arm of 4 or 5 nt is the
 * textbook, maximally gDNA-resistant geometry, and requiring 6 dropped it from
 * the span detection entirely, after which the pair was reported as "both
 * primers sit inside one exon" - false - and given the worst verdict available.
 * A test asserting the old symmetry pinned the defect; it now pins the
 * asymmetry. */
export const ARM_5P_MIN=6;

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

/* The two genomic-product sizes that decide the verdict, named because the
   RT-qPCR tooltip states both in both languages and nothing kept the four
   sentences in step with these two lines. They are not cosmetic: they are what
   tells the user a DNase step is ADVISABLE rather than MANDATORY, which is a
   decision taken at the bench.
     at or above G_TOO_LONG, qPCR cycling cannot make the product at all;
     at or above G_POSSIBLE, amplification becomes possible and a DNase step
     is advisable; below it, genomic DNA amplifies like cDNA and DNase is
     mandatory.
   SAME_SIZE_SLACK is the window within which a genomic product is
   indistinguishable from the cDNA one by size alone. */
export const G_TOO_LONG=2000, G_POSSIBLE=700, SAME_SIZE_SLACK=20;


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

/* nM: the primer concentration the reader chose, threaded in rather than
   read from state - js/bio reaches nobody. Omitted, primerTm uses its own
   default, which is what every caller did before the control existed. */
export function gdnaCall(junc,fs,fEnd,rs,re,amp,mr,nM){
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
  /* The junction NAMED must be the junction MEASURED. It used to be the forward
     primer's unconditionally, while arm3/run3/tmRun came from `gov`, whichever
     primer has the shorter run - so when the two primers straddle DIFFERENT
     junctions the screen read "junction 2-3, 8 nt 3' match" with the 8 belonging
     to the reverse primer at junction 3-4, and both Excel writers inherited the
     mismatch. */
  const span=[sf,sr].filter(Boolean);
  /* WHICH primer governs. It used to be the one with the shorter run, and the
     Tm was then measured for that one alone - which contradicts the two rules
     stated below it: that the pair is judged on whichever primer fails first,
     and that the threshold applies to the measured run because the run is what
     a polymerase sees. Run LENGTH is a proxy for stability, and the Tm
     override exists precisely because the proxy fails: a short GC-rich run
     can prime where a longer AT-rich one cannot.
     Reported case: a 10 nt forward run at 53.4 C beside an 11 nt reverse run
     at 2.8 C. The shorter run won the selection, its Tm cleared the override,
     and the pair was announced as priming on genomic DNA - inheriting the
     STRONGER verdict from the weaker-looking primer while the reverse primer,
     which cannot prime at all, was never measured.
     So each primer is now measured and classified on its own, and the pair
     takes the LESS permissive of the two. The governing record keeps its own
     J, arm3, run3 and tmRun together: taking independent minima across the
     two primers is what once made the screen read "junction 2-3" beside a run
     belonging to the other primer. */
  for(const x of span){
    x.runSeq = mr ? (x===sf ? mr.slice(fEnd-x.run3+1,fEnd+1)
                            : RC(mr.slice(rs,rs+x.run3))) : "";
    x.tmRun = (x.runSeq.length===x.run3&&!/N/.test(x.runSeq))
                ? primerTm(x.runSeq,nM) : null;
    /* Least permissive first: a primer that cannot prime kills the product,
       whatever the other one does. */
    x.tm  = x.tmRun!==null&&x.tmRun>TA_QPCR-TM_MARGIN;
    x.rank = x.tm ? 2 : (x.run3<=ARM_BLOCK ? 0 : (x.run3<ARM_PRIMES ? 1 : 2));
  }
  const gov=span.length?span.reduce((a,b)=>b.rank<a.rank?b:a):null;
  const J=(gov&&gov.J)||jin;
  if(!J) return null;
  /* Every reported measurement belongs to the governing primer, so the arm,
     the run, the Tm and the junction all describe the same oligo. */
  const arm3=gov?gov.arm3:null;
  const run3=gov?gov.run3:null;
  const tmRun=gov?gov.tmRun:null;
  /* A GC-rich short run can be as stable as a long one, so stability overrides
     the length bands - never the reverse. */
  const gTm=tmRun!==null&&tmRun>TA_QPCR-TM_MARGIN;
  const gBlock=run3!==null&&run3<=ARM_BLOCK&&!gTm;
  /* `!gBlock` used to be a third conjunct here. It can never be false beside
     `run3>ARM_BLOCK`, since gBlock requires run3<=ARM_BLOCK - so it read as a
     guard against a case the arithmetic already excludes, and invited the
     reader to look for the case. The two verdicts stay mutually exclusive;
     tools/test.mjs asserts it over the whole run3 range. */
  const gPartial=run3!==null&&run3>ARM_BLOCK&&run3<ARM_PRIMES&&!gTm;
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

/* ONE decision. The order matters and is the physics: no product at all beats
 * everything; a product too long to amplify under qPCR cycling is harmless
 * however well the primer primes; only then does priming efficiency decide.
 *
 * Putting the stability override before the size test is what let a pair with
 * a 9 kb genomic product be announced as needing a mandatory DNase, and let the
 * set-aside list accept a pair the screen called safe. */
export function gVerdict(p){
  if(p.gBlock) return "blocked";
  if(p.gSize>=G_TOO_LONG) return "too-long";
  if(p.gTm&&p.run3<ARM_PRIMES) return "primes-short";
  if(p.gPartial) return "partial";
  if(p.gSize<=p.amp+SAME_SIZE_SLACK) return "same-size";
  if(p.gSize>=G_POSSIBLE) return "possible";
  return "amplifiable";
}

/* A pair is set aside when a genomic product of amplifiable size would form.
 * Exactly the complement of the two reassuring keys, so the list and the
 * verdict cannot disagree. */
const SAFE=["blocked","too-long"];
export const badGdna=p=>SAFE.indexOf(gVerdict(p))<0;

const G_CLASS={blocked:"c-pass","too-long":"c-pass","primes-short":"c-fail",
               partial:"c-warn","same-size":"c-fail",possible:"c-warn",
               amplifiable:"c-fail"};
export const gClass=p=>G_CLASS[gVerdict(p)];

/* The short label the project workbook carries, where a sentence will not fit.
 * It names the same seven outcomes, so a reader can map one document onto the
 * other. */
const G_SHORT={blocked:["bloquée","blocked"],"too-long":["par la taille","by size"],
  "primes-short":["amorce malgré un appariement court","primes despite a short match"],
  partial:["partielle","partial"],"same-size":["même taille que l’ADNc","same length as the cDNA"],
  possible:["amplification possible","amplification possible"],
  amplifiable:["amplifiable","amplifiable"]};
export const gShort=(p,fr)=>G_SHORT[gVerdict(p)][fr?0:1];

export function gWords(p,fr){
  switch(gVerdict(p)){
    case "blocked": return fr
      ?`ADN génomique non amplifié — ${p.run3} nt appariés en 3′, trop peu pour amorcer`
      :`genomic DNA not amplified — ${p.run3} nt matched at the 3′ end, too few to prime`;
    case "too-long": return fr
      ?"trop long pour être amplifié en qPCR":"too long to amplify under qPCR cycling";
    case "primes-short": return fr
      ?`amorce malgré un appariement court — Tm ${p.tmRun.toFixed(0)} °C à ${TA_QPCR} °C : DNase et contrôle sans RT obligatoires`
      :`primes despite a short match — Tm ${p.tmRun.toFixed(0)} °C at ${TA_QPCR} °C: DNase and a no-RT control are mandatory`;
    case "partial": return fr
      ?`discrimination partielle — ${p.run3} nt appariés en 3′, contrôle sans RT indispensable`
      :`partial discrimination — ${p.run3} nt matched at the 3′ end, a no-RT control is indispensable`;
    case "same-size": return fr
      ?"même taille que l’ADNc — indiscernable : DNase et contrôle sans RT obligatoires"
      :"same length as the cDNA — indistinguishable: DNase and a no-RT control are mandatory";
    case "possible": return fr?"amplification possible":"amplification possible";
    default: return fr?"amplifiable — DNase obligatoire":"amplifiable — DNase required";
  }
}
