/* tools/e2e-offline.mjs - what the page says when UCSC does not answer.
 *
 * Every calculation here runs in the browser, but nothing starts without
 * UCSC: the gene lookup, the transcript tracks and the exon sequence all come
 * from its REST API. That API goes down, goes slow, and is blocked outright
 * by some institutional networks. Until now no harness ever ran with it
 * failing, so the only description of that path was the code's own intention.
 *
 * It is also the path that hid a real crash: js/flow.js sets S.exon the
 * moment an exon is clicked and only THEN awaits the sequence, so a failed
 * fetch leaves S.exon standing with S.seq null - and every later language
 * switch went through renderCrispor, threw on S.seq.length, and aborted the
 * switch half-done. Found by a browser probe, not by the suite.
 *
 * Three failures, because they are three different states:
 *   the gene lookup fails    - nothing has been found yet
 *   the tracks fail          - the gene exists, its transcripts do not arrive
 *   the sequence fails       - an exon is selected and has no sequence
 *
 * What is asserted is not "it shows an error": it is that the page SAYS
 * something, that what it says is in the reader's language, that it never
 * claims a result it does not have, and that it survives a language switch.
 *
 *   node tools/e2e-offline.mjs        (ENGINE=chromium|firefox|webkit)
 */
import http from "http"; import fs from "fs"; import path from "path";
import {makeLocus, stubXlsx} from "./fixture-locus.mjs";

async function loadPlaywright(){
  for(const spec of ["playwright","/opt/npm-tools/node_modules/playwright/index.js"]){
    try{ const m=await import(spec); return m.default||m; }catch(e){}
  }
  throw new Error("playwright not found");
}
const pw=await loadPlaywright();
const ENGINE=(process.env.ENGINE||"chromium").toLowerCase();
const ROOT=process.cwd();
const MIME={".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json"};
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

const {CHR,EX,T}=makeLocus();

/* UCSC answering some calls and refusing others, chosen by the caller. The
   stub mirrors fixture-locus.mjs so that everything NOT being failed behaves
   exactly as the passing harnesses expect. */
function stubPartial(pg,{fail,afterFirst}){
  return pg.addInitScript(({CHR,T,lo,hi,fail,afterFirst})=>{
    let seqCalls=0;
    window.fetch=async(url)=>{
      const u=new URL(String(url),location.origin), q=u.searchParams, body={};
      const dead={ok:false,status:503,json:async()=>({}),text:async()=>""};
      if(u.pathname==="/search"){
        if(fail==="search") return dead;
        body.positionMatches=[{matches:[{posName:q.get("search"),position:`chr1:${lo+1}-${hi}`}]}];
      }else if(u.pathname==="/getData/track"){
        if(fail==="track") return dead;
        body[q.get("track")]= q.get("track")==="knownGene"?[T]:[];
      }else if(u.pathname==="/getData/sequence"){
        /* afterFirst serves the FIRST sequence and refuses the rest. That is
           the realistic failure: the first exon is chosen automatically, so
           every exon the reader actually clicks is a later call. Failing the
           first one only - which the other cases do - never reaches the
           state where a sequence is already in hand. */
        seqCalls++;
        if(fail==="sequence"&&(!afterFirst||seqCalls>1)) return dead;
        body.dna=CHR.slice(+q.get("start"),+q.get("end"));
      }else return {ok:false,status:404,json:async()=>({})};
      return {ok:true,status:200,json:async()=>body};
    };
  },{CHR,T,lo:EX[0][0],hi:EX[2][1],fail,afterFirst:!!afterFirst});
}

async function session(fail,afterFirst,noClick){
  const browser=await pw[ENGINE].launch();
  const pg=await browser.newPage();
  const errs=[]; pg.on("pageerror",e=>errs.push(String(e.stack||e.message).slice(0,300)));
  /* Unhandled rejections, collected IN the page. It matters most here: every
     case in this file makes UCSC fail on purpose, so a failure the code does
     NOT catch looks exactly like one it does. */
  await pg.addInitScript(()=>{ window.__rej=[];
    addEventListener("unhandledrejection",e=>window.__rej.push(
      String((e.reason&&(e.reason.stack||e.reason.message))||e.reason).slice(0,400))); });
  await stubPartial(pg,{fail,afterFirst});
  await stubXlsx(pg);
  await pg.goto(`http://localhost:${PORT}/index.html`,{waitUntil:"load"});
  await pg.evaluate(async()=>{
    document.querySelector('[data-tab="design"]').click();
    document.getElementById("gene").value="SYNTH";
    document.getElementById("species").value="hg38";
    document.getElementById("goGene").click();
    for(let i=0;i<300&&document.getElementById("goGene").disabled;i++)
      await new Promise(r=>setTimeout(r,20));
  });
  if(fail==="sequence"&&!noClick){
    await pg.evaluate(async()=>{
      for(let i=0;i<200&&!document.querySelector("#exonWell tr[data-exon]");i++)
        await new Promise(r=>setTimeout(r,20));
      const row=document.querySelector("#exonWell tr[data-exon]");
      if(row) row.click();
      await new Promise(r=>setTimeout(r,400));
    });
  }
  return {browser,pg,errs};
}

