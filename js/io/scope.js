/* io/scope.js — "this page only, or the whole project?"
   Lives here rather than in app.js because three different places raise the
   same question: the Design tab's final table, every tab's data-xl download,
   and the RT-qPCR tab, whose export is its own code because it writes only the
   pairs the user ticked. A copy in each would be three chances to drift. */
import {$} from "../core/dom.js";
import {S, assessed} from "../core/state.js";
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
/* One table for what a runnable analysis is called, where it lives, and how to
   tell whether it produced anything. Three places need it - the tick's label,
   the decision to offer the tick at all, and the warning when a tick produced
   nothing - and three copies would be three chances to disagree. */
const RUNS={
  sanger:{tab:"primers", view:"viewPrimers",
          ran:()=>!!S.primers,
          done:()=>!!(S.primers&&S.primers.picked&&S.primers.picked.length),
          fr:"Primers Sanger", en:"Sanger primers"},
  /* An empty `picked` is an ARRAY, and an empty array is truthy. Asking
     `!!S.qpcr.picked` judged a run that kept NOTHING to be a run that
     succeeded: the sheet never reached the workbook, and the tick stopped being
     offered afterwards, so the analysis could not even be retried. Length, not
     existence. With a hydrolysis probe the site designs no primers at all - it
     lists the usable junctions, and that list is the result. */
  qpcr  :{tab:"qpcr", view:"viewQpcr",
          /* S.qpcr holds a DESIGN, so it is null both when the run fell over
             and when it finished having kept nothing. S.qpcrRun marks the
             second, which is the common case and the one worth saying. */
          ran:()=>!!(S.qpcr||S.qpcrRun),
          done:()=>!!(S.qpcr&&((S.qpcr.picked&&S.qpcr.picked.length)
                    ||(S.qpcr.chem==="probe"&&S.qpcr.okJunc&&S.qpcr.okJunc.length))),
          fr:"Amorces RT-qPCR", en:"RT-qPCR primers"}
};
const RUN_ORDER=["sanger","qpcr"];

/* Which guide a pending analysis is designed FROM. It was always guide n° 1,
   silently - Reported: "for primers Sanger and amorces PCR to be calculated,
   the user should choose for which sequence. By default use like now the best
   candidate." The top-ranked guide is not always the one you order: guides
   inside one tier are separated by less than the resolution of the predictors,
   and the reader may be choosing on position in the exon or on ease of
   validation. The ranked list, best first, so the default is unchanged. */
function candidates(){
  const fr=S.lang==="fr";
  const keep=(S.final||[]).filter(g=>g.finalRank).sort((a,b)=>a.finalRank-b.finalRank);
  if(keep.length) return keep.map(g=>({spacer:g.spacer,
    label:(fr?`Choix n° ${g.finalRank}`:`Choice #${g.finalRank}`)+" — "+g.spacer}));
  /* Before a CRISPOR file has been read there is no ranking, only the guides
     that pass the gates computable without a genome. Offer those rather than
     nothing: the hand-off worked from them already. After one has been read
     and ranked nothing, there is nothing to offer, and saying so is the
     answer. */
  if(assessed()) return [];
  return (S.guides||[]).filter(g=>!g.fails.length).slice(0,12)
    .map((g,i)=>({spacer:g.spacer, label:(fr?`Candidat ${i+1}`:`Candidate ${i+1}`)+" — "+g.spacer}));
}

function runnable(){
  const g=(S.final||[]).find(x=>x.finalRank===1)
        ||(assessed()?null:(S.guides||[]).find(x=>!x.fails.length));
  if(!g) return [];
  const fr=S.lang==="fr";
  return RUN_ORDER.filter(k=>!RUNS[k].done()).map(k=>({kind:k,
    label:(fr?RUNS[k].fr:RUNS[k].en)+(fr?" \u2014 \u00e0 calculer":" \u2014 run now")}));
}

