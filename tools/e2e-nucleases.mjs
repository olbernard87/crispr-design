/* Seven nucleases are offered. One had ever made the round trip.
 *
 * Every CRISPOR assertion in this repository - unit and browser alike - used
 * the same shape of export: 20 nt, PAM in 3'. That is SpCas9 and its
 * relatives, and it is four of the seven. The reader took the first 20
 * characters of the column CRISPOR writes the guide into, which is the right
 * answer for exactly that family. SaCas9 survived by luck: 21 nt with the PAM
 * still in 3', so both sides of the comparison lost the same 21st base and
 * matched each other anyway. Cas12a did not, because its PAM is in 5' -
 * CRISPOR's own writer is explicit about it:
 *
 *     def concatGuideAndPam(guideSeq, pamSeq, pamPlusSeq=""):
 *         " return guide+pam or pam+guide, depending on pamIsFirst "
 *
 * with `elif pamIsCpf1(pam): GUIDELEN = 23; pamIsFirst = True`. So its file
 * carries TTTV + 23 nt, the first 20 characters are the PAM plus 16 nt of
 * spacer, and they equal no guide the site can produce. The site offered the
 * enzyme, told the reader to run CRISPOR with "23bp-TTTV", and then rejected
 * the file it had asked for - suggesting the reader had pasted the wrong
 * sequence.
 *
 * A harness that sweeps one enzyme cannot find that, and nothing else was
 * going to: the defect is invisible on four of seven and harmless on a fifth.
 * So this one takes the enzyme list itself as the fixture. Add a nuclease to
 * js/bio/nucleases.js and it is swept here without anyone remembering to add
 * it, the way e2e-all.mjs discovers harnesses rather than listing them.
 *
 * Three things per enzyme, because the defect had one shape in each:
 *   - the geometry the site generates (spacer length, PAM pattern and side,
 *     and the CRISPOR setting it tells the reader to pick);
 *   - the Design round trip, with the Guides and Off-targets files built the
 *     way CRISPOR builds them;
 *   - the guide-check tab, where the same spacer arrives pasted rather than
 *     generated and went wrong by the opposite arithmetic.
 *
 * Run:  node tools/e2e-nucleases.mjs        (ENGINE=chromium|firefox|webkit)
 */
import http from "http"; import fs from "fs"; import path from "path";
import {NUCLEASES, NUC, crisporMaxSeq} from "../js/bio/nucleases.js";
import {targetWithPam} from "../js/bio/crispor-rows.js";
import {CHR,tx} from "./synth-gene.mjs";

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

/* IUPAC, so a PAM is checked against the pattern the enzyme advertises rather
   than against a second copy of it written here. */
const IUPAC={A:"A",C:"C",G:"G",T:"T",R:"AG",Y:"CT",S:"GC",W:"AT",K:"GT",M:"AC",
             B:"CGT",D:"AGT",H:"ACT",V:"ACG",N:"ACGT"};
const pamOk=(pam,pattern)=>pam.length===pattern.length
  && pattern.split("").every((c,i)=>(IUPAC[c]||"").includes(pam[i]));

/* CRISPOR's concatGuideAndPam, in one line and in the same words. */
/* The production rule, not a copy of it. This harness had the ordering right
   while js/tabs/guide.js had it wrong, and nothing compared them - so the
   fixture files were written CRISPOR-style and the page told the reader to
   paste something else. */
const asCrispor=(spacer,pam,key)=>targetWithPam(spacer,pam,key);

const browser=await pw[ENGINE].launch();
const pg=await browser.newPage();
const errors=[]; pg.on("pageerror",e=>errors.push(String(e)));
const rejected=[];
await pg.exposeFunction("__rejSink",s=>{rejected.push(String(s));});
await pg.addInitScript(()=>{
  addEventListener("unhandledrejection",e=>{
    const s=String((e.reason&&(e.reason.stack||e.reason.message))||e.reason).slice(0,400);
    try{ window.__rejSink(s); }
    catch(_){ (window.__rejFallback=window.__rejFallback||[]).push(s); } }); });
await pg.addInitScript(({CHR,T})=>{
  window.fetch=async(url)=>{
    const u=new URL(String(url)), q=u.searchParams, body={};
    if(u.pathname==="/search") body.positionMatches=[{matches:[{posName:q.get("search"),position:"chr1:1001-4400"}]}];
    else if(u.pathname==="/getData/track") body[q.get("track")]= q.get("track")==="knownGene"?[T]:[];
    else if(u.pathname==="/getData/sequence") body.dna=CHR.slice(+q.get("start"),+q.get("end"));
    return {ok:true,status:200,json:async()=>body};
  };
},{CHR,T:tx(false)});
await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});

