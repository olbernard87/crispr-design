/* Step 4, driven as a user drives it: the two CRISPOR files, and the file that
 * is not one.
 *
 * Why this file exists: crispr-design's own Excel export was named
 * <GENE>_guides_<genome>.xlsx while this step asks for "the Guides file" from
 * CRISPOR. Olivier dropped HMMR_guides_hg38.xlsx - our own result - into the
 * drop zone, and the ranking answered "no column recognised", which is true
 * and tells him nothing. Both halves are tested here: our export is refused by
 * name of what it is, and a genuine CRISPOR table still ranks.
 *
 * Run:  node tools/e2e-crispor.mjs        (ENGINE=chromium|firefox|webkit)
 */
import http from "http"; import fs from "fs"; import path from "path";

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

let rng=20261015;
const rnd=()=>((rng=(rng*1103515245+12345)&0x7fffffff)/0x7fffffff);
const CHR=Array.from({length:6000},()=>"ACGT"[Math.floor(rnd()*4)]).join("");
const EX=[[1000,1300],[2200,2600],[4000,4400]];
const T={chrom:"chr1",chromStart:EX[0][0],chromEnd:EX[2][1],
  thickStart:EX[0][0]+50,thickEnd:EX[2][1]-50,
  strand:"+",name:"synth.1",geneName:"SYNTH",transcriptType:"protein_coding",
  blockCount:EX.length,
  chromStarts:EX.map(e=>e[0]-EX[0][0]).join(",")+",",
  blockSizes:EX.map(e=>e[1]-e[0]).join(",")+",",tag:"MANE_Select"};

const browser=await pw[ENGINE].launch();
const pg=await browser.newPage();
const errs=[]; pg.on("pageerror",e=>errs.push(String(e)));
await pg.addInitScript(({CHR,T,lo,hi})=>{
  window.fetch=async(url)=>{
    const u=new URL(String(url),location.origin), q=u.searchParams, body={};
    if(u.pathname==="/search") body.positionMatches=[{matches:[{posName:q.get("search"),position:`chr1:${lo+1}-${hi}`}]}];
    else if(u.pathname==="/getData/track") body[q.get("track")]= q.get("track")==="knownGene"?[T]:[];
    else if(u.pathname==="/getData/sequence") body.dna=CHR.slice(+q.get("start"),+q.get("end"));
    else return {ok:false,status:404,json:async()=>({})};
    return {ok:true,status:200,json:async()=>body};
  };
},{CHR,T,lo:EX[0][0],hi:EX[2][1]});
/* index.html pulls SheetJS from a CDN; offline that request fails and the page
   has no XLSX at all, which is not how it behaves on a real machine. The request
   is answered locally with a stand-in that replaces window.XLSX the way the real
   script tag does, and the recorder wraps whatever the page ended up with. */
await pg.route(/cdnjs\.cloudflare\.com.*xlsx/i,route=>route.fulfill({
  status:200, contentType:"text/javascript",
  body:`window.XLSX={utils:{book_new:()=>({SheetNames:[],Sheets:{}}),
    aoa_to_sheet:a=>({__aoa:a}),
    book_append_sheet:(wb,ws,n)=>{wb.SheetNames.push(n);wb.Sheets[n]=ws;},
    sheet_to_csv:()=>""},read:()=>({SheetNames:[],Sheets:{}}),
    writeFile:()=>{}};`
}));
await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});
await pg.evaluate(()=>{
  window.__written=[];
  if(typeof window.XLSX==="undefined") window.XLSX={utils:{
    book_new:()=>({SheetNames:[],Sheets:{}}),aoa_to_sheet:a=>({__aoa:a}),
    book_append_sheet:(wb,ws,n)=>{wb.SheetNames.push(n);wb.Sheets[n]=ws;},sheet_to_csv:()=>""}};
  window.XLSX.writeFile=(wb,file)=>{ window.__written.push({file,sheets:wb.SheetNames.slice(),
    first:wb.SheetNames.map(n=>{const w=wb.Sheets[n];return w&&w.__aoa?w.__aoa[0]:null;})}); };
});

