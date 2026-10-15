/* app.js — composition root.
   Every other module is a leaf or a layer; this is the only file that wires
   them together. It owns three things: the event subscriptions that let the
   render layer stay ignorant of flow and io, the DOM wiring for every button,
   and the debug handle the test harness reads.
   Layering, enforced by tools/audit.js: app > flow > io > ui > bio|data > core.
*/
import {$, copy, say, setStep} from "./core/dom.js";
import {F} from "./core/i18n.js";
import {S} from "./core/state.js";
import {VERSION} from "./version.js";
import {wireGeneMemory} from "./ui/genes.js";
import {METHOD_FR, METHOD_IDS, applyLang, hideTip, showTip, tipEl} from "./core/tips.js";
import {chooseExon, runGene} from "./flow.js";
import {loadCrisporFile, loadOfftargetFile, parseCrispor} from "./io/crispor.js";
import {sheetFor, tableRows} from "./io/export.js";
import {thanks} from "./ui/thanks.js";
import {exportProject, projectSheets} from "./io/project.js";
import {restoreFromHash, stateToHash} from "./io/share.js";
import {designBase} from "./tabs/base.js";
import {designExcision} from "./tabs/excision.js";
import {revLookup} from "./tabs/guide.js";
import {designPrime} from "./tabs/prime.js";
import {designPrimers} from "./tabs/primers.js";
import {designQpcr} from "./tabs/qpcr.js";
import {renderExons, renderFinal, renderGateTable, renderGuides} from "./ui/render.js";
import {SORT} from "./ui/sort.js";
import {initSteps, relabelSteps} from "./ui/steps.js";

