import {$} from "../core/dom.js";
import {S} from "../core/state.js";
import {applyLang} from "../core/tips.js";
import {chooseExon, runGene} from "../flow.js";
import {designExcision} from "../tabs/excision.js";
import {revLookup} from "../tabs/guide.js";
import {designPrimers} from "../tabs/primers.js";
import {designQpcr} from "../tabs/qpcr.js";

const TAB_FIELDS={
  design:[["g","gene"],["sp","species"],["an","annot"],["dl","deliv"],["nu","nuc"],["ce","cells"],["n","nGuides"]],
  guide:[["rg","revGene"],["rs","revSpecies"],["rq","revSeq"],["rn","revNuc"],["rd","revDeliv"],["ra","revAnnot"]],
  primers:[["pg","pGene"],["ps","pSpecies"],["pq","pSeq"],["pp","pPol"]],
  excision:[["eg","eGene"],["es","eSpecies"],["ee","eExon"],["en","eNuc"],["ed","eDeliv"]],
  qpcr:[["qg","qGene"],["qs","qSpecies"],["qq","qSeq"],["qc","qChem"],["qv","qVendor"]]
};

function currentTab(){
  const b=document.querySelector('[role="tab"][aria-selected="true"]');
  return b?b.dataset.tab:"design";
}

export function stateToHash(){
  const tab=currentTab(), p=new URLSearchParams();
  p.set("t",tab);
  (TAB_FIELDS[tab]||[]).forEach(([k,id])=>{const e=$(id); if(e&&e.value) p.set(k,e.value);});
  if(tab==="design"&&S.exon) p.set("ex",S.exon.n);
  if(S.lang!=="fr") p.set("l",S.lang);
  return location.origin+location.pathname+"#"+p.toString();
}

let restoring=false;

export async function restoreFromHash(){
  const h=location.hash.replace(/^#/,"");
  if(!h) return;
  let p; try{ p=new URLSearchParams(h); }catch(e){ return; }
  restoring=true;
  try{
    if(p.get("l")==="en"){ S.lang="en"; applyLang(); }
    const tab=p.get("t")||"design";
    const btn=document.querySelector(`[role="tab"][data-tab="${tab}"]`);
    if(btn) btn.click();
    (TAB_FIELDS[tab]||[]).forEach(([k,id])=>{const v=p.get(k),e=$(id); if(v!=null&&e) e.value=v;});
    if(tab==="design"&&p.get("g")){
      await runGene();
      const ex=parseInt(p.get("ex"),10);
      if(isFinite(ex)&&S.exons.some(e=>e.n===ex)) await chooseExon(ex);
    }
    else if(tab==="guide"&&p.get("rq")) await revLookup();
    else if(tab==="primers"&&p.get("pq")) await designPrimers();
    else if(tab==="excision"&&p.get("eg")) await designExcision();
    else if(tab==="qpcr"&&p.get("qq")) await designQpcr();
  }catch(e){ /* a malformed link must never block the page */ }
  finally{ restoring=false; }
}
