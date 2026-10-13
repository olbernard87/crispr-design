const UCSC="https://api.genome.ucsc.edu";

export async function jget(path,params){
  const u=new URL(UCSC+path);
  Object.entries(params).forEach(([k,v])=>u.searchParams.set(k,v));
  const r=await fetch(u.toString());
  if(!r.ok) throw new Error("HTTP "+r.status);
  return r.json();
}

const TRACKS=["ncbiRefSeqCurated","ncbiRefSeq","refGene"];

/* The canonical gene symbol, taken from the annotation rather than from what
   the user typed. Both transcript fetchers already match case-insensitively,
   so every transcript they return carries the official spelling in name2 -
   it was simply being thrown away. Typing "saxo2" produced a workbook whose
   Gene column read "saxo2" and whose filename was saxo2_guides_hg38.xlsx,
   while typing "SAXO2" produced a differently named file for the same gene.
   Months later, in a folder of these, they do not sort together. */
export function canonSymbol(txList,fallback){
  for(const t of txList||[]) if(t&&t.name2) return t.name2;
  return fallback;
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
  return best;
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

async function refseqSelect(genome,chrom,start,end){
  const key=[genome,chrom,start,end].join(":");
  if(SELECT_CACHE.has(key)) return SELECT_CACHE.get(key);
  let names=new Set();
  try{
    const j=await jget("/getData/track",{genome,track:"ncbiRefSeqSelect",chrom,start,end});
    (j.ncbiRefSeqSelect||[]).forEach(t=>names.add(String(t.name)));
  }catch(e){ /* track absent for this assembly — keep the empty set */ }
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