await pg.evaluate(async()=>{
  document.querySelector('[data-tab="design"]').click();
  document.getElementById("gene").value="SYNTH";
  document.getElementById("species").value="hg38";
  document.getElementById("goGene").click();
  for(let i=0;i<500&&document.getElementById("goGene").disabled;i++) await new Promise(r=>setTimeout(r,20));
  for(let i=0;i<300&&!document.getElementById("crisporIn");i++) await new Promise(r=>setTimeout(r,20));
});
const spacers=await pg.evaluate(()=>(window.__crisprDesign.S.guides||[]).filter(g=>!g.fails.length).slice(0,8).map(g=>g.spacer+g.pam));
add("the fixture produced guides to rank",spacers.length>=4,spacers.length);

/* The exact header crispr-design writes, French and English (io/export.js
   tableRows). Both must be refused: the user's language decides which one is
   sitting in his Downloads folder. */
const OURS=(fr)=>(fr
  ?"Rang\tVerdict\tScore S\tGène\tEspèce\tGénome\tExon\tTranscrits ciblés\tLongueur exon\t% CDS\tBrin\tChrom\tCoupure (1-based)\tSpacer 20 nt À COMMANDER\tPAM NGG — NE PAS COMMANDER\tGC %\tDoench RS2\tCFD spec\tMIT spec\tOut-of-frame\tOff-targets 0/1/2/3 MM\tOff-targets exoniques à 3 MM\tDélivrance\tNucléase\tSource des scores"
  :"Rank\tVerdict\tScore S\tGene\tSpecies\tGenome\tExon\tTranscripts hit\tExon length\t% CDS\tStrand\tChrom\tCut (1-based)\tSpacer 20 nt TO ORDER\tPAM NGG — DO NOT ORDER\tGC %\tDoench RS2\tCFD spec\tMIT spec\tOut-of-frame\tOff-targets 0/1/2/3 MM\tExonic off-targets at 3 MM\tDelivery\tNuclease\tScore source")
  +`\n1\tchoix n° 1\t71\tSYNTH\tHomo sapiens\thg38\t2\t1/1\t400\t28%\t+\tchr1\t2345\t${spacers[0].slice(0,20)}\t${spacers[0].slice(20)}\t55\t62\t74\t71\t66\t0/0/0/45\t\tRNP\tSpCas9 WT\tCRISPOR + crispr-design.fr`;

/* A genuine CRISPOR Guides table, built from the fixture's own spacers. */
const REAL="guideId\ttargetSeq\tmitSpecScore\tcfdSpecScore\tofftargetCount\tDoench '16 Score\tOut-of-Frame\n"
  +spacers.map((s,i)=>`chr1:${2300+i}\t${s}\t${80-i}\t${75-i}\t${40+i}\t${60+i}\t${65+i}`).join("\n");

/** Paste a table and press the ranking button; return what step 4 says. */
const rank=t=>pg.evaluate(async t=>{
  document.getElementById("crisporIn").value=t;
  document.getElementById("goParse").click();
  await new Promise(r=>setTimeout(r,400));
  return {st4:(document.getElementById("st4")||{}).textContent||"",
          step5on:!document.getElementById("s5").classList.contains("off"),
          ranked:(window.__crisprDesign.S.final||[]).filter(g=>g.finalRank).length};
},t);

for(const fr of [true,false]){
  const r=await rank(OURS(fr));
  add(`pasting our own ${fr?"French":"English"} export is refused`,!r.ranked,r);
  add(`...and the message says it is a crispr-design export`,/crispr-design/.test(r.st4),r.st4.slice(0,160));
  add(`...and sends the user back to CRISPOR's download`,/Download as Excel/i.test(r.st4),r.st4.slice(0,160));
}

/* Dropping it as a FILE must be refused the same way, and must not leave the
   wrong table sitting in the paste box ready to be parsed by hand. */
