/* Primer concentration, as a control the reader sets rather than a constant.

   Tm depends on it (js/bio/primers.js says how much and why), and the number
   the reader is shown decides the annealing temperature the site prints,
   which goes straight into a thermocycler. A value that moves the answer has
   to be visible and has to travel with the result - which is why
   primerNmWords exists for the workbooks.

   One value for the whole site, held in S.primerNM, with the same control
   drawn in each tab that designs primers. Two controls that disagreed would
   be two annealing temperatures for one experiment.

   A short list, not a free number: every offered value is a concentration a
   published master-mix protocol actually specifies. The options read "250 nM"
   in both languages, so they need no dictionary entry; only the label does. */
import {$} from "../core/dom.js";
import {S} from "../core/state.js";
import {PRIMER_NM, PRIMER_NM_CHOICES} from "../bio/primers.js";

/** The concentration in force. S.primerNM stays null until the reader touches
 *  a control, so the default lives in ONE place and never drifts. */
export const primerNmNow=()=>{
  const v=S.primerNM;
  return (v==null||!isFinite(+v)||+v<=0)?PRIMER_NM:+v;
};

/** How to name a concentration in a workbook header or a table cell. A Tm
 *  without the concentration it was computed at is not reproducible.
 *
 *  `v` is the value the RESULT was computed at, stored on the design when it
 *  ran. It matters because this control takes effect at the next design, not
 *  at the next render: change it after designing and export without
 *  re-running, and the sheet used to print the NEW concentration beside the
 *  OLD Tm - so the one number that makes a Tm checkable said the wrong thing,
 *  and the annealing temperature derived from it with it. About 2 C across
 *  the offered range, which is the whole reason this control exists. Found
 *  by an outside review. Absent, the value in force is used, which is right
 *  for a caption about a design that has not run yet. */
export const nmWords=(v,fr)=>{
  const n=(v==null||!isFinite(+v)||+v<=0)?primerNmNow():+v;
  return `${n} nM${n===PRIMER_NM?(fr?" (défaut)":" (default)"):""}`;
};

/** Fill one select with the choices and select the value in force. Called on
 *  every draw and on every language switch, because the label beside it is
 *  rebuilt then and the two have to agree. */
export function fillPrimerConc(id){
  const sel=$(id); if(!sel) return;
  const cur=primerNmNow();
  sel.innerHTML=PRIMER_NM_CHOICES
    .map(v=>`<option value="${v}"${v===cur?" selected":""}>${v} nM</option>`).join("");
}

/** Bound once per control. `after` is what the caller owns and must redraw -
 *  nothing, in the tabs, because a form field takes effect when the design
 *  button is pressed, the rule this codebase states for every other field. */
export function wirePrimerConc(id,after){
  const sel=$(id); if(!sel) return;
  sel.onchange=()=>{
    const v=parseFloat(sel.value);
    S.primerNM=isFinite(v)&&v>0?v:null;
    /* The other tabs' controls are filled from S on their next draw, so they
       cannot disagree with this one. */
    if(after) after();
  };
}
