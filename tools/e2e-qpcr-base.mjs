/* Two claims that are only worth making if they are true on the bench.
 *
 * RT-qPCR: "these primers sit on the spliced mRNA, downstream of the premature
 * stop, and straddle an exon-exon junction so leftover genomic DNA is not
 * amplified". The oracle splices the transcript itself from the exon table,
 * finds both primers in it, and checks the junction really falls where the
 * amplicon can see it - and that the genomic product would be larger by a
 * whole intron, which is the entire reason for the design.
 *
 * Base editing: "the target base is at position N of this spacer, inside the
 * editing window, with these bystanders, and converting it makes codon K a
 * stop". The oracle converts the base itself, re-splices the CDS and checks
 * the codon really became a stop.
 *
 * Both rebuild the biology from the raw sequence rather than re-reading the
 * code that produced the claim.
 *
 * Run:  node tools/e2e-qpcr-base.mjs        (ENGINE=chromium|firefox|webkit)
 */
import http from "http"; import fs from "fs"; import path from "path";
import {RC} from "../js/bio/seq.js";
import {scanPAM} from "../js/bio/nucleases.js";
import {CHR,EX,EX_ONE,CDS_START,CDS_END,COMP,tx,spliceMine} from "./synth-gene.mjs";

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

/* My own splice and my own CDS, from the exon table. */
function cdsMine(minus){
  const g=[];
  for(const [a,b] of EX){ const x=Math.max(a,CDS_START), y=Math.min(b,CDS_END);
    for(let i=x;i<y;i++) g.push(i); }
  g.sort((a,b)=>a-b); if(minus) g.reverse();
  return g;                                           // g[cdsIndex] = genomic coord
}
const GEN={TAA:1,TAG:1,TGA:1};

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

async function boot(minus,exons){
  await pg.addInitScript(({CHR,T})=>{
    window.fetch=async(url)=>{
      const u=new URL(String(url)), q=u.searchParams, body={};
      if(u.pathname==="/search") body.positionMatches=[{matches:[{posName:q.get("search"),position:"chr1:1001-4400"}]}];
      else if(u.pathname==="/getData/track") body[q.get("track")]= q.get("track")==="knownGene"?[T]:[];
      else if(u.pathname==="/getData/sequence") body.dna=CHR.slice(+q.get("start"),+q.get("end"));
      return {ok:true,status:200,json:async()=>body};
    };
  },{CHR,T:tx(minus,exons)});
  await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});
}

