/* "Paste a pair you already hold and the site will tell you what residual
 * genomic DNA would do with it."
 *
 * That claim shipped with unit coverage and a manual click-through, which does
 * not survive the session. This harness drives the real panel in a real
 * browser against the synthetic gene, and checks the two things that matter:
 * a correct pair is measured the same way a designed one is, and every way of
 * getting it wrong produces its OWN instruction rather than a bare not-found -
 * because a user sent hunting through the wrong field is worse served than one
 * told nothing.
 *
 * The oracle splices the transcript itself from the exon table, so the primers
 * it feeds in are located independently of the code being tested.
 *
 * Run:  node tools/e2e-verify.mjs        (ENGINE=chromium|firefox|webkit)
 */
import http from "http"; import fs from "fs"; import path from "path";
import {RC} from "../js/bio/seq.js";
import {CHR,EX,tx,spliceMine} from "./synth-gene.mjs";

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
const errors=[];
pg.on("pageerror",e=>errors.push(String(e)));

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

/* One call into the panel. Returns the rendered output and the stored result,
 * so a case can assert on either the measurement or the words. */
async function check(F,R){
  return pg.evaluate(async({F,R})=>{
    const $=i=>document.getElementById(i);
    document.querySelector('[data-tab="qpcr"]').click();
    $("vGene").value="SYNTH"; $("vF").value=F; $("vR").value=R;
    $("goVerify").click();
    for(let i=0;i<600&&$("goVerify").disabled;i++) await new Promise(r=>setTimeout(r,20));
    await new Promise(r=>setTimeout(r,60));
    const V=window.__crisprDesign.S.verify;
    return {text:($("vOut").innerText||"").replace(/\s+/g," ").trim(),
            status:($("stV").textContent||"").trim(),
            err:V&&V.V.error?V.V.error:null,
            res:V&&!V.V.error?{amp:V.V.amp,noJunction:V.V.noJunction,gSize:V.V.gSize,
                   run3:V.V.run3,spanning:V.V.spanning,ref:V.ref}:null,
            links:[...document.querySelectorAll("#vOut a")].map(a=>({
              t:a.textContent.trim(),f:/wp_f=/.test(a.href)?decodeURIComponent((a.href.match(/wp_f=([^&]*)/)||[])[1]||""):null,
              r:/wp_r=/.test(a.href)?decodeURIComponent((a.href.match(/wp_r=([^&]*)/)||[])[1]||""):null,
              blank:a.target==="_blank"&&/noopener/.test(a.rel)}))};
  },{F,R});
}

const {mrna,junc}=spliceMine(false);
const AT=junc[0].at;                       // first exon-exon junction, mRNA index

/* --- 1. a correct junction-spanning pair, measured like a designed one --- */
{
  const F=mrna.slice(AT-9,AT+16);           // 9 nt on exon 1, 16 on exon 2
  const R=RC(mrna.slice(AT+120,AT+144));
  const o=await check(F,R);
  add("a junction-spanning pair is located and measured",
      !!o.res&&o.res.amp===(AT+144)-(AT-9)&&o.res.spanning===true,
      {res:o.res,status:o.status});
  add("...and its measured 3' match is reported, not its arm alone",
      !!o.res&&typeof o.res.run3==="number"&&o.res.run3>=16,o.res&&o.res.run3);
  add("...on the transcript the site says it used",
      !!o.res&&o.res.ref==="synth.1",o.res&&o.res.ref);
  add("...and the genomic product is stated in the output",
      /ADN g|gDNA|g\u00e9nomique/.test(o.text),o.text.slice(0,120));
  add("In-Silico PCR links carry both primers and open in a new tab",
      o.links.length>=2&&o.links.some(l=>l.f===F&&l.r===R&&l.blank),
      o.links.map(l=>({t:l.t,ok:l.f===F&&l.r===R})));
}

/* --- 2. both primers inside ONE exon: the worst case, and legal to ask --- */
{
  const F=mrna.slice(20,44), R=RC(mrna.slice(150,174));   // exon 1 is 0..299
  const o=await check(F,R);
  add("a pair inside a single exon is accepted, not refused",!!o.res,o.status||o.text.slice(0,110));
  add("...flagged as crossing no junction",!!o.res&&o.res.noJunction===true,o.res);
  add("...with a genomic product equal to the cDNA one",
      !!o.res&&o.res.gSize===o.res.amp,o.res);
  add("...and the words say it is indistinguishable",
      /indiscernable|indistinguishable/.test(o.text),o.text.slice(0,200));
}

