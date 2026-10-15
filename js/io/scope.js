/* io/scope.js — "this page only, or the whole project?"
   Lives here rather than in app.js because three different places raise the
   same question: the Design tab's final table, every tab's data-xl download,
   and the RT-qPCR tab, whose export is its own code because it writes only the
   pairs the user ticked. A copy in each would be three chances to drift. */
import {$} from "../core/dom.js";
import {S} from "../core/state.js";
import {exportProject, projectSheets} from "./project.js";

/* "Export" meant two different things depending on which button you happened to
   find: the one under a tab wrote that tab alone, the one in the header wrote
   the whole session. Nothing on screen said the other existed, so a user who
   had designed guides, Sanger primers and qPCR primers for one gene went away
   with three files and no way to know a single workbook was available.
   The download now asks - but only when there IS something else to include.
   A question with one possible answer is noise, so a session holding one table
   downloads it straight away, exactly as before. */
let pendingOne=null, pendingBtn=null;

/* The question is a list of ticks, not a yes/no: a reader who has run three
   tabs wants two of them in the file as often as all three, and the earlier
   "this page / everything" pair could not express that. Every sheet the session
   actually holds gets a tick, all of them on by default, because a reader who
   opened the question usually wants more than the page they are standing on.
   "This page only" stays a button of its own: a tab's own file is not the same
   table as its sheet in the project workbook - the RT-qPCR export carries only
   the pairs you ticked, in sixteen columns nothing else uses - so it is a
   different output, not a subset. */
export function askScope(btn,writeOne){
  wire();
  const fr=S.lang==="fr";
  const sheets=projectSheets();
  if(sheets.length<2){ writeOne(); return; }
  pendingOne=writeOne; pendingBtn=btn;
  const host=btn.closest(".row")||btn;
  const old=$("xlScope"); if(old) old.remove();
  const el=document.createElement("div");
  el.className="note"; el.id="xlScope";
  el.innerHTML=`<b>${fr?"Que voulez-vous exporter ?":"What do you want to export?"}</b>
    <div class="sorthint" style="margin-top:6px">${fr
      ? "Un classeur, une feuille par analyse déjà faite. Décochez ce dont vous n'avez pas besoin."
      : "One workbook, one sheet per analysis already run. Untick whatever you do not need."}</div>
    <div class="xlpicks">${sheets.map((x,i)=>
      `<label><input type="checkbox" class="xlsheet" value="${x.name.replace(/"/g,"&quot;")}" checked> ${x.name}</label>`).join("")}</div>
    <div class="row" style="margin-top:8px">
      <button class="btn" type="button" data-xlpick="sel">${fr?"Télécharger la sélection":"Download the selection"}</button>
      <button class="btn ghost" type="button" data-xlpick="one">${fr?"Cette page seulement":"This page only"}</button>
      <button class="btn ghost" type="button" data-xlpick="cancel">${fr?"Annuler":"Cancel"}</button>
    </div>`;
  host.insertAdjacentElement("afterend",el);
  const first=el.querySelector("[data-xlpick]"); if(first) first.focus();
}

/* Wired on first use, not at module scope: tools/test.mjs imports the tab
   modules in node, where there is no document, and the suite asserts that no
   module does DOM work merely by being imported. */
let wired=false;
function wire(){
  if(wired||typeof document==="undefined") return;
  wired=true;
  document.addEventListener("click",e=>{
    const p=e.target.closest&&e.target.closest("[data-xlpick]");
    if(!p) return;
    const el=$("xlScope");
    const picked=el?[...el.querySelectorAll(".xlsheet")].filter(c=>c.checked).map(c=>c.value):[];
    if(el) el.remove();
    const pick=p.dataset.xlpick, one=pendingOne, btn=pendingBtn;
    pendingOne=null; pendingBtn=null;
    if(pick==="one"&&one) one();
    else if(pick==="sel") exportProject(picked,btn);
  });
}
