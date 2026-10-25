/* tools/contract-ucsc.mjs - does UCSC still send what this site reads?
 *
 * Seventeen browser harnesses, 1302 unit assertions, and not one of them
 * calls UCSC: every harness replaces window.fetch with a fixture, e2e-verify
 * included. That is the right choice for them - a test that fails because a
 * server is slow teaches nothing - but it leaves the whole supply side
 * untested. The day the API renames a field, drops a track, or changes what
 * `tag` looks like, this project's entire suite stays green and the site
 * stops working for everyone.
 *
 * The fixtures make it worse rather than better: tools/synth-gene.mjs makes a
 * transcript that LOOKS like a knownGene record because someone once copied
 * the shape by hand. Nothing checks that it still does. So this file also
 * asks the opposite question - does the fixture still imitate the real
 * thing - which is the only way the seventeen harnesses keep meaning
 * anything.
 *
 * What it asserts is taken from the CONSUMER side: the fields js/data/ucsc.js
 * actually reads, and nothing else. That is deliberate and it is not
 * circular. The question here is not "does our parser match the
 * documentation" - it is "is the API still giving us what we read", and what
 * we read is defined by the code, not by the docs.
 *
 * Where it runs: on a machine with a direct route to UCSC. It does NOT run in
 * a cloud container, even with every domain allowed - measured, through the
 * egress proxy: the request comes back "upstream request failed" from node,
 * from curl and from a browser page alike. --optional says so and exits 0.
 *
 *   node tools/contract-ucsc.mjs [--optional]
 */
import {PRIOR_ASM, bestExon, buildExonModel} from "../js/bio/model.js";
import {tx} from "./synth-gene.mjs";

const OPTIONAL=process.argv.includes("--optional");
const UCSC="https://api.genome.ucsc.edu";
const SPECIES=["hg38","mm39","rn7"];

let n=0,p=0;
const add=(name,c,extra="")=>{n++;console.log(`${c?"ok  ":"FAIL"}  ${name}`
  +(c?"":"   "+JSON.stringify(extra).slice(0,300)));if(c)p++;};
/* A missing field is reported WITH the keys that did arrive. "transcriptType
   is absent" sends the reader to UCSC's release notes; "transcriptType is
   absent, here are the 23 keys that came instead" usually names its
   replacement on the spot. */
const hasAll=(obj,fields)=>fields.filter(f=>obj[f]===undefined);

const get=async(path,params)=>{
  const u=new URL(UCSC+path);
  for(const [k,v] of Object.entries(params||{})) u.searchParams.set(k,v);
  const r=await fetch(u);
  if(!r.ok) throw new Error(`HTTP ${r.status} on ${u.pathname}`);
  return r.json();
};

/* The site's own way of reading a position out of /search, copied from
   js/data/ucsc.js rather than loosened: if this regex stops matching, the
   site stops finding genes, whatever a more forgiving one here would say. */
const POS=/(chr[\w.]+):([\d,]+)[-–]([\d,]+)/;
const num=s=>+String(s).replace(/,/g,"");

async function locate(sym,genome){
  const j=await get("/search",{search:sym,genome});
  for(const grp of (j.positionMatches||[]))
    for(const m of (grp.matches||[])){
      if(!new RegExp("(^|[^A-Za-z0-9])"+sym+"([^A-Za-z0-9]|$)","i").test(String(m.posName||""))) continue;
      const q=POS.exec(m.position||"");
      if(q) return {chrom:q[1],start:num(q[2]),end:num(q[3]),search:j};
    }
  return null;
}

