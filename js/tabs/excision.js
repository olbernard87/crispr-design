import {primerNmNow} from "../ui/primer-conc.js";
import {LOCUS_PAD, bestExon, buildExonModel} from "../bio/model.js";
import {clearNear, noGeneFound} from "../ui/genes.js";
import {NUC, dedupeSites, gates, scanPAM} from "../bio/nucleases.js";
import {dimerRisk, endPenalty, hairpinUnchecked, primerStats} from "../bio/primers.js";
import {RC} from "../bio/seq.js";
import {$, needGene, say} from "../core/dom.js";
import {F, L, bp, coord} from "../core/i18n.js";
import {S} from "../core/state.js";
import {xlRow} from "../io/export.js";
import {canonSymbol, gencodeTx, jget, locateGene, refseqTx} from "../data/ucsc.js";

/* Both cuts sit at least 30 bp outside their exon edge (upHi = start-30,
   dnLo = end+30), so the smallest deletion this tab can ever propose is
   exonLen+60. Exported so the window below can be shown never to exclude it. */
/* The two fixed geometry rules, named once. Both were written out as digits
   in the notes that explain them, so a change to either left the explanation
   quietly wrong. */
export const EXON_CLEAR=30;     // nt a cut must stay outside the exon edge
export const INTRON_KEEP=80;    // nt of each intron left intact so it still splices
export const PAIR_SEP=25;       // nt two retained pairs must differ by on one cut

export const minPossibleDel = exonLen => exonLen+2*EXON_CLEAR;

/* The shortest flanking intron that can carry a cut at all.
   A cut has to stay INTRON_KEEP nt clear of the far splice site and
   EXON_CLEAR nt clear of the exon it brackets. That is the whole rule: the
   two clearances have to leave one position between them for the bond.
   It used to add the protospacer and its PAM on top, on the reasoning that
   they "have to fit in what is left between the two" - and they do not. The
   clearances constrain the CUT, which is what scanPAM filters on; the
   protospacer binds across whatever is beside it, intact sequence included,
   and binding there consumes no deletion clearance. Found by an outside
   review, and reproduced against the real scanner: with INTRON_KEEP 80 and
   EXON_CLEAR 30, a 120 nt intron accepts a cut at 187 in the window
   [180,191) that collect() hands scanPAM, while this function was declaring
   133 nt the minimum and the diagnostic was calling that intron too short.
   It does not cost a guide - the scanner is the thing that finds them - but
   it corrupts the explanation of a failure and the list of other exons with
   room, which is the part a reader acts on.
   So the answer no longer depends on the nuclease, and the parameter is gone
   rather than left to suggest that it does. The protospacer still has to lie
   within the sequence collect() slices, which is the cut window widened by
   CUT_MARGIN on each side; that margin covers every nuclease in the
   catalogue and the suite asserts it.
   Named because the page has to be able to SAY it. Measured on TP53 through
   the live UCSC API: intron 5 is 81 nt, so exon 5 - the exon this site
   recommends for single-guide work on TP53 - cannot be excised by two cuts
   at all. The page answered that with "the introns may be too short or too
   repetitive" while holding the measurement, which is a guess printed over
   a number. */
export const CUT_MARGIN=30;     // nt collect() looks beyond the cut window
export const minFlankIntron = () => INTRON_KEEP+EXON_CLEAR;

/* Deletion window. The lower bound is about resolving two bands on a gel,
   the upper bound about amplifying without a long-range polymerase: bench
   convenience, not biology. The old rule was a flat 150-900 bp, which made
   every exon longer than 840 bp silently impossible. */
/* The default upper bound, named so the notes that mention it read the same
   constant the window is built from. 900 bp is bench convenience: two bands
   resolvable on a gel, amplifiable without a long-range polymerase. */
export const DEL_MAX_BASE=900;  // default upper bound
export const DEL_MIN=150;       // lower bound: two bands resolvable on a gel
export const DEL_HEADROOM=260;  // room left above a long exon's smallest deletion
export const delWindow = exonLen => ({min:DEL_MIN, max:Math.max(DEL_MAX_BASE, exonLen+DEL_HEADROOM)});

/* Pair up pre-computed forward and reverse candidates and keep the best.
 *
 * dimer3 is string work, so it runs only on a candidate that would actually
 * win, which is the one reordering that could have changed the answer: the
 * result is still the lowest-scoring pair that passes dimer3, because a
 * candidate is accepted only when it beats the current best AND passes.
 * Exported so that equivalence can be tested against a brute-force reference
 * rather than argued for in a comment.
 */
