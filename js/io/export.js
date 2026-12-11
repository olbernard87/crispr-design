import {SITE} from "../core/site.js";
import {NUC} from "../bio/nucleases.js";
import {today} from "../core/dom.js";
import {bp, siteGeom} from "../core/i18n.js";
import {S} from "../core/state.js";
import {VERSION} from "../version.js";
import {END_RUN_MIN, REV_BAND, TOCUT_BAND, pairTa} from "../bio/primers.js";
import {XL_LEVEL, legend} from "../core/glossary.js";
import {refHowLabel} from "../bio/model.js";
import {exonMinWords} from "../ui/exon-floor.js";
import {nmWords, condWords, bufMismatchWords} from "../ui/primer-conc.js";

export function tableRows(){
  const fr=S.lang==="fr";
  /* The exonic column carries the FLOOR it was computed at. The floor is a
     reader's choice between three published values, and it decides both what
     this column reports and the order of the rows above it - so a workbook
     without it is uninterpretable six months later, and two workbooks from
     the same CRISPOR file can disagree with nothing on the page to say why. */
  const floor=exonMinWords(fr);
  /* WHICH catalogue numbered this exon, WHICH transcript it is relative to,
     and WHEN it was read. The sheet gave "Exon 3" and nothing else, while the
     Method states plainly that the catalogue changes the reference transcript,
     the numbering AND the constitutivity. So the one artefact that leaves the
     browser named an exon whose meaning it did not record: in two years, with
     a newer GENCODE release, nobody can say what "exon 3" meant here. The
     date is the honest proxy for a release - UCSC's API serves the current
     track and does not report a version. */
  /* The PAM column said "PAM NGG" whatever the nuclease. Six of the seven
     recognise something else - NGN, NRN, NNGRRT, NNNRRT, TTTV - and on
     Cas12a the PAM is not even on the same side of the spacer. A reader
     checking the exported site against the motif the header states would
     have found every Cas12a and Sa row wrong, and a reader trusting the
     header would carry an NGG requirement into an experiment that has none.
     The spacer length beside it already followed the nuclease; the motif did
     not. Found by an outside review. */
  const pamCol=f=>`${NUC(S.cfg.nuc).pam} ${NUC(S.cfg.nuc).side===5
    ? (f?"en 5' du spacer":"5' of the spacer") : (f?"en 3' du spacer":"3' of the spacer")}`;
  const annot=S.src||(S.cfg.annot==="refseq"?"RefSeq Curated":"GENCODE");
  const refTx=(S.ref&&S.ref.name)||"";
  const fetched=S.fetched||"";
  const hdr=fr
   ?["Rang","Verdict","Score S","Gène","Espèce","Génome","Exon","Annotation","Transcrit de référence","Données UCSC lues le","Transcrits ciblés","Longueur exon","% CDS","Brin","Chrom","Coupure (1-based)",`Spacer ${NUC(S.cfg.nuc).spacer} nt À COMMANDER`,`PAM ${pamCol(true)} — NE PAS COMMANDER`,"GC %","Doench RS2","CFD spec","MIT spec","Out-of-frame","Off-targets 0/1/2/3 MM",`Off-targets exoniques (${floor})`,"Pire CFD exonique","Délivrance","Nucléase","Source des scores"]
   :["Rank","Verdict","Score S","Gene","Species","Genome","Exon","Annotation","Reference transcript","UCSC data read on","Transcripts hit","Exon length","% CDS","Strand","Chrom","Cut (1-based)",`Spacer ${NUC(S.cfg.nuc).spacer} nt TO ORDER`,`PAM ${pamCol(false)} — DO NOT ORDER`,"GC %","Doench RS2","CFD spec","MIT spec","Out-of-frame","Off-targets 0/1/2/3 MM",`Exonic off-targets (${floor})`,"Worst exonic CFD","Delivery","Nuclease","Score source"];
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
    S.exon.n, annot, refTx, fetched, `${S.exon.nTx}/${S.exon.nTot}`, S.exon.len, Math.round(100*S.exon.pos)+"%",
    g.strand, S.ref.chrom, g.cut+1,
    (g.needG?"g":"")+g.spacer, g.pam, Math.round(g.gc),
    g.rs2==null?"":Math.round(g.rs2), g.cfd==null?"":Math.round(g.cfd), g.mit==null?"":Math.round(g.mit),
    g.oofFinal==null?"":Math.round(g.oofFinal), mmCell(g,fr),
    /* The count alone is not the actionable part: the screen shows
       "exon. STAC 0,55 (4 MM)" and the paralogue's NAME is what tells you
       whether the off-target matters. Carry it into the file too.
       The worst CFD gets a column of its own because it is what the ranking
       now orders on, and a workbook that ranks on a number it does not print
       cannot be checked - the same defect as the threshold that used to be
       applied without being named. */
    g.exonN==null?"":(g.exonN+((g.exonGenes&&g.exonGenes.length)?" ("+g.exonGenes.join(", ")+")":"")),
    g.exonWorst==null?"":+g.exonWorst.toFixed(3),
    S.cfg.deliv==="u6"?"U6 (plasmide/lentivirus)":"RNP", NUC(S.cfg.nuc).label,
    "CRISPOR + "+SITE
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
   DEFAULT FONT, and this build declares none, so the reader's
   own default applies - Calibri 11 on older installs, Calibri 12 or Aptos Narrow
   12 on current ones. Seen in a real Excel at Calibri 12: a column asked for 22
   showed about 20.2 characters and clipped the last base of four 20 nt spacers.
   Four characters of slack covers that spread; a spacer missing its last base is
   a wasted synthesis, and no column is unreadable for being two units wide. */
/* The version string every sheet carries. It was written out inline in each
   builder, five copies of the same expression, and the project workbook had no
   copy at all - so the one file a colleague actually receives was the one that
   could not say which code produced it. One function, one wording. */
/* The catalogue, spelled one way. S.src carries it once a fetch has landed;
   before that the configured choice is all there is, and project.js spelled
   that fallback differently from this module - two workbooks from one session
   could name the same catalogue differently. */
export const annotLabel=(src,annot)=>
  src||(annot==="refseq"?"RefSeq Curated":"GENCODE");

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

/* The facts that change how these oligos must be USED, as opposed to what
   they are: where the cut is, which nuclease the spacer implies, which
   polymerase the annealing temperature assumes, and whether the search had
   to leave its normal band.

   Exported because the project workbook builds its OWN, shorter Sanger sheet
   - it honours no pair ticks, where the per-tab builder does - and that
   shorter copy had dropped every one of them. It exported an annealing
   temperature computed from the pair without saying which polymerase,
   and a cut distance without the warning that explains it. Two copies of a
   judgement are two chances to lose one. Found by an outside review. */
/* Every value the Polymerase control offers, named once. An unknown value
   is named as itself rather than as a default: a record that says "taq" for
   a run that was not Taq is worse than one that says a word the reader does
   not recognise and goes looking for. */
/* The fidelity class is part of the name, because it is the part a reader
   coming back to the workbook months later needs: an indel ratio read off a
   Sanger trace means something different under a proofreading enzyme than
   under a Taq. Phusion was named without it, which read as though Q5 were
   the only high-fidelity choice on the control. */
export const POL_NAME=(p,fr)=>({
  q5:      fr?"Q5 / haute-fidélité":"Q5 / high fidelity",
  phusion: fr?"Phusion / haute-fidélité":"Phusion / high fidelity",
  gotaq:   fr?"GoTaq / Taq, sans relecture":"GoTaq / Taq, no proofreading",
  taq:     "Taq"})[String(p||"").toLowerCase()]||String(p||"—");
/* The short form, for the cycling line on screen, which has no room for the
   fidelity clause and sits next to the programme that already differs. Built
   from POL_NAME's own first word so the two cannot come to disagree about
   what an enzyme is called. */
export const polLabel=p=>String(POL_NAME(p,false)).split(" /")[0];

/* Which pair the documents call "recommended". It was index 0 everywhere -
   in this file and twice in js/io/project.js - so a pair the reader had
   unticked, or had marked as giving several bands (which unticks it), was
   still labelled the recommendation in the workbook. The per-tab export at
   least skipped unchosen rows, and then recommended nothing at all, because
   the row that would have carried the label was the one it skipped.
   An explicitly empty selection recommends nothing: -1 matches no index.
   Found by an outside review. */
export const leadIdx=R=>{
  const c=R&&Array.isArray(R.chosen)?R.chosen:null;
  if(c&&!c.length) return -1;
  return c&&c.length?c[0]:0;
};

export function sangerOps(P,fr){
  return [
    [fr?"Coupure (1-based)":"Cut (1-based)",
     (P.winA!=null&&P.cut!=null)?P.winA+P.cut+1:""],
    [fr?"Nucléase déduite":"Nuclease inferred",P.site?siteGeom(P.site,fr):""],
    [fr?"Nucléases compatibles":"Compatible nucleases",P.site?P.site.labels.join(", "):""],
    /* The control offers q5, phusion and gotaq. Mapping "anything that is
       not q5" to Taq put Taq in the exported record of a Phusion run - the
       state and the on-screen cycling instructions had it right, so only the
       workbook, the thing that outlives the session, disagreed. Both export
       routes go through here. Found by an outside review. */
    [fr?"Polymérase":"Polymerase",POL_NAME(P.pol,fr)]];
}
/* A forward primer past the normal band needs a long read, and six months
   later nothing else in the workbook would say why it sits out there. */
export function widenedRow(P,fr){
  const W=P.widened||{}, out=[];
  if(W.F) out.push(fr?`en amont — la bande ${TOCUT_BAND[0]}–${P.toCutMax} pb était entièrement répétée, recherche jusqu'à ${P.farMax} pb`
                     :`upstream — the ${TOCUT_BAND[0]}–${P.toCutMax} bp band was wholly repeated, searched out to ${P.farMax} bp`);
  if(W.R) out.push(fr?`en aval — la bande ${REV_BAND[0]}–${REV_BAND[1]} pb était entièrement répétée, recherche jusqu'à ${P.farRev} pb`
                     :`downstream — the ${REV_BAND[0]}–${REV_BAND[1]} bp band was wholly repeated, searched out to ${P.farRev} bp`);
  return [fr?"Recherche élargie":"Search widened",
          out.length?out.join(" ; "):(fr?"non":"no")];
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
    [fr?"Spacer encadré":"Bracketed spacer",P.spacer],
    ...sangerOps(P,fr),
    [fr?"Concentration d'amorce":"Primer concentration",nmWords(P.nM,fr)],
    [fr?"Conditions thermodynamiques":"Thermodynamic conditions",condWords(P.cond,fr)],
    /* The same caution as the project workbook's Sanger sheet, for the same
       reason: this file outlives the session too, and the enzyme row three
       lines up can contradict the conditions row directly above. */
    ...((P.cond&&P.pol&&bufMismatchWords(P.pol,P.cond,fr))
        ? [[fr?"ATTENTION — tampon":"WARNING — buffer",bufMismatchWords(P.pol,P.cond,fr)]] : []),
    [fr?"Paires exportées":"Pairs exported",
     (Array.isArray(P.chosen)?P.chosen:P.picked.map((_,i)=>i)).map(i=>i+1).join(", ")],
    [fr?"Écart entre sites d'hybridation":"Annealing-site separation",P.sep==null?"":P.sep+" "+bp()],
    [fr?"Paires indépendantes":"Independent pairs",
     P.sep==null?"":(P.independent?(fr?"oui":"yes"):(fr?"non — variantes du même amplicon":"no — variants of one amplicon"))],
    [fr?"Lecture":"Read out","ICE / TIDE (Synthego / Desktop Genetics)"],
    widenedRow(P,fr),
    [fr?"Outil":"Tool",SITE],
    /* Which code produced these numbers, and when. The Tm parameters of
       this tool have already changed once; a workbook that does not say
       which build it came from cannot be reproduced. */
    [fr?"Version du site":"Site version",versionLabel()],
    [fr?"Date d'export":"Exported on",today()],[]
  ];
  /* Three columns the sheet did not carry: which pair this is (recommended,
     independent fallback or variant), and the two 3'-end verdicts the screen
     shows as chips. Those are the only judgements on the page - everything
     else in the file is a measurement - and they were precisely what the file
     dropped. Each lands beside the primer it describes and is filled in its
     chip colour, with a legend at the foot saying what the words mean. */
  const hdr=fr
   ?["Paire","Statut","Sens","Séquence 5'->3'","Longueur","Tm (°C)","GC %","Extrémité 3'","Plus longue répétition","Séquence répétée (%)","Amplicon (pb)","Coupure depuis F (pb)","Hybridation (°C)"]
   :["Pair","Status","Direction","Sequence 5'->3'","Length","Tm (°C)","GC %","3' end","Longest run","Repeat sequence (%)","Amplicon (bp)","Cut from F (bp)","Annealing (°C)"];
  /* Only the ticked pairs, and numbered as they are on screen: filtering
     with the loop index would renumber pair 3 as pair 1 in the file, so the
     workbook and the page would disagree about which oligo is which. */
  const chosen=Array.isArray(P.chosen)?P.chosen:null;
  if(chosen&&!chosen.length) return {error:"pick", status:"stP"};
  const term=(k,arg)=>legend([k],fr,arg?{[k]:arg}:null)[0].term;
  const used=[], note=k=>{ if(used.indexOf(k)<0) used.push(k); return k; };
  const paint=[], rows=[];
  /* The header row sits at ctx.length; the first data row one below it. */
  let r=ctx.length+1;
  const lead0=leadIdx(P);
  P.picked.forEach((p,i)=>{
    if(chosen&&chosen.indexOf(i)<0) return;
    const ta=pairTa(P.pol,p.F,p.R);
    /* The pair's own separation class, so the workbook's Status column carries
       the same three categories as the screen - independent fallback,
       alternative, or variant - rather than one verdict for the whole set. */
    const sk=i===lead0?"reco":({independent:"fallback",alternative:"altpair",veryclose:"variant"}[p.sepClass]||"variant");
    [["FORWARD",p.F,p.toCut],["REVERSE",p.R,""]].forEach(([lab,pr,cut])=>{
      const ck=pr.clamp?"clamp":"noclamp", hot=pr.run>=END_RUN_MIN;
      /* RepeatMasker's verdict, in the file as on the screen: a primer inside
         an Alu is the commonest reason a pair with perfect Tm never gives one
         band, and a workbook that dropped it could not explain the failure. */
      const rp=Math.round((pr.rep||0)*100), inRep=rp>0;
      /* The cut-distance cell carries the term when the pair is out in the
         fallback band, the same way the run cell carries its own. */
      const far=lab==="FORWARD"&&p.toCut>TOCUT_BAND[1];
      rows.push([i+1,term(note(sk)),lab,pr.seq,pr.seq.length,d1(pr.tm),n1(pr.gc),
                 term(note(ck)),hot?term(note("run"),pr.run):pr.run,
                 inRep?term(note("repeat"),rp):rp,p.amp,
                 far?term(note("far"),p.toCut):cut,ta]);
      paint.push({r,c:1,level:sk==="reco"?"pass":(sk==="fallback"?"mut":"warn")},
                 {r,c:7,level:pr.clamp?"pass":"mut"});
      if(hot) paint.push({r,c:8,level:"warn"});
      if(inRep) paint.push({r,c:9,level:"warn"});
      if(far) paint.push({r,c:11,level:"warn"});
      r++;
    });
  });
  const aoa=ctx.concat([hdr],rows);
  const gl=glossaryBlock(used,fr,aoa.length,{run:null,repeat:null,far:null});
  return {aoa:aoa.concat(gl.rows), paint:paint.concat(gl.paint),
          sheet:fr?"Primers Sanger":"Sanger primers",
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
    [fr?"Outil":"Tool",SITE],
    /* Which code produced these numbers, and when. The Tm parameters of
       this tool have already changed once; a workbook that does not say
       which build it came from cannot be reproduced. */
    [fr?"Version du site":"Site version",versionLabel()],
    /* The Tm column below is meaningless without it: Tm depends on how much
       primer is in the tube, and the reader can change that. A workbook that
       prints 61.5 C without saying at which concentration cannot be checked
       against anyone else's calculator - which is exactly how the 2 C error
       that created this control went unnoticed. */
    [fr?"Concentration d'amorce":"Primer concentration",nmWords(E.nM,fr)],
    [fr?"Date d'export":"Exported on",today()],[]
  ];
  const hdr=fr
   ?["Paire","Guide","Spacer À COMMANDER","PAM — NE PAS COMMANDER","Brin","GC %","Coupure (1-based)",
     "Délétion (pb)","Amorce PCR 5'->3'","Tm (°C)","Produit sauvage (pb)","Produit délété (pb)"]
   :["Pair","Guide","Spacer TO ORDER","PAM — DO NOT ORDER","Strand","GC %","Cut (1-based)",
     "Deletion (bp)","PCR primer 5'->3'","Tm (°C)","WT product (bp)","Deleted product (bp)"];
  const rows=E.picked.flatMap((p,i)=>[
    /* "amont"/"aval" named the genomic side while reading as a transcript
       direction: on a minus-strand gene the two were swapped, in the very
       column a reader uses to decide which oligo goes with which cut. The
       neighbouring exon says it without depending on the strand, and it is
       the same label the screen shows. */
    [i+1,fr?`côté exon ${E.prev.n}`:`exon ${E.prev.n} side`,(p.g1.needG?"g":"")+p.g1.spacer,p.g1.pam,p.g1.strand,n1(p.g1.gc),p.g1.cut+1,
     p.del,p.pcr?p.pcr.F.seq:"",p.pcr?d1(p.pcr.F.tm):"",p.pcr?p.pcr.wt:"",p.pcr?p.pcr.mut:""],
    [i+1,fr?`côté exon ${E.next.n}`:`exon ${E.next.n} side`,(p.g2.needG?"g":"")+p.g2.spacer,p.g2.pam,p.g2.strand,n1(p.g2.gc),p.g2.cut+1,
     "",p.pcr?p.pcr.R.seq:"",p.pcr?d1(p.pcr.R.tm):"","",""]]);
  return {aoa:ctx.concat([hdr],rows), sheet:fr?"Excision":"Excision",
          file:`${E.gene}_excision_${E.species}.xlsx`, status:"stE"};
}