for(const fail of ["search","track","sequence"]){
  const {browser,pg,errs}=await session(fail);
  const read=()=>pg.evaluate(()=>({
    status:[...document.querySelectorAll(".say,[id^=st]")]
      .map(e=>e.textContent.replace(/\s+/g," ").trim()).filter(Boolean).join(" | "),
    crispor:(document.getElementById("crisporBox")||{textContent:""})
      .textContent.replace(/\s+/g," ").trim(),
    ranked:(window.__crisprDesign.S.final||[]).filter(g=>g.finalRank).length,
    guides:(window.__crisprDesign.S.guides||[]).length,
    seq:window.__crisprDesign.S.seq,
    exon:!!window.__crisprDesign.S.exon
  }));
  const fr=await read();
  /* It must SAY something. A page that fails in silence is the one a reader
     reloads three times before giving up. */
  add(`${fail} fails: the page says something rather than nothing`,
      fr.status.length>10,fr.status.slice(0,160));
  /* And it must not claim a result. No guide may be ranked off data that
     never arrived. */
  add(`...and ranks nothing on data that never arrived`,
      fr.ranked===0,{ranked:fr.ranked,guides:fr.guides});

  /* The language switch, which is where the real crash lived. */
  await pg.evaluate(()=>document.querySelector('.lang button[data-lang="en"]').click());
  await pg.waitForTimeout(250);
  const en=await read();
  add(`...and a language switch does not throw`,errs.length===0,errs.slice(0,2));
  add(`...and really changes the language of what is on screen`,
      en.status!==fr.status&&en.status.length>10,
      {fr:fr.status.slice(0,80),en:en.status.slice(0,80)});

  if(fail==="sequence"){
    /* The state that crashed: an exon selected with no sequence behind it. */
    add("...with an exon selected and no sequence, which is the state that crashed",
        en.exon===true&&!en.seq,{exon:en.exon,seq:en.seq});
    add("...and the CRISPOR panel says the sequence never loaded",
        /UCSC/.test(en.crispor)&&/retry|réessayer/i.test(en.crispor),
        en.crispor.slice(0,200));
  }
  { const rej=await pg.evaluate(()=>window.__rej||[]);
    add(`...and nothing rejected unhandled${fail?" ("+fail+")":""}`,
        rej.length===0,rej.slice(0,2)); }
  await browser.close();
}

/* THE realistic failure, and the one the first version of this harness could
   not reach: an exon is loaded successfully, the reader clicks another, and
   THAT call fails. Until S.seq was cleared beside the guides, the page then
   showed exon N's heading over exon M's bases - a FASTA the reader copies
   into CRISPOR, a locus line agreeing with the wrong window, and the
   "check the genome" warning agreeing with both. Three places wrong and
   nothing on screen to contradict any of them. */
{
  /* No pre-click here. The auto-chosen exon is the one that loads, and the
     reader's first click must land on an exon whose window was never
     fetched - js/data/cache.js memoises by URL, so re-clicking the exon
     already loaded is served from the cache and proves nothing. The first
     version of this case did exactly that and passed on a success. */
  const {browser,pg,errs}=await session("sequence",true,true);
  const st=await pg.evaluate(async()=>{
    const S=window.__crisprDesign.S;
    const first={exon:S.exon&&S.exon.n,seqLen:S.seq?S.seq.length:0,start:S.seqStart};
    /* A different exon, by row, the way a reader does it. */
    const rows=[...document.querySelectorAll("#exonWell tr[data-exon]")];
    const other=rows.find(r=>+r.dataset.exon!==first.exon);
    if(other) other.click();
    await new Promise(r=>setTimeout(r,500));
    const box=document.getElementById("fastaOut");
    return {first, rows:rows.length, clicked:other?+other.dataset.exon:null, now:{exon:S.exon&&S.exon.n,seq:S.seq,start:S.seqStart,
            guides:(S.guides||[]).length},
            fasta:box?box.value.split("\n")[0]:null,
            crispor:(document.getElementById("crisporBox")||{textContent:""})
                     .textContent.replace(/\s+/g," ").trim()};
  });
  add("a first exon really did load, or this case proves nothing",
      st.first.seqLen>0,st.first);
  add("...and a later exon whose sequence fails clears the previous one",
      st.now.seq==null,{exon:st.now.exon,seqLen:st.now.seq?st.now.seq.length:0});
  add("...so no FASTA is offered under the heading of an exon it is not",
      st.fasta===null||st.fasta.includes("exon"+st.now.exon),
      {heading:st.fasta,exon:st.now.exon});
  add("...and the panel says the sequence never loaded, rather than showing one",
      /UCSC/.test(st.crispor),st.crispor.slice(0,160));
  add("...with no guide left over from the exon before",
      st.now.guides===0,st.now.guides);
  add("...and still no uncaught exception",errs.length===0,errs.slice(0,2));
  { const rej=await pg.evaluate(()=>window.__rej||[]);
    add("...and nothing rejected unhandled on the second exon either",
        rej.length===0,rej.slice(0,2)); }
  await browser.close();
}

srv.close();
console.log(`\n[${ENGINE}] ${p}/${n} passed`);
process.exit(p===n?0:1);
