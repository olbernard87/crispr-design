/* The gDNA verdict comes from the bio layer, not from four branches of its own.
   The copy that used to live here had drifted: it ignored gTm and labelled the
   most dangerous pair type - a genomic product the same length as the cDNA -
   with the single word "none", dropping the DNase instruction the screen gave.
   io/ may import bio/, which is why the shared decision lives there. */
import {gShort} from "../bio/gdna.js";
import {NUC} from "../bio/nucleases.js";
import {$, say} from "../core/dom.js";
import {F} from "../core/i18n.js";
import {S} from "../core/state.js";
import {fitCols, glossaryBlock, paintSheet, sheetFor, versionLabel} from "./export.js";
import {legend as glLegend} from "../core/glossary.js";
import {thanks} from "../ui/thanks.js";
import {END_RUN_MIN, taBoost} from "../bio/primers.js";

/* The sheets the whole-session workbook would contain, built but not written.
   Separated from the download so the export button can SAY what it is about to
   include - the per-tab button and this one wrote two different things and
   nothing on screen said so - and so the two can never disagree about what the
   project holds: there is one list, and the writer below consumes it. */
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
  const now=new Date().toISOString().slice(0,16).replace("T"," ");

  add(fr?"Résumé":"Summary",[
    [fr?"Champ":"Field",fr?"Valeur":"Value"],
    [fr?"Gène":"Gene",gene],
    [fr?"Espèce":"Species",(S.cfg&&S.cfg.species)||$("species").value],
    [fr?"Annotation":"Annotation",S.src||""],
    [fr?"Transcrit de référence":"Reference transcript",(S.ref&&S.ref.name)||""],
    [fr?"Exon ciblé":"Target exon",S.exon?S.exon.n:""],
    [fr?"Exon recommandé":"Recommended exon",S.reco||""],
    ["UniProt",(S.dom&&S.dom.ok)?`${S.dom.acc} (${S.dom.len} aa, ${S.dom.n} ${fr?"éléments":"elements"})`:(fr?"non appliqué":"not applied")],
    [fr?"Délivrance":"Delivery",(S.cfg&&S.cfg.deliv)||""],
    [fr?"Nucléase":"Nuclease",(S.cfg&&S.cfg.nuc)||""],
    [fr?"Généré le":"Generated",now],
    [fr?"Outil":"Tool","crispr-design.fr"],
    /* Which code produced this workbook. Without it a file found months later
       cannot be attributed to the rules that made it, and those rules have
       already changed once. */
    [fr?"Version du site":"Site version",versionLabel()]
  ]);

  /* Nineteen rows of exons and nothing saying which one the guides came from:
     the Summary names it, but the sheet a reader scrolls does not. First column,
     so it is seen before the numbers. Excel cell colours are out of reach -
     SheetJS's community build writes no styles - so it is a word, not a fill. */
  if(S.exons&&S.exons.length) add(fr?"Exons":"Exons",
    [[fr?"Ciblé":"Targeted",fr?"Exon":"Exon",fr?"Transcrits":"Transcripts",fr?"Longueur":"Length",fr?"Codant":"Coding","% CDS","≢3","NMD",fr?"Domaines":"Domains",fr?"Score":"Score"]]
    .concat(S.exons.map(e=>[
      S.exon&&e.n===S.exon.n?(fr?"◀ guides dessinés ici":"◀ guides designed here")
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
    add(fr?"Guides classés":"Ranked guides",
        gHead.concat(S.final.filter(g=>g.finalRank).map(gRow)));
    add(fr?"Guides écartés":"Rejected guides",
        gHead.concat(S.final.filter(g=>!g.finalRank).map(gRow)),true);
  }
  if(!(S.final&&S.final.length)&&S.guides&&S.guides.length) add(fr?"Guides candidats":"Candidate guides",
    [[fr?"Rang":"Rank",fr?"Brin":"Strand",`Spacer ${NUC(S.cfg&&S.cfg.nuc).spacer} nt`,"PAM","GC %","OOF",fr?"Coupure":"Cut",fr?"Critères":"Gates"]]
    .concat(S.guides.map(g=>[g.rank,g.strand,(g.needG?"g":"")+g.spacer,g.pam,Math.round(g.gc),g.oof==null?"":Math.round(g.oof),g.cut+1,(g.fails.concat(g.warns||[]).join(",")||"ok")])));

  /* Which guide these primers validate, on the first line. The sheet listed
     sequences, Tm and amplicon sizes and never named the spacer: in a workbook
     sent to a colleague the link between "choix n° 1" and these oligos existed
     only in the order of the tabs. Above the header rather than as a column,
     because it is one fact about the whole sheet, not a value per row. */
  const forGuide=sp=>sp?[[fr?"Guide validé":"Guide validated",sp]]:[];

  /* This workbook builds its own, shorter Sanger sheet rather than calling the
     sanger() builder, because the builder honours the pair ticks and a project
     file wants every pair. It still has to carry the same three judgements as
     the per-tab export - which pair this is, and each primer's 3' end - or the
     two files disagree about the only non-measurement on the page. */
  if(S.primers&&S.primers.picked){
    const P=S.primers, term=(k,a)=>glLegend([k],fr,a?{[k]:a}:null)[0].term;
    const used=[], note=k=>{ if(used.indexOf(k)<0) used.push(k); return k; };
    const head=[fr?"Paire":"Pair",fr?"Statut":"Status",fr?"Sens":"Direction",fr?"Séquence 5'->3'":"Sequence 5'->3'","Tm","GC %",fr?"Extrémité 3'":"3' end",fr?"Plus longue répétition":"Longest run",fr?"Amplicon":"Amplicon",fr?"Coupure depuis F":"Cut from F",fr?"Hybridation":"Annealing"];
    const lead=forGuide(P.spacer), body=[], paint=[];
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

  if(S.qpcr&&S.qpcr.picked&&S.qpcr.chem!=="probe") add(fr?"Amorces qPCR":"qPCR primers",
    forGuide(S.qpcr.spacer).concat([[fr?"Paire":"Pair",fr?"Sens":"Direction",fr?"Séquence 5'->3'":"Sequence 5'->3'","Tm","GC %",fr?"Amplicon ADNc":"cDNA amplicon",fr?"Jonction":"Junction",fr?"Appariement 3′ nt":"3′ match nt",fr?"Produit ADNg":"gDNA product",fr?"Discrimination ADNg":"gDNA discrimination"]]
    .concat(S.qpcr.picked.flatMap((p,i)=>[
      [i+1,"FORWARD",p.F.seq,+p.F.tm.toFixed(1),Math.round(p.F.gc),p.amp,`${p.J.leftExon}-${p.J.rightExon}`,
       p.run3==null?"":p.run3,p.gBlock?(fr?"aucun":"none"):p.gSize,
       gShort(p,fr)],
      [i+1,"REVERSE",p.R.seq,+p.R.tm.toFixed(1),Math.round(p.R.gc),"","","","",""]]))));

  if(S.qpcr&&S.qpcr.chem==="probe"&&S.qpcr.okJunc) add(fr?"Jonctions qPCR":"qPCR junctions",
    [[fr?"Exons":"Exons",fr?"nt après coupure":"nt after cut",fr?"Position ARNm":"mRNA position",fr?"Coordonnée":"Coordinate",fr?"Intron":"Intron"]]
    .concat(S.qpcr.okJunc.map(J=>[`${J.left}-${J.right}`,J.dCut,J.mPos,`${S.qpcr.chrom}:${J.gPos}`,J.intron])));

  if(S.exc&&S.exc.picked) add(fr?"Excision":"Excision",
    [[fr?"Paire":"Pair",fr?"Guide":"Guide",fr?"Spacer":"Spacer","PAM",fr?"Brin":"Strand","GC %",fr?"Coupure":"Cut",fr?"Délétion":"Deletion",fr?"PCR sauvage":"PCR WT",fr?"PCR délété":"PCR deleted"]]
    .concat(S.exc.picked.flatMap((p,i)=>[
      [i+1,fr?"amont":"upstream",(p.g1.needG?"g":"")+p.g1.spacer,p.g1.pam,p.g1.strand,Math.round(p.g1.gc),p.g1.cut+1,p.del,p.pcr?p.pcr.wt:"",p.pcr?p.pcr.mut:""],
      [i+1,fr?"aval":"downstream",(p.g2.needG?"g":"")+p.g2.spacer,p.g2.pam,p.g2.strand,Math.round(p.g2.gc),p.g2.cut+1,"","",""]])));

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
  if(pick&&pick.length) sheets=sheets.filter(x=>pick.indexOf(x.name)>=0);
  if(!sheets.length){ say("st1",(fr)=>fr?"Rien \u00e0 exporter : lancez d'abord une analyse.":"Nothing to export: run an analysis first.",true); return; }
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
    XLSX.writeFile(wb,`${gene}_crispr-design_${new Date().toISOString().slice(0,10)}.xlsx`);
    if(anchor&&anchor.parentNode) thanks(anchor);
  }
  catch(e){ say("st1",(fr)=>F().dlBlocked,true); }
}
