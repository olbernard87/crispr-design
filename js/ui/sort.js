import {S} from "../core/state.js";
import {setAside} from "../bio/score.js";

export const SORT={exon:null,guide:null,final:null};

const ACC={
  exon:[e=>e.n,e=>e.frac,e=>e.len,e=>e.cl,e=>e.pos,e=>(e.mod3?1:0),e=>(e.nmdRisk?0:1),e=>(e.dom?e.dom.length:0),e=>e.score],
  guide:[g=>g.rank,g=>g.strand,g=>g.spacer,g=>g.pam,g=>g.gc,g=>(g.oof==null?-1:g.oof),g=>g.cut,g=>g.fails.length],
  final:[g=>(g.finalRank||1e6),g=>(setAside(g)?-1:g.S),g=>g.spacer,g=>g.pam,g=>g.strand,
         g=>(g.rs2==null?-1:g.rs2),g=>(g.cfd==null?-1:g.cfd),g=>(g.mit==null?-1:g.mit),
         g=>(g.oofFinal==null?-1:g.oofFinal),
         // Frame % sits between OOF and the mismatch counts; a column added to
         // the table without a sorter here shifts every accessor after it.
         g=>(g.fs==null?-1:g.fs),
         g=>(g.mm?((g.mm[0]||0)*1e6+(g.mm[1]||0)*1e4+(g.mm[2]||0)*1e2+(g.mm[3]||0)):(g.offTotal!=null?g.offTotal:-1)),
         g=>(g.notScored?2:(g.gateFail?1:0)),g=>0]
};

export function sortRows(tbl,arr){
  const st=SORT[tbl];
  if(!st) return arr;
  const f=ACC[tbl][st.col];
  if(!f) return arr;
  return arr.slice().sort((a,b)=>{
    const x=f(a),y=f(b);
    const c=(typeof x==="string")?String(x).localeCompare(String(y)):(x-y);
    return st.dir*c;
  });
}

export function th(tbl,i,label,cls,tipkey){
  const st=SORT[tbl], on=st&&st.col===i;
  const arrow=on?`<span class="arrow">${st.dir>0?"▲":"▼"}</span>`:"";
  return `<th class="${cls||""}" data-sort="${tbl}:${i}"${tipkey?` data-tipkey="${tipkey}"`:""} tabindex="0" role="columnheader" aria-sort="${on?(st.dir>0?"ascending":"descending"):"none"}">${label}${arrow}</th>`;
}

export function sortHint(){
  return `<div class="sorthint">${S.lang==="fr"
    ?"Cliquez un en-tête pour trier. Un troisième clic rétablit l'ordre d'origine."
    :"Click a header to sort. A third click restores the original order."}</div>`;
}
