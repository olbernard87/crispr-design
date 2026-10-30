import {S} from "../core/state.js";
import {setAside} from "../bio/score.js";

export const SORT={exon:null,guide:null,final:null};

/* ONE ENTRY PER COLUMN, in the table's own order, and `null` where the column
   cannot be ordered. Both halves matter:
   - a MISSING entry used to leave the header sortable and inert. The guide
     table has nine columns and this object listed eight accessors, so its
     ninth header - the donor sequence - carried an arrow, a pointer cursor
     and aria-sort, and clicking it did nothing at all. The final table's
     "Validate" column did the same through an accessor that returned a
     constant 0.
   - a constant inside a GROUP is the same defect one level down. See the two
     final-table entries below. */
const GROUP=1e6;                      // wider than any score, rank or count
const sc=g=>(typeof g.S==="number"?g.S:0);

const ACC={
  exon:[e=>e.n,e=>e.frac,e=>e.len,e=>e.cl,e=>e.pos,e=>(e.mod3?1:0),e=>(e.nmdRisk?0:1),e=>(e.dom?e.dom.length:0),e=>e.score],
  guide:[g=>g.rank,g=>g.strand,g=>g.spacer,g=>g.pam,g=>g.gc,g=>(g.oof==null?-1:g.oof),g=>g.cut,g=>g.fails.length,
         /* Donor sequence: a cell of context chips, not a value. Unsortable
            on purpose, and now SAID to be - which is the difference. */
         null],
  final:[
         /* Rank, then the unranked by score, best first. `finalRank||1e6` put
            every unranked guide on the same key, so on a table where most
            rows are set aside - the usual case after the off-target gate -
            one click on this header moved nothing. A column of dashes still
            has an order the reader can follow. */
         g=>(g.finalRank?g.finalRank:GROUP-sc(g)),
         /* The score the cell actually PRINTS. `setAside(g)?-1:g.S` collapsed
            every set-aside guide to one key, so they kept their incoming
            order whichever way the arrow pointed: reported on a table whose
            visible rows were all "ecarte G1", showing 15.2 above 80.1 under a
            descending arrow. Grouping them apart from the ranked guides is
            the intent and it stays; what changed is that the displayed number
            now orders them inside their group. A guide with no score at all
            prints "—" and sorts beyond both. */
         g=>(g.notScored?-2*GROUP:(setAside(g)?sc(g)-GROUP:sc(g))),
         g=>g.spacer,g=>g.pam,g=>g.strand,
         g=>(g.rs2==null?-1:g.rs2),g=>(g.cfd==null?-1:g.cfd),g=>(g.mit==null?-1:g.mit),
         g=>(g.oofFinal==null?-1:g.oofFinal),
         // Frame % sits between OOF and the mismatch counts; a column added to
         // the table without a sorter here shifts every accessor after it.
         g=>(g.fs==null?-1:g.fs),
         g=>(g.mm?((g.mm[0]||0)*1e6+(g.mm[1]||0)*1e4+(g.mm[2]||0)*1e2+(g.mm[3]||0)):(g.offTotal!=null?g.offTotal:-1)),
         g=>(g.notScored?2:(g.gateFail?1:0)),
         /* Validate: a checkbox the reader ticks. Nothing to order by. */
         null]
};

/** How many columns each table declares a sorter slot for. The renderers hold
 *  the header arrays; tools/test.mjs compares the two counts, because an
 *  accessor list shorter than its header row is how a column goes quietly
 *  dead. */
export const COLS=Object.fromEntries(Object.keys(ACC).map(k=>[k,ACC[k].length]));

/** Whether this column can be ordered at all. */
export const sortable=(tbl,i)=>typeof ((ACC[tbl]||[])[i])==="function";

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
  const tip=tipkey?` data-tipkey="${tipkey}"`:"";
  /* A column with no sorter is a plain header: no arrow, no pointer cursor,
     no aria-sort and nothing to click. It keeps its tabindex only when it has
     a tooltip to open, which is the one thing it still offers. */
  if(!sortable(tbl,i))
    return `<th class="${cls||""}"${tip}${tipkey?' tabindex="0"':""} role="columnheader">${label}</th>`;
  const st=SORT[tbl], on=st&&st.col===i;
  const arrow=on?`<span class="arrow">${st.dir>0?"▲":"▼"}</span>`:"";
  return `<th class="${cls||""}" data-sort="${tbl}:${i}"${tip} tabindex="0" role="columnheader" aria-sort="${on?(st.dir>0?"ascending":"descending"):"none"}">${label}${arrow}</th>`;
}

export function sortHint(){
  return `<div class="sorthint">${S.lang==="fr"
    ?"Cliquez un en-tête pour trier. Un troisième clic rétablit l'ordre d'origine."
    :"Click a header to sort. A third click restores the original order."}</div>`;
}