/* The 0/1/2/3-mismatch bins, or what is known instead. An EMPTY cell under
   a column headed "Off-targets 0/1/2/3 MM" reads as a guide with none, which
   is the opposite of what an absent file means. Without the Off-targets file
   CRISPOR's own total is all there is; without even that, the honest cell
   says the count was not read. The single-sheet export carried the total and
   the project sheet dropped it, so the same guide had two different
   off-target stories in two files of one session. Found by an outside
   review. */
export const mmCell=(g,fr)=>g.mm?g.mm.join("/")
  :(g.offTotal!=null?(fr?"total "+g.offTotal:"total "+g.offTotal)
                    :(fr?"non lu":"not read"));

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
    [fr?"Outil":"Tool",SITE],
    /* Which code produced these numbers, and when. The Tm parameters of
       this tool have already changed once; a workbook that does not say
       which build it came from cannot be reproduced. */
    [fr?"Version du site":"Site version",versionLabel()],
    [fr?"Date d'export":"Exported on",today()],[]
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
    /* "ok" was printed both when the exon carries no NMD risk AND when no
       exon row was found for it at all, so an assessment that never ran read
       as a favourable prediction. Found by an outside review. */
    h.exonRow?(h.exonRow.nmdRisk?(fr?"risque":"risk"):"ok")
             :(fr?"non évalué":"not assessed"),n1(h.gc)]);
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
    [fr?"Outil":"Tool",SITE],
    /* Which code produced these numbers, and when. The Tm parameters of
       this tool have already changed once; a workbook that does not say
       which build it came from cannot be reproduced. */
    [fr?"Version du site":"Site version",versionLabel()],
    [fr?"Date d'export":"Exported on",today()],[]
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
    [fr?"Annotation":"Annotation",annotLabel(null,R.annot)],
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
    [fr?"Outil":"Tool",SITE],
    /* Which code produced these numbers, and when. The Tm parameters of
       this tool have already changed once; a workbook that does not say
       which build it came from cannot be reproduced. */
    [fr?"Version du site":"Site version",versionLabel()],
    [fr?"Date d'export":"Exported on",today()],
    []
  ];
  const push=(label,arr)=>{ if(arr&&arr.length){ aoa.push([label,""]); arr.forEach(x=>aoa.push(["",x])); } };
  push(fr?"Bloquant":"Blocking",R.bl);
  push(fr?"Réserves":"Reservations",R.iss);
  push(fr?"À noter":"Notes",R.nt);
  return {aoa, sheet:fr?"Vérification":"Guide check",
          file:`${R.gene}_guide_check_${R.species}.xlsx`, status:"stRev"};
}

