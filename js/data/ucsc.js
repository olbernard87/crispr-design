import {cachedJson} from "./cache.js";
const UCSC="https://api.genome.ucsc.edu";

export async function jget(path,params){
  const u=new URL(UCSC+path);
  /* Sorted, so two callers spelling the same query in a different order hit
     one cache entry instead of each paying for it. */
  for(const [k,v] of Object.entries(params).sort((a,b)=>a[0]<b[0]?-1:1)) u.searchParams.set(k,v);
  return cachedJson(u.toString());
}

const TRACKS=["ncbiRefSeqCurated","ncbiRefSeq","refGene"];

/* The canonical gene symbol, taken from the annotation rather than from what
   the user typed. Both transcript fetchers already match case-insensitively,
   so every transcript they return carries the official spelling in name2 -
   it was simply being thrown away. Typing "rho" produced a workbook whose
   Gene column read "rho" and whose filename was rho_guides_hg38.xlsx,
   while typing "RHO" produced a differently named file for the same gene.
   Months later, in a folder of these, they do not sort together. */
export function canonSymbol(txList,fallback){
  for(const t of txList||[]) if(t&&t.name2) return t.name2;
  return fallback;
}

/* What the last failed lookup saw.
 *
 * "Gène introuvable. Vérifiez le symbole officiel." is a dead end: the user
 * has nothing to check it against. The response that just failed usually
 * contains the answer - a typo lands next to the gene, an old alias lands
 * next to its current symbol - so the names are kept and offered instead of
 * discarded. No extra request: UCSC's search takes about 3 s and this costs
 * nothing on top of the call already made. */
let LAST_NEAR=[];
export function geneSuggestions(){ return LAST_NEAR.slice(); }

/* Levenshtein distance. Symbols are a dozen characters at most, so the plain
   two-row algorithm is far cheaper than the response that produced them. */
function dist(a,b){
  const n=b.length;
  let prev=Array.from({length:n+1},(_,i)=>i), cur=new Array(n+1);
  for(let i=1;i<=a.length;i++){
    cur[0]=i;
    for(let j=1;j<=n;j++)
      cur[j]=Math.min(prev[j]+1, cur[j-1]+1, prev[j-1]+(a[i-1]===b[j-1]?0:1));
    const t=prev; prev=cur; cur=t;
  }
  return prev[n];
}

/* Was the typed symbol an old name for this gene, or does the blurb merely
 * mention it?
 *
 * knownGene's description is two things glued together: a blob of accessions
 * and alternative symbols, then the RefSeq prose summary. Measured on hg38,
 * "MLL" appears in both - in KMT2A's blob, "HRX HTRX KMT2A_HUMAN MLL MLL1
 * Q03164", and in the prose of four genes it only interacts with: "fusion
 * partner with the mixed-lineage leukemia MLL gene" (KNL1), "component of a
 * MLL SET1 histone methyltransferase complex" (MEN1), and the same for ABI1
 * and MAX. Matching the whole word promoted all four and pushed KMT2A, the
 * one right answer, off an eight-name list.
 *
 * What separates them is the company the token keeps. In the blob its
 * neighbours are symbols, with no lowercase letter in them; in prose at
 * least one neighbour is an English word. */
export function aliasOf(desc,up){
  const tok=String(desc||"").trim().split(/\s+/);
  const symbolish=t=>t===undefined||!/[a-z]/.test(t);
  for(let i=0;i<tok.length;i++){
    if(tok[i].replace(/[^A-Za-z0-9_]/g,"").toUpperCase()!==up) continue;
    // A lone token says nothing either way; there is no company to judge.
    if(tok.length<2) continue;
    if(symbolish(tok[i-1])&&symbolish(tok[i+1])) return true;
  }
  return false;
}

/** Plausible gene symbols out of a /search response, best first.
 *
 * Two different failures are being answered, and they want opposite rankings.
 *
 * A typo lands NEAR the gene: "GSDMDD" wants GSDMD, which is one edit away.
 * A retired alias lands nowhere near it: "MLL" wants KMT2A, five edits away,
 * and no amount of string similarity will ever surface it. But UCSC says so
 * outright - the knownGene match for KMT2A carries a description listing
 * "HRX HTRX ... MLL MLL1 ...", so the alias hit is identifiable rather than
 * guessable. It is the stronger signal of the two and goes first. */
