/* End-to-end test of the guide-check tab against a synthetic locus.
 *
 * The tab used to assume SpCas9 everywhere: a 20 nt spacer, an NGG PAM three
 * bases downstream, a cut 17 nt in. A SaCas9 or Cas12a guide was therefore
 * told it had no PAM ("unusable"), and given a cut site in the wrong place
 * and so, often, the wrong exon. Nothing in a unit test reaches the rendered
 * verdict, and UCSC is not reachable offline, so window.fetch is stubbed with
 * a locus built here and the real tab is driven through a real browser.
 *
 * Run:  node tools/e2e-guide.mjs        (ENGINE=chromium|firefox|webkit)
 */
import http from "http"; import fs from "fs"; import path from "path";
import {NUCLEASES, scanPAM} from "../js/bio/nucleases.js";
import {RC} from "../js/bio/seq.js";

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

/* A deterministic 6 kb "chromosome" with one two-exon gene on the plus
   strand. Exon 2 is 300 bp of coding sequence, far enough from both ends
   that every nuclease finds sites inside it. */
let rng=20260214;
const rnd=()=>((rng=(rng*1103515245+12345)&0x7fffffff)/0x7fffffff);
const CHR=Array.from({length:6000},()=>"ACGT"[Math.floor(rnd()*4)]).join("");
const GENE={chrom:"chr1",start:1000,end:4000};
const EX=[[1000,1200],[2000,2300],[3500,4000]];   // 0-based half-open
const TX={chrom:"chr1",chromStart:1000,chromEnd:4000,thickStart:1050,thickEnd:3900,
          strand:"+",name:"synth.1",geneName:"SYNTH",transcriptType:"protein_coding",
          blockCount:3,chromStarts:EX.map(e=>e[0]-1000).join(",")+",",
          blockSizes:EX.map(e=>e[1]-e[0]).join(",")+",",tag:"MANE_Select"};

let n=0,p=0;
const add=(name,c,extra="")=>{n++;console.log(`${c?"PASS":"FAIL"} [${ENGINE}] ${name}`+(c?"":"  got "+JSON.stringify(extra)));if(c)p++;};

const browser=await pw[ENGINE].launch();
const pg=await browser.newPage();
const errs=[];
pg.on("pageerror",e=>errs.push(String(e)));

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

await pg.addInitScript(({CHR,TX,GENE})=>{
  window.__CHR=CHR;
  window.fetch=async(url)=>{
    const u=new URL(String(url));
    const q=u.searchParams, body={};
    if(u.pathname==="/search"){
      body.positionMatches=[{matches:[{posName:q.get("search"),
        position:`${GENE.chrom}:${GENE.start+1}-${GENE.end}`}]}];
    }else if(u.pathname==="/getData/track"){
      const t=q.get("track");
      body[t]= t==="knownGene" ? [TX] : [];
    }else if(u.pathname==="/getData/sequence"){
      body.dna=CHR.slice(+q.get("start"),+q.get("end"));
    }
    return {ok:true,status:200,json:async()=>body};
  };
},{CHR,TX,GENE});

await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});
await pg.click('[data-tab="guide"]');

/* One guide per nuclease, taken from inside exon 2 on each strand, with the
   PAM and the cut coordinate derived by scanPAM here in node - an
   independent implementation from the one the page runs. */
