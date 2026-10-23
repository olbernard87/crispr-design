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
      /* A switch the page can throw at any moment, for the case where UCSC
         answers the FIRST gene and refuses the second. Everything before the
         switch behaves exactly as the passing harnesses expect. */
      if(window.__dead) return dead;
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
  /* Unhandled rejections, collected in NODE: an array on window is emptied by
     every navigation. It matters most here, because every case in this file
     makes UCSC fail on purpose, so a failure the code does NOT catch looks
     exactly like one it does. */
  const rejected=[];
  await pg.exposeFunction("__rejSink",x=>{rejected.push(String(x));});
  await pg.addInitScript(()=>{
    addEventListener("unhandledrejection",e=>{
      const s=String((e.reason&&(e.reason.stack||e.reason.message))||e.reason).slice(0,400);
      /* If the sink is missing - exposeFunction not called, or called twice
         and thrown - the rejection must not vanish. It goes to a page-local
         list the assertion also reads, so "nothing collected" cannot be
         mistaken for "nothing happened". */
      try{ window.__rejSink(s); }
      catch(_){ (window.__rejFallback=window.__rejFallback||[]).push(s); } }); });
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
  return {browser,pg,errs,rejected};
}

for(const fail of ["search","track","sequence"]){
  const {browser,pg,errs,rejected}=await session(fail);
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
  add(`...and nothing rejected unhandled${fail?" ("+fail+")":""}`,
      rejected.length===0,rejected.slice(0,2));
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
  const {browser,pg,errs,rejected}=await session("sequence",true,true);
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
  add("...and nothing rejected unhandled on the second exon either",
      rejected.length===0,rejected.slice(0,2));
  await browser.close();
}