export function nearNames(pm,sym){
  const up=sym.toUpperCase(), seen=new Map();
  for(const grp of pm) for(const m of (grp.matches||[])){
    // posName looks like "CFTR" or "CFTR (NM_000492.4 / ENST00000003084.11)".
    const name=String(m.posName||"").split(/[\s(]/)[0].replace(/&#x2F;/g,"").trim();
    if(!name||name.length>24) continue;
    /* Bare accessions are not symbols and help nobody choose. The last two
       patterns are GenBank, which the mrna track returns without a prefix to
       recognise it by: "MUC5ACC" offered U83139 and "CD66e" offered D90278
       against live hg38. "NA" is what the same track calls a match whose
       symbol it does not know. */
    if(/^(ENS[GT]|NM_|NR_|XM_|XR_|uc\d)/i.test(name)) continue;
    if(/^NA$/i.test(name)) continue;
    if(/^[A-Z]\d{5}$|^[A-Z]{2}\d{6}$/i.test(name)) continue;
    if(!/^[A-Za-z][A-Za-z0-9._-]*$/.test(name)) continue;
    const k=name.toUpperCase();
    const alias=k!==up&&aliasOf(m.description,up);
    const prev=seen.get(k);
    // One name, many tracks: an alias flag from any of them counts.
    if(prev) prev.alias=prev.alias||alias;
    else seen.set(k,{name,key:k,alias});
  }
  return [...seen.values()]
    .sort((a,b)=>(b.alias-a.alias)
              || (dist(a.key,up)-dist(b.key,up))
              || (b.key.startsWith(up)-a.key.startsWith(up))
              || (a.key.length-b.key.length)
              || (a.key<b.key?-1:1))
    .map(e=>e.name).slice(0,8);
}

export async function locateGene(sym,genome){
  const j=await jget("/search",{search:sym,genome});
  const pm=j.positionMatches||[];
  const rx=new RegExp("(^|[^A-Za-z0-9])"+sym.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"([^A-Za-z0-9]|$)","i");
  let best=null;
  for(const grp of pm){
    for(const m of (grp.matches||[])){
      const nm=(m.posName||"")+" "+(m.hgFindMatches||"");
      if(!rx.test(nm)) continue;
      const pos=/(chr[\w.]+):([\d,]+)[-–]([\d,]+)/.exec(m.position||"");
      if(!pos) continue;
      const c=pos[1],a=+pos[2].replace(/,/g,""),b=+pos[3].replace(/,/g,"");
      if(!best) best={chrom:c,start:a,end:b};
      else if(best.chrom===c){best.start=Math.min(best.start,a);best.end=Math.max(best.end,b);}
    }
    if(best) break;
  }
  if(best){ LAST_NEAR=[]; return best; }

  LAST_NEAR = nearNames(pm,sym);
  /* UCSC's /search matches on a prefix, so one character too many returns
     NOTHING to rank: measured against hg38, "GSDMDD" and "CFTRR" both come
     back with zero matches, while "GSDM" returns 193. A trailing typo is the
     commonest way to misspell a symbol and is exactly the case the first
     response cannot answer, so the prefix is shortened and asked once more.
     Only on a lookup that has already failed - it costs the user nothing but
     a second they were going to spend reading a dead end. */
  if(!LAST_NEAR.length && sym.length>4){
    try{
      const j2=await jget("/search",{search:sym.slice(0,-1),genome});
      LAST_NEAR=nearNames(j2.positionMatches||[],sym);
    }catch(e){ /* the suggestion is a courtesy; its failure is not an error */ }
  }
  return null;
}

function fromKnownGene(t){
  const rel=String(t.chromStarts).split(",").filter(x=>x!=="").map(Number);
  const sz=String(t.blockSizes).split(",").filter(x=>x!=="").map(Number);
  const es=rel.map(s=>t.chromStart+s);
  const ee=es.map((s,i)=>s+sz[i]);
  return {name:t.name,chrom:t.chrom,strand:t.strand,
    txStart:t.chromStart,txEnd:t.chromEnd,cdsStart:t.thickStart,cdsEnd:t.thickEnd,
    exonCount:t.blockCount,exonStarts:es.join(",")+",",exonEnds:ee.join(",")+",",
    name2:t.geneName,
    mane:/MANE_Select/i.test(tagStr(t.tag)),
    // Ensembl_canonical is the equivalent flag for species MANE does not cover.
    // MANE is human-only, so without this every mouse gene falls through to
    // "longest CDS", which routinely picks a non-canonical isoform.
    canon:/Ensembl_canonical/i.test(tagStr(t.tag))};
}

function tagStr(t){ return Array.isArray(t)?t.join(","):String(t||""); }

export async function gencodeTx(sym,genome,chrom,start,end){
  const up=sym.toUpperCase();
  try{
    const j=await jget("/getData/track",{genome,track:"knownGene",chrom,start,end});
    return (j.knownGene||[])
      .filter(t=>String(t.geneName||"").toUpperCase()===up
              && t.transcriptType==="protein_coding"
              && t.thickStart<t.thickEnd)
      .map(fromKnownGene);
  }catch(e){ return []; }
}

const SELECT_CACHE=new Map();

/* An assembly that has no ncbiRefSeqSelect track at all. Kept per GENOME
   rather than per window: the answer is a property of the assembly, so asking
   again for the next exon of the same gene buys nothing. */
const NO_SELECT=new Set();
/* UCSC answers an unknown track with 400; 404 and 410 are the other two
   statuses that say the thing asked for does not exist. Anything else - 403,
   429, every 5xx, a dropped connection - is the request not getting through,
   and is retried. */
/* Exported since js/data/variants.js asks the same question of the CRISPR
   track: a status meaning THE REQUEST NAMED SOMETHING THAT IS NOT THERE is a
   different fact from a request that failed, and only one of them is worth
   telling the reader about. */
export const NO_SUCH_TRACK=new Set([400,404,410]);

async function refseqSelect(genome,chrom,start,end){
  const key=[genome,chrom,start,end].join(":");
  if(SELECT_CACHE.has(key)) return SELECT_CACHE.get(key);
  if(NO_SELECT.has(genome)) return new Set();
  let names=new Set();
  try{
    const j=await jget("/getData/track",{genome,track:"ncbiRefSeqSelect",chrom,start,end});
    (j.ncbiRefSeqSelect||[]).forEach(t=>names.add(String(t.name)));
  }catch(e){
    /* Every failure used to be cached as an empty set, for the life of the
       page. The two failures are not alike. A 4xx is the server saying this
       assembly has no such track, which will not change; anything else is the
       request not getting through, and caching it meant one dropped
       connection marked EVERY transcript non-canonical for the rest of the
       session - the MANE / RefSeq Select flag quietly gone, with a re-run
       giving the same wrong answer because the cache answered first. So a
       transient failure caches nothing and the next call asks again. */
    /* Not every 4xx says the track is absent. 429 is rate limiting and 403
       can be a refusal that lifts; caching either as "this assembly has no
       Select track" would freeze the same wrong answer the per-window cache
       used to, only for longer. Only the statuses that mean the REQUEST
       named something that is not there are remembered. */
    if(e&&NO_SUCH_TRACK.has(e.status)){ NO_SELECT.add(genome); return new Set(); }
    return new Set();
  }
  SELECT_CACHE.set(key,names);
  return names;
}

export async function refseqTx(sym,genome,chrom,start,end){
  const up=sym.toUpperCase();
  const sel=await refseqSelect(genome,chrom,start,end);
  for(const track of TRACKS){
    let j;
    try{ j=await jget("/getData/track",{genome,track,chrom,start,end}); }catch(e){ continue; }
    const arr=j[track];
    if(!Array.isArray(arr)||!arr.length) continue;
    const hit=arr.filter(t=>String(t.name2||"").toUpperCase()===up && t.cdsStart<t.cdsEnd);
    if(hit.length) return hit.map(t=>Object.assign({},t,{canon:sel.has(String(t.name))}));
  }
  return [];
}