/* ---------------- RT-qPCR ---------------- */
async function qpcrCase(minus){
  const who=minus?"minus gene":"plus gene";
  await boot(minus);
  /* The sgRNA has to cut in the transcript's FIRST exon, or there is no mRNA
     downstream of the cut for the primers to sit on. For a minus-strand gene
     that is the genomically LAST exon - reusing the plus-gene choice here is
     what made this case look like a tool failure on the first run. */
  const first = minus ? EX[EX.length-1] : EX[0];
  const site=scanPAM(CHR,0,first[0]+20,first[1]-20,"wt")[0];
  const Q=await pg.evaluate(async({sp})=>{
    document.querySelector('[data-tab="qpcr"]').click();
    document.getElementById("qGene").value="SYNTH";
    document.getElementById("qSeq").value=sp;
    document.getElementById("goQpcr").click();
    for(let i=0;i<500&&document.getElementById("goQpcr").disabled;i++)
      await new Promise(r=>setTimeout(r,20));
    await new Promise(r=>setTimeout(r,60));
    const S=window.__crisprDesign.S.qpcr;
    if(!S) return {msg:(document.getElementById("qOut").textContent||"").slice(0,140)};
    const det=document.querySelector("#qOut details");
    return {cutM:S.cutM,mlen:S.mlen,
      dropped:(S.dropped||[]).map(x=>({fs:x.fs,amp:x.amp,gSize:x.gSize,
        gBlock:x.gBlock,gTm:x.gTm,F:x.F.seq})),
      pickedSeqs:S.picked.map(x=>x.F.seq),
      foldPresent:!!det, foldOpen:det?det.open:null,
      foldText:det?(det.textContent||"").slice(0,1400):"",
      sheetHasDropped:null,
      /* Every designed pair must carry its OWN In-Silico PCR link. The export
         stops and asks the reader to check specificity here, and a tab that
         offers no way to run that check makes the stop impossible to answer. */
      ucscLinks:[...document.querySelectorAll("[data-ucscq]")].map(a=>a.href),
      picked:S.picked.map(x=>({F:x.F.seq,R:x.R.seq,amp:x.amp,fs:x.fs,re:x.re,
        gSize:x.gSize,spanning:x.spanning,arm3:x.arm3,run3:x.run3,gBlock:x.gBlock,gPartial:x.gPartial,dCut:x.dCut,
        tmF:x.F.tm,tmR:x.R.tm,intron:x.J&&x.J.intron,jat:x.J&&x.J.at}))};
  },{sp:site.spacer});
  if(!Q.picked){ add(`${who}, RT-qPCR: produced pairs`,false,Q.msg); return; }
  add(`${who}, RT-qPCR: produced pairs`,Q.picked.length>0,Q.picked.length);
  /* The pair count is the reader's choice now. Asked for twice: once below the
     default and once above it, because a selector that only ever returns three
     would pass a test that checked a single value. The vendor field is checked
     in the same breath - it feeds the hydrolysis-probe view alone, and showing
     "Thermo Fisher - TaqMan" beside "SYBR Green" offered a control that does
     nothing. */
  const counts=await pg.evaluate(async({sp})=>{
    const run=async n=>{
      document.getElementById("qCount").value=String(n);
      window.__crisprDesign.S.qpcr=null;
      document.getElementById("qSeq").value=sp;
      document.getElementById("goQpcr").click();
      for(let i=0;i<500&&document.getElementById("goQpcr").disabled;i++)
        await new Promise(r=>setTimeout(r,20));
      await new Promise(r=>setTimeout(r,60));
      const S=window.__crisprDesign.S.qpcr;
      return S&&S.picked?S.picked.length:0;
    };
    const one=await run(1), five=await run(5);
    const chem=document.getElementById("qChem"), lab=document.getElementById("l-qvend");
    const field=lab&&lab.closest?lab.closest("label.f"):null;
    chem.value="sybr"; chem.dispatchEvent(new Event("change",{bubbles:true}));
    /* Measured as RENDERED, not as the property that was just set: label.f is
       display:flex, and an author rule beats the UA default for [hidden], so
       the attribute alone would hide nothing without css/app.css's
       [hidden]{display:none!important}. Asserting field.hidden would have been
       asserting our own assignment. */
    const shown=()=>field?(getComputedStyle(field).display!=="none"&&field.offsetParent!==null):null;
    const hiddenOnSybr=field?shown()===false:null;
    chem.value="probe"; chem.dispatchEvent(new Event("change",{bubbles:true}));
    const shownOnProbe=field?shown()===true:null;
    chem.value="sybr"; chem.dispatchEvent(new Event("change",{bubbles:true}));
    await run(3);
    return {one,five,hiddenOnSybr,shownOnProbe};
  },{sp:site.spacer});
  add(`${who}, RT-qPCR: asking for one pair gives exactly one`,counts.one===1,counts);
  add(`${who}, RT-qPCR: asking for five gives more than the default three`,
      counts.five>3,counts);
  add(`${who}, RT-qPCR: the catalogue vendor is hidden under SYBR, where it does nothing`,
      counts.hiddenOnSybr===true,counts);
  add(`${who}, RT-qPCR: ...and shown again for a hydrolysis probe`,
      counts.shownOnProbe===true,counts);

  /* Under probe chemistry the tab designs NO oligos: it lists usable junctions
     and points at a vendor catalogue. The export must not stop there asking for
     an In-Silico PCR on pairs that do not exist on that view. */
  const probe=await pg.evaluate(async({sp})=>{
    const chem=document.getElementById("qChem");
    chem.value="probe"; chem.dispatchEvent(new Event("change",{bubbles:true}));
    window.__crisprDesign.S.qpcr=null;
    document.getElementById("qSeq").value=sp;
    document.getElementById("goQpcr").click();
    for(let i=0;i<500&&document.getElementById("goQpcr").disabled;i++)
      await new Promise(r=>setTimeout(r,20));
    await new Promise(r=>setTimeout(r,80));
    const Q=window.__crisprDesign.S.qpcr;
    const m=await import("/js/ui/gate.js");
    const answer=await m.askCheck("qpcr",true);          // must not open a box
    const box=!!document.querySelector("[data-gate]");
    const links=document.querySelectorAll("[data-ucscq]").length;
    chem.value="sybr"; chem.dispatchEvent(new Event("change",{bubbles:true}));
    return {chem:Q&&Q.chem, junc:Q&&Q.okJunc?Q.okJunc.length:0,
            /* This used to read "`picked` is still computed under probe
               chemistry - the design runs and only the RENDER branches - so
               the property worth asserting is what the reader is SHOWN, not
               what the state happens to hold", and it captured inState
               without ever asserting on it. The state is exactly what
               js/io/project.js reads: the À COMMANDER block offered that
               unshown pair in a workbook whose reader had chosen a catalogue
               assay. An assertion that records a defect instead of failing on
               it is the defect's hiding place. */
            inState:Q&&Q.picked?Q.picked.length:0,
            cards:document.querySelectorAll(".qpick").length,
            answer, box, links};
  },{sp:site.spacer});
  add(`${who}, RT-qPCR probe: the catalogue view lists junctions and shows no pair`,
      probe.chem==="probe"&&probe.junc>0&&probe.cards===0&&probe.links===0,probe);
  add(`${who}, RT-qPCR probe: ...and the run keeps no pair, where the workbook would find it`,
      probe.inState===0,probe);
  /* "none", not "ok". Both let the export carry on, which is all this
     assertion used to test - but the answer is now WRITTEN INTO THE WORKBOOK,
     and "ok" there means the reader checked these oligos. Under a catalogue
     assay there are no oligos of ours and nobody was asked, so borrowing the
     reader's "ok" would record a confirmation that never happened. */
  add(`${who}, RT-qPCR probe: ...so the export does not stop for a check that cannot be run`,
      probe.answer==="none"&&probe.box===false,probe);
  add(`${who}, RT-qPCR probe: ...and does not record a confirmation nobody gave`,
      probe.answer!=="ok",probe);


  /* Switching the chemistry is the one form change that makes the panel
     answer a DIFFERENT question rather than an older version of the same one.
     "A field takes effect at the design button" is the rule everywhere else
     and stays; here it left the SYBR pair on screen - and in state, so the
     workbook went on offering it - under a form now asking for a catalogue
     assay. Reported: "when choosing Thermo Fisher TaqMan as the supplier, do
     not display the previous SYBR Green design." */
  const swap=await pg.evaluate(async({sp})=>{
    const chem=document.getElementById("qChem"), S=window.__crisprDesign.S;
    chem.value="sybr"; chem.dispatchEvent(new Event("change",{bubbles:true}));
    document.getElementById("qSeq").value=sp;
    document.getElementById("goQpcr").click();
    for(let i=0;i<500&&document.getElementById("goQpcr").disabled;i++)
      await new Promise(r=>setTimeout(r,20));
    await new Promise(r=>setTimeout(r,80));
    const before={cards:document.querySelectorAll(".qpick").length,
                  inState:(S.qpcr&&S.qpcr.picked)?S.qpcr.picked.length:0};
    chem.value="probe"; chem.dispatchEvent(new Event("change",{bubbles:true}));
    await new Promise(r=>setTimeout(r,60));
    const after={cards:document.querySelectorAll(".qpick").length,
                 cleared:S.qpcr===null,
                 link:(document.querySelector("#qOut a.btn")||{}).href||"",
                 /* The whole panel: the _m1 criterion sits past the first
                    500 characters, and a window that happens to miss the
                    thing being asserted is an assertion about the window. */
                 txt:(document.getElementById("qOut").textContent||"").replace(/\s+/g," ")};
    chem.value="sybr"; chem.dispatchEvent(new Event("change",{bubbles:true}));
    return {before,after};
  },{sp:site.spacer});
  add(`${who}, RT-qPCR: a SYBR design really was on screen first`,
      swap.before.cards>0&&swap.before.inState>0,swap.before);
  add(`${who}, RT-qPCR: choosing the probe removes that design from the panel`,
      swap.after.cards===0,swap.after);
  add(`${who}, RT-qPCR: ...and from the state the workbook reads`,
      swap.after.cleared===true,swap.after);
  add(`${who}, RT-qPCR: ...and puts the catalogue advice there instead`,
      /_m1/.test(swap.after.txt)&&/pi\u00e8ge|trap/.test(swap.after.txt),
      swap.after.txt.slice(0,300));
  /* The first criterion points at the junction table in the post-run panel.
     There is no table here, and a sentence pointing at nothing is worse than
     no sentence. */
  add(`${who}, RT-qPCR: ...whose criteria do not point at a table that is not there`,
      !/tableau ci-dessus|table above/.test(swap.after.txt)
      &&/lancez la conception|run the design/.test(swap.after.txt),
      swap.after.txt.slice(0,300));
  add(`${who}, RT-qPCR: ...with the link to the vendor's own search`,
      /thermofisher\.com/.test(swap.after.link),swap.after.link);

  /* The supplier select had no listener at all: picking GeneGlobe left Thermo
     Fisher's name and link on the panel, and the state went on carrying the
     vendor chosen when the design ran. Reported with the two side by side.
     The junctions do not depend on the vendor, so the result is updated
     rather than discarded. */
  const vend=await pg.evaluate(async({sp})=>{
    const chem=document.getElementById("qChem"), v=document.getElementById("qVendor");
    const S=window.__crisprDesign.S;
    chem.value="probe"; chem.dispatchEvent(new Event("change",{bubbles:true}));
    v.value="thermo"; v.dispatchEvent(new Event("change",{bubbles:true}));
    document.getElementById("qSeq").value=sp;
    document.getElementById("goQpcr").click();
    for(let i=0;i<500&&document.getElementById("goQpcr").disabled;i++)
      await new Promise(r=>setTimeout(r,20));
    await new Promise(r=>setTimeout(r,80));
    const link=()=>(document.querySelector("#qOut a.btn")||{}).href||"";
    const junc=()=>document.querySelectorAll("#qOut tbody tr").length;
    const before={link:link(),junc:junc(),vendor:S.qpcr&&S.qpcr.vendor};
    v.value="qiagen"; v.dispatchEvent(new Event("change",{bubbles:true}));
    await new Promise(r=>setTimeout(r,60));
    const after={link:link(),junc:junc(),vendor:S.qpcr&&S.qpcr.vendor,
                 kept:!!S.qpcr,
                 panel:(document.getElementById("qOut").textContent||"").replace(/\s+/g," ")};
    const species=document.getElementById("qSpecies").value;
    chem.value="sybr"; chem.dispatchEvent(new Event("change",{bubbles:true}));
    return {before,after,species};
  },{sp:site.spacer});
  add(`${who}, RT-qPCR probe: the panel offers the supplier that is selected`,
      /thermofisher\.com/.test(vend.before.link),vend.before);
  add(`${who}, RT-qPCR probe: ...and follows a change of supplier`,
      /geneglobe\.qiagen\.com/.test(vend.after.link),vend.after);
  add(`${who}, RT-qPCR probe: ...in the state as well as on the panel`,
      vend.after.vendor==="qiagen",vend.after);
  /* The junction list is a property of the cut, not of the catalogue: a
     vendor change must not throw away a computation it had no part in. */
  /* A link is only an answer if it lands on the gene's own assays. The
     GeneGlobe one did not: their /us/search?searchTerm= page came back with
     an empty search box and no results, which only opening it showed. Both
     links now carry the design's species - gene symbols collide across
     species - and the Qiagen one the single product family that is a
     hydrolysis probe, since their catalogue answers a gene with siRNA and
     SYBR assays as well. */
  add(`${who}, RT-qPCR probe: the Qiagen link uses the path that actually searches`,
      /geneglobe\.qiagen\.com\/us\/search\/products\?/.test(vend.after.link)
      &&/[?&]q=/.test(vend.after.link),vend.after.link);
  add(`${who}, RT-qPCR probe: ...carrying the design's species and the probe family`,
      decodeURIComponent(vend.after.link).includes(
        {hg38:"Human",mm39:"Mouse",rn7:"Rat"}[vend.species])
      &&decodeURIComponent(vend.after.link).includes("QuantiNova LNA Probe PCR Assays"),
      decodeURIComponent(vend.after.link));
  /* Thermo's suffixes name nothing in Qiagen's catalogue. */
  add(`${who}, RT-qPCR probe: ...and the panel drops the Thermo suffixes under Qiagen`,
      !/_m1|_g1|_s1/.test(vend.after.panel)
      &&/QuantiNova LNA Probe PCR Assays/.test(vend.after.panel),
      vend.after.panel.slice(0,160));
  /* The caveat no catalogue prints. */
  add(`${who}, RT-qPCR probe: ...and says a drop in transcript is not a knockout`,
      /d\u00e9monstration de knock-out|demonstration of knockout/.test(vend.after.panel)
      &&/saut de l'exon|exon skip/.test(vend.after.panel),
      vend.after.panel.slice(-260));
  add(`${who}, RT-qPCR probe: ...and reads downstream of the CUT, not of a stop it cannot know`,
      /en aval de la coupure|downstream of the cut/.test(vend.after.panel)
      &&!/en aval du codon stop pr\u00e9matur\u00e9|downstream of the premature stop/.test(vend.after.panel)
      &&/d\u00e9pend de l'indel|depends on the indel/.test(vend.after.panel),
      vend.after.panel.slice(0,320));
  add(`${who}, RT-qPCR probe: ...without discarding the junctions it did not affect`,
      vend.after.kept===true&&vend.after.junc===vend.before.junc&&vend.before.junc>0,vend);

  add(`${who}, RT-qPCR: every pair carries its own In-Silico PCR link`,
      Q.ucscLinks.length>=Q.picked.length&&Q.ucscLinks.every(u=>/hgPcr/.test(u)),
      {links:Q.ucscLinks.length,pairs:Q.picked.length});
  add(`${who}, RT-qPCR: ...including one against the transcripts, not only the genome`,
      Q.ucscLinks.some(u=>/wp_target=hg38KgSeqV50/.test(u)),
      Q.ucscLinks.slice(0,2));

  const {mrna,junc}=spliceMine(minus);
  add(`${who}, RT-qPCR: the tool spliced the same transcript length as the exon table gives`,
      Q.mlen===mrna.length,{tool:Q.mlen,mine:mrna.length});
  const bad=[];
  for(const x of Q.picked){
    if(mrna.slice(x.fs,x.fs+x.F.length)!==x.F) bad.push(`forward primer is not at mRNA ${x.fs}`);
    if(mrna.slice(x.re-x.R.length+1,x.re+1)!==RC(x.R)) bad.push(`reverse primer is not at mRNA ${x.re}`);
    if(x.amp!==x.re-x.fs+1) bad.push(`amplicon ${x.amp} but the primers span ${x.re-x.fs+1}`);
    if(x.amp<70||x.amp>200) bad.push(`amplicon ${x.amp} outside the 70-200 bp qPCR range`);
    if(Math.abs(x.tmF-x.tmR)>1.5) bad.push(`dTm ${(x.tmF-x.tmR).toFixed(2)}`);
    // The point of the design: a junction the amplicon actually crosses.
    const J=junc.find(j=>j.at>x.fs&&j.at<=x.re);
    if(!J){ bad.push(`no exon-exon junction between mRNA ${x.fs} and ${x.re}`); continue; }
    /* ...and the genomic product it reports has to match the geometry that was
       measured, not the assumption that a junction always blocks priming.
       Only a primer whose 3' arm is too short to prime removes the intron from
       the genomic template; a primer that still primes leaves a product of
       cDNA-like length, which is what UCSC In-Silico PCR returns for HMMR
       qPCR pair 2 (76 bp genomic against a 76 bp cDNA amplicon). */
    const fEnd=x.fs+x.F.length-1, rs=x.re-x.R.length+1;
    const inside=junc.filter(j=>j.at>fEnd&&j.at<=rs)
      .reduce((s,j)=>s+(j.intron>0?j.intron:0),0);
    const wantG=x.gBlock?x.amp+J.intron:x.amp+inside;
    if(x.gSize!==wantG) bad.push(`genomic product ${x.gSize}, expected ${wantG}`);
    if(x.gBlock&&x.gSize<=x.amp)
      bad.push("a blocked pair reports a genomic product no larger than the cDNA one");
    if(x.spanning&&x.arm3==null) bad.push("a primer-spanning pair reports no 3' arm");
    /* gBlock follows the MEASURED 3' run, not the arm - the two differ
       whenever the intron's first bases coincide with the neighbouring exon,
       so testing it against arm3 would pass here by luck on random sequence
       and mislead on a real gene. */
    if(x.run3!=null&&x.gBlock!==(x.run3<=10))
      bad.push(`3' run ${x.run3} but gBlock=${x.gBlock}`);
    if(x.run3!=null&&x.run3<x.arm3)
      bad.push(`measured 3' run ${x.run3} is shorter than the arm ${x.arm3}`);
    if(!x.spanning&&x.gBlock) bad.push("an amplicon-spanning pair claims a blocked primer");
    // Downstream of the cut, which is what makes it a knockout assay.
    if(x.fs<Q.cutM) bad.push(`forward primer at ${x.fs} is upstream of the cut at ${Q.cutM}`);
    if(bad.length>4) break;
  }
  add(`${who}, RT-qPCR: every pair sits on the spliced mRNA, crosses a junction and clears the cut`,
      bad.length===0,bad.slice(0,4));

  /* The pairs set aside for genomic DNA are shown rather than hidden, and the
     fold must stay shut by default and stay out of the export. */
  const dropBad=[];
  for(const x of Q.dropped||[]){
    if(!(x.gTm||(!x.gBlock&&x.gSize<2000)))
      dropBad.push(`pair at ${x.fs} is listed but has no genomic risk (gSize ${x.gSize})`);
    if(Q.pickedSeqs.indexOf(x.F)>=0)
      dropBad.push(`pair at ${x.fs} is listed and also offered`);
  }
  if((Q.dropped||[]).length>5) dropBad.push(`${Q.dropped.length} listed, cap is 5`);
  add(`${who}, RT-qPCR: the set-aside list holds only pairs with a real genomic risk`,
      dropBad.length===0,dropBad.slice(0,3));
  if((Q.dropped||[]).length){
    add(`${who}, RT-qPCR: the set-aside list is folded shut and says why`,
        Q.foldPresent&&Q.foldOpen===false&&/DNase/.test(Q.foldText),
        {present:Q.foldPresent,open:Q.foldOpen});
  } else {
    add(`${who}, RT-qPCR: no set-aside pairs means no empty fold`,
        Q.foldPresent===false,Q.foldPresent);
  }
}

