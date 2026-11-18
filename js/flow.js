import {EXON_PAD, LOCUS_PAD, bestExon, buildExonModel} from "./bio/model.js";
import {clearNear, noGeneFound} from "./ui/genes.js";
import {syncHandoffFields} from "./ui/handoff.js";
import {NUCLEASES, dedupeSites, gates, scanPAM} from "./bio/nucleases.js";
import {baeOOF} from "./bio/seq.js";
import {$, needGene, say, setStep, today} from "./core/dom.js";
import {F} from "./core/i18n.js";
import {S, ioInvalidate} from "./core/state.js";
import {canonSymbol, gencodeTx, jget, locateGene, refseqTx} from "./data/ucsc.js";
import {applyDomains, fetchDomains} from "./data/uniprot.js";
import {annotate, fetchContext} from "./data/variants.js";
import {renderMap} from "./ui/map.js";
import {toggleStep} from "./ui/steps.js";
import {renderCrispor, renderExons, renderFinal, renderGuides} from "./ui/render.js";
import {SORT} from "./ui/sort.js";

/* A result computed for ANOTHER gene is not a sheet of this project: the
   workbook is named after S.cfg.gene, so keeping them turned "CALM1_...xlsx"
   into a file whose primer sheets describe DNAAF9. They are dropped when the
   gene changes, which also puts both analyses back in the export question as
   "to calculate" - the only way to get them for the gene actually open. */
function dropForeignDesigns(gene){
  if(S.primers&&S.primers.gene!==gene){ S.primers=null; const o=$("pOut"); if(o) o.innerHTML=""; }
  if(S.qpcr&&S.qpcr.gene!==gene){ S.qpcr=null; const o=$("qOut"); if(o) o.innerHTML=""; }
}

/* Everything derived from the gene, cleared in one place.
   S.fetched was cleared here and its eight companions were not. A lookup that
   failed - a symbol with no coding transcript, a typo, UCSC unreachable -
   therefore left the PREVIOUS gene's catalogue, reference transcript, exon
   rows, protein domains and recommended exon standing in S, while the new
   symbol sat in the field. js/io/project.js reads the gene from the field and
   the transcript from S: the workbook a colleague receives then named one
   gene over another gene's reference transcript. Measured on a failed second
   lookup, not reasoned about.
   The read date belongs to the catalogue fetched below, not to the gene that
   was on screen a moment ago, and the same is true of every other line here:
   none of them describes the gene now being searched for. */
/* Which call to chooseExon owns the screen. Bumped by chooseExon itself and
   by clearGeneModel, so a request in flight for the previous exon - or for a
   gene that has since been cleared - cannot write its answer into S when it
   finally lands. See the comment in chooseExon for what that cost. */
let exonRun=0;

function clearGeneModel(){
  exonRun++;
  S.busy=false;
  S.exon=null; S.guides=[]; S.final=[];
  S.seq=null; S.seqStart=0;
  S.tx=[]; S.src=null; S.srcAsked=null; S.ref=null; S.exons=[]; S.refHow=null;
  S.dom=null; S.domRaw=null; S.alt=null; S.reco=null;
  S.nucScan=null; S.guideShowAll=false;
  /* The CRISPOR upload belongs to the gene too. These were cleared in
     chooseExon and not here, so after a failed second lookup S.fileGuides
     still held the previous gene's file name - invisible only because
     renderCrispor's guard fires first, which puts it one successful render
     away from printing "Chargé : guides_<other gene>.xls". */
  S.guidesRaw=null; S.offt=null; S.fileGuides=null; S.fileOfft=null; S.ctx=null;
  /* And a read still in flight must not land in the slot it just emptied. */
  ioInvalidate();
  /* The guide chosen for the order belongs to the gene it was chosen in. */
  S.pick=null;
  SORT.guide=null; SORT.final=null;
  S.fetched=null;
  /* AND REDRAW, from here, so the clear and the screen cannot drift apart.
     The first version of this function cleared the state and left the caller
     to redraw two panels of five. An independent review reproduced what that
     costs: after a failed lookup the gene field read BRCA1 while the map
     still showed the previous gene's exons - marked "recommandé" though
     S.reco was null, and still clickable into a silent dead click - above
     the previous gene's twelve guide rows, and pressing "Copier la séquence"
     put 500 bp of the previous gene in the clipboard under a confirmation
     that said it had worked. It is also what the reader stares at during
     every ordinary search, for as long as UCSC takes to answer.
     Five panels, five owners: #crisprFinal, #txInfo + #exonWell, #geneMap,
     #guideWell, #crisporBox. Each renderer blanks its own, because only it
     knows which element it owns. */
  /* The STATUS LINES and the step indicator belong to the previous gene too.
     say() remembers each message as a function and re-runs it on a language
     switch, so after a failed second lookup pressing EN actively re-rendered
     "Exon 2 selected - 400 bp of coding sequence" and "43 guides kept out of
     43 PAM sites found" for a gene that was never found. Measured by an
     independent review; the five panels were empty and these were not.
     Passed a plain string, say() forgets - which is exactly what a cleared
     line wants. */
  ["st2","st3","st4","st5"].forEach(id=>say(id,""));
  setStep(1);
  /* Each renderer in its own try. These five run BEFORE the try below, so one
     of them throwing used to abort the rest and leave precisely the half-stale
     screen this function exists to prevent: measured with a throw injected
     into renderMap, the map, the guide table and the CRISPOR box all kept the
     previous gene, with its FASTA still copyable, and nothing said so.
     The error is not swallowed - it is re-thrown asynchronously, so it still
     reaches the window handler and the problem report. */
  [["final",renderFinal],["exons",renderExons],["map",renderMap],
   ["guides",renderGuides],["crispor",renderCrispor]]
    .forEach(([,fn])=>{ try{ fn(); }catch(e){ setTimeout(()=>{throw e;},0); } });
}

