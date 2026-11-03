/* The gDNA verdict comes from the bio layer, not from four branches of its own.
   The copy that used to live here had drifted: it ignored gTm and labelled the
   most dangerous pair type - a genomic product the same length as the cDNA -
   with the single word "none", dropping the DNase instruction the screen gave.
   io/ may import bio/, which is why the shared decision lives there. */
import {primerNmWords} from "../ui/primer-conc.js";
import {SITE} from "../core/site.js";
import {gShort} from "../bio/gdna.js";
import {NUC} from "../bio/nucleases.js";
import {$, nowStamp, say, today} from "../core/dom.js";
import {F} from "../core/i18n.js";
import {S, assessed} from "../core/state.js";
import {annotLabel, fitCols, glossaryBlock, paintSheet, sheetFor, versionLabel} from "./export.js";
import {legend as glLegend} from "../core/glossary.js";
import {thanks} from "../ui/thanks.js";
import {END_RUN_MIN, taBoost} from "../bio/primers.js";

/* The sheets the whole-session workbook would contain, built but not written.
   Separated from the download so the export button can SAY what it is about to
   include - the per-tab button and this one wrote two different things and
   nothing on screen said so - and so the two can never disagree about what the
   project holds: there is one list, and the writer below consumes it. */
/* What the Summary was missing: the three sequences you actually order.
   It named the gene, the exon and the nuclease and stopped there, so a reader
   opening the workbook had to go through three other sheets to find the guide
   and its two primer pairs. Reported: "dans l'onglet résumé, indique uniquement
   le sgRNA n1, la première paire Sanger associée et l'amorce PCR associée."
   ONLY those: guide n° 1, Sanger pair 1, RT-qPCR pair 1 - not the full lists,
   which keep their own sheets.
   The guide each design was built from is stated rather than assumed: the
   export question now lets the reader design from any ranked guide, so the
   pairs below do not necessarily come from n° 1, and a summary that implied
   they did would be wrong on exactly the workbooks where it matters. */
function summarySequences(fr){
  const out=[];
  /* The fallback used to fire whenever nothing was ranked, which covers two
     opposite states: CRISPOR has not been run yet, or it ran and rejected
     every candidate. In the second the workbook printed, under "TO ORDER", a
     guide the off-target assessment had just thrown out - with no mark on it,
     in the one sheet a reader opens to find what to buy. Found by an outside
     review. assessed() is the discriminator: S.final is written only once a
     file has been read. */
  const ranked=(S.final||[]).find(x=>x.finalRank===1)||null;
  const g1=ranked||(assessed()?null:(S.guides||[]).find(x=>!x.fails.length))||null;
  const noneLeft=!ranked&&assessed();
  const P=S.primers, Q=S.qpcr;
  if(!g1&&!noneLeft&&!(P&&P.picked&&P.picked.length)&&!(Q&&Q.picked&&Q.picked.length)) return out;
  out.push([],[fr?"À COMMANDER":"TO ORDER",""]);
  if(g1) out.push([fr?"sgRNA n° 1":"sgRNA #1",(g1.needG?"g":"")+g1.spacer+" ("+(fr?"PAM ":"PAM ")+g1.pam+")"]);
  /* Said rather than left blank: an empty line here reads as an oversight,
     and the reader goes looking for the guide in another sheet. */
  else if(noneLeft) out.push([fr?"sgRNA":"sgRNA",
    fr?"aucun — le fichier CRISPOR a écarté tous les candidats de cet exon. Voir la feuille des guides pour la raison de chacun."
      :"none — the CRISPOR file rejected every candidate in this exon. See the guides sheet for the reason against each."]);
  const note=(sp)=>(g1&&sp&&sp!==g1.spacer)
    ? (fr?" — dessinée depuis "+sp+", pas depuis le sgRNA n° 1":" — designed from "+sp+", not from sgRNA #1")
    : "";
  if(P&&P.picked&&P.picked.length){
    const p=P.picked[0], suf=note(P.spacer);
    out.push([fr?"Paire Sanger n° 1 — FORWARD":"Sanger pair #1 — FORWARD",p.F.seq+suf],
             [fr?"Paire Sanger n° 1 — REVERSE":"Sanger pair #1 — REVERSE",p.R.seq]);
  }
  if(Q&&Q.picked&&Q.picked.length){
    const p=Q.picked[0], suf=note(Q.spacer);
    out.push([fr?"Paire RT-qPCR n° 1 — FORWARD":"RT-qPCR pair #1 — FORWARD",p.F.seq+suf],
             [fr?"Paire RT-qPCR n° 1 — REVERSE":"RT-qPCR pair #1 — REVERSE",p.R.seq]);
  }
  return out;
}