for(const key of Object.keys(NUCLEASES)){
  const nz=NUCLEASES[key];
  /* A minus-strand guide's spacer is written on the minus strand, so it
     appears in CHR only as its reverse complement. What has to be unique is
     the site, counted across both orientations together. */
  const count=s=>{let c=0;for(let i=CHR.indexOf(s);i>=0;i=CHR.indexOf(s,i+1))c++;return c;};
  const sites=scanPAM(CHR,0,2000,2300,key)
    .filter(g=>count(g.spacer)+count(RC(g.spacer))===1&&g.cut<2300);
  for(const strand of ["+","-"]){
    const site=sites.find(g=>g.strand===strand);
    if(!site){ add(`${nz.label} ${strand}: a test site exists`,false); continue; }
    const out=await pg.evaluate(async({sp,key,gene})=>{
      document.getElementById("revGene").value=gene;
      document.getElementById("revNuc").value=key;
      document.getElementById("revSeq").value=sp;
      document.getElementById("goRev").click();
      for(let i=0;i<60&&document.getElementById("goRev").disabled;i++)
        await new Promise(r=>setTimeout(r,50));
      await new Promise(r=>setTimeout(r,80));
      const el=document.getElementById("revOut");
      const tgt=document.getElementById("revCrispor");
      return {html:el.innerHTML,text:el.textContent,
              target:tgt?tgt.value:null,
              rev:window.__crisprDesign&&window.__crisprDesign.S
                  ? JSON.parse(JSON.stringify(window.__crisprDesign.S.rev||null)) : null};
    },{sp:site.spacer,key,gene:"SYNTH"});

    add(`${nz.label} ${strand}: the tab produced a verdict`,
        /Conclusion/i.test(out.text),out.text.slice(0,120));
    add(`${nz.label} ${strand}: the genomic PAM is read on the right side`,
        !!out.rev&&out.rev.pam===site.pam,{got:out.rev&&out.rev.pam,want:site.pam});
    /* The protospacer the tab tells the reader to paste into CRISPOR. It was
       built as spacer+pam for every nuclease, so a Cas12a reader was handed a
       27-mer with the motif on the wrong end - not the site they designed,
       and CRISPOR would have answered about a different one. Asserted on the
       value in the box, per nuclease, because the rule differs by nuclease
       and a check on SpCas9 alone passes either way. */
    add(`${nz.label} ${strand}: the target to paste carries the whole site`,
        out.target===(nz.side===5 ? site.pam+site.spacer : site.spacer+site.pam),
        {got:out.target,spacer:site.spacer,pam:site.pam,side:nz.side});
    add(`${nz.label} ${strand}: ...with the PAM on the end this nuclease puts it`,
        !!out.target&&(nz.side===5 ? out.target.startsWith(site.pam)
                                   : out.target.endsWith(site.pam)),
        {got:out.target,pam:site.pam,side:nz.side});

    add(`${nz.label} ${strand}: the PAM is accepted, not called unusable`,
        !!out.rev&&out.rev.validPam===true&&!/inutilisable|unusable/i.test(out.text),
        out.text.slice(0,160));
    add(`${nz.label} ${strand}: the cut site matches scanPAM`,
        !!out.rev&&out.rev.cut===site.cut,{got:out.rev&&out.rev.cut,want:site.cut});
    add(`${nz.label} ${strand}: the cut is placed inside exon 2`,
        !!out.rev&&out.rev.exon===2,{got:out.rev&&out.rev.exon});
    add(`${nz.label} ${strand}: the spacer is read at its own length`,
        !!out.rev&&out.rev.spacer.length===nz.spacer,
        {got:out.rev&&out.rev.spacer.length,want:nz.spacer});
  }
}

/* The boundary itself. UCSC exon ends are exclusive, so a cut landing on
   exon.end is the first base of the intron and must be reported as outside
   the exon - not as "exon 2", which is what <=e.end did. scanPAM is now
   half-open too, so no such guide is offered as exonic in the first place. */
const atEnd=scanPAM(CHR,0,2000,2301,"spry").filter(g=>g.cut===2300);
add("a site cutting exactly at exon.end exists in the fixture",atEnd.length>0,atEnd.length);
if(atEnd.length){
  const b=await pg.evaluate(async({sp})=>{
    document.getElementById("revNuc").value="spry";
    document.getElementById("revSeq").value=sp;
    document.getElementById("goRev").click();
    for(let i=0;i<60&&document.getElementById("goRev").disabled;i++) await new Promise(r=>setTimeout(r,50));
    await new Promise(r=>setTimeout(r,80));
    return window.__crisprDesign.S.rev;
  },{sp:atEnd[0].spacer});
  add("...and the guide check places it outside the exon, not in exon 2",
      b&&b.exon===null,{exon:b&&b.exon,cut:b&&b.cut});
}
add("scanPAM no longer offers that site as an exonic guide",
    scanPAM(CHR,0,2000,2300,"spry").every(g=>g.cut<2300),
    scanPAM(CHR,0,2000,2300,"spry").filter(g=>g.cut>=2300).map(g=>g.cut));

/* A spacer present twice must say so rather than describe the first copy in
   silence. The duplicate is planted inside exon 2, outside any PAM context,
   so only the occurrence count is under test. */
const dup=CHR.slice(2100,2120);
const twice=CHR.slice(0,2250)+dup+CHR.slice(2270);
/* This used to swap the chromosome inside the live page and re-ask the same
   question. js/data/ucsc.js now remembers one answer per URL for the life of
   the page, so the second chromosome was never fetched and this case read
   the first one - a real regression in the HARNESS, not in the page: no
   server changes hg38 under an open tab, and a fixture that does is testing
   something no user can do. A different genome is a new page, so it is
   installed the way the first one was and the page is reloaded. */
await pg.addInitScript(c=>{
  window.__CHR=c;
  const f=window.fetch;
  window.fetch=async(url)=>{
    const u=new URL(String(url));
    if(u.pathname==="/getData/sequence")
      return {ok:true,status:200,json:async()=>({dna:c.slice(+u.searchParams.get("start"),+u.searchParams.get("end"))})};
    return f(url);
  };
},twice);
/* The guide-check tab renders the CRISPOR block ALONE until a file has been
 * read: the table and the conclusion rest on the locus alone, so they wait for
 * the genome-wide search rather than offering a verdict on half the data.
 * Every case below that reads the table therefore loads one first, and loads
 * it through the real input - setInputFiles fires the same change event a user
 * does, so fileToText, guideRows, lookupRow and metaMismatch all run on the
 * way. The file carries no "# Genome" header, so there is no assembly to
 * check, which is what this harness wants: a synthetic chromosome has no
 * assembly name to agree with. */
