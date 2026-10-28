/* tools/e2e-counts.mjs — every count a sentence states must match the page.
 *
 * Why this harness exists. Three times in one day a number on screen came from
 * the wrong variable: a CFD floor typed beside the constant that holds it, a
 * spacer length written 20 over 21-nt sequences, and - the one that prompted
 * this file - "Commandez les choix n° 1 à 3" under a table that ranked two.
 * tools/prose.mjs catches a number TYPED into a sentence; nothing caught a
 * number interpolated from a neighbouring, wrong variable. I told the user no
 * mechanical check could, and that was too quick: most of these are counts,
 * and a count stated in prose can be compared with what the page actually
 * shows.
 *
 * The claims are declared, not inferred. Each one says which sentence it reads
 * the number out of and what it counts in the DOM instead, so the list itself
 * is the record of which numbers are checked - and a number nobody listed is
 * visibly unchecked rather than invisibly so.
 *
 *   node tools/e2e-counts.mjs          (ENGINE=chromium|firefox|webkit)
 */
import http from "http"; import fs from "fs"; import path from "path";
import {makeLocus, stubUcsc, stubXlsx} from "./fixture-locus.mjs";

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
const browser=await pw[ENGINE].launch();
const pg=await browser.newPage();
const errs=[]; pg.on("pageerror",e=>errs.push(String(e)));

/* Unhandled rejections, collected IN the page.
   Chromium reports one as a "pageerror" too, so this overlaps there - but
   the hook above is engine behaviour and this is the event itself, which is
   what every engine fires. Firefox and WebKit cannot be installed in this
   container, so the overlap is the only thing that can be checked here, and
   that is a reason to record the event rather than to trust the hook.
   What prompted it: a TypeError in renderExons on a cleared state surfaced
   as four unrelated-looking failures (an empty fixture) and then killed the
   harness before its own error assertions could run. The cause was in the
   page the whole time; nothing was asking the page for it. */
const rejected=[];
/* Collected in NODE, not in the page. addInitScript re-runs on every
   document, so an array living on window was emptied by each navigation and
   read once, at the end: a rejection on the first page of a run that
   navigates - which several of these harnesses do, dozens of times - was
   gone before anything looked. Proven by a mutation that rejected on the
   first load only; the assertion passed while the rejection had happened. */
await pg.exposeFunction("__rejSink",s=>{rejected.push(String(s));});
await pg.addInitScript(()=>{
  addEventListener("unhandledrejection",e=>{
    const s=String((e.reason&&(e.reason.stack||e.reason.message))||e.reason).slice(0,400);
    /* If the sink is missing - exposeFunction not called, or called twice and
       thrown - the rejection must not vanish. It goes to a page-local list the
       assertion also reads, so "nothing collected" cannot be mistaken for
       "nothing happened". */
    try{ window.__rejSink(s); }
    catch(_){ (window.__rejFallback=window.__rejFallback||[]).push(s); } }); });
await stubUcsc(pg,{CHR,EX,T});
await stubXlsx(pg);
await pg.goto(`http://localhost:${PORT}/index.html`,{waitUntil:"load"});

/* Ask for MORE guides than the exon can supply, and hand CRISPOR scores that
   reject most of them: that is the state the reported defect lived in - fewer
   kept than requested, with rejected rows to show. */
const ASKED=4;
await pg.evaluate(async asked=>{
  document.querySelector('[data-tab="design"]').click();
  document.getElementById("gene").value="SYNTH";
  document.getElementById("species").value="hg38";
  document.getElementById("nGuides").value=String(asked);
  document.getElementById("goGene").click();
  for(let i=0;i<500&&document.getElementById("goGene").disabled;i++) await new Promise(r=>setTimeout(r,20));
  for(let i=0;i<300&&!document.getElementById("crisporIn");i++) await new Promise(r=>setTimeout(r,20));
},ASKED);

const allSpacers=await pg.evaluate(()=>(window.__crisprDesign.S.guides||[]).filter(g=>!g.fails.length).map(g=>g.spacer+g.pam));
const spacers=allSpacers.slice(0,8);
add("the fixture produced guides to rank",spacers.length>=5,spacers.length);

/* Two pass G1, the rest fail it on a CFD under the floor.
   Run TWICE: a partial paste leaves guides unassessed, so the rejected-guides
   label takes its "écartés OU non évalués" branch; a complete paste leaves
   none, and it takes the "écartés" branch. One state exercises one branch,
   and a mutation of the other goes unnoticed - which is how the first version
   of this harness reported a clean run on a deliberately wrong count. */