export function bestPair(F,R,{wtMin,wtMax,wtAim}){
  let best=null;
  for(const {P:P1,st} of F) for(const {P:P2,e2} of R){
    if(Math.abs(P1.tm-P2.tm)>2) continue;
    const wt=e2-st+1;
    if(wt<wtMin||wt>wtMax) continue;
    /* 3'-end quality, the same terms the RT-qPCR picker scores: a missing GC
       clamp, a >=4 nt homopolymer and a GC-heavy last five bases are what
       makes a primer misprime, and none of it was being weighed here. */
    const ends=endPenalty(P1,P2);
    const sc=Math.abs(P1.tm-P2.tm)*3+Math.abs(wt-wtAim)/100+ends;
    if(best&&sc>=best.sc) continue;
    /* dimerRisk, not dimer3: the old test compared the two primers' last five
       bases only, so a 3' end pairing with the INTERIOR of the other primer -
       which is the dimer a polymerase extends - was invisible. Measured
       against primer3 on 4400 pairs, the old rule caught 2 of 106 hot pairs
       and this one catches 86. See js/bio/primers.js. */
    /* At the chosen concentration, not at the default. Every individual Tm
       on this page already uses primerNmNow(); the pair check did not, so a
       pair whose 3' duplex melts at 48 C at 1000 nM was screened at 250 nM,
       came out at 45 C, and passed a 47 C threshold it exceeds in the tube
       the reader is actually going to set up. Found by an outside review. */
    { const nM=primerNmNow();
      const d1=dimerRisk(P1.seq,P2.seq,nM), d2=dimerRisk(P2.seq,P1.seq,nM);
      if(d1.hot||d1.end||d2.hot||d2.end) continue; }
    best={F:P1,R:P2,wt,sc};
  }
  return best;
}

