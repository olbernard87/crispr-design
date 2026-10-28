import {$, say} from "./core/dom.js";
import {S} from "./core/state.js";
import {rememberPrefill} from "./ui/handoff.js";
import {renderFinal} from "./ui/render.js";
import {revLookup} from "./tabs/guide.js";
import {designPrimers} from "./tabs/primers.js";
import {designQpcr} from "./tabs/qpcr.js";

/* Steps 6, 7 and 8 of the Design page: check the guide the reader picked in
 * the final ranking, then - both optional - design its Sanger primers and its
 * RT-qPCR primers, all without leaving the page.
 *
 * The three analyses already exist as tabs, and every one of them reads and
 * writes elements by id (revGene, revOut, pOut, qOut...) and keeps its result
 * in S. Writing a second copy of that code for the page would have left two
 * versions of the same analysis to keep in step, and giving the same ids to a
 * second set of elements is not allowed. So the tab's own panel is MOVED into
 * the step while the Design tab is showing, and put back where it came from
 * the moment another tab is opened. One implementation, one set of ids, and
 * the tab still works exactly as before.
 *
 * The panel is given the class "embedded", which hides what the page already
 * knows - its own heading, and the gene, species and sgRNA fields, which are
 * filled from the choice made above and must not be retyped. */

const VIEW={6:"viewGuide",7:"viewPrimers",8:"viewQpcr"};
const MOVED={};                       // n -> {panel,parent,next}

const fr=()=>S.lang==="fr";

function mount(n){
  if(MOVED[n]) return;
  const view=$(VIEW[n]);
  const panel=view&&view.querySelector(":scope > .panel");
  if(!panel) return;
  MOVED[n]={panel,parent:view,next:panel.nextSibling};
  panel.classList.add("embedded");
  if(n===6) panel.classList.add("autorun");     // no form: the analysis runs by itself
  $("vHost"+n).appendChild(panel);
}
function unmount(n){
  const m=MOVED[n]; if(!m) return;
  m.panel.classList.remove("embedded","autorun");
  m.parent.insertBefore(m.panel,m.next);
  delete MOVED[n];
}
/** Called when another tab opens: the panels go home, with their results. */
export function unmountAll(){ Object.keys(MOVED).forEach(n=>unmount(+n)); }
/** Called when the Design tab comes back: whatever was in the steps returns. */
export function remountAll(){
  if(!S.sel) return;
  mount(6); if(S.v7) mount(7); if(S.v8) mount(8);
}

/** What steps 7 and 8 hold that a change of guide would erase. */
export function laterData(){
  const out=[];
  if(S.v7&&S.primers&&S.primers.picked&&S.primers.picked.length) out.push(7);
  if(S.v8&&S.qpcr&&((S.qpcr.picked&&S.qpcr.picked.length)||(S.qpcr.okJunc&&S.qpcr.okJunc.length))) out.push(8);
  return out;
}

const TXT=()=>fr()?{
  h6:"Vérification du guide choisi",
  p6:s=>`Guide ${s} : ce que le site sait de sa cible, de ses sites hors cible et de son contexte — la même analyse que l'onglet « Vérification de guide ».`,
  h7:"Amorces Sanger (facultatif)",
  p7:"Pour mesurer le pourcentage d'indels après édition, par ICE ou TIDE, sur le guide choisi.",
  a7:"Ajouter cette étape : concevoir les amorces Sanger",
  h8:"Amorces RT-qPCR (facultatif)",
  p8:"Pour valider l'extinction du transcrit, sur le même guide.",
  a8:"Ajouter cette étape : concevoir les amorces RT-qPCR",
}:{
  h6:"Check the chosen guide",
  p6:s=>`Guide ${s}: what the site knows about its target, its off-target sites and its context — the same analysis as the “Guide check” tab.`,
  h7:"Sanger primers (optional)",
  p7:"To measure the indel percentage after editing, by ICE or TIDE, on the chosen guide.",
  a7:"Add this step: design the Sanger primers",
  h8:"RT-qPCR primers (optional)",
  p8:"To validate transcript knockdown, on the same guide.",
  a8:"Add this step: design the RT-qPCR primers",
};

/** The static text of the three steps, redrawn on a language switch. */
export function renderValidate(){
  const t=TXT();
  const set=(id,v)=>{ const e=$(id); if(e) e.textContent=v; };
  set("t6h",t.h6); set("t6p",S.sel?t.p6(S.sel):"");
  set("t7h",t.h7); set("t7p",t.p7); set("add7",t.a7);
  set("t8h",t.h8); set("t8p",t.p8); set("add8",t.a8);
  $("add7row").hidden=!!S.v7; $("add8row").hidden=!!S.v8;
  renderWarn();
}

