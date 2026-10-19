import {NUC} from "../bio/nucleases.js";
import {bp, siteGeom} from "../core/i18n.js";
import {S} from "../core/state.js";
import {VERSION} from "../version.js";
import {taBoost} from "../bio/primers.js";
import {refHowLabel} from "../bio/model.js";

export function tableRows(){
  const fr=S.lang==="fr";
  const hdr=fr
   ?["Rang","Verdict","Score S","Gène","Espèce","Génome","Exon","Transcrits ciblés","Longueur exon","% CDS","Brin","Chrom","Coupure (1-based)",`Spacer ${NUC(S.cfg.nuc).spacer} nt À COMMANDER`,"PAM NGG — NE PAS COMMANDER","GC %","Doench RS2","CFD spec","MIT spec","Out-of-frame","Off-targets 0/1/2/3 MM","Off-targets exoniques à 3 MM","Délivrance","Nucléase","Source des scores"]
   :["Rank","Verdict","Score S","Gene","Species","Genome","Exon","Transcripts hit","Exon length","% CDS","Strand","Chrom","Cut (1-based)",`Spacer ${NUC(S.cfg.nuc).spacer} nt TO ORDER`,"PAM NGG — DO NOT ORDER","GC %","Doench RS2","CFD spec","MIT spec","Out-of-frame","Off-targets 0/1/2/3 MM","Exonic off-targets at 3 MM","Delivery","Nuclease","Score source"];
  /* Every RANKED guide, not just the first cfg.n. The screen tells the user
     "les prédicteurs on-target sont faibles : la réserve existe pour ça", and
     then the file they actually order from silently dropped every backup -
     so the one artefact that leaves the browser contradicted the advice given
     beside it. The Verdict column carries the distinction instead, which is
     also what the screen shows. Guides that failed a gate stay out: those are
     rejected, not ranked. */
  const keep=S.final.filter(g=>g.finalRank).sort((a,b)=>a.finalRank-b.finalRank);
  const rows=keep.map(g=>[
    g.finalRank,
    g.finalRank<=S.cfg.n ? (fr?`choix n° ${g.finalRank}`:`choice ${g.finalRank}`)
                         : (fr?"réserve":"backup"),
    +g.S.toFixed(1), S.cfg.gene, {hg38:"Homo sapiens",mm39:"Mus musculus",rn7:"Rattus norvegicus"}[S.cfg.species], S.cfg.species,
    S.exon.n, `${S.exon.nTx}/${S.exon.nTot}`, S.exon.len, Math.round(100*S.exon.pos)+"%",
    g.strand, S.ref.chrom, g.cut+1,
    (g.needG?"g":"")+g.spacer, g.pam, Math.round(g.gc),
    g.rs2==null?"":Math.round(g.rs2), g.cfd==null?"":Math.round(g.cfd), g.mit==null?"":Math.round(g.mit),
    g.oofFinal==null?"":Math.round(g.oofFinal), g.mm?g.mm.join("/"):(g.offTotal!=null?"total "+g.offTotal:""),
    /* The count alone is not the actionable part: the screen shows
       "3MM exon. STAC" and the paralogue's NAME is what tells you whether the
       off-target matters. Carry it into the file too. */
    g.exon3==null?"":(g.exon3+((g.exon3Genes&&g.exon3Genes.length)?" ("+g.exon3Genes.join(", ")+")":"")),
    S.cfg.deliv==="u6"?"U6 (plasmide/lentivirus)":"RNP", NUC(S.cfg.nuc).label,
    "CRISPOR + crispr-design.fr"
  ]);
  return [hdr].concat(rows);
}

/* ------------------------------------------------------------------ *
 *  Per-tab Excel export.
 *
 *  Every tab produces a table on screen; until now only Design and
 *  RT-qPCR could hand it over as a file, and the header Export button
 *  (exportProject) was the only other route — invisible from inside a
 *  tab. Each builder below returns a plain array-of-arrays plus the
 *  sheet and file names, so the download and the clipboard copy share
 *  one code path and the columns can never drift apart.
 *
 *  Each sheet repeats its own context (gene, species, transcript…)
 *  because a downloaded file is read months later, detached from the
 *  session that produced it.
 * ------------------------------------------------------------------ */