export async function designExcision(){
  const fr=S.lang==="fr";
  let gene=$("eGene").value.trim(), species=$("eSpecies").value, deliv=$("eDeliv").value;
  // Was (S.cfg&&S.cfg.nuc)||"wt": the Excision tab silently inherited the
  // nuclease chosen on the Design tab, a control the user cannot see from
  // here. It now has its own, and that key reaches gates() too - without it
  // gates fell back to SpCas9 and demanded a 5'-G from Cas12a crRNAs.
  const nucKey=$("eNuc").value, nz=NUC(nucKey);
  $("eOut").innerHTML="";
  /* Cleared before the run, so a failure cannot leave the previous result in
     state. applyLang re-renders every tab that holds one, so a language switch
     after a failed run used to paint the old success back over the error. */
  S.exc=null;
  if(!gene){ needGene("stE"); return; }
  $("goExc").disabled=true;
  try{
    say("stE",(fr)=>fr?"Analyse des exons…":"Analysing exons…");
    const loc=await locateGene(gene,species);
    if(!loc){ noGeneFound("stE","eGene"); return; }
    const a=Math.max(0,loc.start-LOCUS_PAD), b=loc.end+LOCUS_PAD;
    let tx=await gencodeTx(gene,species,loc.chrom,a,b);
    let src="GENCODE";
    if(!tx.length){ tx=await refseqTx(gene,species,loc.chrom,a,b); src="RefSeq Curated"; }
    if(!tx.length){ say("stE",(fr)=>F().noCoding,true); return; }
    gene=canonSymbol(tx,gene);
    /* Remembered only once the annotation has confirmed it, in the spelling
       the annotation uses - so the suggestion list never teaches a typo. */
    clearNear("eGene");
    const m=buildExonModel(tx);
    /* parseInt takes a prefix: "2.5", "2junk" and "2e0" all became exon 2,
       and "abc" became NaN, which fell through to the automatic choice and
       designed a different exon in silence. An empty field IS the automatic
       choice and stays one; a field with something wrong in it is a question
       the reader asked and deserves an answer. Found by an outside review. */
    const typed=$("eExon").value.trim();
    if(typed&&!/^\d+$/.test(typed)){
      say("stE",(fr)=>fr?`Numéro d'exon invalide : « ${typed} ». Indiquez un entier, ou laissez vide pour le choix automatique.`
                        :`Invalid exon number: “${typed}”. Give a whole number, or leave it empty for the automatic choice.`,true);
      return;
    }
    /* parseInt of 309 nines is Infinity, isFinite says no, and the automatic
       choice took over - so an absurd entry silently designed some other
       exon. The digits test above let it through: it only asked that they
       were digits. A number this field can act on is a SAFE integer inside
       the transcript. Found by an outside review. */
    const want=typed?parseInt(typed,10):NaN;
    if(typed&&!Number.isSafeInteger(want)){
      say("stE",(fr)=>fr?`Numéro d'exon hors limites : « ${typed} ».`
                        :`Exon number out of range: \u201c${typed}\u201d.`,true);
      return;
    }
    const target=Number.isSafeInteger(want)?m.rows.find(e=>e.n===want):bestExon(m.rows);
    if(!target){ say("stE",(fr)=>fr?`Exon ${want} introuvable dans ce transcrit.`:`Exon ${want} not found in this transcript.`,true); return; }
    $("eExon").value=target.n;

    const byPos=m.rows.slice().sort((x,y)=>x.start-y.start);
    const i=byPos.findIndex(e=>e.n===target.n);
    const prev=byPos[i-1], next=byPos[i+1];
    if(!prev||!next){
      say("stE","");
      $("eOut").innerHTML=`<div class="note warn">${fr
        ?`L'exon ${target.n} est le premier ou le dernier du transcrit : il n'a pas deux introns encadrants, l'excision par deux guides ne s'applique pas.`
        :`Exon ${target.n} is the first or last of the transcript: it lacks two flanking introns, so dual-guide excision does not apply.`}</div>`;
      return;
    }
    say("stE",(fr)=>fr?"Récupération des séquences introniques…":"Fetching intron sequences…");
    const winA=Math.max(0,target.start-1100), winB=target.end+1100;
    const j=await jget("/getData/sequence",{genome:species,chrom:loc.chrom,start:winA,end:winB});
    /* UCSC serves the sequence soft-masked - lower case where RepeatMasker
       called a repeat. The case is kept so a screening primer sitting inside
       an Alu can be refused: the intronic flanks this tab prospects are far
       richer in repeats than coding exons, so it matters more here than
       anywhere else on the site. */
    const soft=String(j.dna||"");
    const dna=soft.toUpperCase();

    // Leave at least 80 nt of each intron so the hybrid intron still splices.
    const upLo=Math.max(prev.end+INTRON_KEEP, target.start-280), upHi=target.start-EXON_CLEAR;
    const dnLo=target.end+EXON_CLEAR, dnHi=Math.min(next.start-INTRON_KEEP, target.end+280);
    const cfg={deliv,nuc:nucKey};
    const collect=(lo,hi)=>{
      const out=[];
      const s=Math.max(0,lo-winA-CUT_MARGIN), e=Math.min(dna.length,hi-winA+CUT_MARGIN);
      const sub=dna.slice(s,e);
      // lo..hi are inclusive here; scanPAM's window is half-open.
      let hits=scanPAM(sub,winA+s,lo,hi+1,nucKey);
      hits=dedupeSites(hits);
      hits.forEach(g=>{ gates(g,cfg); if(!g.fails.length) out.push(g); });
      return out;
    };
    const L=collect(upLo,upHi), R=collect(dnLo,dnHi);
    if(!L.length||!R.length){
      /* Two different reasons land here and they send the reader to two
         different places: the intron has no ROOM for a cut, which no choice
         of nuclease or delivery will change, or it has room and no PAM in it
         passes the gates, which another nuclease might. The page used to
         give one hedged sentence for both ("peut-etre trop courts ou trop
         repetitifs") while the measurement was in hand. */
      const need=minFlankIntron();
      const lenLo=target.start-prev.end, lenHi=next.start-target.end;
      /* And NOT "upstream"/"downstream": prev and next are the genomic
         neighbours, so on a minus-strand gene - TP53, and about half of all
         genes - "en amont" named the side downstream of the exon in the
         transcript. The neighbouring exon's number says which side without
         depending on the strand at all. */
      const side=(n,len,count)=>fr
        ? `côté exon ${n} : ${len} pb d'intron, ${count} guide${count>1?"s":""}`
        : `exon ${n} side: ${len} bp of intron, ${count} guide${count===1?"":"s"}`;
      const tooShort=lenLo<need||lenHi<need;
      /* Which exons of THIS transcript do have room on both sides. A reader
         told "not this one" with no second option has to try them one by
         one; the model is already in hand here. */
      const roomy=byPos.map((e,k)=>({n:e.n,
          lo:k>0?e.start-byPos[k-1].end:null,
          hi:k<byPos.length-1?byPos[k+1].start-e.end:null}))
        .filter(r=>r.lo!==null&&r.hi!==null&&r.lo>=need&&r.hi>=need)
        .map(r=>r.n).sort((a,b)=>a-b);
      /* "les exons 7, 10" is not French, and "exons 7, 10" is not English:
         a list of numbers read aloud needs its last joiner. */
      const list=a=>a.length<2?String(a[0]||"")
        :a.slice(0,-1).join(", ")+(fr?" et ":" and ")+a[a.length-1];
      const others=roomy.length
        ? (fr?` Dans ce transcrit, ${roomy.length>1?"les exons":"l'exon"} ${list(roomy)} ${roomy.length>1?"ont":"a"} la place des deux côtés.`
             :` In this transcript, exon${roomy.length>1?"s":""} ${list(roomy)} ${roomy.length>1?"have":"has"} room on both sides.`)
        : (fr?" Aucun exon de ce transcrit n'a la place des deux côtés : l'excision par deux guides ne convient pas à ce gène."
             :" No exon of this transcript has room on both sides: dual-guide excision does not suit this gene.");
      say("stE","");
      $("eOut").innerHTML=`<div class="note warn">${fr
        ?(tooShort
          ?`<b>L'exon ${target.n} ne peut pas être excisé par deux coupures.</b> ${side(prev.n,lenLo,L.length)}, ${side(next.n,lenHi,R.length)}. Il en faut au moins ${need} pb de chaque côté : ${INTRON_KEEP} pb laissées intactes pour que l'intron hybride s'épisse encore, et ${EXON_CLEAR} pb d'écart avec le bord de l'exon. Le protospacer, lui, peut déborder sur la séquence conservée — c'est la coupure qui doit tenir entre les deux marges, pas le guide.${others}`
          :`<b>Aucun guide utilisable d'un côté de l'exon ${target.n}.</b> ${side(prev.n,lenLo,L.length)}, ${side(next.n,lenHi,R.length)}. La place est suffisante — il faut ${need} pb et les deux introns l'ont — mais aucun PAM de cette nucléase n'y passe les critères éliminatoires. Une nucléase au PAM moins contraignant peut en trouver.${others}`)
        :(tooShort
          ?`<b>Exon ${target.n} cannot be excised by two cuts.</b> ${side(prev.n,lenLo,L.length)}, ${side(next.n,lenHi,R.length)}. At least ${need} bp are needed on each side: ${INTRON_KEEP} bp left intact so the hybrid intron still splices, and ${EXON_CLEAR} bp of clearance from the exon edge. The protospacer may run out over the sequence that stays - it is the cut that has to fit between the two margins, not the guide.${others}`
          :`<b>No usable guide on one side of exon ${target.n}.</b> ${side(prev.n,lenLo,L.length)}, ${side(next.n,lenHi,R.length)}. There is room — ${need} bp are needed and both introns have it — but no PAM for this nuclease passes the gates there. A nuclease with a looser PAM may find one.${others}`)}</div>`;
      return;
    }
    const {min:DEL_MIN,max:DEL_MAX}=delWindow(target.len);
    let rejSmall=0, rejBig=0;
    const pairs=[];
    for(const g1 of L) for(const g2 of R){
      const del=g2.cut-g1.cut;
      if(del<DEL_MIN){ rejSmall++; continue; }
      if(del>DEL_MAX){ rejBig++; continue; }
      // Each cut already leaves >=80 nt of its own intron, so the residual
      // hybrid intron is >=160 nt by construction. The old "if(hybrid<100)
      // continue" guard here could never fire.
      const hybrid=(g1.cut-prev.end)+(next.start-g2.cut);
      const pen=Math.abs(del-(target.len+200))/60
        + Math.abs(g1.gc-55)/12 + Math.abs(g2.gc-55)/12
        + (g1.needG?0.5:0)+(g2.needG?0.5:0);
      pairs.push({g1,g2,del,hybrid,pen});
    }
    if(!pairs.length){
      const why=fr
        ? `${L.length} guide(s) côté exon ${prev.n} × ${R.length} côté exon ${next.n} : ${rejSmall} combinaison(s) donnaient une délétion inférieure à ${DEL_MIN} pb, ${rejBig} une délétion supérieure à ${DEL_MAX} pb.`
        : `${L.length} guide(s) on the exon ${prev.n} side × ${R.length} on the exon ${next.n} side: ${rejSmall} combination(s) gave a deletion below ${DEL_MIN} bp, ${rejBig} a deletion above ${DEL_MAX} bp.`;
      say("stE","");
      $("eOut").innerHTML=`<div class="note warn">${fr
        ?`Aucune paire ne tombe dans la fenêtre de délétion retenue (${DEL_MIN}–${DEL_MAX} pb). ${why}`
        :`No pair falls inside the deletion window used here (${DEL_MIN}–${DEL_MAX} bp). ${why}`}</div>`;
      return;
    }
    pairs.sort((x,y)=>x.pen-y.pen);
    const picked=[];
    for(const p of pairs){
      // Either cut being distinct is enough: requiring both to differ starves
      // the list when valid intronic guides are scarce.
      if(picked.every(q=>Math.abs(q.g1.cut-p.g1.cut)>=PAIR_SEP||Math.abs(q.g2.cut-p.g2.cut)>=PAIR_SEP)) picked.push(p);
      if(picked.length===3) break;
    }
    // Screening PCR: one pair outside both cuts, so WT and deleted alleles
    // give two bands on the same gel.
    /* The WT amplicon has to be large enough to read on a gel and small
       enough for a routine polymerase, but it also has to be bigger than the
       deletion it brackets, or the deleted band disappears. Both bounds
       therefore follow the deletion instead of being fixed; for the common
       case (del <= 500) they are exactly the old 500-1400 / target 900. */
    const wtMin=500, wtMax=Math.max(1400,DEL_MAX+500);

    /* The forward and reverse candidates do not depend on each other, so
     * primerStats belongs outside the pairing, not inside its inner loop.
     * Evaluated in place it ran 3.4 million times per pair and took 16.4 s,
     * which froze the tab for about 50 s on three pairs - the cost of
     * dropping the old early break. Hoisted, it is 40 ms for the identical
     * answer, and the memo pays again because the three pairs' windows
     * overlap heavily.
     *
     * primerStats' own acceptable range governs here: there used to be a hard
     * 58-64 C window on a Tm that ran ~8 C hot, which excluded almost every
     * AT-rich flank once the nearest-neighbour set was corrected.
     */
    const memo=new Map();
    /* Keyed on the direction and the SOFT slice, not on the primer sequence:
       the verdict now depends on the mask as well as on the bases, and the
       mask slice read for a reverse primer is the same forward stretch as for
       a forward one - so a key without the direction would hand a reverse
       primer the forward primer's stats. */
    const stats=(key,s,m)=>{ let v=memo.get(key); if(v===undefined){ v=primerStats(s,primerNmNow(),m); memo.set(key,v); } return v; };
    const fwdAt=end=>{
      const out=[];
      for(let e=end;e>end-260;e--) for(let Ln=18;Ln<=26;Ln++){
        const st=e-Ln+1; if(st-winA<0) continue;
        const m=soft.slice(st-winA,e-winA+1);
        const P=stats("+"+m,dna.slice(st-winA,e-winA+1),m); if(P.ok) out.push({P,st});
      }
      return out;
    };
    const revAt=start=>{
      const out=[];
      for(let s2=start;s2<start+260;s2++) for(let L2=18;L2<=26;L2++){
        const e2=s2+L2-1; if(e2-winA>=dna.length) continue;
        const m=soft.slice(s2-winA,e2-winA+1);
        const P=stats("-"+m,RC(dna.slice(s2-winA,e2-winA+1)),m); if(P.ok) out.push({P,e2});
      }
      return out;
    };
    picked.forEach(p=>{
      const wtAim=Math.max(900,p.del+400);
      const best=bestPair(fwdAt(p.g1.cut-60),revAt(p.g2.cut+60),{wtMin,wtMax,wtAim});
      /* Was "if(best) break" on both loops, so the search stopped at the first
         forward primer that worked at all - the one closest to the cut,
         whatever its quality. Every position is now scored and the best kept,
         as in the RT-qPCR tab. */
      p.pcr=best?{F:best.F,R:best.R,wt:best.wt,mut:best.wt-p.del}:null;
    });
    S.exc={gene,species,src,chrom:loc.chrom,target,prev,next,picked,deliv,nTx:tx.length,
           nM:primerNmNow(),
           // Recorded here rather than recomputed in export.js, which
           // excision.js already imports from - the other direction is a cycle.
           pcrShared:!!sharedPcr(picked),
           nuc:nucKey,nucLabel:nz.label,spacerLen:nz.spacer,
           delMin:DEL_MIN,delMax:DEL_MAX,nPairs:pairs.length,nUp:L.length,nDn:R.length};
    say("stE","");
    renderExcision();
  }catch(e){ say("stE",(fr)=>F().net+" ("+e.message+")",true); }
  finally{ $("goExc").disabled=false; }
}

