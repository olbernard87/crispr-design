/* The gene map's legend, read the way a user reads it.
 *
 * Why this file exists: the legend was a fixed list of four colours - retenu,
 * classé, candidat, écarté - printed under the diagram whatever the diagram
 * contained. Measured in a browser on HMMR exon 7, before the ranking step:
 * 14 of 14 ticks were grey, and three of the four advertised colours could not
 * exist, because finalRank and gateFail are written in exactly one place
 * (js/io/crispor.js) and that place runs only once a CRISPOR table has been
 * ranked. A legend naming colours that are absent reads as a broken drawing,
 * which is what a user reported.
 *
 * So the test is an equality, not a string match: the set of colours named in
 * the legend must equal the set of colours actually stroked in the diagram,
 * and each row's count must equal how many ticks carry it. That holds before
 * the ranking and after it, which is the only way the two states stay honest
 * when either side is edited later.
 *
 * Run:  node tools/e2e-map.mjs        (ENGINE=chromium|firefox|webkit)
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

/* A seeded ACGT chromosome: unlike the e2e-empty fixture this one must CARRY
   PAM sites, and enough of them that the five-row preview is capped and the
   "show the others" button exists - that button is the only exposed way to
   force a redraw without resetting the state the test has just built. */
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
await pg.setViewportSize({width:1280,height:800});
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
await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});

/* Read the diagram and its legend as two independent measurements: the ticks
   from the SVG's stroke attributes, the rows from the legend's own text. */
const readMap=()=>pg.evaluate(()=>{
  const host=document.getElementById("geneMap");
  const svg=host?host.querySelectorAll("svg")[1]:null;
  const ticks={};
  if(svg) svg.querySelectorAll("line[stroke^='var(--']").forEach(l=>{
    const c=l.getAttribute("stroke");
    if(c!=="var(--line)"&&c!=="var(--line-strong)") ticks[c]=(ticks[c]||0)+1;
  });
  const leg=host?host.querySelector(".legend"):null;
  const rows=leg?[...leg.querySelectorAll("i")].filter(i=>i.querySelector(".bar")).map(i=>({
    colour:i.querySelector(".bar").style.background,
    label:i.textContent.trim(),
    count:+(i.textContent.match(/\((\d+)\)\s*$/)||[0,-1])[1]
  })):[];
  return {ticks,rows,legendText:leg?leg.textContent.replace(/\s+/g," ").trim():"(no legend)"};
});

await pg.evaluate(async()=>{
  document.querySelector('[data-tab="design"]').click();
  document.getElementById("gene").value="SYNTH";
  document.getElementById("species").value="hg38";
  document.getElementById("goGene").click();
  for(let i=0;i<500&&document.getElementById("goGene").disabled;i++) await new Promise(r=>setTimeout(r,20));
  for(let i=0;i<300;i++){ await new Promise(r=>setTimeout(r,20));
    if(document.querySelectorAll("#geneMap svg").length>1) break; }
});

const before=await readMap();
add("the diagram draws at least one guide tick",Object.values(before.ticks).reduce((a,b)=>a+b,0)>0,before.ticks);
add("every colour drawn is named in the legend",
    Object.keys(before.ticks).every(c=>before.rows.some(r=>r.colour===c)),before);
add("no colour is named that is not drawn",
    before.rows.every(r=>before.ticks[r.colour]>0),before);
add("each legend row counts the ticks that carry it",
    before.rows.every(r=>r.count===before.ticks[r.colour]),before);
add("before any ranking, no guide is shown as kept or ranked",
    !before.ticks["var(--accent)"]&&!before.ticks["var(--pass)"],before.ticks);
add("...and the legend says those two states are still to come",
    /n'apparaissent qu'apr/.test(before.legendText)||/only appear after/.test(before.legendText),
    before.legendText);

/* Now the state the user reaches after the ranking: finalRank on the keepers,
   gateFail on a rejected one. Written straight into S, because the real path
   needs a pasted CRISPOR table and this test is about the drawing, not the
   parser. The redraw is triggered through the preview button, the one control
   that re-renders the guide list without clearing what was just set. */