const SPECIES={hg38:"Homo sapiens",mm39:"Mus musculus",rn7:"Rattus norvegicus"};
const n1=v=>v==null?"":Math.round(v);
const d1=v=>v==null?"":+(+v).toFixed(1);

/* Column widths, computed from the content, for every workbook this site
   writes. Measured on a real HMMR project file: not one of its twelve sheets
   carried a width, so Excel used its 8.43-character default and cut the spacer
   column - 20 to 27 characters - in half. A reader cannot check a guide they
   cannot read, and widening a column by hand is not something to ask of someone
   opening a file a colleague sent them.
   Width is taken from the LONGEST CELL, not from the header: "Spacer 20 nt" is
   twelve characters and the sequence under it is twenty. Floor 10 so a one-digit
   column still shows its title, cap 60 so a long donor oligo stays on screen
   without one column pushing every other off it.
   The margin is 4, not 2. Excel's width unit counts characters OF THE WORKBOOK'S
   DEFAULT FONT, and SheetJS's community build cannot declare one, so the reader's
   own default applies - Calibri 11 on older installs, Calibri 12 or Aptos Narrow
   12 on current ones. Seen in a real Excel at Calibri 12: a column asked for 22
   showed about 20.2 characters and clipped the last base of four 20 nt spacers.
   Four characters of slack covers that spread; a spacer missing its last base is
   a wasted synthesis, and no column is unreadable for being two units wide. */
/* The version string every sheet carries. It was written out inline in each
   builder, five copies of the same expression, and the project workbook had no
   copy at all - so the one file a colleague actually receives was the one that
   could not say which code produced it. One function, one wording. */
export function versionLabel(){
  return (VERSION.version!=="0.0.0"?"v"+VERSION.version+" ":"")
         +"build "+VERSION.build+" ("+VERSION.date+")";
}

export function fitCols(aoa){
  const w=[];
  (aoa||[]).forEach(r=>(r||[]).forEach((c,i)=>{
    const n=String(c==null?"":c).length+4;
    w[i]=Math.max(w[i]||10,Math.min(60,n));
  }));
  return w.map(wch=>({wch}));
}

/** The two buttons every tab shows under its results. */
export function xlRow(kind,fr){
  return `<div class="row" style="margin-top:12px">
    <button class="btn" type="button" data-xl="${kind}" data-xlmode="dl">${
      fr?"Télécharger le fichier Excel":"Download the Excel file"}</button>
    <button class="btn ghost" type="button" data-xl="${kind}" data-xlmode="copy">${
      fr?"Copier le tableau":"Copy the table"}</button>
  </div>`;
}