/* The screening primers are searched per pair, but the windows overlap
 * heavily, so the same best pair usually wins for all three - on HPRT1 exon 3
 * all three came back identical, and printing the same two sequences three
 * times invites ordering them three times. Shared only when every pair has
 * one and they are all the same primer pair; pairs whose cuts are far apart
 * do get different primers, and those must stay with their pair.
 */
export function sharedPcr(picked){
  if(!picked.length||!picked.every(p=>p.pcr)) return null;
  /* The WT product is part of the key, not only the two oligos.
     It used to compare F.seq+"|"+R.seq alone and then hand back the FIRST
     pair's pcr, while the panel below states its wt as "the wild-type band
     is common to all". Equal oligos do not establish equal products: the
     same sequence can occur more than once in the searched window, and two
     pairs whose primer-search windows differ then select different
     occurrences and compute different wt. Found by an outside review.
     When they do differ the panel is simply not shown and each pair prints
     its own table with its own number, which is the honest answer - plus the
     note below, because identical oligos giving two product sizes is itself
     something the reader has to know before trusting one band. */
  const k=p=>p.pcr.F.seq+"|"+p.pcr.R.seq+"|"+p.pcr.wt;
  return picked.every(p=>k(p)===k(picked[0])) ? picked[0].pcr : null;
}