/* ---------------- single-exon gene: the pool must explain itself ------- */
async function singleExonCase(){
  await boot(false,EX_ONE);
  const site=scanPAM(CHR,0,1100,1400,"wt")[0];
  const R=await pg.evaluate(async({sp})=>{
    document.querySelector('[data-tab="qpcr"]').click();
    document.getElementById("qGene").value="SYNTH";
    document.getElementById("qSeq").value=sp;
    document.getElementById("goQpcr").click();
    for(let i=0;i<600&&document.getElementById("goQpcr").disabled;i++)
      await new Promise(r=>setTimeout(r,20));
    await new Promise(r=>setTimeout(r,80));
    const S=window.__crisprDesign.S;
    return {pairs:S.qpcr?S.qpcr.picked.length:0,
            msg:(document.getElementById("qOut").textContent||"").replace(/\s+/g," ").trim()};
  },{sp:site.spacer});
  add("single-exon gene, RT-qPCR: no pair is offered",R.pairs===0,R.pairs);
  add("single-exon gene, RT-qPCR: the message names a constraint, not a maybe",
      R.msg.length>80&&!/peut-\u00eatre|may be/.test(R.msg),R.msg.slice(0,170));
  add("single-exon gene, RT-qPCR: it names the missing junction",
      /jonction|junction/.test(R.msg),R.msg.slice(0,170));
  add("single-exon gene, RT-qPCR: a DNase and a no-RT control are named as the only guarantee",
      /DNase/.test(R.msg)&&/transcriptase/.test(R.msg),R.msg.slice(-180));

  /* The same gene, under a hydrolysis probe. The primer search fails here for
     a reason that has nothing to do with buying an assay - one exon, so no
     junction to cross - and the run used to return on that failure WHATEVER
     the chemistry, leaving a reader who wanted only the junction list with
     "no combination satisfies every constraint at once". A SYBR failure is
     not evidence that no commercial probe assay exists. Found by an outside
     review, which reproduced it on a mocked transcript. An empty junction
     list is a finished answer, and the panel says so in its own words. */
  const Rp=await pg.evaluate(async({sp})=>{
    const chem=document.getElementById("qChem");
    chem.value="probe"; chem.dispatchEvent(new Event("change",{bubbles:true}));
    document.getElementById("qGene").value="SYNTH";
    document.getElementById("qSeq").value=sp;
    document.getElementById("goQpcr").click();
    for(let i=0;i<600&&document.getElementById("goQpcr").disabled;i++)
      await new Promise(r=>setTimeout(r,20));
    await new Promise(r=>setTimeout(r,80));
    const S=window.__crisprDesign.S;
    const out=(document.getElementById("qOut").textContent||"").replace(/\s+/g," ");
    const r={chem:S.qpcr&&S.qpcr.chem, pairs:S.qpcr&&S.qpcr.picked?S.qpcr.picked.length:null,
             junc:S.qpcr&&S.qpcr.okJunc?S.qpcr.okJunc.length:null,
             link:!!document.querySelector("#qOut a.btn"), msg:out};
    /* Read the state BEFORE putting the chemistry back: the change handler
       drops S.qpcr by design, so a capture after the restore reads null and
       says nothing about the run. */
    chem.value="sybr"; chem.dispatchEvent(new Event("change",{bubbles:true}));
    return r;
  },{sp:site.spacer});
  add("single-exon gene, probe: the run finishes instead of failing on a primer search",
      Rp.chem==="probe"&&Rp.pairs===0,Rp);
  add("single-exon gene, probe: ...and the catalogue panel is what is shown",
      Rp.link===true&&/_m1/.test(Rp.msg),Rp.msg.slice(0,200));
  add("single-exon gene, probe: ...with no junction, said as a fact and not as a failure",
      Rp.junc===0&&!/satisfait toutes les contraintes|satisfies every constraint/.test(Rp.msg),
      Rp.msg.slice(0,200));
  /* No percentage here on purpose: a share of rejections would understate an
     absolute fact. Pairs killed earlier by dTm or by a dimer never reach the
     junction gate, so the measured share came out at 56 % on this very gene -
     where the true answer is that there is no junction at all. */
  add("single-exon gene, RT-qPCR: it states the fact instead of a share of rejections",
      !/%/.test(R.msg)&&/un seul exon|a single exon/.test(R.msg),R.msg.slice(0,170));
  add("single-exon gene, RT-qPCR: it says plainly that no pair can discriminate",
      /aucune paire|no primer pair/.test(R.msg),R.msg.slice(0,170));
}

