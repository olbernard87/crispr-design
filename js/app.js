/* crispr-design - guide-RNA design for CRISPR experiments.
   Copyright 2026 Olivier Bernard. Licensed under the Apache License,
   Version 2.0; see LICENSE at the root of this repository, and NOTICE for
   the third-party components. The FORECasT ports under js/bio/ stay under
   their own MIT licence (LICENSE-FORECasT.txt).

   One header, on the entry point, rather than forty: this page is served as
   source to every browser that opens it, so the first file a reader lands on
   is the one that has to say the terms. */
/* app.js — composition root.
   Every other module is a leaf or a layer; this is the only file that wires
   them together. It owns three things: the event subscriptions that let the
   render layer stay ignorant of flow and io, the DOM wiring for every button,
   and the debug handle the test harness reads.
   Layering, enforced by tools/audit.js: app > flow > io > ui > bio|data > core.
*/
import {wireConditions, redrawConditions} from "./ui/primer-conc.js";
import {$, copy, say, setStep} from "./core/dom.js";
import {F, toTsv} from "./core/i18n.js";
import {S, noteCheck} from "./core/state.js";
import {SITE} from "./core/site.js";
import {rememberPrefill} from "./ui/handoff.js";
import {initValidate, remountAll, unmountAll} from "./validate.js";
import {VERSION} from "./version.js";
import {relabelNear, wireGeneMemory} from "./ui/genes.js";
import {METHOD_FR, METHOD_IDS, applyLang, hideTip, showTip, tipEl} from "./core/tips.js";
import {chooseExon, runGene} from "./flow.js";
import {loadCrisporFile, loadOfftargetFile, parseCrispor} from "./io/crispor.js";
import {fitCols, paintSheet, sheetFor, tableRows} from "./io/export.js";
import {thanks} from "./ui/thanks.js";
import {capturedErrors, installErrorCapture} from "./ui/report.js";
import {buildCitation, buildMethods} from "./ui/cite.js";
import {askScope, setPreparer} from "./io/scope.js";
import {designBase} from "./tabs/base.js";
import {designExcision} from "./tabs/excision.js";
import {revLookup} from "./tabs/guide.js";
import {designPrime} from "./tabs/prime.js";
import {designPrimers} from "./tabs/primers.js";
import {designQpcr, renderQpcr, verifyPrimers} from "./tabs/qpcr.js";
import {renderCrispor, renderExons, renderFinal, renderGateTable, renderGuides} from "./ui/render.js";
import {SORT} from "./ui/sort.js";
import {askCheck} from "./ui/gate.js";
import {initSteps} from "./ui/steps.js";

/* The Sanger and RT-qPCR designs are deterministic geometry - junction
   placement, Tm, dimer checks - so they finish in milliseconds. Run from the
   export dialog that meant the tab flashed past and the workbook arrived with
   sheets nobody had seen being made. So the tab is shown WITH its result and
   the status line says what was kept, and that stays on screen for a moment
   before the export continues. The pause exists so the result can be read; it
   is not there to suggest the machine was busy, and the summary it holds is
   counted from the design, never asserted. */
const SHOW_RESULT_MS=1400;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
/* Run from the export dialog the pause gives way to a real stop: ui/gate.js
   asks the reader to run the UCSC check it cannot run itself. The pause is
   still used when nothing is asked, so the result is readable either way. */

