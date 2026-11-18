/* Step 4, driven as a user drives it: the two CRISPOR files, and the file that
 * is not one.
 *
 * Why this file exists: crispr-design's own Excel export was named
 * <GENE>_guides_<genome>.xlsx while this step asks for "the Guides file" from
 * CRISPOR. A user dropped HMMR_guides_hg38.xlsx - our own result - into the
 * drop zone, and the ranking answered "no column recognised", which is true
 * and tells him nothing. Both halves are tested here: our export is refused by
 * name of what it is, and a genuine CRISPOR table still ranks.
 *
 * Run:  node tools/e2e-crispor.mjs        (ENGINE=chromium|firefox|webkit)
 */
import http from "http"; import fs from "fs"; import path from "path";
import {makeLocus, stubUcsc, stubXlsx} from "./fixture-locus.mjs";
import {SITE} from "../js/core/site.js";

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
/* index.html pulls SheetJS from a CDN; offline that request fails and the page
   has no XLSX at all, which is not how it behaves on a real machine. The request
   is answered locally with a stand-in that replaces window.XLSX the way the real
   script tag does, and the recorder wraps whatever the page ended up with. */
await stubXlsx(pg);
await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});
await pg.evaluate(()=>{
  window.__written=[];
  /* Read a worksheet back as rows. The offline stand-in kept the array it was
     handed on `__aoa`; the real SheetJS keeps addressed cells and a "!ref"
     range, so once the library was self-hosted every content assertion here
     read nothing. Handles both. */
  const aoaOf=ws=>{
    if(!ws) return null;
    if(ws.__aoa) return ws.__aoa;
    const ref=ws["!ref"]; if(!ref) return [];
    const X=window.XLSX, r=X.utils.decode_range(ref), out=[];
    for(let R=r.s.r;R<=r.e.r;R++){
      const row=[];
      for(let C=r.s.c;C<=r.e.c;C++){
        const cell=ws[X.utils.encode_cell({r:R,c:C})];
        row.push(cell?cell.v:undefined);
      }
      out.push(row);
    }
    return out;
  };
  if(typeof window.XLSX==="undefined") window.XLSX={utils:{
    book_new:()=>({SheetNames:[],Sheets:{}}),aoa_to_sheet:a=>({__aoa:a}),
    book_append_sheet:(wb,ws,n)=>{wb.SheetNames.push(n);wb.Sheets[n]=ws;},sheet_to_csv:()=>""}};
  window.XLSX.writeFile=(wb,file)=>{ window.__written.push({file,sheets:wb.SheetNames.slice(),
    first:wb.SheetNames.map(n=>{const a=aoaOf(wb.Sheets[n]);return a?a[0]:null;}),
    /* Every row, and the filled cells with their value and colour: three of
       the workbook's claims are about placement and highlighting, which a
       sheet-name list cannot express. */
    all:wb.SheetNames.map(n=>{const a=aoaOf(wb.Sheets[n]);
      return a?a.map(r=>(r||[]).map(v=>v==null?"":String(v))):null;}),
    fills:wb.SheetNames.map(n=>{const w=wb.Sheets[n]; if(!w) return null;
      return Object.keys(w).filter(k=>w[k]&&w[k].s&&w[k].s.fill)
              .map(k=>({cell:k,v:String(w[k].v),rgb:w[k].s.fill.fgColor.rgb}));})}); };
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
{
  const c=await pg.evaluate(async()=>{
    const s3=document.getElementById("s3"), b=s3.querySelector(":scope > .panel > .step-toggle");
    const folded=s3.classList.contains("collapsed")&&b.getAttribute("aria-expanded")==="false"
                 &&getComputedStyle(document.getElementById("guideWell")).display==="none";
    b.click(); await new Promise(r=>setTimeout(r,60));
    const opened=!s3.classList.contains("collapsed")&&getComputedStyle(document.getElementById("guideWell")).display!=="none";
    b.click();
    return {folded,opened,s4:!document.getElementById("s4").classList.contains("off")};
  });
  add("the candidate guides (step 3) are folded once the exon is chosen, the next step is live",c.folded&&c.s4,c);
  add("...and one click on its chevron opens the list",c.opened,c);
}

/* The exact header crispr-design writes, French and English (io/export.js
   tableRows). Both must be refused: the user's language decides which one is
   sitting in his Downloads folder. */
const OURS=(fr)=>(fr
  ?"Rang\tVerdict\tScore S\tGène\tEspèce\tGénome\tExon\tTranscrits ciblés\tLongueur exon\t% CDS\tBrin\tChrom\tCoupure (1-based)\tSpacer 20 nt À COMMANDER\tPAM NGG — NE PAS COMMANDER\tGC %\tDoench RS2\tCFD spec\tMIT spec\tOut-of-frame\tOff-targets 0/1/2/3 MM\tOff-targets exoniques à 3 MM\tDélivrance\tNucléase\tSource des scores"
  :"Rank\tVerdict\tScore S\tGene\tSpecies\tGenome\tExon\tTranscripts hit\tExon length\t% CDS\tStrand\tChrom\tCut (1-based)\tSpacer 20 nt TO ORDER\tPAM NGG — DO NOT ORDER\tGC %\tDoench RS2\tCFD spec\tMIT spec\tOut-of-frame\tOff-targets 0/1/2/3 MM\tExonic off-targets at 3 MM\tDelivery\tNuclease\tScore source")
  +`\n1\tchoix n° 1\t71\tSYNTH\tHomo sapiens\thg38\t2\t1/1\t400\t28%\t+\tchr1\t2345\t${spacers[0].slice(0,20)}\t${spacers[0].slice(20)}\t55\t62\t74\t71\t66\t0/0/0/45\t\tRNP\tSpCas9 WT\tCRISPOR + ${SITE}`;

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

/* A redraw of the CRISPOR panel must not empty the box it announces a file
   into. The markup rebuilds the textarea, so the loaded table lived only in
   the DOM: after any redraw the page still read "Loaded: guides.xls" over an
   empty box, and "Compute ranking" read nothing. Found by an outside review,
   which noted the comments already admitted the redraw would empty the input.
   Driven here rather than asserted on the source, because the defect is the
   state of the page after two things happened in order. */
const redrawn=await pg.evaluate(async t=>{
  const $=id=>document.getElementById(id);
  const f=new File([t],"SYNTH_guides.tsv",{type:"text/tab-separated-values"});
  const dt=new DataTransfer(); dt.items.add(f);
  const inp=$("crisporFile"); inp.files=dt.files;
  inp.dispatchEvent(new Event("change",{bubbles:true}));
  for(let i=0;i<200&&!$("crisporIn").value;i++) await new Promise(r=>setTimeout(r,20));
  const before={box:$("crisporIn").value.length,
                name:($("guidesFileName").textContent||"").trim(),
                shown:!$("guidesFileName").hidden};
  window.__crisprDesign.renderCrispor();
  await new Promise(r=>setTimeout(r,120));
  return {before, box:$("crisporIn").value.length,
          name:($("guidesFileName").textContent||"").trim(),
          shown:!$("guidesFileName").hidden,
          same:$("crisporIn").value===t};
},REAL);
add("a loaded Guides file reaches the paste box and is named",
    redrawn.before.box>0&&redrawn.before.shown,redrawn);
add("...and a redraw of the panel keeps BOTH, not the name alone",
    redrawn.box===redrawn.before.box&&redrawn.same&&redrawn.shown,redrawn);

/* A REAL WORKBOOK, read by the patched copy and not by the one with the CVEs.
 *
 * vendor/xlsx.bundle.js is SheetJS 0.18.5, whose CVE-2023-30533 is reached by
 * reading a crafted file. The exports keep it - its cell styling is the only
 * reason it is here, and SheetJS says exporting is unaffected - and
 * vendor/xlsx-read.js, SheetJS CE 0.20.3, does the one read. Driven rather
 * than asserted on the source because the split only works if a workbook
 * still comes out as a table: the reader is fetched on demand, wrapped so it
 * does not take the global the fork holds, and has to survive both. The
 * workbook is built in the page by the WRITING copy, which is the only way to
 * get real xlsx bytes here without carrying a binary fixture. */
{
  const wbRead=await pg.evaluate(async t=>{
    const rows=t.split("\n").map(l=>l.split("\t"));
    const wb=XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),"guides");
    const buf=XLSX.write(wb,{type:"array",bookType:"xlsx"});
    /* The box carries whatever the previous check left in it, so it is
       emptied first - otherwise the wait below returns at once and the
       assertion reads the last test's table as this one's. */
    document.getElementById("crisporIn").value="";
    const before={styled:XLSX.version, loaded:!!window.__xlsxReadLib,
                  scripts:[...document.querySelectorAll("script[src]")]
                            .map(x=>x.getAttribute("src"))};
    const f=new File([buf],"CRISPOR_guides.xlsx",
                     {type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
    const dt=new DataTransfer(); dt.items.add(f);
    const inp=document.getElementById("crisporFile"); inp.files=dt.files;
    inp.dispatchEvent(new Event("change",{bubbles:true}));
    for(let i=0;i<300&&!document.getElementById("crisporIn").value;i++)
      await new Promise(r=>setTimeout(r,20));
    return {before, box:document.getElementById("crisporIn").value,
            st4:(document.getElementById("st4")||{}).textContent||"",
            readerVersion:(window.__xlsxReadLib||{}).version||null,
            styledAfter:XLSX.version,
            styledStillWrites:typeof XLSX.writeFile==="function",
            scripts:[...document.querySelectorAll("script[src]")].map(x=>x.getAttribute("src"))};
  },REAL);
  add("the reader is not on the page until a workbook asks for it",
      wbRead.before.loaded===false
      &&!wbRead.before.scripts.some(x=>/xlsx-read\.js$/.test(x)),wbRead.before);
  add("a real .xlsx dropped in the Guides slot is read into the box",
      /chr1:2300/.test(wbRead.box)&&/targetSeq/.test(wbRead.box),
      {box:wbRead.box.slice(0,100),st4:wbRead.st4.slice(0,160)});
  add("...by SheetJS 0.20.3, which is past both CVEs",
      wbRead.readerVersion==="0.20.3",wbRead.readerVersion);
  add("...fetched on demand, so the 954 kB is not on every visit",
      wbRead.scripts.some(x=>/xlsx-read\.js$/.test(x)),wbRead.scripts);
  add("...and the styled copy still holds the global it writes with",
      wbRead.styledAfter==="0.18.5"&&wbRead.styledStillWrites,
      {after:wbRead.styledAfter,writes:wbRead.styledStillWrites});
}

/* A read that has been superseded must not land.
 *
 * Found by an outside review: loadCrisporFile awaited the file and then wrote
 * what it read into S, with nothing in between to say the slot had moved on.
 * Dropping a large file and then a small one committed the LARGE one, because
 * its read finished last - the reader watched the page replace their
 * correction with the thing they had just corrected. Pressing the remove
 * control during a read undid the removal the same way.
 *
 * Driven here rather than asserted on the source because the defect is an
 * ORDER OF COMPLETIONS, which only a real event loop has. The delay is put on
 * File.arrayBuffer so the race is decided rather than hoped for: the first
 * file resolves 300 ms late, the second at once. Both halves are checked -
 * that the second file wins, and that the first file's text never reaches the
 * box - because a name without its table is the stale-name bug over again. */
{
  const SLOW=REAL, FAST=REAL.replace("chr1:2300","chr1:9999");
  const race=await pg.evaluate(async ({slow,fast})=>{
    const $=id=>document.getElementById(id);
    const orig=File.prototype.arrayBuffer;
    File.prototype.arrayBuffer=function(){
      const self=this;
      return new Promise(r=>setTimeout(()=>r(orig.call(self)),
                                       /SLOW/.test(self.name)?300:0));
    };
    const drop=(text,name)=>{
      const dt=new DataTransfer(); dt.items.add(new File([text],name,{type:"text/plain"}));
      const inp=$("crisporFile"); inp.files=dt.files;
      inp.dispatchEvent(new Event("change",{bubbles:true}));
    };
    drop(slow,"SLOW_guides.tsv");
    drop(fast,"FAST_guides.tsv");
    await new Promise(r=>setTimeout(r,900));
    const out={name:($("guidesFileName").textContent||"").trim(),
               box:$("crisporIn").value,
               raw:(window.__crisprDesign.S.guidesRaw||"")};
    /* And the remove control, pressed while a read is in flight. */
    drop(slow,"SLOW_guides.tsv");
    await new Promise(r=>setTimeout(r,30));
    $("clrGuides").click();
    await new Promise(r=>setTimeout(r,900));
    out.afterRemove={name:($("guidesFileName").textContent||"").trim(),
                     shown:!$("guidesFileName").hidden,
                     box:$("crisporIn").value.length,
                     raw:(window.__crisprDesign.S.guidesRaw||"").length};
    File.prototype.arrayBuffer=orig;
    return out;
  },{slow:SLOW,fast:FAST});
  add("the second file dropped is the one that is named, not the slower first",
      /FAST_guides\.tsv/.test(race.name)&&!/SLOW/.test(race.name),race.name);
  add("...and the table shown is that file's, not the one it replaced",
      /chr1:9999/.test(race.box)&&!/chr1:2300\t/.test(race.box),race.box.slice(0,120));
  add("...in the state the ranking reads, not only in the box",
      /chr1:9999/.test(race.raw)&&!/chr1:2300\t/.test(race.raw),race.raw.slice(0,120));
  add("removing a file during its read is not undone when the read finishes",
      race.afterRemove.name===""&&!race.afterRemove.shown,race.afterRemove);
  add("...and the table goes with the name, both in the box and in the state",
      race.afterRemove.box===0&&race.afterRemove.raw===0,race.afterRemove);
}

/* The positive control: the fix must not have made step 4 harder to satisfy. */
const good=await rank(REAL);
add("a genuine CRISPOR table still ranks",good.ranked>0,good);
add("...and opens the final step",good.step5on,good);

/* STEPS 6-8. Reported: the final table listed every guide although three were
   asked for, and checking a guide, then designing its Sanger and RT-qPCR
   primers, meant leaving the page for three tabs. Now the three chosen guides
   are shown, the others on request, and choosing one opens the guide check,
   then the two optional primer steps, in the same page. */
{
  const ev=(f,...a)=>pg.evaluate(f,...a);
  const wait=ms=>pg.waitForTimeout(ms);
  const top=await ev(()=>{
    const S=window.__crisprDesign.S, rows=[...document.querySelectorAll("#finalWell tbody tr")];
    const b=document.getElementById("finalBackup");
    return {rows:rows.length,n:S.cfg.n,ranked:S.final.filter(g=>g.finalRank).length,
            allTop:rows.every(r=>/Choix|Choice/.test(r.textContent)),btn:b?b.textContent.trim():null,
            s6:document.getElementById("s6").hidden};
  });
  add("only the guides asked for are listed, the other ranked ones on demand",
      top.ranked>top.n&&top.rows===top.n&&top.allTop&&!!top.btn&&top.btn.includes(String(top.ranked-top.n)),top);
  add("...and the steps after the ranking are not there until a guide is chosen",top.s6===true,top);
  const all=await ev(async()=>{
    document.getElementById("finalBackup").click(); await new Promise(r=>setTimeout(r,120));
    const n1=document.querySelectorAll("#finalWell tbody tr").length;
    document.getElementById("finalBackup").click(); await new Promise(r=>setTimeout(r,120));
    return {open:n1,closed:document.querySelectorAll("#finalWell tbody tr").length};
  });
  add("...one click lists every ranked guide, a second folds them again",
      all.open===top.ranked&&all.closed===top.n,all);

  const pick=async idx=>ev(async idx=>{
    const b=[...document.querySelectorAll("#finalWell button[data-pick]")][idx];
    const sp=b.dataset.pick; b.click(); await new Promise(r=>setTimeout(r,700));
    const S=window.__crisprDesign.S, $=id=>document.getElementById(id);
    return {sp,sel:S.sel,s6:!$("s6").hidden,s7:!$("s7").hidden,s8:!$("s8").hidden,
            in6:!!document.querySelector("#vHost6 #revOut"),revSeq:$("revSeq").value,
            picked:[...document.querySelectorAll("#finalWell tr.picked")].map(r=>r.dataset.pick),
            home:!!document.querySelector("#viewGuide #revOut"),
            add7:!$("add7row").hidden,add8:!$("add8row").hidden,warn:$("switchWarn").textContent.trim()};
  },idx);
  const p0=await pick(0);
  add("choosing a guide opens step 6 in the same page, with the guide check inside it",
      p0.sel===p0.sp&&p0.s6&&p0.in6&&!p0.home,p0);
  add("...fills the guide in for the analysis, and marks the row",p0.revSeq===p0.sp&&p0.picked.join()===p0.sp,p0);
  add("...and offers steps 7 and 8 without running them",p0.s7&&p0.s8&&p0.add7&&p0.add8,p0);
  /* Another guide, nothing designed yet: nothing to lose, so no question. */
  const p1=await pick(1);
  add("changing guide while steps 7 and 8 hold nothing switches at once, with no warning",
      p1.sel===p1.sp&&p1.sp!==p0.sp&&p1.warn==="",p1);

  const made=await ev(async()=>{
    const S=window.__crisprDesign.S, $=id=>document.getElementById(id);
    $("add7").click();
    for(let i=0;i<150&&!(S.primers&&S.primers.picked);i++) await new Promise(r=>setTimeout(r,100));
    $("add8").click();
    for(let i=0;i<150&&!(S.qpcr&&(S.qpcr.picked||S.qpcr.okJunc));i++) await new Promise(r=>setTimeout(r,100));
    await new Promise(r=>setTimeout(r,300));
    return {p:!!(S.primers&&S.primers.picked&&S.primers.picked.length),q:!!S.qpcr,
            in7:!!document.querySelector("#vHost7 #pOut"),in8:!!document.querySelector("#vHost8 #qOut"),
            text7:$("pOut").textContent.length,text8:$("qOut").textContent.length,
            seq7:$("pSeq").value===S.sel,seq8:$("qSeq").value===S.sel};
  });
  add("adding step 7 then step 8 designs both in the page, for the chosen guide",
      made.p&&made.q&&made.in7&&made.in8&&made.text7>50&&made.text8>50&&made.seq7&&made.seq8,made);
  const w1=await ev(async()=>{
    const S=window.__crisprDesign.S, $=id=>document.getElementById(id);
    const keep=S.sel, other=[...document.querySelectorAll("#finalWell button[data-pick]")].map(b=>b.dataset.pick).find(x=>x!==keep);
    document.querySelector(`#finalWell tr[data-pick="${other}"]`).children[2].click();
    await new Promise(r=>setTimeout(r,200));
    const t=$("switchWarn").textContent;
    const r1={sel:S.sel===keep,warn:/7/.test(t)&&/8/.test(t),yes:!!$("swYes"),no:!!$("swNo"),primers:!!S.primers};
    if($("swNo")) $("swNo").click(); await new Promise(r=>setTimeout(r,100));
    return {...r1,keptSel:S.sel===keep,keptData:!!S.primers&&!!S.qpcr,gone:$("switchWarn").textContent.trim()==="",other};
  });
  add("choosing another guide when steps 7 and 8 hold results asks first, and changes nothing yet",
      w1.sel&&w1.warn&&w1.yes&&w1.no&&w1.primers,w1);
  add("...'keep' leaves the guide and both results as they were",w1.keptSel&&w1.keptData&&w1.gone,w1);
  const w2=await ev(async()=>{
    const S=window.__crisprDesign.S, $=id=>document.getElementById(id);
    const other=[...document.querySelectorAll("#finalWell button[data-pick]")].map(b=>b.dataset.pick).find(x=>x!==S.sel);
    document.querySelector(`#finalWell tr[data-pick="${other}"]`).children[2].click();
    await new Promise(r=>setTimeout(r,150));
    if($("swYes")) $("swYes").click(); await new Promise(r=>setTimeout(r,700));
    return {sel:S.sel===other,primers:S.primers,qpcr:S.qpcr,pOut:$("pOut").innerHTML.length,qOut:$("qOut").innerHTML.length,
            add7:!$("add7row").hidden,add8:!$("add8row").hidden,in6:!!document.querySelector("#vHost6 #revOut"),
            home7:!!document.querySelector("#viewPrimers #pOut"),revSeq:$("revSeq").value===other};
  });
  add("'change guide' erases steps 7 and 8 and runs the check on the new guide",
      w2.sel&&w2.primers===null&&w2.qpcr===null&&w2.pOut===0&&w2.qOut===0&&w2.add7&&w2.add8&&w2.in6&&w2.home7&&w2.revSeq,w2);
  /* The panels are the tabs' own: opening a tab must give them back. */
  const tabs=await ev(async()=>{
    const $=id=>document.getElementById(id), q=s=>!!document.querySelector(s);
    document.querySelector('[data-tab="guide"]').click(); await new Promise(r=>setTimeout(r,150));
    const away={revHome:q("#viewGuide #revOut"),none:document.querySelectorAll(".embedded").length===0,formShown:getComputedStyle($("revSeq").closest("label")).display!=="none"};
    document.querySelector('[data-tab="design"]').click(); await new Promise(r=>setTimeout(r,150));
    return {...away,back:q("#vHost6 #revOut")};
  });
  add("opening the Guide check tab gives it back its panel, form included; Design takes it again",
      tabs.revHome&&tabs.none&&tabs.formShown&&tabs.back,tabs);
  /* Searching ANOTHER gene has to take the chosen guide with it. An outside
     review read flow.js alone and reported that neither clearGeneModel nor
     chooseExon dispatches validate:reset, so steps 6 to 8 would survive a
     gene change. They do not: clearGeneModel calls setStep(1), and setStep
     fires validate:reset for any step below 5 - the dispatch is in
     js/core/dom.js, which was not in that batch. That makes it a transitive
     guarantee crossing three modules with nothing asserting it, which is the
     shape of something that breaks the day someone changes setStep. So it is
     asserted here, where the whole page exists, rather than argued. */
  const regene=await ev(async()=>{
    const S=window.__crisprDesign.S, $=id=>document.getElementById(id);
    const before={sel:S.sel,v7:S.v7,v8:S.v8,s6:!!document.querySelector("#vHost6 #revOut")};
    $("gene").value="SYNTH";
    $("goGene").click();
    for(let i=0;i<500&&$("goGene").disabled;i++) await new Promise(r=>setTimeout(r,20));
    await new Promise(r=>setTimeout(r,250));
    return {before, sel:S.sel, v7:S.v7, v8:S.v8,
            s6:!!document.querySelector("#vHost6 #revOut"),
            embedded:document.querySelectorAll(".embedded").length,
            revHome:!!document.querySelector("#viewGuide #revOut")};
  });
  add("a new gene search drops the chosen guide and the steps built on it",
      regene.before.sel&&regene.sel===null&&regene.v7===false&&regene.v8===false,regene);
  add("...and the panels go home rather than staying embedded under a cleared design",
      regene.s6===false&&regene.embedded===0&&regene.revHome,regene);
  await ev(async()=>{ document.querySelector("#finalWell tr.picked"); });
}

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
            n:window.__crisprDesign.S.cfg.n,
            out:(window.__crisprDesign.S.final||[]).filter(g=>g.gateFail||g.notScored).length};
  });
  add("rejected guides are not shown by default",folded.dead===0,folded);
  add("...nor are the reserves: only the guides asked for are",folded.rows===Math.min(folded.ranked,folded.n),folded);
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

  /* THE HEADERS, CLICKED. Reported as "ranking arrows are not working", with
     a screenshot of exactly this table: rejected rows shown, and the score
     column refusing to order them - 15.2 sitting above 80.1 under a
     descending arrow, because the comparator gave every rejected guide the
     same key and a stable sort then kept them as they came.
     tools/test.mjs asserts the comparator and the markup th() emits; only a
     browser can say that a click on the header reaches the handler and
     redraws the rows, and that a header offering no sorting offers no click.
     The rejected rows are unfolded first, because that is the state the bug
     was reported in and the only one where the old key tied. */
  const sorted=await pg.evaluate(async()=>{
    document.getElementById("finalMore").click();
    await new Promise(r=>setTimeout(r,150));
    const dump=()=>[...document.querySelectorAll("#finalWell tbody tr")].map(r=>
      ({s:parseFloat(r.cells[1].textContent),out:r.classList.contains("dead")}))
      .filter(x=>!isNaN(x.s));
    const hit=i=>[...document.querySelectorAll("#finalWell th[data-sort]")][i];
    const base=dump();
    hit(1).click(); await new Promise(r=>setTimeout(r,150));
    const asc=dump(), aria=hit(1).getAttribute("aria-sort");
    hit(1).click(); await new Promise(r=>setTimeout(r,150));
    const desc=dump();
    hit(1).click(); await new Promise(r=>setTimeout(r,150));
    const back=dump();
    const ths=[...document.querySelectorAll("#finalWell thead th")];
    return {base,asc,desc,back,aria,
            lastSortable:ths[ths.length-1].hasAttribute("data-sort"),
            lastArrow:!!ths[ths.length-1].querySelector(".arrow")};
  });
  /* Rejected guides stay grouped apart from the ranked ones - that was always
     the intent and it is kept. The rule is monotonic WITHIN each group, and
     the groups still contiguous. */
  const mono=(a,dir)=>a.every((v,i)=>i===0||(dir>0?a[i-1]<=v:a[i-1]>=v));
  const grp=(rows,out)=>rows.filter(r=>r.out===out).map(r=>r.s);
  const split=rows=>{const f=rows.findIndex(r=>r.out!==rows[0].out);
    return f<0||rows.slice(f).every(r=>r.out===rows[f].out);};
  add("the table under test shows rejected AND ranked guides, both scored",
      grp(sorted.base,true).length>1&&grp(sorted.base,false).length>1,
      JSON.stringify(sorted.base));
  add("...and the rejected ones arrive out of score order, as reported",
      !mono(grp(sorted.base,true),1)||!mono(grp(sorted.base,true),-1),
      JSON.stringify(grp(sorted.base,true)));
  add("clicking the score header orders the REJECTED guides too",
      mono(grp(sorted.asc,true),1),JSON.stringify(grp(sorted.asc,true)));
  add("...and the ranked ones with them",
      mono(grp(sorted.asc,false),1),JSON.stringify(grp(sorted.asc,false)));
  add("...without mixing the two groups together",
      split(sorted.asc)&&split(sorted.desc),JSON.stringify(sorted.asc));
  add("...the header says which way it went",sorted.aria==="ascending",sorted.aria);
  add("...a second click reverses both groups",
      mono(grp(sorted.desc,true),-1)&&mono(grp(sorted.desc,false),-1),
      JSON.stringify(sorted.desc));
  add("...and a third restores the ranking the page arrived with",
      JSON.stringify(sorted.back)===JSON.stringify(sorted.base),
      JSON.stringify({base:sorted.base,back:sorted.back}));
  /* The last column is a checkbox. It used to carry an arrow and a pointer
     cursor and do nothing at all when clicked. */
  add("a column with nothing to order by is not dressed as sortable",
      !sorted.lastSortable&&!sorted.lastArrow,JSON.stringify(sorted));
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
            hint:el?el.textContent.replace(/\s+/g," ").trim():"",
            from:el&&el.querySelector("#xlFrom")?el.querySelector("#xlFrom").value:null,
            fromN:el&&el.querySelector("#xlFrom")?el.querySelector("#xlFrom").options.length:0,
            best:(window.__crisprDesign.S.final||[]).filter(g=>g.finalRank===1).map(g=>g.spacer)[0]};
  });
  add("the rejected guides are a sheet of their own, offered unticked",
      offered.sheetsOff.indexOf("Guides \u00e9cart\u00e9s")>=0
      &&offered.sheets.indexOf("Guides class\u00e9s")>=0,offered);
  add("the question offers to run the analyses not yet done",
      offered.runs.length===2&&offered.runs.some(r=>r.kind==="sanger")
      &&offered.runs.some(r=>r.kind==="qpcr"),offered);
  add("...unticked, since each one costs a round trip",
      offered.runs.every(r=>!r.checked),offered.runs);
  /* This pinned the words "guide n° 1", which were true only while the guide
     was not a choice. The property is that the question SAYS which guide the
     pending analyses will use and proposes the top-ranked one - now a control,
     not a sentence, so it is read as a value. */
  add("...and says which guide they will be designed from, the best by default",
      offered.fromN>0&&offered.from===offered.best,
      {from:offered.from,best:offered.best,n:offered.fromN});
  add("...and they are not already sheets",
      !offered.sheets.some(n=>/Sanger/i.test(n)),offered.sheets);

  const ran=await pg.evaluate(async()=>{
    window.__written=[];
    const tabBefore=document.querySelector('[role="tab"][aria-selected="true"]').dataset.tab;
    document.querySelector('#xlScope .xlrun[value="sanger"]').checked=true;
    /* First, CANCEL at the check: an export nobody approved must not arrive.
       The design itself has already run by then, so S.primers is cleared
       afterwards to put the analysis back in the pending state and let the
       validate path below be exercised from the same starting point. */
    document.querySelector('[data-xlpick="sel"]').click();
    let g0=null;
    for(let i=0;i<600;i++){ await new Promise(r=>setTimeout(r,20));
      g0=document.querySelector('[data-gateans="cancel"]'); if(g0) break; }
    const cancelOffered=!!g0;
    if(g0) g0.click();
    await new Promise(r=>setTimeout(r,400));
    const writtenAfterCancel=window.__written.length;
    window.__crisprDesign.S.primers=null;

    document.getElementById("dlXlsx").click();        // the question closed on cancel
    await new Promise(r=>setTimeout(r,250));
    document.querySelector('#xlScope .xlrun[value="sanger"]').checked=true;
    document.querySelector('[data-xlpick="sel"]').click();
    /* The export must STOP at the specificity check and write nothing until it
       is answered: that is the whole point of the gate. */
    let gate=null;
    for(let i=0;i<600;i++){ await new Promise(r=>setTimeout(r,20));
      gate=document.querySelector("[data-gate]"); if(gate) break; }
    const stopped=!!gate, wroteBeforeGate=window.__written.length;
    const gateText=gate?gate.textContent.replace(/\s+/g," ").trim():"";
    const links=[...document.querySelectorAll("[data-ucscpair]")].map(a=>a.href);
    if(gate) gate.querySelector('[data-gateans="ok"]').click();
    for(let i=0;i<600;i++){ await new Promise(r=>setTimeout(r,20));
      if(window.__written.length) break; }
    await new Promise(r=>setTimeout(r,300));          // let the report box land
    const S=window.__crisprDesign.S;
    const box=[...document.querySelectorAll(".note")]
      .map(n=>n.textContent.replace(/\s+/g," ").trim())
      .find(t=>/ajout\u00e9e? au classeur|added to the workbook/i.test(t))||"";
    return {tabBefore, tabAfter:document.querySelector('[role="tab"][aria-selected="true"]').dataset.tab,
            written:window.__written.slice(), box, stopped, wroteBeforeGate, gateText, links,
            cancelOffered, writtenAfterCancel,
            status:(document.getElementById("stP").textContent||"").trim(),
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
  /* The design is milliseconds of arithmetic, so without help the tab flashes
     past and the workbook arrives carrying a sheet nobody saw made. Three
     things are asserted: the result was left on screen long enough to read,
     the status line COUNTS what was kept rather than saying "designing", and
     the box after the export names the sheet that was added. */
  add("cancelling at the specificity check offers that way out",ran.cancelOffered);
  add("...and writes nothing at all",ran.writtenAfterCancel===0,{written:ran.writtenAfterCancel});
  add("...and the export STOPS at the specificity check before writing anything",
      ran.stopped&&ran.wroteBeforeGate===0,
      {stopped:ran.stopped,writtenBefore:ran.wroteBeforeGate});
  add("...and that box points at step 2, the check the site cannot run itself",
      /\u00c9tape 2|Step 2/.test(ran.gateText), ran.gateText.slice(0,120));
  add("...and every pair carries its own In-Silico PCR link, not just the first",
      ran.links.length===ran.primers&&ran.links.every(u=>/hgPcr/.test(u)),
      {links:ran.links.length,pairs:ran.primers});
  add("...each pointing at that pair's own primers",
      new Set(ran.links).size===ran.links.length, ran.links.length);
  add("...and the status line reports what was kept, not that it is working",
      /\d/.test(ran.status)&&!/en cours|designing/i.test(ran.status), ran.status);
  add("...and the count it states is the number actually kept",
      new RegExp("(^|[^0-9])"+ran.primers+"([^0-9]|$)").test(ran.status),
      {status:ran.status,kept:ran.primers});
  add("...and the box after the export names the sheet that was added",
      /Sanger/i.test(ran.box), ran.box.slice(0,160));
  add("...the result stays on its own tab, which is the point",ran.primers>0&&!!ran.pSeq,ran);
  /* The sheet listed sequences and never said which guide they were designed
     from: in a workbook sent to a colleague the link existed only in the
     order of tabs. It now names its gene and assembly first and the guide
     after - an outside review pointed out that the guide identifies a SPACER
     and says nothing about which gene it sits in, so a workbook whose Summary
     says one gene could carry another gene's primers with that gene named
     nowhere. So the assertion is about the lead block, not about row zero. */
  add("...and it names, before its header, the guide AND the gene it is about",(()=>{
      const w=ran.written[0]; if(!w) return false;
      const i=w.sheets.findIndex(n=>/Sanger/i.test(n));
      const rows=i>=0?w.all[i]:null; if(!rows) return false;
      const head=rows.findIndex(r=>/Pair|Paire/.test(String(r[0])));
      const lead=rows.slice(0,head<0?rows.length:head);
      const cell=rx=>lead.find(r=>rx.test(String(r[0])));
      /* The label used to say the guide was VALIDATED, which is a bench
         result and not something this tool establishes; it now names the
         guide the design was built FROM. Matched on either, because what
         this assertion is about is that the guide is named at all. */
      const guide=cell(/Guide valid|Guide d'origine|Design-source guide/),
            gene=cell(/Gene for this sheet|Gène de cette feuille/);
      return !!guide&&guide[1]===ran.best&&!!gene&&String(gene[1]).length>0;
    })(),ran.written[0]&&ran.written[0].all&&ran.written[0].all
         [ran.written[0].sheets.findIndex(n=>/Sanger/i.test(n))]
         ?ran.written[0].all[ran.written[0].sheets.findIndex(n=>/Sanger/i.test(n))].slice(0,6):null);
  add("...and the reader is put back where they were",ran.tabAfter===ran.tabBefore,ran);

  /* The OTHER runnable analysis. Reported: "when I click on Amorces RT-qPCR -
     a calculer, it does not calculate them, only primers Sanger a calculer can
     be done and exported." Same control, same code path, different value - so
     either both work or the difference is in what the branch does. */
  /* First the reported case: the analysis runs and keeps nothing. Forced by
     making the lookup fail during that run only - designQpcr catches it, says
     so on its own tab and leaves S.qpcr null, which is the same state a gene
     with no usable exon-exon junction reaches. The export question has closed
     by then, so without the box below the tick looks like it did nothing. */
  const qEmpty=await pg.evaluate(async()=>{
    window.__written=[];
    /* The memo answers from the previous run, so breaking fetch alone changes
       nothing - the first attempt at this test "passed" by designing the
       primers successfully. Cold cache first, through the module's own seam. */
    const {resetFetchCache}=await import("/js/data/cache.js");
    resetFetchCache();
    const real=window.fetch;
    window.fetch=async(u)=>{ if(/getData\/track/.test(String(u))) throw new Error("coupe"); return real(u); };
    document.querySelector('[data-xl="primers"][data-xlmode="dl"]').click();
    await new Promise(r=>setTimeout(r,150));
    const box=document.querySelector('#xlScope .xlrun[value="qpcr"]');
    if(box) box.checked=true;
    document.querySelector('[data-xlpick="sel"]').click();
    for(let i=0;i<900;i++){ await new Promise(r=>setTimeout(r,20));
      /* Any analysis launched from the export stops for the specificity check.
         These cases are not about the gate, so they answer it and carry on; the
         case further up is the one that asserts on it. */
      const g=document.querySelector('[data-gateans="ok"]'); if(g) g.click();
      if(window.__written.length) break; }
    await new Promise(r=>setTimeout(r,250));
    window.fetch=real;
    resetFetchCache();
    const S=window.__crisprDesign.S;
    const warn=[...document.querySelectorAll(".note.warn")]
      .find(n=>n.querySelector("[data-misstab]"));
    return {written:window.__written.slice(),
            qpcr:S.qpcr&&S.qpcr.picked?S.qpcr.picked.length:0,
            warn:!!warn, texte:warn?warn.textContent.replace(/\s+/g," ").trim().slice(0,170):null,
            vers:warn?[...warn.querySelectorAll("[data-misstab]")].map(b=>b.dataset.misstab):null};
  });
  add("an analysis that keeps nothing still writes the rest of the workbook",
      qEmpty.written.length===1&&qEmpty.qpcr===0,qEmpty);
  add("...and does not leave the reader guessing: it says which one came back empty",
      qEmpty.warn&&/RT-qPCR/.test(qEmpty.texte||""),qEmpty);
  add("...and offers the tab that explains why",
      !!qEmpty.vers&&qEmpty.vers.indexOf("qpcr")>=0,qEmpty.vers);
  add("...while the sheet it could not build is not claimed to be in the file",
      qEmpty.written.length===1&&!qEmpty.written[0].sheets.some(n=>/qPCR/i.test(n)),
      qEmpty.written[0]&&qEmpty.written[0].sheets);
  await pg.evaluate(()=>{const w=[...document.querySelectorAll(".note.warn [data-missclose]")];
    w.forEach(b=>b.click());});

  const q=await pg.evaluate(async()=>{
    window.__written=[];
    document.querySelector('[data-xl="primers"][data-xlmode="dl"]').click();
    await new Promise(r=>setTimeout(r,150));
    const box=document.querySelector('#xlScope .xlrun[value="qpcr"]');
    const offered=[...document.querySelectorAll("#xlScope .xlrun")].map(c=>c.value);
    if(!box) return {offered,box:false};
    box.checked=true;
    /* The guide picker: its default must be the top-ranked guide, and picking
       another must actually change what gets designed. Asserting only that the
       select exists would pass with a control wired to nothing. */
    const sel=document.getElementById("xlFrom");
    const choices=sel?[...sel.options].map(o=>o.value):[];
    const defaut=sel?sel.value:null;
    const second=choices.length>1?choices[1]:null;
    if(sel&&second) sel.value=second;
    document.querySelector('[data-xlpick="sel"]').click();
    for(let i=0;i<900;i++){ await new Promise(r=>setTimeout(r,20));
      /* Any analysis launched from the export stops for the specificity check.
         These cases are not about the gate, so they answer it and carry on; the
         case further up is the one that asserts on it. */
      const g=document.querySelector('[data-gateans="ok"]'); if(g) g.click();
      if(window.__written.length) break; }
    const S=window.__crisprDesign.S;
    return {offered, box:true, choices, defaut, second,
            best:(S.final||[]).filter(g=>g.finalRank===1).map(g=>g.spacer)[0],
            written:window.__written.slice(),
            qpcr:S.qpcr&&S.qpcr.picked?S.qpcr.picked.length:0,
            qSeq:document.getElementById("qSeq").value,
            qGene:document.getElementById("qGene").value,
            stQ:(document.getElementById("stQ")||{}).textContent||""};
  });
  add("the RT-qPCR analysis is offered as runnable",q.offered.indexOf("qpcr")>=0,q.offered);
  add("...from a guide the reader chooses, defaulting to the top-ranked one",
      q.choices&&q.choices.length>0&&q.defaut===q.best,
      {choices:q.choices,defaut:q.defaut,best:q.best});
  add("...and it is the chosen guide that is designed, not always the first",
      q.qSeq===q.second,{design:q.qSeq,chosen:q.second,first:q.best});
  add("...and ticking it actually designs the primers",q.box&&q.qpcr>0,q);
  add("...and its sheet reaches the workbook",
      q.box&&q.written&&q.written.length===1&&q.written[0].sheets.some(n=>/qPCR/i.test(n)),
      q.written&&q.written[0]&&q.written[0].sheets);
}

/* The workbook's three claims about placement and highlighting. Reported, with
   the cell circled in Excel: the arrow pointed away from the row it marked;
   the Summary named the gene and the exon but none of the three sequences you
   actually order; and nothing in the ranked table said which line the primers
   had been built from - which matters more now that any ranked guide can be
   chosen in the export question. */
{
  const w=await pg.evaluate(async()=>{
    window.__written=[];
    document.querySelector('[data-tab="design"]').click();
    await new Promise(r=>setTimeout(r,120));
    document.getElementById("dlXlsx").click();
    await new Promise(r=>setTimeout(r,200));
    document.querySelector('[data-xlpick="sel"]').click();
    for(let i=0;i<600;i++){ await new Promise(r=>setTimeout(r,20));
      /* Any analysis launched from the export stops for the specificity check.
         These cases are not about the gate, so they answer it and carry on; the
         case further up is the one that asserts on it. */
      const g=document.querySelector('[data-gateans="ok"]'); if(g) g.click();
      if(window.__written.length) break; }
    const S=window.__crisprDesign.S;
    return {w:window.__written[0]||null,
            sanger:S.primers&&S.primers.spacer, qpcr:S.qpcr&&S.qpcr.spacer,
            best:(S.final||[]).filter(g=>g.finalRank===1).map(g=>g.spacer)[0]};
  });
  const sheet=n=>{const i=(w.w&&w.w.sheets||[]).findIndex(x=>n.test(x));
                  return i<0?null:{rows:w.w.all[i],fills:w.w.fills[i]};};

  const ex=sheet(/Exons/i);
  const marker=ex?(ex.rows.map(r=>r[0]).find(t=>/dessinés ici|designed here/.test(t))||""):"";
  add("the exon marker's arrow follows the words, pointing at its own row",
      /(dessinés ici|designed here)\s*▶$/.test(marker.trim()),marker);
  add("...and no arrow is left pointing the other way",
      !/◀/.test((ex?ex.rows:[]).map(r=>r.join("")).join("")),marker);

  const su=sheet(/Résumé|Summary/i);
  const flat=su?su.rows.map(r=>r.join("|")).join("\n"):"";
  add("the summary carries the sequences to order, which it never did",
      /À COMMANDER|TO ORDER/.test(flat)&&/sgRNA n° \d|sgRNA #\d/.test(flat),
      (su?su.rows.slice(-6):[]).map(r=>r.join(" | ")));
  /* ONLY the first pair of each: the full lists have sheets of their own, and
     a summary that repeats them is not a summary.
     The guide line is per DESIGN, not one for the whole block. This run
     deliberately designed the RT-qPCR primers from the SECOND ranked guide,
     so the two designs rest on different guides - and the summary used to
     print guide n° 1 above both pairs, which is an order for two experiments
     that cannot be run. One guide line when they agree, two when they do
     not. */
  /* Counted inside the TO ORDER block, not over the whole sheet. The rule
     this states is "one pair of each under TO ORDER"; counting every row whose
     first cell says "Sanger" was a stand-in for that, correct only while the
     word appeared nowhere else. It appears elsewhere now - the provenance
     block records whether anyone checked each design's specificity - and a
     stand-in that breaks when an unrelated true row is added was never
     stating the rule. */
  const fromOrder=(su?su.rows:[]).slice(Math.max(0,
    (su?su.rows:[]).findIndex(r=>/À COMMANDER|TO ORDER/.test(r[0]))));
  const count=re=>fromOrder.filter(r=>re.test(r[0])).length;
  const split=!!(w.sanger&&w.qpcr&&w.sanger!==w.qpcr);
  add("...one pair of each, and one guide line per design, not the whole lists",
      count(/sgRNA/)===(split?2:1)&&count(/Sanger/)===2&&count(/RT-qPCR/)===2,
      {sgRNA:count(/sgRNA/),sanger:count(/Sanger/),qpcr:count(/RT-qPCR/),split});
  add("...and the guide each design rests on is the one printed beside it",
      flat.includes(w.sanger)&&(!w.qpcr||flat.includes(w.qpcr)),
      {sanger:w.sanger,qpcr:w.qpcr,best:w.best});
  add("...and two designs on two guides are not offered as one order",
      !split||(/ATTENTION|WARNING/.test(flat)
               &&/deux conceptions distinctes|two separate designs/.test(flat)),
      flat.slice(Math.max(0,flat.search(/À COMMANDER|TO ORDER/))).slice(0,400));

  const gs=sheet(/Guides class|Ranked guides|Guides candidats|Candidate guides/i);
  const green=(gs&&gs.fills)||[];
  add("the guide the primers were built from is marked green in the guide table",
      green.length>0&&green.every(c=>c.rgb==="FFE4F3E9"),green);
  /* The value, not the count: marking the wrong row would satisfy a count.
     Read from the rows at the painted coordinates, not from the cell object -
     the offline stub's aoa_to_sheet keeps only __aoa, so every painted cell it
     creates carries an empty value and `c.v` would compare "" to "" forever. */
  const at=ref=>{const m=/^([A-Z]+)(\d+)$/.exec(ref); if(!m||!gs) return null;
    let c=0; for(const ch of m[1]) c=c*26+(ch.charCodeAt(0)-64);
    const row=gs.rows[+m[2]-1]; return row?row[c-1]:null;};
  const vals=green.map(c=>at(c.cell));
  add("...and it is the guide actually used, not simply the first ranked",
      vals.length>0&&vals.every(v=>v===w.sanger||v===w.qpcr),
      {vert:vals,sanger:w.sanger,qpcr:w.qpcr,premier:w.best});
  /* The picker was pointed at the SECOND guide earlier in this run, so one of
     the marks must be a guide that is not the top-ranked one - otherwise this
     passes on a workbook that simply always marks row 1. */
  add("...including one that is not the top-ranked guide",
      vals.some(v=>v&&v!==w.best),{vert:vals,premier:w.best});
  add("...and no other row is marked",green.length<=2,green.map(c=>c.cell));
}

/* The guide picked in the export question is the guide the workbook is
   about. Reported from a real export: "I choose candidate n2 but still
   sgRNA n1 is in the à commander section." The list was shown only when an
   analysis was still pending, the choice was passed to that analysis and to
   nothing else, and a reader who ticked nothing to run had answered a
   question that changed no byte of the file. Driven through the real dialog
   here, because the unit tests set S.pick themselves and would pass with
   the dialog wired to nothing at all. */
{
  const q=await pg.evaluate(async()=>{
    window.__written=[];
    document.querySelector('[data-tab="design"]').click();
    await new Promise(r=>setTimeout(r,120));
    document.getElementById("dlXlsx").click();
    await new Promise(r=>setTimeout(r,250));
    const sel=document.getElementById("xlFrom");
    if(!sel) return {noSelect:true};
    const S=window.__crisprDesign.S;
    const used=[S.primers&&S.primers.spacer,S.qpcr&&S.qpcr.spacer].filter(Boolean);
    const opts=[...sel.options].map(o=>o.value);
    /* A value no design in the session rests on, so the choice cannot be
       satisfied by accident. */
    const want=opts.find(v=>used.indexOf(v)<0)||opts[opts.length-1];
    sel.value=want;
    sel.dispatchEvent(new Event("change",{bubbles:true}));
    document.querySelector('[data-xlpick="sel"]').click();
    for(let i=0;i<400;i++){ await new Promise(r=>setTimeout(r,20));
      const g=document.querySelector('[data-gateans="ok"]'); if(g) g.click();
      if(window.__written.length) break; }
    const w=window.__written[0]||null;
    const i=w?w.sheets.findIndex(n=>/Résumé|Summary/i.test(n)):-1;
    return {want,opts,used,pick:S.pick,
            summary:i>=0?w.all[i].map(r=>r.join(" | ")).join("\n"):""};
  });
  add("the export question offers the guide list",!q.noSelect,q);
  add("...and the guide picked there is recorded in the session",
      q.pick===q.want,{pick:q.pick,want:q.want});
  add("...and the summary names it, rather than quietly keeping guide n° 1",
      !!q.summary&&q.summary.indexOf(q.want)>=0,
      (q.summary||"").slice((q.summary||"").search(/À COMMANDER|TO ORDER/)).slice(0,400));
}

/* A SECOND gene, which is where it was found: the RT-qPCR tab showed the
   new gene's name over the previous gene's spacer - "sgRNA absent de CALM1" -
   and the project workbook, named after the new gene, still carried the old
   gene's primer sheets. Both tabs must follow the gene that is actually open,
   and a design computed for another gene must not travel with it. */
{
  const two=await pg.evaluate(async()=>{
    const S=window.__crisprDesign.S;
    const before={p:document.getElementById("pSeq").value,
                  q:document.getElementById("qSeq").value,
                  pg:document.getElementById("pGene").value,
                  primers:!!S.primers, qpcr:!!S.qpcr,
                  gene:S.cfg&&S.cfg.gene};
    document.querySelector('[data-tab="design"]').click();
    await new Promise(r=>setTimeout(r,120));
    /* A different gene name on the same stubbed locus: what is under test is
       the bookkeeping, not another UCSC answer. */
    document.getElementById("gene").value="SYNTH2";
    document.getElementById("goGene").click();
    for(let i=0;i<400&&document.getElementById("goGene").disabled;i++)
      await new Promise(r=>setTimeout(r,25));
    await new Promise(r=>setTimeout(r,400));
    return {before, gene:S.cfg&&S.cfg.gene,
            pGene:document.getElementById("pGene").value,
            qGene:document.getElementById("qGene").value,
            pSeq:document.getElementById("pSeq").value,
            qSeq:document.getElementById("qSeq").value,
            guides:(S.guides||[]).length,
            ok:(S.guides||[]).filter(g=>!g.fails.length).map(g=>g.spacer),
            primers:!!S.primers, qpcr:!!S.qpcr};
  });
  add("a second gene leaves neither tab naming the previous one",
      two.gene==="SYNTH2"&&two.pGene==="SYNTH2"&&two.qGene==="SYNTH2",two);
  /* The property is that no spacer belonging to the PREVIOUS gene survives
     beside the new gene's name. Whether the new name resolves at UCSC is a
     separate question - and when it does not, the fields must still not claim
     a guide for it. Asserting "the spacer is one of the new gene's guides"
     made this depend on the stub answering for a second gene name, which it
     does not; the harm reported is the STALE one, and that is what is
     checked. */
  add("...and neither tab keeps the previous gene's spacer beside the new name",
      two.qSeq!==two.before.q&&two.pSeq!==two.before.p,
      {avantP:two.before.p,apresP:two.pSeq,avantQ:two.before.q,apresQ:two.qSeq});
  add("...and when the new gene does yield guides, the spacer is one of them",
      two.ok.length===0||(two.ok.indexOf(two.qSeq)>=0&&two.ok.indexOf(two.pSeq)>=0),
      {pSeq:two.pSeq,qSeq:two.qSeq,ok:two.ok.slice(0,3)});
  add("...and a design computed for the previous gene does not travel with it",
      two.before.primers&&two.before.qpcr&&!two.primers&&!two.qpcr,two);
}

/* Leaving a tab halfway down and coming back used to land at the top, because
   every switch ran scrollTo(0). Measured as a position, not as the absence of
   a call: a scrollTo(0) followed by a restore would satisfy a source check. */
{
  const sc=await pg.evaluate(async()=>{
    const go=async t=>{document.querySelector(`[role="tab"][data-tab="${t}"]`).click();
      await new Promise(r=>setTimeout(r,120));};
    await go("design");
    window.scrollTo(0,Math.min(600,document.body.scrollHeight));
    await new Promise(r=>setTimeout(r,80));
    const left=Math.round(window.scrollY);
    await go("primers");
    const onPrimers=Math.round(window.scrollY);
    await go("design");
    const back=Math.round(window.scrollY);
    /* A tab never opened still starts at the top. */
    await go("method");
    const fresh=Math.round(window.scrollY);
    return {left,onPrimers,back,fresh};
  });
  add("leaving a tab part-way down is a position worth keeping",sc.left>100,sc);
  add("...and coming back puts the reader where they left it",
      Math.abs(sc.back-sc.left)<=2,sc);
  add("...while a tab opened for the first time still starts at the top",
      sc.fresh===0,sc);
}

/* The support box, on a real page with a real language switch. A reader
   exported in French, clicked EN, and the box alone stayed French. The unit
   harness proves the box can re-translate; this proves the SWITCH does it. */
{
  const th=await pg.evaluate(async()=>{
    const T=await import("/js/ui/thanks.js");
    T.resetThanks();
    const fr=[...document.querySelectorAll(".lang button")].find(b=>b.dataset.tab===undefined&&b.dataset.lang==="fr");
    if(fr) fr.click();
    await new Promise(r=>setTimeout(r,200));
    T.thanks(document.getElementById("dlXlsx"));
    await new Promise(r=>setTimeout(r,120));
    const read=()=>{const d=document.querySelector(".thanksdlg");
      return d?d.textContent.replace(/\s+/g," ").trim():null;};
    const avant=read(), tag=(document.querySelector(".thanksdlg")||{}).tagName;
    /* Same guard as tools/smoke.mjs: an engine without ":modal" throws on the
       selector instead of answering false. */
    const modal=(()=>{const d=document.querySelector(".thanksdlg"); if(!d) return false;
      try{ return d.matches(":modal"); }catch(e){ return d.hasAttribute("open"); } })();
    [...document.querySelectorAll(".lang button")].find(b=>b.dataset.lang==="en").click();
    await new Promise(r=>setTimeout(r,400));
    const apres=read();
    const d=document.querySelector(".thanksdlg"); if(d) d.remove();
    T.resetThanks();
    [...document.querySelectorAll(".lang button")].find(b=>b.dataset.lang==="fr").click();
    await new Promise(r=>setTimeout(r,300));
    return {avant,apres,tag,modal};
  });
  add("the support box opens as a modal over the page",
      th.tag==="DIALOG"&&th.modal,th);
  add("...and clicking EN re-translates it where it stands",
      /servi|gratuit/i.test(th.avant||"")&&/help|free/i.test(th.apres||"")
        &&!/servi|gratuit/i.test(th.apres||""),
      {avant:(th.avant||"").slice(0,60),apres:(th.apres||"").slice(0,60)});
}

add("no uncaught exception anywhere in the run",errs.length===0,errs.slice(0,3));
/* And nothing rejected, asked of the page itself. */
{ const stranded=await pg.evaluate(()=>window.__rejFallback||[]);
  const all=rejected.concat(stranded);
  add("no promise rejected unhandled, on any document this run visited",
      all.length===0,all.slice(0,3)); }

await browser.close(); srv.close();
console.log(`\n[${ENGINE}] ${p}/${n} passed`);
process.exit(p===n?0:1);
