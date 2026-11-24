/* Does the excision design actually delete the exon, and does the screening
 * PCR really give the two bands it promises?
 *
 * The oracle reconstructs the deleted allele from the two cut coordinates and
 * measures the amplicon in it, instead of trusting the tool's own
 * subtraction. The claim being checked is the one the user reads off a gel:
 * "WT 900 bp / deleted 507 bp". If that is wrong, the experiment looks like it
 * failed when it worked, or worse, like it worked when it did not.
 *
 * Run:  node tools/e2e-excision.mjs        (ENGINE=chromium|firefox|webkit)
 */
import http from "http"; import fs from "fs"; import path from "path";
import {RC} from "../js/bio/seq.js";
import {NUCLEASES} from "../js/bio/nucleases.js";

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

let rng=773311;
const rnd=()=>((rng=(rng*1103515245+12345)&0x7fffffff)/0x7fffffff);
const CHR=Array.from({length:6000},()=>"ACGT"[Math.floor(rnd()*4)]).join("");
const EX=[[1000,1200],[2000,2300],[3500,3700]];     // 0-based half-open
const [PREV,TARGET,NEXT]=EX;

function tx(minus,cds){
  const [ts,te]=cds||[1050,3650];
  return {chrom:"chr1",chromStart:1000,chromEnd:3700,thickStart:ts,thickEnd:te,
    strand:minus?"-":"+",name:"synth.1",geneName:"SYNTH",transcriptType:"protein_coding",
    blockCount:EX.length,chromStarts:EX.map(e=>e[0]-1000).join(",")+",",
    blockSizes:EX.map(e=>e[1]-e[0]).join(",")+",",tag:"MANE_Select"};
}

/* Where a guide sits, derived from its own sequence and PAM rather than from
   the coordinate the tool reported. `cut` is the first base 3' of the blunt
   break, i.e. protospacer position 18 for a 20 nt SpCas9 spacer. */
function locatePlus(sp,pm,nucKey){
  const nz=NUCLEASES[nucKey], L=nz.spacer, PL=nz.pam.length;
  for(let i=CHR.indexOf(sp);i>=0;i=CHR.indexOf(sp,i+1))
    if(CHR.slice(i+L,i+L+PL)===pm) return i+nz.cut;
  return null;
}
/* Minus strand, written out rather than squeezed into the line above: the
   protospacer occupies [i, i+L-1] on the plus strand read in reverse, so the
   cut - the BOUNDARY before its own base nz.cut, not that base - is at plus
   coordinate i+L-nz.cut.
   This harness carried i+L-1-nz.cut, the fifth independent copy of one
   off-by-one: js/bio/nucleases.js twice, js/tabs/guide.js, verify.js and
   here. Each was derived separately and all five agreed, which is exactly
   why none of them caught it. */
function locateMinus(sp,pm,nucKey){
  const nz=NUCLEASES[nucKey], L=nz.spacer, PL=nz.pam.length, r=RC(sp);
  for(let i=CHR.indexOf(r);i>=0;i=CHR.indexOf(r,i+1))
    if(i>=PL&&RC(CHR.slice(i-PL,i))===pm) return i+L-nz.cut;
  return null;
}
const cutOf=(g,nucKey)=> g.strand==="+" ? locatePlus(g.spacer,g.pam,nucKey)
                                        : locateMinus(g.spacer,g.pam,nucKey);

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