export function projectSheets(){
  const fr=S.lang==="fr";
  const out=[];
  /* `off` marks a sheet the question offers UNTICKED. The knowledge belongs
     here, with the sheet, not in the panel that draws the list. */
  /* `paint` is the 4th argument, not the 3rd: passing a paint list where `off`
     belongs would have silently offered those sheets UNTICKED in the scope
     question, which is a data-loss bug wearing the costume of a styling one. */
  const add=(name,aoa,off,paint)=>{ if(aoa&&aoa.length>1) out.push({name:name.slice(0,31),aoa,off:!!off,paint}); };
  const gene=(S.cfg&&S.cfg.gene)||($("gene")&&$("gene").value)||"projet";
  const now=nowStamp();

  add(fr?"Résumé":"Summary",[
    [fr?"Champ":"Field",fr?"Valeur":"Value"],
    [fr?"Gène":"Gene",gene],
    [fr?"Espèce":"Species",(S.cfg&&S.cfg.species)||$("species").value],
    [fr?"Annotation":"Annotation",annotLabel(S.src,S.cfg&&S.cfg.annot)],
    [fr?"Transcrit de référence":"Reference transcript",(S.ref&&S.ref.name)||""],
    /* The day the catalogue was read. The per-tab Design sheet has carried it
       since the exonic floor landed; this workbook - the one a colleague
       receives - did not, and it is the same question: an exon number means
       nothing without the release it was numbered in, and UCSC's API does not
       report one. */
    [fr?"Données UCSC lues le":"UCSC data read on",S.fetched||""],
    [fr?"Exon ciblé":"Target exon",S.exon?S.exon.n:""],
    [fr?"Exon recommandé":"Recommended exon",S.reco||""],
    ["UniProt",(S.dom&&S.dom.ok)?`${S.dom.acc} (${S.dom.len} aa, ${S.dom.n} ${fr?"éléments":"elements"})`:(fr?"non appliqué":"not applied")],
    [fr?"Délivrance":"Delivery",(S.cfg&&S.cfg.deliv)||""],
    [fr?"Nucléase":"Nuclease",(S.cfg&&S.cfg.nuc)||""],
    [fr?"Généré le":"Generated",now],
    [fr?"Outil":"Tool",SITE],
    /* Which code produced this workbook. Without it a file found months later
       cannot be attributed to the rules that made it, and those rules have
       already changed once. */
    [fr?"Version du site":"Site version",versionLabel()]
  ].concat(summarySequences(fr)));

  /* Nineteen rows of exons and nothing saying which one the guides came from:
     the Summary names it, but the sheet a reader scrolls does not. First column,
     so it is seen before the numbers.
     The arrow sits AFTER the words and points right, at the row it designates.
     It was written "◀ guides dessinés ici", which points away from its own row
     and at the sheet's edge - Reported, with the cell circled: "la flèche doit
     se trouver à droite du texte pointant à droite."
     (The note that cell fills were unreachable is no longer true - index.html
     loads xlsx-js-style, which writes them, and the Ranked guides sheet below
     uses one. A word is kept here because the marker names a row, not a
     verdict, and it stays legible in a CSV or a paste.) */
  if(S.exons&&S.exons.length) add(fr?"Exons":"Exons",
    [[fr?"Ciblé":"Targeted",fr?"Exon":"Exon",fr?"Transcrits":"Transcripts",fr?"Longueur":"Length",fr?"Codant":"Coding","% CDS","≢3","NMD",fr?"Domaines":"Domains",fr?"Score":"Score"]]
    .concat(S.exons.map(e=>[
      S.exon&&e.n===S.exon.n?(fr?"guides dessinés ici ▶":"guides designed here ▶")
        :(e.n===S.reco?(fr?"recommandé":"recommended"):""),
      e.n,`${e.nTx}/${e.nTot}`,e.len,e.cl,Math.round(100*e.pos)+"%",e.mod3?"oui":"non",e.nmdRisk?"risque":"ok",
      (e.dom||[]).map(d=>d.desc||d.type).join("; "),+e.score.toFixed(2)])));

  /* Two sheets, not one. A workbook sent to a colleague showed fourteen guides
     of which eleven were rejected, and nothing but a verdict column told them
     apart - the rejected ones are kept because a high S beside one shows what
     you would have ordered without the off-target check, but they are not what
     the file is for. The rejected sheet is offered UNTICKED. */
  const gRow=g=>[g.finalRank||"",g.notScored?"":+g.S.toFixed(1),(g.needG?"g":"")+g.spacer,g.pam,g.strand,
      g.rs2==null?"":Math.round(g.rs2),g.cfd==null?"":Math.round(g.cfd),g.mit==null?"":Math.round(g.mit),
      g.oofFinal==null?"":Math.round(g.oofFinal),g.mm?g.mm.join("/"):"",
      g.notScored?(fr?"non évalué":"not assessed"):(g.gateFail?(fr?"écarté ":"rejected ")+g.gateFail:(g.finalRank<=S.cfg.n?(fr?"choix ":"choice ")+g.finalRank:(fr?"réserve":"backup")))];
  const gHead=[[fr?"Rang":"Rank","S",`Spacer ${NUC(S.cfg&&S.cfg.nuc).spacer} nt`,"PAM",fr?"Brin":"Strand","RS2","CFD","MIT","OOF","0/1/2/3 MM",fr?"Verdict":"Verdict"]];
  if(S.final&&S.final.length){
    /* The guide the Sanger and RT-qPCR primers were actually designed from,
       filled green in the Spacer column. A ranked table of a dozen rows does
       not say which line the rest of the workbook rests on, and since the
       export question now lets the reader DESIGN FROM ANY GUIDE, it is no
       longer safe to assume it is the one ranked first. Matched on the raw
       spacer, not on the cell text, which carries a leading "g" when the U6
       promoter needs one. */
    const kept=S.final.filter(g=>g.finalRank);
    const from=[S.primers&&S.primers.spacer,S.qpcr&&S.qpcr.spacer].filter(Boolean);
    const gPaint=[];
    kept.forEach((g,i)=>{ if(from.indexOf(g.spacer)>=0) gPaint.push({r:i+1,c:2,level:"pass"}); });
    add(fr?"Guides classés":"Ranked guides",
        gHead.concat(kept.map(gRow)),false,gPaint);
    add(fr?"Guides écartés":"Rejected guides",
        gHead.concat(S.final.filter(g=>!g.finalRank).map(gRow)),true);
  }
  /* Same green mark on the un-ranked sheet. Without a CRISPOR file this is the
     only guide table the workbook has, and the reader's question is identical:
     which of these lines did the primers come from. */
  if(!(S.final&&S.final.length)&&S.guides&&S.guides.length){
    const from=[S.primers&&S.primers.spacer,S.qpcr&&S.qpcr.spacer].filter(Boolean);
    const cPaint=[];
    S.guides.forEach((g,i)=>{ if(from.indexOf(g.spacer)>=0) cPaint.push({r:i+1,c:2,level:"pass"}); });
    add(fr?"Guides candidats":"Candidate guides",
      [[fr?"Rang":"Rank",fr?"Brin":"Strand",`Spacer ${NUC(S.cfg&&S.cfg.nuc).spacer} nt`,"PAM","GC %","OOF",fr?"Coupure":"Cut",fr?"Critères":"Gates"]]
      .concat(S.guides.map(g=>[g.rank,g.strand,(g.needG?"g":"")+g.spacer,g.pam,Math.round(g.gc),g.oof==null?"":Math.round(g.oof),g.cut+1,(g.fails.concat(g.warns||[]).join(",")||"ok")])),
      false,cPaint);
  }

  /* Which guide these primers validate, on the first line. The sheet listed
     sequences, Tm and amplicon sizes and never named the spacer: in a workbook
     sent to a colleague the link between "choix n° 1" and these oligos existed
     only in the order of the tabs. Above the header rather than as a column,
     because it is one fact about the whole sheet, not a value per row. */
  const forGuide=sp=>sp?[[fr?"Guide validé":"Guide validated",sp]]:[];
  /* Where the result on THIS sheet came from.
     The Summary takes its gene and assembly from S.cfg; the Sanger, qPCR and
     Excision sheets were built with neither. So a workbook whose Summary says
     TP53 could carry CFTR primers with the string CFTR appearing nowhere in
     it - the tabs keep their own results, and a reader who changes gene
     between two designs gets both in one file with only one of them named.
     Found by an outside review. The validated guide helped identify which
     spacer was used; it does not say what gene it was in.
     Each independent result now names its own gene and assembly, and says so
     in the cell when they are not the project's - the reader has to see the
     disagreement without comparing two sheets. */
  const provenance=(R,sp)=>{
    if(!R) return forGuide(sp);
    const g=R.gene||"", asm=R.species||"";
    const odd=(a,b)=>a&&b&&a!==b;
    const rows=[[fr?"Gène de cette feuille":"Gene for this sheet",
      g+(odd(g,gene)?(fr?` — ATTENTION : ce n'est pas le gène du projet (${gene})`
                        :` — WARNING: not the project gene (${gene})`):"")]];
    const pAsm=(S.cfg&&S.cfg.species)||"";
    rows.push([fr?"Assemblage de cette feuille":"Assembly for this sheet",
      asm+(odd(asm,pAsm)?(fr?` — ATTENTION : pas celui du projet (${pAsm})`
                            :` — WARNING: not the project assembly (${pAsm})`):"")]);
    if(R.ref) rows.push([fr?"Transcrit de référence":"Reference transcript",R.ref]);
    if(R.chrom) rows.push([fr?"Chromosome":"Chromosome",R.chrom]);
    return rows.concat(forGuide(sp));
  };
  /* A Tm column is not reproducible without the concentration it was computed
     at: the number moves about 2 C between 50 and 250 nM, which is the whole
     reason that became a control. Every sheet here that prints a Tm carries
     this line. */
  const tmCond=()=>[[fr?"Concentration d'amorce":"Primer concentration",primerNmWords(fr)]];

  /* This workbook builds its own, shorter Sanger sheet rather than calling the
     sanger() builder, because the builder honours the pair ticks and a project
     file wants every pair. It still has to carry the same three judgements as
     the per-tab export - which pair this is, and each primer's 3' end - or the
     two files disagree about the only non-measurement on the page. */
  if(S.primers&&S.primers.picked){
    const P=S.primers, term=(k,a)=>glLegend([k],fr,a?{[k]:a}:null)[0].term;
    const used=[], note=k=>{ if(used.indexOf(k)<0) used.push(k); return k; };
    const head=[fr?"Paire":"Pair",fr?"Statut":"Status",fr?"Sens":"Direction",fr?"Séquence 5'->3'":"Sequence 5'->3'","Tm","GC %",fr?"Extrémité 3'":"3' end",fr?"Plus longue répétition":"Longest run",fr?"Amplicon":"Amplicon",fr?"Coupure depuis F":"Cut from F",fr?"Hybridation":"Annealing"];
    const lead=provenance(P,P.spacer).concat(tmCond()), body=[], paint=[];
    let r=lead.length+1;
    P.picked.forEach((p,i)=>{
      const ta=Math.round(Math.min(p.F.tm,p.R.tm)+taBoost(P.pol));
      const sk=i===0?"reco":(P.independent?"fallback":"variant");
      [["FORWARD",p.F,p.toCut,ta+" C"],["REVERSE",p.R,"",""]].forEach(([lab,pr,cut,an])=>{
        const hot=pr.run>=END_RUN_MIN;
        body.push([i+1,term(note(sk)),lab,pr.seq,+pr.tm.toFixed(1),Math.round(pr.gc),
                   term(note(pr.clamp?"clamp":"noclamp")),hot?term(note("run"),pr.run):pr.run,p.amp,cut,an]);
        paint.push({r,c:1,level:sk==="reco"?"pass":(sk==="fallback"?"mut":"warn")},
                   {r,c:6,level:pr.clamp?"pass":"mut"});
        if(hot) paint.push({r,c:7,level:"warn"});
        r++;
      });
    });
    const aoa=lead.concat([head],body);
    const gl=glossaryBlock(used,fr,aoa.length);
    add(fr?"Primers Sanger":"Sanger primers",aoa.concat(gl.rows),false,paint.concat(gl.paint));
  }

  /* Looking at this sheet beside the card on screen: "add amplicon
     size in the export sheet, as well as jonction exons if there is etc".
     The card states eleven things about a pair; this sheet carried six. The
     amplicon and the junction were there, but the length in nucleotides, the
     Tm spread, how the junction is crossed, how far downstream of the cut the
     pair sits, and the three judgements the chips make were not - so a reader
     with only the file could not tell an amplicon that merely spans a junction
     from a primer that sits astride it, which is the whole point of the
     design. Everything on the card is now in the row. */
  if(S.qpcr&&S.qpcr.picked&&S.qpcr.picked.length&&S.qpcr.chem!=="probe"){
    const Q=S.qpcr, term=(k,a)=>glLegend([k],fr,a?{[k]:a}:null)[0].term;
    const used=[], note=k=>{ if(used.indexOf(k)<0) used.push(k); return k; };
    const head=[fr?"Paire":"Pair",fr?"Statut":"Status",fr?"Sens":"Direction",
      fr?"Séquence 5'->3'":"Sequence 5'->3'",fr?"Longueur nt":"Length nt","Tm","GC %",
      fr?"Extrémité 3'":"3' end",fr?"Plus longue répétition":"Longest run",fr?"ΔTm °C":"ΔTm °C",
      fr?"Amplicon ADNc pb":"cDNA amplicon bp",fr?"Jonction exons":"Exon junction",
      fr?"Franchissement":"How it is crossed",fr?"Appariement 3′ nt":"3′ match nt",
      fr?"Produit ADNg pb":"gDNA product bp",fr?"Discrimination ADNg":"gDNA discrimination",
      fr?"En aval de la coupure nt":"Downstream of cut nt"];
    /* SYBR Green, said in the file. These primers are designed for an
       intercalating dye and for nothing else: an assay read with a hydrolysis
       probe needs a probe designed with them, and a reader opening this sheet
       six months later has no other way to know which it was. The tab refuses
       to design at all under "probe", so the value is not a guess. */
    const lead=provenance(Q,Q.spacer)
      .concat([[fr?"Chimie":"Chemistry",fr?"SYBR Green — amorces conçues pour cette chimie"
                                          :"SYBR Green — primers designed for this chemistry"]])
      .concat(tmCond()), body=[], paint=[];
    let r=lead.length+1;
    Q.picked.forEach((p,i)=>{
      const sk=i===0?"reco":(p.independent?"fallback":"variant");
      const jk=p.spanning?"spansPrimer":"spans";
      const dTm=+Math.abs(p.F.tm-p.R.tm).toFixed(1);
      [["FORWARD",p.F,true],["REVERSE",p.R,false]].forEach(([lab,pr,first])=>{
        const hot=pr.run>=END_RUN_MIN;
        body.push([i+1,term(note(sk)),lab,pr.seq,pr.seq.length,+pr.tm.toFixed(1),Math.round(pr.gc),
          term(note(pr.clamp?"clamp":"noclamp")),hot?term(note("run"),pr.run):pr.run,
          first?dTm:"", first?p.amp:"", first?`${p.J.leftExon}-${p.J.rightExon}`:"",
          first?term(note(jk)):"", first?(p.run3==null?"":p.run3):"",
          first?(p.gBlock?(fr?"aucun":"none"):p.gSize):"", first?gShort(p,fr):"",
          first?(p.dCut==null?"":p.dCut):""]);
        paint.push({r,c:1,level:sk==="reco"?"pass":(sk==="fallback"?"mut":"warn")},
                   {r,c:7,level:pr.clamp?"pass":"mut"});
        if(hot) paint.push({r,c:8,level:"warn"});
        if(first) paint.push({r,c:12,level:p.spanning?"pass":"warn"});
        r++;
      });
    });
    const aoa=lead.concat([head],body);
    const gl=glossaryBlock(used,fr,aoa.length);
    add(fr?"Amorces qPCR":"qPCR primers",aoa.concat(gl.rows),false,paint.concat(gl.paint));
  }

  if(S.qpcr&&S.qpcr.chem==="probe"&&S.qpcr.okJunc) add(fr?"Jonctions qPCR":"qPCR junctions",
    [[fr?"Exons":"Exons",fr?"nt après coupure":"nt after cut",fr?"Position ARNm":"mRNA position",fr?"Coordonnée":"Coordinate",fr?"Intron":"Intron"]]
    .concat(S.qpcr.okJunc.map(J=>[`${J.left}-${J.right}`,J.dCut,J.mPos,`${S.qpcr.chrom}:${J.gPos}`,J.intron])));

  /* The screening primers go in the sheet that states their products.
     It printed the wild-type and deleted sizes and neither oligo, nor either
     Tm - and they appear nowhere else in this workbook, so a reader who took
     the whole-project route got the predicted result of the screening
     experiment and no way to order it. The per-tab builder in io/export.js
     keeps them; the shorter project copy dropped them. Found by an outside
     review. */
  if(S.exc&&S.exc.picked) add(fr?"Excision":"Excision",
    provenance(S.exc,null).concat(tmCond()).concat(
    [[fr?"Paire":"Pair",fr?"Guide":"Guide",fr?"Spacer":"Spacer","PAM",fr?"Brin":"Strand","GC %",fr?"Coupure":"Cut",fr?"Délétion":"Deletion",fr?"PCR sauvage":"PCR WT",fr?"PCR délété":"PCR deleted",
      fr?"Amorce criblage 5'->3'":"Screening primer 5'->3'","Tm","GC %"]]
    .concat(S.exc.picked.flatMap((p,i)=>[
      /* The SECOND copy of this column. "amont"/"aval" named the genomic
         side while reading as a transcript direction, so on a minus-strand
         gene the two were swapped - and the single-sheet export in
         io/export.js was fixed while this one, the sheet inside the project
         workbook, kept the old labels. Caught by reading the bytes the page
         actually writes, not the diff. The neighbouring exon says the same
         thing on either strand, and it is what the screen shows. */
      [i+1,fr?`côté exon ${S.exc.prev.n}`:`exon ${S.exc.prev.n} side`,(p.g1.needG?"g":"")+p.g1.spacer,p.g1.pam,p.g1.strand,Math.round(p.g1.gc),p.g1.cut+1,p.del,p.pcr?p.pcr.wt:"",p.pcr?p.pcr.mut:"",
       p.pcr?"FORWARD "+p.pcr.F.seq:"",p.pcr?+p.pcr.F.tm.toFixed(1):"",p.pcr?Math.round(p.pcr.F.gc):""],
      [i+1,fr?`côté exon ${S.exc.next.n}`:`exon ${S.exc.next.n} side`,(p.g2.needG?"g":"")+p.g2.spacer,p.g2.pam,p.g2.strand,Math.round(p.g2.gc),p.g2.cut+1,"","","",
       p.pcr?"REVERSE "+p.pcr.R.seq:"",p.pcr?+p.pcr.R.tm.toFixed(1):"",p.pcr?Math.round(p.pcr.R.gc):""]]))));

  /* Base editing, prime editing and the guide check were missing from the
     whole-project workbook: their tabs produced results that the Export
     button silently dropped. Same builders as the per-tab download, so the
     columns cannot drift apart. */
  ["base","prime","guide"].forEach(k=>{ const sh=sheetFor(k); if(sh) add(sh.sheet,sh.aoa,false,sh.paint); });

  return out;
}