const loadSpec=async(spacer)=>{
  await pg.setInputFiles("#revCrisporFile",{
    name:"guides_synth.tsv", mimeType:"text/tab-separated-values",
    buffer:Buffer.from("guideId\ttargetSeq\tmitSpecScore\tcfdSpecScore\tDoench '16-Score\n"+
                       "1\t"+spacer+"AGG\t88\t91\t61\n")});
  await pg.waitForFunction(()=>!!document.querySelector("#revOut .well table"),
                           null,{timeout:8000});
};

await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});
await pg.click('[data-tab="guide"]');
await pg.evaluate(async sp=>{
  /* The reload emptied the form, so this case fills it itself rather than
     inheriting whatever a previous case happened to leave behind. */
  document.getElementById("revGene").value="SYNTH";
  document.getElementById("revSeq").value=sp;
  document.getElementById("revNuc").value="wt";
  document.getElementById("goRev").click();
  for(let i=0;i<60&&document.getElementById("goRev").disabled;i++) await new Promise(r=>setTimeout(r,50));
  await new Promise(r=>setTimeout(r,80));
},dup);
/* The gate, measured where it happens. Before any file: the CRISPOR block and
   nothing else - no table, no Conclusion, and a line saying why rather than a
   blank. After one: both appear. Asserted on the live DOM rather than on the
   source, because "the table is hidden" is a statement about the page. */
const beforeSpec=await pg.evaluate(()=>{
  const o=document.getElementById("revOut"), t=o.textContent||"";
  return {table:!!o.querySelector(".well table"),
          conclusion:/Conclusion\s*:/.test(t),
          zones:o.querySelectorAll("label.drop").length,
          xl:o.querySelectorAll("[data-xl]").length,
          explains:/afficheront d\u00e8s qu|appear as soon as a file/.test(t)};
});
add("before any CRISPOR file, the table and the conclusion are not shown",
    !beforeSpec.table&&!beforeSpec.conclusion,beforeSpec);
add("...and the page says why, instead of looking empty",
    beforeSpec.explains&&beforeSpec.zones>=2,beforeSpec);

/* The CRISPOR hand-over, measured on the RENDERED page. The unit assertions
   can only say the sentence sits in the prefilled branch of the source; they
   pass with the link forced to null, because the branch is still written.
   Whether the reader ever reaches it is a statement about the page. */
const revLink=await pg.evaluate(()=>{
  const o=document.getElementById("revOut");
  const a=[...o.querySelectorAll("a")].find(x=>/crispor\.gi\.ucsc\.edu/.test(x.href));
  if(!a) return {found:false};
  const u=new URL(a.href);
  return {found:true, path:u.origin+u.pathname,
          org:u.searchParams.get("org"),
          seqLen:(u.searchParams.get("seq")||"").length,
          pam:u.searchParams.get("pam"), pos:u.searchParams.get("pos"),
          says:/Rien ne se lance|Nothing runs when it opens/.test(o.textContent||"")};
});
add("guide-check offers a prefilled CRISPOR form",
    revLink.found&&revLink.path==="https://crispor.gi.ucsc.edu/crispor.py"
    &&revLink.org==="hg38"&&revLink.seqLen>0,revLink);
/* The rule: pam is what makes CRISPOR run, pos too. Neither may be there. */
add("...carrying neither pam nor pos, so nothing starts on opening",
    revLink.found&&revLink.pam===null&&revLink.pos===null,revLink);
add("...and the reader is told so, on the page itself",
    revLink.says===true,revLink);
/* ...and the export they reach carries a verdict with nothing loaded. The
   unit assertion for this counts assignments of S.rev in the source, which a
   later `if(!loaded) S.rev.verdict=""` satisfies while breaking the workbook
   in exactly the state the gate introduces. Read the value instead. */
const revBefore=await pg.evaluate(async()=>{
  const {S}=await import("/js/core/state.js");
  return S.rev?{verdict:S.rev.verdict,spacer:S.rev.spacer,gene:S.rev.gene,cut:S.rev.cut}:null;
});
add("...and S.rev carries a usable verdict with no file loaded",
    !!revBefore&&!!revBefore.verdict&&!!revBefore.spacer&&revBefore.cut!=null,revBefore);
/* Where the reader is looking must survive the redraw.
   This used to need compensating: the table, the verdict and the FORECasT
   block were inserted ABOVE the zone just used, so the page grew by several
   hundred pixels above the scroll position and the zone dropped out of view -
   measured in Chrome at 949 px, the Off-targets zone going from 434 to 1325
   while the page grew 919, which reads as the page jumping to the top.
   The results now render BELOW the step that produces them, so nothing above
   the zone changes size and there is nothing to compensate. The assertion
   stays, and is now a statement that the order is right rather than that the
   arithmetic is: break the order and it fails again. */
const zoneTopBefore=await pg.evaluate(()=>{
  const z=document.getElementById("revDropGuides");
  z.scrollIntoView({block:"center"});
  return Math.round(z.getBoundingClientRect().top);
});
await loadSpec(dup);
const scrollKept=await pg.evaluate(()=>({
  top:Math.round(document.getElementById("revDropGuides").getBoundingClientRect().top),
  h:window.innerHeight}));