try{
  /* 1. The three assemblies the menu offers, and the three previous releases
        the CRISPOR step warns against confusing them with. A name that
        disappears from this list is a species the site silently cannot
        serve. */
  const list=await get("/list/ucscGenomes");
  const have=Object.keys(list.ucscGenomes||{});
  for(const g of SPECIES)
    add(`${g} is still an assembly UCSC serves`,have.includes(g));
  for(const g of SPECIES)
    add(`${PRIOR_ASM[g]} too, which the file check names as ${g}'s previous release`,
        have.includes(PRIOR_ASM[g]));

  /* 2. /search, read exactly as the site reads it. */
  const tp53=await locate("TP53","hg38");
  add("a gene search returns a position the site's own regex can parse",
      !!tp53,tp53||"no match for TP53 on hg38");
  if(!tp53) throw new Error("no position for TP53 - the rest cannot be asked");
  const firstMatch=(tp53.search.positionMatches[0].matches||[])[0]||{};
  add("...and each match carries posName and position",
      hasAll(firstMatch,["posName","position"]).length===0,Object.keys(firstMatch));
  /* description is what aliasOf reads to tell a retired symbol from a gene
     merely mentioned in someone else's summary. Without it, "MLL" stops
     suggesting KMT2A and the dead end comes back. */
  const anyDesc=tp53.search.positionMatches
    .some(g=>(g.matches||[]).some(m=>typeof m.description==="string"));
  add("...and at least one track still sends a description to read aliases from",anyDesc);

  /* 3. knownGene: every field fromKnownGene() reads, on a real record. */
  const kg=await get("/getData/track",
    {genome:"hg38",track:"knownGene",chrom:tp53.chrom,start:tp53.start,end:tp53.end});
  const rows=kg.knownGene||[];
  add("the knownGene track answers under its own key, with records",
      Array.isArray(rows)&&rows.length>0,Object.keys(kg));
  const READS=["chrom","chromStart","chromEnd","thickStart","thickEnd","strand",
               "name","geneName","transcriptType","blockCount","chromStarts","blockSizes"];
  const missing=hasAll(rows[0]||{},READS);
  add("...carrying every field the site reads out of it",missing.length===0,
      {missing,got:Object.keys(rows[0]||{})});
  add("...with protein_coding still spelled that way",
      rows.some(t=>t.transcriptType==="protein_coding"),
      [...new Set(rows.map(t=>t.transcriptType))].slice(0,6));

  /* 4. The tag that picks the reference transcript. MANE_Select on human,
        Ensembl_canonical on mouse - the site falls back to "longest CDS"
        without them, which picks isoforms no database considers canonical. */
  const tagStr=t=>Array.isArray(t)?t.join(","):String(t||"");
  add("MANE_Select is still a tag on a human transcript",
      rows.some(t=>/MANE_Select/i.test(tagStr(t.tag))),
      rows.map(t=>tagStr(t.tag)).filter(Boolean).slice(0,4));
  const mTrp=await locate("Trp53","mm39");
  if(mTrp){
    const mkg=await get("/getData/track",
      {genome:"mm39",track:"knownGene",chrom:mTrp.chrom,start:mTrp.start,end:mTrp.end});
    add("Ensembl_canonical is still a tag on a mouse transcript",
        (mkg.knownGene||[]).some(t=>/Ensembl_canonical/i.test(tagStr(t.tag))),
        (mkg.knownGene||[]).map(t=>tagStr(t.tag)).filter(Boolean).slice(0,4));
  } else add("a mouse gene can be located at all",false,"no position for Trp53 on mm39");

  /* 5. The RefSeq tracks, which are not a nicety: GENCODE annotates the rat
        thinly enough that this fallback is the ordinary path on rn7. */
  for(const track of ["ncbiRefSeqSelect","ncbiRefSeqCurated"]){
    const j=await get("/getData/track",
      {genome:"hg38",track,chrom:tp53.chrom,start:tp53.start,end:tp53.end});
    const r=(j[track]||[])[0];
    add(`${track} answers with the fields the site reads`,
        !!r&&hasAll(r,["name","name2","cdsStart","cdsEnd","exonStarts","exonEnds"]).length===0,
        r?hasAll(r,["name","name2","cdsStart","cdsEnd","exonStarts","exonEnds"]):"no record");
  }

  /* 6. Sequence: the length has to be exactly what was asked for, or every
        coordinate the site prints is off by the difference. */
  const seq=await get("/getData/sequence",
    {genome:"hg38",chrom:tp53.chrom,start:tp53.start,end:tp53.start+500});
  const dna=String(seq.dna||"");
  add("a sequence request returns dna of exactly the window asked for",
      dna.length===500,{got:dna.length});
  add("...made of nucleotides and nothing else",
      /^[ACGTNacgtn]*$/.test(dna),dna.slice(0,40));

  /* 7. The fixture, against the real record. This is the assertion that keeps
        the other seventeen harnesses honest: they all design against
        synth-gene.mjs, and nothing else ever checks that it still looks like
        what UCSC sends. */
  const fake=tx(false);
  const extra=Object.keys(fake).filter(k=>rows[0][k]===undefined);
  add("the synthetic transcript uses no field UCSC has stopped sending",
      extra.length===0,{inFixtureOnly:extra});

  /* 8. Today's defect, on real annotation rather than on a mock. An
        intronless gene has one exon, that exon is the last one, the last exon
        escapes NMD, so buildExonModel scores it 0 and bestExon returns
        nothing - which is the path that prints "no exon is recommended". The
        mock proves the page reacts correctly to that shape; only this proves
        the shape exists in the genome. If one of these genes gains an exon in
        a future release, the failure is real news, not a flaky test. */
  for(const sym of ["JUN","IFNB1"]){
    const loc=await locate(sym,"hg38");
    if(!loc){ add(`${sym} can be located on hg38`,false); continue; }
    const j=await get("/getData/track",
      {genome:"hg38",track:"knownGene",chrom:loc.chrom,start:loc.start,end:loc.end});
    const mine=(j.knownGene||[]).filter(t=>
      String(t.geneName||"").toUpperCase()===sym && t.transcriptType==="protein_coding"
      && t.thickStart<t.thickEnd);
    add(`${sym} is still annotated as an intronless gene`,
        mine.length>0&&mine.every(t=>t.blockCount===1),
        mine.map(t=>({name:t.name,blocks:t.blockCount})).slice(0,4));
    if(!mine.length) continue;
    const model=buildExonModel(mine.map(t=>({
      name:t.name,chrom:t.chrom,strand:t.strand,
      cdsStart:t.thickStart,cdsEnd:t.thickEnd,
      exonStarts:String(t.chromStart)+",",exonEnds:String(t.chromEnd)+",",
      name2:t.geneName,mane:/MANE_Select/i.test(tagStr(t.tag)),canon:false})));
    add(`...so no exon is recommended for it, which is what the message says`,
        bestExon(model.rows)===null,
        model.rows.map(e=>({n:e.n,score:+e.score.toFixed(2),nmd:e.nmdRisk})));
  }
}catch(e){
  const offline=/fetch failed|ENOTFOUND|ECONNREFUSED|upstream|certificate|HTTP 5/i.test(e.message);
  if(offline&&OPTIONAL){
    console.log(`\nskipped: no route to ${UCSC} (${e.message}).`);
    console.log("This check needs a direct connection; a cloud container does not have one.");
    process.exit(0);
  }
  console.log(`FAIL  the check could not complete: ${e.message}`);
  process.exit(1);
}

console.log(`\n${p}/${n} of the contract still holds`);
process.exit(p===n?0:1);