/** Design tab: run the fixture with one nuclease, and report what it made. */
const design=key=>pg.evaluate(async key=>{
  const $=i=>document.getElementById(i);
  document.querySelector('[data-tab="design"]').click();
  $("gene").value="SYNTH"; $("species").value="hg38"; $("nuc").value=key;
  $("nuc").dispatchEvent(new Event("change",{bubbles:true}));
  $("goGene").click();
  for(let i=0;i<600&&$("goGene").disabled;i++) await new Promise(r=>setTimeout(r,20));
  for(let i=0;i<300&&!$("crisporIn");i++) await new Promise(r=>setTimeout(r,20));
  const S=window.__crisprDesign.S;
  return {cfgNuc:S.cfg&&S.cfg.nuc,
          pool:(S.guides||[]).filter(g=>!g.fails.length).map(g=>({spacer:g.spacer,pam:g.pam})),
          step4:($("crisporBox")||{innerText:""}).innerText,
          deep:((($("crisporBox")||document.createElement("div"))
                  .querySelector('a[href*="crispor.py"]'))||{}).href||"",
          seqStart:S.seqStart, win:(S.seq||"").length};
},key);

/** Paste a Guides table and report how many guides the ranking matched. */
const rank=t=>pg.evaluate(async t=>{
  const $=i=>document.getElementById(i);
  $("crisporIn").value=t;
  $("goParse").click();
  await new Promise(r=>setTimeout(r,400));
  return {st4:($("st4")||{}).textContent||"",
          ranked:(window.__crisprDesign.S.final||[]).filter(g=>g.finalRank)
                   .map(g=>g.spacer)};
},t);

const asFile=(name,text)=>({name,mimeType:"text/tab-separated-values",buffer:Buffer.from(text,"utf8")});