async function handOff(kind,spacer){
  const fr=S.lang==="fr";
  const gene=(S.cfg&&S.cfg.gene)||$("gene").value;
  const sp=(S.cfg&&S.cfg.species)||$("species").value;
  const an=(S.cfg&&S.cfg.annot)||$("annot").value;
  if(!spacer) return;
  if(kind==="sanger"){
    $("pGene").value=gene; $("pSpecies").value=sp; $("pSeq").value=spacer;
    rememberPrefill({pGene:gene,pSpecies:sp,pSeq:spacer});
    if($("pAnnot")) $("pAnnot").value=an;
    document.querySelector('[data-tab="primers"]').click();
    $("viewPrimers").scrollIntoView({block:"start"});
    say("stP",(fr)=>fr?`Depuis le guide ${spacer} — conception en cours…`
                :`From guide ${spacer} — designing…`);
    await designPrimers();
    /* Only overwrite the status when the design actually FINISHED. It was
       unconditional, and S.primers is null both when the run kept no pair and
       when it never got that far - so a UCSC failure, which the tab reports
       with its own message and its own error state, was replaced a moment
       later by "No pair kept on this guide": a retrieval failure dressed as a
       design limitation, with the reason to retry removed. Found by an
       outside review. The tab's own zero-pair message is longer and names the
       constraint that emptied the pool, so leaving it standing is no loss. */
    const n=(S.primers&&S.primers.picked&&S.primers.picked.length)||0;
    if(S.primers) say("stP",(fr)=>n
      ? (fr?`${n} paire${n>1?"s":""} conçue${n>1?"s":""} autour de la coupure, depuis le guide ${spacer}.`
          : `${n} pair${n>1?"s":""} designed around the cut, from guide ${spacer}.`)
      : (fr?"Aucune paire retenue sur ce guide." : "No pair kept on this guide."));
    await pause(SHOW_RESULT_MS);
  }else{
    $("qGene").value=gene; $("qSpecies").value=sp; $("qSeq").value=spacer;
    rememberPrefill({qGene:gene,qSpecies:sp,qSeq:spacer});
    document.querySelector('[data-tab="qpcr"]').click();
    $("viewQpcr").scrollIntoView({block:"start"});
    say("stQ",(fr)=>fr?`Depuis le guide ${spacer} — conception en cours…`
                :`From guide ${spacer} — designing…`);
    await designQpcr();
    const q=S.qpcr, np=(q&&q.picked&&q.picked.length)||0,
          nj=(q&&q.okJunc&&q.okJunc.length)||0;
    /* Same rule as the Sanger branch above: a design that never completed
       keeps the message that says why. */
    if(q) say("stQ",(fr)=>np
      ? (fr?`${np} paire${np>1?"s":""} RT-qPCR conçue${np>1?"s":""} sur jonction exon-exon, depuis le guide ${spacer}.`
          : `${np} RT-qPCR pair${np>1?"s":""} designed across an exon-exon junction, from guide ${spacer}.`)
      : nj
      ? (fr?`${nj} jonction${nj>1?"s":""} exon-exon utilisable${nj>1?"s":""} pour une sonde d'hydrolyse.`
          : `${nj} usable exon-exon junction${nj>1?"s":""} for a hydrolysis probe.`)
      : (fr?"Aucune paire retenue sur ce guide." : "No pair kept on this guide."));
    await pause(SHOW_RESULT_MS);
  }
}

"use strict";
tipEl.className="tip";
tipEl.hidden=true;
tipEl.setAttribute("role","tooltip");
document.body.appendChild(tipEl);
const TIPSEL="[data-tipkey],[data-tip]";
document.addEventListener("mouseover",e=>{const el=e.target.closest&&e.target.closest(TIPSEL);if(el)showTip(el);});
document.addEventListener("mouseout",e=>{if(e.target.closest&&e.target.closest(TIPSEL))hideTip();});
document.addEventListener("focusin",e=>{const el=e.target.closest&&e.target.closest(TIPSEL);if(el)showTip(el);});
document.addEventListener("focusout",hideTip);
document.addEventListener("keydown",e=>{if(e.key==="Escape")hideTip();});
window.addEventListener("scroll",hideTip,true);
window.addEventListener("resize",hideTip);
METHOD_IDS.forEach(id=>{const e=$(id); if(e) METHOD_FR[id]=e.innerHTML;});
document.querySelectorAll(".lang button").forEach(b=>{
  /* relabelNear AFTER applyLang, and from here rather than from a listener
     of genes.js's own: both would fire on this same click, and only an
     explicit call is guaranteed to run once S.lang has actually changed.
     The suggestion box is built from data, not named after a dictionary
     key, so applyLang cannot reach it - a failed lookup in French used to
     keep "Vouliez-vous dire :" under an English interface. */
  b.onclick=()=>{ if(S.lang===b.dataset.lang) return; S.lang=b.dataset.lang;
                  hideTip(); applyLang(); redrawConditions(); relabelNear(); };
});
$("themeBtn").onclick=()=>{
  const r=document.documentElement;
  const cur=r.getAttribute("data-theme");
  const sysDark=matchMedia("(prefers-color-scheme: dark)").matches;
  r.setAttribute("data-theme", cur? (cur==="dark"?"light":"dark") : (sysDark?"light":"dark"));
};
document.addEventListener("click",e=>{
  const b=e.target.closest&&e.target.closest("[data-handoff]");
  if(!b) return;
  e.preventDefault();
  handOff(b.getAttribute("data-handoff"), b.getAttribute("data-seq"));
});
/* Where the reader was, per tab. Every switch used to scrollTo(0): leaving the
   Design tab halfway down a guide table to check a primer, then coming back,
   put them at the top of the page with the table they were reading several
   screens below. Reported: "when going to Sanger or RT-qPCR, then when going
   back to Design tab, the page is displayed from the top, it should be where I
   left". A tab never visited still opens at the top, which is what the
   scrollTo was right about. */