function sanger(fr){
  const P=S.primers; if(!P||!P.picked||!P.picked.length) return null;
  const ctx=[
    [fr?"Gène":"Gene",P.gene],[fr?"Espèce":"Species",SPECIES[P.species]||P.species],
    [fr?"Génome":"Genome",P.species],[fr?"Chromosome":"Chromosome",P.chrom],
    /* P.cut is an index inside the fetched window, not a coordinate. This
       cell used to export it raw, under the same label the Design sheet uses
       for a real genomic coordinate, two rows below the chromosome - so the
       workbook named chr12 and then gave a position a few thousand bases in,
       off by winA, which is loc.start - SANGER_PAD. On SCNN1A that is 3 447
       written where 6 363 447 belongs. The screen has always shown
       winA+cut+1; the workbook now shows the same number. */
    [fr?"Coupure (1-based)":"Cut (1-based)",P.winA+P.cut+1],
    [fr?"Spacer encadré":"Bracketed spacer",P.spacer],
    [fr?"Nucléase déduite":"Nuclease inferred",P.site?siteGeom(P.site,fr):""],
    [fr?"Nucléases compatibles":"Compatible nucleases",P.site?P.site.labels.join(", "):""],
    [fr?"Polymérase":"Polymerase",P.pol==="q5"?"Q5 / haute-fidélité":"Taq"],
    [fr?"Paires exportées":"Pairs exported",
     (Array.isArray(P.chosen)?P.chosen:P.picked.map((_,i)=>i)).map(i=>i+1).join(", ")],
    [fr?"Écart entre sites d'hybridation":"Annealing-site separation",P.sep==null?"":P.sep+" "+bp()],
    [fr?"Paires indépendantes":"Independent pairs",
     P.sep==null?"":(P.independent?(fr?"oui":"yes"):(fr?"non — variantes du même amplicon":"no — variants of one amplicon"))],
    [fr?"Lecture":"Read out","ICE / TIDE (Synthego / Desktop Genetics)"],
    [fr?"Outil":"Tool","crispr-design.fr"],
    /* Which code produced these numbers, and when. The Tm parameters of
       this tool have already changed once; a workbook that does not say
       which build it came from cannot be reproduced. */
    [fr?"Version du site":"Site version",versionLabel()],
    [fr?"Date d'export":"Exported on",new Date().toISOString().slice(0,10)],[]
  ];
  const hdr=fr
   ?["Paire","Sens","Séquence 5'->3'","Longueur","Tm (°C)","GC %","Amplicon (pb)","Coupure depuis F (pb)","Hybridation (°C)"]
   :["Pair","Direction","Sequence 5'->3'","Length","Tm (°C)","GC %","Amplicon (bp)","Cut from F (bp)","Annealing (°C)"];
  /* Only the ticked pairs, and numbered as they are on screen: filtering
     with the loop index would renumber pair 3 as pair 1 in the file, so the
     workbook and the page would disagree about which oligo is which. */
  const chosen=Array.isArray(P.chosen)?P.chosen:null;
  if(chosen&&!chosen.length) return {error:"pick", status:"stP"};
  const rows=P.picked.flatMap((p,i)=>{
    if(chosen&&chosen.indexOf(i)<0) return [];
    const ta=Math.round(Math.min(p.F.tm,p.R.tm)+taBoost(P.pol));
    return [[i+1,"FORWARD",p.F.seq,p.F.seq.length,d1(p.F.tm),n1(p.F.gc),p.amp,p.toCut,ta],
            [i+1,"REVERSE",p.R.seq,p.R.seq.length,d1(p.R.tm),n1(p.R.gc),p.amp,"",ta]];
  });
  return {aoa:ctx.concat([hdr],rows), sheet:fr?"Primers Sanger":"Sanger primers",
          file:`${P.gene}_sanger_primers_${P.species}.xlsx`, status:"stP"};
}

function excision(fr){
  const E=S.exc; if(!E||!E.picked||!E.picked.length) return null;
  const ctx=[
    [fr?"Gène":"Gene",E.gene],[fr?"Espèce":"Species",SPECIES[E.species]||E.species],
    [fr?"Génome":"Genome",E.species],[fr?"Chromosome":"Chromosome",E.chrom],
    [fr?"Exon ciblé":"Target exon",E.target?E.target.n:""],
    [fr?"Transcrits du gène":"Gene transcripts",E.nTx],
    [fr?"Nucléase":"Nuclease",E.nucLabel||""],
    [fr?"Délivrance":"Delivery",E.deliv==="u6"?"U6 (plasmide/lentivirus)":"RNP"],
    [fr?"Fenêtre de délétion (pb)":"Deletion window (bp)",E.delMin==null?"":`${E.delMin}-${E.delMax}`],
    /* The primer columns repeat per pair, which in a sheet is right - each row
       stands alone - but it reads as three couples to order when it is one. */
    [fr?"Amorces de criblage":"Screening primers", E.pcrShared
      ? (fr?`identiques pour les ${E.picked.length} paires — un seul couple à commander`
           :`identical for all ${E.picked.length} pairs — one couple to order`)
      : (fr?"différentes selon la paire":"different for each pair")],
    [fr?"Annotation":"Annotation",E.src||""],
    [fr?"Outil":"Tool","crispr-design.fr"],
    /* Which code produced these numbers, and when. The Tm parameters of
       this tool have already changed once; a workbook that does not say
       which build it came from cannot be reproduced. */
    [fr?"Version du site":"Site version",versionLabel()],
    [fr?"Date d'export":"Exported on",new Date().toISOString().slice(0,10)],[]
  ];
  const hdr=fr
   ?["Paire","Guide","Spacer À COMMANDER","PAM — NE PAS COMMANDER","Brin","GC %","Coupure (1-based)",
     "Délétion (pb)","Amorce PCR 5'->3'","Tm (°C)","Produit sauvage (pb)","Produit délété (pb)"]
   :["Pair","Guide","Spacer TO ORDER","PAM — DO NOT ORDER","Strand","GC %","Cut (1-based)",
     "Deletion (bp)","PCR primer 5'->3'","Tm (°C)","WT product (bp)","Deleted product (bp)"];
  const rows=E.picked.flatMap((p,i)=>[
    [i+1,fr?"amont":"upstream",(p.g1.needG?"g":"")+p.g1.spacer,p.g1.pam,p.g1.strand,n1(p.g1.gc),p.g1.cut+1,
     p.del,p.pcr?p.pcr.F.seq:"",p.pcr?d1(p.pcr.F.tm):"",p.pcr?p.pcr.wt:"",p.pcr?p.pcr.mut:""],
    [i+1,fr?"aval":"downstream",(p.g2.needG?"g":"")+p.g2.spacer,p.g2.pam,p.g2.strand,n1(p.g2.gc),p.g2.cut+1,
     "",p.pcr?p.pcr.R.seq:"",p.pcr?d1(p.pcr.R.tm):"","",""]]);
  return {aoa:ctx.concat([hdr],rows), sheet:fr?"Excision":"Excision",
          file:`${E.gene}_excision_${E.species}.xlsx`, status:"stE"};
}