add("the zone a file was dropped on stays where it was on screen",
    Math.abs(scrollKept.top-zoneTopBefore)<=2&&scrollKept.top>0&&scrollKept.top<scrollKept.h,
    {before:zoneTopBefore,after:scrollKept});
const afterSpec=await pg.evaluate(()=>{
  const o=document.getElementById("revOut"), t=o.textContent||"";
  return {table:!!o.querySelector(".well table"),
          conclusion:/Conclusion\s*:/.test(t),
          stillSaysNotAssessed:/Sp\u00e9cificit\u00e9 non \u00e9valu\u00e9e|Specificity not assessed/.test(t),
          cfdSpelledOut:/Cutting Frequency Determination/.test(t)};
});
add("...and loading one brings them both out",
    afterSpec.table&&afterSpec.conclusion,afterSpec);
add("...without the conclusion still calling specificity unassessed",
    !afterSpec.stillSaysNotAssessed,afterSpec);
add("...and CFD is spelled out somewhere the reader can see it",
    afterSpec.cfdSpelledOut,afterSpec);

/* Reading order and growth order agree. Asserted as document order rather
   than as pixels, because that is the rule: the answer belongs under the step
   that produced it. Reported as "the window moves up to display the results".
   compareDocumentPosition returns DOCUMENT_POSITION_FOLLOWING (4) when the
   table comes after the zone. */
const order=await pg.evaluate(()=>{
  const z=document.getElementById("revDropGuides");
  const t=document.getElementById("revTable");
  if(!z||!t) return {zone:!!z,table:!!t,follows:null};
  return {zone:true,table:true,
          follows:!!(z.compareDocumentPosition(t)&Node.DOCUMENT_POSITION_FOLLOWING),
          zoneTop:Math.round(z.getBoundingClientRect().top),
          tableTop:Math.round(t.getBoundingClientRect().top)};
});
add("the results sit below the step that produced them, not above it",
    order.follows===true,order);
add("...on screen as well as in the markup",
    order.tableTop>order.zoneTop,order);

/* The SECOND file is the other half of the verdict - the Guides file carries
   CFD and MIT, the Off-targets file the per-mismatch breakdown - so once both
   are in there is nothing left to drop on, and holding the reader at an empty
   drop zone keeps them away from the answer. Reported: "when the two files are
   uploaded, go up to the conclusion table".
   Measured as a real position on screen, not as a call being made: the first
   version of the neighbouring assertion counted scrollBy calls and a pair of
   no-ops satisfied it. */
{
  const before=await pg.evaluate(()=>{
    const z=document.getElementById("revDropOt");
    if(z) z.scrollIntoView({block:"center"});
    const t=document.getElementById("revTable");
    return {table:t?Math.round(t.getBoundingClientRect().top):null, h:window.innerHeight};
  });
  /* Direction-agnostic on purpose. This read `before.table < 0`, which was
     true only because the old layout put the table ABOVE the drop zones and
     so off the top of the screen; the rule it was guarding is that the second
     file TAKES THE READER TO THE CONCLUSION, and that is the same rule
     whichever side of the zones the table sits on. With the results now
     below, the move is downward and the old form failed on a layout change
     that did not touch the behaviour it was about. */
  add("with one file in, the conclusion table is not already in place",
      before.table!=null&&Math.abs(before.table)>40,before);
  await pg.setInputFiles("#revOtFile",{
    name:"offtargets_synth.tsv", mimeType:"text/tab-separated-values",
    buffer:Buffer.from("guideId\tguideSeq\tofftargetSeq\tmismatchPos\tmismatchCount\t"+
      "mitOfftargetScore\tcfdOfftargetScore\tchrom\tstart\tend\tstrand\tlocusDesc\n"+
      [3,3,4].map((mm,i)=>"1\t"+dup+"AGG\tAAAACCCCGGGGTTTTACGT\t....\t"+mm+
        "\t0.1\t0.2\tchrS\t"+(1000+i)+"\t"+(1020+i)+"\t+\tintergenic").join("\n")+"\n")});
  await pg.waitForFunction(()=>{const e=document.getElementById("otFileNameRev")||
    document.getElementById("revOtFileName"); return e&&!e.hidden;},null,{timeout:8000})
    .catch(()=>{});
  await pg.waitForTimeout(250);
  const after=await pg.evaluate(()=>{
    const t=document.getElementById("revTable");
    return {table:t?Math.round(t.getBoundingClientRect().top):null,
            h:window.innerHeight, y:Math.round(window.scrollY)};
  });
  add("...and once the second file is in, the page goes to the conclusion table",
      after.table!=null&&after.table>=-4&&after.table<=4,{before,after});
  add("...which is a move, not the page already happening to be there",
      before.table!=null&&after.table!=null
      &&Math.abs(after.table-before.table)>40,{before,after});
}
/* Gating the table took the export buttons with it on the first attempt:
   xlRow() IS the two [data-xl] controls, and it sat inside the gated branch,
   so S.rev was fully built and had no way out. Measured on the DOM, in the
   state where it went wrong. */
add("the export buttons are reachable before any file is loaded",
    beforeSpec.xl===2,beforeSpec);