async function runCase({label,minus,nuc,cds,nonCoding}){
  await pg.addInitScript(({CHR,T})=>{
    window.fetch=async(url)=>{
      const u=new URL(String(url)), q=u.searchParams, body={};
      if(u.pathname==="/search") body.positionMatches=[{matches:[{posName:q.get("search"),position:"chr1:1001-3700"}]}];
      else if(u.pathname==="/getData/track") body[q.get("track")]= q.get("track")==="knownGene"?[T]:[];
      else if(u.pathname==="/getData/sequence") body.dna=CHR.slice(+q.get("start"),+q.get("end"));
      return {ok:true,status:200,json:async()=>body};
    };
  },{CHR,T:tx(minus,cds)});
  await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});
  const E=await pg.evaluate(async({nuc})=>{
    document.querySelector('[data-tab="excision"]').click();
    document.getElementById("eGene").value="SYNTH";
    document.getElementById("eExon").value="2";
    document.getElementById("eNuc").value=nuc;
    document.getElementById("eDeliv").value="rnp";
    document.getElementById("goExc").click();
    for(let i=0;i<400&&document.getElementById("goExc").disabled;i++)
      await new Promise(r=>setTimeout(r,20));
    await new Promise(r=>setTimeout(r,60));
    const S=window.__crisprDesign.S.exc;
    const prose=(document.getElementById("eOut").textContent||"").replace(/\s+/g," ");
    if(!S) return {msg:prose.slice(0,140),prose};
    return {prose,nuc:S.nuc,target:{n:S.target.n,start:S.target.start,end:S.target.end},
      prev:{end:S.prev.end}, next:{start:S.next.start},
      picked:S.picked.map(x=>({del:x.del,hybrid:x.hybrid,
        g1:{spacer:x.g1.spacer,pam:x.g1.pam,strand:x.g1.strand,cut:x.g1.cut},
        g2:{spacer:x.g2.spacer,pam:x.g2.pam,strand:x.g2.strand,cut:x.g2.cut},
        pcr:x.pcr&&{F:x.pcr.F.seq,R:x.pcr.R.seq,wt:x.pcr.wt,mut:x.pcr.mut}}))};
  },{nuc});

  /* A target exon entirely inside the UTR has a coding length of 0. It is
     neither "a multiple of 3" nor "not a multiple of 3": excising it shifts no
     frame at all. The old code tested `cl>0 && !mod3` and let cl===0 fall into
     the else branch, which told the user the excision shifts the reading frame
     and creates a premature stop - for an exon that codes for nothing. */
  if(nonCoding){
    add(`${label}: says the exon does not code`,
        /ne code pas|does not code/.test(E.prose||""),(E.prose||"").slice(0,170));
    add(`${label}: ...and does NOT claim the frame is shifted`,
        !/décale le cadre|shifts the frame|Cadre de lecture décalé|Reading frame shifted/.test(E.prose||""),
        (E.prose||"").slice(0,170));
    /* Match the CLAIM, not the phrase: the correct text says the multiple-of-3
       test does not apply, which contains those same words. */
    add(`${label}: ...and does not call it a multiple of 3 either`,
        !/est un multiple de 3|is a multiple of 3/.test(E.prose||""),(E.prose||"").slice(0,170));
    return;
  }
  if(!E.picked){ add(`${label}: produced pairs`,false,E.msg); return; }
  add(`${label}: produced pairs`,E.picked.length>0,E.picked.length);
  add(`${label}: targeted the middle exon with the right flanks`,
      E.target.start===TARGET[0]&&E.target.end===TARGET[1]
      &&E.prev.end===PREV[1]&&E.next.start===NEXT[0],
      {target:E.target,prev:E.prev,next:E.next});

  const bad=[];
  for(const q of E.picked){
    // 1. Both guides exist in the genome where they say they do.
    const c1=cutOf(q.g1,E.nuc), c2=cutOf(q.g2,E.nuc);
    if(c1===null||c2===null){ bad.push(`guide not found in the genome: ${c1===null?q.g1.spacer:q.g2.spacer}`); continue; }
    if(c1!==q.g1.cut) bad.push(`upstream cut: reports ${q.g1.cut}, the guide sits at ${c1}`);
    if(c2!==q.g2.cut) bad.push(`downstream cut: reports ${q.g2.cut}, the guide sits at ${c2}`);
    // 2. Both cuts are intronic, 30 nt clear of the exon, 80 nt of intron left.
    if(!(c1<=TARGET[0]-30)) bad.push(`upstream cut ${c1} is closer than 30 nt to the exon`);
    if(!(c2>=TARGET[1]+30)) bad.push(`downstream cut ${c2} is closer than 30 nt to the exon`);
    if(c1-PREV[1]<80) bad.push(`only ${c1-PREV[1]} nt of upstream intron left`);
    if(NEXT[0]-c2<80) bad.push(`only ${NEXT[0]-c2} nt of downstream intron left`);
    // 3. The reported deletion and residual intron are the real distances.
    if(q.del!==c2-c1) bad.push(`deletion reported ${q.del}, cuts are ${c2-c1} apart`);
    if(q.hybrid!==(c1-PREV[1])+(NEXT[0]-c2)) bad.push(`residual intron reported ${q.hybrid}`);
    if(!q.pcr){ bad.push("no screening PCR"); continue; }
    // 4. The screening PCR, measured on alleles built here.
    const del=CHR.slice(0,c1)+CHR.slice(c2);          // the deleted allele
    if(del.includes(CHR.slice(TARGET[0],TARGET[1]))) bad.push("the exon survives in the deleted allele");
    for(const [allele,name,want] of [[CHR,"WT",q.pcr.wt],[del,"deleted",q.pcr.mut]]){
      const fs=allele.indexOf(q.pcr.F), rs=allele.indexOf(RC(q.pcr.R));
      if(fs<0||rs<0){ bad.push(`${name} allele: primer absent`); continue; }
      if(allele.indexOf(q.pcr.F,fs+1)>=0||allele.indexOf(RC(q.pcr.R),rs+1)>=0)
        bad.push(`${name} allele: a primer occurs more than once in the locus`);
      const got=rs+q.pcr.R.length-fs;
      if(got!==want) bad.push(`${name} band: tool says ${want} bp, the allele gives ${got} bp`);
    }
    // 5. Both primers must sit outside what is removed, or they amplify nothing.
    const fs0=CHR.indexOf(q.pcr.F), rs0=CHR.indexOf(RC(q.pcr.R));
    if(!(fs0+q.pcr.F.length<=c1)) bad.push("the forward primer overlaps the deleted segment");
    if(!(rs0>=c2)) bad.push("the reverse primer overlaps the deleted segment");
    if(bad.length>4) break;
  }
  add(`${label}: cuts, deletion size and both band sizes check out against the rebuilt alleles`,
      bad.length===0,bad.slice(0,4));
}