function baseEdit(fr){
  const B=S.base; if(!B||!B.hits||!B.hits.length) return null;
  const ctx=[
    [fr?"Gène":"Gene",B.gene],[fr?"Espèce":"Species",SPECIES[B.species]||B.species],
    [fr?"Génome":"Genome",B.species],[fr?"Chromosome":"Chromosome",B.chrom],
    [fr?"Transcrit de référence":"Reference transcript",B.ref],
    [fr?"Stratégie":"Strategy",B.strat],
    [fr?"Éditeur":"Editor",B.editor.toUpperCase()+(B.editorName?" ("+B.editorName+")":"")],
    [fr?"Fenêtre d'édition":"Editing window",B.window?`${B.window[0]}-${B.window[1]}`:""],
    [fr?"PAM autorisé":"PAM allowed",B.pamKind],
    [fr?"Candidats évalués":"Candidates assessed",B.nCand],
    [fr?"Outil":"Tool","crispr-design.fr"],
    /* Which code produced these numbers, and when. The Tm parameters of
       this tool have already changed once; a workbook that does not say
       which build it came from cannot be reproduced. */
    [fr?"Version du site":"Site version",versionLabel()],
    [fr?"Date d'export":"Exported on",new Date().toISOString().slice(0,10)],[]
  ];
  const hdr=fr
   ?["#","Spacer À COMMANDER","PAM — NE PAS COMMANDER","Brin","Position éditée","Bystanders","Nb bystanders",
     "Effet","Acide aminé","Exon","Risque NMD","GC %"]
   :["#","Spacer TO ORDER","PAM — DO NOT ORDER","Strand","Edited position","Bystanders","Bystander count",
     "Effect","Amino acid","Exon","NMD risk","GC %"];
  const rows=B.hits.map((h,i)=>[
    i+1,(h.needG?"g":"")+h.spacer,h.pam,h.strand,h.pos,
    h.bystanders.length?h.bystanders.join(", "):(fr?"aucun":"none"),h.bystanders.length,
    h.label,h.aa||"",h.exon,
    (h.exonRow&&h.exonRow.nmdRisk)?(fr?"risque":"risk"):"ok",n1(h.gc)]);
  return {aoa:ctx.concat([hdr],rows), sheet:fr?"Édition de base":"Base editing",
          file:`${B.gene}_base_editing_${B.species}.xlsx`, status:"stB"};
}