/* The headline of this change - the guide-check tab takes a dragged file -
   was pinned by counting wireDrop() call sites, which two no-op handlers
   satisfy. Dispatch a real drop and read what it produced. */
const dropped=await pg.evaluate(async sp=>{
  const zone=document.getElementById("revDropGuides");
  const dt=new DataTransfer();
  dt.items.add(new File(["guideId\ttargetSeq\tmitSpecScore\tcfdSpecScore\n1\t"+sp+"AGG\t77\t81\n"],
                        "dragged.tsv",{type:"text/tab-separated-values"}));
  zone.dispatchEvent(new DragEvent("drop",{bubbles:true,cancelable:true,dataTransfer:dt}));
  for(let i=0;i<60;i++){ await new Promise(r=>setTimeout(r,50));
    if(document.querySelector("#revOut .well table")) break; }
  return {table:!!document.querySelector("#revOut .well table"),
          name:(document.getElementById("revGuidesName")||{}).textContent||""};
},dup);
add("a file DROPPED on the zone is read, not only a clicked one",
    dropped.table&&/dragged\.tsv/.test(dropped.name),dropped);
/* ...and a re-run of the SAME guide keeps what was loaded. Clearing
   S.revSpec unconditionally was harmless while the table was drawn anyway;
   with the table waiting on a file it blanked the page, so touching the
   Délivrance selector - which exists on this tab so the T-run and first-base
   rows can be compared between deliveries - cost both files. */
const nameBeforeReRun=await pg.evaluate(()=>
  (document.getElementById("revGuidesName")||{}).textContent||"");
const reRun=await pg.evaluate(async()=>{
  const sel=document.getElementById("revDeliv");
  sel.value=[...sel.options].map(o=>o.value).find(v=>v!==sel.value)||sel.value;
  document.getElementById("goRev").click();
  for(let i=0;i<80&&document.getElementById("goRev").disabled;i++) await new Promise(r=>setTimeout(r,50));
  await new Promise(r=>setTimeout(r,120));
  const o=document.getElementById("revOut");
  return {table:!!o.querySelector(".well table"),
          xl:o.querySelectorAll("[data-xl]").length,
          name:(document.getElementById("revGuidesName")||{}).textContent||""};
});
/* Whatever was loaded last, not a particular filename: the drop case above
   legitimately replaces it, and pinning the name made a correct test fail. */
add("re-running the same guide keeps the loaded file and the table",
    reRun.table&&reRun.xl===2&&!!reRun.name&&reRun.name===nameBeforeReRun,
    {reRun,nameBeforeReRun});
/* ...but a DIFFERENT guide must not inherit it: the file is matched on the
   spacer, so it stops describing what is on screen. Asserted on S.revSpec
   rather than on the DOM, because a one-base-different spacer may not locate
   at all in this synthetic chromosome - and then an empty pane would pass
   the DOM check for entirely the wrong reason. */
const other=await pg.evaluate(async sp=>{
  const {S}=await import("/js/core/state.js");
  document.getElementById("revSeq").value=sp;
  document.getElementById("goRev").click();
  for(let i=0;i<80&&document.getElementById("goRev").disabled;i++) await new Promise(r=>setTimeout(r,50));
  await new Promise(r=>setTimeout(r,120));
  return {spec:S.revSpec===null,
          name:(document.getElementById("revGuidesName")||{}).textContent||""};
},"A"+dup.slice(1));
add("...while a different guide does not inherit it",
    other.spec&&!other.name,other);
/* Put the pane back the way the cases below expect to find it. The altered
   spacer does not locate in this synthetic chromosome, so leaving it there
   hands the next six assertions an error pane and they fail for a reason
   that has nothing to do with what they test. */
await pg.evaluate(async sp=>{
  document.getElementById("revSeq").value=sp;
  document.getElementById("goRev").click();
  for(let i=0;i<80&&document.getElementById("goRev").disabled;i++) await new Promise(r=>setTimeout(r,50));
  await new Promise(r=>setTimeout(r,120));
},dup);
await loadSpec(dup);
const dupOut=await pg.evaluate(()=>document.getElementById("revOut").textContent);
add("a spacer occurring twice in the locus is reported as such",
    /2 occurrences/.test(dupOut),dupOut.slice(0,200));

/* ---------- the result must follow the language, like every other tab ----
 * js/core/tips.js applyLang redraws ten things on a language switch, and six
 * tabs that hold a result. This one is not among them: js/tabs/guide.js
 * exports no render function - revLookup builds its output inline - so
 * S.rev is set and never read again. Run a check in French, switch to
 * English, and the whole result pane stays French while the chrome around it
 * changes. Written BEFORE the fix, and it fails before it. */