const TAB_Y={};
document.querySelectorAll('[role="tab"]').forEach(b=>{
  b.onclick=()=>{
    const cur=document.querySelector('[role="tab"][aria-selected="true"]');
    /* Clicking the tab you are already on is not a navigation: it must not
       throw away the position it would then restore. */
    if(cur===b) return;
    if(cur&&cur.dataset.tab) TAB_Y[cur.dataset.tab]=window.scrollY;
    document.querySelectorAll('[role="tab"]').forEach(x=>x.setAttribute("aria-selected", x===b?"true":"false"));
    const views={design:"viewDesign",guide:"viewGuide",primers:"viewPrimers",excision:"viewExc",base:"viewBase",prime:"viewPrime",qpcr:"viewQpcr",method:"viewMethod",donate:"viewDonate"};
    /* Steps 6-8 borrow the Guide-check, Primers and RT-qPCR panels while the
       Design tab shows; another tab gets them back, results included. */
    if(b.dataset.tab==="design") remountAll(); else unmountAll();
    Object.entries(views).forEach(([k,id])=>{const el=$(id); if(el) el.hidden=b.dataset.tab!==k;});
    hideTip();
    /* After the views are swapped, so the page has its new height and the
       browser clamps a position the shorter tab cannot reach. */
    const y=TAB_Y[b.dataset.tab];
    window.scrollTo({top:y==null?0:y,behavior:"instant"});
  };
});
document.addEventListener("click",e=>{
  const el=e.target.closest&&e.target.closest("[data-sort]");
  if(!el) return;
  const [tbl,ix]=el.dataset.sort.split(":"), i=+ix, st=SORT[tbl];
  if(!st||st.col!==i) SORT[tbl]={col:i,dir:1};
  else if(st.dir===1) SORT[tbl]={col:i,dir:-1};
  else SORT[tbl]=null;
  hideTip();
  if(tbl==="exon") renderExons(); else if(tbl==="guide") renderGuides(); else renderFinal();
});
document.addEventListener("keydown",e=>{
  if(e.key!=="Enter"&&e.key!==" ") return;
  const el=e.target.closest&&e.target.closest("[data-sort]");
  if(!el) return;
  e.preventDefault(); el.click();
});
$("goExc").onclick=designExcision;
$("goBase").onclick=designBase;
$("goPrime").onclick=designPrime;
$("goQpcr").onclick=designQpcr;
/* The PCR thermodynamic conditions, one set for the whole site. Both tabs draw
   the same block (primer concentration, Na+, Mg2+, dNTP, profile); wireConditions
   keeps the two copies in step through S and redraws them on any change.
   Unlike the plain form fields, a condition takes effect at once rather than at
   the design button, because it moves the Tm the reader reads off the screen -
   so `after` re-runs the design, but only when one is already shown (changing
   the salt with no result on screen must not launch a search). */
const rerun=(key,go)=>()=>{ if(S[key]) go(); };
wireConditions("p", rerun("primers", designPrimers));
wireConditions("q", rerun("qpcr",    designQpcr));
$("goVerify").onclick=verifyPrimers;
$("goPrimers").onclick=designPrimers;
$("goRev").onclick=revLookup;
$("goGene").onclick=runGene;

/* Enter runs the FORM you are in.
   Only three sequence fields had this, which is backwards: the gene field is
   the one everybody types into, and typing a symbol then reaching for the
   mouse is the commonest action in the app. Delegated so a field added later
   is covered without being wired.
   Textareas are excluded on purpose — Enter there is a newline, and the
   CRISPOR paste box must keep it. isComposing guards IME input, where Enter
   validates the composition rather than the form.

   It used to route by the enclosing SECTION, which is the tab, and a tab is
   not a form. Two ways that was wrong, both found by an outside review:

   - js/validate.js MOVES a panel into step 6, 7 or 8, which live inside
     section#viewDesign. Pressing Enter in the Sanger panel's own pCount or
     pConc after it had moved therefore clicked goGene and restarted the gene
     search - discarding the chosen guide and everything built on it, from a
     keypress meant to design primers. Step 8 the same.
   - The RT-qPCR tab holds TWO forms, the design form and "check your own
     primers", in one section. Enter in vR ran goQpcr, the sgRNA-dependent
     design, rather than goVerify.

   Each form panel now declares its own action in data-run, and the attribute
   travels with the node when it is moved, which is the property the section
   lookup could not have. The section map stays as the fallback for anything
   outside a marked panel - the gene field of the Design tab is the one that
   matters, and it has no panel of its own. */