const dropped=await pg.evaluate(async t=>{
  document.getElementById("crisporIn").value="";
  const f=new File([t],"SYNTH_guides_hg38.xlsx",{type:"application/vnd.ms-excel"});
  const dt=new DataTransfer(); dt.items.add(f);
  const inp=document.getElementById("crisporFile");
  inp.files=dt.files;
  inp.dispatchEvent(new Event("change",{bubbles:true}));
  await new Promise(r=>setTimeout(r,500));
  return {st4:(document.getElementById("st4")||{}).textContent||"",
          box:document.getElementById("crisporIn").value.length,
          nameShown:!document.getElementById("guidesFileName").hidden};
},OURS(true));
add("dropping our own export as a file is refused too",/crispr-design/.test(dropped.st4),dropped);
add("...and it names the file",/SYNTH_guides_hg38\.xlsx/.test(dropped.st4),dropped.st4.slice(0,160));
add("...and never reaches the paste box",dropped.box===0,dropped);
add("...and is not shown as a loaded file",!dropped.nameShown,dropped);

/* The positive control: the fix must not have made step 4 harder to satisfy. */
const good=await rank(REAL);
add("a genuine CRISPOR table still ranks",good.ranked>0,good);
add("...and opens the final step",good.step5on,good);

/* The final table folds its rejected rows away. Reported on HMMR exon 7: three
   ranked guides and twelve written off by the off-target gate, so the answer
   sat in the first three rows under four screens of red. A table where half the
   guides fail the gate is built here on purpose - the earlier one has no
   rejects at all, so it could not have caught this. */
const MIXED="guideId\ttargetSeq\tmitSpecScore\tcfdSpecScore\tofftargetCount\tDoench '16 Score\tOut-of-Frame\n"
  +spacers.map((s,i)=>`chr1:${2300+i}\t${s}\t${80-i}\t${i<3?90-i:20}\t${40+i}\t${60+i}\t${65+i}`).join("\n");
{
  const r=await rank(MIXED);
  add("the mixed table ranks some guides and rejects others",
      r.ranked>0&&r.ranked<spacers.length,r);
  const folded=await pg.evaluate(()=>{
    const rows=[...document.querySelectorAll("#finalWell tbody tr")];
    const b=document.getElementById("finalMore");
    return {rows:rows.length, dead:rows.filter(t=>t.classList.contains("dead")).length,
            btn:b?b.textContent.trim():null,
            ranked:(window.__crisprDesign.S.final||[]).filter(g=>g.finalRank).length,
            out:(window.__crisprDesign.S.final||[]).filter(g=>g.gateFail||g.notScored).length};
  });
  add("rejected guides are not shown by default",folded.dead===0,folded);
  add("...while every ranked guide still is",folded.rows===folded.ranked,folded);
  add("...and a button says how many are folded away",
      !!folded.btn&&folded.btn.includes(String(folded.out)),folded);
  const opened=await pg.evaluate(async()=>{
    document.getElementById("finalMore").click();
    await new Promise(r=>setTimeout(r,120));
    const rows=[...document.querySelectorAll("#finalWell tbody tr")];
    return {rows:rows.length, dead:rows.filter(t=>t.classList.contains("dead")).length,
            btn:document.getElementById("finalMore").textContent.trim()};
  });
  add("one click brings them back",opened.dead===folded.out&&opened.rows===folded.rows+folded.out,opened);
  add("...and the button then offers to hide them again",
      /Masquer|Hide/.test(opened.btn),opened.btn);
  const closed=await pg.evaluate(async()=>{
    document.getElementById("finalMore").click();
    await new Promise(r=>setTimeout(r,120));
    return [...document.querySelectorAll("#finalWell tbody tr")].filter(t=>t.classList.contains("dead")).length;
  });
  add("...and a second click folds them away again",closed===0,closed);
  /* Folding is display only: the whole-project workbook still carries them,
     which is what the hint under the button promises. */
  const inProject=await pg.evaluate(()=>{
    const S=window.__crisprDesign.S;
    return {final:S.final.length, out:S.final.filter(g=>g.gateFail||g.notScored).length};
  });
  add("...and nothing was removed from the data, only from the view",
      inProject.out>0&&inProject.final>inProject.out,inProject);
}

