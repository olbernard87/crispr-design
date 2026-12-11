/* The gDNA verdict comes from the bio layer, not from four branches of its own.
   The copy that used to live here had drifted: it ignored gTm and labelled the
   most dangerous pair type - a genomic product the same length as the cDNA -
   with the single word "none", dropping the DNase instruction the screen gave.
   io/ may import bio/, which is why the shared decision lives there. */
import {nmWords, condWords, bufMismatchWords} from "../ui/primer-conc.js";
import {SITE} from "../core/site.js";
import {gShort} from "../bio/gdna.js";
import {NUC} from "../bio/nucleases.js";
import {$, nowStamp, say, today} from "../core/dom.js";
import {F, L} from "../core/i18n.js";
import {S, assessed, checkStatus} from "../core/state.js";
import {annotLabel, leadIdx, fitCols, glossaryBlock, mmCell, paintSheet, sangerOps, sheetFor, versionLabel, widenedRow} from "./export.js";
import {legend as glLegend} from "../core/glossary.js";
import {exonMinWords} from "../ui/exon-floor.js";
import {buildCitation} from "../ui/cite.js";
import {thanks} from "../ui/thanks.js";
import {END_RUN_MIN, TOCUT_BAND, pairTa} from "../bio/primers.js";

/* The sheets the whole-session workbook would contain, built but not written.
   Separated from the download so the export button can SAY what it is about to
   include - the per-tab button and this one wrote two different things and
   nothing on screen said so - and so the two can never disagree about what the
   project holds: there is one list, and the writer below consumes it. */
/* What a spacer IS, said in the words a reader needs at an order form.
   Six states, and none of them may be dressed as another:
     ranked        - the CRISPOR file kept it and gave it a rank
     in file, not scored  - the file carried it but no score column was read.
                     That is a MISSING assessment, not an adverse one, and
                     calling it "rejected" makes a reader throw away a guide
                     that may be perfectly good.
     rejected      - a gate in the file threw it out, and the gate is named
     not in the file - a file WAS read and this spacer is not in it, so its
                     specificity was never assessed. Saying "no file has been
                     read" here is simply false.
     unranked      - no file has been read at all
     external      - in neither list, or belonging to another gene or
                     assembly, in which case THIS project's ranking says
                     nothing about it and must not be attached to it.
   A local gate failure survives all of them: a guide can be unassessed for
   off-targets and already known to fail a sequence criterion, and the second
   fact must not disappear behind the first. Found by an outside review. */
function guideStatus(R,fr){
  const sp=(R&&R.spacer)||"";
  const pg=(S.cfg&&S.cfg.gene)||"", pa=(S.cfg&&S.cfg.species)||"";
  /* The ranking belongs to the project's own gene and assembly. A design
     carried over from another one may share a spacer STRING with a ranked
     guide and have nothing else in common with it - the rank, the PAM and
     the added U6 G would all be borrowed from a guide it is not. */
  const mine=!!R&&(!R.gene||!pg||R.gene===pg)&&(!R.species||!pa||R.species===pa);
  const fin=mine?((S.final||[]).find(g=>g.spacer===sp)||null):null;
  /* Looked up INDEPENDENTLY of the imported file, not only when the file has
     nothing: a guide can be in both lists, unscored by CRISPOR and already
     failing a gate computable here, and the second fact was disappearing
     behind the first. Found by an outside review. */
  const loc=mine?((S.guides||[]).find(g=>g.spacer===sp)||null):null;
  const cand=fin?null:loc;
  const g=fin||loc;
  const fails=(loc&&loc.fails&&loc.fails.length)?loc.fails.join(", "):"";
  const local=fails?(fr?" Il échoue par ailleurs des critères calculables ici : "+fails+"."
                       :" It also fails gates computable here: "+fails+".")
                   :"";
  /* The sequence TO ORDER, which is the spacer plus the g the U6 promoter
     needs - not the raw spacer. Splitting the old cell into lines dropped
     the prefix while the next line went on saying it was included, and the
     ranked-guides sheet still printed it: two sheets, two sequences, one
     order. `raw` keeps the genomic spacer for anything matching on identity. */
  const out={label:"sgRNA",raw:sp,seq:(g&&g.needG?"g":"")+sp,
             pam:(g&&g.pam)||"",needG:!!(g&&g.needG),status:""};
  if(!sp){ out.status=fr?"source non enregistrée pour ces amorces — voir la feuille de l'analyse"
                        :"source not recorded for these primers — see the analysis sheet"; return out; }
  if(fin&&fin.finalRank){
    out.label=(fr?"sgRNA n° ":"sgRNA #")+fin.finalRank;
    out.status=fr?"classé n° "+fin.finalRank+" par le fichier CRISPOR lu dans cette session"
                 :"ranked #"+fin.finalRank+" by the CRISPOR file read in this session";
    return out;
  }
  if(fin&&fin.notScored){
    out.status=(fr?"présent dans le fichier CRISPOR, mais aucune colonne de score n'a pu être lue : spécificité NON évaluée. Ce n'est pas un rejet."
                  :"present in the CRISPOR file, but no score column could be read: specificity NOT assessed. This is not a rejection.")+local;
    return out;
  }
  if(fin){
    out.status=(fr?"ÉCARTÉ par le fichier CRISPOR"+(fin.gateFail?" — "+fin.gateFail:"")
                   +" : ne pas commander sans relire la raison"
                  :"REJECTED by the CRISPOR file"+(fin.gateFail?" — "+fin.gateFail:"")
                   +": do not order without reading the reason")+local;
    return out;
  }
  if(cand&&assessed()){
    out.status=(fr?"absent du fichier CRISPOR lu dans cette session : sa spécificité hors cible n'a pas été évaluée."
                  :"absent from the CRISPOR file read in this session: its off-target specificity was not assessed.")+local;
    return out;
  }
  if(cand){
    out.status=(fr?"candidat non classé : aucun fichier CRISPOR n'a été lu, la spécificité hors cible n'est pas évaluée."
                  :"unranked candidate: no CRISPOR file has been read, off-target specificity is not assessed.")+local;
    return out;
  }
  out.status=mine
    ? (fr?"spacer absent du classement de ce projet : ce classeur n'établit pas sa spécificité"
         :"spacer absent from this project's ranking: this workbook does not establish its specificity")
    : (fr?"conçu dans un autre contexte que ce projet : le classement, le PAM et le G du projet ne s'y appliquent pas"
         :"designed in a context other than this project: the project's ranking, PAM and added G do not apply to it");
  return out;
}