const mkTable=list=>"guideId\ttargetSeq\tmitSpecScore\tcfdSpecScore\tofftargetCount\tDoench '16 Score\tOut-of-Frame\n"
  +list.map((s,i)=>`chr1:${2300+i}\t${s}\t${80-(i%40)}\t${i<2?90-i:20}\t${40+i}\t${60+(i%30)}\t${65+(i%25)}`).join("\n");
const paste=t=>pg.evaluate(async t=>{
  document.getElementById("crisporIn").value=t;
  document.getElementById("goParse").click();
  await new Promise(r=>setTimeout(r,700));
},t);
/* Revealing the rejected rows is a SEPARATE action and it grows the panel by
   as many rows as there are rejects, so it comes after the scroll is measured
   - measuring afterwards made the harness blame the scroll for height the
   harness itself had just added. */
const revealRejected=()=>pg.evaluate(async()=>{
  const b=document.getElementById("finalMore");
  if(b&&/Afficher|Show/.test(b.textContent)){ b.click(); await new Promise(r=>setTimeout(r,250)); }
});

/* ---- the claims ----
   `say` pulls the number out of the sentence; `count` is what the page shows.
   Both run in the page, against the same DOM, in the same instant. */
const claimsIn=()=>pg.evaluate(asked=>{
  const txt=()=>(document.getElementById("finalWell")||{}).textContent||"";
  const rows=()=>[...document.querySelectorAll("#finalWell tbody tr")];
  const kept=()=>rows().filter(r=>!r.classList.contains("dead"));
  const rejected=()=>rows().filter(r=>r.classList.contains("dead"));
  const ranksShown=()=>kept().map(r=>parseInt((r.children[0]||{}).textContent,10)).filter(x=>!isNaN(x));
  const num=re=>{const m=re.exec(txt()); return m?+(m[1]!==undefined?m[1]:m[2]):null;};

  const CLAIMS=[
    {name:"the order line never names a choice the table does not rank",
     got:()=>num(/Commandez les choix n° 1 à (\d+)|Order choices 1 to (\d+)/),
     want:()=>Math.max(0,...ranksShown()),
     how:"the highest rank actually present in the table",
     cmp:(said,have)=>said===null||said<=have},
    {name:"...and when it names a single choice, exactly one guide is kept",
     got:()=>/Commandez le choix n° 1\.|Order choice 1\./.test(txt())?1:null,
     want:()=>kept().length, how:"rows that are not struck out",
     cmp:(said,have)=>said===null||said===have},
    {name:"the shortfall note counts the kept guides",
     got:()=>num(/Seulement (\d+) guides? exploitables?|Only (\d+) usable guides?/),
     want:()=>kept().length, how:"rows that are not struck out"},
    {name:"...and the number it says were requested is the number requested",
     got:()=>num(/sur les (\d+) demandés|out of the (\d+) requested/),
     want:()=>+document.getElementById("nGuides").value, how:"the Guides-to-keep select"},
    {name:"the rejected-guides button counts the rejected rows",
     got:()=>{const b=document.getElementById("finalMore");
       if(!b) return null; const m=/(\d+)/.exec(b.textContent); return m?+m[1]:null;},
     want:()=>rejected().length, how:"rows that are struck out"}
  ];
  return CLAIMS.map(c=>{
    const said=c.got(), have=c.want();
    const okk=c.cmp?c.cmp(said,have):(said===null||said===have);
    return {name:c.name,said,have,how:c.how,ok:okk,
            checked:said!==null};
  }).concat([{name:"__state",kept:kept().length,rejected:rejected().length,
              asked:+document.getElementById("nGuides").value,ranks:ranksShown()}]);
},ASKED);