const RUN={viewDesign:"goGene",viewGuide:"goRev",viewPrimers:"goPrimers",
           viewExc:"goExc",viewBase:"goBase",viewPrime:"goPrime",viewQpcr:"goQpcr"};
document.addEventListener("keydown",e=>{
  if(e.key!=="Enter"||e.isComposing||e.shiftKey||e.ctrlKey||e.metaKey||e.altKey) return;
  const t=e.target;
  if(!t||!t.tagName) return;
  const tag=t.tagName.toLowerCase();
  if(tag!=="input"&&tag!=="select") return;
  if(tag==="input"&&/^(checkbox|radio|file|button|submit)$/.test(t.type||"")) return;
  const owner=t.closest&&t.closest("[data-run]");
  const view=t.closest&&t.closest("section[id]");
  const id=owner?owner.getAttribute("data-run"):(view&&RUN[view.id]);
  const btn=id&&$(id);
  if(!btn||btn.disabled) return;
  e.preventDefault();
  btn.click();
});
/* The Design tab's own download goes through the same question as the others:
   it is the tab most likely to be only one part of what the user wants. */
$("dlXlsx").onclick=e=>askScope(e.currentTarget,writeDesignSheet);
function writeDesignSheet(){
  try{
    const aoa=tableRows();
    const wb=XLSX.utils.book_new();
    const ws=XLSX.utils.aoa_to_sheet(aoa);
    /* One rule for every workbook the site writes (io/export.js): width from
       the longest cell, not from the header. Keying on the header meant a
       sequence column was as wide as the words "Spacer 20 nt". */
    ws["!cols"]=fitCols(aoa);
    XLSX.utils.book_append_sheet(wb,ws,"guides");
    /* Not <gene>_guides_<genome>.xlsx: that is what the CRISPOR drop zone in
       step 4 asks for, so our own result came back in as the input. */
    XLSX.writeFile(wb,`${S.cfg.gene}_crispr-design_${S.cfg.species}.xlsx`);
    const dlb=document.getElementById("dlXlsx"); thanks(dlb.closest(".row")||dlb);
    say("st5","");
  }catch(e){ say("st5",(fr)=>F().dlBlocked,true); }
}
/* toTsv, not join("\t"), on BOTH copy buttons.
   The clipboard is text, and Excel parses text with the decimal separator of
   its own locale: a French Excel read every Tm and GC pasted from here as
   text rather than as a number, so the sheet arrived unusable. The .xlsx
   path deliberately does NOT go through toTsv - it writes real numbers and
   lets Excel localise them itself. See cell() in core/i18n.js. */
$("cpTsv").onclick=e=>copy(toTsv(tableRows()),"st5",e.currentTarget);

/* How the export question runs a design it offered to run. The same path the
   "Sanger" and "qPCR" buttons of the final table take, so what lands in the
   workbook is exactly what the tab shows - and the tab really does show it
   afterwards, which is the point of offering it. The active tab is restored:
   a download should not leave the reader somewhere they did not ask to go. */
/* `from` is the spacer the reader picked in the export question. Absent - no
   choice offered, or an older caller - it falls back to the top-ranked guide,
   which is what this always did. */
/* The catalogue vendor only ever feeds the hydrolysis-probe view: with SYBR
   selected the site designs the primers itself and never reads it. Leaving it
   on screen put "SYBR Green" and "Thermo Fisher - TaqMan" side by side, which
   reads as a contradiction and is really a field that does nothing. It follows
   the chemistry now. */