/* What the Summary was missing: the sequences you actually order.
   It named the gene, the exon and the nuclease and stopped there, so a reader
   opening the workbook had to go through three other sheets to find the guide
   and its two primer pairs.

   And then it named the WRONG guide. It printed whichever guide was ranked
   first and appended, to the forward primer, " — designed from X, not from
   sgRNA n° 1". So the one block headed À COMMANDER listed a guide and two
   primer pairs that validate a different guide, and a reader ordering the
   block as printed ordered reagents for two experiments and could run
   neither. Reported by the user: "the sgRNA chosen by the user if not the
   first one should be listed in the first sheet in the to order section."

   Grouped by the experiment each design actually belongs to - spacer AND
   gene AND assembly, not spacer text alone: two designs can share a spacer
   string and sit on two genomes, and merging them attaches this project's
   rank to a guide that is not the one being ordered. Found by an outside
   review.

   Primers designed from guide n° 3 are not thereby useless for guide n° 1 -
   an amplicon can bracket both cuts - but nothing here has checked that, and
   a sheet must not imply a compatibility it has not established. */
/* One row per analysis that is actually in this workbook, and none for an
   analysis that is not: a line saying "not verified" about primers nobody
   designed is noise that makes the real ones easier to skip over. */
function checkRows(fr){
  const WHAT={sanger:{fr:"Spécificité Sanger",en:"Sanger specificity",has:()=>!!(S.primers&&S.primers.picked&&S.primers.picked.length)},
              qpcr  :{fr:"Spécificité RT-qPCR",en:"RT-qPCR specificity",has:()=>!!S.qpcr}};
  const SAY={
    ok  :fr?"vérifiée par l'utilisateur à l'export (In-Silico PCR UCSC) — le site ne la calcule pas"
          :"confirmed by the user at export (UCSC In-Silico PCR) — the site does not compute it",
    skip:fr?"NON vérifiée — contrôle ignoré à l'export"
          :"NOT verified — check skipped at export",
    probe:fr?"sans objet — assay de catalogue, aucune amorce dessinée ici"
          :"not applicable — catalogue assay, no primers designed here",
    none:fr?"NON vérifiée — aucune réponse enregistrée pour ces amorces"
          :"NOT verified — no answer recorded for these primers"};
  return Object.keys(WHAT).filter(k=>WHAT[k].has())
    .map(k=>[WHAT[k][fr?"fr":"en"],SAY[checkStatus(k)||"none"]]);
}

