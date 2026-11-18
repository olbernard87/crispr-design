/* Every species the menu offers, and every shape of gene the genome can hand
 * back.
 *
 * e2e-nucleases.mjs took the enzyme list as its fixture, after a defect that
 * was invisible on four enzymes of seven. Two dimensions were left fixed the
 * same way, by every harness in this repository and by every manual run: the
 * species was always human, and the gene was always the three-exon,
 * plus-strand, MANE-tagged fixture. Three species are offered and the genome
 * returns whatever it has.
 *
 * So this one sweeps both lists rather than picking from them, and asserts
 * what each dimension actually decides:
 *
 *   - A SPECIES decides which assembly a CRISPOR file must have been computed
 *     on, and which assembly the reader is warned against confusing it with.
 *     A file carrying the right `# Genome` must be accepted and one carrying
 *     another must be refused BY NAME - the two together, because a check that
 *     only ever rejects is indistinguishable from one that rejects everything.
 *     The previous-release name comes from PRIOR_ASM and is per genome: the
 *     warning said hg19 whatever the species until it was fixed, which is the
 *     same class of defect as the enzyme one - a constant standing in for a
 *     lookup.
 *
 *   - A GENE SHAPE decides whether the flow has anything to choose from. A
 *     single-exon gene has no flanking introns and no junction; a minus-strand
 *     gene reverses every coordinate the page prints; an untagged transcript
 *     has no MANE Select to anchor on. Each has to produce either a design or
 *     a sentence, and never a half-rendered panel - the state this suite's
 *     "every renderer empties what it owns" rule exists for.
 *
 * The fixture is mocked at fetch, so no network and no UCSC: what is being
 * tested is the page's reaction to the shape, not the genome's content.
 *
 * Run:  node tools/e2e-variants.mjs        (ENGINE=chromium|firefox|webkit)
 */
import http from "http"; import fs from "fs"; import path from "path";
import {PRIOR_ASM} from "../js/bio/model.js";
import {CHR,EX,EX_ONE,tx} from "./synth-gene.mjs";

async function loadPlaywright(){
  for(const spec of ["playwright","/opt/npm-tools/node_modules/playwright/index.js"]){
    try{ const m=await import(spec); return m.default||m; }catch(e){}
  }
  throw new Error("playwright not found");
}
const pw=await loadPlaywright();
const ENGINE=(process.env.ENGINE||"chromium").toLowerCase();
const ROOT=process.cwd();
const MIME={".html":"text/html",".js":"text/javascript",".css":"text/css"};
const srv=http.createServer((req,res)=>{
  let f=decodeURIComponent(req.url.split("?")[0]); if(f==="/")f="/index.html";
  const p=path.join(ROOT,f);
  if(!p.startsWith(ROOT)||!fs.existsSync(p)){ res.writeHead(404); return res.end(); }
  res.writeHead(200,{"content-type":MIME[path.extname(p)]||"application/octet-stream"});
  res.end(fs.readFileSync(p));
});
await new Promise(r=>srv.listen(0,r));
const PORT=srv.address().port;

let n=0,p=0;
const add=(name,c,extra="")=>{n++;console.log(`${c?"PASS":"FAIL"} [${ENGINE}] ${name}`
  +(c?"":"  "+JSON.stringify(extra)));if(c)p++;};

const browser=await pw[ENGINE].launch();
const pg=await browser.newPage();
const errors=[]; pg.on("pageerror",e=>errors.push(String(e)));
const rejected=[];
await pg.exposeFunction("__rejSink",s=>{rejected.push(String(s));});
await pg.addInitScript(()=>{
  addEventListener("unhandledrejection",e=>{
    const s=String((e.reason&&(e.reason.stack||e.reason.message))||e.reason).slice(0,400);
    try{ window.__rejSink(s); }
    catch(_){ (window.__rejFallback=window.__rejFallback||[]).push(s); } }); });

/* The transcript the mock hands back is swapped between runs, so one page can
   be asked about several shapes of gene without reloading the app. */
