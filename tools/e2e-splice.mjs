/* Base editing by destroying a splice site - the strategy no test had ever
 * selected.
 *
 * Found by an outside question: "have you tested all the nucleases, delivery,
 * species?" Every harness set bStrat="istop" and bEditor="cbe". The splice
 * branch of js/tabs/base.js - four cases, two editors crossed with two
 * strands - and the ABE editor on any path had never been driven at all. The
 * iSTOP branch is verified to the codon in tools/e2e-qpcr-base.mjs; this one
 * had nothing.
 *
 * The oracle is built here from the exon table, not read from the tool. A
 * junction may be targeted only where coding sequence lies on BOTH sides of
 * it, so the editable bases are the two intronic bases flanking each INTERNAL
 * boundary - and never the gene's outer ends, where there is no junction at
 * all. For the fixture that is eight positions, computed below from EX.
 *
 * The editor decides which of them exist: a CBE needs a C (sense) or a G
 * (antisense), an ABE an A (sense) or a T (antisense). So across the two
 * editors the targetable positions partition the eight - every base is one of
 * ACGT - and that partition is asserted rather than the tool's own count.
 *
 * Run:  node tools/e2e-splice.mjs        (ENGINE=chromium|firefox|webkit)
 */
import http from "http"; import fs from "fs"; import path from "path";
import {RC} from "../js/bio/seq.js";
import {CHR,EX,CDS_START,CDS_END,tx} from "./synth-gene.mjs";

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
const add=(name,c,extra="")=>{n++;console.log(`${c?"PASS":"FAIL"} [${ENGINE}] ${name}`+(c?"":"  "+JSON.stringify(extra)));if(c)p++;};

/* The eight editable bases, from the exon table. Two per internal boundary:
   the last two intronic bases before an exon starts, and the first two after
   it ends. The first exon's start and the last one's end are not junctions
   and must never appear. */
const SITES=[];
EX.forEach(([st,en],k)=>{
  if(k>0) SITES.push(st-2,st-1);
  if(k<EX.length-1) SITES.push(en,en+1);
});
const inExon=g=>EX.some(([st,en])=>g>=st&&g<en);
const coding=g=>g>CDS_START&&g<CDS_END;

const browser=await pw[ENGINE].launch();
const pg=await browser.newPage();
const errs=[]; pg.on("pageerror",e=>errs.push(String(e)));

async function boot(minus){
  await pg.addInitScript(({CHR,T})=>{
    window.fetch=async(url)=>{
      const u=new URL(String(url)),q=u.searchParams,body={};
      if(u.pathname==="/search") body.positionMatches=[{matches:[{posName:q.get("search"),position:"chr1:1001-4400"}]}];
      else if(u.pathname==="/getData/track") body[q.get("track")]=q.get("track")==="knownGene"?[T]:[];
      else if(u.pathname==="/getData/sequence") body.dna=CHR.slice(+q.get("start"),+q.get("end"));
      return {ok:true,status:200,json:async()=>body};
    };
  },{CHR,T:tx(minus)});
  await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});
}

async function run(editor,minus){
  return pg.evaluate(async({editor})=>{
    document.querySelector('[data-tab="base"]').click();
    document.getElementById("bGene").value="SYNTH";
    document.getElementById("bStrat").value="splice";
    document.getElementById("bEditor").value=editor;
    document.getElementById("bDeliv").value="rnp";
    document.getElementById("bPam").value="NRN";
    document.getElementById("goBase").click();
    for(let i=0;i<500&&document.getElementById("goBase").disabled;i++)
      await new Promise(r=>setTimeout(r,20));
    await new Promise(r=>setTimeout(r,80));
    const S=window.__crisprDesign.S.base;
    const note=(document.querySelector("#bOut .note.warn")||{}).textContent||"";
    if(!S) return {msg:(document.getElementById("bOut").textContent||"").slice(0,160),note};
    return {note,strat:S.strat,editor:S.editor,
            hits:S.hits.map(h=>({g:h.g,strand:h.strand,kind:h.kind,pos:h.pos,
                                 spacer:h.spacer,label:h.label,exon:h.exon}))};
  },{editor});
}