function syncVendor(){
  const chem=$("qChem"), lab=$("l-qvend");
  const field=lab&&lab.closest?lab.closest("label.f"):null;
  if(chem&&field) field.hidden=(chem.value!=="probe");
  /* A result answers the chemistry it was designed under, and this is the one
     form field whose change makes the result on screen answer a DIFFERENT
     QUESTION rather than an older version of the same one. "A field takes
     effect at the design button" is the rule everywhere else and stays; here
     it left a SYBR pair sitting under a form asking for a catalogue assay,
     and the workbook went on offering that pair. Reported from a real
     export. Dropped from state, not merely hidden: a pair that is invisible
     on screen and still in the file is the worse of the two failures. */
  if(!chem) return;
  /* Tested on BOTH, not on S.qpcr alone. A run that kept no pair leaves
     S.qpcr null and S.qpcrRun set, and S.qpcrRun is what tells the export the
     tab has run at all (js/io/scope.js). With the guard on S.qpcr only, a
     failed SYBR run followed by a switch to a hydrolysis probe left that
     marker standing: the workbook went on offering an RT-qPCR sheet whose
     one fact was a SYBR failure the reader had just moved away from.
     Found by an outside review. */
  const stale=(S.qpcr&&S.qpcr.chem!==chem.value)
            ||(S.qpcrRun&&S.qpcrRun.chem!==chem.value);
  if(stale){ S.qpcr=null; S.qpcrRun=null; say("stQ",""); }
  /* The catalogue vendor decides which search the panel offers. It is not a
     design input - the junctions do not depend on it - so changing it updates
     the result instead of discarding it. What it must not do is what it did:
     nothing at all. The select had no listener, so picking GeneGlobe left
     Thermo Fisher's name and link on the panel, and S.qpcr went on carrying
     the vendor chosen at design time. Reported with the two side by side. */
  const vend=$("qVendor");
  if(S.qpcr&&vend&&S.qpcr.vendor!==vend.value) S.qpcr.vendor=vend.value;
  /* Redrawn even when there was nothing to drop or change: choosing the probe
     with no design yet is the commonest way to arrive here, and the advice and
     the vendor link are the whole answer at that point. */
  renderQpcr();
}
if($("qChem")) $("qChem").addEventListener("change",syncVendor);
if($("qVendor")) $("qVendor").addEventListener("change",syncVendor);
syncVendor();

setPreparer(async (kinds,from)=>{
  const g=(S.final||[]).find(x=>x.finalRank===1)
        ||(S.guides||[]).find(x=>!x.fails.length);
  const spacer=from||(g&&g.spacer);
  if(!spacer) return;
  const back=document.querySelector('[role="tab"][aria-selected="true"]');
  /* Each design stops for the specificity check the browser cannot run. "Skip"
     clears `ask`, so it is not a second Validate: it answers for the rest of
     this export too. "Cancel" returns false, and io/scope.js then writes
     nothing - an export nobody approved should not arrive. */
  let ask=true;
  for(const k of kinds){
    await handOff(k,spacer);
    /* A skip answers for the REST of this export, by design - so the kinds
       that follow it are not unasked, they are declined, and the workbook
       says so. Recording them as "never asked" would let a pair that was
       waved through read as one that merely never came up. */
    if(!ask){ noteCheck(k,"skip"); continue; }
    const a=await askCheck(k,S.lang==="fr");
    if(a==="cancel"){ if(back) back.click(); return false; }
    /* The answer used to be read only to decide whether to keep asking, and
       was then dropped. The workbook is what outlives the session, and it
       carried the ordering sequences without carrying whether anyone had
       checked them. */
    if(a!=="none") noteCheck(k,a);
    if(a==="skip") ask=false;
  }
  if(back) back.click();
  return true;
});

/* Every tab's Excel export, delegated: the buttons live inside markup each
   tab re-renders, so they cannot be wired once by id the way Design's are. */
document.addEventListener("click",e=>{
  const b=e.target.closest&&e.target.closest("[data-xl]");
  if(!b) return;
  const fr=S.lang==="fr";
  const sh=sheetFor(b.dataset.xl);
  if(!sh){ return; }
  /* A builder may refuse because the user has ticked nothing. Until now the
     shared path returned silently on a null sheet, so the button would have
     looked broken; the RT-qPCR tab, which writes its own workbook, had always
     said so. The check comes BEFORE the scope question: being asked what to
     export and then told you selected nothing is the wrong order. */
  if(sh.error==="pick"){
    say(sh.status,(fr)=>fr?"Cochez au moins une paire \u00e0 exporter.":"Tick at least one pair to export.",true);
    return;
  }
  if(b.dataset.xlmode==="copy"){
    copy(toTsv(sh.aoa),sh.status,b);
    return;
  }
  askScope(b,()=>writeOneSheet(b,sh));
});

function writeOneSheet(b,sh){
  try{
    if(typeof XLSX==="undefined") throw new Error("XLSX");
    const wb=XLSX.utils.book_new();
    const ws=XLSX.utils.aoa_to_sheet(sh.aoa);
    ws["!cols"]=fitCols(sh.aoa);
    /* The chip colours a builder asked for. A sheet with no paint list is
       unaffected, so this is safe for every builder that does not use it. */
    paintSheet(ws,sh.paint);
    XLSX.utils.book_append_sheet(wb,ws,sh.sheet.slice(0,31));
    XLSX.writeFile(wb,sh.file);
    say(sh.status,"");
    thanks(b.closest(".row")||b);
  }catch(err){ say(sh.status,(fr)=>F().dlBlocked,true); }
}