await pg.addInitScript(({CHR,T0})=>{
  window.__tx=T0;
  window.fetch=async(url)=>{
    const u=new URL(String(url)), q=u.searchParams, body={};
    if(u.pathname==="/search") body.positionMatches=[{matches:[{posName:q.get("search"),position:"chr1:1001-4400"}]}];
    else if(u.pathname==="/getData/track"){
      const t=q.get("track");
      /* The CRISPR pre-check is answered FROM THE PAGE'S OWN GUIDES, which is
         possible because js/flow.js computes them before it asks UCSC for the
         context. So the stub can hand back exactly the rows a real track
         would hold for this locus - same coordinates, same strands, same
         20mers - instead of a fixture nobody can check against the scanner.
         __notUnique names the spacer whose row carries UCSC's "not unique"
         sentence; every other row is scored. */
      if(t==="crisprAllTargets"&&window.__crisprStub){
        const S=window.__crisprDesign&&window.__crisprDesign.S;
        body[t]=((S&&S.guides)||[]).map(g=>{
          const minus=g.strand==="-", pamLen=g.pam.length;
          const end=g.gStart+g.spacer.length+pamLen;
          return {chrom:"chr1",chromStart:g.gStart,chromEnd:end,name:"",score:0,
                  strand:g.strand,
                  thickStart:minus?g.gStart+pamLen:g.gStart,
                  thickEnd:minus?end:g.gStart+g.spacer.length,
                  reserved:"0,200,0",guideSeq:g.spacer,pam:g.pam,
                  scoreDesc:g.spacer===window.__notUnique
                    ? "This guide sequence is not unique in the genome. The specificity scores were not determined."
                    : "77"};
        });
      } else body[t]= t==="knownGene"?[window.__tx]:[];
    }
    else if(u.pathname==="/getData/sequence") body.dna=CHR.slice(+q.get("start"),+q.get("end"));
    return {ok:true,status:200,json:async()=>body};
  };
},{CHR,T0:tx(false)});
await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});

/** Run the Design flow on one species, with one transcript in the genome.
 *
 * The page is reloaded first, and that is not tidiness. js/data/ucsc.js reads
 * through cachedJson, keyed by URL, and the track URL is the same for every
 * shape of this fixture - same chromosome, same window. Swapping the
 * transcript under it and asking again returns the FIRST shape, so the first
 * version of this harness reported the plus-strand gene twice and failed its
 * own strand assertion on the minus-strand one. The cache lives for the
 * document, so a reload is what actually clears it, and it also makes each
 * case independent of the one before. */
const design=async (species,T)=>{
  await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});
  if(T) await pg.evaluate(t=>{window.__tx=t;},T);
  return pg.evaluate(async({species})=>{
  const $=i=>document.getElementById(i);
  document.querySelector('[data-tab="design"]').click();
  $("gene").value="SYNTH"; $("species").value=species;
  $("species").dispatchEvent(new Event("change",{bubbles:true}));
  $("nuc").value="wt"; $("nuc").dispatchEvent(new Event("change",{bubbles:true}));
  $("goGene").click();
  for(let i=0;i<600&&$("goGene").disabled;i++) await new Promise(r=>setTimeout(r,20));
  await new Promise(r=>setTimeout(r,150));
  const S=window.__crisprDesign.S;
  const pool=(S.guides||[]).filter(g=>!g.fails.length);
  return {st1:($("st1")||{}).textContent||"",
          /* st2 as well as st1. The first version of this harness read st1
             only and reported "the flow said nothing" on the single-exon
             gene, while the refusal was sitting in st2 the whole time: step 1
             reports the transcript count, step 2 reports what became of it. */
          st2:($("st2")||{}).textContent||"",
          exon:S.exon?S.exon.n:null,
          exons:(S.exons||[]).length,
          strand:S.ref?S.ref.strand:null,
          pool:pool.map(g=>({spacer:g.spacer,pam:g.pam})),
          step4:($("crisporBox")||{innerText:""}).innerText,
          /* The panels that must either hold a result or be empty, never a
             leftover: this is the rule the suite states for every renderer.
             Two separate things, and the first version of this harness
             confused them: track 1 draws a box per exon of the GENE and is
             governed by S.exons, track 2 draws the CHOSEN exon at true scale
             and is governed by S.exon. ui/map.js wraps each track in its own
             .well, so counting them is how the second one is observed. */
          mapRects:document.querySelectorAll("rect.exbox").length,
          wells:document.querySelectorAll("#geneMap .well").length,
          guideRows:[...document.querySelectorAll("#s3 table tbody tr")].length};
  },{species});
};

/** Paste a Guides table; report what step 4 says and what it ranked. */
const rank=t=>pg.evaluate(async t=>{
  const $=i=>document.getElementById(i);
  $("crisporIn").value=t;
  $("goParse").click();
  await new Promise(r=>setTimeout(r,400));
  return {st4:($("st4")||{}).textContent||"",
          ranked:(window.__crisprDesign.S.final||[]).filter(g=>g.finalRank).length};
},t);

/* ---- every species the menu offers ---------------------------------- */

const SPECIES=await pg.evaluate(()=>[...document.querySelectorAll("#species option")].map(o=>o.value));
add("the species menu was read from the page",SPECIES.length>=3,SPECIES);

