/* Headless boot test. Needs no network and no UCSC: it blocks every external
   request and asserts the page still comes up with no uncaught exception.
   That is exactly the failure a template-string edit causes, and it is the
   one class of bug the acorn audit cannot see.

   Run:  node tools/smoke.mjs        (from the project root)
*/
import pw from "/opt/npm-tools/node_modules/playwright/index.js";
import http from "http"; import fs from "fs"; import path from "path";
const {chromium}=pw;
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
const b=await chromium.launch();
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
add("no uncaught exception",crashes.length===0,crashes);

await b.close(); srv.close();
const bad=checks.filter(c=>!c.ok);
checks.forEach(c=>console.log((c.ok?"PASS ":"FAIL ")+c.n+(c.ok?"":"  got "+JSON.stringify(c.got))));
console.log(`\n${checks.length-bad.length}/${checks.length} passed` +
            (noise.length?`  (${noise.length} blocked external requests ignored)`:""));
process.exit(bad.length?1:0);