/* The export question can run an analysis the session has not done yet. Asked
   for because the workbook was the reason to visit the other tabs at all: the
   reader wanted guides, Sanger primers and qPCR primers for one gene in one
   file, and had to go and run each tab by hand first. */
{
  const offered=await pg.evaluate(async()=>{
    document.getElementById("dlXlsx").click();
    await new Promise(r=>setTimeout(r,200));
    const el=document.getElementById("xlScope");
    return {runs:el?[...el.querySelectorAll(".xlrun")].map(c=>({kind:c.value,checked:c.checked})):[],
            sheets:el?[...el.querySelectorAll(".xlsheet")].filter(c=>c.checked).map(c=>c.value):[],
            sheetsOff:el?[...el.querySelectorAll(".xlsheet")].filter(c=>!c.checked).map(c=>c.value):[],
            hint:el?el.textContent.replace(/\s+/g," ").trim():""};
  });
  add("the rejected guides are a sheet of their own, offered unticked",
      offered.sheetsOff.indexOf("Guides \u00e9cart\u00e9s")>=0
      &&offered.sheets.indexOf("Guides class\u00e9s")>=0,offered);
  add("the question offers to run the analyses not yet done",
      offered.runs.length===2&&offered.runs.some(r=>r.kind==="sanger")
      &&offered.runs.some(r=>r.kind==="qpcr"),offered);
  add("...unticked, since each one costs a round trip",
      offered.runs.every(r=>!r.checked),offered.runs);
  add("...and says where they will be designed from",
      /guide n\u00b0 1/.test(offered.hint),offered.hint.slice(0,200));
  add("...and they are not already sheets",
      !offered.sheets.some(n=>/Sanger/i.test(n)),offered.sheets);

  const ran=await pg.evaluate(async()=>{
    window.__written=[];
    const tabBefore=document.querySelector('[role="tab"][aria-selected="true"]').dataset.tab;
    document.querySelector('#xlScope .xlrun[value="sanger"]').checked=true;
    document.querySelector('[data-xlpick="sel"]').click();
    for(let i=0;i<600;i++){ await new Promise(r=>setTimeout(r,20));
      if(window.__written.length) break; }
    const S=window.__crisprDesign.S;
    return {tabBefore, tabAfter:document.querySelector('[role="tab"][aria-selected="true"]').dataset.tab,
            written:window.__written.slice(),
            primers:S.primers&&S.primers.picked?S.primers.picked.length:0,
            pSeq:document.getElementById("pSeq").value,
            best:(S.final||[]).filter(g=>g.finalRank===1).map(g=>g.spacer)[0]};
  });
  add("ticking one runs it before the workbook is written",ran.primers>0,ran);
  add("...from the top-ranked guide",ran.pSeq===ran.best,ran);
  add("...and the rejected guides stay out unless ticked",
      ran.written.length===1&&!ran.written[0].sheets.some(n=>/\u00e9cart/i.test(n)),
      ran.written[0]&&ran.written[0].sheets);
  add("...and the sheet it produced is in the file",
      ran.written.length===1&&ran.written[0].sheets.some(n=>/Sanger/i.test(n)),
      ran.written[0]&&ran.written[0].sheets);
  add("...the result stays on its own tab, which is the point",ran.primers>0&&!!ran.pSeq,ran);
  /* The sheet listed sequences and never said which guide they validate: in a
     workbook sent to a colleague the link existed only in the order of tabs. */
  add("...and its first line names the guide it validates",(()=>{
      const w=ran.written[0]; if(!w) return false;
      const i=w.sheets.findIndex(n=>/Sanger/i.test(n));
      const row=i>=0?w.first[i]:null;
      return !!row&&/Guide valid/.test(String(row[0]))&&row[1]===ran.best;
    })(),ran.written[0]&&ran.written[0].first);
  add("...and the reader is put back where they were",ran.tabAfter===ran.tabBefore,ran);
}

add("no uncaught exception anywhere in the run",errs.length===0,errs.slice(0,3));
await browser.close(); srv.close();
console.log(`\n[${ENGINE}] ${p}/${n} passed`);
process.exit(p===n?0:1);
