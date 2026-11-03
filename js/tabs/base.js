import {LOCUS_PAD, buildCds, buildExonModel} from "../bio/model.js";
import {clearNear, noGeneFound} from "../ui/genes.js";
import {gates} from "../bio/nucleases.js";
import {GC, RC} from "../bio/seq.js";
import {$, needGene, say} from "../core/dom.js";
import {F} from "../core/i18n.js";
import {S} from "../core/state.js";
import {xlRow} from "../io/export.js";
import {canonSymbol, gencodeTx, jget, locateGene, refseqTx} from "../data/ucsc.js";

/* Editing windows, protospacer positions counting the PAM as 21-23, for the
   editors this tab actually names in its selector: BE4max and ABE8e.
   Richter et al., Nat Biotechnol 2020 (doi 10.1038/s41587-020-0453-z),
   verbatim: "Editing windows of ABE8e variants are now consistent with those
   of the corresponding CBEs: positions 4-8 for SpABE8e". The same paper notes
   the OLDER ABE7.10 is "slightly narrower (typically, protospacer positions
   4-7)".
   This file had abe:[4,9], which matches neither: 4-9 is the window Gaudelli
   et al. 2017 report for ABE6.3, ABE7.8 and ABE7.9, variants nobody reaches
   for now. The extra position was wrong in both directions - it offered
   position-9 targets that SpABE8e edits poorly, and counted position-9
   bystanders that are not really edited, demoting guides that were fine. */
export const BE_WINDOW={cbe:[4,8],abe:[4,8]};
/* Kept so the UI can say which editor the window belongs to. */
export const BE_EDITOR={cbe:"BE4max",abe:"ABE8e"};

const PAM_RX={NGG:/^.GG$/,NG:/^.G./,NRN:/^.[AG]./};
/* Every PAM this tab offers belongs to an SpCas9 variant, so the spacer is
   always 20 nt - but the table header said so in digits while the scan said
   so in arithmetic, which is two places to change and one to forget. */
export const BE_SPACER=20;

/* How many targets the table shows before the reader asks for the rest. The
   same figure as the Design tab's guide preview in spirit: enough to judge
   the shortlist, short enough to read. It is a RENDERING limit - every
   target is scored, counted and exported whatever is on screen. */
export const BASE_PREVIEW=12;

/* Is this exon-exon junction worth destroying, for a KNOCKOUT?
 *
 * Only if coding sequence lies on both sides of it: that is the condition
 * under which mis-splicing there alters the reading frame. The loop used to
 * ask only whether the exon codes anywhere (e.cl>0), which is a different
 * question and answers yes for the exon that holds the natural stop. A
 * penultimate exon with 30 coding nt and 200 nt of 3' UTR has cl>0 and a
 * donor site 70 nt past the stop; destroying it cannot abolish a protein that
 * has already finished, and the site was being offered as a knockout target
 * and could rank first. Read the other way the same test drops a junction
 * upstream of the ATG, in the 5' UTR, for the same reason.
 *
 * x is the genomic boundary - an exon's start or its end, zero-based and
 * half-open, as the transcript record gives them. Strict on both sides: a
 * junction exactly at cdsEnd has the stop codon ending on it, so there is
 * still nothing downstream to lose. Exported because this is the rule, and
 * the loop that applies it is bound to the DOM. */
export function codingJunction(ref,x){
  return ref.cdsStart<x && x<ref.cdsEnd;
}

export function pamOk(p,kind){ const rx=PAM_RX[kind]; return !!p&&p.length===3&&rx.test(p); }

/* The four codons a C-to-T editor can turn into a stop, and where.
 *  CAA -> TAA, CAG -> TAG, CGA -> TGA : the C is the first base, on the SENSE
 *    strand, so the guide targets the coding strand.
 *  TGG -> TGA and TGG -> TAG : there is no C on the sense strand. Each G pairs
 *    with a C on the ANTISENSE strand, so editing that C to T reads as G-to-A
 *    on the sense strand. Offset 2 gives TGA, offset 1 gives TAG.
 * This is the canonical iSTOP set; no other codon reaches a stop by C-to-T
 * alone. Exported so it can be checked against the genetic code rather than
 * trusted. */