/* ---------------- base editing (iSTOP) ---------------- */
async function baseCase(minus){
  const who=minus?"minus gene":"plus gene";
  await boot(minus);
  const B=await pg.evaluate(async()=>{
    document.querySelector('[data-tab="base"]').click();
    document.getElementById("bGene").value="SYNTH";
    document.getElementById("bStrat").value="istop";
    document.getElementById("bEditor").value="cbe";
    document.getElementById("bDeliv").value="rnp";
    document.getElementById("bPam").value="NRN";
    document.getElementById("goBase").click();
    for(let i=0;i<500&&document.getElementById("goBase").disabled;i++)
      await new Promise(r=>setTimeout(r,20));
    await new Promise(r=>setTimeout(r,60));
    const S=window.__crisprDesign.S.base;
    if(!S) return {msg:(document.getElementById("bOut").textContent||"").slice(0,140)};
    return {window:S.window,hits:S.hits.map(h=>({spacer:h.spacer,pam:h.pam,strand:h.strand,
      pos:h.pos,g:h.g,aa:h.aa,bystanders:h.bystanders,label:h.label}))};
  });
  if(!B.hits){ add(`${who}, base editing: produced targets`,false,B.msg); return; }
  add(`${who}, base editing: produced targets`,B.hits.length>0,B.hits.length);

  const cds=cdsMine(minus);
  /* The window is pinned here, NOT read from the tool. Taking it from the
     state made the position check circular: widening the window widened the
     oracle with it, and a CBE window of 3-10 passed. 4-8 is Richter 2020 for
     BE4max and ABE8e, which is the pair this tab names. */
  const [w1,w2]=[4,8];
  add(`${who}, base editing: the tool is using the published 4-8 window`,
      B.window&&B.window[0]===4&&B.window[1]===8,B.window);
  const bad=[];
  for(const h of B.hits){
    // 1. The spacer is really in the genome on the stated strand, at the stated base.
    const X = h.strand==="+" ? CHR : RC(CHR);
    const idx = h.strand==="+" ? CHR.indexOf(h.spacer) : (CHR.length-1)-(CHR.indexOf(RC(h.spacer))+19);
    if(idx<0||X.slice(idx,idx+20)!==h.spacer){ bad.push(`spacer ${h.spacer} not found on strand ${h.strand}`); continue; }
    // 2. The target base sits at the position claimed, is a C, and is in the window.
    if(h.spacer[h.pos-1]!=="C") bad.push(`position ${h.pos} of the spacer is ${h.spacer[h.pos-1]}, not C`);
    if(h.pos<w1||h.pos>w2) bad.push(`position ${h.pos} outside the ${w1}-${w2} window`);
    /* 3. The bystanders are the other C's in the window — except a C that
       belongs to the SAME codon and whose conversion, on top of the intended
       one, still leaves that codon a stop. TGG is the case: the antisense C
       at either of two adjacent bases gives TGA or TAG, and converting both
       gives TAA. That second C is not collateral, it is the same intention
       reached twice. Derived here from the genetic code, not from the tool. */
    const gOf=q=>h.strand==="+" ? h.g+(q-h.pos) : h.g-(q-h.pos);
    const codonIdx=cds.slice((h.aa-1)*3,(h.aa-1)*3+3);
    const twinSafe=q=>{
      if(codonIdx.indexOf(gOf(q))<0) return false;          // not in this codon
      const e=CHR.split("");
      e[h.g]=h.strand==="+"?"T":"A";
      e[gOf(q)]=h.strand==="+"?"T":"A";
      const sq=cds.map(i=>minus?COMP[e[i]]:e[i]).join("");
      return !!GEN[sq.slice((h.aa-1)*3,(h.aa-1)*3+3)];       // still a stop
    };
    const mine=[];
    for(let q=w1;q<=w2;q++) if(h.spacer[q-1]==="C"&&q!==h.pos&&!twinSafe(q)) mine.push(q);
    if(mine.join(",")!==h.bystanders.join(",")) bad.push(`bystanders ${h.bystanders} but the window holds ${mine}`);
    // 4. Converting that C really makes the named codon a stop.
    const edited=CHR.split("");
    edited[h.g] = h.strand==="+" ? "T" : "A";          // C->T read on h.strand
    const seq=cds.map(i=>minus?COMP[edited[i]]:edited[i]).join("");
    const cod=seq.slice((h.aa-1)*3,(h.aa-1)*3+3);
    if(!GEN[cod]) bad.push(`codon ${h.aa} becomes ${cod}, which is not a stop (label: ${h.label})`);
    if(bad.length>4) break;
  }
  add(`${who}, base editing: every target is a real C in the window whose conversion makes a stop codon`,
      bad.length===0,bad.slice(0,4));
}