for(const sp of SPECIES){
  const d=await design(sp,tx(false));
  add(`${sp}: the design completes`,d.pool.length>0&&d.exon!=null,
      {st1:d.st1.slice(0,70),exon:d.exon,pool:d.pool.length});
  if(!d.pool.length) continue;
  /* The INSTRUCTIONS name the assembly, not merely the warning underneath
     them. Taken before the warning starts, so a step that stopped naming it
     could not be covered by the warning that happens to repeat it.
     This used to match `:\s*hg38`, which is the punctuation of one phrasing
     rather than the rule: the steps now read "the genome (hg38) is already
     set", which names the assembly just as plainly and failed the old test on
     all three species. An assertion states the rule. */
  const steps=d.step4.split(/V\u00e9rifiez le g\u00e9nome|Check the genome/)[0];
  add(`${sp}: step 4 names the genome this design is on`,
      new RegExp(`\\b${sp}\\b`).test(steps),steps.slice(0,160));
  /* PRIOR_ASM, not a constant: the warning named hg19 for a mouse design
     until it was fixed, which is a lookup replaced by the first value that
     happened to be right. */
  const prior=PRIOR_ASM[sp];
  add(`${sp}: ...and warns against ${prior}, its own previous release`,
      d.step4.includes(prior),
      (d.step4.match(/[^.]*(hg19|mm10|rn6)[^.]*/)||[""])[0].slice(0,120));
  for(const other of SPECIES) if(other!==sp)
    add(`${sp}: ...and does not name ${PRIOR_ASM[other]}, which belongs to ${other}`,
        !d.step4.includes(PRIOR_ASM[other]),d.step4.slice(0,140));

  /* A file computed on this assembly is taken; one computed on another is
     refused BY NAME. Both, because a check that only rejects cannot be told
     from one that rejects everything. */
  const rows=d.pool.slice(0,4).map((g,i)=>`g${i+1}\t${g.spacer}${g.pam}\t${80-i}\t${75-i}\t0 - 0 - 0 - 5`);
  const head="#guideId\ttargetSeq\tmitSpecScore\tcfdSpecScore\tofftargetCount";
  const file=g=>[`# Genome\t${g}`,"# Position\tchr1:1001-4400",,head].filter(x=>x!=null).concat(rows).join("\n");
  const good=await rank(file(sp));
  add(`${sp}: a file computed on ${sp} is accepted`,good.ranked===rows.length,
      {ranked:good.ranked,st4:good.st4.slice(0,90)});
  const wrongSp=SPECIES.find(x=>x!==sp);
  const bad=await rank(file(wrongSp));
  add(`${sp}: a file computed on ${wrongSp} is refused, naming both`,
      bad.st4.includes(wrongSp)&&bad.st4.includes(sp),bad.st4.slice(0,120));
}

/* ---- every shape of gene the genome can return ----------------------- */

const SHAPES=[
  ["plus strand, three exons",       tx(false)],
  ["minus strand, three exons",      tx(true)],
  ["one exon, no flanking intron",   tx(false,EX_ONE)],
  ["minus strand, one exon",         tx(true,EX_ONE)],
  /* No MANE Select to anchor on: the reference has to be chosen some other
     way, and the page must say which way rather than print a blank chip. */
  ["no MANE tag",                    Object.assign(tx(false),{tag:""})],
];

for(const [label,T] of SHAPES){
  const d=await design("hg38",T);
  /* Either guides, or a sentence that explains itself. Length, not a run of
     letters: the first version asked for ten letters in a row and the French
     sentence it was handed has an accent every ninth character. */
  const said=(d.st1+" "+d.st2).trim();
  add(`${label}: the flow answers, with a design or a sentence`,
      d.pool.length>0||said.length>30,{st1:d.st1.slice(0,80),st2:d.st2.slice(0,80),pool:d.pool.length});
  /* Never a half-drawn panel. Track 1 follows the exon LIST, track 2 the
     chosen exon - see the comment in design(). */
  add(`${label}: the gene model is drawn when there are exons to draw`,
      (d.exons>0)===(d.mapRects>0),{exons:d.exons,mapRects:d.mapRects});
  add(`${label}: the true-scale track appears only once an exon is chosen`,
      (d.exon!=null)===(d.wells>1),{exon:d.exon,wells:d.wells});
  add(`${label}: the guide table matches whether guides were found`,
      (d.pool.length>0)===(d.guideRows>0),
      {pool:d.pool.length,rows:d.guideRows});
  /* The defect this sweep found. A gene whose every exon is at NMD-escape
     risk - which a single-exon gene always is, its only exon being the last -
     got "no guide passes the gates in this exon, pick another exon": nothing
     had been scanned, no exon had been loaded, and there was no other exon.
     So when nothing is recommended, the page has to give the reason and has
     to not send the reader after an exon that does not exist. */
  if(!d.pool.length&&d.exon==null){
    add(`${label}: nothing recommended - the page names NMD as the reason`,
        /NMD/.test(d.st2),d.st2.slice(0,160));
    add(`${label}: ...and does not tell the reader to pick another exon`,
        !/autre exon|another exon/i.test(d.st2),d.st2.slice(0,160));
    /* And the one exon is still clickable, so the refusal is a default and
       not a dead end: the reader overrides it and gets guides. */
    const forced=await pg.evaluate(async()=>{
      document.querySelector("rect.exbox").dispatchEvent(new MouseEvent("click",{bubbles:true}));
      for(let i=0;i<400;i++){ await new Promise(r=>setTimeout(r,20));
        if((window.__crisprDesign.S.guides||[]).length) break; }
      const S=window.__crisprDesign.S;
      return {exon:S.exon?S.exon.n:null,guides:(S.guides||[]).length,
              wells:document.querySelectorAll("#geneMap .well").length};});
    add(`${label}: ...and the exon can still be clicked to design there`,
        forced.exon!=null&&forced.guides>0&&forced.wells>1,forced);
  }
  if(d.pool.length){
    add(`${label}: the strand is read from the transcript`,
        d.strand===(T.strand),{got:d.strand,want:T.strand});
    const rows=d.pool.slice(0,3).map((g,i)=>`g${i+1}\t${g.spacer}${g.pam}\t${80-i}\t${75-i}\t0 - 0 - 0 - 5`);
    const r=await rank(["# Genome\thg38","# Position\tchr1:1001-4400","",
      "#guideId\ttargetSeq\tmitSpecScore\tcfdSpecScore\tofftargetCount"].concat(rows).join("\n"));
    add(`${label}: its guides still make the CRISPOR round trip`,
        r.ranked>=rows.length,{ranked:r.ranked,sent:rows.length,st4:r.st4.slice(0,90)});
  }
}