/* --- 3. every way of getting it wrong gets its own instruction --- */
const wrong=async(name,F,R,fr,en)=>{
  const o=await check(F,R);
  add(`wrong input: ${name}`,o.res===null&&fr.test(o.text),o.text.slice(0,170));
  await pg.evaluate(()=>document.querySelector('[data-lang="en"]').click());
  await pg.waitForTimeout(150);
  const o2=await check(F,R);
  add(`...and in English`,o2.res===null&&en.test(o2.text),o2.text.slice(0,170));
  await pg.evaluate(()=>document.querySelector('[data-lang="fr"]').click());
  await pg.waitForTimeout(150);
};
{
  const F=mrna.slice(AT-9,AT+16), R=RC(mrna.slice(AT+120,AT+144));
  await wrong("the two fields swapped",R,F,/invers|\u00e9chang/i,/swapped/i);
  await wrong("a reverse complement in the forward field",RC(F),R,/brin oppos/i,/opposite strand/i);
  await wrong("the reverse primer given as an mRNA excerpt",F,mrna.slice(AT+120,AT+144),
              /brin de l.ARNm|5.\u21923/i,/mRNA strand/i);
  await wrong("a primer that is intronic, not on the mRNA",CHR.slice(1400,1424),R,
              /intronique/i,/intronic/i);
  const absent="GCGCGCGCGCGCGCGCGCGCGCGCGC";
  if(CHR.indexOf(absent)<0&&CHR.indexOf(RC(absent))<0)
    await wrong("a primer absent from the gene entirely",absent,R,/introuvable/i,/cannot be found/i);
  else add("wrong input: a primer absent from the gene entirely",false,"fixture collision");
  await wrong("primers facing away from each other",
              mrna.slice(AT+120,AT+144),RC(mrna.slice(AT-9,AT+16)),
              /en amont|ne se font pas face/i,/upstream/i);
  await wrong("a primer too short to place",mrna.slice(20,28),R,/au moins 12/i,/at least 12/i);
}

/* --- 4. a result survives a language switch, as every other tab's does --- */
{
  const F=mrna.slice(AT-9,AT+16), R=RC(mrna.slice(AT+120,AT+144));
  await check(F,R);
  const before=await pg.evaluate(()=>(document.getElementById("vOut").innerText||"").length);
  await pg.evaluate(()=>document.querySelector('[data-lang="en"]').click());
  await pg.waitForTimeout(200);
  const after=await pg.evaluate(()=>({
    len:(document.getElementById("vOut").innerText||"").length,
    en:/cDNA amplicon|Product on gDNA/.test(document.getElementById("vOut").innerText||""),
    label:document.getElementById("l-vf").textContent}));
  await pg.evaluate(()=>document.querySelector('[data-lang="fr"]').click());
  await pg.waitForTimeout(200);
  const back=await pg.evaluate(()=>(document.getElementById("vOut").innerText||""));
  add("switching language keeps the result instead of blanking it",
      before>100&&after.len>100,{before,after:after.len});
  add("...and retranslates it, output and label alike",
      after.en&&/Forward primer/.test(after.label),after.label);
  add("...and switching back restores French",/Amplicon ADNc/.test(back),back.slice(0,80));
}

/* --- 5. the regression this harness found on its first run --------------
 * S.verify held only successes, and applyLang re-renders every tab that holds
 * a result, so switching language after a FAILED check painted the previous
 * success back over the error message. Pinned here: an error must survive a
 * language switch, as an error, in the new language. */
{
  const F=mrna.slice(AT-9,AT+16), R=RC(mrna.slice(AT+120,AT+144));
  await check(F,R);                                  // a success, to be stale
  const bad=await check(RC(F),R);                    // then a failure
  add("a failed check replaces the previous result, it does not sit beside it",
      bad.res===null&&/brin oppos/i.test(bad.text),bad.text.slice(0,120));
  await pg.evaluate(()=>document.querySelector('[data-lang="en"]').click());
  await pg.waitForTimeout(200);
  const after=await pg.evaluate(()=>(document.getElementById("vOut").innerText||"").replace(/\s+/g," "));
  add("...and a language switch keeps the error, instead of redrawing the stale success",
      /opposite strand/i.test(after)&&!/cDNA amplicon/.test(after),after.slice(0,150));
  await pg.evaluate(()=>document.querySelector('[data-lang="fr"]').click());
  await pg.waitForTimeout(150);
}

add("no uncaught exception anywhere in the run",errors.length===0,errors.slice(0,2));
/* And nothing rejected, asked of the page itself. */
{ const stranded=await pg.evaluate(()=>window.__rejFallback||[]);
  const all=rejected.concat(stranded);
  add("no promise rejected unhandled, on any document this run visited",
      all.length===0,all.slice(0,3)); }

await browser.close(); srv.close();
console.log(`\n[${ENGINE}] ${p}/${n} passed`);
process.exit(p===n?0:1);
