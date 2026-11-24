/* The CFD floor, as a control the reader sets rather than a constant.

   The number decides whether a predicted exonic off-target is reported at
   all, so it decides the ranking: a guide carrying one site at 0.000 ranks
   below every clean guide at floor 0, and alongside them at the default. A
   value that moves the answer has to be visible, and a workbook exported with
   it has to say which one was active - that is the other half of this module
   (exonMinWords, read by js/io/export.js).

   Deliberately a short list and not a dial. A dial invites "0.4, to be safe",
   which is not safer: it hides sites the Haeussler evaluation measured as
   real. Every offered value is somebody's published operating point; the
   reasoning lives with the values, in js/bio/crispor-rows.js.

   One value for the whole site, held in S.exonMin, with the same control drawn
   in both places that load an Off-targets file - the Design flow and the
   guide-check tab. Two controls that disagreed would be two answers. */
import {$} from "../core/dom.js";
import {S} from "../core/state.js";
import {EXON_CFD_MIN, EXON_FLOORS} from "../bio/crispor-rows.js";

/** The floor in force. S.exonMin stays null until the reader touches the
 *  control, so the default lives in ONE place and never drifts. */
export const exonMinNow=()=>{
  const v=S.exonMin;
  return (v==null||!isFinite(+v))?EXON_CFD_MIN:+v;
};

const num=(v,fr)=>fr?String(v).replace(".",","):String(v);

/** How to name the floor in force, for a workbook header or a table cell.
 *  Zero is not "CFD ≥ 0": it is the absence of a floor, and saying it the
 *  other way reads as a threshold that happens to be low. */
export function exonMinWords(fr,v){
  const x=v==null?exonMinNow():+v;
  if(!(x>0)) return fr?"aucun seuil":"no floor";
  return `CFD ≥ ${num(x,fr)}`;
}

const OPT={
  0.023:{fr:v=>`CFD ≥ ${num(v,true)} — seuil mesuré (défaut)`,
         en:v=>`CFD ≥ ${num(v,false)} — measured floor (default)`},
  0.1  :{fr:v=>`CFD ≥ ${num(v,true)} — strict (plancher de CRISPOR)`,
         en:v=>`CFD ≥ ${num(v,false)} — strict (CRISPOR's own)`},
  0    :{fr:()=>"Aucun seuil — tout afficher",
         en:()=>"No floor — show everything"}
};

/** The control, as markup. `id` because it is drawn twice on the same site. */
export function exonFloorField(id,fr){
  const cur=exonMinNow();
  const opts=EXON_FLOORS.map(v=>{
    const o=OPT[v]||{fr:x=>`CFD ≥ ${num(x,true)}`,en:x=>`CFD ≥ ${num(x,false)}`};
    return `<option value="${v}"${v===cur?" selected":""}>${(fr?o.fr:o.en)(v)}</option>`;
  }).join("");
  return `<label class="f" style="margin-top:10px"><span data-tipkey="g.exonmin" tabindex="0">${
    fr?"Seuil de signalement des cibles exoniques":"Exonic off-target reporting floor"
  }</span><select id="${id}">${opts}</select></label>`;
}

/** Bound on every draw, because the markup is rebuilt each time and listeners
 *  go with the nodes they were attached to. `after` redraws whatever the
 *  caller owns: the ranking in the Design flow, the verdict in guide-check. */
/* Every view that owns a result computed against this floor, so that moving
   the control on one tab does not leave another tab's ranking standing with
   a number it was not computed at. Registered rather than imported: this
   module sits below the tabs and must not reach up into them.
   A MAP KEYED BY CONTROL, not a Set of functions. This was a Set, and this
   function runs on every draw - the comment above says so - with a fresh
   closure each time, so the registry grew by one entry per redraw. The
   change handler then iterated it with forEach while the callbacks it was
   invoking redrew their views, re-entered this function and added more
   entries; a live Set visits what is added during iteration, so the loop
   fed itself. One change event reached 65,537 calls in a node probe and
   froze the page in a browser. The fix I wrote for a display mismatch cost
   a freeze. Found by an outside review, one day later.
   Keyed, so re-wiring REPLACES a view's callback instead of adding one.
   Snapshotted, so a redraw that registers cannot extend the dispatch it is
   running inside. Latched, so a redraw that fires a change event of its own
   cannot start a second dispatch. Any one of the three would stop this
   loop; all three are here because the next one will not look like this
   one. */
const REDRAW=new Map();
let dispatching=false;

export function wireExonFloor(id,after){
  const sel=$(id); if(!sel) return;
  if(after) REDRAW.set(id,after);
  sel.onchange=()=>{
    const v=parseFloat(sel.value);
    S.exonMin=isFinite(v)?v:null;
    /* The value is global - one floor for the site - but each control only
       ever redrew its own view, so the Design select went on displaying
       0.023 while the ranking beside it was computed at the 0.1 just set on
       the guide-check tab. A calculation must not quietly use a different
       number from the one shown next to the button that started it. Found by
       an outside review. */
    document.querySelectorAll('select[id^="exonMin"]').forEach(other=>{
      if(other!==sel&&other.value!==sel.value) other.value=sel.value;
    });
    if(dispatching) return;
    dispatching=true;
    try{ for(const fn of [...REDRAW.values()]){ try{ fn(); }catch(e){} } }
    finally{ dispatching=false; }
  };
}
