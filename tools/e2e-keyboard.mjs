/* The central decision, made without a mouse.
 *
 * Choosing an exon was a click on a table row or on a rectangle in the gene
 * map, and neither could take focus: no tabindex, no role, no key handler.
 * The site styles :focus-visible, gives every tooltip tabindex="0", and the
 * one action it exists to inform could not be reached from a keyboard.
 * Nothing caught it because every harness chose an exon by dispatching a
 * click, which is exactly the thing a keyboard user cannot do.
 *
 * So this harness never clicks and never calls .focus(). It presses Tab
 * until the focus lands where it should, and Enter or Space to act - the
 * only two things the reader has. Reached BY TAB is the claim; an element
 * that can be focused by script but not by Tab is still unreachable.
 *
 * Run:  node tools/e2e-keyboard.mjs      (ENGINE=chromium|firefox|webkit)
 */
import http from "http"; import fs from "fs"; import path from "path";
import {CHR,EX_ONE,tx} from "./synth-gene.mjs";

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
const add=(name,c,extra="")=>{n++;console.log(`${c?"PASS":"FAIL"} [${ENGINE}] ${name}`
  +(c?"":"  "+JSON.stringify(extra)));if(c)p++;};

const browser=await pw[ENGINE].launch();
const pg=await browser.newPage();
const errors=[]; pg.on("pageerror",e=>errors.push(String(e)));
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

/* The search itself is not under test here, so it is started by script; what
   follows it is done with the keyboard alone. */
const search=async T=>{
  await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});
  await pg.evaluate(async T=>{
    const $=i=>document.getElementById(i);
    window.__tx=T;
    $("gene").value="SYNTH"; $("goGene").click();
    for(let i=0;i<600&&$("goGene").disabled;i++) await new Promise(r=>setTimeout(r,20));
    await new Promise(r=>setTimeout(r,200));
  },T);
};
const focused=()=>pg.evaluate(()=>{
  const a=document.activeElement;
  return {cls:a&&a.className&&String(a.className),exon:a&&a.dataset?a.dataset.exon||null:null,
          tag:a&&a.tagName};
});
const state=()=>pg.evaluate(()=>{
  const S=window.__crisprDesign.S;
  return {exon:S.exon?S.exon.n:null,guides:(S.guides||[]).length,
          pressed:[...document.querySelectorAll(".exbtn[aria-pressed=true]")].map(b=>b.dataset.exon)};
});
/* Tab from the gene field until an exon button has the focus, or give up.
   Starting from the field the reader just typed into, which is where their
   focus actually is after a search. */
const tabToExon=async want=>{
  await pg.focus("#gene");
  for(let i=0;i<120;i++){
    await pg.keyboard.press("Tab");
    const f=await focused();
    if(/\bexbtn\b/.test(f.cls||"")&&(want==null||f.exon===String(want))) return {reached:true,presses:i+1,f};
  }
  return {reached:false,f:await focused()};
};

/* ---- three exons: reach one, choose it, keep the place ---------------- */
await search(tx(false));
const before=await state();
const t1=await tabToExon(null);
add("an exon can be reached with Tab alone",t1.reached,t1);
if(t1.reached){
  const target=t1.f.exon===String(before.exon)?null:t1.f.exon;
  /* Go to an exon that is NOT the recommended one, so choosing it is a real
     change rather than a re-press of what is already selected. */
  let r=t1;
  for(let i=0;i<10&&r.f.exon===String(before.exon);i++){
    await pg.keyboard.press("Tab"); r={f:await focused()};
  }
  const pick=r.f.exon;
  add("...and an exon other than the recommended one is reachable too",
      !!pick&&pick!==String(before.exon),{pick,reco:before.exon});
  await pg.keyboard.press("Enter");
  await pg.waitForTimeout(600);
  const s1=await state();
  add("Enter on an exon chooses it",String(s1.exon)===pick,{chosen:s1.exon,want:pick});
  add("...and designs guides there",s1.guides>0,s1);
  add("...and the button says it is the chosen one",
      s1.pressed.length===1&&s1.pressed[0]===pick,s1.pressed);
  const f1=await focused();
  /* The table is redrawn on every choice. Without the restore, focus falls
     to <body> and the next Tab starts from the top of the page. */
  add("...and the focus stays on that exon after the table is redrawn",
      /\bexbtn\b/.test(f1.cls||"")&&f1.exon===pick,f1);

  /* Space, the other key a button answers to, on the next exon down. Forward
     and not back: the first version pressed Shift+Tab, and when the exon it
     had just chosen was the first row, there was no previous exon to reach -
     it walked into the column headers, which is correct. The recommended
     row carries a focusable star between two exon buttons, hence the loop. */
  let f2=await focused();
  for(let i=0;i<6&&!(/\bexbtn\b/.test(f2.cls||"")&&f2.exon!==pick);i++){
    await pg.keyboard.press("Tab"); f2=await focused();
  }
  if(/\bexbtn\b/.test(f2.cls||"")&&f2.exon!==pick){
    await pg.keyboard.press("Space");
    await pg.waitForTimeout(600);
    const s2=await state();
    add("Space chooses an exon as well",String(s2.exon)===f2.exon,{chosen:s2.exon,want:f2.exon});
  } else add("Tab walks on to the next exon",false,f2);
}

/* ---- one exon: the case where the keyboard is the only way out -------- */
/* Nothing is recommended for a single-exon gene, so the page stops and says
   to pick an exon. If the reader cannot pick one, that sentence is an order
   they cannot follow. */
await search(tx(false,EX_ONE));
const s0=await state();
add("single exon: nothing is chosen for the reader",s0.exon==null,s0);
const t2=await tabToExon(1);
add("single exon: its one exon is reachable with Tab",t2.reached,t2);
if(t2.reached){
  await pg.keyboard.press("Enter");
  await pg.waitForTimeout(600);
  const s3=await state();
  add("single exon: ...and Enter designs guides on it",s3.exon===1&&s3.guides>0,s3);
}

/* ---- the mouse still works ------------------------------------------- */
await search(tx(false));
await pg.click('tbody tr[data-exon="3"] td.num-c');
await pg.waitForTimeout(600);
const sm=await state();
add("a click on the row, away from the button, still chooses it",sm.exon===3,sm);

add("no uncaught exception anywhere in the run",errors.length===0,errors.slice(0,2));
await browser.close(); srv.close();
console.log(`\n[${ENGINE}] ${p}/${n} passed`);
process.exit(p===n?0:1);
