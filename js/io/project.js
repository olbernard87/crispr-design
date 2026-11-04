/* The gDNA verdict comes from the bio layer, not from four branches of its own.
   The copy that used to live here had drifted: it ignored gTm and labelled the
   most dangerous pair type - a genomic product the same length as the cDNA -
   with the single word "none", dropping the DNase instruction the screen gave.
   io/ may import bio/, which is why the shared decision lives there. */
import {nmWords} from "../ui/primer-conc.js";
import {SITE} from "../core/site.js";
import {gShort} from "../bio/gdna.js";
import {NUC} from "../bio/nucleases.js";
import {$, nowStamp, say, today} from "../core/dom.js";
import {F} from "../core/i18n.js";
import {S, assessed} from "../core/state.js";
import {annotLabel, fitCols, glossaryBlock, mmCell, paintSheet, sheetFor, versionLabel} from "./export.js";
import {legend as glLegend} from "../core/glossary.js";
import {exonMinWords} from "../ui/exon-floor.js";
import {thanks} from "../ui/thanks.js";
import {END_RUN_MIN, taBoost} from "../bio/primers.js";

/* The sheets the whole-session workbook would contain, built but not written.
   Separated from the download so the export button can SAY what it is about to
   include - the per-tab button and this one wrote two different things and
   nothing on screen said so - and so the two can never disagree about what the
   project holds: there is one list, and the writer below consumes it. */
/* Which guide a spacer IS, said in the words the reader needs at an order
   form. Four states, and they must not look alike:
     ranked        - the CRISPOR file kept it, and it has a rank
     rejected      - the CRISPOR file threw it out; the primers were designed
                     before that, or from a spacer typed by hand
     unranked      - no CRISPOR file has been read, so nothing about its
                     off-targets is known. Passing the sequence gates is not
                     an off-target assessment, and the old sheet printed this
                     case under the very same words as a ranked guide.
     external      - not in either list: typed straight into the Sanger or
                     RT-qPCR tab. This workbook establishes nothing about it. */
function guideWords(sp,fr){
  if(!sp) return {label:"sgRNA",value:fr
    ? "source non enregistrée pour ces amorces — voir la feuille de l'analyse"
    : "source not recorded for these primers — see the analysis sheet"};
  const fin=(S.final||[]).find(g=>g.spacer===sp)||null;
  const cand=fin?null:((S.guides||[]).find(g=>g.spacer===sp)||null);
  const g=fin||cand;
  const seq=(g&&g.needG?"g":"")+sp;
  const pam=g&&g.pam?" (PAM "+g.pam+")":"";
  if(fin&&fin.finalRank)
    return {label:(fr?"sgRNA n° ":"sgRNA #")+fin.finalRank,value:seq+pam};
  if(fin) return {label:"sgRNA",value:seq+pam+(fr
    ? " — ÉCARTÉ par le fichier CRISPOR"+(fin.gateFail?" ("+fin.gateFail+")":"")
      +" : ne pas commander sans avoir lu la feuille des guides écartés"
    : " — REJECTED by the CRISPOR file"+(fin.gateFail?" ("+fin.gateFail+")":"")
      +": do not order without reading the rejected-guides sheet")};
  if(cand) return {label:"sgRNA",value:seq+pam+(fr
    ? " — candidat non classé : aucun fichier CRISPOR n'a été lu, la spécificité hors cible n'est pas évaluée"
    : " — unranked candidate: no CRISPOR file has been read, off-target specificity is not assessed")};
  return {label:"sgRNA",value:sp+(fr
    ? " — spacer saisi à la main, absent du classement : ce classeur n'établit pas sa spécificité"
    : " — hand-entered spacer, absent from the ranking: this workbook does not establish its specificity")};
}

/* What the Summary was missing: the three sequences you actually order.
   It named the gene, the exon and the nuclease and stopped there, so a reader
   opening the workbook had to go through three other sheets to find the guide
   and its two primer pairs. Reported: "dans l'onglet résumé, indique uniquement
   le sgRNA n1, la première paire Sanger associée et l'amorce PCR associée."

   And then it named the WRONG guide. It printed whichever guide was ranked
   first and appended, to the forward primer, " — designed from X, not from
   sgRNA n° 1". So the one block headed À COMMANDER listed a guide and two
   primer pairs that validate a different guide, and a reader ordering the
   block as printed ordered reagents for two experiments and could run
   neither. The reader chooses the guide - in the export question, or by
   typing a spacer straight into a tab - so the block now names the guide the
   designs actually REST ON, with its rank, and says so when the two designs
   rest on different guides. Found by an outside review, reported by the user:
   "the sgRNA chosen by the user if not the first one should be listed in the
   first sheet in the to order section."

   Primers designed from guide n° 3 are not thereby useless for guide n° 1 -
   an amplicon can bracket both cuts - but nothing here has checked that, and
   a sheet must not imply a compatibility it has not established. */