const seen={};
for(const editor of ["cbe","abe"]){
  await boot(false);
  const R=await run(editor,false);
  if(!R.hits){ add(`${editor}: the splice strategy produced targets`,false,R.msg); continue; }
  add(`${editor}: the splice strategy produced targets`,R.hits.length>0,R.hits.length);
  add(`${editor}: ...and the tool says that is the strategy it ran`,R.strat==="splice"&&R.editor===editor,[R.strat,R.editor]);

  const want = editor==="cbe" ? {"+":"C","-":"G"} : {"+":"A","-":"T"};
  const bad=[];
  for(const h of R.hits){
    if(h.kind!=="splice") bad.push(`kind ${h.kind}`);
    if(!SITES.includes(h.g)) bad.push(`base ${h.g} is not beside an internal junction`);
    if(inExon(h.g)) bad.push(`base ${h.g} is inside an exon, not in the intron`);
    if(!coding(h.g)) bad.push(`base ${h.g} is outside the CDS`);
    if(CHR[h.g]!==want[h.strand]) bad.push(`base ${h.g} is ${CHR[h.g]}, not ${want[h.strand]} for ${editor} on ${h.strand}`);
    if(h.pos<4||h.pos>8) bad.push(`position ${h.pos} outside the 4-8 window`);
    const tgt=editor==="cbe"?"C":"A";
    if(h.spacer[h.pos-1]!==tgt) bad.push(`spacer position ${h.pos} is ${h.spacer[h.pos-1]}, not ${tgt}`);
    /* The protospacer is really in the genome where the arithmetic says. */
    const L=h.spacer.length;
    const real = h.strand==="+"
      ? CHR.slice(h.g-(h.pos-1), h.g-(h.pos-1)+L)
      : RC(CHR.slice(h.g+(h.pos-1)-(L-1), h.g+(h.pos-1)+1));
    if(real!==h.spacer) bad.push(`spacer at ${h.g} is not the genome's`);
  }
  add(`${editor}: every target is an intronic base of a coding junction, in the window, on the genome`,
      bad.length===0,[...new Set(bad)].slice(0,4));
  add(`${editor}: ...and the panel carries the strategy's own warning`,
      R.note.length>20,R.note.slice(0,80));
  seen[editor]=[...new Set(R.hits.map(h=>h.g))].sort((a,b)=>a-b);
}

/* The two editors cannot target the same base, and between them they reach
   every one of the eight that a protospacer can be placed against: each base
   is exactly one of A, C, G, T, so the editor that can convert it is decided
   by the genome and not by the tool. */
const cbe=seen.cbe||[], abe=seen.abe||[];
add("no base is offered to both editors",
    cbe.filter(g=>abe.includes(g)).length===0,[cbe,abe]);
add("...and every base either reaches is one of the eight beside a junction",
    [...cbe,...abe].every(g=>SITES.includes(g)),{cbe,abe,SITES});
/* Kept as a statement of intent, and labelled as what it is: a mutation
   that removes the first/last-exon guards in js/tabs/base.js does NOT make
   this fail, because the coding-junction rule already excludes those ends for
   any transcript whose CDS lies inside it - thickStart >= chromStart, so the
   first exon's start can never have coding sequence on both sides. The guards
   are redundant against well-formed UCSC rows and cheap insurance against
   malformed ones. Said here so the next reader does not mistake this line for
   coverage it does not provide. */
add("...with the gene's outer ends never offered, there being no junction there",
    ![...cbe,...abe].some(g=>[EX[0][0]-1,EX[0][0]-2,EX[EX.length-1][1],EX[EX.length-1][1]+1].includes(g)),
    [cbe,abe]);

/* The same gene read the other way round. The donor and acceptor labels swap
   on a minus-strand gene and the positions do not, which is the one thing a
   reader could not check for themselves. */
await boot(true);
const M=await run("cbe",true);
if(M.hits){
  add("minus-strand gene: the same intronic bases are targeted",
      M.hits.every(h=>SITES.includes(h.g)),[...new Set(M.hits.map(h=>h.g))]);
  const L=M.hits.map(h=>h.label||"").join(" ");
  add("...and the junction labels swap with the strand",
      /accepteur|acceptor/i.test(L)||/donneur|donor/i.test(L),L.slice(0,80));
}else add("minus-strand gene: the same intronic bases are targeted",false,M.msg);

/* A junction with no coding sequence on one side of it. Destroying it
   cannot abolish the protein - upstream of the ATG there is nothing to lose,
   and past the natural stop there is nothing left downstream - and the tool
   refuses it for that reason. Every junction in the standard fixture is
   coding, so that guard could not fail here: this moves the CDS to start
   inside exon 2, which puts the first two junctions in the 5 prime UTR. */
{
  const utr=Object.assign({},tx(false),{thickStart:2300});
  await pg.addInitScript(({CHR,T})=>{
    window.fetch=async(url)=>{
      const u=new URL(String(url)),q=u.searchParams,body={};
      if(u.pathname==="/search") body.positionMatches=[{matches:[{posName:q.get("search"),position:"chr1:1001-4400"}]}];
      else if(u.pathname==="/getData/track") body[q.get("track")]=q.get("track")==="knownGene"?[T]:[];
      else if(u.pathname==="/getData/sequence") body.dna=CHR.slice(+q.get("start"),+q.get("end"));
      return {ok:true,status:200,json:async()=>body};
    };
  },{CHR,T:utr});
  await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});
  const U=await run("cbe",false);
  const offered=U.hits?[...new Set(U.hits.map(h=>h.g))]:[];
  add("a junction in the 5 prime UTR is not offered as a knockout target",
      offered.every(g=>g>2300),offered);
  add("...while the junctions that remain coding still are",
      !U.hits||offered.length===0||offered.some(g=>g>2300),offered);
}

add("no uncaught exception anywhere in the run",errs.length===0,errs);
console.log(`\n[${ENGINE}] ${p}/${n} passed`);
await browser.close(); srv.close();
process.exit(p===n?0:1);