for(const minus of [false,true]){ await qpcrCase(minus); await baseCase(minus); }
await singleExonCase();
/* ---------------- a failed run must not leave the old result behind -----
 * Five tabs never cleared their state on failure, and applyLang re-renders
 * every tab that holds a result - so a language switch after a failed run
 * painted the previous success back over the error. Measured on the Prime tab
 * by an independent review: a syntax error on screen, a click on EN, and a
 * pegRNA design for an edit no longer asked for presented as the answer.
 * Here on the RT-qPCR tab, which this harness already drives. */
async function staleStateCase(){
  await boot(false);
  const site=scanPAM(CHR,0,EX[0][0]+20,EX[0][1]-20,"wt")[0];
  const R=await pg.evaluate(async({sp})=>{
    const $=i=>document.getElementById(i);
    const run=async(seq)=>{ $("qSeq").value=seq; $("goQpcr").click();
      for(let i=0;i<600&&$("goQpcr").disabled;i++) await new Promise(r=>setTimeout(r,20));
      await new Promise(r=>setTimeout(r,60)); };
    document.querySelector('[data-tab="qpcr"]').click();
    $("qGene").value="SYNTH";
    await run(sp);                                   // succeeds
    const ok=($("qOut").innerText||"").length;
    await run("ACGT");                               // too short: fails
    const afterFail=($("qOut").innerText||"").trim();
    const stored=!!window.__crisprDesign.S.qpcr;
    document.querySelector('[data-lang="en"]').click();
    await new Promise(r=>setTimeout(r,200));
    const afterSwitch=($("qOut").innerText||"").trim();
    document.querySelector('[data-lang="fr"]').click();
    return {ok,afterFail,stored,afterSwitch,
            status:($("stQ").textContent||"").trim()};
  },{sp:site.spacer});
  add("stale state: the first run really produced a result",R.ok>100,R.ok);
  add("stale state: a failed run clears the result instead of keeping it",
      R.stored===false&&R.afterFail==="",{stored:R.stored,out:R.afterFail.slice(0,80)});
  add("stale state: it says why, in the status line",/sgRNA/i.test(R.status),R.status);
  add("stale state: a language switch does NOT repaint the old success",
      R.afterSwitch==="",R.afterSwitch.slice(0,120));
}