const lang=await pg.evaluate(async()=>{
  const out=()=>document.getElementById("revOut").textContent||"";
  /* "Conclusion" is spelled the same in both languages in this file, so it
     cannot be a French marker - my first version used it and reported the
     English render as still French. Markers are words that exist in one
     language only. */
  const FRW=/réserve|Bon guide|Inutilisable tel quel|Spécificité non évaluée|Site de coupure|Exon touché|Première base/;
  const ENW=/Usable with|Good guide|Unusable as is|Specificity not assessed|Cut site|Exon hit|First base/;
  const sample=t=>({len:t.length,fr:FRW.test(t),en:ENW.test(t),
    reste:(t.match(FRW)||[""])[0]});
  const before=sample(out());
  document.querySelector('[data-lang="en"]').click();
  await new Promise(r=>setTimeout(r,250));
  const after=sample(out());
  document.querySelector('[data-lang="fr"]').click();
  await new Promise(r=>setTimeout(r,150));
  const back=sample(out());
  return {before,after,back};
});
add("the guide check really produced a French result first",
    lang.before.fr&&!lang.before.en,JSON.stringify(lang.before));
add("...and switching to English translates it, like every other tab",
    lang.after.en&&!lang.after.fr,JSON.stringify(lang.after));
add("...and switching back returns it to French",
    lang.back.fr&&!lang.back.en,JSON.stringify(lang.back));

/* The same defect on the other surface: js/io/export.js reads R.sense,
   R.verdict and R.bl/iss/nt out of S.rev, so before this fix an Excel sheet
   exported in English carried "sens du gene" and "Utilisable avec reserves"
   - the language the CHECK was run in. S.rev is rebuilt by the same closure,
   so it now follows too. Asserted on the state the exporter actually reads. */
const revState=await pg.evaluate(async()=>{
  const S=window.__crisprDesign.S;
  const snap=()=>({verdict:S.rev&&S.rev.verdict, sense:S.rev&&S.rev.sense,
                   nt0:S.rev&&S.rev.nt&&S.rev.nt[0]});
  const fr=snap();
  document.querySelector('[data-lang="en"]').click();
  await new Promise(r=>setTimeout(r,250));
  const en=snap();
  document.querySelector('[data-lang="fr"]').click();
  await new Promise(r=>setTimeout(r,150));
  return {fr,en};
});
add("the exporter's state carries a verdict in the language of the moment",
    !!revState.fr.verdict&&!!revState.en.verdict
    &&revState.fr.verdict!==revState.en.verdict,
    JSON.stringify({fr:revState.fr.verdict,en:revState.en.verdict}));
add("...and so do the orientation and the reasons it lists",
    revState.fr.sense!==revState.en.sense&&revState.fr.nt0!==revState.en.nt0,
    JSON.stringify({senseFr:revState.fr.sense,senseEn:revState.en.sense}));

add("no uncaught exception anywhere in the run",errs.length===0,errs.slice(0,3));

/* And nothing rejected, asked of the page itself. */
{ const stranded=await pg.evaluate(()=>window.__rejFallback||[]);
  const all=rejected.concat(stranded);
  add("no promise rejected unhandled, on any document this run visited",
      all.length===0,all.slice(0,3)); }

/* ---------- a specificity file has to cover the PAM it is read against ----
 * Found by an outside review. js/io/crispor.js passes the configured PAM to
 * metaMismatch and refuses a file computed under a narrower one; this tab
 * built its `want` without a pam at all, and metaMismatch's PAM branch
 * requires want.pam to run. So a CRISPOR file computed for NGG was accepted
 * as the specificity of an SpG guide, whose PAM is NGN: the on-target site
 * matches either way - an NGG site IS an NGN site - so no sequence check can
 * see it, while most of that guide's off-target space was never searched.
 * CFD and MIT scores, and "0 mismatches", were then shown as assessed.
 * The second half is retention: the loaded file survives a re-run, by
 * design, so that the Delivrance and Nuclease selectors can be moved without
 * re-dropping. That reasoning holds for delivery and not for the PAM, so the
 * file is now re-judged when the nuclease changes - kept when the search was
 * WIDER, let go with a sentence when it was narrower. */
{
  const specFile=(pam,sp)=>
    `# Genome\thg38\n# Position\tchr1:1001-4400\n# PAM\t${pam}\n`+
    `guideId\ttargetSeq\tmitSpecScore\tcfdSpecScore\n1\t${sp}AGG\t95\t95\n`;
  const drop=async(pam,nuc,sp)=>pg.evaluate(async({pam,nuc,sp,body})=>{
    const {S}=await import("/js/core/state.js");
    document.getElementById("revNuc").value=nuc;
    document.getElementById("revSeq").value=sp;
    document.getElementById("goRev").click();
    for(let i=0;i<80&&document.getElementById("goRev").disabled;i++) await new Promise(r=>setTimeout(r,50));
    await new Promise(r=>setTimeout(r,120));
    /* Start from nothing. Earlier cases in this harness leave a file loaded
       for this same spacer, and the identity that decides retention is the
       gene, the spacer and the species - so it survives into these cases and
       a REFUSED file then reads as loaded:true, because the loaded one is
       the old one. The first version of this assertion measured exactly
       that and failed for a reason that had nothing to do with the PAM. */
    S.revSpec=null;
    const zone=document.getElementById("revDropGuides");
    const dt=new DataTransfer();
    dt.items.add(new File([body],"spec.tsv",{type:"text/tab-separated-values"}));
    zone.dispatchEvent(new DragEvent("drop",{bubbles:true,cancelable:true,dataTransfer:dt}));
    for(let i=0;i<60;i++){ await new Promise(r=>setTimeout(r,50));
      if(S.revSpec&&S.revSpec.loaded) break; }
    await new Promise(r=>setTimeout(r,120));
    return {loaded:!!(S.revSpec&&S.revSpec.loaded),
            pam:S.revSpec&&S.revSpec.pamGuides,
            status:(document.getElementById("stRev")||{}).textContent||""};
  },{pam,nuc,sp,body:specFile(pam,sp)});

  const narrow=await drop("NGG","spg",dup);
  add("an NGG file is refused for an SpG guide, whose PAM is NGN",
      !narrow.loaded,narrow);
  add("...and the refusal says it was the PAM, not the locus",
      /PAM/i.test(narrow.status)&&!/undefined|NaN/.test(narrow.status),
      narrow.status.slice(0,160));

  const exact=await drop("NGG","wt",dup);
  add("...while the same file is accepted for an NGG nuclease",exact.loaded,exact);

  const wider=await drop("NRN","wt",dup);
  add("...and so is a file searched under a WIDER PAM",wider.loaded,wider);

  /* Retention: loaded under wt, then the nuclease moves to one this search
     does not cover. */
  await drop("NGG","wt",dup);
  const after=await pg.evaluate(async()=>{
    const {S}=await import("/js/core/state.js");
    document.getElementById("revNuc").value="spry";
    document.getElementById("goRev").click();
    for(let i=0;i<80&&document.getElementById("goRev").disabled;i++) await new Promise(r=>setTimeout(r,50));
    await new Promise(r=>setTimeout(r,150));
    return {kept:!!(S.revSpec&&S.revSpec.loaded),
            said:(document.getElementById("revOut")||{}).textContent||""};
  });
  add("a loaded NGG search is not reused when the nuclease becomes SpRY",
      !after.kept,after.kept);
  add("...and the page says why it let the file go",
      /PAM/i.test(after.said),after.said.slice(0,200));
}