export async function runGene(){
  const gene=$("gene").value.trim();
  // Returning silently left the button looking broken once the field stopped
  // shipping a default value. Every other tab says this; so does this one now.
  if(!gene){ needGene("st1"); return; }
  S.cfg={gene,species:$("species").value,deliv:$("deliv").value,nuc:$("nuc").value,cells:$("cells").value,annot:$("annot").value,n:+$("nGuides").value};
  clearGeneModel();
  dropForeignDesigns(gene);
  syncHandoffFields();
  $("goGene").disabled=true;
  /* A lookup is in flight. Step 4 has to say something while it runs, and
     with nothing to go on it said "start a gene search" to a reader who had
     just started one - the search takes about 4.5 s on a cold UCSC call, so
     that sentence is on screen long enough to read twice. The flag is set
     here rather than read off goGene.disabled, which is a button's state and
     not the model's. */
  S.busy=true; renderCrispor();
  try{
    say("st1",(fr)=>F().searching);
    const loc=await locateGene(gene,S.cfg.species);
    if(!loc){noGeneFound("st1","gene"); return;}
    say("st1",(fr)=>F().tracks);
    const a=Math.max(0,loc.start-LOCUS_PAD), b=loc.end+LOCUS_PAD;
    const [gc,rs]=await Promise.all([
      gencodeTx(gene,S.cfg.species,loc.chrom,a,b),
      refseqTx(gene,S.cfg.species,loc.chrom,a,b)
    ]);
    const sets={"GENCODE":gc,"RefSeq Curated":rs};
    let primary=S.cfg.annot==="refseq"?"RefSeq Curated":"GENCODE";
    /* The catalogue the reader actually asked for, kept so the switch below
       can be announced. Falling back silently is what a rat gene used to do:
       the Annotation menu still read GENCODE while every number on screen
       came from RefSeq Curated, and nothing on the page said why. GENCODE
       annotates the rat far more thinly than it annotates the human, so on
       rn7 this fallback is the ordinary path rather than an edge case -
       which is exactly why it has to be visible. */
    const asked=primary;
    if(!sets[primary].length) primary=primary==="GENCODE"?"RefSeq Curated":"GENCODE";
    if(!sets[primary].length){say("st1",(fr)=>F().noCoding,true);return;}
    S.srcAsked = primary!==asked ? asked : null;
    const other=primary==="GENCODE"?"RefSeq Curated":"GENCODE";

    S.tx=sets[primary]; S.src=primary;
    /* WHEN the catalogue was read, not just which one. A transcript catalogue
       is versioned and it moves: the Method says so a few lines down - "le
       catalogue change le transcrit de reference, la numerotation et la
       constitutivite". An exported workbook therefore names an exon number
       whose meaning depends on a release, and without the date nobody can say
       which release that was. UCSC's API serves the current track and does not
       report its version, so the date of the read is the closest honest
       answer: it pins the question to a day a reader can go back to. */
    S.fetched=today();
    // Official spelling from the annotation, not the user's typing.
    S.cfg.gene=canonSymbol(S.tx,gene);
    /* Remembered only once the annotation has confirmed it, in the spelling
       the annotation uses - so the suggestion list never teaches a typo. */
    clearNear("gene");
    const m=buildExonModel(S.tx);
    S.ref=m.ref;S.exons=m.rows;S.refHow=m.refHow;
    say("st1",(fr)=>S.lang==="fr"?"Récupération des domaines protéiques…":"Fetching protein domains…");
    const dom=await fetchDomains(gene,S.cfg.species).catch(()=>null);
    S.dom=applyDomains(m.rows,m.totalCds,dom);
    S.domRaw=dom;

    // Run the other catalogue too: if the two disagree on which genomic exon
    // to target, the user needs to know before ordering anything.
    S.alt=null;
    if(sets[other].length){
      const m2=buildExonModel(sets[other]);
      S.alt={source:other,n:sets[other].length,best:bestExon(m2.rows),ref:m2.ref.name};
    }
    say("st1",(fr)=>F().found(S.tx.length,primary)+(S.srcAsked?" "+F().srcFell(S.srcAsked,primary):""));
    renderExons();setStep(2);
    const best=bestExon(S.exons);
    S.reco=best?best.n:null;   // the recommendation stays visible after the user picks another exon
    if(best) await chooseExon(best.n);
    /* noReco, pas noGuide : rien n'a été scanné ici, et sur un gène
       mono-exon « choisissez un autre exon » n'a pas de sens. */
    else say("st2",(fr)=>F().noReco,true);
  }catch(e){ say("st1",(fr)=>F().net+" ("+e.message+")",true); }
  finally{ S.busy=false; $("goGene").disabled=false; renderCrispor(); }
}