/* THE PRE-CHECK, in the cell the reader actually looks at.
 *
 * UCSC's CRISPR Targets track answers "is this 20mer unique in the genome",
 * and the two states it can answer with are indistinguishable by score: both
 * read 0. The discriminator is scoreDesc - a number means scored, anything
 * else is UCSC saying why not - and this drives it end to end, from the
 * fetched row through the match to the chip, rather than asserting on the
 * classifier alone. The stub builds its rows from the page's own guides, so a
 * coordinate or strand convention that disagreed with the scanner would show
 * up here as "no chip" rather than as a passing test. */
{
  /* addInitScript, not evaluate: design() navigates, and a flag set on the
     old document does not survive that. The first version of this block armed
     the stub with evaluate and read back zero rows - the stub was never armed
     on the document the assertions then looked at, so every one of them
     failed for a reason that had nothing to do with the feature. */
  const d=await design("hg38",tx(false));
  const target=d.pool.length?d.pool[0].spacer:null;
  await pg.addInitScript(sp=>{window.__crisprStub=true;window.__notUnique=sp;},target);
  await design("hg38",tx(false));
  const cells=await pg.evaluate(()=>{
    const S=window.__crisprDesign.S, g=S.guides||[];
    return {ok:S.ctx&&S.ctx.crisprOk, rows:S.ctx&&S.ctx.crispr?S.ctx.crispr.length:null,
            found:g.filter(x=>x.trkFound===true).length,
            scored:g.filter(x=>x.trkScored===true).length,
            notScored:g.filter(x=>x.trkScored===false).length,
            disagree:g.filter(x=>x.trkDisagrees===true).length,
            html:document.getElementById("s3")?document.getElementById("s3").innerHTML:""};
  });
  add("the pre-check applies and the stub answered for this window",
      cells.ok===true&&cells.rows>0,{ok:cells.ok,rows:cells.rows});
  add("...and every guide the scanner found matched its own row",
      cells.found>0&&cells.found===cells.rows&&cells.disagree===0,cells);
  add("...which is the coordinate and strand convention agreeing with UCSC's",
      cells.disagree===0&&cells.scored+cells.notScored===cells.found,cells);
  add("exactly the guide UCSC could not score is refused",
      cells.notScored===1&&cells.scored===cells.found-1,cells);
  add("...and the cell says so, in French",
      /séquence non unique/.test(cells.html),cells.html.slice(0,0));
  add("...quoting UCSC rather than paraphrasing it",
      cells.html.includes("not unique in the genome"),"");
  add("...and the guides UCSC scored carry no pre-check chip",
      (cells.html.match(/séquence non unique/g)||[]).length===1
      &&!/absent du pré-contrôle|pré-contrôle indisponible/.test(cells.html),
      (cells.html.match(/pré-contrôle[^<]{0,30}/g)||[]).join(" | "));
}

add("no uncaught exception anywhere in the sweep",errors.length===0,errors.slice(0,2));
const pageRej=await pg.evaluate(()=>window.__rejFallback||[]);
add("no promise rejected unhandled",rejected.length===0&&pageRej.length===0,
    rejected.concat(pageRej).slice(0,2));

await browser.close(); srv.close();
console.log(`\n[${ENGINE}] ${p}/${n} passed`);
process.exit(p===n?0:1);