/* ---------- a full Cas12a footprint is read as a footprint ----------
 * Found by an outside review. Two readings of a pasted sequence are tried
 * against the genome and the first that LOCATES wins - but for Cas12a both
 * locate: the first 23 bases of a genuine TTTV+spacer footprint are part of
 * the same stretch of chromosome, so the bare-spacer reading, which is
 * tried first, always won. The page then reported a spacer shifted by the
 * four PAM bases, a PAM it marked unusable, and a cut 4 nt off.
 * The oracle is scanPAM on the same chromosome, not the page's own answer. */
{
  const site=scanPAM(CHR,0,1200,3000,"cas12a")[0];
  const foot=site.pam+site.spacer;
  const r=await pg.evaluate(async({foot})=>{
    document.getElementById("revNuc").value="cas12a";
    document.getElementById("revSeq").value=foot;
    document.getElementById("goRev").click();
    for(let i=0;i<120&&document.getElementById("goRev").disabled;i++) await new Promise(r=>setTimeout(r,50));
    await new Promise(r=>setTimeout(r,150));
    const {S}=await import("/js/core/state.js");
    return S.rev?{spacer:S.rev.spacer,pam:S.rev.pam,cut:S.rev.cut,valid:S.rev.validPam}:null;
  },{foot});
  add("a pasted Cas12a footprint is read PAM-first, not as a shifted spacer",
      !!r&&r.spacer===site.spacer,{got:r&&r.spacer,want:site.spacer});
  add("...so the PAM it reports is the real one, and usable",
      !!r&&r.pam===site.pam&&r.valid!==false,{got:r&&r.pam,want:site.pam});
  add("...and the cut is where scanPAM puts it",
      !!r&&r.cut===site.cut,{got:r&&r.cut,want:site.cut});
  /* A bare spacer still works: the footprint reading is preferred, not required. */
  const bare=await pg.evaluate(async({sp})=>{
    document.getElementById("revSeq").value=sp;
    document.getElementById("goRev").click();
    for(let i=0;i<120&&document.getElementById("goRev").disabled;i++) await new Promise(r=>setTimeout(r,50));
    await new Promise(r=>setTimeout(r,150));
    const {S}=await import("/js/core/state.js");
    return S.rev?{spacer:S.rev.spacer,cut:S.rev.cut}:null;
  },{sp:site.spacer});
  add("...while a bare Cas12a spacer still reads as itself",
      !!bare&&bare.spacer===site.spacer&&bare.cut===site.cut,{bare,want:site.cut});
}