/* The coloured words on screen, carried into the workbook.
   A user asked for the chip terms in the Excel file "with associated colors".
   Two pieces are needed: a style per level, matching the chips, and a legend
   that says what each term means - a fill with nothing to explain it is
   decoration, and a reader six months later has only the file.
   XLSX here is the xlsx-js-style build loaded by index.html; the plain SheetJS
   community build silently discards every `.s` it is given. */
const xlStyle=lv=>({fill:{patternType:"solid",fgColor:{rgb:XL_LEVEL[lv].bg}},
                    font:{color:{rgb:XL_LEVEL[lv].fg},bold:true}});

/** Apply the fills a builder asked for. Cells are addressed by row and column
 *  index into the sheet's own aoa, so a builder never has to know where its
 *  block landed once a context block was prepended. */
export function paintSheet(ws,paint){
  /* The fills are decoration on top of a file that must be written either way.
     A missing encode_cell - an older cached build of the library - threw here,
     the rejection travelled up through the scope runner's preparer, and the
     workbook was written WITHOUT the sheet the reader had just asked it to
     compute. Losing a sheet to a styling failure is the wrong trade, so the
     colours are skipped and the file still goes out. The e2e harness asserts
     the fills are present, which is where a real regression is caught. */
  if(!ws||!paint||typeof XLSX==="undefined") return;
  if(!XLSX.utils||typeof XLSX.utils.encode_cell!=="function") return;
  paint.forEach(q=>{
    const a=XLSX.utils.encode_cell({r:q.r,c:q.c});
    /* An empty cell has no object at all, and a style on a missing cell is
       dropped on write - so create it rather than skip it. */
    if(!ws[a]) ws[a]={t:"s",v:""};
    ws[a].s=xlStyle(q.level);
  });
}

/** The legend block: a title row then one row per term, the term cell filled
 *  in its own colour. `at` is the aoa row index the block will start on. */
export function glossaryBlock(keys,fr,at,arg){
  const L=legend(keys,fr,arg), rows=[[],[fr?"Légende des pastilles":"Chip glossary"]], paint=[];
  L.forEach((e,i)=>{ rows.push([e.term,e.means]); paint.push({r:at+2+i,c:0,level:e.level}); });
  return {rows,paint};
}

const BUILDERS={primers:sanger, excision, base:baseEdit, prime:primeEdit, guide:guideCheck};

/** @returns {{aoa:Array,sheet:string,file:string,status:string}|null} */
export function sheetFor(kind){
  const b=BUILDERS[kind];
  return b?b(S.lang==="fr"):null;
}
