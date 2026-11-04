/* One language, everywhere, at every stage of a run.
 *
 * applyLang redraws the page by calling each renderer that owns a panel. A
 * renderer it forgets leaves that panel in the language the page loaded in,
 * and the result is a page in two languages - which no unit test can see,
 * because every renderer passes its own test in both languages when it is
 * actually called.
 *
 * The site's whole English interface contains no accented letter: measured,
 * tab by tab, before this harness was written. So an accented letter in the
 * English page is a panel applyLang did not reach, and finding it costs one
 * regular expression rather than a translation table. The reverse direction
 * has no such marker, so it is checked the other way - the panels that hold a
 * result must say something DIFFERENT in the two languages, or "no accents"
 * would also pass on a panel that renders nothing at all.
 *
 * The defect that prompted it: `if(S.exon) renderCrispor()` in applyLang. The
 * state it skipped - no exon chosen - is the state of every page that has
 * just loaded, so the CRISPOR box kept "Choisissez un exon ci-dessus" in the
 * English interface for the whole of the site's life. Fourteen harnesses
 * switched language only after choosing an exon.
 *
 * Run:  node tools/e2e-lang.mjs        (ENGINE=chromium|firefox|webkit)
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

const setLang=async lang=>{
  await pg.click(`[data-lang="${lang}"]`);
  await pg.waitForTimeout(250);
};

/** Every tab's visible text, in whatever language the page is in now. */
const sweep=()=>pg.evaluate(async()=>{
  const out={};
  for(const b of [...document.querySelectorAll("[data-tab]")]){
    const t=b.getAttribute("data-tab");
    b.click(); await new Promise(r=>setTimeout(r,120));
    out[t]=document.body.innerText;
  }
  document.querySelector('[data-tab="design"]').click();
  return out;
});

/* The marker. Scoped tightly: an accented letter, which the English interface
   does not contain anywhere - checked tab by tab, with no exception to carve
   out. If a legitimately accented name ever enters the English text (a cited
   author, a species), it goes in ALLOW with the reason, the way prose.mjs
   does it, rather than loosening the pattern. */
const ACCENT=/[éèêëàâäçîïôöûùüœÉÈÊÀÂÇÎÔÙŒ]/;
/* The exceptions, each with the reason, the way prose.mjs keeps its own.
   A cited author keeps the spelling of their name in every language. */
const ALLOW=["Grünewald"];   // Grünewald 2019, cited on the Method tab
const frenchLines=text=>text.split("\n").map(s=>s.trim())
  .filter(s=>s&&ACCENT.test(s)&&!ALLOW.some(a=>s.includes(a)));

const runGene=(T)=>pg.evaluate(async T=>{
  const $=i=>document.getElementById(i);
  window.__tx=T;
  document.querySelector('[data-tab="design"]').click();
  $("gene").value="SYNTH"; $("species").value="hg38";
  $("species").dispatchEvent(new Event("change",{bubbles:true}));
  $("goGene").click();
  for(let i=0;i<600&&$("goGene").disabled;i++) await new Promise(r=>setTimeout(r,20));
  await new Promise(r=>setTimeout(r,200));
  const S=window.__crisprDesign.S;
  return {exon:S.exon?S.exon.n:null,guides:(S.guides||[]).length};
},T);

/* The three states a reader can be in when they press EN, and the one the
   suite had never been in: nothing searched yet. */
const STATES=[
  ["a page that has just loaded",        null],
  ["a gene with nothing recommended",    tx(false,EX_ONE)],
  ["a gene with an exon and guides",     tx(false)],
];

