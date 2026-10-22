import {cachedJson} from "./cache.js";
const ORGID={hg38:9606,mm39:10090,rn7:10116};

const UNIPROT_FIELDS="accession,reviewed,length,ft_domain,ft_repeat,ft_motif,ft_binding,ft_act_site,ft_zn_fing,ft_transmem,ft_coiled,ft_dna_bind";

export async function fetchDomains(gene,species){
  const org=ORGID[species];
  if(!org) return null;
  const get=async rev=>{
    const term=`gene_exact:${gene} AND organism_id:${org}`+(rev?" AND reviewed:true":"");
    const u="https://rest.uniprot.org/uniprotkb/search?format=json&size=5&fields="+UNIPROT_FIELDS+
            "&query="+encodeURIComponent(term);
    /* Same memo as the UCSC calls: on a second pass over a gene already
       analysed, this query was measured firing again for nothing. A failed
       lookup is not cached, and the empty list it returns here is a missing
       annotation, never an error - the domains are a bonus. */
    try{ const j=await cachedJson(u); return j.results||[]; }
    catch(e){ return []; }
  };
  let rs=await get(true), reviewed=true;
  if(!rs.length){ rs=await get(false); reviewed=false; }
  if(!rs.length) return null;
  rs.sort((a,b)=>((b.sequence&&b.sequence.length)||0)-((a.sequence&&a.sequence.length)||0));
  const e=rs[0];
  const feats=(e.features||[])
    .filter(f=>f.type!=="Region"&&f.type!=="Compositional bias"&&f.location&&f.location.start&&f.location.end)
    .map(f=>({type:f.type,start:f.location.start.value,end:f.location.end.value,desc:f.description||""}))
    /* Number.isFinite, not isFinite: isFinite(null) is true, because null
       coerces to 0. UniProt states an unknown boundary as
       {"value":null,"modifier":"UNKNOWN"} - the object is truthy, so the
       guard above lets it through, and the loose check then accepted a
       feature whose start was null. Downstream that feature reads as
       starting at residue 0, so applyDomains() attaches it to EVERY exon
       from the first one onward and e.afterAll turns false where it should
       be true - which changes the exon score, not just a chip.
       Unknown positions turn up mainly in unreviewed entries, which this
       function deliberately falls back to when no reviewed one exists.
       A boundary this code cannot read is a boundary it must not guess. */
    .filter(f=>Number.isFinite(f.start)&&Number.isFinite(f.end)&&f.start<=f.end);
  return {acc:e.primaryAccession,reviewed,len:(e.sequence&&e.sequence.length)||null,feats};
}

export function applyDomains(rows,totalCds,dom){
  if(!dom) return {ok:false,reason:"none"};
  const expected=Math.round(totalCds/3)-1;      // minus the stop codon
  if(dom.len!==expected) return {ok:false,reason:"length",expected,got:dom.len};
  if(!dom.feats.length) return {ok:false,reason:"nofeat"};
  const lastEnd=Math.max(...dom.feats.map(f=>f.end));
  rows.forEach(e=>{
    if(e.cl<=0){ e.dom=[]; e.afterAll=false; return; }
    const aaStart=Math.floor(e.cdsBefore/3)+1;
    const aaEnd=Math.ceil((e.cdsBefore+e.cl)/3);
    e.aaStart=aaStart; e.aaEnd=aaEnd;
    e.dom=dom.feats.filter(f=>f.end>=aaStart&&f.start<=aaEnd);
    e.afterAll=aaStart>lastEnd;
    // Cutting downstream of every annotated functional element leaves the
    // protein's machinery intact, so the exon is demoted, never excluded.
    if(e.score>0&&e.afterAll) e.score=+(e.base*0.6).toFixed(3);
  });
  return {ok:true,lastEnd,acc:dom.acc,reviewed:dom.reviewed,len:dom.len,n:dom.feats.length};
}