function primeEdit(fr){
  const P=S.prime; if(!P||!P.picked||!P.picked.length) return null;
  const ed=P.ed||{};
  const edTxt=ed.kind==="ins"?`c.${ed.cdsPos} ins${ed.ins}`
            :ed.kind==="del"?`c.${ed.cdsPos}_${ed.cdsEnd} del`
            :`c.${ed.cdsPos} ${ed.ref}>${ed.alt}`;
  const ctx=[
    [fr?"Gène":"Gene",P.gene],[fr?"Espèce":"Species",SPECIES[P.species]||P.species],
    [fr?"Génome":"Genome",P.species],[fr?"Chromosome":"Chromosome",P.chrom],
    [fr?"Transcrit de référence":"Reference transcript",P.ref],
    [fr?"Choix du transcrit":"Transcript chosen by",P.refHow?refHowLabel(P.refHow,fr):""],
    [fr?"Édition demandée":"Requested edit",edTxt],
    [fr?"Exon":"Exon",P.exon==null?"":P.exon],
    [fr?"Système":"System",P.sys.toUpperCase()],[fr?"PAM autorisé":"PAM allowed",P.pamKind],
    [fr?"À commander":"To order",
     (P.picked||[]).reduce((n,p)=>n+((p.matrix||[p]).length),0)+(fr?" pegRNA (panel de criblage 3 PBS × 3 RTT)":" pegRNAs (3 PBS x 3 RTT screening panel)")],
    [fr?"Efficacité prédite":"Predicted efficiency",
     fr?"non calculée — passez par PRIDICT2.0 (pridict.it)":"not computed — use PRIDICT2.0 (pridict.it)"],
    [fr?"Scaffold":"Scaffold",fr?"pegRNA simple — epegRNA recommandé, linker par PegLIT":"plain pegRNA — epegRNA recommended, linker from PegLIT"],
    [fr?"Outil":"Tool","crispr-design.fr"],
    /* Which code produced these numbers, and when. The Tm parameters of
       this tool have already changed once; a workbook that does not say
       which build it came from cannot be reproduced. */
    [fr?"Version du site":"Site version",versionLabel()],
    [fr?"Date d'export":"Exported on",new Date().toISOString().slice(0,10)],[]
  ];
  const hdr=fr
   ?["Protospacer","Élément","Séquence 5'->3'","Longueur (nt)","GC extension %","PBS / brin","Homologie / PAM","RTT / distance","Remarques"]
   :["Protospacer","Element","Sequence 5'->3'","Length (nt)","Extension GC %","PBS / strand","Homology / PAM","RTT / distance","Notes"];
  /* The whole 3x3 panel, not one design per protospacer. If the sheet carried
     only the top row the screening matrix would exist on screen and vanish at
     the point it matters - the order form. */
  const rows=P.picked.flatMap((p,i)=>{
    const spFlags=[p.pamG?(p.pamWeak?(fr?"PAM touché (vers A)":"PAM hit (to A)"):(fr?"PAM détruit":"PAM destroyed")):"",
                   p.reNick?(fr?"allèle corrigé re-nickable":"corrected allele re-nickable"):"",
                   p.needG?(fr?"ajouter un G en 5' (U6)":"prepend a 5' G (U6)"):""].filter(Boolean).join(" · ");
    const out=[[i+1,"SPACER",p.spacer,p.spacer.length,"",p.strand,p.pam,p.d,
                spFlags]];
    (p.matrix||[p]).forEach((m,k)=>{
      const flags=[m.startsC?(fr?"RTT commence par C":"RTT starts with C"):"",
                   m.poly&&m.poly.sev?"T"+m.poly.n+(fr?" (Pol-III, U6)":" (Pol-III, U6)"):"",
                   m.iis&&m.iis.length?(fr?"site "+m.iis.join("/"):m.iis.join("/")+" site"):"",
                   m.flapAfter==="G"?(fr?"G après le flap":"G after flap"):""
                  ].filter(Boolean).join(" · ");
      out.push([i+1,(fr?"pegRNA ":"pegRNA ")+(k+1)+" — "+(fr?"extension 3'":"3' extension"),
                m.ext,m.ext.length,n1(m.extGC),"PBS "+m.pbsL,
                (fr?"homol. ":"homol. ")+m.homo,"RTT "+m.rttLen,flags]);
    });
    (p.nick2||[]).forEach(nk=>out.push(
      [i+1,fr?"NICK SECONDAIRE":"NICKING GUIDE",nk.spacer,nk.spacer.length,"",nk.strand,nk.pam,nk.dist,
       [nk.pe3b?"PE3b":"PE3", nk.offBand?"40-50":"",
        nk.needG?(fr?"ajouter un G en 5'":"prepend a 5' G"):"",
        nk.tRun>=4?"T"+nk.tRun:""].filter(Boolean).join(" · ")]));
    return out;
  });
  return {aoa:ctx.concat([hdr],rows), sheet:fr?"Prime editing":"Prime editing",
          file:`${P.gene}_prime_editing_${P.species}.xlsx`, status:"stX"};
}