function summarySequences(fr){
  const out=[];
  const P=S.primers, Q=S.qpcr;
  const pOk=!!(P&&P.picked&&P.picked.length);
  const qOk=!!(Q&&Q.picked&&Q.picked.length);
  const pSp=pOk?(P.spacer||""):null;
  const qSp=qOk?(Q.spacer||""):null;
  /* The fallback used to fire whenever nothing was ranked, which covers two
     opposite states: CRISPOR has not been run yet, or it ran and rejected
     every candidate. In the second the workbook printed, under "TO ORDER", a
     guide the off-target assessment had just thrown out - with no mark on it,
     in the one sheet a reader opens to find what to buy. Found by an outside
     review. assessed() is the discriminator: S.final is written only once a
     file has been read. */
  const ranked=(S.final||[]).find(x=>x.finalRank===1)||null;
  const noneLeft=!ranked&&assessed();
  const fallback=ranked||(assessed()?null:(S.guides||[]).find(x=>!x.fails.length))||null;
  if(!pOk&&!qOk&&!fallback&&!noneLeft) return out;

  out.push([],[fr?"À COMMANDER":"TO ORDER",""]);

  /* A design carries its own gene and assembly. The per-analysis sheets warn
     when they are not the project's; that warning never reached the Summary,
     which is the sheet an order is copied from - and a workbook whose Summary
     says TP53 could list CFTR primers under À COMMANDER. */
  const odd=R=>{
    const bad=[], pg=(S.cfg&&S.cfg.gene)||"", pa=(S.cfg&&S.cfg.species)||"";
    if(R&&R.gene&&pg&&R.gene!==pg) bad.push((fr?"le gène ":"gene ")+R.gene);
    if(R&&R.species&&pa&&R.species!==pa) bad.push((fr?"l'assemblage ":"assembly ")+R.species);
    return bad.length?(fr?"ATTENTION : conçues sur "+bad.join(" et ")+", pas "+(bad.length>1?"ceux":"celui")+" du projet ("+pg+(pa?", "+pa:"")+")"
                         :"WARNING: designed on "+bad.join(" and ")+", not the project's ("+pg+(pa?", "+pa:"")+")"):"";
  };
  const sangerRows=()=>[
    [fr?"Paire Sanger n° 1 — FORWARD":"Sanger pair #1 — FORWARD",P.picked[0].F.seq],
    [fr?"Paire Sanger n° 1 — REVERSE":"Sanger pair #1 — REVERSE",P.picked[0].R.seq]];
  const qpcrRows=()=>[
    [fr?"Paire RT-qPCR n° 1 — FORWARD":"RT-qPCR pair #1 — FORWARD",Q.picked[0].F.seq],
    [fr?"Paire RT-qPCR n° 1 — REVERSE":"RT-qPCR pair #1 — REVERSE",Q.picked[0].R.seq]];
  const none=k=>[k,fr?"non conçue":"not designed"];
  const SANGER=fr?"Paire Sanger":"Sanger pair", QPCR=fr?"Paire RT-qPCR":"RT-qPCR pair";
  const push=rows=>rows.forEach(r=>out.push(r));
  const say1=w=>{ if(w) out.push([fr?"ATTENTION":"WARNING",w]); };

  if(pOk&&qOk&&pSp!==qSp){
    /* Two designs, two guides. Printed as two groups and not as one list:
       ordering both guides does not make one experiment, it makes two
       half-ordered ones. */
    out.push([fr?"ATTENTION":"WARNING",fr
      ? "les amorces Sanger et les amorces RT-qPCR n'ont pas été dessinées depuis le même guide. Ce sont deux conceptions distinctes : commander les deux guides ne fait pas une expérience, il en fait deux."
      : "the Sanger primers and the RT-qPCR primers were not designed from the same guide. These are two separate designs: ordering both guides does not make one experiment, it makes two."]);
    const a=guideWords(pSp,fr); out.push([a.label,a.value]); say1(odd(P)); push(sangerRows());
    const b=guideWords(qSp,fr); out.push([b.label,b.value]); say1(odd(Q)); push(qpcrRows());
  }else if(pOk||qOk){
    const w=guideWords(pOk?pSp:qSp,fr);
    out.push([w.label,w.value]);
    say1(odd(pOk?P:Q)); if(pOk&&qOk&&odd(Q)!==odd(P)) say1(odd(Q));
    push(pOk?sangerRows():[none(SANGER)]);
    push(qOk?qpcrRows():[none(QPCR)]);
  }else if(noneLeft){
    /* Said rather than left blank: an empty line here reads as an oversight,
       and the reader goes looking for the guide in another sheet. */
    out.push([fr?"sgRNA":"sgRNA",fr
      ? "aucun — le fichier CRISPOR a écarté tous les candidats de cet exon. Rien à commander : la feuille des guides écartés donne la raison de chacun."
      : "none — the CRISPOR file rejected every candidate in this exon. Nothing to order: the rejected-guides sheet gives the reason against each."]);
  }else{
    const w=guideWords(fallback.spacer,fr);
    out.push([w.label,w.value],none(SANGER),none(QPCR));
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

  /* Who the sheet is about, repeated on every sheet that can leave the
     workbook alone - and the export question lets the Summary be unticked,
     so any of them can. A guide table that names neither gene nor assembly
     nor transcript cannot be read six months later, and an exon number means
     nothing without the catalogue it was numbered in. Found by an outside
     review. */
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
      g.exonWorst==null?"":g.exonWorst,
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
    const from=[S.primers&&S.primers.spacer,S.qpcr&&S.qpcr.spacer].filter(Boolean);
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
    const from=[S.primers&&S.primers.spacer,S.qpcr&&S.qpcr.spacer].filter(Boolean);
    const cPaint=[];
    S.guides.forEach((g,i)=>{ if(from.indexOf(g.spacer)>=0) cPaint.push({r:i+1,c:2,level:"pass"}); });
    /* And said, on the sheet itself, that nothing here has been assessed for
       off-targets: this table exists precisely because no CRISPOR file has
       been read, and a reader who meets it alone has no way to know that. */
    const L=gLead().concat([[fr?"Spécificité":"Specificity",fr
      ? "non évaluée — aucun fichier CRISPOR n'a été lu. Ces guides passent seulement les critères calculables sans génome."
      : "not assessed — no CRISPOR file has been read. These guides pass only the gates computable without a genome."],[]]);
    add(fr?"Guides candidats":"Candidate guides",
      L.concat(
      [[fr?"Rang":"Rank",fr?"Brin":"Strand",
        `Spacer ${nz.spacer} nt — ${fr?"À COMMANDER":"TO ORDER"}`,
        `PAM — ${fr?"NE PAS COMMANDER":"DO NOT ORDER"}`,"GC %","OOF",fr?"Coupure":"Cut",fr?"Critères":"Gates"]],
      S.guides.map(g=>[g.rank,g.strand,(g.needG?"g":"")+g.spacer,g.pam,Math.round(g.gc),g.oof==null?"":Math.round(g.oof),g.cut+1,(g.fails.concat(g.warns||[]).join(",")||"ok")])),
      false,cPaint.map(p0=>({r:p0.r+L.length,c:p0.c,level:p0.level})));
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
  const tmCond=R=>[[fr?"Concentration d'amorce":"Primer concentration",nmWords(R&&R.nM,fr)]];

  /* This workbook builds its own, shorter Sanger sheet rather than calling the
     sanger() builder, because the builder honours the pair ticks and a project
     file wants every pair. It still has to carry the same three judgements as
     the per-tab export - which pair this is, and each primer's 3' end - or the
     two files disagree about the only non-measurement on the page. */
  if(S.primers&&S.primers.picked){
    const P=S.primers, term=(k,a)=>glLegend([k],fr,a?{[k]:a}:null)[0].term;
    const used=[], note=k=>{ if(used.indexOf(k)<0) used.push(k); return k; };
    const head=[fr?"Paire":"Pair",fr?"Statut":"Status",fr?"Sens":"Direction",fr?"Séquence 5'->3'":"Sequence 5'->3'","Tm","GC %",fr?"Extrémité 3'":"3' end",fr?"Plus longue répétition":"Longest run",fr?"Amplicon":"Amplicon",fr?"Coupure depuis F":"Cut from F",fr?"Hybridation":"Annealing"];
    const lead=provenance(P,P.spacer).concat(tmCond(P)), body=[], paint=[];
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
      .concat(tmCond(Q)), body=[], paint=[];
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
  if(S.exc&&S.exc.picked) add(fr?"Excision":"Excision",
    provenance(S.exc,null).concat(tmCond(S.exc)).concat(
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