function summarySequences(fr){
  const out=[];
  const P=S.primers, Q=S.qpcr;
  const pOk=!!(P&&P.picked&&P.picked.length);
  /* The qPCR SHEET has always asked whether the chemistry is a hydrolysis
     probe before building itself; this line did not ask at all. So a workbook
     that correctly carried no qPCR sheet still offered, under À COMMANDER,
     "Paire RT-qPCR n° 1 - FORWARD/REVERSE": SYBR primers, in a file whose
     reader had chosen a catalogue assay and was at that moment asking which
     TaqMan to buy. Two questions about one piece of state, answered
     differently. Seen on a real export. */
  const qProbe=!!(Q&&Q.chem==="probe");
  const qOk=!qProbe&&!!(Q&&Q.picked&&Q.picked.length);
  /* The guide the reader chose in the export question. It is a statement
     about what the workbook is for, and it used to drive nothing unless an
     analysis happened to be run from it. Reported: "I choose candidate n2
     but still sgRNA n1 is in the à commander section." */
  const pick=S.pick||null;
  const ranked=(S.final||[]).find(x=>x.finalRank===1)||null;
  /* The fallback used to fire whenever nothing was ranked, which covers two
     opposite states: CRISPOR has not been run yet, or it ran and rejected
     every candidate. In the second the workbook printed, under "TO ORDER", a
     guide the off-target assessment had just thrown out. Found by an outside
     review. assessed() is the discriminator. */
  const noneLeft=!ranked&&assessed();
  const fallback=ranked||(assessed()?null:(S.guides||[]).find(x=>!x.fails.length))||null;
  if(!pOk&&!qOk&&!fallback&&!pick&&!noneLeft) return out;

  out.push([],[fr?"À COMMANDER":"TO ORDER",""]);

  const SANGER=fr?"Paire Sanger":"Sanger pair", QPCR=fr?"Paire RT-qPCR":"RT-qPCR pair";
  /* The old label asserted that the analysis had never run. It may have
     run and kept nothing - io/scope.js tracks exactly that state - and a
     reader may then repeat an analysis that has already failed. What the
     Summary knows is only that there is no pair to order. Found by an
     outside review. */
  const none=k=>[k,fr?"aucune paire disponible":"no primer pair available"];
  /* Under a hydrolysis probe there is no pair to order and never was one:
     saying only "aucune paire disponible" reads as a design that failed. The
     line says what the route actually is, and where the workbook puts the
     part only this tool can give - the junctions that suit THIS cut. */
  const noneQ=()=>qProbe
    ? [QPCR,fr
      ? "sonde d'hydrolyse — assay catalogue : rien à commander ici. La feuille « Jonctions qPCR » donne les jonctions acceptables pour cette coupure ; comparez-les au « Exon Boundary » annoncé par le fournisseur, qui le numérote sur SON transcrit de référence et pas forcément sur le nôtre."
      : "hydrolysis probe — catalogue assay: nothing to order here. The qPCR junctions sheet lists the junctions that suit this cut; match them against the vendor's stated Exon Boundary, which they number on THEIR reference transcript and not necessarily on ours."]
    : none(QPCR);
  const pair=(k,p)=>[[k+(fr?" n° 1 — FORWARD":" #1 — FORWARD"),p.F.seq],
                     [k+(fr?" n° 1 — REVERSE":" #1 — REVERSE"),p.R.seq]];
  /* A design carries its own gene and assembly. The per-analysis sheets warn
     when they are not the project's; that warning never reached the Summary,
     which is the sheet an order is copied from - and a workbook whose Summary
     says TP53 could list CFTR primers under À COMMANDER. Printed inside the
     group it belongs to, so it names its own assay by position. */
  const odd=R=>{
    const bad=[], pg=(S.cfg&&S.cfg.gene)||"", pa=(S.cfg&&S.cfg.species)||"";
    if(R&&R.gene&&pg&&R.gene!==pg) bad.push((fr?"le gène ":"gene ")+R.gene);
    if(R&&R.species&&pa&&R.species!==pa) bad.push((fr?"l'assemblage ":"assembly ")+R.species);
    return bad.length?(fr?"conçue sur "+bad.join(" et ")+", pas "+(bad.length>1?"ceux":"celui")+" du projet ("+pg+(pa?", "+pa:"")+")"
                         :"designed on "+bad.join(" and ")+", not the project's ("+pg+(pa?", "+pa:"")+")"):"";
  };
  /* The sequence, the added base, the PAM and the status get a line each.
     They used to share one cell - "gACGT... (PAM AGG)" plus prose - which is
     a cell a reader pastes whole into a vendor form. */
  const guideBlock=R=>{
    const st=guideStatus(R,fr);
    const rows=[[st.label+(fr?" — à commander 5'->3'":" — to order 5'->3'"),st.seq]];
    if(st.needG) rows.push([fr?"G ajouté (promoteur U6)":"Added G (U6 promoter)",fr
      ? "oui — compris dans la séquence ci-dessus, et absent du génome"
      : "yes — included in the sequence above, and absent from the genome"]);
    rows.push([fr?"PAM — ne pas commander":"PAM — do not order",
               st.pam||(fr?"non connu ici":"not known here")],
              [fr?"Statut du guide":"Guide status",st.status]);
    const w=odd(R); if(w) rows.push([fr?"ATTENTION":"WARNING",w]);
    return rows;
  };
  const push=rows=>rows.forEach(r=>out.push(r));

  /* One experiment, or two? Spacer, gene and assembly together - and two
     designs that recorded NO spacer are not thereby the same guide. */
  const together=pOk&&qOk&&!!P.spacer&&!!Q.spacer&&P.spacer===Q.spacer
                 &&(P.gene||"")===(Q.gene||"")&&(P.species||"")===(Q.species||"");
  const groups=[];
  const pLead=leadPair(P), qLead=leadPair(Q);
  if(together&&pLead&&qLead) groups.push({R:P,rows:pair(SANGER,pLead).concat(pair(QPCR,qLead))});
  else{
    if(pOk&&pLead) groups.push({R:P,rows:pair(SANGER,pLead)});
    if(qOk&&qLead) groups.push({R:Q,rows:pair(QPCR,qLead)});
  }

  /* Two reasons to split, and they are not the same claim. Two KNOWN and
     different guides really are two designs. Two designs one of which did
     not record its guide establishes uncertainty, not a second experiment -
     saying "two separate experiments" there asserts something the workbook
     does not know. Found by an outside review. */
  if(groups.length>1) out.push([fr?"ATTENTION":"WARNING",
    (pOk&&qOk&&P.spacer&&Q.spacer)
    /* The old sentence said each guide "is validated only by" the assay
       printed with it. That asserts the other assay CANNOT work, which
       nothing here has checked - an amplicon may well bracket both cuts -
       and it calls a computation a validation. The claim is now what the
       workbook actually knows. Found by an outside review. */
    ? (fr?"les amorces Sanger et les amorces RT-qPCR ne sont pas dessinées depuis le même guide. Ce sont deux conceptions distinctes : chaque essai a été dessiné à partir du guide imprimé avec lui, et la compatibilité avec l'autre guide n'a pas été vérifiée."
         :"the Sanger primers and the RT-qPCR primers are not designed from the same guide. These are two separate designs: each assay was designed from the guide printed with it, and compatibility with the other guide has not been checked.")
    : (fr?"ces essais sont listés séparément parce qu'une source commune n'a pas pu être établie : au moins une conception n'a pas enregistré le guide dont elle vient."
         :"these assays are listed separately because a shared design source could not be established: at least one design did not record the guide it came from.")]);

  if(groups.length){
    groups.forEach(G0=>{ push(guideBlock(G0.R)); push(G0.rows); });
    /* The reader chose one guide and the designs in the file rest on
       another: both facts are true and the workbook states both, rather
       than letting the choice disappear. */
    if(pick&&!groups.some(G0=>G0.R&&G0.R.spacer===pick)){
      const w=guideStatus({spacer:pick,gene:(S.cfg&&S.cfg.gene)||"",
                           species:(S.cfg&&S.cfg.species)||""},fr);
      out.push([fr?"ATTENTION":"WARNING",fr
        ? "le guide choisi à l'export n'est celui d'aucune des conceptions ci-dessus : "
          +w.seq+" ("+w.label+"). Aucune amorce de ce classeur ne repose sur lui."
        : "the guide chosen at export is not the one any design above rests on: "
          +w.seq+" ("+w.label+"). No primer in this workbook was designed from it."]);
    }
    if(!pOk) out.push(none(SANGER));
    if(!qOk) out.push(noneQ());
  }else if(noneLeft){
    /* Said here rather than only pointed at: the rejected-guides sheet is
       offered UNTICKED, so the workbook a colleague receives may not contain
       the reasons this line sends them to. Found by an outside review. */
    /* "Rejected everything" and "could assess nothing" are opposite
       accounts of the same empty ranking, and the line said the first
       whatever had happened. A reader who abandons a locus because the
       specificity came back bad, when in fact no score column could be
       read, has abandoned it for a reason that does not exist. Found by an
       outside review. */
    const outs=(S.final||[]).filter(g=>!g.finalRank);
    const uns=outs.filter(g=>g.notScored);
    const rej=outs.filter(g=>!g.notScored);
    const why=[...new Set(rej.map(g=>g.gateFail).filter(Boolean))];
    const because=why.length?(fr?" (motifs : ":" (reasons: ")+why.join(", ")+")":"";
    const head=(uns.length&&rej.length)
      ? (fr?`aucun — sur ${outs.length} candidats, ${rej.length} ont été écartés par le fichier CRISPOR${because} et ${uns.length} n'ont pas pu être évalués du tout : aucune colonne de score n'a été lue pour eux`
           :`none — of ${outs.length} candidates, ${rej.length} were rejected by the CRISPOR file${because} and ${uns.length} could not be assessed at all: no score column was read for them`)
      : (uns.length
        ? (fr?"aucun — aucun candidat n'a pu être évalué : le fichier CRISPOR les porte, mais aucune colonne de score n'a pu être lue. Rien n'a été écarté ; l'évaluation n'a pas eu lieu"
             :"none — no candidate could be assessed: the CRISPOR file carries them, but no score column could be read. Nothing was rejected; the assessment did not happen")
        : (fr?"aucun — le fichier CRISPOR a écarté tous les candidats de cet exon"+because
             :"none — the CRISPOR file rejected every candidate in this exon"+because));
    out.push([fr?"sgRNA":"sgRNA",head
      +(fr?". Rien à commander. La feuille des guides écartés, si elle a été cochée à l'export, donne la raison ligne par ligne."
          :". Nothing to order. The rejected-guides sheet, if it was ticked at export, gives the reason row by row.")]);
  }else{
    /* The chosen guide first, and the top-ranked one only as the default
       nobody overrode. */
    const sp=pick||(fallback&&fallback.spacer);
    if(!sp) return out;
    push(guideBlock({spacer:sp,gene:(S.cfg&&S.cfg.gene)||"",species:(S.cfg&&S.cfg.species)||""}));
    out.push(none(SANGER),noneQ());
  }
  return out;
}