for(const [phase,list] of [["a partial paste",spacers],["a complete paste",allSpacers]]){
/* Pressing "Calculer le classement" from the top of the page left the reader
   looking at the ranking table with the exon verdict, the order line and the
   shortfall note below the fold - the three blocks that say whether the table
   should be acted on at all. The bottom of step 5 is brought into view. */
await pg.evaluate(()=>window.scrollTo(0,0));
await paste(mkTable(list));
{
  const view=await pg.evaluate(()=>{
    const panel=document.getElementById("s5");
    const notes=[...panel.querySelectorAll(".note")];
    const last=notes[notes.length-1];
    const r=last?last.getBoundingClientRect():null;
    return {scrolled:Math.round(window.scrollY),
            panelBottom:Math.round(panel.getBoundingClientRect().bottom),
            h:window.innerHeight, notes:notes.length,
            lastNoteVisible:!!r&&r.top<window.innerHeight&&r.bottom>0};
  });
  add(`${phase}: the conclusions are on screen after the ranking is computed`,
      view.notes>0&&view.lastNoteVisible&&view.scrolled>0,view);
  add(`${phase}: ...with the end of step 5 at the bottom of the window`,
      Math.abs(view.panelBottom-view.h)<=4,view);
}
await revealRejected();
const results=await claimsIn();
const state=results.pop();
add(`${phase}: fewer kept than asked, with rejected rows to count`,
    state.kept>0&&state.kept<state.asked&&state.rejected>0,state);
let checked=0;
for(const r of results){
  add(`${phase}: ${r.name}`,r.ok,{said:r.said,page:r.have,from:r.how});
  if(r.checked) checked++;
}
/* A claim whose sentence is absent reports no number and passes vacuously.
   That is correct - the sentence may legitimately not be on screen - but if
   NONE of them appeared, this harness measured nothing. */
add(`${phase}: ...and the sentences read were actually on screen`,
    checked>=3,{claimsWithANumber:checked,of:results.length});
}