/* Redesign with a different synonymous codon. The parser defaults to the
   fewest substitutions; this lets the user take any of the others, which is
   the point of listing them. */
document.addEventListener("click",async e=>{
  const b=e.target.closest&&e.target.closest("[data-codon]");
  if(!b||b.disabled) return;
  const {setForcedCodon,designPrime:dp}=await import("./tabs/prime.js");
  setForcedCodon(b.dataset.codon);
  await dp();
});
/* Editing the requested change invalidates the forced codon: it belonged to
   the previous residue. */
$("xEdit").addEventListener("input",async()=>{
  const {setForcedCodon}=await import("./tabs/prime.js");
  setForcedCodon(null);
});
/* ---------- event subscriptions ----------
   ui/render.js and ui/map.js announce intent rather than calling upward. */
/* An exon clicked in the step-2 table (or in the gene map) is a deliberate
   change of target, and what the user wants next is the new guide list - which
   sits below the fold as soon as the exon table has a dozen rows. The scroll is
   bound to the CLICK, not to chooseExon(): flow.js calls chooseExon() itself
   for the automatic first pick after a gene search, and that must leave the
   page where it is.
   Awaited, so the panel is open and filled before the page moves; and skipped
   when it stays closed, which happens when the sequence fetch failed. */
function scrollToStep(id){
  const el=$(id);
  if(!el||el.classList.contains("off")) return;
  /* Not scrollIntoView({block:"start"}): the masthead is sticky, so that lands
     the panel top at y=0 and its title sits BEHIND the header - measured in
     Chrome, header 102 px tall, "Guides candidats" ending up at y=19. The
     header is measured rather than hard-coded because its height follows the
     viewport: it wraps on a phone, and a constant would be wrong at exactly
     the width where the mistake costs most. */
  const mast=document.querySelector(".mast");
  const off=(mast?mast.getBoundingClientRect().height:0)+10;
  const y0=window.pageYOffset||document.documentElement.scrollTop||0;
  const top=Math.max(0,el.getBoundingClientRect().top+y0-off);
  if(Math.abs(top-y0)<4) return;
  const reduce=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const smooth=!reduce&&"scrollBehavior" in document.documentElement.style
               &&document.visibilityState!=="hidden";
  try{ window.scrollTo({top,behavior:smooth?"smooth":"auto"}); }
  catch(_){ window.scrollTo(0,top); }
  /* A smooth scroll is animated frame by frame, so it does nothing at all
     while the tab is not being painted - measured in this very page in Chrome:
     scrollY stayed at 0 for a full second after the call, while the same call
     with behavior:"auto" landed immediately. The animation is therefore
     verified rather than trusted: if the page has not moved at all, it is
     moved outright. Checked on exact equality, so a reader who scrolled away
     during the animation is left alone. */
  if(!smooth) return;
  setTimeout(()=>{
    if((window.pageYOffset||document.documentElement.scrollTop||0)===y0) window.scrollTo(0,top);
  },400);
}
document.addEventListener("exon:choose", async e => {
  await chooseExon(e.detail.n);
  scrollToStep("s3");
});
/* The raw table travels with the event. The threshold control re-ranks from
   S.guidesRaw rather than from the textarea, which a panel redraw empties. */
document.addEventListener("crispor:parse", e => parseCrispor(e.detail && e.detail.raw));
document.addEventListener("crispor:file", e => {
  const { file, kind } = e.detail;
  (kind === "guides" ? loadCrisporFile : loadOfftargetFile)(file);
});

/* ---------- debug handle ----------
   Module scope is not the global scope, so verify.js can no longer read a bare
   `S`. Rather than leak the whole module graph, expose exactly what the harness
   needs. This is a test seam, documented as such, not a public API. */
/* Gene fields offer the names the failed lookup saw. Nothing is stored. */
wireGeneMemory();

/* Contact address, assembled here rather than written into index.html.
   Address-harvesting crawlers mostly read the served HTML and do not run the
   page's modules, so splitting it costs the reader nothing and removes the
   easiest grab. It is a speed bump, not protection: anyone with a browser
   open sees the real address in the link. */
{
  const a=$("f-contact");
  if(a){
    const user="contact", host=SITE;
    const subject=encodeURIComponent("crispr-design");
    a.href=`mailto:${user}@${host}?subject=${subject}`;
  }
}