/* ---------- changing the shared floor redraws once, not forever ----------
 * The fix for "the two floor controls disagree" registered each view's
 * redraw in a Set, and wireExonFloor runs on EVERY draw with a fresh
 * closure - so the registry grew by one per redraw, and the change handler
 * iterated it live while the callbacks it invoked redrew and registered
 * again. A live Set visits what is added during iteration, so one change
 * event fed itself: 65,537 calls in a node probe, a frozen page in a
 * browser. Found by an outside review the day after.
 * Counted, not timed: a watchdog on wall-clock would pass on a fast machine
 * and fail on a slow one, and what went wrong is a number of calls. */
{
  const r=await pg.evaluate(async()=>{
    const {S}=await import("/js/core/state.js");
    if(!S.revDraw) return {skip:"no guide result on screen"};
    let calls=0;
    const real=S.revDraw;
    S.revDraw=(...a)=>{ calls++; if(calls>250) throw new Error("runaway"); return real(...a); };
    const sel=document.getElementById("exonMinRev");
    const other=[...sel.options].map(o=>o.value).find(v=>v!==sel.value);
    sel.value=other;
    let threw=null;
    try{ sel.dispatchEvent(new Event("change",{bubbles:true})); }
    catch(e){ threw=String(e.message); }
    await new Promise(r=>setTimeout(r,200));
    S.revDraw=real;
    return {calls,threw,floor:S.exonMin,shown:sel.value};
  });
  if(r.skip) add("a guide result is on screen for the floor test",false,r);
  else{
    add("one change of the shared floor redraws the guide view a bounded number of times",
        !r.threw&&r.calls<=4,r);
    add("...and it does redraw at least once",r.calls>=1,r);
    add("...and the value it redrew against is the one now shown",
        String(r.floor)===String(r.shown)||(r.floor===null&&r.shown==="0"),r);
  }
}

/* ---------- removing a file takes what it said with it ----------
 * Found by an outside review reading the diff that fixed the shared PAM
 * field the day before. That fix made the PAM per slot and never taught the
 * removal handler about it, so a departed file's PAM - and its genome and
 * locus checks - stayed in state. A later nuclease change then judged the
 * REMAINING file on the header of the file that was gone and discarded it.
 * The control is the assertion above: an NGG file that is STILL THERE must
 * still be let go when the nuclease outgrows it. Both halves, or this
 * passes by simply never letting anything go. */
{
  const site=scanPAM(CHR,0,1200,3000,"wt")[0];
  const sp=site.spacer;
  const pos=`${GENE.chrom}:${GENE.start+1}-${GENE.end}`;
  const guides=`# Genome\thg38\n# Position\t${pos}\n# PAM\tNGG\n`+
               `guideId\ttargetSeq\tmitSpecScore\tcfdSpecScore\n1\t${sp}${site.pam}\t95\t95\n`;
  const offt=`# Genome\thg38\n# Position\t${pos}\n`+
             `guideSeq\tmismatchCount\tlocusDesc\tcfdOfftargetScore\n${sp}${site.pam}\t2\texon:KRT5\t0.21\n`;
  const r=await pg.evaluate(async({sp,guides,offt})=>{
    const {S}=await import("/js/core/state.js");
    const sleep=ms=>new Promise(r=>setTimeout(r,ms));
    document.getElementById("revNuc").value="wt";
    document.getElementById("revSeq").value=sp;
    document.getElementById("goRev").click();
    for(let i=0;i<120&&document.getElementById("goRev").disabled;i++) await sleep(50);
    await sleep(150);
    S.revSpec=null;
    const drop=async(zone,body,name)=>{
      const dt=new DataTransfer();
      dt.items.add(new File([body],name,{type:"text/tab-separated-values"}));
      document.getElementById(zone).dispatchEvent(
        new DragEvent("drop",{bubbles:true,cancelable:true,dataTransfer:dt}));
      await sleep(400);
    };
    await drop("revDropGuides",guides,"guides.tsv");
    await drop("revDropOt",offt,"offt.tsv");
    const both=S.revSpec&&{pamGuides:S.revSpec.pamGuides,nameOfft:S.revSpec.nameOfft,
                           checkedGuides:!!S.revSpec.checkedGuides};
    const clr=document.getElementById("revClrGuides");
    if(!clr) return {both,noClear:true};
    clr.click();
    await sleep(300);
    const gone=S.revSpec&&{pamGuides:S.revSpec.pamGuides,checkedGuides:S.revSpec.checkedGuides,
                           nameGuides:S.revSpec.nameGuides,nameOfft:S.revSpec.nameOfft};
    document.getElementById("revNuc").value="spry";
    document.getElementById("goRev").click();
    for(let i=0;i<120&&document.getElementById("goRev").disabled;i++) await sleep(50);
    await sleep(200);
    return {both,gone,kept:!!(S.revSpec&&S.revSpec.nameOfft)};
  },{sp,guides,offt});
  add("both files load, the guides file recording the PAM it was searched under",
      !!r.both&&r.both.pamGuides==="NGG"&&r.both.nameOfft==="offt.tsv"&&r.both.checkedGuides===true,r.both);
  add("removing the guides file clears the PAM it recorded",
      !!r.gone&&r.gone.pamGuides===null,r.gone||r);
  add("...and the genome and locus checks it established",
      !!r.gone&&r.gone.checkedGuides===null,r.gone||r);
  add("...while leaving the off-targets file untouched",
      !!r.gone&&r.gone.nameOfft==="offt.tsv"&&r.gone.nameGuides===null,r.gone||r);
  add("so a later nuclease change does not judge what is left on the departed file's PAM",
      r.kept===true,r);
}

await browser.close(); srv.close();
console.log(`\n[${ENGINE}] ${p}/${n} passed`);
process.exit(p===n?0:1);
