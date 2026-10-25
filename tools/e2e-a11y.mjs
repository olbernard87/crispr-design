/* What an automated accessibility checker says, on every screen a reader can
 * reach.
 *
 * axe-core, the engine behind most browser accessibility audits, run against
 * WCAG 2 A and AA: every tab, both languages, both colour schemes, and four
 * states of the Design flow - a page just loaded, a gene with a recommended
 * exon, a gene with none (the warning line is red text, and red is where
 * contrast usually fails), and a finished CRISPOR ranking.
 *
 * Its first run found one defect, in a state no human tester had looked at
 * twice: a step not yet reached was drawn at half opacity, which put its
 * heading at 3.9:1 and its description at 2.3:1 against the page. Every other
 * screen passed - which is worth saying, because a checker that only ever
 * reports problems cannot be told from one that reports everything.
 *
 * axe sees what is in the DOM and computable: names, roles, contrast,
 * duplicate ids, ARIA that contradicts itself. It cannot say whether the page
 * makes sense to someone using a screen reader. e2e-keyboard.mjs covers the
 * part a checker cannot, by actually pressing the keys.
 *
 * Run:  node tools/e2e-a11y.mjs      (ENGINE=chromium|firefox|webkit)
 */
import http from "http"; import fs from "fs"; import path from "path";
import {createRequire} from "module";
import {CHR,EX_ONE,tx} from "./synth-gene.mjs";

async function loadPlaywright(){
  for(const spec of ["playwright","/opt/npm-tools/node_modules/playwright/index.js"]){
    try{ const m=await import(spec); return m.default||m; }catch(e){}
  }
  throw new Error("playwright not found");
}
const pw=await loadPlaywright();
/* A devDependency, resolved like one. If it is missing the harness fails
   rather than skipping: an accessibility check that quietly does not run is
   the state this file exists to end. */
const AXE=fs.readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"),"utf8");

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
const add=(name,c,extra="")=>{n++;console.log(`${c?"PASS":"FAIL"} [${ENGINE}] ${name}`
  +(c?"":"  "+JSON.stringify(extra)));if(c)p++;};

/* Exceptions, each with its reason, the way prose.mjs keeps its own. Empty:
   keep it that way unless a rule is wrong for this page, not merely
   inconvenient. */
const ALLOW=[];

const browser=await pw[ENGINE].launch();
const errors=[];

async function page(scheme){
  const ctx=await browser.newContext({colorScheme:scheme});
  const pg=await ctx.newPage();
  pg.on("pageerror",e=>errors.push(String(e)));
  await pg.addInitScript(({CHR,T0})=>{
    window.__tx=T0;
    window.fetch=async(url)=>{
      const u=new URL(String(url)), q=u.searchParams, body={};
      if(u.pathname==="/search") body.positionMatches=[{matches:[{posName:q.get("search"),position:"chr1:1001-4400"}]}];
      else if(u.pathname==="/getData/track")
        body[q.get("track")]= q.get("track")==="knownGene"?[window.__tx]:[];
      else if(u.pathname==="/getData/sequence") body.dna=CHR.slice(+q.get("start"),+q.get("end"));
      return {ok:true,status:200,json:async()=>body};
    };
  },{CHR,T0:tx(false)});
  return {ctx,pg};
}

const searchGene=(pg,T)=>pg.evaluate(async T=>{
  const $=i=>document.getElementById(i);
  window.__tx=T;
  document.querySelector('[data-tab="design"]').click();
  $("gene").value="SYNTH"; $("goGene").click();
  for(let i=0;i<600&&$("goGene").disabled;i++) await new Promise(r=>setTimeout(r,20));
  await new Promise(r=>setTimeout(r,250));
},T);

const rankCrispor=pg=>pg.evaluate(async()=>{
  const S=window.__crisprDesign.S;
  const rows=S.guides.filter(g=>!g.fails.length).slice(0,4)
    .map((g,i)=>`g${i+1}\t${g.spacer}${g.pam}\t${80-i}\t${75-i}\t0 - 0 - 0 - 5`);
  document.getElementById("crisporIn").value=["# Genome\thg38","# Position\tchr1:1001-4400","",
    "#guideId\ttargetSeq\tmitSpecScore\tcfdSpecScore\tofftargetCount"].concat(rows).join("\n");
  document.getElementById("goParse").click();
  await new Promise(r=>setTimeout(r,500));
});

async function audit(pg){
  const found=[];
  for(const tab of await pg.evaluate(()=>[...document.querySelectorAll("[data-tab]")].map(b=>b.dataset.tab))){
    await pg.click(`[data-tab="${tab}"]`);
    await pg.waitForTimeout(120);
    if(!(await pg.evaluate(()=>!!window.axe))) await pg.addScriptTag({content:AXE});
    const v=await pg.evaluate(async()=>{
      const r=await axe.run(document,{runOnly:{type:"tag",values:["wcag2a","wcag2aa"]}});
      return r.violations.map(x=>({rule:x.id,impact:x.impact,
        nodes:x.nodes.slice(0,3).map(nd=>nd.target.join(" ")+" - "+((nd.any[0]||nd.all[0]||{}).message||"").slice(0,120))}));
    });
    for(const x of v) if(!ALLOW.some(([rule])=>rule===x.rule)) found.push(Object.assign({tab},x));
  }
  return found;
}

const STATES=[
  ["a page that has just loaded",       async()=>{}],
  ["a gene with an exon recommended",   async pg=>searchGene(pg,tx(false))],
  ["a gene with nothing recommended",   async pg=>searchGene(pg,tx(false,EX_ONE))],
  ["a finished CRISPOR ranking",        async pg=>{ await searchGene(pg,tx(false)); await rankCrispor(pg); }],
];

for(const scheme of ["light","dark"]){
  const {ctx,pg}=await page(scheme);
  for(const [label,setup] of STATES){
    await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});
    await setup(pg);
    for(const lang of ["fr","en"]){
      await pg.click(`[data-lang="${lang}"]`);
      await pg.waitForTimeout(150);
      const v=await audit(pg);
      add(`${scheme}, ${lang}, ${label}: no WCAG A/AA violation on any tab`,v.length===0,v.slice(0,3));
    }
  }
  await ctx.close();
}

add("no uncaught exception anywhere in the run",errors.length===0,errors.slice(0,2));
await browser.close(); srv.close();
console.log(`\n[${ENGINE}] ${p}/${n} passed`);
process.exit(p===n?0:1);