await staleStateCase();
/* ---------------- a status line must follow the language too ------------
 * say() writes textContent and forgets. 103 call sites, 79 of which leave a
 * message on screen - every error, and every "done" line. applyLang redraws
 * ten things and six tab results, and not one status among them, so the line
 * that tells you WHY nothing happened stays in the language it was written
 * in while the interface around it changes. Written before the fix. */
async function statusLanguageCase(){
  await boot(false);
  const R=await pg.evaluate(async()=>{
    const $=i=>document.getElementById(i);
    document.querySelector('[data-tab="qpcr"]').click();
    $("qGene").value="SYNTH"; $("qSeq").value="ACGT";     // too short: fails
    $("goQpcr").click();
    for(let i=0;i<600&&$("goQpcr").disabled;i++) await new Promise(r=>setTimeout(r,20));
    await new Promise(r=>setTimeout(r,80));
    const fr=($("stQ").textContent||"").trim();
    document.querySelector('[data-lang="en"]').click();
    await new Promise(r=>setTimeout(r,250));
    const en=($("stQ").textContent||"").trim();
    document.querySelector('[data-lang="fr"]').click();
    await new Promise(r=>setTimeout(r,150));
    return {fr,en,back:($("stQ").textContent||"").trim()};
  });
  add("the failed run really left a French status on screen",
      /trop court/.test(R.fr),R.fr);
  add("...and switching language translates it, like the rest of the page",
      R.en.length>0&&!/trop court/.test(R.en),R.en);
  add("...and switching back restores the French one",R.back===R.fr,R.back);
}