async function handOff(kind,spacer){
  const fr=S.lang==="fr";
  const gene=(S.cfg&&S.cfg.gene)||$("gene").value;
  const sp=(S.cfg&&S.cfg.species)||$("species").value;
  const an=(S.cfg&&S.cfg.annot)||$("annot").value;
  if(!spacer) return;
  if(kind==="sanger"){
    $("pGene").value=gene; $("pSpecies").value=sp; $("pSeq").value=spacer;
    if($("pAnnot")) $("pAnnot").value=an;
    document.querySelector('[data-tab="primers"]').click();
    $("viewPrimers").scrollIntoView({block:"start"});
    say("stP",fr?`Depuis le guide ${spacer} — conception en cours…`
                :`From guide ${spacer} — designing…`);
    await designPrimers();
  }else{
    $("qGene").value=gene; $("qSpecies").value=sp; $("qSeq").value=spacer;
    document.querySelector('[data-tab="qpcr"]').click();
    $("viewQpcr").scrollIntoView({block:"start"});
    say("stQ",fr?`Depuis le guide ${spacer} — conception en cours…`
                :`From guide ${spacer} — designing…`);
    await designQpcr();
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
  b.onclick=()=>{ if(S.lang===b.dataset.lang) return; S.lang=b.dataset.lang; hideTip(); applyLang(); };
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
document.querySelectorAll('[role="tab"]').forEach(b=>{
  b.onclick=()=>{
    document.querySelectorAll('[role="tab"]').forEach(x=>x.setAttribute("aria-selected", x===b?"true":"false"));
    const views={design:"viewDesign",guide:"viewGuide",primers:"viewPrimers",excision:"viewExc",base:"viewBase",prime:"viewPrime",qpcr:"viewQpcr",method:"viewMethod",donate:"viewDonate"};
    Object.entries(views).forEach(([k,id])=>{const el=$(id); if(el) el.hidden=b.dataset.tab!==k;});
    hideTip();
    window.scrollTo({top:0,behavior:"instant"});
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
$("goPrimers").onclick=designPrimers;
$("goRev").onclick=revLookup;
$("goGene").onclick=runGene;

/* Enter runs the tab you are in.
   Only three sequence fields had this, which is backwards: the gene field is
   the one everybody types into, and typing a symbol then reaching for the
   mouse is the commonest action in the app. Delegated per view so a field
   added later is covered without being wired.
   Textareas are excluded on purpose — Enter there is a newline, and the
   CRISPOR paste box must keep it. isComposing guards IME input, where Enter
   validates the composition rather than the form. */
const RUN={viewDesign:"goGene",viewGuide:"goRev",viewPrimers:"goPrimers",
           viewExc:"goExc",viewBase:"goBase",viewPrime:"goPrime",viewQpcr:"goQpcr"};
document.addEventListener("keydown",e=>{
  if(e.key!=="Enter"||e.isComposing||e.shiftKey||e.ctrlKey||e.metaKey||e.altKey) return;
  const t=e.target;
  if(!t||!t.tagName) return;
  const tag=t.tagName.toLowerCase();
  if(tag!=="input"&&tag!=="select") return;
  if(tag==="input"&&/^(checkbox|radio|file|button|submit)$/.test(t.type||"")) return;
  const view=t.closest&&t.closest("section[id]");
  const id=view&&RUN[view.id];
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
    /* Width by HEADER, not by index: adding the Verdict column shifted every
       position and silently widened Coupure and Spacer instead of Spacer and
       PAM. A hard-coded column index is a bug waiting on the next edit. */
    const wide=/spacer|PAM/i;
    ws["!cols"]=aoa[0].map(h=>({wch:wide.test(String(h))?26:Math.max(10,String(h).length+2)}));
    XLSX.utils.book_append_sheet(wb,ws,"guides");
    /* Not <gene>_guides_<genome>.xlsx: that is what the CRISPOR drop zone in
       step 4 asks for, so our own result came back in as the input. */
    XLSX.writeFile(wb,`${S.cfg.gene}_crispr-design_${S.cfg.species}.xlsx`);
    const dlb=document.getElementById("dlXlsx"); thanks(dlb.closest(".row")||dlb);
    say("st5","");
  }catch(e){ say("st5",F().dlBlocked,true); }
}
$("cpTsv").onclick=e=>copy(tableRows().map(r=>r.join("\t")).join("\n"),"st5",e.currentTarget);

/* "Export" meant two different things depending on which button you happened to
   find: the one under a tab wrote that tab alone, the one in the header wrote
   the whole session. Nothing on screen said the other existed, so a user who
   had designed guides, Sanger primers and qPCR primers for one gene went away
   with three files and no way to know a single workbook was available.
   The download now asks - but only when there IS something else to include.
   A question with one possible answer is noise, so a session holding one table
   downloads it straight away, exactly as before. */
let pendingOne=null;
function askScope(btn,writeOne){
  const fr=S.lang==="fr";
  const sheets=projectSheets();
  if(sheets.length<2){ writeOne(); return; }
  pendingOne=writeOne;
  const host=btn.closest(".row")||btn;
  const old=$("xlScope"); if(old) old.remove();
  const el=document.createElement("div");
  el.className="note"; el.id="xlScope";
  el.innerHTML=`<b>${fr?"Que voulez-vous exporter ?":"What do you want to export?"}</b>
    <div class="row" style="margin-top:8px">
      <button class="btn" type="button" data-xlpick="one">${fr?"Cette page seulement":"This page only"}</button>
      <button class="btn" type="button" data-xlpick="all">${fr?`Tout le projet — ${sheets.length} feuilles`:`The whole project — ${sheets.length} sheets`}</button>
      <button class="btn ghost" type="button" data-xlpick="cancel">${fr?"Annuler":"Cancel"}</button>
    </div>
    <div class="sorthint" style="margin-top:6px">${fr?"Feuilles":"Sheets"} : ${sheets.map(x=>x.name).join(", ")}</div>`;
  host.insertAdjacentElement("afterend",el);
  const first=el.querySelector("[data-xlpick]"); if(first) first.focus();
}
document.addEventListener("click",e=>{
  const p=e.target.closest&&e.target.closest("[data-xlpick]");
  if(!p) return;
  const el=$("xlScope"); if(el) el.remove();
  const pick=p.dataset.xlpick, one=pendingOne;
  pendingOne=null;
  if(pick==="one"&&one) one();
  else if(pick==="all") exportProject();
});

/* Every tab's Excel export, delegated: the buttons live inside markup each
   tab re-renders, so they cannot be wired once by id the way Design's are. */
document.addEventListener("click",e=>{
  const b=e.target.closest&&e.target.closest("[data-xl]");
  if(!b) return;
  const fr=S.lang==="fr";
  const sh=sheetFor(b.dataset.xl);
  if(!sh){ return; }
  if(b.dataset.xlmode==="copy"){
    copy(sh.aoa.map(r=>r.join("\t")).join("\n"),sh.status,b);
    return;
  }
  askScope(b,()=>writeOneSheet(b,sh));
});

function writeOneSheet(b,sh){
  try{
    if(typeof XLSX==="undefined") throw new Error("XLSX");
    const wb=XLSX.utils.book_new();
    const ws=XLSX.utils.aoa_to_sheet(sh.aoa);
    // Width from the widest cell, so sequences are readable without dragging.
    const w=[];
    sh.aoa.forEach(r=>r.forEach((c,i)=>{ w[i]=Math.max(w[i]||10,Math.min(42,String(c==null?"":c).length+2)); }));
    ws["!cols"]=w.map(wch=>({wch}));
    XLSX.utils.book_append_sheet(wb,ws,sh.sheet.slice(0,31));
    XLSX.writeFile(wb,sh.file);
    say(sh.status,"");
    thanks(b.closest(".row")||b);
  }catch(err){ say(sh.status,F().dlBlocked,true); }
}
$("shareBtn").onclick=e=>{
  const url=stateToHash();
  try{ history.replaceState(null,"",url); }catch(_){}
  copy(url,"st1",e.currentTarget);
};
$("exportBtn").onclick=exportProject;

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
document.addEventListener("crispor:parse", () => parseCrispor());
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
    const user="olbernard87", host="gmail.com";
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
  const label=`crispr-design ${rel?"v"+VERSION.version+" · ":""}build ${VERSION.build} · ${VERSION.date}`;
  /* One element, printed once: it is both the build stamp and the version the
     citation line asks the reader to quote. Filled here rather than written
     into the dictionary because applyLang overwrites the text of every element
     it finds a key for - a translated version string would be wiped on the
     first language switch, and the paper would cite nothing. */
  const e=$("f-build");
  if(e) e.textContent=label;
}
window.__crisprDesign = { S, chooseExon, runGene, designPrime, designPrimers, designQpcr,
                          designBase, designExcision, revLookup };

/* ---------- boot ---------- */
renderGateTable();
setStep(1);
initSteps();
restoreFromHash();