export async function chooseExon(n){
  const e=S.exons.find(x=>x.n===n);
  if(!e) return;
  /* WHICH call to this function is the current one.
     Clearing the state before the await stops the PREVIOUS result being left
     on screen; it does nothing about the previous REQUEST, which is still in
     flight and still holds a reference to S. Click exon 1, click exon 2,
     and if exon 1's sequence comes back last it is written over exon 2's -
     measured against this function with controlled promises: S.exon.n is 2,
     S.seqStart and S.seq are exon 1's, and every panel then labels exon 1's
     bases as exon 2. UCSC answers in a few hundred milliseconds and exons
     are a row of buttons, so two clicks inside one response are ordinary.
     Found by an outside review.
     The context callback had a narrower guard of the same shape,
     `S.seqStart!==start`, which a change of ASSEMBLY defeats: hg38 and hg19
     windows can share a numeric start, and the hg38 annotation was then
     applied to hg19 guides. A counter answers both, because it identifies
     the call and not the coordinates. clearGeneModel bumps it too, so a
     pending exon fetch cannot write into a gene that has been cleared. */
  const run=++exonRun;
  const mine=()=>run===exonRun;
  S.exon=e;
  /* S.seq and S.seqStart go with the guides. They describe the exon that was
     loaded, and from here on S.exon describes a different one - so leaving
     them is not a stale cache, it is a mislabel: the sequence box would
     print ">GENE_exon1" over exon 2's bases and the locus line would state
     exon 2's window under exon 1's heading. One coherent-looking screen,
     wrong in three places, and the reader copies it into CRISPOR.
     Cleared BEFORE the await, because the await is where it fails. The
     guard in renderCrispor only ever fired on the very first exon of a
     session until this line existed - S.seq was assigned once and never
     unset, so every later failure walked straight past it.
     The CRISPOR upload and the nuclease scan are cleared here too. They used
     to be cleared further down, on the success path only, so a failed exon
     switch kept the previous exon's file names and counts - and the clearing
     sat AFTER the fetch even on success, which is the same window the stale
     writes above live in. Off-target data belongs to one exon, and so does
     the claim that it is loaded. */
  S.guides=[];S.final=[];S.seq=null;S.seqStart=0;S.ctx=null;S.nucScan=null;
  S.offt=null;S.guidesRaw=null;S.fileGuides=null;S.fileOfft=null;
  ioInvalidate();
    S.pick=null;
  SORT.guide=null;SORT.final=null;
  /* Five panels, five owners - the same rule clearGeneModel follows, and for
     the same reason. renderExons alone ran here, so renderMap was never
     called with the new selection and the old sequence: the map drew exon 2
     as chosen above exon 1's guide rows and exon 1's FASTA, copy button and
     all. Each in its own try, so one throwing cannot leave the rest stale. */
  [renderExons,renderFinal,renderGuides,renderMap,renderCrispor]
    .forEach(fn=>{ try{ fn(); }catch(err){ setTimeout(()=>{throw err;},0); } });
  try{
    say("st2",(fr)=>F().seq);
    const pad=EXON_PAD;
    const start=Math.max(0,e.start-pad), end=e.end+pad;
    const j=await jget("/getData/sequence",{genome:S.cfg.species,chrom:S.ref.chrom,start,end});
    if(!mine()) return;            // a later exon, or another gene, owns the screen now
    S.seq=String(j.dna||"").toUpperCase();S.seqStart=start;
    say("st2",(fr)=>F().scan);
    const cs=Math.max(e.start,S.ref.cdsStart), ce=Math.min(e.end,S.ref.cdsEnd);
    let hits=scanPAM(S.seq,start,cs,ce,(S.cfg&&S.cfg.nuc)||"wt");
    hits=dedupeSites(hits);
    hits.forEach(g=>{
      gates(g,S.cfg);
      g.oof=baeOOF(S.seq,g.cut-start);
      g.pre=(g.oof==null?50:g.oof)/100*0.6 + (1-Math.abs(g.gc-55)/45)*0.4;
    });
    hits.sort((a,b)=>(a.fails.length-b.fails.length)||(b.pre-a.pre));
    hits.forEach((g,i)=>{g.rank=i+1;});   // stable pre-selection rank, survives sorting
    S.guides=hits;
    /* The best candidate is only known now, so the prefill is refreshed here
       as well as on the gene change - otherwise the two tabs carry the gene
       with an empty or stale sgRNA until the reader notices. */
    syncHandoffFields();
    /* Common variants and repeats under each protospacer: one query per exon
       window covers every candidate. Deliberately not awaited before the table
       is shown — the annotation is a bonus, and a slow or failing UCSC track
       must not hold the design hostage. The table redraws when it lands. */
    S.ctx=null;
    fetchContext(S.cfg.species,S.ref.chrom,start,end,(S.cfg&&S.cfg.nuc)||"wt").then(ctx=>{
      if(!mine()) return;          // user moved on, to another exon OR another gene
      S.ctx=ctx;
      S.guides.forEach(g=>annotate(g,ctx,(S.cfg&&S.cfg.nuc)||"wt"));
      renderGuides();
      if(S.final&&S.final.length){
        S.final.forEach(g=>annotate(g,ctx,(S.cfg&&S.cfg.nuc)||"wt"));
        renderFinal();
      }
    }).catch(()=>{});
    // Which nuclease actually suits THIS target? Rather than leave the user to
    // guess from seven names, scan the same window with every enzyme and count
    // what each one finds. The answer is sequence-dependent: a GC-rich exon is
    // rich in NGG and nearly empty of TTTV, and the reverse holds in AT-rich
    // DNA. Counting is cheap, the sequence is already in hand.
    S.nucScan=Object.keys(NUCLEASES).map(k=>{
      const h2=dedupeSites(scanPAM(S.seq,start,cs,ce,k));
      let passing=0;
      h2.forEach(g=>{gates(g,Object.assign({},S.cfg,{nuc:k})); if(!g.fails.length) passing++;});
      return {key:k,label:NUCLEASES[k].label,pam:NUCLEASES[k].pam,
              total:h2.length,passing,note:NUCLEASES[k].note};
    });
    /* The NAMES go with the data - cleared at the top of this function now,
       with everything else the previous exon owned, rather than here on the
       success path alone. They used to announce "Chargé : guides_hmmr.xls"
       over an empty textarea and a null S.offt, so the page said the files
       were loaded and the ranking answered "aucune colonne reconnue". */
    const kept=hits.filter(g=>!g.fails.length).length;
    say("st2",(fr)=>F().exonSel(e.n,e.cl));
    if(!kept){say("st3",(fr)=>F().noGuide,true);renderGuides();setStep(3);return;}
    renderGuides();say("st3",(fr)=>F().guides(kept,hits.length));
    renderCrispor();setStep(4);
    /* The candidate list is a working table the reader rarely needs: what
       matters next is the CRISPOR step, and 14 unranked rows pushed it three
       screens down. Folded once the guides exist, one click on the chevron
       opens it. Not folded when there are none: that step then carries the
       message saying why, which must stay in view. */
    toggleStep($("s3"),false);
  }catch(err){
    if(!mine()) return;            // the failure belongs to an exon nobody is looking at
    say("st2",(fr)=>F().net+" ("+err.message+")",true);
    /* Redraw step 4. Nothing on the failure path touched it, so it kept the
       markup of the exon that loaded LAST - a complete, plausible CRISPOR
       block sitting under a selection it no longer describes. renderCrispor
       now sees S.seq cleared and prints what happened instead. Without this
       call the guard it grew was unreachable on every failure after the
       first one, which is every failure a reader is likely to meet. */
    renderCrispor();
  }
}
