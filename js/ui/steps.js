import {S} from "../core/state.js";

/* Collapsible step boxes.
 *
 * The Design tab is one long column of five panels; once the experiment is
 * configured, step 1 is just a wall between the user and the results. Each
 * panel gets a toggle that folds everything under its title.
 *
 * The button is built here rather than written into index.html because
 * applyLang() rewrites each heading with textContent, which would wipe any
 * child element of the <h2>. It is inserted as a sibling of the heading and
 * positioned over the panel's top-right corner, so a language switch leaves
 * it untouched. */

const CHEVRON=`<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" focusable="false">
  <path d="M3.5 6 L8 10.5 L12.5 6" fill="none" stroke="currentColor" stroke-width="1.8"
        stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const label=(open,fr)=>open
  ? (fr?"Replier cette étape":"Collapse this step")
  : (fr?"Déplier cette étape":"Expand this step");

function sync(step){
  const b=step.querySelector(":scope > .panel > .step-toggle");
  if(!b) return;
  const open=!step.classList.contains("collapsed");
  b.setAttribute("aria-expanded",String(open));
  b.setAttribute("title",label(open,S.lang==="fr"));
  b.setAttribute("aria-label",label(open,S.lang==="fr"));
}

export function toggleStep(step,force){
  const open=force==null ? step.classList.contains("collapsed") : force;
  step.classList.toggle("collapsed",!open);
  sync(step);
}

/** Re-open a step that is being activated: a collapsed step filling with new
 *  results behind a folded title reads as the app having done nothing. */
export function expandStep(n){
  const e=document.getElementById("s"+n);
  if(e&&e.classList.contains("collapsed")) toggleStep(e,true);
}

/** Keep the button's accessible name in the current language. */
export function relabelSteps(){
  document.querySelectorAll(".step").forEach(sync);
}

export function initSteps(){
  /* Registered HERE and not at module scope: a listener at module scope makes
     this file throw "document is not defined" the moment node imports it,
     which is how js/io/scope.js broke the suite once already. */
  document.addEventListener("step:activate",e=>{
    const n=e&&e.detail&&e.detail.n;
    if(n!=null) expandStep(n);
  });
  document.querySelectorAll(".step").forEach(step=>{
    const panel=step.querySelector(":scope > .panel");
    const h=panel&&panel.querySelector(":scope > h2");
    if(!panel||!h||panel.querySelector(":scope > .step-toggle")) return;
    if(!panel.id) panel.id=step.id+"-panel";
    const b=document.createElement("button");
    b.type="button";
    b.className="step-toggle";
    b.innerHTML=CHEVRON;
    b.setAttribute("aria-controls",panel.id);
    panel.insertBefore(b,panel.firstChild);
    b.addEventListener("click",()=>toggleStep(step));
    // The heading is a convenient second target for the mouse; it stays a
    // heading, so the button above remains the thing assistive tech operates.
    h.addEventListener("click",()=>toggleStep(step));
    sync(step);
  });
}