/* Identical oligos, different predicted wild-type product: the primer
   sequence is not unique in the window, so the single-band reading the
   screening PCR rests on is unsafe for reasons no Tm or GC check can see. */
export function repeatedPcrSite(picked){
  const withPcr=(picked||[]).filter(p=>p.pcr);
  if(withPcr.length<2) return false;
  const oligos=p=>p.pcr.F.seq+"|"+p.pcr.R.seq;
  return withPcr.some(p=>oligos(p)===oligos(withPcr[0]))
      && new Set(withPcr.filter(p=>oligos(p)===oligos(withPcr[0])).map(p=>p.pcr.wt)).size>1;
}

export function renderExcision(){
  const E=S.exc; if(!E) return;
  const fr=S.lang==="fr";
  const t=E.target;
  const inFrame=t.cl>0&&!t.mod3;
  const shared=sharedPcr(E.picked);
  const repeated=repeatedPcrSite(E.picked);
  const pcrTable=pcr=>`<div class="well" style="margin-top:10px"><table>
    <thead><tr><th></th><th>${fr?"Amorce de criblage 5′→3′":"Screening primer 5′→3′"}</th><th class="num-c">Tm °C</th><th class="num-c">GC %</th></tr></thead>
    <tbody>
      <tr><td><b>FORWARD</b></td><td class="seq" style="white-space:normal">${pcr.F.seq}</td><td class="num-c">${pcr.F.tm.toFixed(1)}</td><td class="num-c">${pcr.F.gc.toFixed(0)}</td></tr>
      <tr><td><b>REVERSE</b></td><td class="seq" style="white-space:normal">${pcr.R.seq}</td><td class="num-c">${pcr.R.tm.toFixed(1)}</td><td class="num-c">${pcr.R.gc.toFixed(0)}</td></tr>
    </tbody></table></div>`;
  const blocks=E.picked.map((p,i)=>{
    const g=(lab,x)=>`<tr><td><b>${lab}</b></td>
      <td class="seq">${x.needG?'<span style="color:var(--warn)">g</span>':''}${x.spacer}</td>
      <td class="seq pam">${x.pam}</td><td class="seq">${x.strand}</td>
      <td class="num-c">${x.gc.toFixed(0)}</td>
      <td class="seq">${E.chrom}:${coord(x.cut+1)}</td></tr>`;
    return `<div class="panel" style="margin-top:14px;background:var(--bg)">
      <h3 style="font-size:14px;margin-bottom:9px">${fr?`Paire n° ${i+1}`:`Pair #${i+1}`} ${i===0?'<span class="chip c-pass">'+(fr?"recommandée":"recommended")+'</span>':''}</h3>
      <div class="well" style="margin-top:0"><table>
        <thead><tr><th></th><th>Spacer ${E.spacerLen} nt</th><th>PAM</th><th>${fr?"brin":"strand"}</th><th class="num-c">GC %</th><th>${fr?"coupure":"cut"}</th></tr></thead>
        <!-- The two rows used to read AMONT / AVAL, which named the genomic
             side while claiming a transcript direction: on a minus-strand
             gene - TP53, and about half of all genes - the labels were
             swapped, and the reader ordering two oligos had no way to see
             it. p.g1 sits beside the lower-coordinate neighbour and p.g2
             beside the higher one, so naming those two exons says which cut
             is which on either strand. -->
        <tbody>${g(fr?`CÔTÉ EXON ${E.prev.n}`:`EXON ${E.prev.n} SIDE`,p.g1)}${g(fr?`CÔTÉ EXON ${E.next.n}`:`EXON ${E.next.n} SIDE`,p.g2)}</tbody></table></div>
      <div class="kv" style="margin-top:10px">
        <div>${fr?"Délétion":"Deletion"} <b>${p.del} ${bp()}</b></div>
        <div>${fr?"Intron résiduel":"Residual intron"} <b>${p.hybrid} ${bp()}</b></div>
        ${p.pcr?`<div>${fr?"PCR de criblage":"Screening PCR"} <b>${p.pcr.wt} ${bp()}</b> ${fr?"sauvage":"WT"} / <b>${p.pcr.mut} ${bp()}</b> ${fr?"délété":"deleted"}</div>`:`<div><span class="chip c-warn">${fr?"aucune PCR de criblage trouvée":"no screening PCR found"}</span></div>`}
      </div>
      ${(p.pcr&&!shared)?pcrTable(p.pcr):""}
    </div>`;
  }).join("");
  $("eOut").innerHTML=`
    <div class="kv" style="margin-top:4px">
      <div>${fr?"Exon ciblé":"Target exon"} <b>${t.n}</b> · ${t.len} ${bp()} · ${t.cl} ${bp()} ${fr?"codantes":"coding"}</div>
      <div>${t.nTx}/${t.nTot} ${fr?"transcrits":"transcripts"} · ${E.src}</div>
      <div>${Math.round(100*t.pos)} % ${fr?"de la CDS":"of CDS"}</div>
      <div>${E.nucLabel} · ${fr?"fenêtre de délétion":"deletion window"} ${E.delMin}–${E.delMax} ${fr?"pb":"bp"}</div>
    </div>
    ${E.delMax>900?`<div class="note">${fr
      ?`Cet exon fait ${t.len} pb : les coupures étant placées au moins ${EXON_CLEAR} pb hors de ses bords, la plus petite délétion possible est de ${minPossibleDel(t.len)} pb. ${minPossibleDel(t.len)>900?`Elle dépasse l'ancien plafond de ${DEL_MAX_BASE} pb : sans élargissement, aucune délétion n'aurait été possible pour cet exon.`:`Elle tient encore sous l'ancien plafond de ${DEL_MAX_BASE} pb — l'élargissement n'était donc pas indispensable ici. La borne suit la longueur de l'exon plutôt qu'un chiffre fixe, pour laisser le choix entre plusieurs paires au lieu d'une seule.`} La fenêtre haute est portée à ${E.delMax} pb pour cet exon, et l'amplicon de criblage avec elle. Ces deux bornes relèvent du confort de manipulation — lire deux bandes sur un gel, amplifier sans polymérase longue — et non de la biologie.`
      :`This exon is ${t.len} bp: because the cuts sit at least ${EXON_CLEAR} bp outside its edges, the smallest possible deletion is ${minPossibleDel(t.len)} bp. ${minPossibleDel(t.len)>900?`That is past the old ${DEL_MAX_BASE} bp ceiling: without widening, no deletion would have been possible for this exon.`:`That still fits under the old ${DEL_MAX_BASE} bp ceiling - so widening was not strictly required here. The bound follows the exon length rather than a fixed figure, to leave a choice between several pairs instead of one.`} The upper bound is raised to ${E.delMax} bp for this exon, and the screening amplicon with it. Both bounds are matters of bench convenience — reading two bands on a gel, amplifying without a long-range polymerase — not of biology.`}</div>`:""}
    ${t.cl<=0?`<div class="note warn"><b>${fr?"Cet exon ne code pas.":"This exon does not code."}</b> ${fr
      ?`Sa longueur codante est nulle : il est entièrement en séquence non traduite. L'exciser ne décale aucun cadre de lecture et ne crée aucun codon stop prématuré — le test du multiple de 3 ne s'applique pas ici. Un effet éventuel passerait par la stabilité ou la traduction du transcrit, pas par la protéine. Pour un knock-out, choisissez un exon codant.`
      :`Its coding length is zero: it lies entirely in untranslated sequence. Excising it shifts no reading frame and creates no premature stop - the multiple-of-3 test does not apply here. Any effect would run through transcript stability or translation, not through the protein. For a knockout, pick a coding exon.`}</div>`
    :inFrame?`<div class="note warn"><b>${fr?"Cet exon est un multiple de 3.":"This exon is a multiple of 3."}</b> ${fr
      ?`Sa longueur codante de ${t.cl} pb est divisible par 3 : l'exciser retire des acides aminés sans décaler le cadre de lecture. Vous obtiendrez une protéine raccourcie, potentiellement fonctionnelle, pas un knock-out. Choisissez un exon dont la longueur n'est pas multiple de 3, ou une paire qui en excise deux consécutifs.`
      :`Its coding length of ${t.cl} bp is divisible by 3: excising it removes amino acids without shifting the reading frame. You get a shortened, potentially functional protein, not a knockout. Pick an exon whose length is not a multiple of 3, or a pair excising two consecutive ones.`}</div>`
    :`<div class="note"><b>${fr?"Cadre de lecture décalé.":"Reading frame shifted."}</b> ${fr
      ?`La longueur codante de ${t.cl} pb n'est pas multiple de 3 : l'excision décale le cadre et crée un codon stop prématuré en aval. C'est la configuration recherchée.`
      :`The coding length of ${t.cl} bp is not a multiple of 3: excision shifts the frame and creates a downstream premature stop. This is the configuration you want.`}</div>`}
    ${blocks}
    ${repeated?`<div class="note warn" style="margin-top:14px"><b>${fr
      ?"La même paire d'amorces donne deux produits sauvages différents."
      :"The same primer pair gives two different wild-type products."}</b> ${fr
      ?"Les séquences d'amorces sont identiques d'une paire à l'autre, mais les tailles attendues ne le sont pas : c'est que l'une des deux amorces s'apparie à plus d'un endroit de la fenêtre examinée. Sur le gel, la PCR ne donnera donc pas une bande sauvage unique, et la lecture « une bande sauvage, une bande délétée » ne tient plus. Vérifiez la paire par In-Silico PCR avant de commander."
      :"The primer sequences are the same from one pair to the next and the expected sizes are not: one of the two primers anneals at more than one place in the window examined. On a gel the PCR will therefore not give a single wild-type band, and the \"one wild-type band, one deleted band\" reading no longer holds. Check the pair by In-Silico PCR before ordering."}</div>`:""}
    ${shared?`<div class="panel" style="margin-top:14px;background:var(--bg)">
      <h3 style="font-size:14px;margin-bottom:9px">${fr?"Amorces de criblage":"Screening primers"} <span class="chip c-pass">${fr
        ?`communes aux ${E.picked.length} paires`:`shared by all ${E.picked.length} pairs`}</span></h3>
      <div style="color:var(--fg-dim);font-size:13.5px;margin-bottom:4px">${fr
        ?`Les fenêtres de recherche des ${E.picked.length} paires se recouvrent et la même paire d'amorces y est la meilleure : un seul couple à commander, une seule PCR, et la bande sauvage de ${shared.wt} pb est commune. Seule la bande délétée distingue les paires, et elle est indiquée avec chacune ci-dessus.`
        :`The search windows of the ${E.picked.length} pairs overlap and the same primer pair is best in all of them: one pair to order, one PCR, and the ${shared.wt} bp wild-type band is common to all. Only the deleted band tells the pairs apart, and it is given with each pair above.`}</div>
      ${pcrTable(shared)}
    </div>`:""}
    ${E.picked.length<3?`<div class="note warn">${fr
      ?`<b>${E.picked.length} paire${E.picked.length>1?"s":""} seulement.</b> ${E.nPairs} combinaison${E.nPairs>1?"s":""} de guides tombai${E.nPairs>1?"ent":"t"} dans la fenêtre de délétion, mais les paires retenues doivent différer d'au moins ${PAIR_SEP} pb sur l'une des deux coupures pour ne pas proposer trois fois la même expérience. ${E.nUp} guide${E.nUp>1?"s":""} valide${E.nUp>1?"s":""} côté exon ${E.prev.n} et ${E.nDn} côté exon ${E.next.n} : les introns encadrants sont probablement courts, très répétitifs, ou pauvres en PAM pour cette nucléase.`
      :`<b>Only ${E.picked.length} pair${E.picked.length>1?"s":""}.</b> ${E.nPairs} guide combination${E.nPairs>1?"s":""} fell inside the deletion window, but retained pairs must differ by at least ${PAIR_SEP} bp on one of the two cuts, so as not to offer the same experiment three times. ${E.nUp} valid guide${E.nUp>1?"s":""} on the exon ${E.prev.n} side and ${E.nDn} on the exon ${E.next.n} side: the flanking introns are probably short, highly repetitive, or PAM-poor for this nuclease.`}</div>`:""}
    <div class="note">${fr
      ?`<b>Pourquoi cette stratégie.</b> Un guide unique produit un spectre d'indels dont une partie reste en phase — c'est tout le sens du score out-of-frame. L'excision la réduit beaucoup : la PCR de criblage sépare l'allèle sauvage de l'allèle délété directement sur gel. Elle ne l'épuise pas pour autant. Entre deux coupures, le fragment peut aussi se réinsérer en sens inverse, se religaturer sans perte, ou n'être coupé que d'un seul côté et porter alors un indel ordinaire : ces trois produits donnent une bande de taille sauvage ou très proche, et la PCR de criblage ne les distingue pas. C'est pour cela que le séquençage de la jonction n'est pas facultatif, et qu'une PCR avec une amorce interne à l'exon est utile pour confirmer qu'il a bien disparu. En contrepartie, les deux coupures doivent avoir lieu dans la même cellule — une seule nucléofection, mais deux évènements indépendants à réussir — donc une efficacité globale plus faible qu'avec un guide unique. Les coupures sont placées à au moins ${EXON_CLEAR} pb des bords de l'exon et laissent au moins ${INTRON_KEEP} pb de chaque intron, pour que l'intron hybride résiduel puisse encore être épissé.`
      :`<b>Why this strategy.</b> A single guide yields an indel spectrum, part of it in frame — that is what the out-of-frame score is about. Excision narrows it a great deal: the screening PCR separates the wild-type allele from the deleted one directly on a gel. It does not exhaust the possibilities. Between two cuts the fragment can also reinsert in reverse orientation, re-ligate with no loss, or be cut on one side only and carry an ordinary indel: all three give a band of wild-type size or very close to it, and the screening PCR does not tell them apart. That is why sequencing the junction is not optional, and why a PCR with one primer inside the exon is worth running to confirm the exon has actually gone. The cost is that both cuts must happen in the same cell - one nucleofection, but two independent events to get right - so overall efficiency is lower than with a single guide. Cuts are placed at least ${EXON_CLEAR} bp from the exon edges and leave at least ${INTRON_KEEP} bp of each intron, so the residual hybrid intron can still be spliced.`}</div>
    <div class="note warn" style="margin-top:12px">${hairpinUnchecked(fr)}</div>
    <div class="sorthint">${fr
      ?"Spécificité non évaluée : passez chaque spacer par CRISPOR comme pour un guide unique."
      :"Specificity not assessed: run each spacer through CRISPOR as you would a single guide."}</div>
    ${xlRow("excision",fr)}`;
}
