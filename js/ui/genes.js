/* Helping the user name the gene.
 *
 * Two small things, for two different failures.
 *
 * "Gène introuvable. Vérifiez le symbole officiel." is a dead end: the user
 * has nothing to check against, and the usual causes - a typo, or an alias
 * that UCSC files under a newer symbol - are both ones the failed response
 * already knows the answer to. Those names are offered as buttons.
 *
 * There WAS a second thing here: genes that resolved were kept in
 * localStorage and offered back on focus. It is gone, deliberately. The
 * footer tells every visitor that nothing is stored and that the
 * calculations run in their browser, and a list of the genes somebody has
 * been working on is exactly the kind of thing that promise is about -
 * remembering that a researcher looked up seven cancer genes is not a
 * convenience worth making the sentence false for. Typing a symbol again
 * costs a second; the promise is worth more than the second.
 *
 * What is NOT here either is live type-ahead. Measured against UCSC: hgSuggest, the
 * endpoint built for it, is not reachable cross-origin, and the search
 * endpoint the site already uses takes a median of 3.2 s per prefix and
 * returns transcript noise alongside the genes. Three seconds a keystroke is
 * slower than typing the symbol.
 */
import {$, say} from "../core/dom.js";
import {F} from "../core/i18n.js";
import {S} from "../core/state.js";
import {geneSuggestions} from "../data/ucsc.js";

/* input id -> [species select, submit button]. One table rather than seven
   copies of the same three lines in seven tabs. */
export const GENE_FIELDS={
  gene:     ["species",    "goGene"],
  revGene:  ["revSpecies", "goRev"],
  pGene:    ["pSpecies",   "goPrimers"],
  eGene:    ["eSpecies",   "goExc"],
  bGene:    ["bSpecies",   "goBase"],
  xGene:    ["xSpecies",   "goPrime"],
  qGene:    ["qSpecies",   "goQpcr"]
};

/* The key the earlier build wrote gene history under. Removing the feature
   does not remove what it already saved: anyone who used the site between
   those two versions still has their gene list sitting in this browser, and
   it would stay there forever. So the key is deleted on every start. Kept
   deliberately, not as dead code - it is what makes the footer's promise true
   for the people who were there for the version that broke it. */
const OLD_KEY="crispr-design.genes";

export function wireGeneMemory(){
  // localStorage throws in a private window, and a failure here must not stop
  // the page loading.
  try{ localStorage.removeItem(OLD_KEY); }catch(e){}
  /* One delegated listener, bound here rather than at module scope: these
     modules are imported by the unit tests in node, where there is no
     document, and the file has to load there. */
  document.addEventListener("click",e=>{
    const b=e.target.closest&&e.target.closest("[data-near]");
    if(!b) return;
    const id=b.dataset.near, inp=$(id);
    if(!inp) return;
    inp.value=b.dataset.gene;
    clearNear(id);
    const go=$((GENE_FIELDS[id]||[])[1]);
    if(go) go.click();
  });
}

/* ---------- did you mean ---------- */

function nearBox(inputId){
  let box=document.getElementById("near-"+inputId);
  if(!box){
    box=document.createElement("div");
    box.id="near-"+inputId;
    box.className="note warn gene-near";
    const inp=$(inputId);
    // After the whole field, not inside the label, so the layout grid is
    // unaffected and the box spans the row.
    const host=inp.closest("label")||inp;
    host.parentNode.insertBefore(box,host.nextSibling);
  }
  return box;
}

/* The suggestions behind each open box, so the box can be rebuilt in the
   other language. The markup was built once, in whatever language was
   current, and nothing ever touched it again: applyLang fills elements named
   after dictionary keys and this box is named after an input, so a failed
   lookup in French kept "Vouliez-vous dire :" and its whole explanation
   under an English interface. say() solved this for status lines by
   remembering a thunk rather than a string; this is the same answer, with
   the data kept instead of the sentence. Found by an outside review. */
const NEAR={};

export function clearNear(inputId){
  delete NEAR[inputId];
  const box=document.getElementById("near-"+inputId);
  if(box) box.remove();
}

/** Redraw every open suggestion box in the current language. Called from the
 *  language buttons in js/app.js, right after applyLang, rather than from a
 *  listener of its own: both would fire on the same click and only an
 *  explicit call is ordered after S.lang has actually changed. */
export function relabelNear(){
  for(const id of Object.keys(NEAR)) drawNear(id,NEAR[id]);
}

function drawNear(inputId,near){
  const fr=S.lang==="fr";
  const box=nearBox(inputId);
  box.innerHTML=`<b>${fr?"Vouliez-vous dire :":"Did you mean:"}</b>
    <div class="row" style="margin-top:8px">${near.map(g=>
      `<button type="button" class="btn ghost mini-btn" data-near="${inputId}" data-gene="${g}">${g}</button>`).join("")}</div>
    <div class="sorthint" style="margin-top:7px">${fr
      ?"Noms trouvés par UCSC autour de ce que vous avez saisi. Un symbole peut avoir changé : les alias anciens sont classés sous le symbole actuel."
      :"Names UCSC found around what you typed. A symbol may have changed: old aliases are filed under the current symbol."}</div>`;
}

/**
 * Report that a gene was not found, and offer what the failed lookup saw.
 * Falls back to the plain message when nothing resembled the query.
 */
export function noGeneFound(statusId,inputId){
  say(statusId,(fr)=>F().noGene,true);
  const near=geneSuggestions();
  clearNear(inputId);
  if(!near.length) return;
  NEAR[inputId]=near;
  drawNear(inputId,near);
}