for(const key of Object.keys(NUCLEASES)){
  const z=NUC(key);
  const d=await design(key);

  add(`${key}: the fixture yields candidates`,d.pool.length>0,d.pool.length);
  if(!d.pool.length) continue;
  add(`${key}: the run uses the nuclease that was asked for`,d.cfgNuc===key,d.cfgNuc);
  const wrongLen=d.pool.filter(g=>g.spacer.length!==z.spacer).slice(0,3);
  add(`${key}: every spacer is ${z.spacer} nt`,wrongLen.length===0,wrongLen);
  const wrongPam=d.pool.filter(g=>!pamOk(g.pam,z.pam)).slice(0,3);
  add(`${key}: every PAM matches ${z.pam}`,wrongPam.length===0,wrongPam);
  /* The setting the reader is told to pick in CRISPOR. It carries the guide
     length and the PAM, which is what decides the file's own shape - so a
     wrong line here and a wrong reader are the same defect seen twice. */
  add(`${key}: step 4 names the CRISPOR setting "${z.crispor}"`,
      d.step4.includes(z.crispor),d.step4.slice(0,160));

  /* The prefilled form, read off the rendered page rather than off the source.
     CRISPOR takes the assembly and the sequence in its URL WITHOUT running,
     so the steps that asked the reader for them collapse into one link. The
     PAM is deliberately absent: it is what CRISPOR executes on, and a link
     carrying it starts a job on a public server the reader never asked to
     use. Measured against the live site on 2026-12-11. */
  /* Whether a prefilled link is offered depends on how long a region CRISPOR
     will take for THIS PAM, and those ceilings differ by a factor of fifteen:
     150 bp for SpRY, 600 for SpG, 2300 for the rest. Each was read off the
     running site. The harness asks the same question the page does rather
     than carrying a list of nucleases, so a fixture whose window grows past
     one of the ceilings changes the expectation here automatically instead of
     failing as a mystery. */
  const fits=d.win<=crisporMaxSeq(z.pam);
  if(!fits){
    add(`${key}: a window past this PAM's ceiling gets no link, not one that errors`,
        d.deep==="",{win:d.win,max:crisporMaxSeq(z.pam),deep:d.deep});
    add(`${key}: ...and the copy-and-paste steps are still there`,
        /collez-la|paste it into step 1/.test(d.step4),d.step4.slice(0,200));
  } else {
    const q=d.deep?new URL(d.deep).searchParams:null;
    add(`${key}: the page offers a prefilled CRISPOR form`,
        !!d.deep&&d.deep.startsWith("https://crispor.gi.ucsc.edu/crispor.py?"),
        {win:d.win,max:crisporMaxSeq(z.pam),deep:d.deep});
    /* The sequence travels under a FASTA header, exactly as the copy button
       hands it over, and the header's name is repeated in seqName so CRISPOR
       titles the results. Checked as a relation - header, newline, then the
       window - rather than as a length, which stopped meaning anything the
       moment a name was added in front of it. */
    const qs=(q&&q.get("seq"))||"", qn=(q&&q.get("seqName"))||"";
    add(`${key}: ...on this assembly, carrying the named sequence itself`,
        !!q&&q.get("org")==="hg38"&&!!qn
        &&qs.startsWith(">"+qn+"\n")&&qs.length===d.win+qn.length+2,
        {org:q&&q.get("org"),seqName:qn,seqLen:qs.length,win:d.win});
    /* The rule, not the spelling: neither parameter may appear, because each
       one on its own makes CRISPOR run instead of render its form. */
    add(`${key}: ...and neither pam nor pos, which would start the run`,
        !!q&&q.get("pam")===null&&q.get("pos")===null,
        {pam:q&&q.get("pam"),pos:q&&q.get("pos")});
  }

  /* The round trip, with the column built the way CRISPOR builds it. */
  const some=d.pool.slice(0,6);
  const guides="guideId\ttargetSeq\tmitSpecScore\tcfdSpecScore\tofftargetCount\n"
    +some.map((g,i)=>`g${i+1}\t${asCrispor(g.spacer,g.pam,key)}\t${80-i}\t${75-i}\t0 - 0 - 0 - ${5+i}`).join("\n");
  const r=await rank(guides);
  /* Every spacer sent is found - not "as many rows as rows sent". A guide is
     looked up on either strand, because CRISPOR reports the protospacer as
     read on the strand it found it on, so under a permissive PAM a spacer and
     its reverse complement can BOTH be real guides in the same window and one
     pasted row legitimately answers for two. SpRY ranked 7 from 6 rows on the
     first run of this harness, which is the lookup working, not failing. */
  const missed=some.map(g=>g.spacer).filter(sp=>!r.ranked.includes(sp));
  add(`${key}: every guide in a file written as CRISPOR writes it is matched`,
      missed.length===0,{sent:some.length,missed,ranked:r.ranked.length,st4:r.st4.slice(0,90)});

  /* And the Off-targets file, whose guide column CRISPOR builds with the very
     same function - so it goes wrong in the same way and has to be read the
     same way. Asserted through the breakdown, which only appears when the
     file's rows reached the guide they belong to. */
  const ot="guideId\tguideSeq\tofftargetSeq\tmismatchPos\tmismatchCount\tmitOfftargetScore\tcfdOfftargetScore\tchrom\tstart\tend\tstrand\tlocusDesc\n"
    +some.map((g,i)=>{const t=asCrispor(g.spacer,g.pam,key);
      return `g${i+1}\t${t}\t${t}\t....\t3\t0.1\t0.2\tchr9\t1\t2\t+\texon:FOO`;}).join("\n");
  await pg.setInputFiles("#otFile",[asFile("offtargets_synth.tsv",ot)]);
  await pg.waitForTimeout(500);
  const withOt=await pg.evaluate(()=>{
    const S=window.__crisprDesign.S;
    return {keys:S.offt?Object.keys(S.offt).length:0,
            st4:(document.getElementById("st4")||{}).textContent||""};
  });
  add(`${key}: an Off-targets file written the same way aggregates per guide`,
      withOt.keys===some.length,{want:some.length,got:withOt.keys,st4:withOt.st4.slice(0,90)});

  /* The guide-check tab. The spacer arrives pasted rather than generated, and
     the file is looked up from it - the opposite direction, which is how the
     same defect reappeared there after the reader was fixed. */
  const g0=d.pool[0];
  const rev=await pg.evaluate(async({key,spacer})=>{
    const $=i=>document.getElementById(i);
    document.querySelector('[data-tab="guide"]').click();
    $("revGene").value="SYNTH"; $("revSpecies").value="hg38";
    $("revNuc").value=key; $("revNuc").dispatchEvent(new Event("change",{bubbles:true}));
    $("revSeq").value=spacer;
    $("goRev").click();
    for(let i=0;i<600&&$("goRev").disabled;i++) await new Promise(r=>setTimeout(r,20));
    await new Promise(r=>setTimeout(r,120));
    const S=window.__crisprDesign.S;
    return {spacer:S.rev&&S.rev.spacer,nuc:S.rev&&S.rev.nuc,validPam:!!(S.rev&&S.rev.validPam)};
  },{key,spacer:g0.spacer});
  add(`${key}: a pasted spacer is located whole, not truncated`,
      rev.spacer===g0.spacer&&rev.nuc===key,rev);
  add(`${key}: ...and its PAM is read as valid`,rev.validPam===true,rev);

  await pg.setInputFiles("#revCrisporFile",[asFile("guides_synth.tsv",guides)]);
  await pg.waitForTimeout(600);
  const revRow=await pg.evaluate(()=>{
    const S=window.__crisprDesign.S;
    return {row:!!(S.revSpec&&S.revSpec.row),loaded:!!(S.revSpec&&S.revSpec.loaded),
            st:(document.getElementById("stRev")||{}).textContent||""};
  });
  add(`${key}: ...and the guide finds itself in its own CRISPOR file`,
      revRow.row===true,revRow);
}

add("no uncaught exception anywhere in the sweep",errors.length===0,errors.slice(0,2));
const pageRej=await pg.evaluate(()=>window.__rejFallback||[]);
add("no promise rejected unhandled",rejected.length===0&&pageRej.length===0,
    rejected.concat(pageRej).slice(0,2));

await browser.close(); srv.close();
console.log(`\n[${ENGINE}] ${p}/${n} passed`);
process.exit(p===n?0:1);
