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
      return {html:el.innerHTML,text:el.textContent,
              rev:window.__crisprDesign&&window.__crisprDesign.S
                  ? JSON.parse(JSON.stringify(window.__crisprDesign.S.rev||null)) : null};
    },{sp:site.spacer,key,gene:"SYNTH"});

    add(`${nz.label} ${strand}: the tab produced a verdict`,
        /Conclusion/i.test(out.text),out.text.slice(0,120));
    add(`${nz.label} ${strand}: the genomic PAM is read on the right side`,
        !!out.rev&&out.rev.pam===site.pam,{got:out.rev&&out.rev.pam,want:site.pam});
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
await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});
await pg.click('[data-tab="guide"]');
const dupOut=await pg.evaluate(async sp=>{
  /* The reload emptied the form, so this case fills it itself rather than
     inheriting whatever a previous case happened to leave behind. */
  document.getElementById("revGene").value="SYNTH";
  document.getElementById("revSeq").value=sp;
  document.getElementById("revNuc").value="wt";
  document.getElementById("goRev").click();
  for(let i=0;i<60&&document.getElementById("goRev").disabled;i++) await new Promise(r=>setTimeout(r,50));
  await new Promise(r=>setTimeout(r,80));
  return document.getElementById("revOut").textContent;
},dup);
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

await browser.close(); srv.close();
console.log(`\n[${ENGINE}] ${p}/${n} passed`);
process.exit(p===n?0:1);