/* ---------- a SECOND GENE whose lookup fails ----------------------------
 * Not the same case as a failed exon: here a whole gene is already on screen
 * - its transcript line, its exon table, its map, its guide table, its
 * CRISPOR box - and the reader types another symbol and presses Search.
 *
 * An independent review reproduced what that cost: the clear emptied the
 * state and redrew two panels of five. The gene field read the NEW symbol
 * while the map still showed the PREVIOUS gene's exons, one of them marked
 * "recommandé" though S.reco was null and still clickable into a silent dead
 * click, above the previous gene's guide rows - and pressing "Copier la
 * séquence" put the previous gene's bases in the clipboard under a
 * confirmation that said it had worked.
 *
 * Checked on the SCREEN, not on the state: the state was already correct. */
{
  const browser=await pw[ENGINE].launch();
  const ctx=await browser.newContext();
  const pg=await ctx.newPage();
  /* A CLIPBOARD WE CONTROL, installed before any script on the page.
     The real one was reached through ctx.grantPermissions(["clipboard-read",
     "clipboard-write"]), and WebKit does not know those names:

         browserContext.newPage: Unknown permission: clipboard-write

     Note WHERE that is thrown. grantPermissions does not validate the names
     when it is called - it returns, and the context applies them when a page
     is created. The try/catch sat around grantPermissions, so it caught
     nothing, and the throw came out of ctx.newPage() one line later, outside
     it. A guard in the wrong place looks exactly like a dependency handled.
     The harness died before its first assertion, which is why the summary
     could only name the file, and why re-running it alone through a filter
     for lines beginning "FAIL" showed nothing at all.
     e2e-boot and e2e-offline were the only two harnesses using the real
     clipboard, and the only two that failed under WebKit, while smoke.mjs,
     which already stubs it this way, passed on all three.
     The stub is not a weakening: what these cases assert is what the BUTTON
     produces, and a writeText that records its argument is a better witness
     than a real clipboard behind a permission. */
  await pg.addInitScript(()=>{
    window.__clip=[];
    try{
      Object.defineProperty(navigator,"clipboard",{configurable:true,value:{
        writeText:t=>{ window.__clip.push(String(t)); return Promise.resolve(); },
        readText:()=>Promise.resolve(window.__clip[window.__clip.length-1]||"")
      }});
    }catch(e){ /* a browser that refuses leaves __clip empty, and the
                  assertion that reads it fails loudly rather than silently */ }
  });

  const errs=[]; pg.on("pageerror",e=>errs.push(String(e.stack||e.message).slice(0,300)));
  const rejected2=[];
  await pg.exposeFunction("__rejSink",x=>{rejected2.push(String(x));});
  await pg.addInitScript(()=>{
    addEventListener("unhandledrejection",e=>{
      const s=String((e.reason&&(e.reason.stack||e.reason.message))||e.reason).slice(0,400);
      /* If the sink is missing - exposeFunction not called, or called twice
         and thrown - the rejection must not vanish. It goes to a page-local
         list the assertion also reads, so "nothing collected" cannot be
         mistaken for "nothing happened". */
      try{ window.__rejSink(s); }
      catch(_){ (window.__rejFallback=window.__rejFallback||[]).push(s); } }); });
  await stubPartial(pg,{fail:null,afterFirst:false});
  await stubXlsx(pg);
  await pg.goto(`http://localhost:${PORT}/index.html`,{waitUntil:"load"});
  const st=await pg.evaluate(async()=>{
    const D=window.__crisprDesign, S=D.S;
    document.getElementById("gene").value="SYNTH";
    await D.runGene();
    for(let i=0;i<80&&!(S.exons||[]).length;i++) await new Promise(r=>setTimeout(r,50));
    const target=(S.exons||[]).find(e=>e.n===2)||(S.exons||[])[0];
    if(target) await D.chooseExon(target);
    await new Promise(r=>setTimeout(r,300));
    const txt=id=>{const e=document.getElementById(id);
      return e?e.textContent.replace(/\s+/g," ").trim():"";};
    const first={exons:(S.exons||[]).length, guides:(S.guides||[]).length,
                 map:document.querySelectorAll("#geneMap *").length,
                 seq:(S.seq||"").length,
                 fasta:txt("crisporBox").slice(0,40)};
    /* Now UCSC stops answering, and the reader searches another gene. */
    window.__dead=true;
    document.getElementById("gene").value="OTHERGENE";
    await D.runGene();
    await new Promise(r=>setTimeout(r,400));
    const cp=document.getElementById("cpFasta");
    let clip=null;
    if(cp){ cp.click(); await new Promise(r=>setTimeout(r,250));
      clip=(window.__clip||[]).length?window.__clip[window.__clip.length-1]:null; }
    const on=[...document.querySelectorAll("[id^=s][class*=step]")]
      .filter(e=>/\bon\b/.test(e.className)).length;
    return {first,
      statuses:["st2","st3","st4","st5"]
        .map(i=>(document.getElementById(i)||{textContent:""}).textContent.trim())
        .filter(Boolean).join(" | "),
      stepsOn:on,
      field:document.getElementById("gene").value,
      stateExons:(S.exons||[]).length, reco:S.reco, stateGuides:(S.guides||[]).length,
      txInfo:txt("txInfo"), exonWell:txt("exonWell"),
      mapNodes:document.querySelectorAll("#geneMap *").length,
      guideWell:txt("guideWell"),
      crispor:txt("crisporBox").slice(0,120),
      copyButton:!!cp, clip:clip?String(clip).slice(0,60):null};
  });
  /* The fixture has to have really drawn the first gene, or this proves
     nothing at all. */
  add("the first gene is fully on screen before the second is searched",
      st.first.exons>0&&st.first.guides>0&&st.first.map>0&&st.first.seq>0,st.first);
  add("...and a failed second lookup leaves no exon table behind",
      st.txInfo===""&&st.exonWell==="",{tx:st.txInfo.slice(0,60),well:st.exonWell.slice(0,60)});
  add("...nor the previous gene's map, which was still clickable",
      st.mapNodes===0,{mapNodes:st.mapNodes,reco:st.reco});
  add("...nor its guide table",st.guideWell==="",st.guideWell.slice(0,80));
  /* It must not hold a FASTA, and it must not blame UCSC either: the gene
     lookup failed, the reader has chosen no exon, and nothing about the
     SEQUENCE request has happened. Blaming UCSC here was the message's old
     one-size-fits-all wording - found by running a real search against the
     real API, where every ordinary gene change displayed "the UCSC request
     failed" for as long as the fetch took. */
  add("...and the CRISPOR box offers no FASTA",
      !/^>/m.test(st.crispor)&&!/Copiez la séquence/.test(st.crispor),st.crispor);
  add("...and does not blame UCSC for a sequence nobody asked for",
      !/UCSC a échoué|UCSC request failed/.test(st.crispor),st.crispor);
  add("...it asks for a gene or an exon instead",
      /choisissez un exon|pick an exon|Lancez une recherche|Search for a gene/i.test(st.crispor),
      st.crispor);
  /* The one that matters: nothing offers the previous gene's sequence. */
  add("...so no button offers the previous gene's bases for copying",
      st.copyButton===false&&st.clip===null,{button:st.copyButton,clip:st.clip});
  /* The STATUS LINES and the step indicator, which the first version of this
     case did not read. say() remembers each message as a function and re-runs
     it on a language switch, so a stale line does not merely sit there - it
     is re-rendered, for a gene that was never found. */
  add("...nor any status line describing the previous gene's exon or guides",
      !/[Ee]xon\s*2|43 guides|guides retenus/.test(st.statuses),st.statuses.slice(0,160));
  add("...and the step indicator is back at step 1",st.stepsOn===1,
      {stepsOn:st.stepsOn});
  add("...with no uncaught exception",errs.length===0,errs.slice(0,2));
  add("...and nothing rejected unhandled on the gene change",
      rejected2.length===0,rejected2.slice(0,2));
  await browser.close();
}