function fill(spacer){
  const c=S.cfg||{};
  const map={revGene:c.gene,revSpecies:c.species,revNuc:c.nuc,revDeliv:c.deliv,revAnnot:c.annot,revSeq:spacer,
             pGene:c.gene,pSpecies:c.species,pSeq:spacer,
             qGene:c.gene,qSpecies:c.species,qSeq:spacer};
  Object.keys(map).forEach(id=>{ const e=$(id); if(e&&map[id]!=null) e.value=map[id]; });
  if($("pAnnot")) $("pAnnot").value=c.annot;
  rememberPrefill(map);
}

function show(on){ [6,7,8].forEach(n=>{ $("s"+n).hidden=!on; }); }
function lit(n,on){ const e=$("s"+n); e.classList.toggle("on",on); e.classList.toggle("off",!on); }

function renderWarn(){
  const box=$("switchWarn"); if(!box) return;
  const next=S.pendingSel;
  if(!next){ box.innerHTML=""; return; }
  const l=laterData(), names=l.map(n=>n===7?(fr()?"Sanger (étape 7)":"Sanger (step 7)")
                                              :(fr()?"RT-qPCR (étape 8)":"RT-qPCR (step 8)")).join(fr()?" et ":" and ");
  box.innerHTML=`<div class="note warn" role="alert"><b>${fr()
    ?`Changer de guide effacera les résultats ${names}.`
    :`Changing guide will erase the ${names} results.`}</b> ${fr()
    ?`Ils ont été conçus pour le guide ${S.sel}, pas pour ${next}. Rien n'est supprimé du classement ni du fichier Excel.`
    :`They were designed for guide ${S.sel}, not for ${next}. Nothing is removed from the ranking or the Excel file.`}
    <div class="row" style="margin-top:9px">
      <button class="btn" id="swYes" type="button">${fr()?"Changer de guide":"Change guide"}</button>
      <button class="btn ghost" id="swNo" type="button">${fr()?"Garder le guide actuel":"Keep the current guide"}</button></div></div>`;
  $("swYes").onclick=()=>{ const s=S.pendingSel; S.pendingSel=null; renderWarn(); doPick(s); };
  $("swNo").onclick=()=>{ S.pendingSel=null; renderWarn(); };
}

function clearLater(){
  S.primers=null; S.qpcr=null; S.v7=false; S.v8=false;
  unmount(7); unmount(8);
  ["pOut","qOut"].forEach(id=>{ const e=$(id); if(e) e.innerHTML=""; });
  say("stP",""); say("stQ","");
}

async function doPick(spacer){
  S.sel=spacer; S.pendingSel=null;
  clearLater();
  fill(spacer);
  show(true); lit(6,true); lit(7,false); lit(8,false);
  mount(6);
  renderValidate();
  renderFinal();
  $("s6").scrollIntoView({block:"start"});
  document.dispatchEvent(new CustomEvent("step:activate",{detail:{n:6}}));
  await revLookup();
}

/** A guide was chosen in the final ranking. */
export function pickGuide(spacer){
  if(!spacer||spacer===S.sel) return;
  if(S.sel&&laterData().length){
    S.pendingSel=spacer; renderWarn();
    const w=$("switchWarn"); if(w) w.scrollIntoView({block:"center"});
    return;
  }
  doPick(spacer);
}

async function addStep(n){
  if(!S.sel||(n===7?S.v7:S.v8)) return;
  if(n===7) S.v7=true; else S.v8=true;
  fill(S.sel); lit(n,true); mount(n); renderValidate();
  expandStep(n);
  await (n===7?designPrimers():designQpcr());
}
const expandStep=n=>document.dispatchEvent(new CustomEvent("step:activate",{detail:{n}}));

function reset(){
  S.sel=null; S.pendingSel=null; S.v7=false; S.v8=false;
  unmountAll(); show(false); renderWarn();
}

export function initValidate(){
  document.addEventListener("click",e=>{
    const t=e.target;
    if(!t||!t.closest) return;
    if(t.closest("a")) return;
    const el=t.closest("[data-pick]");
    if(!el||!$("finalWell").contains(el)) return;
    pickGuide(el.getAttribute("data-pick"));
  });
  $("add7").onclick=()=>addStep(7);
  $("add8").onclick=()=>addStep(8);
  document.addEventListener("validate:reset",reset);
  document.querySelectorAll(".lang button").forEach(b=>b.addEventListener("click",renderValidate));
  renderValidate();
}
