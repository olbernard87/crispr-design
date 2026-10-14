/* Helping the user name the gene.
 *
 * Two small things, for two different failures.
 *
 * "Gène introuvable. Vérifiez le symbole officiel." is a dead end: the user
 * has nothing to check against, and the usual causes - a typo, or an alias
 * that UCSC files under a newer symbol - are both ones the failed response
 * already knows the answer to. Those names are offered as buttons.
 *
 * And a researcher types the same handful of genes for months. The ones that
 * worked are remembered locally and offered on focus, which costs nothing and
 * is worth more, for one person's own bench, than the forty thousand symbols
 * a full index would carry.
 *
 * What is NOT here is live type-ahead. Measured against UCSC: hgSuggest, the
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

/* ---------- remembered genes ---------- */

const KEY="crispr-design.genes", CAP=24;

/* localStorage throws in a private window and comes back empty after a clear,
   so nothing here may be load-bearing: every path still works with no store
   at all. */
function load(){
  try{ const v=JSON.parse(localStorage.getItem(KEY)||"[]"); return Array.isArray(v)?v:[]; }
  catch(e){ return []; }
}
function save(list){
  try{ localStorage.setItem(KEY,JSON.stringify(list.slice(0,CAP))); }catch(e){}
}

/** Record a gene that resolved, in the spelling the annotation uses. */
export function rememberGene(sym,species){
  if(!sym||!species) return;
  const list=load().filter(e=>!(e.g.toUpperCase()===sym.toUpperCase()&&e.s===species));
  list.unshift({g:sym,s:species});
  save(list);
}

/** Genes that resolved before, for this assembly, most recent first. */
export function recentGenes(species){
  return load().filter(e=>e.s===species).map(e=>e.g);
}

/** Offer them through a native datalist, which costs no layout and no CSS. */
export function wireGeneMemory(){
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
  for(const [id,[spId]] of Object.entries(GENE_FIELDS)){
    const inp=$(id); if(!inp) continue;
    const dl=document.createElement("datalist");
    dl.id="dl-"+id;
    document.body.appendChild(dl);
    inp.setAttribute("list",dl.id);
    // Filled on focus, not at startup: the assembly can change in between.
    const fill=()=>{
      const sp=($(spId)||{}).value||"hg38";
      dl.innerHTML=recentGenes(sp).map(g=>`<option value="${g}"></option>`).join("");
    };
    inp.addEventListener("focus",fill);
    fill();
  }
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

export function clearNear(inputId){
  const box=document.getElementById("near-"+inputId);
  if(box) box.remove();
}

/**
 * Report that a gene was not found, and offer what the failed lookup saw.
 * Falls back to the plain message when nothing resembled the query.
 */
export function noGeneFound(statusId,inputId){
  say(statusId,F().noGene,true);
  const near=geneSuggestions();
  clearNear(inputId);
  if(!near.length) return;
  const fr=S.lang==="fr";
  const box=nearBox(inputId);
  box.innerHTML=`<b>${fr?"Vouliez-vous dire :":"Did you mean:"}</b>
    <div class="row" style="margin-top:8px">${near.map(g=>
      `<button type="button" class="btn ghost mini-btn" data-near="${inputId}" data-gene="${g}">${g}</button>`).join("")}</div>
    <div class="sorthint" style="margin-top:7px">${fr
      ?"Noms trouvés par UCSC autour de ce que vous avez saisi. Un symbole peut avoir changé : les alias anciens sont classés sous le symbole actuel."
      :"Names UCSC found around what you typed. A symbol may have changed: old aliases are filed under the current symbol."}</div>`;
}