/* The pair the reader actually settled on, for the ordering block. It took
   picked[0] regardless: tick pair 2, or mark pair 1 as giving several bands
   - which unticks it - and the oligos printed under TO ORDER were still
   pair 1's. The per-tab export has honoured .chosen all along, and refuses
   outright when the selection is empty; the project summary did not, so the
   two documents disagreed about what to buy. An explicitly empty selection
   is an answer, not a missing one, and does not fall back to pair 1.
   Found by an outside review. */
const leadPair=R=>{
  if(!R||!Array.isArray(R.picked)||!R.picked.length) return null;
  const i=leadIdx(R);
  return i<0?null:(R.picked[i]||null);
};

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
    /* These printed the internal keys - "rnp", "wt" - while the guide sheet
       beside them printed "SpCas9 WT". A workbook is read by someone who
       never saw the menu, and "wt" names nothing to them. */
    [fr?"Délivrance":"Delivery",(S.cfg&&S.cfg.deliv)
      ?(L()["opt-"+S.cfg.deliv]||S.cfg.deliv):""],
    [fr?"Nucléase":"Nuclease",(S.cfg&&S.cfg.nuc)?NUC(S.cfg.nuc).label:""],
    /* Whether anyone checked that these oligos amplify ONE place. The site
       cannot compute it - the UCSC host that answers BLAT and In-Silico PCR
       refuses cross-origin requests - so the export asks the reader, and the
       reader may legitimately say "skip". Until now the answer decided only
       whether to keep asking and was then dropped, so a workbook carried the
       sequences to order without carrying whether they had been checked: two
       identical files, one verified and one waved through. The row states
       what was ANSWERED, and says in the same breath that the site did not
       compute it - a prediction and a reader's judgement are different
       claims and must not collapse into one tick. */
    ...checkRows(fr),
    [fr?"Généré le":"Generated",now],
    [fr?"Outil":"Tool",SITE],
    /* Which code produced this workbook. Without it a file found months later
       cannot be attributed to the rules that made it, and those rules have
       already changed once. */
    [fr?"Version du site":"Site version",versionLabel()],
    /* The full reference, here rather than on a button. The footer's button
       now hands over the short methods line, which is what a reader pastes
       inline - but a workbook outlives the session that made it, and the
       person who opens it months later is the one who needs an author, a
       title and a year. Two forms, each where it is actually used. */
    [fr?"Citation":"Citation",buildCitation()]
  ].concat(summarySequences(fr)));

  /* Who the sheet is about, repeated on every sheet that can leave the
     workbook alone - and the export question lets the Summary be unticked,
     so any of them can. A guide table that names neither gene nor assembly
     nor transcript cannot be read six months later, and an exon number means
     nothing without the catalogue it was numbered in. Found by an outside
     review. */
  /* Which design spacers may be marked in THIS project's guide tables. The
     green fill says "the primers in this workbook were built from this row",
     so a design belonging to another gene or assembly must not colour a row
     here: the colour asserts a provenance, and asserting the wrong one is
     worse than asserting none. The order block already applied this rule;
     the highlighting did not. Found by an outside review. */
  const sameCtx=()=>{
    const pa=(S.cfg&&S.cfg.species)||"";
    const fit=R=>!!R&&(!R.gene||!gene||R.gene===gene)&&(!R.species||!pa||R.species===pa);
    return [fit(S.primers)&&S.primers.spacer, fit(S.qpcr)&&S.qpcr.spacer];
  };

  const idLead=()=>[
    [fr?"Gène":"Gene",gene],
    [fr?"Espèce":"Species",(S.cfg&&S.cfg.species)||($("species")&&$("species").value)||""],
    [fr?"Annotation":"Annotation",annotLabel(S.src,S.cfg&&S.cfg.annot)],
    [fr?"Transcrit de référence":"Reference transcript",(S.ref&&S.ref.name)||""],
    [fr?"Chromosome":"Chromosome",(S.ref&&S.ref.chrom)||""],
    [fr?"Données UCSC lues le":"UCSC data read on",S.fetched||""]];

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
    idLead().concat([[]]).concat(
    [[fr?"Ciblé":"Targeted",fr?"Exon":"Exon",fr?"Transcrits":"Transcripts",fr?"Longueur":"Length",fr?"Codant":"Coding","% CDS","≢3","NMD",fr?"Domaines":"Domains",fr?"Score":"Score"]]
    .concat(S.exons.map(e=>[
      S.exon&&e.n===S.exon.n?(fr?"guides dessinés ici ▶":"guides designed here ▶")
        :(e.n===S.reco?(fr?"recommandé":"recommended"):""),
      e.n,`${e.nTx}/${e.nTot}`,e.len,e.cl,Math.round(100*e.pos)+"%",e.mod3?"oui":"non",e.nmdRisk?"risque":"ok",
      (e.dom||[]).map(d=>d.desc||d.type).join("; "),+e.score.toFixed(2)]))));

  /* Two sheets, not one. A workbook sent to a colleague showed fourteen guides
     of which eleven were rejected, and nothing but a verdict column told them
     apart - the rejected ones are kept because a high S beside one shows what
     you would have ordered without the off-target check, but they are not what
     the file is for. The rejected sheet is offered UNTICKED. */
  /* Three things this table said badly, all of them at an order form.
     The Spacer column was not marked as the thing to order and the PAM
     column was not marked as the thing NOT to order - the single-sheet
     export marks both - so a reader pasted twenty-three bases into a vendor
     form. The spacer cell can also be one base LONGER than its own header
     says, because a lowercase g is prepended when the U6 promoter needs one,
     and nothing on the sheet said so: it reads as a typo to remove. And the
     exonic off-target columns, which are what the ranking now orders on,
     existed only in the per-tab file - a workbook that ranks on numbers it
     does not print cannot be checked. Found by an outside review. */
  const nz=NUC(S.cfg&&S.cfg.nuc);
  const gRow=g=>[g.finalRank||"",g.notScored?"":+g.S.toFixed(1),(g.needG?"g":"")+g.spacer,g.pam,g.strand,
      g.rs2==null?"":Math.round(g.rs2),g.cfd==null?"":Math.round(g.cfd),g.mit==null?"":Math.round(g.mit),
      g.oofFinal==null?"":Math.round(g.oofFinal),mmCell(g,fr),
      g.exonN==null?"":(g.exonN+((g.exonGenes&&g.exonGenes.length)?" ("+g.exonGenes.join(", ")+")":"")),
      g.exonWorst==null?"":+g.exonWorst.toFixed(3),
      g.notScored?(fr?"non évalué":"not assessed"):(g.gateFail?(fr?"écarté ":"rejected ")+g.gateFail:(g.finalRank<=S.cfg.n?(fr?"choix ":"choice ")+g.finalRank:(fr?"réserve":"backup")))];
  const gHead=[[fr?"Rang":"Rank","S",
      `Spacer ${nz.spacer} nt — ${fr?"À COMMANDER":"TO ORDER"}`,
      `PAM ${nz.pam} ${nz.side===5?(fr?"en 5' du spacer":"5' of the spacer")
                                  :(fr?"en 3' du spacer":"3' of the spacer")} — ${fr?"NE PAS COMMANDER":"DO NOT ORDER"}`,
      fr?"Brin":"Strand","RS2","CFD","MIT","OOF","0/1/2/3 MM",
      fr?`Off-targets exoniques (${exonMinWords(fr)})`:`Exonic off-targets (${exonMinWords(fr)})`,
      fr?"Pire CFD exonique":"Worst exonic CFD",
      fr?"Verdict":"Verdict"]];
  /* The lead the guide tables carry, on top of the shared identity: which
     exon, which nuclease, and what the extra g is. */
  const gLead=()=>idLead().concat([
    [fr?"Exon ciblé":"Target exon",S.exon?S.exon.n:""],
    [fr?"Nucléase":"Nuclease",nz.label],
    [fr?"Minuscule g en tête":"Leading lowercase g",fr
      ? "ajoutée par le site, non génomique : le promoteur U6 transcrit mal sans G initial. Elle fait partie de l'oligo à commander, pas de la cible — la colonne Spacer peut donc compter une base de plus que son titre."
      : "added by the site, not genomic: the U6 promoter transcribes poorly without a leading G. It is part of the oligo to order, not of the target — so the Spacer column can hold one base more than its heading says."],
    []]);
  if(S.final&&S.final.length){
    /* The guide the Sanger and RT-qPCR primers were actually designed from,
       filled green in the Spacer column. A ranked table of a dozen rows does
       not say which line the rest of the workbook rests on, and since the
       export question now lets the reader DESIGN FROM ANY GUIDE, it is no
       longer safe to assume it is the one ranked first. Matched on the raw
       spacer, not on the cell text, which carries a leading "g" when the U6
       promoter needs one. */
    const kept=S.final.filter(g=>g.finalRank);
    const from=sameCtx().filter(Boolean);
    const gPaint=[];
    kept.forEach((g,i)=>{ if(from.indexOf(g.spacer)>=0) gPaint.push({r:i+1,c:2,level:"pass"}); });
    const L=gLead();
    /* The paint rows move with the lead: a fill on the wrong row says the
       primers came from a guide they did not come from. */
    const shift=p0=>({r:p0.r+L.length,c:p0.c,level:p0.level});
    if(kept.length) add(fr?"Guides classés":"Ranked guides",
        L.concat(gHead,kept.map(gRow)),false,gPaint.map(shift));
    const out0=S.final.filter(g=>!g.finalRank);
    if(out0.length) add(fr?"Guides écartés":"Rejected guides",
        L.concat(gHead,out0.map(gRow)),true);
  }
  /* Same green mark on the un-ranked sheet. Without a CRISPOR file this is the
     only guide table the workbook has, and the reader's question is identical:
     which of these lines did the primers come from. */
  if(!(S.final&&S.final.length)&&S.guides&&S.guides.length){
    const from=sameCtx().filter(Boolean);
    const cPaint=[];
    S.guides.forEach((g,i)=>{ if(from.indexOf(g.spacer)>=0) cPaint.push({r:i+1,c:2,level:"pass"}); });
    /* Said on the sheet itself, because a reader who meets this table alone
       has no way to know either thing: nothing here has been assessed for
       off-targets, and the table lists EVERY candidate, failures included.
       An earlier wording claimed these guides "pass the gates computable
       without a genome" while the rows below carried g.fails, and the spacer
       column was headed À COMMANDER over them. Found by an outside review:
       a sheet must not offer, as something to order, a row it is itself
       recording as failed. The Spacer column is therefore NOT marked here -
       nothing on this sheet is cleared to order - and the Critères column
       carries each row's own verdict. */
    const L=gLead().concat([
      [fr?"Spécificité":"Specificity",fr
        ? "non évaluée — aucun fichier CRISPOR n'a été lu. Aucune ligne de cette feuille n'est prête à être commandée."
        : "not assessed — no CRISPOR file has been read. No row on this sheet is cleared to order."],
      [fr?"Lecture de la colonne Critères":"Reading the Gates column",fr
        ? "cette feuille liste TOUS les candidats, échecs compris. « ok » : aucun critère calculable sans génome n'est en défaut. « échec : … » nomme ceux qui le sont, et disqualifie la ligne. « attention : … » nomme une réserve, qui ne disqualifie pas."
        : "this sheet lists EVERY candidate, failures included. \"ok\": no gate computable without a genome is in default. \"fail: …\" names the ones that are, and disqualifies the row. \"warn: …\" names a caution, which does not disqualify."],
      []]);
    add(fr?"Guides candidats":"Candidate guides",
      L.concat(
      [[fr?"Rang":"Rank",fr?"Brin":"Strand",
        `Spacer ${nz.spacer} nt`,
        `PAM — ${fr?"NE PAS COMMANDER":"DO NOT ORDER"}`,"GC %","OOF",fr?"Coupure":"Cut",fr?"Critères":"Gates"]],
      /* Failures and cautions were poured into one cell, so a candidate with
         no failure and one caution read, by this sheet's own instructions,
         as one that had failed a gate - and the reader discards it. Found by
         an outside review. */
      S.guides.map(g=>{
        const f=(g.fails||[]).length?(fr?"échec : ":"fail: ")+g.fails.join(","):"";
        const w=(g.warns||[]).length?(fr?"attention : ":"warn: ")+g.warns.join(","):"";
        return [g.rank,g.strand,(g.needG?"g":"")+g.spacer,g.pam,Math.round(g.gc),
                g.oof==null?"":Math.round(g.oof),g.cut+1,
                [f,w].filter(Boolean).join(" — ")||"ok"];
      })),
      false,cPaint.map(p0=>({r:p0.r+L.length,c:p0.c,level:p0.level})));
  }

  /* Which guide these primers validate, on the first line. The sheet listed
     sequences, Tm and amplicon sizes and never named the spacer: in a workbook
     sent to a colleague the link between "choix n° 1" and these oligos existed
     only in the order of the tabs. Above the header rather than as a column,
     because it is one fact about the whole sheet, not a value per row. */
  /* The label said the guide was VALIDATED. The site designs primers for a
     guide; whether they validate anything is a bench result, and a workbook
     that says so invites a reader to read a computation as a measurement.
     Found by an outside review. */
  const forGuide=sp=>sp?[[fr?"Guide d'origine de la conception":"Design-source guide",sp]]:[];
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
     this line.
     The conditions line is printed ONLY for a result that stored the cond it
     ran at (Sanger, qPCR). Excision computes its screening-primer Tm on the
     monovalent default and stores no cond, and a project saved before this
     control existed carries none either; condWords(undefined) falls back to
     the LIVE form, so an export taken after the shared Na/Mg control had been
     moved for another tab would print Mg conditions this Tm never used - the
     same "the one number that makes a Tm checkable said the wrong thing" the
     concentration line above was written to stop. No stored cond, no line:
     this also matches io/export.js, whose excision sheet prints the
     concentration and no conditions row. */
  /* ...and, when the conditions the Tm was computed at do not match the
     documented buffer of the polymerase that was CHOSEN, the row saying so.
     Only a result that carries a polymerase can disagree with one, so the qPCR
     and excision sheets - which have no enzyme control - get nothing, exactly
     as they get no polymerase row. */
  const tmCond=R=>[[fr?"Concentration d'amorce":"Primer concentration",nmWords(R&&R.nM,fr)]]
    .concat(R&&R.cond?[[fr?"Conditions thermodynamiques":"Thermodynamic conditions",condWords(R.cond,fr)]]:[])
    .concat(bufWarn(R));
  const bufWarn=R=>{
    const w=(R&&R.cond&&R.pol)?bufMismatchWords(R.pol,R.cond,fr):"";
    return w?[[fr?"ATTENTION — tampon":"WARNING — buffer",w]]:[];
  };

  /* This workbook builds its own, shorter Sanger sheet rather than calling the
     sanger() builder, because the builder reaches into the tab's markup. It
     still has to carry the same three judgements as the per-tab export - which
     pair this is, and each primer's 3' end - or the two files disagree about
     the only non-measurement on the page.
     And it has to honour the same per-pair selection. It did X.picked.forEach
     and emitted every computed pair, so a reader who unticked all but pair 1
     still got all three here, while the Resume order block - leadPair(), which
     reads .chosen - named only pair 1. One workbook, two documents, disagreeing
     about what to order. Same defect class as the 24 November fix, which taught
     the summary about .chosen and left the sheet builders emitting everything.
     The contract (verified at runtime): .chosen absent -> every pair (back-
     compat); [] -> nothing selected, omit the sheet; [i,...] -> only those,
     lead chosen[0]. leadIdx() already encodes exactly that, so the omit test is
     leadIdx>=0 and the per-row test reuses it rather than restating the rule.
     The Paire column keeps the ORIGINAL index i+1 so the sheet and the on-screen
     table agree about which pair is which, and the paint rows follow the
     FILTERED positions because r advances only on a row that is emitted. */
  if(S.primers&&S.primers.picked&&leadIdx(S.primers)>=0){
    const P=S.primers, term=(k,a)=>glLegend([k],fr,a?{[k]:a}:null)[0].term;
    const used=[], note=k=>{ if(used.indexOf(k)<0) used.push(k); return k; };
    const chosen=Array.isArray(P.chosen)?P.chosen:null;
    /* RepeatMasker's verdict and the fallback-band mark were in the per-tab
       file and not here: a primer inside an Alu is the commonest reason a
       pair with perfect Tm never gives one band, and a forward primer out
       past the normal band needs a long read. Both are judgements, not
       measurements, and this is the copy that dropped them. */
    const head=[fr?"Paire":"Pair",fr?"Statut":"Status",fr?"Sens":"Direction",fr?"Séquence 5'->3'":"Sequence 5'->3'","Tm","GC %",fr?"Extrémité 3'":"3' end",fr?"Plus longue répétition":"Longest run",fr?"Séquence répétée (%)":"Repeat sequence (%)",fr?"Amplicon":"Amplicon",fr?"Coupure depuis F":"Cut from F",fr?"Hybridation":"Annealing"];
    const lead=provenance(P,P.spacer).concat(sangerOps(P,fr),[widenedRow(P,fr)],tmCond(P)),
          body=[], paint=[];
    let r=lead.length+1;
    P.picked.forEach((p,i)=>{
      if(chosen&&chosen.indexOf(i)<0) return;
      const ta=pairTa(P.pol,p.F,p.R);
      const sk=i===leadIdx(P)?"reco":({independent:"fallback",alternative:"altpair",veryclose:"variant"}[p.sepClass]||"variant");
      [["FORWARD",p.F,p.toCut,ta+" C"],["REVERSE",p.R,"",""]].forEach(([lab,pr,cut,an])=>{
        const hot=pr.run>=END_RUN_MIN;
        const rp=Math.round((pr.rep||0)*100), inRep=rp>0;
        const far=lab==="FORWARD"&&p.toCut>TOCUT_BAND[1];
        body.push([i+1,term(note(sk)),lab,pr.seq,+pr.tm.toFixed(1),Math.round(pr.gc),
                   term(note(pr.clamp?"clamp":"noclamp")),hot?term(note("run"),pr.run):pr.run,
                   inRep?term(note("repeat"),rp):rp,p.amp,
                   far?term(note("far"),p.toCut):cut,an]);
        paint.push({r,c:1,level:sk==="reco"?"pass":(sk==="fallback"?"mut":"warn")},
                   {r,c:6,level:pr.clamp?"pass":"mut"});
        if(hot) paint.push({r,c:7,level:"warn"});
        if(inRep) paint.push({r,c:8,level:"warn"});
        if(far) paint.push({r,c:10,level:"warn"});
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
  /* Honours .chosen by the same contract as the Sanger sheet above, and for the
     same reason: this builder did Q.picked.forEach and emitted every pair, so a
     reader who unticked all but one still got all three here while the Resume
     named only the kept one. leadIdx>=0 omits the sheet on an empty selection;
     the per-row test skips an unticked index and keeps the original Paire
     number, and the paint rows follow the filtered positions. */
  if(S.qpcr&&S.qpcr.picked&&S.qpcr.picked.length&&S.qpcr.chem!=="probe"&&leadIdx(S.qpcr)>=0){
    const Q=S.qpcr, term=(k,a)=>glLegend([k],fr,a?{[k]:a}:null)[0].term;
    const used=[], note=k=>{ if(used.indexOf(k)<0) used.push(k); return k; };
    const chosen=Array.isArray(Q.chosen)?Q.chosen:null;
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
      .concat(tmCond(Q)), body=[], paint=[];
    let r=lead.length+1;
    Q.picked.forEach((p,i)=>{
      if(chosen&&chosen.indexOf(i)<0) return;
      const sk=i===leadIdx(Q)?"reco":({independent:"fallback",alternative:"altpair",veryclose:"variant"}[p.sepClass]||"variant");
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
    provenance(S.qpcr,S.qpcr.spacer).concat([[]]).concat(
    [[fr?"Exons":"Exons",fr?"nt après coupure":"nt after cut",fr?"Position ARNm":"mRNA position",fr?"Coordonnée":"Coordinate",fr?"Intron":"Intron"]]
    .concat(S.qpcr.okJunc.map(J=>[`${J.left}-${J.right}`,J.dCut,J.mPos,`${S.qpcr.chrom}:${J.gPos}`,J.intron]))));

  /* The screening primers go in the sheet that states their products.
     It printed the wild-type and deleted sizes and neither oligo, nor either
     Tm - and they appear nowhere else in this workbook, so a reader who took
     the whole-project route got the predicted result of the screening
     experiment and no way to order it. The per-tab builder in io/export.js
     keeps them; the shorter project copy dropped them. Found by an outside
     review. */
  /* Excision has no per-pair tick in the UI today, so .chosen is always absent
     and every pair is emitted - but it builds pairs the same way, and honours
     the same contract (leadIdx>=0 to build, skip an unticked index, keep the
     original Paire number) so a selection added later cannot make this sheet
     disagree with the order block the way the Sanger and qPCR sheets did. */
  if(S.exc&&S.exc.picked&&leadIdx(S.exc)>=0){
    const E=S.exc, chosen=Array.isArray(E.chosen)?E.chosen:null;
    add(fr?"Excision":"Excision",
    provenance(E,null).concat(tmCond(E)).concat(
    [[fr?"Paire":"Pair",fr?"Guide":"Guide",fr?"Spacer":"Spacer","PAM",fr?"Brin":"Strand","GC %",fr?"Coupure":"Cut",fr?"Délétion":"Deletion",fr?"PCR sauvage":"PCR WT",fr?"PCR délété":"PCR deleted",
      fr?"Amorce criblage 5'->3'":"Screening primer 5'->3'","Tm","GC %"]]
    .concat(E.picked.flatMap((p,i)=> chosen&&chosen.indexOf(i)<0 ? [] : [
      /* The SECOND copy of this column. "amont"/"aval" named the genomic
         side while reading as a transcript direction, so on a minus-strand
         gene the two were swapped - and the single-sheet export in
         io/export.js was fixed while this one, the sheet inside the project
         workbook, kept the old labels. Caught by reading the bytes the page
         actually writes, not the diff. The neighbouring exon says the same
         thing on either strand, and it is what the screen shows. */
      [i+1,fr?`côté exon ${E.prev.n}`:`exon ${E.prev.n} side`,(p.g1.needG?"g":"")+p.g1.spacer,p.g1.pam,p.g1.strand,Math.round(p.g1.gc),p.g1.cut+1,p.del,p.pcr?p.pcr.wt:"",p.pcr?p.pcr.mut:"",
       p.pcr?"FORWARD "+p.pcr.F.seq:"",p.pcr?+p.pcr.F.tm.toFixed(1):"",p.pcr?Math.round(p.pcr.F.gc):""],
      [i+1,fr?`côté exon ${E.next.n}`:`exon ${E.next.n} side`,(p.g2.needG?"g":"")+p.g2.spacer,p.g2.pam,p.g2.strand,Math.round(p.g2.gc),p.g2.cut+1,"","","",
       p.pcr?"REVERSE "+p.pcr.R.seq:"",p.pcr?+p.pcr.R.tm.toFixed(1):"",p.pcr?Math.round(p.pcr.R.gc):""]]))));
  }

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