for(const minus of [false,true]){
  const who=minus?"minus gene":"plus gene";
  await runCase({label:`${who}, SpCas9`,minus,nuc:"wt"});
  await runCase({label:`${who}, SaCas9`,minus,nuc:"sa"});
  /* CDS starting past the target exon makes that exon pure 5' UTR, cl === 0. */
  await runCase({label:`${who}, non-coding target exon`,minus,nuc:"wt",
                 cds:[2400,3650],nonCoding:true});
}
add("no uncaught exception anywhere in the run",errs.length===0,errs.slice(0,3));
/* And nothing rejected, asked of the page itself. */
{ const stranded=await pg.evaluate(()=>window.__rejFallback||[]);
  const all=rejected.concat(stranded);
  add("no promise rejected unhandled, on any document this run visited",
      all.length===0,all.slice(0,3)); }

/* ---------- a typed exon number is a question, not a hint ----------
 * Found by an outside review. parseInt takes a PREFIX: "2.5", "2junk" and
 * "2e0" all became exon 2, and "abc" became NaN, which fell through to the
 * automatic choice - so a slip in that field designed a different exon than
 * the one asked for, and rewrote the field to match, which hides it. An
 * EMPTY field is the automatic choice and must stay one. */
{
  const ask=async v=>pg.evaluate(async({v})=>{
    document.querySelector('[data-tab="excision"]').click();
    document.getElementById("eGene").value="SYNTH";
    document.getElementById("eExon").value=v;
    document.getElementById("goExc").click();
    for(let i=0;i<400&&document.getElementById("goExc").disabled;i++)
      await new Promise(r=>setTimeout(r,20));
    await new Promise(r=>setTimeout(r,80));
    const S=window.__crisprDesign.S.exc;
    return {designed:!!S, exon:S&&S.target&&S.target.n,
            field:document.getElementById("eExon").value,
            status:(document.getElementById("stE")||{}).textContent||""};
  },{v});
  /* 309 nines: all digits, so the shape test passes, and parseInt of it is
     Infinity - isFinite said no and the automatic choice took over, so an
     absurd entry silently designed some other exon. The rule is a SAFE
     integer, not "looks like digits". Found by an outside review. */
  for(const bad of ["2.5","2junk","2e0","abc"," 3x","9".repeat(309)]){
    const r=await ask(bad);
    /* Two refusals, two wordings: a shape that is not a number, and a number
       the field cannot act on. Both are refusals, and pinning only the first
       made the overflow case fail for its message rather than its result. */
    add(`"${bad.length>12?bad.slice(0,9)+"\u2026":bad}" is refused rather than rounded into an exon`,
        !r.designed&&/invalide|Invalid|hors limites|out of range/i.test(r.status),
        {designed:r.designed,status:r.status.slice(0,60)});
  }
  const blank=await ask("");
  /* Not "it designs": the automatic choice is free to land on exon 1, which
     has no intron upstream and therefore no pair - a real outcome, and one
     this fixture produces. What an empty field must never do is be REFUSED
     as malformed, and it must still make a choice, which the field shows. */
  add("an empty field is not refused as malformed",
      !/invalide|Invalid/i.test(blank.status),blank);
  add("...and the automatic choice still names an exon",
      /^\d+$/.test(blank.field),blank);
  const good=await ask("2");
  add("...and a plain number still selects that exon",
      good.designed&&good.exon===2,good);
}

await browser.close(); srv.close();
console.log(`\n[${ENGINE}] ${p}/${n} passed`);
process.exit(p===n?0:1);