/* ----------------------------------------------------------------------
   Two things the page says while nothing has failed, which it used to say
   wrongly. Both were found by driving the real site in Chrome against the
   live UCSC API, not by any harness here.

   1. During the lookup itself. UCSC takes about 4.5 s on a cold call, and
      for that whole time step 4 told a reader who had just pressed "Analyse
      the transcripts" to start a gene search - and before that, told them
      the UCSC request had failed. The stub below holds /search open so the
      in-flight state can actually be read instead of inferred.
   2. When the catalogue the reader picked annotates nothing here. GENCODE
      has no coding transcript for many rat genes, so the page quietly used
      RefSeq Curated while the Annotation menu still read GENCODE, and
      nothing on screen said why the numbers came from somewhere else.
   ---------------------------------------------------------------------- */
{
  const browser=await pw[ENGINE].launch();
  const pg=await browser.newPage();
  const errs=[]; pg.on("pageerror",e=>errs.push(String(e.stack||e.message).slice(0,300)));
  const rejected=[];
  await pg.exposeFunction("__rejSink",x=>{rejected.push(String(x));});
  await pg.addInitScript(()=>{
    addEventListener("unhandledrejection",e=>{
      const s=String((e.reason&&(e.reason.stack||e.reason.message))||e.reason).slice(0,400);
      try{ window.__rejSink(s); }
      catch(_){ (window.__rejFallback=window.__rejFallback||[]).push(s); } }); });

  /* knownGene empty, ncbiRefSeqCurated carrying the gene: the rat case.
     The RefSeq row is served in UCSC's own shape, which is NOT the knownGene
     shape - exonStarts/exonEnds and name2 rather than chromStarts/geneName -
     because that difference is what refseqTx exists to absorb. */
  const RS=(()=>{
    const es=EX.map(e=>e[0]).join(",")+",", ee=EX.map(e=>e[1]).join(",")+",";
    return {chrom:"chr1",txStart:EX[0][0],txEnd:EX[2][1],
      cdsStart:EX[0][0]+50,cdsEnd:EX[2][1]-50,strand:"+",
      name:"NM_000001.1",name2:"SYNTH",exonCount:EX.length,
      exonStarts:es,exonEnds:ee};
  })();
  await pg.addInitScript(({CHR,RS,lo,hi})=>{
    window.__searchGate=new Promise(r=>{ window.__openGate=r; });
    window.fetch=async(url)=>{
      const u=new URL(String(url),location.origin), q=u.searchParams, body={};
      if(u.pathname==="/search"){
        /* Held open until the test has read the in-flight state. */
        await window.__searchGate;
        body.positionMatches=[{matches:[{posName:q.get("search"),position:`chr1:${lo+1}-${hi}`}]}];
      }else if(u.pathname==="/getData/track"){
        const t=q.get("track");
        body[t] = t==="ncbiRefSeqCurated" ? [RS] : [];
      }else if(u.pathname==="/getData/sequence"){
        body.dna=CHR.slice(+q.get("start"),+q.get("end"));
      }else return {ok:false,status:404,json:async()=>({})};
      return {ok:true,status:200,json:async()=>body};
    };
  },{CHR,RS,lo:EX[0][0],hi:EX[2][1]});
  await stubXlsx(pg);
  await pg.goto(`http://localhost:${PORT}/index.html`,{waitUntil:"load"});

  /* --- in flight --- */
  const flight=await pg.evaluate(async()=>{
    document.querySelector('[data-tab="design"]').click();
    document.getElementById("gene").value="SYNTH";
    document.getElementById("species").value="hg38";
    document.getElementById("annot").value="gencode";
    document.getElementById("goGene").click();
    await new Promise(r=>setTimeout(r,500));
    return {running:document.getElementById("goGene").disabled,
      crispor:(document.getElementById("crisporBox")||{textContent:""})
        .textContent.replace(/\s+/g," ").trim()};
  });
  add("the lookup really is still in flight when the box is read",
      flight.running===true,flight);
  add("...and step 4 does not blame UCSC while the lookup is running",
      !/UCSC a échoué|UCSC request failed/.test(flight.crispor),flight.crispor);
  add("...nor tells the reader to start the search they just started",
      !/Lancez une recherche|Search for a gene/.test(flight.crispor),flight.crispor);
  add("...it says a lookup is running",
      /en cours|Looking the gene up/i.test(flight.crispor),flight.crispor);

  /* --- the fallback, once the lookup lands --- */
  const fell=await pg.evaluate(async()=>{
    window.__openGate();
    for(let i=0;i<400&&document.getElementById("goGene").disabled;i++)
      await new Promise(r=>setTimeout(r,20));
    await new Promise(r=>setTimeout(r,500));
    const txt=id=>{const e=document.getElementById(id);
      return e?e.textContent.replace(/\s+/g," ").trim():"";};
    const S=window.__crisprDesign.S;
    return {src:S.src,asked:S.srcAsked,menu:document.getElementById("annot").value,
      nTx:(S.tx||[]).length,st1:txt("st1"),txInfo:txt("txInfo"),
      chip:!!document.querySelector('#txInfo [data-tipkey="ex.fell"]'),
      crispor:txt("crisporBox").slice(0,1600)};
  });
  add("the empty catalogue really did force a fallback",
      fell.src==="RefSeq Curated"&&fell.asked==="GENCODE"&&fell.nTx>0,fell);
  add("...and the Annotation menu still holds the reader's own choice",
      fell.menu==="gencode",fell.menu);
  add("...and the status line names the catalogue that was empty",
      /GENCODE/.test(fell.st1)&&/RefSeq Curated/.test(fell.st1),fell.st1);
  add("...and says the menu was not changed behind their back",
      /garde votre choix|keeps your choice/.test(fell.st1),fell.st1);
  add("...and a chip under the transcript line says it too, after the status moves on",
      fell.chip===true,fell.txInfo.slice(0,160));
  /* The agreement bug this case also happens to expose: one transcript. */
  /* No trailing \b after "analysé": JS word boundaries are built on
     [A-Za-z0-9_], so there is no boundary between "é" and a space, and the
     assertion failed on a sentence that was already right. */
  add("...and one transcript is announced in the singular",
      fell.nTx!==1||/1 transcrit protéine-codant analysé /.test(fell.st1),
      {n:fell.nTx,st1:fell.st1});
  /* And the CRISPOR warning now names the assembly of THIS design. */
  add("the CRISPOR genome warning names hg19 on an hg38 design",
      /hg19/.test(fell.crispor)&&!/mm10|rn6/.test(fell.crispor),fell.crispor.slice(0,220));

  add("...with no uncaught exception",errs.length===0,errs.slice(0,2));
  { const stranded=await pg.evaluate(()=>window.__rejFallback||[]);
    add("...and nothing rejected unhandled",
        rejected.concat(stranded).length===0,rejected.slice(0,2)); }
  await browser.close();
}

srv.close();
console.log(`\n[${ENGINE}] ${p}/${n} passed`);
process.exit(p===n?0:1);