/* `pick` is the list of sheet names the reader ticked; without it, everything.
   `anchor` is the control they pressed, so the thank-you box still has somewhere
   to appear now that the header Export button is gone. */
export function exportProject(pick,anchor){
  const fr=S.lang==="fr";
  if(typeof XLSX==="undefined"){ alert("XLSX"); return; }
  let sheets=projectSheets();
  /* An ABSENT selection means everything - the button that exports without
     asking. An EMPTY one is a different request: the reader opened the
     question and unticked every line. The guard used to be
     `if(pick && pick.length)`, so unticking everything and clicking Download
     wrote the whole workbook, sheets that are offered unticked included.
     Found by an outside review. The two are now told apart by whether an
     array was passed at all. */
  if(Array.isArray(pick)) sheets=sheets.filter(x=>pick.indexOf(x.name)>=0);
  if(!sheets.length){ say("st1",(fr)=>fr
    ? (Array.isArray(pick)&&!pick.length
        ? "Aucune feuille cochée : rien n'a été exporté. Cochez au moins une ligne."
        : "Rien \u00e0 exporter : lancez d'abord une analyse.")
    : (Array.isArray(pick)&&!pick.length
        ? "No sheet ticked: nothing was exported. Tick at least one line."
        : "Nothing to export: run an analysis first."),true); return; }
  const gene=(S.cfg&&S.cfg.gene)||($("gene")&&$("gene").value)||"projet";
  const wb=XLSX.utils.book_new();
  sheets.forEach(s=>{
    const ws=XLSX.utils.aoa_to_sheet(s.aoa);
    ws["!cols"]=fitCols(s.aoa);
    /* The project workbook shows the same colours as the single-sheet export:
       one sheet exported alone and the same sheet inside the project file must
       not disagree about what is flagged. */
    paintSheet(ws,s.paint);
    XLSX.utils.book_append_sheet(wb,ws,s.name);
  });
  try{
    XLSX.writeFile(wb,`${gene}_crispr-design_${today()}.xlsx`);
    if(anchor&&anchor.parentNode) thanks(anchor);
  }
  catch(e){ say("st1",(fr)=>F().dlBlocked,true); }
}
