import {$} from "../core/dom.js";
import {S} from "../core/state.js";

/* The Primers and RT-qPCR tabs are prefilled from the Design tab, and what was
   prefilled last is remembered here.

   Olivier analysed a second gene and found the RT-qPCR tab carrying the NEW
   gene's name over the OLD gene's spacer - "sgRNA absent de SPACA9", a guide
   that cannot exist in the gene named beside it.

   A field the reader typed themselves is never overwritten: only a value this
   code put there, or an empty one, is refreshed. Someone using the Primers tab
   on its own, without ever opening Design, keeps what they typed.

   It lives in ui/ rather than in flow.js because BOTH flow.js and
   js/io/crispor.js need it - the best candidate changes when the ranking
   lands - and io/ importing flow.js is upward, which the audit refuses. */
export function syncHandoffFields(){
  const gene=(S.cfg&&S.cfg.gene)||"", sp=(S.cfg&&S.cfg.species)||"";
  const best=((S.final||[]).find(g=>g.finalRank===1)
           || (S.guides||[]).find(g=>!g.fails.length) || {}).spacer || "";
  if(!gene) return;
  const pre=S.prefill||(S.prefill={});
  const put=(id,val)=>{
    const el=$(id); if(!el) return;
    if(el.value===""||el.value===pre[id]) el.value=val;
    pre[id]=val;
  };
  put("pGene",gene); put("pSpecies",sp); put("pSeq",best);
  put("qGene",gene); put("qSpecies",sp); put("qSeq",best);
}

/* Values another module writes into the same fields - js/app.js's hand-off
   buttons - are recorded here too. Without this, syncHandoffFields saw a
   spacer it had not written, took it for the reader's own typing and refused
   to refresh it: the RT-qPCR tab then kept the previous gene's guide forever,
   which is the exact symptom reported. */
export function rememberPrefill(map){
  const pre=S.prefill||(S.prefill={});
  Object.keys(map).forEach(k=>{ pre[k]=map[k]; });
}