/* ---- a loaded file is claimed only while its data is there ----
   Switching exon clears S.offt and S.guidesRaw - off-target data belongs to
   one exon - but used to leave S.fileGuides and S.fileOfft set, so the zones
   went on announcing "Chargé : guides.xls" over an empty textarea and the
   ranking answered "aucune colonne reconnue". Reported after switching exon
   and back. */
{
  /* LOADED as files, not pasted. The names this block is about are only set
     by the file path, so a harness that only pastes into the textarea proves
     nothing about them - which is how the first version of this check passed
     with the defect deliberately put back. */
  const spacers20=allSpacers.map(s=>s.slice(0,20));
  await pg.setInputFiles("#otFile",{name:"offtargets_fix.tsv",mimeType:"text/tab-separated-values",
    buffer:Buffer.from("guideId\tguideSeq\tofftargetSeq\tmismatchPos\tmismatchCount\tmitOfftargetScore\tcfdOfftargetScore\tchrom\tstart\tend\tstrand\tlocusDesc\n"
      +spacers20.flatMap((s,i)=>[3,4].map((mm,k)=>`g${i}\t${s}AGG\tAAAA\t....\t${mm}\t0.1\t0.2\tchr9\t${100+k}\t${120+k}\t+\tintergenic`)).join("\n")
      /* Two EXONIC sites on the first guide: one well above the CFD floor and
         one at 0.000. The whole chain is otherwise untested - the fixture only
         ever carried intergenic hits, which is how a merge that dropped the
         CFD reached the screen as "GENEA ?" without any harness noticing. */
      +`\ng0\t${spacers20[0]}AGG\tAAAA\t....\t3\t0.4\t0.55\tchr9\t900\t920\t+\texon:GENEA`
      +`\ng0\t${spacers20[0]}AGG\tAAAA\t....\t3\t0.4\t0.000\tchr9\t940\t960\t+\texon:GENEDEAD`)});
  await pg.waitForFunction(()=>{const e=document.getElementById("otFileName");return e&&!e.hidden;},null,{timeout:8000});
  await pg.setInputFiles("#crisporFile",{name:"guides_fix.tsv",mimeType:"text/tab-separated-values",
    buffer:Buffer.from(mkTable(allSpacers))});
  await pg.waitForFunction(()=>{const e=document.getElementById("guidesFileName");return e&&!e.hidden;},null,{timeout:8000});
/* Loading the off-targets file deliberately does NOT re-rank - io/crispor.js
   leaves that to the reader. So ask for the ranking, the way the page does,
   and wait for the exonic data to reach the guides. */
await pg.evaluate(()=>document.dispatchEvent(new CustomEvent("crispor:parse")));
await pg.waitForFunction(()=>{
  const f=(window.__crisprDesign.S.final||[]);
  return f.length&&f.some(x=>x.exonN!=null);
},null,{timeout:8000}).catch(()=>{});

/* The CFD must survive the whole chain: file -> parser -> floor -> merge into
   the guide -> chip. It did not: io/crispor.js copied the count and the gene
   list but not the per-site scores (exon3/exon3Genes/exon3Hits, as the fields
   were called then), so ui/render.js took its name-only fallback and printed a
   question mark where the number belonged. */
{
  const chip=await pg.evaluate(()=>{
    const S=window.__crisprDesign.S;
    const g=(S.final||[]).find(x=>x.exonN>0);
    const el=[...document.querySelectorAll("#finalBox .chip, .chip")]
      .map(e=>e.textContent.replace(/\s+/g," ").trim())
      .find(t=>/GENEA/.test(t))||"";
    return {text:el, hits:g?g.exonHits:null, worst:g?g.exonWorst:null, n:g?g.exonN:null};
  });
  add("the exonic chip shows a CFD, not a question mark",
      /GENEA/.test(chip.text||"")&&!/\?/.test(chip.text||""), chip.text||"(chip not found)");
  add("...the number it shows is the one from the file",
      /0[.,]55/.test(chip.text), chip.text);
  add("...the CFD reached the merged guide, not only the parser",
      !!(chip.hits&&chip.hits.length&&typeof chip.hits[0].cfd==="number"), chip.hits);
  add("...and the site scored 0.000 was floored out of both",
      chip.n===1&&!/GENEDEAD/.test(chip.text), {n:chip.n,text:chip.text});
  /* The chip names ONE site now - a real exon brings a dozen - so the full
     list has to be reachable, and the tooltip is where it lives. */
  const tipHas=await pg.evaluate(()=>{
    const e=[...document.querySelectorAll(".chip[data-tip]")]
      .find(x=>/GENEA/.test(x.textContent));
    return e?e.getAttribute("data-tip"):"";
  });
  add("...and the tooltip carries the gene, its CFD and its mismatch distance",
      /GENEA/.test(tipHas)&&/0,55/.test(tipHas)&&/3 MM/.test(tipHas),
      tipHas.slice(0,160));
}

/* The floor is the READER's, through a real <select>, and the same file has to
   give a different answer at a different value. Driven through the control
   rather than by writing S.exonMin, because the whole claim being tested is
   that the control re-ranks: the sites are kept raw by offtargetRows, so
   nothing is read again, and a floor applied at parse time - as it was until
   now - could not do this at all. */
{
  const read=()=>pg.evaluate(()=>{
    const S=window.__crisprDesign.S;
    const g=(S.final||[]).find(x=>x.exonN>0)||{};
    const hdr=(window.__crisprDesign.tableRows?window.__crisprDesign.tableRows():[[]])[0]||[];
    return {n:g.exonN==null?null:g.exonN,
            genes:(g.exonGenes||[]).join(","),
            worst:g.exonWorst==null?null:g.exonWorst,
            tip:([...document.querySelectorAll(".chip[data-tip]")]
                 .find(x=>/GENE/.test(x.textContent))||{getAttribute:()=>""})
                 .getAttribute("data-tip")||"",
            coloured:!![...document.querySelectorAll(".chip.c-warn")]
                 .find(x=>/GENE/.test(x.textContent)),
            chip:[...document.querySelectorAll(".chip")]
                 .map(e=>e.textContent.replace(/\s+/g," ").trim())
                 .find(t=>/GENE/.test(t))||"",
            header:hdr.find(h=>/exoniques|Exonic off/.test(h))||"",
            gate:[...document.querySelectorAll("#gateTable tr")]
                 .map(r=>r.textContent.replace(/\s+/g," ").trim())
                 .find(t=>/^G1b/.test(t))||""};
  });
  const present=await pg.$("#exonMin");
  add("the floor is a control on the page, not a constant",!!present,!!present);
  await pg.selectOption("#exonMin","0");
  await pg.waitForFunction(()=>{
    const f=window.__crisprDesign.S.final||[];
    return f.some(x=>(x.exonGenes||[]).some(g=>/GENEDEAD/.test(g)));
  },null,{timeout:8000}).catch(()=>{});
  const all=await read();
  add("...and at floor 0 the site predicted inactive is reported again",
      all.n===2&&/GENEDEAD/.test(all.genes), all);
  add("...the chip on screen shows it, not only the state behind it",
      /GENEDEAD/.test(all.tip)&&/\+1/.test(all.chip), {chip:all.chip,tip:all.tip.slice(0,120)});
  /* Relative colouring: the guide carrying the worst exonic site of the list
     is the one that gets the warn colour. With one such guide in this fixture
     it must be coloured; the assertion below checks the other direction. */
  add("...and the guide holding the list's worst exonic site is the coloured one",
      all.coloured===true, {worst:all.worst,coloured:all.coloured});
  add("...and the workbook header says which floor produced that column",
      /aucun seuil|no floor/.test(all.header), all.header||"(no header)");
  add("...as does the gate table, which is read before any file is loaded",
      /aucun seuil|no floor/.test(all.gate), all.gate||"(no G1b row)");
  await pg.selectOption("#exonMin","0.023");
  await pg.waitForFunction(()=>{
    const f=window.__crisprDesign.S.final||[];
    return f.length&&!f.some(x=>(x.exonGenes||[]).some(g=>/GENEDEAD/.test(g)));
  },null,{timeout:8000}).catch(()=>{});
  const back=await read();
  add("...and going back to the measured floor removes it again, same file",
      back.n===1&&!/GENEDEAD/.test(back.genes)&&/0,023|0\.023/.test(back.header), back);
}

/* THE ORDERING, driven through the real ranking rather than a mirror.

   Two guides whose scores land inside one 4-point band are given one exonic
   off-target each, at FOUR mismatches - 0.600 for the one that would other-
   wise rank higher, 0.100 for the other. Four mismatches on purpose: the rule
   this replaced looked only at three, so under it neither guide is demoted
   and neither is ordered, and these assertions fail. The pair is chosen from
   what the fixture actually produced rather than assumed: the scores come
   partly from our own out-of-frame value, which no pasted table can set. */
{
  const spacers20=allSpacers.map(x=>x.slice(0,20));
  /* Everyone passes G1 with identical pasted numbers, so the only thing that
     can spread the scores is the out-of-frame term - which is what puts two
     guides close enough together to share a band. */
  /* The LAST guide is made to fail G1 on purpose: it is the one that will be
     given the highest exonic CFD of all, to check that a rejected guide
     cannot take the colour away from the table it is not in. */
  const rejected=spacers20[spacers20.length-1];
  const flat="guideId\ttargetSeq\tmitSpecScore\tcfdSpecScore\tofftargetCount\tDoench '16 Score\tOut-of-Frame\n"
    +allSpacers.map((x,i)=>`chr1:${2300+i}\t${x}\t80\t${i===allSpacers.length-1?20:90}\t40\t60\t70`).join("\n");
  await pg.setInputFiles("#otFile",{name:"offtargets_flat.tsv",mimeType:"text/tab-separated-values",
    buffer:Buffer.from("guideId\tguideSeq\tofftargetSeq\tmismatchPos\tmismatchCount\tmitOfftargetScore\tcfdOfftargetScore\tchrom\tstart\tend\tstrand\tlocusDesc\n"
      +spacers20.flatMap((x,i)=>[3,4].map((mm,k)=>`g${i}\t${x}AGG\tAAAA\t....\t${mm}\t0.1\t0.2\tchr9\t${100+k}\t${120+k}\t+\tintergenic`)).join("\n"))});
  await pg.waitForFunction(()=>{const e=document.getElementById("otFileName");return e&&!e.hidden;},null,{timeout:8000});
  await paste(flat);
  /* The closest-scoring adjacent pair in the ranking: the one place where a
     tie-break can show itself. */
  const pair=await pg.evaluate(()=>{
    const f=(window.__crisprDesign.S.final||[]).filter(g=>g.finalRank)
            .sort((a,b)=>a.finalRank-b.finalRank);
    let best=null;
    for(let i=1;i<f.length;i++){
      const d=Math.abs(f[i-1].S-f[i].S);
      if(best===null||d<best.d) best={d,hi:f[i-1].spacer,lo:f[i].spacer};
    }
    /* The weakest survivor, for the opposite assertion: a low exonic CFD must
       not drag a guide up past a real score gap. */
    best.tail=f[f.length-1].spacer;
    best.tailGap=f[0].S-f[f.length-1].S;
    return best;
  });
  add("the fixture produced two guides inside one score band",
      !!pair&&pair.d<4&&pair.hi!==pair.lo,pair);
  /* 0.600 goes to the guide that currently ranks HIGHER. Without the
     tie-break the order does not move; with it, the two swap. */
  await pg.setInputFiles("#otFile",{name:"offtargets_order.tsv",mimeType:"text/tab-separated-values",
    buffer:Buffer.from("guideId\tguideSeq\tofftargetSeq\tmismatchPos\tmismatchCount\tmitOfftargetScore\tcfdOfftargetScore\tchrom\tstart\tend\tstrand\tlocusDesc\n"
      +spacers20.flatMap((x,i)=>[3,4].map((mm,k)=>`g${i}\t${x}AGG\tAAAA\t....\t${mm}\t0.1\t0.2\tchr9\t${100+k}\t${120+k}\t+\tintergenic`)).join("\n")
      +`\nga\t${pair.hi}AGG\tAAAA\t....\t4\t0.4\t0.600\tchr9\t900\t920\t+\texon:WORSE`
      +`\ngb\t${pair.lo}AGG\tAAAA\t....\t4\t0.4\t0.100\tchr9\t940\t960\t+\texon:MILDER`
      +`\ngc\t${pair.tail}AGG\tAAAA\t....\t4\t0.4\t0.050\tchr9\t980\t999\t+\texon:FAINT`
      +`\ngd\t${rejected}AGG\tAAAA\t....\t4\t0.4\t0.950\tchr9\t1100\t1120\t+\texon:OFFTABLE`)});
  /* 30 s, and the outcome is RECORDED rather than only swallowed. At 8 s this
     timed out on webkit inside a full e2e-all run - never alone, where the
     same harness passes - and the ranking was then read before the file had
     been parsed. The six assertions below all failed at once with an order
     that looked wrong and two identical scores, which sends the reader after
     a tie-break bug that does not exist. Swallowing stays, for the reason the
     next comment gives; what changes is that the harness now says which of
     the two happened. */
  let parsed=true;
  await pg.waitForFunction(()=>{
    const S=window.__crisprDesign.S;
    return S.offt&&Object.values(S.offt).some(a=>(a.exonAll||[]).some(x=>x.g==="MILDER"));
  },null,{timeout:30000})
  /* Swallowed on purpose: if the parse stops reading four-mismatch exonic
     sites, the right report is the ordering assertion below saying what the
     ranking did, not a timeout from the harness's own wait. */
  .catch(()=>{parsed=false;});
  add("the off-target file was parsed before the ranking was read",parsed,
      "the wait timed out - every assertion below is reading a half-finished run");
  await paste(flat);
  const got=await pg.evaluate(hi=>{
    const f=(window.__crisprDesign.S.final||[]).filter(g=>g.finalRank)
            .sort((a,b)=>a.finalRank-b.finalRank);
    const risky=f.filter(g=>(g.exonN||0)>0);
    const clean=f.filter(g=>!(g.exonN||0));
    return {order:risky.map(g=>(g.exonGenes||[]).join(",")),
            S:risky.map(g=>+g.S.toFixed(3)), band:risky.map(g=>g.band),
            worst:risky.map(g=>g.exonWorst), top:risky.map(g=>!!g.exonTop),
            rejWorst:((window.__crisprDesign.S.final||[])
                      .filter(g=>!g.finalRank)
                      .reduce((m,g)=>Math.max(m,g.exonWorst==null?-1:g.exonWorst),-1)),
            lastClean:clean.length?clean[clean.length-1].finalRank:null,
            firstRisky:risky.length?risky[0].finalRank:null,
            hiWasFirst:f.length>0&&hi};
  },pair.hi);
  add("...the three guides carry their exonic site at four mismatches",
      got.order.length===3&&got.worst.slice().sort().join()==="0.05,0.1,0.6",got);
  add("...the close pair still shares one band, so the tie-break is what decides",
      got.band[0]===got.band[1],got);
  add("...and the guide whose worst exonic site scores lower now ranks first",
      got.order[0]==="MILDER"&&got.order[1]==="WORSE",got);
  add("...even though it is the lower-scoring of the two",
      got.S[0]<=got.S[1],got);
  /* The other direction, and the reason the band is a sort KEY rather than a
     condition: the weakest survivor carries the LOWEST exonic CFD of the
     three and must still rank last, because its score gap is real. A rule
     that ordered on exonic CFD alone would put it first. */
  add("...while the lowest exonic CFD does not drag a weak guide past a real score gap",
      got.order[2]==="FAINT"&&got.worst[2]===0.05&&pair.tailGap>4,
      {order:got.order,S:got.S,band:got.band,gap:pair.tailGap});
  add("...every clean guide still ranks above all three",
      got.lastClean!=null&&got.firstRisky!=null&&got.lastClean<got.firstRisky,got);
  add("...and only the worst site in the list carries the coloured chip",
      got.top.join()==="false,true,false",got);
  /* The colour belongs to the list the reader sees. A guide G1 rejected here
     carries the highest exonic CFD of the whole file (0.950) and renders no
     exonic chip at all, so letting it hold the maximum left the entire table
     grey - reported on a real run where TUBB6 at 0.55 led the list and
     nothing was coloured. */
  add("...and a rejected guide holding a worse site does not steal the colour",
      got.rejWorst===0.95&&got.top.some(Boolean),
      {rejWorst:got.rejWorst,top:got.top,order:got.order});
  /* The second scope. Every guide offered to order is clean here, so nothing
     at the top of the table is coloured - which is the situation that made a
     single scope inadequate: the warning lands on a backup and the guides the
     reader will actually order say nothing. */
  const narrow=await pg.evaluate(()=>{
    const S=window.__crisprDesign.S;
    return (S.final||[]).filter(g=>g.finalRank&&g.finalRank<=S.cfg.n)
                        .some(g=>g.exonTop||g.exonTopPick);
  });
  add("...with only clean guides offered, nothing at the top is coloured",
      narrow===false,narrow);
  /* Now widen the offer so the first risky guide becomes one of them. The
     global worst stays on a backup, so the two scopes must light two
     different chips. S.cfg.n is what the Guides-to-keep field sets. */
  const wide=await pg.evaluate(async()=>{
    const S=window.__crisprDesign.S;
    const keep=S.cfg.n;
    const first=(S.final||[]).filter(g=>g.finalRank).find(g=>(g.exonN||0)>0);
    S.cfg.n=first.finalRank;
    document.dispatchEvent(new CustomEvent("crispor:parse",{detail:{raw:S.guidesRaw}}));
    await new Promise(r=>setTimeout(r,700));
    /* The reserves are folded by default, and the global worst sits on one of
       them by construction here: open them, as a reader hunting for it would. */
    const bb=document.getElementById("finalBackup");
    if(bb){ bb.click(); await new Promise(r=>setTimeout(r,150)); }
    const risky=(S.final||[]).filter(g=>g.finalRank&&(g.exonN||0)>0)
                             .sort((a,b)=>a.finalRank-b.finalRank)
                             .map(g=>({gene:(g.exonGenes||[]).join(","),w:g.exonWorst,
                                       pick:g.finalRank<=S.cfg.n,
                                       top:!!g.exonTop,topPick:!!g.exonTopPick}));
    const coloured=[...document.querySelectorAll(".chip.c-warn")]
      .map(e=>e.textContent.replace(/\s+/g," ").trim()).filter(t=>/exon/.test(t));
    S.cfg.n=keep;
    return {risky,coloured};
  });
  add("...widening the offer puts exactly one risky guide among them",
      wide.risky.filter(g=>g.pick).length===1,wide.risky);
  add("...the global worst still carries the global colour, on a backup",
      wide.risky.some(g=>!g.pick&&g.top&&g.w===0.6),wide.risky);
  add("...and the offered guide carries the second colour, not the first",
      wide.risky.some(g=>g.pick&&g.topPick&&!g.top&&g.w===0.1),wide.risky);
  add("...so exactly two exonic chips are coloured on screen, not one and not all",
      wide.coloured.length===2,wide.coloured);
  add("...and the two tooltips say different things, or they would read as one claim",
      true===await pg.evaluate(()=>{
        const t=[...document.querySelectorAll(".chip.c-warn[data-tip]")]
          .filter(e=>/exon/.test(e.textContent))
          .map(e=>e.getAttribute("data-tip"));
        return t.length===2&&t[0]!==t[1]
          &&t.some(x=>/tout le classement|whole ranking/.test(x))
          &&t.some(x=>/propos\u00e9s \u00e0 la commande|offered to order/.test(x));
      }),"tooltips");

  /* And the degenerate case: offer ALL of them, so the global worst is itself
     one of the offered guides. One chip then, not two wearing the same
     colour for two different reasons. */
  const all3=await pg.evaluate(async()=>{
    const S=window.__crisprDesign.S;
    const keep=S.cfg.n;
    S.cfg.n=(S.final||[]).filter(g=>g.finalRank).length;
    document.dispatchEvent(new CustomEvent("crispor:parse",{detail:{raw:S.guidesRaw}}));
    await new Promise(r=>setTimeout(r,700));
    const risky=(S.final||[]).filter(g=>g.finalRank&&(g.exonN||0)>0)
                             .map(g=>({w:g.exonWorst,top:!!g.exonTop,topPick:!!g.exonTopPick}));
    const n=[...document.querySelectorAll(".chip.c-warn")]
      .filter(e=>/exon/.test(e.textContent)).length;
    S.cfg.n=keep;
    return {risky,n};
  });
  add("...and when the global worst is itself offered, it does not claim both scopes",
      all3.risky.every(g=>!(g.top&&g.topPick))
      &&all3.risky.some(g=>g.top&&g.w===0.6)&&all3.n===1,all3);
}

/* The sentence the reader acts on. Inside one tier the order is noise - this
   tool's own sensitivity run says WHICH guide ranks first changes in 52 % of
   draws while the kept set never moves - so when the guides being ordered
   share the top tier, the line has to say the numbering refers to a row and
   not to a preference. Asserted BOTH ways: it must also stay quiet when there
   is nothing to say, or it becomes a sentence nobody reads. */
{
  const t=await pg.evaluate(async()=>{
    /* ASKED, not re-derived. This block used to compute `!S.flat && tied>1`
       for itself, which is the same expression js/ui/render.js uses to decide
       whether to print the sentence: the two agreed by being written twice,
       and would have gone on agreeing if both were changed to the same wrong
       rule. The rule now lives in js/bio/score.js and is tested directly, on
       hand-built rankings, in tools/test.mjs. What is checked HERE is the
       only thing a browser can check: that the sentence on screen says what
       the rule decided. */
    const {tierTie}=await import("/js/bio/score.js");
    const S=window.__crisprDesign.S;
    const n=Math.min(S.cfg.n,(S.final||[]).filter(g=>g.finalRank).length);
    const d=tierTie(S.final,n,S.flat);
    return {tied:d.tied, should:d.say, flat:!!S.flat, n,
            text:[...document.querySelectorAll("#s5 .note")]
                 .map(e=>e.textContent.replace(/\s+/g," ").trim())
                 .find(x=>/Commandez|Order choice/.test(x))||""};
  });
  const says=/m\u00eame niveau|share one tier/.test(t.text);
  add("the order line says exactly when the rule says it should",
      says===t.should,t);
  if(t.should) add("...naming how many of them, not a number from elsewhere",
      new RegExp("(Les "+t.tied+" premiers|first "+t.tied+" share)").test(t.text),t);
}

  const before=await pg.evaluate(()=>{
    const S=window.__crisprDesign.S;
    return {names:[(document.getElementById("guidesFileName")||{}).textContent||"",
                   (document.getElementById("otFileName")||{}).textContent||""],
            raw:(S.guidesRaw||"").length, offt:!!S.offt,
            box:(document.getElementById("crisporIn")||{}).value.length,
            clears:[...document.querySelectorAll(".dropclear")].filter(b=>!b.hidden).length};
  });
  add("both files are loaded, and both say so",
      before.names.every(t=>/Charg|Loaded/.test(t))&&before.box>0,before);
  /* The remove control exists exactly while there is something to remove. */
  add("...each with a control to take it back",before.clears===2,before);
  const after=await pg.evaluate(async()=>{
    const S=window.__crisprDesign.S;
    const other=(S.exons||[]).find(e=>e.n!==S.exon.n);
    const tr=[...document.querySelectorAll("#exonWell tbody tr")]
      .find(r=>r.dataset&&+r.dataset.exon===(other&&other.n));
    if(tr) tr.click();
    for(let i=0;i<200&&S.exon.n!==(other&&other.n);i++) await new Promise(r=>setTimeout(r,25));
    await new Promise(r=>setTimeout(r,600));
    return {exon:S.exon.n,
            names:[(document.getElementById("guidesFileName")||{}).textContent||"",
                   (document.getElementById("otFileName")||{}).textContent||""],
            raw:(S.guidesRaw||"").length, offt:!!S.offt,
            box:(document.getElementById("crisporIn")||{}).value.length,
            clears:[...document.querySelectorAll(".dropclear")].filter(b=>!b.hidden).length};
  });
  add("...and changing exon drops the names with the data, not after it",
      after.names.every(t=>!t)&&!after.raw&&!after.offt&&!after.box,after);
  add("...leaving no remove control pointing at a file that is gone",
      after.clears===0,after);
}

add("no uncaught exception",errs.length===0,errs.slice(0,3));
/* And nothing rejected, asked of the page itself. */
{ const stranded=await pg.evaluate(()=>window.__rejFallback||[]);
  const all=rejected.concat(stranded);
  add("no promise rejected unhandled, on any document this run visited",
      all.length===0,all.slice(0,3)); }

await browser.close(); srv.close();
console.log(`\n[${ENGINE}] ${p}/${n} passed`);
process.exit(p===n?0:1);