await statusLanguageCase();
add("no uncaught exception anywhere in the run",errs.length===0,errs.slice(0,3));
/* And nothing rejected, asked of the page itself. */
{ const stranded=await pg.evaluate(()=>window.__rejFallback||[]);
  const all=rejected.concat(stranded);
  add("no promise rejected unhandled, on any document this run visited",
      all.length===0,all.slice(0,3)); }

/* ---------- an excluded RT-qPCR pair stays excluded ----------
 * Found by an outside review. Every .qpick box was rendered with `checked`
 * and the selection lived only in the DOM, so any redraw re-ticked what the
 * reader had excluded - and a language switch redraws. The next export then
 * carried a pair that had been deliberately left out. The Sanger tab has
 * kept its ticks in state all along; this asserts the same of this one. */
{
  await boot(false);
  const first=scanPAM(CHR,0,EX[0][0]+20,EX[0][1]-20,"wt")[0];
  const state=await pg.evaluate(async({sp})=>{
    document.querySelector('[data-tab="qpcr"]').click();
    document.getElementById("qGene").value="SYNTH";
    document.getElementById("qSeq").value=sp;
    document.getElementById("goQpcr").click();
    for(let i=0;i<500&&document.getElementById("goQpcr").disabled;i++)
      await new Promise(r=>setTimeout(r,20));
    await new Promise(r=>setTimeout(r,120));
    const boxes=()=>[...document.querySelectorAll(".qpick")].map(c=>c.checked);
    const before=boxes();
    if(before.length<2) return {skip:true,before};
    const box=document.querySelector('.qpick[data-pair="0"]');
    box.checked=false; box.dispatchEvent(new Event("change",{bubbles:true}));
    await new Promise(r=>setTimeout(r,80));
    const afterClick=boxes();
    document.querySelector('[data-lang="en"]').click();
    await new Promise(r=>setTimeout(r,250));
    const afterLang=boxes();
    const {S}=await import("/js/core/state.js");
    return {before,afterClick,afterLang,chosen:S.qpcr&&S.qpcr.chosen};
  },{sp:first.spacer});
  if(state.skip) add("RT-qPCR produced at least two pairs to pick between",false,state);
  else{
    add("unticking an RT-qPCR pair takes effect",state.afterClick[0]===false,state);
    add("...and is recorded in the result, not only in the page",
        Array.isArray(state.chosen)&&state.chosen.indexOf(0)<0,state.chosen);
    add("...and survives the redraw a language switch causes",
        state.afterLang[0]===false,state);
  }
}

await browser.close(); srv.close();
console.log(`\n[${ENGINE}] ${p}/${n} passed`);
process.exit(p===n?0:1);
