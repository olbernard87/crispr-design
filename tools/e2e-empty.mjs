/* Every "nothing found" message, actually rendered.
 *
 * These are the hardest strings in the interface to keep true, because nobody
 * sees them: the prime-editing message promised a 35 nt search horizon long
 * after the search reached 67, and no amount of designing guides would ever
 * have shown it. A fixture that starves each tab is the only way to read what
 * a user reads when the answer is no.
 *
 * The locus is AT-only, so it carries no NGG anywhere and no C to convert.
 * One fixture empties five tabs at once; the single-exon variant empties
 * RT-qPCR, which needs a junction rather than a PAM.
 *
 * Run:  node tools/e2e-empty.mjs        (ENGINE=chromium|firefox|webkit)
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

/* A and T only: no GG, so no NGG PAM anywhere, and no C for a CBE to convert.
   Seeded so a failure is reproducible rather than a one-off. */
let rng=424242;
const rnd=()=>((rng=(rng*1103515245+12345)&0x7fffffff)/0x7fffffff);
const CHR=Array.from({length:6000},()=>"AT"[Math.floor(rnd()*2)]).join("");

function tx(exons){
  return {chrom:"chr1",chromStart:exons[0][0],chromEnd:exons[exons.length-1][1],
    thickStart:exons[0][0]+50,thickEnd:exons[exons.length-1][1]-50,
    strand:"+",name:"synth.1",geneName:"SYNTH",transcriptType:"protein_coding",
    blockCount:exons.length,
    chromStarts:exons.map(e=>e[0]-exons[0][0]).join(",")+",",
    blockSizes:exons.map(e=>e[1]-e[0]).join(",")+",",tag:"MANE_Select"};
}
const THREE=[[1000,1300],[2200,2600],[4000,4400]];
const ONE=[[1000,2400]];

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

async function boot(exons){
  await pg.addInitScript(({CHR,T,lo,hi})=>{
    window.fetch=async(url)=>{
      const u=new URL(String(url)), q=u.searchParams, body={};
      if(u.pathname==="/search") body.positionMatches=[{matches:[{posName:q.get("search"),position:`chr1:${lo+1}-${hi}`}]}];
      else if(u.pathname==="/getData/track") body[q.get("track")]= q.get("track")==="knownGene"?[T]:[];
      else if(u.pathname==="/getData/sequence") body.dna=CHR.slice(+q.get("start"),+q.get("end"));
      return {ok:true,status:200,json:async()=>body};
    };
  },{CHR,T:tx(exons),lo:exons[0][0],hi:exons[exons.length-1][1]});
  await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});
}

/** Fill a tab's fields, press its button, and return what the user is told. */
async function ask(tab,fields,btn,out,status){
  return pg.evaluate(async({tab,fields,btn,out,status})=>{
    document.querySelector(`[data-tab="${tab}"]`).click();
    for(const [id,v] of Object.entries(fields)){
      const e=document.getElementById(id); if(e) e.value=v;
    }
    document.getElementById(btn).click();
    for(let i=0;i<500&&document.getElementById(btn).disabled;i++)
      await new Promise(r=>setTimeout(r,20));
    await new Promise(r=>setTimeout(r,80));
    const o=(document.getElementById(out)||{}).textContent||"";
    const s=(document.getElementById(status)||{}).textContent||"";
    return (o+" "+s).replace(/\s+/g," ").trim();
  },{tab,fields,btn,out,status});
}

/* Each case names what the user must be told. The point is not the exact
   wording but that the explanation is specific: "no PAM" and "every candidate
   was gated" send the researcher to different places, and the one thing a
   message must never do is state a bound the code no longer uses. */
/* The Design tab does its PAM scan when an exon is chosen, not when the gene
   is analysed, so asking it for a gene and reading the result shows only
   "exon selected". The second step has to be driven too. */