/* Build stamp, shown in the footer, quoted in the citation line and carried
   into every export. */
{
  /* 0.0.0 means no release has been declared yet, so the build alone is
     shown: a version number on an undeployed site is a promise nobody made.
     Setting package.json's version and re-stamping makes it appear here and
     in every export, with no other edit. */
  const rel=VERSION.version!=="0.0.0";
  /* The citation line asks for the version to quote in a paper, and a build
     hash is not something a reader can cite - it is an internal fingerprint of
     a working tree. A user asked for the version alone, and the version is
     still what js/ui/cite.js hands over to be quoted.
     But the version alone left a reader unable to tell a page loaded five
     minutes ago from one loaded this morning, and on 2026-11-19 that cost a
     real confusion: a sentence corrected and shipped was read back off a tab
     loaded before the change, and the screen offered nothing to tell the two
     apart. The server already sends no-store and reads from disk per request,
     so nothing was stale but the open tab - which is exactly the case a
     fingerprint on screen settles in one glance, and which will only get
     commoner once a CDN sits in front of the site.
     So the footer now carries all three: the version to cite, the date a
     reader understands, and the hash that names the bytes. The same stamp is
     in every exported workbook through versionLabel(), which is where it
     earns its keep - a sheet of results traceable to the code that produced
     it. Before a release is tagged there is no version to cite, and the date
     and build stand alone. */
  const stamp=`${VERSION.date} · build ${VERSION.build}`;
  const label=`crispr-design ${rel?`v${VERSION.version} · ${stamp}`:stamp}`;
  /* One element, printed once: it is both the build stamp and the version the
     citation line asks the reader to quote. Filled here rather than written
     into the dictionary because applyLang overwrites the text of every element
     it finds a key for - a translated version string would be wiped on the
     first language switch, and the paper would cite nothing. */
  const e=$("f-build");
  if(e) e.textContent=label;
}

/* Is this document still the code the server holds?
   The stamp in the footer says WHICH build is running; this says whether that
   build is still the current one. They answer different questions, and only
   the second one reaches a tab that has been open since this morning - a tab
   re-fetches nothing on its own, whatever Cache-Control the server sent, so
   no header can reach it. That is the case that cost a real confusion on
   2026-11-19: a corrected sentence read back off a page loaded before the
   correction.
   js/version.js is re-fetched with cache:"no-store" and a unique query, and
   its build is compared with the one compiled into this graph. The file is
   one line, so the check costs a request and nothing else.
   What it deliberately does NOT do: claim anything when it cannot tell. A
   failed fetch, a non-200, a body it cannot parse - all leave the bar hidden.
   An institutional network that blocks the site, or a connection that drops,
   must not be rendered to the reader as "your page is out of date", which
   would be the same class of lie as an empty warning column reading as
   "checked, clean".
   What it CANNOT see: a mixed graph, where this file is current and another
   module was served stale from cache. Nothing in the page can see that - the
   build hash covers the whole tree but only one file is re-read. That case is
   for the cache headers at deploy, not for here. */
/* minMs is a field rather than a constant so a harness can ask the second
   question - does a tab coming back to the foreground re-check? - without
   waiting five minutes for it. The alternative is behaviour no test can
   reach, which this codebase has been bitten by before. */
const FRESH={minMs:5*60*1000, at:0};
async function freshness(){
  const now=Date.now();
  /* Set before the await, not after: the load check and a tab coming back to
     the foreground can land in the same tick, and two in flight would ask the
     same question twice. */
  if(now-FRESH.at<FRESH.minMs) return;
  FRESH.at=now;
  let txt="";
  try{
    const r=await fetch(`js/version.js?fresh=${now}`,{cache:"no-store"});
    if(!r.ok) return;
    txt=await r.text();
  }catch(_){ return; }
  const m=txt.match(/build:"([0-9a-f]+)"/);
  if(!m||m[1]===VERSION.build) return;
  const bar=$("stale-bar");
  if(bar) bar.hidden=false;
}
{
  const go=$("stale-go");
  if(go) go.onclick=()=>location.reload();
  freshness();
  /* The moment that matters: a tab the reader comes back to. */
  document.addEventListener("visibilitychange",()=>{
    if(document.visibilityState==="visible") freshness();
  });
}
/* METHOD_IDS is exposed so the browser harness can assert that every Method
   paragraph actually changes language, which the unit suite cannot see. */