/* An analysis can run perfectly and still produce nothing. A user ticked the
   RT-qPCR line on RHO: the design ran, and no pair satisfied every constraint
   at once - its own tab says so at length, naming the constraint that
   eliminated the most combinations and what to change. But the export question
   had already closed, the workbook was written without that sheet, and NOTHING
   on screen said why. From where he stood, the tick had simply done nothing.
   The file is still written - the other sheets in it are real - and this box
   names which analysis came back empty, says whether it even finished, and
   offers the tab that holds the reason. */
/* What the run produced AND what it could not, in one box. Naming the sheets
   that were added is the other half of naming the ones that were not: an
   export that silently grows by two sheets is as hard to trust as one that
   silently loses them. `added` is read from the project, so it is the sheets
   that really reached the workbook. */
function missed(added,kinds,btn){
  added=added||[];
  if((!kinds.length&&!added.length)||!btn||!btn.parentNode||typeof document==="undefined") return;
  const fr=S.lang==="fr";
  const line=k=>{
    const name=fr?RUNS[k].fr:RUNS[k].en, ran=RUNS[k].ran();
    return `<div${kinds.length>1?' style="margin-top:6px"':""}><b>${name} ${
      fr?"\u2014 rien \u00e0 exporter.":"\u2014 nothing to export."}</b> ${fr
      ? (ran?"L'analyse a tourn\u00e9 et n'a retenu aucune paire : sur ce guide, aucune combinaison ne satisfait toutes les contraintes \u00e0 la fois."
            :"L'analyse ne s'est pas termin\u00e9e.")
      : (ran?"The analysis ran and kept no pair: on this guide, no combination satisfies every constraint at once."
            :"The analysis did not finish.")}</div>`;
  };
  const gained=added.length?`<div${kinds.length?' style="margin-bottom:8px"':""}><b>${fr
      ? (added.length>1?"Feuilles ajoutées au classeur :":"Feuille ajoutée au classeur :")
      : (added.length>1?"Sheets added to the workbook:":"Sheet added to the workbook:")
    }</b> ${added.join(fr?", ":", ")}.</div>`:"";
  const box=document.createElement("div");
  box.className=kinds.length?"note warn":"note";
  box.setAttribute("role","note");
  box.innerHTML=`${gained}${kinds.map(line).join("")}
    ${!kinds.length?"":`<div style="margin-top:8px">${fr
      ? `Le classeur a \u00e9t\u00e9 \u00e9crit <b>sans cette feuille</b> ; le reste de votre s\u00e9lection y est. ${
          kinds.length>1?"Chaque onglet concern\u00e9 donne sa raison exacte et ce qu'il faut changer."
                        :"L'onglet donne la raison exacte et ce qu'il faut changer."}`
      : `The workbook was written <b>without that sheet</b>; the rest of your selection is in it. ${
          kinds.length>1?"Each tab concerned gives its own reason and what to change."
                        :"Its tab gives the exact reason and what to change."}`}</div>`}
    <div class="row" style="margin-top:10px">
      ${kinds.map(k=>`<button type="button" class="btn ghost" data-misstab="${k}">${fr
        ? `Voir l'onglet ${RUNS[k].fr}`:`Open the ${RUNS[k].en} tab`}</button>`).join("")}
      <button type="button" class="btn ghost" data-missclose="1">${fr?"Fermer":"Dismiss"}</button>
    </div>`;
  box.querySelectorAll("[data-misstab]").forEach(b=>{ b.onclick=()=>{
    const r=RUNS[b.dataset.misstab];
    const t=document.querySelector(`[data-tab="${r.tab}"]`);
    if(t){ t.click(); const v=$(r.view); if(v&&v.scrollIntoView) v.scrollIntoView({block:"start"}); }
    box.remove();
  };});
  box.querySelector("[data-missclose]").onclick=()=>box.remove();
  const host=btn.closest(".row")||btn;
  host.insertAdjacentElement("afterend",box);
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
  /* The guide list is offered whenever there IS one, not only when an
     analysis is still pending. Reported: "I choose candidate n2 but still
     sgRNA n1 is in the à commander section." He had ticked nothing to run,
     so the choice drove nothing and was not recorded anywhere - the workbook
     fell back to the top-ranked guide, and the question he had just answered
     turned out to have been about something else. A reader who opens this
     box and picks a guide is saying which guide the workbook is about. */
  const sheets=projectSheets(), todo=runnable(), cand=candidates();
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
    <div class="xlpicks">${sheets.map(x=>
      `<label><input type="checkbox" class="xlsheet" value="${x.name.replace(/"/g,"&quot;")}"${x.off?"":" checked"}> ${x.name}</label>`).join("")}
      ${todo.map(t=>`<label><input type="checkbox" class="xlrun" value="${t.kind}"> ${t.label}</label>`).join("")}</div>
    ${cand.length?`<label class="f" style="margin-top:8px;max-width:420px">
      <span>${fr?"Guide \u00e0 commander":"Guide to order"}</span>
      <select id="xlFrom">${cand.map(c=>
        `<option value="${c.spacer}"${c.spacer===(S.pick||cand[0].spacer)?" selected":""}>${c.label}</option>`).join("")}</select>
      <span class="sorthint">${fr
        ? `C'est lui qui sera nomm\u00e9 sous \u00ab \u00c0 COMMANDER \u00bb dans le r\u00e9sum\u00e9${todo.length?", et c'est depuis lui que les analyses coch\u00e9es ci-dessus seront calcul\u00e9es":""}.`
        : `It is the one named under "TO ORDER" in the summary${todo.length?", and the one the ticked analyses above will be designed from":""}.`}</span></label>`:""}
    ${todo.length?`<div class="sorthint" style="margin-top:6px">${fr
      ? `Le r\u00e9sultat reste affich\u00e9 dans son onglet.${cand.length>1?" Le premier choix est propos\u00e9 par d\u00e9faut ; \u00e0 l'int\u00e9rieur d'un m\u00eame niveau, l'ordre n'est pas une information."
        :""}`
      : `The result stays on its own tab.${cand.length>1?" The first choice is the default; within one tier, the order is not information."
        :""}`}</div>`:""}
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
    /* Read BEFORE the panel is removed: the select lives inside it. */
    const fromSel=el&&el.querySelector("#xlFrom");
    const from=fromSel?fromSel.value:null;
    if(el) el.remove();
    const pick=p.dataset.xlpick, one=pendingOne, btn=pendingBtn;
    pendingOne=null; pendingBtn=null;
    if(pick==="one"&&one){ one(); return; }
    if(pick!=="sel") return;
    /* Recorded whether or not anything was ticked to run: the choice is a
       statement about the workbook, not only an argument to a design. */
    S.pick=from||null;
    if(!toRun.length||!preparer){ exportProject(picked,btn); return; }
    /* Which sheets the run ADDED is read from the project itself rather than
       from a list of names written here: a sheet renamed in io/project.js would
       otherwise silently stop being exported. */
    const before=projectSheets().map(x=>x.name);
    /* Which ticked analyses came back with nothing is asked of the state, not
       inferred from the sheet list: a sheet can be absent because the analysis
       found nothing OR because it was renamed, and those must not look alike. */
    const empty=()=>toRun.filter(k=>RUNS[k]&&!RUNS[k].done());
    Promise.resolve(preparer(toRun,from)).then(go=>{
      /* The preparer returns false when the reader cancelled at the specificity
         check. Nothing is written then, and no report box is shown: they asked
         for the export to stop, not for a verdict on it. */
      if(go===false) return;
      const added=projectSheets().map(x=>x.name).filter(n=>before.indexOf(n)<0);
      exportProject(picked.concat(added),btn);
      missed(added,empty(),btn);
    }).catch(()=>{ exportProject(picked,btn); missed([],empty(),btn); });
  });
}