async function chooseExon(n){
  return pg.evaluate(async n=>{
    /* The guide verdict lands in st3, not st2: st2 reports the exon, st3
       reports what the scan found. Reading the wrong one shows "exon
       selected" and looks like the tab said nothing. */
    window.__crisprDesign.chooseExon(n);
    const read=()=>["st2","st3","gOut"].map(i=>(document.getElementById(i)||{}).textContent||"").join(" ");
    for(let i=0;i<300;i++){
      await new Promise(r=>setTimeout(r,20));
      if(/guide|crit|PAM/i.test(read())) break;
    }
    return read().replace(/\s+/g," ").trim();
  },n);
}

const CASES=[
  {label:"Design, no PAM in the exon", exons:THREE, tab:"design", btn:"goGene", out:"gOut", status:"st2",
   fields:{gene:"SYNTH",species:"hg38"}, then:"exon", want:/guide|PAM|crit/i},
  {label:"guide check, spacer absent from the locus", exons:THREE, tab:"guide", btn:"goRev", out:"revOut", status:"stRev",
   fields:{revGene:"SYNTH",revSeq:"GGGGGCCCCCGGGGGCCCCC",revNuc:"wt"}, want:/absente|not found/i},
  {label:"prime editing, no protospacer reaches the edit", exons:THREE, tab:"prime", btn:"goPrime", out:"xOut", status:"stX",
   fields:{xGene:"SYNTH",xEdit:"c.60A>G",xPam:"NGG"}, want:/protospacer/i},
  /* The refusal must now carry the measurement, not a guess: which exon it
     is about, how long each flanking intron actually is, and how many guides
     were found there. The old pattern matched the words "guides valides",
     which is exactly the hedged sentence that has been removed. */
  {label:"excision, no usable guide in the flanking introns", exons:THREE, tab:"excision", btn:"goExc", out:"eOut", status:"stE",
   fields:{eGene:"SYNTH",eExon:"2",eNuc:"wt"},
   want:/(?=[\s\S]*exon \d+)(?=[\s\S]*guide)(?=[\s\S]*\d+ (?:pb d'intron|bp of intron))/i},
  {label:"base editing, no convertible base", exons:THREE, tab:"base", btn:"goBase", out:"bOut", status:"stB",
   fields:{bGene:"SYNTH",bStrat:"istop",bEditor:"cbe",bPam:"NGG"}, want:/convertible/i},
  {label:"Sanger primers, sgRNA absent", exons:THREE, tab:"primers", btn:"goPrimers", out:"pOut", status:"stP",
   fields:{pGene:"SYNTH",pSeq:"GGGGGCCCCCGGGGGCCCCC"}, want:/absent|introuvable|not found/i},
  {label:"RT-qPCR, single-exon transcript has no junction", exons:ONE, tab:"qpcr", btn:"goQpcr", out:"qOut", status:"stQ",
   fields:{qGene:"SYNTH",qSeq:CHR.slice(1100,1120)}, want:/amorce|primer|exon/i},
];

let lastExons=null;
for(const c of CASES){
  if(c.exons!==lastExons){ await boot(c.exons); lastExons=c.exons; }
  let msg=await ask(c.tab,c.fields,c.btn,c.out,c.status);
  if(c.then==="exon") msg=await chooseExon(2);
  add(`${c.label}: says something`, msg.length>15, msg.slice(0,100));
  add(`${c.label}: and says what went wrong`, c.want.test(msg), msg.slice(0,140));
  /* The failure that hid for months: a message quoting a bound the code had
     stopped using. Nothing here may claim a 35 nt horizon again. */
  add(`${c.label}: quotes no stale horizon`, !/\b35 nt\b/.test(msg), msg.slice(0,140));
}

add("no uncaught exception anywhere in the run",errs.length===0,errs.slice(0,3));
/* And nothing rejected, asked of the page itself. */
{ const stranded=await pg.evaluate(()=>window.__rejFallback||[]);
  const all=rejected.concat(stranded);
  add("no promise rejected unhandled, on any document this run visited",
      all.length===0,all.slice(0,3)); }

await browser.close(); srv.close();
console.log(`\n[${ENGINE}] ${p}/${n} passed`);
process.exit(p===n?0:1);