export function istopFor(cod){
  if(cod==="CAA") return [{off:0,side:"sense",res:"TAA"}];
  if(cod==="CAG") return [{off:0,side:"sense",res:"TAG"}];
  if(cod==="CGA") return [{off:0,side:"sense",res:"TGA"}];
  if(cod==="TGG") return [{off:2,side:"anti",res:"TGA"},{off:1,side:"anti",res:"TAG"}];
  return [];
}

/** Other editable bases inside the window, which get edited too.
 *  `spare` is a position that is editable but NOT a bystander: the twin C of
 *  a TGG iSTOP target, whose conversion also yields a stop (TGG -> TAA). It is
 *  a parameter rather than a filter at the call site so that the exclusion is
 *  testable without a browser - the pipeline that computes the twin's position
 *  needs a genome, this does not. */
export function bystandersIn(spacer,pos,editor,spare){
  const [w1,w2]=BE_WINDOW[editor], tgt=editor==="cbe"?"C":"A";
  const out=[];
  for(let p=w1;p<=w2;p++) if(spacer[p-1]===tgt&&p!==pos&&p!==spare) out.push(p);
  return out;
}

export async function designBase(){
  const fr=S.lang==="fr";
  let gene=$("bGene").value.trim(), species=$("bSpecies").value;
  const strat=$("bStrat").value, editor=$("bEditor").value, pamKind=$("bPam").value;
  /* Delivery was hardcoded to u6, so a guide was eliminated for a T-run even
     when the user nucleofects a synthetic sgRNA, where Pol III never runs and
     neither the T-run nor the 5' G rule applies. The Design and Excision tabs
     already ask; this one did not. */
  const deliv=$("bDeliv").value;
  $("bOut").innerHTML="";
  /* Cleared before the run, so a failure cannot leave the previous result in
     state. applyLang re-renders every tab that holds one, so a language switch
     after a failed run used to paint the old success back over the error. */
  /* A new search starts from the preview again: leaving the toggle on from
     the previous gene showed a table the reader never asked to expand. */
  S.base=null; S.baseShowAll=false;
  if(!gene){ needGene("stB"); return; }
  if(strat==="istop"&&editor!=="cbe"){
    say("stB",(fr)=>fr?"iSTOP exige un CBE : seule la conversion C vers T crée un codon stop."
                :"iSTOP requires a CBE: only C to T creates a stop codon.",true); return;
  }
  $("goBase").disabled=true;
  try{
    say("stB",(fr)=>fr?"Analyse du gène…":"Analysing the gene…");
    const loc=await locateGene(gene,species);
    if(!loc){ noGeneFound("stB","bGene"); return; }
    const a=Math.max(0,loc.start-LOCUS_PAD), b=loc.end+LOCUS_PAD;
    let tx=await gencodeTx(gene,species,loc.chrom,a,b);
    if(!tx.length) tx=await refseqTx(gene,species,loc.chrom,a,b);
    if(!tx.length){ say("stB",(fr)=>F().noCoding,true); return; }
    gene=canonSymbol(tx,gene);
    /* Remembered only once the annotation has confirmed it, in the spelling
       the annotation uses - so the suggestion list never teaches a typo. */
    clearNear("bGene");
    const m=buildExonModel(tx), ref=m.ref;
    const j=await jget("/getData/sequence",{genome:species,chrom:loc.chrom,start:a,end:b});
    const dna=String(j.dna||"").toUpperCase();
    say("stB",(fr)=>fr?"Recherche des cibles éditables…":"Searching editable targets…");

    // Candidate bases to convert: {g (genomic), strand of the edited base, label}
    const cands=[];
    if(strat==="istop"){
      const C=buildCds(ref,m.rows,dna,a);
      const plusGene=!C.minus;
      for(let i=0;i+2<C.seq.length;i+=3){
        const cod=C.seq.slice(i,i+3);
        const aaN=i/3+1;
        const push=(off,strandOfC,res,twinOff)=>{
          const mp=C.map[i+off]; if(!mp) return;
          /* TGG is reached through the antisense C at EITHER of two adjacent
             bases, so each of the two candidates sees the other sitting in
             its editing window. Counted as a bystander it earned the row a
             red chip and, since bystander count is the first sort key, pushed
             the most robust iSTOP class to the bottom of the table - for an
             edit that is harmless: converting both gives TGG -> TAA, still a
             stop. Komor 2016 reports the deaminase is processive over the
             window, so the double conversion is the EXPECTED outcome rather
             than a risk. The twin's coordinate travels with the candidate and
             is removed from its bystanders below. */
          const tw=twinOff==null?null:(C.map[i+twinOff]||{}).g;
          cands.push({g:mp.g,exon:mp.exon,aa:aaN,cdsIdx:i+off,twin:tw==null?null:tw,
            strand: strandOfC==="sense" ? (plusGene?"+":"-") : (plusGene?"-":"+"),
            label:`${cod} → ${res}`, kind:"istop", res});
        };
        const ts=istopFor(cod);
        for(const t of ts) push(t.off,t.side,t.res, ts.length>1?ts.find(o=>o!==t).off:null);
      }
    }else{
      // Splice donor GT at each exon end, acceptor AG at each exon start.
      const byPos=m.rows.slice().sort((x,y)=>x.start-y.start);
      /* Donor and acceptor are defined in TRANSCRIPT orientation, not genomic.
         On a minus-strand gene the intron bases BEFORE an exon in genomic
         coordinates are its donor, not its acceptor, and the canonical
         dinucleotide reads AC / CT on the plus strand rather than GT / AG.
         Labelling by genomic order alone told the user "donneur GT" while
         pointing at an acceptor, on every minus-strand gene - which is half
         of them. */
      const geneMinus = ref.strand==="-";
      const L_ACC = fr?"accepteur AG":"acceptor AG", L_DON = fr?"donneur GT":"donor GT";
      byPos.forEach((e,k)=>{
        /* Only exons that CODE. The loop ran over every exon of the transcript,
           so a junction lying wholly in the 3' UTR - downstream of the natural
           stop, where destroying a splice site cannot abolish the protein -
           was offered as a knockout target and could rank first. The iSTOP
           branch already refuses non-coding positions, through buildCds
           (js/bio/model.js: `if(e.cl<=0) return;`); this is the same rule.
           No fixture caught it: tools/fixture-locus.mjs gives all three of its
           exons a coding length. */
        if(!(e.cl>0)) return;
        /* ...and the coding-length guard is not enough on its own, found by
           an outside review. e.cl>0 says SOMEWHERE in this exon codes; it
           says nothing about the junction. A penultimate exon that holds the
           natural stop and then 200 nt of 3' UTR has cl>0 and a donor site
           70 nt past the stop: destroying it cannot abolish the protein,
           because there is no protein left downstream to lose. It was offered
           as a knockout target and could rank first.
           The rule a junction has to meet is that coding sequence lies on
           BOTH sides of it - only then does mis-splicing there alter the ORF.
           In genomic coordinates that is cdsStart < x < cdsEnd for the
           boundary x, which also drops a junction sitting upstream of the
           ATG, in the 5' UTR, for the same reason read the other way. */
        const addSite=(g1,g2,what)=>{
          for(const g of [g1,g2]){
            const ch=dna[g-a]; if(!ch) continue;
            if(editor==="cbe"&&ch==="C") cands.push({g,exon:e.n,strand:"+",kind:"splice",label:what+" C→T"});
            if(editor==="cbe"&&ch==="G") cands.push({g,exon:e.n,strand:"-",kind:"splice",label:what+" G→A (antisens)"});
            if(editor==="abe"&&ch==="A") cands.push({g,exon:e.n,strand:"+",kind:"splice",label:what+" A→G"});
            if(editor==="abe"&&ch==="T") cands.push({g,exon:e.n,strand:"-",kind:"splice",label:what+" T→C (antisens)"});
          }
        };
        if(k>0&&codingJunction(ref,e.start)) addSite(e.start-2,e.start-1, geneMinus?L_DON:L_ACC);
        if(k<byPos.length-1&&codingJunction(ref,e.end)) addSite(e.end,e.end+1, geneMinus?L_ACC:L_DON);
      });
    }
    if(!cands.length){
      say("stB","");
      $("bOut").innerHTML=`<div class="note warn">${fr
        ?"Aucune base convertible trouvée pour cette stratégie dans ce gène."
        :"No convertible base found for this strategy in this gene."}</div>`;
      return;
    }
    // For each candidate, find protospacers placing it inside the window.
    const [w1,w2]=BE_WINDOW[editor];
    const tgtBase=editor==="cbe"?"C":"A";
    const hits=[];
    cands.forEach(c=>{
      for(let pos=w1;pos<=w2;pos++){
        // protospacer runs 5'->3' on c.strand; the edited base sits at `pos`
        let spacer,pam,protoStart;
        if(c.strand==="+"){
          protoStart=c.g-(pos-1);
          spacer=dna.slice(protoStart-a,protoStart-a+BE_SPACER);
          pam=dna.slice(protoStart-a+BE_SPACER,protoStart-a+BE_SPACER+3);
        }else{
          const end=c.g+(pos-1);
          spacer=RC(dna.slice(end-a-(BE_SPACER-1),end-a+1));
          pam=RC(dna.slice(end-a-(BE_SPACER+2),end-a-(BE_SPACER-1)));
        }
        if(!spacer||spacer.length!==BE_SPACER||/[^ACGT]/.test(spacer)) continue;
        if(!pamOk(pam,pamKind)) continue;
        if(spacer[pos-1]!==tgtBase) continue;
        /* bystandersIn, not a second copy of its loop. The exported function
           above had the same six lines and was called by NOTHING in js/ while
           carrying eight live assertions - so the version under test was not
           the version that decided which guides got demoted for bystanders.
           Verified identical before the swap: both read spacer[p-1] over
           BE_WINDOW[editor] and skip p===pos. */
        /* The twin C of a TGG target is not a bystander: see the comment where
           `twin` is set. Its protospacer position comes from the same
           arithmetic that placed `pos`, so the two cannot drift apart. */
        const twinPos = c.twin==null ? null
          : (c.strand==="+" ? (c.twin-protoStart+1) : ((c.g+(pos-1))-c.twin+1));
        const bys=bystandersIn(spacer,pos,editor,twinPos);
        const g={spacer,pam,strand:c.strand,cut:c.g,gc:GC(spacer),fails:[]};
        gates(g,{deliv});
        hits.push({...c,spacer,pam,pos,bystanders:bys,gc:g.gc,fails:g.fails,warns:g.warns||[],needG:!!g.needG,
          exonRow:m.rows.find(e=>e.n===c.exon)});
      }
    });
    const clean=hits.filter(h=>!h.fails.length);
    if(!clean.length){
      say("stB","");
      /* Two different failures were reported with one sentence blaming the
         PAM. If protospacers WERE found and every one died on a gate, saying
         "no PAM reaches it" sends the user to widen the PAM, which cannot
         help. Name the actual cause. */
      const gated=hits.length>0;
      $("bOut").innerHTML=`<div class="note warn">${fr
        ?(gated
          ?`${cands.length} bases convertibles, et ${hits.length} protospacer${hits.length>1?"s":""} les plaçant bien dans la fenêtre d'édition — mais tous sont éliminés par les critères du guide${deliv==="u6"?" (le plus souvent une suite de T qui termine la transcription sous promoteur U6 — en délivrance RNP cette règle ne s'applique pas)":""}. Élargir le PAM n'y changera rien.`
          :`${cands.length} bases convertibles trouvées, mais aucune n'est accessible avec un PAM ${pamKind} dans la fenêtre d'édition. Essayez un PAM élargi (SpG ou SpRY).`)
        :(gated
          ?`${cands.length} convertible bases, and ${hits.length} protospacer${hits.length>1?"s":""} placing them inside the editing window — but every one is eliminated by the guide criteria${deliv==="u6"?" (most often a T-run that terminates transcription under a U6 promoter — under RNP delivery that rule does not apply)":""}. Relaxing the PAM will not help.`
          :`${cands.length} convertible bases found, but none is reachable with an ${pamKind} PAM inside the editing window. Try a relaxed PAM (SpG or SpRY).`)}</div>`;
      return;
    }
    clean.sort((x,y)=>
      x.bystanders.length-y.bystanders.length ||
      Math.abs(x.pos-6)-Math.abs(y.pos-6) ||
      ((y.exonRow?y.exonRow.score:0)-(x.exonRow?x.exonRow.score:0)));
    S.base={gene,species,strat,editor,pamKind,deliv,chrom:loc.chrom,ref:ref.name,
            // Carried rather than imported: export.js cannot import from this
            // file, which already imports xlRow from it.
            editorName:BE_EDITOR[editor], window:BE_WINDOW[editor],
            /* All of them, not the first twelve.

               hits was sliced to 12 here, and everything downstream reads
               hits: the table, and io/export.js, which builds the workbook
               from exactly the same array. So a target ranked thirteenth was
               not merely hidden, it was absent from the file as well - while
               the heading above the table read "27 convertible bases" and
               the Design tab, two clicks away, promises in writing that
               "all are analysed and exported regardless of what is
               displayed". A cap belongs to the rendering, which now applies
               its own and says so. */
            nCand:cands.length,hits:clean};
    say("stB","");
    renderBase();
  }catch(e){ say("stB",(fr)=>F().net+" ("+e.message+")",true); }
  finally{ $("goBase").disabled=false; }
}

export function renderBase(){
  const B=S.base; if(!B) return;
  const fr=S.lang==="fr";
  const [w1,w2]=BE_WINDOW[B.editor];
  /* Twelve is the preview; the rest are one click away and in the file
     whatever is on screen. */
  const shown=S.baseShowAll?B.hits:B.hits.slice(0,BASE_PREVIEW);
  const hidden=B.hits.length-shown.length;
  const rows=shown.map((h,i)=>{
    const e=h.exonRow;
    const nmd=e&&e.nmdRisk;
    const hi=h.spacer.split("").map((ch,k)=>{
      const p=k+1;
      if(p===h.pos) return `<b style="color:var(--pass)">${ch}</b>`;
      if(h.bystanders.includes(p)) return `<span style="color:var(--fail)">${ch}</span>`;
      if(p>=w1&&p<=w2) return `<span style="color:var(--fg-dim)">${ch}</span>`;
      return ch;
    }).join("");
    return `<tr>
      <td class="num-c">${i+1}</td>
      <td class="seq">${h.needG?'<span style="color:var(--warn)">g</span>':''}${hi}</td>
      <td class="seq pam">${h.pam}</td>
      <td class="seq">${h.strand}</td>
      <td class="num-c">${h.pos}</td>
      <td>${h.bystanders.length?`<span class="chip c-fail">${h.bystanders.length} (${h.bystanders.join(",")})</span>`:`<span class="chip c-pass">${fr?"aucun":"none"}</span>`}</td>
      <td class="seq">${h.label}</td>
      <td class="num-c">${h.aa||"—"}</td>
      <td>${fr?"ex.":"ex."} ${h.exon}${nmd?` <span class="chip c-fail">NMD</span>`:""}</td>
      <td class="num-c">${h.gc.toFixed(0)}</td></tr>`;
  }).join("");
  const head=fr
    ?["#",`Spacer ${BE_SPACER} nt`,"PAM","Brin","Pos.","Bystanders","Effet","aa","Exon","GC %"]
    :["#",`Spacer ${BE_SPACER} nt`,"PAM","Strand","Pos.","Bystanders","Effect","aa","Exon","GC %"];
  $("bOut").innerHTML=`
    <div class="kv" style="margin-top:4px">
      <div>${fr?"Transcrit":"Transcript"} <b>${B.ref}</b></div>
      <div>${B.nCand} ${fr?"bases convertibles":"convertible bases"}</div>
      <div>${fr?"Fenêtre d'édition":"Editing window"} <b>${w1}–${w2}</b> <span style="color:var(--fg-dim)">(${BE_EDITOR[B.editor]})</span></div>
      <!-- The 4-8 window is Richter 2020's for BE4max and ABE8e specifically;
           an older ABE7.10 is narrower (4-7). Naming the variant the window
           belongs to is the difference between a figure and a citation, and
           BE_EDITOR existed for exactly this and was never read. -->
      <div>${B.editor==="cbe"?"CBE C→T":"ABE A→G"} <b>${BE_EDITOR[B.editor]}</b> · PAM ${B.pamKind}</div>
    </div>
    <div class="well"><table><thead><tr>${head.map(h=>`<th>${h}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>
    ${(hidden>0||S.baseShowAll)?`<div class="row" style="margin-top:9px"><button class="btn ghost" id="baseMore" type="button">${
        S.baseShowAll
          ? (fr?`Afficher seulement les ${BASE_PREVIEW} premières`:`Show only the first ${BASE_PREVIEW}`)
          : (fr?`Afficher les ${hidden} autres cibles`:`Show the ${hidden} other targets`)}</button>
       <span class="sorthint">${fr
         ? `${shown.length} affichées sur ${B.hits.length}. Toutes sont analysées et exportées, quel que soit l'affichage.`
         : `${shown.length} of ${B.hits.length} shown. All are analysed and exported regardless of what is displayed.`}</span></div>`:""}
    <!-- How the "#" column got its order. The table had a rank column and
         nothing saying what produced it, and a reader asked - fairly - whether
         a score was behind it. None is: it is the three-key sort at the top of
         this file, stated here in the same order the code applies it, so a
         change to one has to move the other. Said in full rather than as "by
         relevance", because the three keys are the whole argument for the
         first row being first. -->
    <div class="sorthint">${fr
      ?`<b>Ordre du tableau.</b> Aucun score n'est calculé ici : les cibles sont triées, dans cet ordre, par nombre de bystanders croissant, puis par proximité de la base cible au centre de la fenêtre (position ${Math.round((w1+w2)/2)}), puis par le score de l'exon affiché dans l'onglet Design. L'efficacité d'édition n'est pas prédite, et la spécificité n'est pas évaluée — les deux colonnes qui compteraient le plus pour un classement manquent, donc il n'y en a pas.`
      :`<b>Table order.</b> No score is computed here: targets are sorted, in this order, by fewest bystanders, then by how close the target base sits to the centre of the window (position ${Math.round((w1+w2)/2)}), then by the exon score shown on the Design tab. Editing efficiency is not predicted and specificity is not assessed — the two columns that would matter most for a ranking are missing, so there is no ranking.`}</div>
    <div class="legend">
      <i><b style="color:var(--pass)">X</b> ${fr?"base cible":"target base"}</i>
      <i><span style="color:var(--fail)">X</span> ${fr?"bystander — converti aussi":"bystander — also converted"}</i>
      <i><span style="color:var(--fg-dim)">X</span> ${fr?"reste de la fenêtre":"rest of the window"}</i>
    </div>
    <div class="note">${fr
      ?`<b>Pourquoi cette voie.</b> Pas de cassure double brin franche, donc pas de délétions larges ni de translocations, et une efficacité qui ne dépend pas de la réparation. Les indels ne sont pas nuls pour autant — l'éditeur porte une nickase : Komor et al. 2016 mesurent typiquement ≤ 1 % d'indels pour un CBE, Gaudelli et al. 2017 ≤ 0,1 % pour un ABE. C'est un contrôle à faire, pas une quantité à supposer nulle. En contrepartie, le résultat dépend entièrement de la fenêtre : tout ${B.editor==="cbe"?"C":"A"} supplémentaire entre les positions ${w1} et ${w2} sera converti lui aussi. Préférez une cible sans bystander, ou vérifiez que les bystanders tombent sur des positions silencieuses.`
      :`<b>Why this route.</b> No clean double-strand break, so no large deletions or translocations, and an efficiency that does not depend on repair. Indels are not zero for all that - the editor carries a nickase: Komor et al. 2016 measure typically <= 1% indels for a CBE, Gaudelli et al. 2017 <= 0.1% for an ABE. That is a control to run, not a quantity to assume away. In exchange the outcome rests entirely on the window: every extra ${B.editor==="cbe"?"C":"A"} between positions ${w1} and ${w2} is converted as well. Prefer a target with no bystander, or check that bystanders fall on silent positions.`}</div>
    <div class="note warn">${fr
      ?`<b>Hors-cible sur l'ARN, et indépendant du guide.</b> Les CBE comme les ABE provoquent une édition de bases à l'échelle du transcriptome qui ne dépend pas du guide (Grünewald et al., <i>Nat Biotechnol</i> 2019) : aucun choix de spacer ne l'évite, et l'éditeur édite jusqu'à son propre transcrit. Deux conséquences concrètes : une lecture RT-qPCR ou un RNA-seq pris pendant que l'éditeur est exprimé peut porter ces éditions, et il existe des variantes à activité ARN réduite (SECURE-BE3, SECURE-ABE, Target-AID) si le point est critique. Raccourcir l'expression — RNP ou ARNm plutôt que plasmide — réduit l'exposition.`
      :`<b>RNA off-target, and independent of the guide.</b> Both CBEs and ABEs cause transcriptome-wide RNA base editing that does not depend on the guide (Grünewald et al., <i>Nat Biotechnol</i> 2019): no choice of spacer avoids it, and the editor even edits its own transcript. Two concrete consequences: an RT-qPCR or RNA-seq readout taken while the editor is expressed can carry those edits, and reduced-RNA-activity variants exist (SECURE-BE3, SECURE-ABE, Target-AID) if that matters. Shortening expression - RNP or mRNA rather than plasmid - lowers the exposure.`}</div>
    ${B.strat==="splice"?`<div class="note warn">${fr
      ?"Détruire un site d'épissage ne garantit pas un knock-out : la cellule peut utiliser un site cryptique voisin, sauter l'exon en conservant le cadre, ou retenir l'intron. Vérifiez le transcrit par RT-PCR, pas seulement l'ADN."
      :"Destroying a splice site does not guarantee a knockout: the cell may use a nearby cryptic site, skip the exon in frame, or retain the intron. Check the transcript by RT-PCR, not only the DNA."}</div>`:""}
    <div class="sorthint">${fr
      ?"Spécificité non évaluée : les éditeurs de base ont leurs propres off-targets, y compris indépendants du guide pour certains CBE. Passez chaque spacer par CRISPOR, et validez par séquençage de l'amplicon, analysé par <a href='https://crispresso2.pinellolab.org/' target='_blank' rel='noopener'>CRISPResso2</a> en mode base editor, plutôt que par TIDE, qui ne lit que les indels."
      :"Specificity not assessed: base editors have their own off-targets, some guide-independent for certain CBEs. Run each spacer through CRISPOR, and validate by amplicon sequencing, analysed with <a href='https://crispresso2.pinellolab.org/' target='_blank' rel='noopener'>CRISPResso2</a> in base-editor mode, rather than TIDE, which only reads indels."}</div>
    ${xlRow("base",fr)}`;
  const mb=$("baseMore");
  if(mb) mb.onclick=()=>{ S.baseShowAll=!S.baseShowAll; renderBase(); };
}