const injected=await pg.evaluate(()=>{
  const S=window.__crisprDesign.S;
  const gs=(S.guides||[]).filter(g=>!g.fails.length);
  if(gs.length<6) return {ok:false,live:gs.length};
  S.cfg.n=3;
  S.final=gs.slice(0,6).map((g,i)=>Object.assign({},g,{finalRank:i+1}))
            .concat([Object.assign({},gs[6]||gs[5],{gateFail:"G1"})]);
  const b=document.getElementById("guideMore");
  if(!b) return {ok:false,noButton:true};
  b.click();
  return {ok:true,top:3,ranked:3,gated:1};
});
add("the fixture reaches a rankable state",injected.ok,injected);

const after=await readMap();
add("after ranking, every colour drawn is named",
    Object.keys(after.ticks).every(c=>after.rows.some(r=>r.colour===c)),after);
add("...and no colour is named that is not drawn",
    after.rows.every(r=>after.ticks[r.colour]>0),after);
add("...and every count still matches",
    after.rows.every(r=>r.count===after.ticks[r.colour]),after);
add("...the top guides are drawn as kept",after.ticks["var(--accent)"]===3,after.ticks);
add("...the ranked remainder is drawn as ranked",after.ticks["var(--pass)"]===3,after.ticks);
/* The reason red exists at all: a guide the off-target gate rejected is
   "écarté" in the step-5 table. It used to be drawn grey, the colour of a
   guide nobody has judged, so the map contradicted the table above it. */
add("...a guide rejected by the off-target gate is drawn as rejected",
    after.ticks["var(--fail)"]===1,after.ticks);
add("...and the “still to come” line is gone",
    !/n'apparaissent qu'apr|only appear after/.test(after.legendText),after.legendText);

/* Clicking an exon in the step-2 table must bring the guide list into view:
   with a dozen exons the new candidates render below the fold and nothing
   visible changes. */
const scrolled=await pg.evaluate(async()=>{
  window.scrollTo(0,0);
  await new Promise(r=>setTimeout(r,60));
  const y0=window.scrollY;
  const rows=[...document.querySelectorAll("#exonWell tr[data-exon]")];
  const other=rows.find(r=>!r.classList.contains("sel"));
  if(!other) return {ok:false,rows:rows.length};
  other.click();
  for(let i=0;i<400;i++){ await new Promise(r=>setTimeout(r,20));
    if(window.scrollY>y0+20) break; }
  await new Promise(r=>setTimeout(r,700));
  const s3=document.getElementById("s3");
  const h2=s3.querySelector("h2").getBoundingClientRect();
  const mast=document.querySelector(".mast").getBoundingClientRect().height;
  return {ok:true,y0,y1:window.scrollY,title:Math.round(h2.top),mast:Math.round(mast),
          h:window.innerHeight,off:s3.classList.contains("off")};
});
add("clicking another exon scrolls the page down",scrolled.ok&&scrolled.y1>scrolled.y0,scrolled);
/* Not "inside the viewport": the masthead is sticky, so a panel scrolled to
   y=0 has its title hidden behind the header. The title has to clear it. */
add("...and leaves the panel title clear of the sticky header",
    scrolled.ok&&!scrolled.off&&scrolled.title>=scrolled.mast-2&&scrolled.title<scrolled.h,scrolled);

add("no uncaught exception anywhere in the run",errs.length===0,errs.slice(0,3));
/* And nothing rejected, asked of the page itself. */
{ const stranded=await pg.evaluate(()=>window.__rejFallback||[]);
  const all=rejected.concat(stranded);
  add("no promise rejected unhandled, on any document this run visited",
      all.length===0,all.slice(0,3)); }

await browser.close(); srv.close();
console.log(`\n[${ENGINE}] ${p}/${n} passed`);
process.exit(p===n?0:1);