for(const [label,T] of STATES){
  await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});
  if(T) await runGene(T);

  const fr=await sweep();
  await setLang("en");
  const en=await sweep();

  const leftovers=Object.entries(en).flatMap(([tab,text])=>
    frenchLines(text).map(l=>tab+": "+l.slice(0,100)));
  add(`${label}: the English interface has no French left in it`,
      leftovers.length===0,leftovers.slice(0,4));

  /* "No accents" also passes on an empty panel, so each tab has to have
     actually changed - except the ones whose words are the same in both
     languages, which is why this is a count and not a per-tab rule. */
  const changed=Object.keys(en).filter(t=>en[t]!==fr[t]).length;
  add(`${label}: ...because the tabs were redrawn, not emptied`,
      changed>=Object.keys(en).length-1,{changed,of:Object.keys(en).length});

  await setLang("fr");
  const back=await sweep();
  const stillEnglish=Object.entries(back).filter(([t,txt])=>txt===en[t]).map(([t])=>t);
  add(`${label}: ...and switching back restores French everywhere`,
      stillEnglish.length===0,stillEnglish);
}

/* The panel the defect was in, named, so a regression says which one broke
   rather than printing a sentence from an unnamed tab. */
await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});
for(const [label,T] of [["no gene searched",null],["no exon chosen",tx(false,EX_ONE)]]){
  if(T) await runGene(T);
  const frBox=await pg.evaluate(()=>document.getElementById("crisporBox").innerText);
  await setLang("en");
  const enBox=await pg.evaluate(()=>document.getElementById("crisporBox").innerText);
  add(`the CRISPOR box follows the language with ${label}`,
      !ACCENT.test(enBox)&&enBox!==frBox,{fr:frBox.slice(0,60),en:enBox.slice(0,60)});
  await setLang("fr");
}

/* The "did you mean" box, which is built from DATA rather than named after a
   dictionary key - so applyLang, which fills elements by key, could never
   reach it. A failed lookup in French kept "Vouliez-vous dire :" and its
   whole explanation under an English interface, and the box is on screen for
   exactly as long as the reader is stuck, which is when they read it.
   Found by an outside review; nothing here created a suggestion before, so
   nothing here could have caught it. The UCSC search is stubbed to answer
   with a neighbouring symbol and no match for what was typed, which is the
   shape that produces suggestions. */
await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});
await pg.evaluate(()=>{
  window.fetch=async u=>{
    const url=new URL(String(u)); const q=url.searchParams; const body={};
    if(url.pathname==="/search")
      body.positionMatches=[{matches:[{posName:"TP53",position:"chr1:1001-4400",
                                       description:"tumor protein p53"}]}];
    else body[q.get("track")]=[];
    return {ok:true,status:200,json:async()=>body};
  };
});
await pg.fill("#gene","TP53X");
await pg.click("#goGene");
for(let i=0;i<200&&!(await pg.$("#near-gene"));i++) await pg.waitForTimeout(25);
const nearFr=await pg.evaluate(()=>{const b=document.getElementById("near-gene");
  return b?b.innerText:"";});
add("a failed lookup offers what UCSC saw",/TP53/.test(nearFr)&&nearFr.length>0,nearFr.slice(0,80));
add("...in French, to begin with",/Vouliez-vous dire/.test(nearFr),nearFr.slice(0,60));
await setLang("en");
const nearEn=await pg.evaluate(()=>{const b=document.getElementById("near-gene");
  return b?b.innerText:"";});
add("...and it follows the language, like every other sentence on the page",
    /Did you mean/.test(nearEn)&&!ACCENT.test(nearEn),nearEn.slice(0,120));
add("...explanation included, not the heading alone",
    /Names UCSC found/.test(nearEn),nearEn.slice(-110));
/* The buttons are what the box is FOR: a relabelled box that no longer
   searches is a worse defect than an untranslated one. */
const works=await pg.evaluate(async()=>{
  const b=document.querySelector("#near-gene [data-near]"); if(!b) return null;
  b.click(); await new Promise(r=>setTimeout(r,200));
  return document.getElementById("gene").value;
});
add("...and its suggestion still fills the field and searches",works==="TP53",works);
await setLang("fr");

add("no uncaught exception anywhere in the sweep",errors.length===0,errors.slice(0,2));

await browser.close(); srv.close();
console.log(`\n[${ENGINE}] ${p}/${n} passed`);
process.exit(p===n?0:1);
