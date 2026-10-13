import {$} from "../core/dom.js";
import {S} from "../core/state.js";

const EUTILS="https://eutils.ncbi.nlm.nih.gov/entrez/eutils/";

export async function fetchLiterature(gene){
  if(S.lit&&S.lit.gene===gene) return S.lit;
  const out={gene,papers:[],preprints:[],total:0,failed:false};
  const term=`${gene} AND (CRISPR OR "gene editing" OR knockout)`;
  try{
    const se=await (await fetch(EUTILS+"esearch.fcgi?db=pubmed&retmode=json&sort=relevance&retmax=10&term="+encodeURIComponent(term))).json();
    const ids=(se.esearchresult&&se.esearchresult.idlist)||[];
    out.total=+(se.esearchresult&&se.esearchresult.count)||ids.length;
    if(ids.length){
      const su=await (await fetch(EUTILS+"esummary.fcgi?db=pubmed&retmode=json&id="+ids.join(","))).json();
      out.papers=ids.map(id=>{
        const d=(su.result&&su.result[id])||{};
        return {pmid:id,title:d.title||"(sans titre)",src:d.source||"",year:String(d.pubdate||"").slice(0,4)};
      });
    }
  }catch(e){ out.failed=true; }
  try{
    const q=`${gene} AND CRISPR AND SRC:PPR`;
    const j=await (await fetch("https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&pageSize=5&resultType=lite&query="+encodeURIComponent(q))).json();
    out.preprints=((j.resultList&&j.resultList.result)||[]).slice(0,5).map(x=>({
      doi:x.doi||"",title:String(x.title||"").replace(/<[^>]+>/g,""),year:x.pubYear||""
    })).filter(x=>x.doi);
  }catch(e){ /* preprints are a bonus, not a requirement */ }
  S.lit=out;
  return out;
}

export function renderLiterature(lit){
  const fr=S.lang==="fr";
  const box=$("litBox");
  if(!box) return;
  if(lit.failed&&!lit.papers.length&&!lit.preprints.length){
    box.innerHTML=`<div class="sorthint">${fr?"Recherche bibliographique indisponible (PubMed n'a pas répondu).":"Literature search unavailable (PubMed did not respond)."}</div>`;
    return;
  }
  const n=lit.papers.length, m=lit.preprints.length;
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;"}[c]));
  const items=lit.papers.map(p=>
    `<li><a href="https://pubmed.ncbi.nlm.nih.gov/${p.pmid}/" target="_blank" rel="noopener">${esc(p.title)}</a><br>
      <span class="meta">PMID ${p.pmid} · ${esc(p.src)} ${esc(p.year)}</span></li>`).join("")
   + lit.preprints.map(p=>
    `<li><a href="https://doi.org/${encodeURIComponent(p.doi)}" target="_blank" rel="noopener">${esc(p.title)}</a><br>
      <span class="meta">${fr?"préprint":"preprint"} · ${esc(p.doi)} ${esc(p.year)}</span></li>`).join("");
  const label=fr
    ? `Littérature sur ${lit.gene} — ${n} article${n>1?"s":""} PubMed${m?`, ${m} préprint${m>1?"s":""}`:""}`
    : `Literature on ${lit.gene} — ${n} PubMed article${n>1?"s":""}${m?`, ${m} preprint${m>1?"s":""}`:""}`;
  box.innerHTML=`<div class="lit">
    <button type="button" id="litToggle" aria-expanded="false">${label}<span class="caret">▸</span></button>
    <ol id="litList" hidden>${items||`<li>${fr?"Aucun résultat.":"No result."}</li>`}</ol>
    <div class="caveat" id="litCaveat" hidden>${fr
      ?`Recherche par <b>gène</b>, pas par séquence de guide : un spacer de 20 nt vit dans les tables supplémentaires, que PubMed n'indexe pas. Ces travaux ont édité ${lit.gene} ; rien ne garantit qu'ils aient utilisé l'un des guides ci-dessus.${lit.total>n?` ${lit.total} résultats au total, les ${n} plus pertinents sont affichés.`:""}`
      :`Searched by <b>gene</b>, not by guide sequence: a 20 nt spacer lives in supplementary tables that PubMed does not index. These works edited ${lit.gene}; nothing guarantees they used any of the guides above.${lit.total>n?` ${lit.total} results in total, the ${n} most relevant are shown.`:""}`}</div>
  </div>`;
  $("litToggle").onclick=()=>{
    const l=$("litList"), c=$("litCaveat"), b=$("litToggle");
    const open=l.hidden;
    l.hidden=!open; c.hidden=!open;
    b.setAttribute("aria-expanded",String(open));
    b.querySelector(".caret").textContent=open?"▾":"▸";
  };
}