function guideCheck(fr){
  const R=S.rev; if(!R) return null;
  const aoa=[
    [fr?"Champ":"Field",fr?"Valeur":"Value"],
    [fr?"Gène":"Gene",R.gene],[fr?"Espèce":"Species",SPECIES[R.species]||R.species],
    [fr?"Génome":"Genome",R.species],
    [fr?"Nucléase":"Nuclease",R.nucLabel||""],
    [fr?"Délivrance":"Delivery",R.deliv==="u6"?(fr?"plasmide / lentivirus (U6)":"plasmid / lentivirus (U6)"):"RNP"],
    [fr?"Annotation":"Annotation",R.annot==="refseq"?"RefSeq Curated":"GENCODE"],
    [fr?"Spacer vérifié":"Spacer checked",R.spacer],
    [fr?"Occurrences dans le locus":"Occurrences in the locus",R.hits==null?"":R.hits],
    [fr?"Brin":"Strand",R.strand],
    [fr?"Orientation vs gène":"Orientation vs gene",R.sense],
    [fr?"Position":"Position",`${R.chrom}:${R.gStart+1}-${R.gEnd+1}`],
    ["PAM",R.pam+(R.validPam?` (${R.pamSpec||""} ok)`:fr?` (pas de ${R.pamSpec||""})`:` (not ${R.pamSpec||""})`)],
    [fr?"Site de coupure":"Cut site",`${R.chrom}:${R.cut+1}`],
    [fr?"Exon touché":"Exon hit",R.exon==null?(fr?"hors exon":"outside an exon"):R.exon],
    [fr?"Transcrits portant l'exon":"Transcripts carrying the exon",R.exonTx||""],
    [fr?"Position dans la CDS":"Position in CDS",R.cdsPct==null?"":R.cdsPct+" %"],
    [fr?"Risque NMD":"NMD risk",R.nmd?(fr?"oui":"yes"):"ok"],
    ["GC %",n1(R.gc)],
    [fr?"Plus longue répétition de T":"Longest T run",R.tRun==null?"":"T"+R.tRun],
    [fr?"Première base":"First base",R.first],
    [fr?"Score out-of-frame":"Out-of-frame score",R.oof==null?"":n1(R.oof)],
    [fr?"Conclusion":"Conclusion",R.verdict],
    [fr?"Outil":"Tool","crispr-design.fr"],
    /* Which code produced these numbers, and when. The Tm parameters of
       this tool have already changed once; a workbook that does not say
       which build it came from cannot be reproduced. */
    [fr?"Version du site":"Site version",versionLabel()],
    [fr?"Date d'export":"Exported on",new Date().toISOString().slice(0,10)],
    []
  ];
  const push=(label,arr)=>{ if(arr&&arr.length){ aoa.push([label,""]); arr.forEach(x=>aoa.push(["",x])); } };
  push(fr?"Bloquant":"Blocking",R.bl);
  push(fr?"Réserves":"Reservations",R.iss);
  push(fr?"À noter":"Notes",R.nt);
  return {aoa, sheet:fr?"Vérification":"Guide check",
          file:`${R.gene}_guide_check_${R.species}.xlsx`, status:"stRev"};
}

const BUILDERS={primers:sanger, excision, base:baseEdit, prime:primeEdit, guide:guideCheck};

/** @returns {{aoa:Array,sheet:string,file:string,status:string}|null} */
export function sheetFor(kind){
  const b=BUILDERS[kind];
  return b?b(S.lang==="fr"):null;
}