/* tableRows is here for the same reason S is: it is what the Export button
   calls, so a harness that reads it is reading the workbook the user gets
   rather than a reconstruction of it. */
/* renderCrispor is here so a harness can REDRAW the panel, which is the
   second half of a defect found by an outside review: the markup rebuilds
   the textarea empty, so a redraw used to leave the page announcing a loaded
   file over nothing. Driving it from a button would mean choosing one of the
   several things that happen to redraw it; calling the renderer names the
   thing being tested. */
window.__crisprDesign = { S, chooseExon, runGene, designPrime, designPrimers, designQpcr,
                          designBase, designExcision, revLookup, tableRows, METHOD_IDS,
                          renderCrispor, FRESH, freshness };

/* ---------- boot ---------- */
/* This runs at line ~440 of this file, which is to say LAST - after every
   import above it has already succeeded. The comment here used to claim
   "first, before anything else can throw", which was the opposite of true:
   a module failing to load throws before this line is ever reached, and that
   is the failure nobody can describe. The two listeners in <head> cover that
   window; this call drains them and takes over. */
installErrorCapture(window);
/* And take back the slow-load notice if it fired while the modules were still
   arriving. Measured at 400 kbps, this page boots cold in about 30 s, so the
   notice in <head> WILL fire on an institutional or mobile link - and nothing
   else ever writes this element, so without this it would stay there, red,
   over a page that works. */
if(window.__bootWarned){
  const f=$("stFoot"); if(f){ f.textContent=""; f.className="status"; }
  ["f-cite","f-build","f-cite-copy","f-ref-copy"].forEach(id=>{const e=$(id); if(e) e.hidden=false;});
  /* And the fallback's own textarea, if the reader pressed the button while
     the page was still arriving: it says "the page did not finish loading"
     and the page has since finished loading. */
  const dump=$("bootDump"); if(dump) dump.remove();
}
/* A resource that 404s does NOT stop the boot: the Excel library and the two
   stylesheets load before any module, so the page comes up, the export throws
   "download blocked" and the styling is simply absent. The problem-report
   button used to be the only thing that named the file; it was removed, so
   the page says it itself. Named, because "something failed" sends nobody
   anywhere, and only for a resource - a thrown exception is already reported
   where it happened. */
{
  const dead=capturedErrors().filter(l=>/^load failed/.test(l))
    .map(l=>(l.split("@").pop()||"").trim().split("/").pop()).filter(Boolean);
  if(dead.length){
    const seen=[...new Set(dead)].slice(0,3).join(", ");
    say("stFoot",(fr)=>F().resFail(seen),true);
  }
}
/* stFoot, not st1. These two buttons sit in the footer and have nothing to do
   with step 1 - and writing there destroyed the very message the reader
   pressed the button to report: say() replaces the text, drops the "err"
   class, and the gene-not-found line it overwrote cannot be brought back.
   Reproduced: "Gène introuvable…" became "Copié dans le presse-papier."
   Every other copy() call site passes the status of the step it belongs to. */
/* The footer asks to be cited and used to offer only a build hash, which
   names no author, no title and no year. */
{ const c=$("f-cite-copy");
  /* The short line, not the bibliography entry: this button is pressed to
     paste a credit into a methods section. */
  if(c) c.onclick=e=>copy(buildMethods(S.lang==="fr"),"stFoot",e.currentTarget);
  /* And the full reference on its own button. Shortening the first one was
     asked for and is right - a methods section wants a parenthesis, not an
     author-title-year entry - but the full reference was then reachable only
     through the Summary sheet of a workbook, which carries a tick box and can
     be unticked. A reader who wants to cite the site properly should not have
     to export a file to find out how. Raised by an outside review. */
  const r=$("f-ref-copy");
  if(r) r.onclick=e=>copy(buildCitation(),"stFoot",e.currentTarget); }
renderGateTable();
/* initSteps BEFORE setStep: setStep now announces step:activate, and the
   listener that re-opens a folded step is registered by initSteps. In the
   other order the very first announcement had nobody listening. */
initSteps();
initValidate();
setStep(1);

/* THE LAST STATEMENT IN THIS FILE, and the only thing the inline script in
   <head> should test. It used to test window.__crisprDesign, which is a debug
   seam published at line ~432 - 38 lines before the page is wired. A throw
   anywhere in between gave a dead page, a dead "Copy a problem report" button
   AND no notice at all: the flag said the application was up while the button
   it points at had no handler. Measured by an independent review with a throw
   injected right after installErrorCapture. */
window.__booted=1;
