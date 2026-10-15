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
let pendingOne=null, pendingBtn=null, preparer=null;

/* Running a design from inside the export question needs the tab modules, and
   js/tabs/qpcr.js already imports this file - calling them from here would be a
   cycle the audit refuses. So app.js, which imports everything, registers how to
   run one and this module only asks. */
export function setPreparer(fn){ preparer=fn; }

/* An analysis the session has not run yet cannot be a sheet in the list, but it
   can be offered as one more line: tick it and it is designed on the spot, from
   the top-ranked guide, before the workbook is written. Off by default - each
   one costs a round trip to UCSC, and a download should not silently become a
   ten-second wait. */
function runnable(){
  const g=(S.final||[]).find(x=>x.finalRank===1)
        ||(S.guides||[]).find(x=>!x.fails.length);
  if(!g) return [];
  const fr=S.lang==="fr", out=[];
  if(!(S.primers&&S.primers.picked&&S.primers.picked.length))
    out.push({kind:"sanger",label:fr?"Primers Sanger \u2014 \u00e0 calculer":"Sanger primers \u2014 run now"});
  if(!(S.qpcr&&S.qpcr.picked))
    out.push({kind:"qpcr",label:fr?"Amorces RT-qPCR \u2014 \u00e0 calculer":"RT-qPCR primers \u2014 run now"});
  return out;
}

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
  const sheets=projectSheets(), todo=runnable();
  if(sheets.length<2&&!todo.length){ writeOne(); return; }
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
      `<label><input type="checkbox" class="xlsheet" value="${x.name.replace(/"/g,"&quot;")}"${x.off?"":" checked"}> ${x.name}</label>`).join("")}
      ${todo.map(t=>`<label><input type="checkbox" class="xlrun" value="${t.kind}"> ${t.label}</label>`).join("")}</div>
    ${todo.length?`<div class="sorthint" style="margin-top:6px">${fr
      ? "Ce qui est \u00e0 calculer l'est depuis le guide n\u00b0 1, et le r\u00e9sultat reste affich\u00e9 dans son onglet."
      : "Anything to run is designed from guide #1, and the result stays on its own tab."}</div>`:""}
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
    const toRun=el?[...el.querySelectorAll(".xlrun")].filter(c=>c.checked).map(c=>c.value):[];
    if(el) el.remove();
    const pick=p.dataset.xlpick, one=pendingOne, btn=pendingBtn;
    pendingOne=null; pendingBtn=null;
    if(pick==="one"&&one){ one(); return; }
    if(pick!=="sel") return;
    if(!toRun.length||!preparer){ exportProject(picked,btn); return; }
    /* Which sheets the run ADDED is read from the project itself rather than
       from a list of names written here: a sheet renamed in io/project.js would
       otherwise silently stop being exported. */
    const before=projectSheets().map(x=>x.name);
    Promise.resolve(preparer(toRun)).then(()=>{
      const added=projectSheets().map(x=>x.name).filter(n=>before.indexOf(n)<0);
      exportProject(picked.concat(added),btn);
    }).catch(()=>exportProject(picked,btn));
  });
}
