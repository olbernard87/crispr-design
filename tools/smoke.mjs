/* Headless boot test. Needs no network and no UCSC: it blocks every external
   request and asserts the page still comes up with no uncaught exception.
   That is exactly the failure a template-string edit causes, and it is the
   one class of bug the acorn audit cannot see.

   Run:  node tools/smoke.mjs        (from the project root)
*/
import http from "http"; import fs from "fs"; import path from "path";

/* Resolve Playwright the normal way first, so this runs unchanged on a CI
   runner, and fall back to the absolute path this dev container keeps it at. */
async function loadPlaywright(){
  const tried=[];
  for(const spec of ["playwright","/opt/npm-tools/node_modules/playwright/index.js"]){
    try{ const m=await import(spec); return m.default||m; }
    catch(e){ tried.push(spec+": "+e.code||e.message); }
  }
  throw new Error("playwright not found. Tried "+tried.join(" | "));
}
const pw=await loadPlaywright();

/* One engine per run, chosen by ENGINE, so CI can fan out across chromium,
   firefox and webkit from the same file. Nothing below is engine-specific. */
const ENGINE=(process.env.ENGINE||"chromium").toLowerCase();
const launcher=pw[ENGINE];
if(!launcher) throw new Error(`unknown ENGINE "${ENGINE}" (chromium | firefox | webkit)`);
const ROOT=process.cwd();
const MIME={".html":"text/html",".js":"text/javascript",".css":"text/css"};
const srv=http.createServer((req,res)=>{
  let f=decodeURIComponent(req.url.split("?")[0]); if(f==="/")f="/index.html";
  const p=path.join(ROOT,f);
  if(!p.startsWith(ROOT)||!fs.existsSync(p)||!fs.statSync(p).isFile()){res.writeHead(404);return res.end("x");}
  res.writeHead(200,{"Content-Type":MIME[path.extname(p)]||"application/octet-stream"});
  res.end(fs.readFileSync(p));
});
await new Promise(r=>srv.listen(8099,r));
const b=await launcher.launch();
const pg=await b.newPage();
const crashes=[];                       // uncaught exceptions only
const noise=[];                         // deliberately blocked externals
pg.on("pageerror",e=>crashes.push(String(e.message)));
pg.on("console",m=>{ if(m.type()==="error"){
  (/ERR_FAILED|ERR_BLOCKED|net::/.test(m.text())?noise:crashes).push(m.text()); }});
await pg.route("**", r => r.request().url().startsWith("http://localhost:8099") ? r.continue() : r.abort());
await pg.goto("http://localhost:8099/index.html",{waitUntil:"load"});
await pg.waitForTimeout(1000);

const checks=[];
const add=(n,ok,got)=>checks.push({n,ok,got});
const s=await pg.evaluate(()=>({
  api:!!window.__crisprDesign,
  steps:document.querySelectorAll(".step-toggle").length,
  tabs:document.querySelectorAll("[data-tab]").length,
  ph:[...new Set(["gene","revGene","pGene","eGene","bGene","xGene","qGene"]
      .map(i=>document.getElementById(i).placeholder))],
  empty:["gene","revGene","pGene","eGene","bGene","xGene","qGene"]
      .every(i=>document.getElementById(i).value==="")}));
add("app module graph loaded",s.api===true,s.api);
add("5 collapsible steps",s.steps===5,s.steps);
add("9 tabs",s.tabs===9,s.tabs);
add("one placeholder gene, HPRT1",s.ph.length===1&&s.ph[0]==="HPRT1",s.ph);
add("every gene field starts empty",s.empty===true,s.empty);

// every tab, both languages, every step folded and unfolded
await pg.evaluate(()=>{
  document.querySelectorAll("[data-tab]").forEach(t=>t.click());
  document.querySelector('[data-lang="en"]').click();
  document.querySelector('[data-lang="fr"]').click();
  document.querySelectorAll(".step-toggle").forEach(b=>{b.click();b.click();});
});
await pg.waitForTimeout(400);
const msgs=await pg.evaluate(async()=>{
  ["goGene","goRev","goPrimers","goExc","goBase","goPrime","goQpcr"]
    .forEach(id=>document.getElementById(id)&&document.getElementById(id).click());
  await new Promise(r=>setTimeout(r,400));
  return ["st1","stRev","stP","stE","stB","stX","stQ"]
    .map(id=>(document.getElementById(id)||{}).textContent||"");
});
add("all 7 tabs answer an empty submit",msgs.every(m=>/gène|gene/i.test(m)),msgs);

/* Render paths, exercised offline with synthetic state.
   Every renderer above is only reached after a UCSC round-trip, so with the
   network blocked none of them ever ran here - which is how an undefined
   identifier inside a renderPrime template literal survived both the unit
   tests (no DOM) and this file (no state). Feeding each renderer a minimal
   hand-built state object costs nothing and closes that hole. */
const renderErr=await pg.evaluate(async()=>{
  const S=(await import("/js/core/state.js")).S;
  const prime=await import("/js/tabs/prime.js");
  const row=(pbsL,homo)=>({pbsL,homo,rttLen:homo+2,RTT:"ACGTACGTACGT",PBS:"ACGTACGTAC",
    ext:"ACGTACGTACGTACGTACGTAC",extGC:50,startsC:false,poly:{n:0,sev:null},polyT:false,
    iis:[],flapAfter:"G",flapBefore:"A",gcPbs:50,d:5,spacer:"ACGTACGTACGTACGTACGT",
    pam:"TGG",strand:"+",nickPlus:100,pamG:false,pamWeak:false,reNick:true,edLen:0});
  const errs=[];
  for(const mmrClass of [true,false]) for(const pamKind of ["NGG","NRN"]) for(const lang of ["fr","en"]){
    const head=Object.assign(row(13,12),{needG:true,
      matrix:[10,13,15].flatMap(p=>[7,12,17].map(h=>row(p,h))),
      nick2:[{spacer:"ACGTACGTACGTACGTACGT",pam:"TGG",strand:"-",dist:45,pe3b:false,
              offBand:true,needG:true,tRun:4}]});
    S.lang=lang;
    S.prime={gene:"X",species:"hg38",sys:"pe3",pamKind,chrom:"chr1",ref:"T.1",refHow:"mane",
      ed:{kind:"sub",cdsPos:1,ref:"G",alt:"A"},gEdit:100,cdsLen:300,picked:[head],
      mmrClass,exon:2};
    try{ prime.renderPrime(); }catch(e){ errs.push(lang+"/"+pamKind+"/mmr="+mmrClass+": "+e.message); }
  }
  S.lang="fr";
  return errs;
});
add("renderPrime survives every flag combination, both languages",
    renderErr.length===0,renderErr);

add("no uncaught exception",crashes.length===0,crashes);

await b.close(); srv.close();
const bad=checks.filter(c=>!c.ok);
checks.forEach(c=>console.log((c.ok?"PASS ":"FAIL ")+"["+ENGINE+"] "+c.n+(c.ok?"":"  got "+JSON.stringify(c.got))));
console.log(`\n[${ENGINE}] ${checks.length-bad.length}/${checks.length} passed` +
            (noise.length?`  (${noise.length} blocked external requests ignored)`:""));
process.exit(bad.length?1:0);
