/* The soft-masking UCSC sends, and what the page does with it.
 *
 * Reported twice in one afternoon. On the first gene, none of the three Sanger
 * pairs gave a single band on a gel - "there is always two bands". On the
 * second, UCSC In-Silico PCR returned no product at all for pair 1, which
 * reads as the opposite failure and is the same one. Both pairs passed every
 * criterion the site checked: length, Tm, GC, longest homopolymer, no N. The
 * criterion that decided the experiment was not checked at all - the primers
 * sat inside Alu elements. The Alu family runs to about a million copies in
 * the human genome, so such a primer has not one annealing site but hundreds
 * of thousands; the PCR makes a mixture of lengths, and In-Silico PCR, which
 * refuses to report a primer with too many matches, reports nothing.
 *
 * The information was on the wire the whole time and was being thrown away:
 * the UCSC sequence endpoint serves SOFT-MASKED sequence - lower case where
 * RepeatMasker called a repeat - and every tab did .toUpperCase() on it as it
 * arrived. Measured on a live 300 nt window of the second gene: 131 of 300
 * bases lower case.
 *
 * tools/test.mjs asserts the gate itself on primerStats. What it cannot see is
 * the wiring: whether the case survives the fetch, the window slicing and the
 * reverse complement, and whether the reader is told. Four cases, each a
 * different way the wiring can be wrong:
 *
 *   1. A clean window must show no repeat chip at all - a check that only ever
 *      fires is indistinguishable from one that always fires.
 *   2. A repeat under PART of the chosen primer must be reported, naming the
 *      measured percentage, and must NOT change which pair is chosen: below
 *      the threshold the site reports and lets the reader weigh it, because a
 *      repeat under the 5' end is not the defect a repeat under the 3' end is.
 *   3. A repeat under the WHOLE of the chosen primer must send the design
 *      somewhere else. This is the assertion that proves the mask reaches the
 *      filter and not only the label.
 *   4. A wholly repeated window must produce the sentence, not an empty panel.
 *
 * The fixture is mocked at fetch, so no network and no UCSC. The masked ranges
 * travel in the URL rather than in a variable, because js/data/cache.js keys
 * on the request URL: a second design over the same coordinates would be
 * served the first, unmasked answer.
 *
 * Run:  node tools/e2e-repeat.mjs         (ENGINE=chromium|firefox|webkit)
 */
import http from "http"; import fs from "fs"; import path from "path";
import {FAR_BAND, FAR_REV, REPEAT_REFUSE, REV_BAND, TOCUT_BAND} from "../js/bio/primers.js";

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

/* One long exon, so the Sanger window has room for a forward primer 150-310 bp
   before the cut and a reverse one 250-550 bp after it without leaving it. */
let rng=20261027;
const rnd=()=>((rng=(rng*1103515245+12345)&0x7fffffff)/0x7fffffff);
const CHR=Array.from({length:7000},()=>"ACGT"[Math.floor(rnd()*4)]).join("");
const EX=[[1000,1300],[2000,4600],[5200,5600]];
const T={chrom:"chr1",chromStart:EX[0][0],chromEnd:EX[2][1],
  thickStart:EX[0][0]+50,thickEnd:EX[2][1]-50,
  strand:"+",name:"synth.1",geneName:"SYNTH",transcriptType:"protein_coding",
  blockCount:EX.length,
  chromStarts:EX.map(e=>e[0]-EX[0][0]).join(",")+",",
  blockSizes:EX.map(e=>e[1]-e[0]).join(",")+",",tag:"MANE_Select"};

/* A SpCas9 site in the middle of the long exon: 20 nt of spacer followed by
   NGG. Found rather than written out, so the fixture and the spacer cannot
   disagree about what CHR contains. */
let SPACER=null;
for(let i=3100;i<3400&&!SPACER;i++)
  if(CHR.slice(i+21,i+23)==="GG") SPACER=CHR.slice(i,i+20);
if(!SPACER){ console.log("FAIL no PAM site in the fixture exon"); process.exit(1); }

const browser=await pw[ENGINE].launch();
const pg=await browser.newPage();
await pg.setViewportSize({width:1280,height:900});
const errs=[]; pg.on("pageerror",e=>errs.push(String(e)));
const rejected=[];
await pg.exposeFunction("__rejSink",s=>{rejected.push(String(s));});
await pg.addInitScript(()=>{
  addEventListener("unhandledrejection",e=>{
    const s=String((e.reason&&(e.reason.stack||e.reason.message))||e.reason).slice(0,400);
    try{ window.__rejSink(s); }
    catch(_){ (window.__rejFallback=window.__rejFallback||[]).push(s); } }); });

await pg.addInitScript(({CHR,T,SPACER,lo,hi})=>{
  /* The ranges to lower-case, read from the URL this document was opened
     with: "?m=3200-3210,4000-4100" in CHR coordinates. The strand comes the
     same way, because the mask's one chance to be lost is the exon flip. */
  const qp=new URLSearchParams(location.search);
  if(qp.get("s")==="-") T={...T,strand:"-"};
  let seq=CHR;
  /* "?at=1" replaces the whole locus with AT, keeping only the 23 nt of
     spacer and PAM so the cut is still found. Nothing is masked, and no
     length reaches the Tm range: the OTHER branch of the failure message. */
  if(qp.get("at")){
    const i=CHR.indexOf(SPACER);
    seq="AT".repeat(Math.ceil(CHR.length/2)).slice(0,CHR.length);
    seq=seq.slice(0,i)+CHR.slice(i,i+23)+seq.slice(i+23);
  }
  const ranges=(qp.get("m")||"")
    .split(",").filter(Boolean).map(s=>s.split("-").map(Number));
  if(ranges.length){
    const a=seq.split("");
    ranges.forEach(([s,e])=>{ for(let i=s;i<e&&i<a.length;i++) a[i]=a[i].toLowerCase(); });
    seq=a.join("");
  }
  window.fetch=async(url)=>{
    const u=new URL(String(url),location.origin), q=u.searchParams, body={};
    if(u.pathname==="/search") body.positionMatches=[{matches:[{posName:q.get("search"),position:`chr1:${lo+1}-${hi}`}]}];
    else if(u.pathname==="/getData/track") body[q.get("track")]= q.get("track")==="knownGene"?[T]:[];
    /* Served WITH its case, which is the whole point: the real endpoint does
       the same and the site used to flatten it on arrival. */
    else if(u.pathname==="/getData/sequence") body.dna=seq.slice(+q.get("start"),+q.get("end"));
    else return {ok:false,status:404,json:async()=>({})};
    return {ok:true,status:200,json:async()=>body};
  };
},{CHR,T,SPACER,lo:EX[0][0],hi:EX[2][1]});

/* One design run on a freshly loaded document. Reloading is not tidiness: the
   JSON cache is keyed on the request URL, so the second run over the same
   coordinates would be handed the first run's answer, masked or not. */
async function design(mask,strand,atOnly){
  const qp=[]; if(mask) qp.push("m="+mask); if(strand) qp.push("s="+encodeURIComponent(strand));
  if(atOnly) qp.push("at=1");
  const qs=qp.length?"?"+qp.join("&"):"";
  await pg.goto(`http://127.0.0.1:${PORT}/index.html${qs}`,{waitUntil:"networkidle"});
  return pg.evaluate(async({sp})=>{
    document.querySelector('[data-tab="primers"]').click();
    document.getElementById("pGene").value="SYNTH";
    document.getElementById("pSpecies").value="hg38";
    document.getElementById("pSeq").value=sp;
    document.getElementById("goPrimers").click();
    for(let i=0;i<600&&document.getElementById("goPrimers").disabled;i++)
      await new Promise(r=>setTimeout(r,20));
    await new Promise(r=>setTimeout(r,200));
    const S=window.__crisprDesign.S.primers;
    const out=document.getElementById("pOut");
    const chips=[...out.querySelectorAll('[data-tipkey="g.repeat"]')]
      .map(c=>c.textContent.replace(/\s+/g," ").trim());
    return {pairs:S&&S.picked?S.picked.length:0,
            F:S&&S.picked&&S.picked[0]?S.picked[0].F.seq:null,
            rep:S&&S.picked&&S.picked[0]?S.picked[0].F.rep:null,
            inRepeat:S&&S.picked&&S.picked[0]?S.picked[0].F.inRepeat:null,
            widened:S&&S.widened?{F:!!S.widened.F,R:!!S.widened.R}:null,
            amps:S&&S.picked?S.picked.map(p=>p.amp):null,
            rEnds:S&&S.picked?S.picked.map(p=>p.R.end-S.cut):null,
            cut:S?S.cut:null, winA:S?S.winA:null,
            toCuts:S&&S.picked?S.picked.map(p=>p.toCut):null,
            farChips:[...out.querySelectorAll('[data-tipkey="g.far"]')]
              .map(c=>c.textContent.replace(/\s+/g," ").trim()),
            notes:[...out.querySelectorAll(".note.warn")]
              .map(d=>d.textContent.replace(/\s+/g," ").trim()),
            widenNote:(()=>{const d=out.querySelector("[data-widen]");
              return d?{sides:d.dataset.widen,
                        text:d.textContent.replace(/\s+/g," ").trim()}:null;})(),
            chips, note:(out.querySelector(".note.warn")||{}).textContent||""};
  },{sp:SPACER});
}

/* ---- 1. a clean window says nothing about repeats ---- */
const clean=await design(null);
add("the fixture designs Sanger pairs at all",clean.pairs>0,clean);
add("a window with no masked base shows no repeat chip",
    clean.chips.length===0,clean.chips);
add("...and the chosen forward primer reports a zero masked fraction",
    clean.rep===0&&clean.inRepeat===false,
    JSON.stringify({rep:clean.rep,inRepeat:clean.inRepeat}));

/* ---- 2. part of the chosen primer masked: reported, not re-ranked ---- */
const at=CHR.indexOf(clean.F||"zzz");
add("the chosen forward primer is locatable in the fixture, once",
    at>=0&&CHR.indexOf(clean.F,at+1)<0,at);
const partLen=Math.max(1,Math.round(clean.F.length*0.3));
const part=await design(`${at}-${at+partLen}`);
const wantPct=Math.round(100*partLen/clean.F.length);
add("a repeat under part of the chosen primer does not change which primer is chosen",
    part.F===clean.F,JSON.stringify({was:clean.F,now:part.F}));
add("...the masked fraction travels from the fetch to the primer",
    Math.abs(part.rep-partLen/clean.F.length)<1e-9,
    JSON.stringify({rep:part.rep,want:partLen/clean.F.length}));
add("...and the reader is told, with the measured percentage on the chip",
    part.chips.length>0&&part.chips.some(t=>t.indexOf(String(wantPct))>=0),
    JSON.stringify({chips:part.chips,wantPct}));

/* ---- 3. the whole of it masked: the design goes elsewhere ---- */
const whole=await design(`${at}-${at+clean.F.length}`);
add("a primer wholly inside a repeat is not offered, so another pair is chosen",
    whole.pairs>0&&whole.F!==clean.F,
    JSON.stringify({was:clean.F,now:whole.F,pairs:whole.pairs}));
add("...and the replacement is itself below the refusal threshold",
    whole.rep<REPEAT_REFUSE,whole.rep);

/* ---- 4. the whole window masked: a sentence, not an empty panel ---- */
const allRep=await design(`0-${CHR.length}`);
add("a wholly repeated window yields no pair",allRep.pairs===0,allRep.pairs);
/* And names the rule that emptied it. Measured on a real locus: on 9 of one
   gene's 15 usable guides the forward band lost EVERY candidate to the repeat
   rule, and all of them were 100 % masked - so "no primer" is now the common
   outcome there and the old sentence, "probably too repetitive or too
   AT-rich", was a guess where the site holds the answer. The two causes send
   the reader to different places: another guide, or a longer amplicon. */
add("...and names the repeat as the reason, not AT-richness",
    /répétition génomique|genomic repeat/.test(allRep.note)
      &&!/trop riche en AT|AT-rich/.test(allRep.note),allRep.note.slice(0,200));
add("...and says which side of the cut is empty",
    /en amont|upstream/.test(allRep.note),allRep.note.slice(0,120));
/* The other half of the same rule: a window that offers nothing on Tm or GC
   must NOT be blamed on repeats. A fixture with no masked base at all and a
   cut too close to the end of the window has no forward band to search. */
{
  const noRoom=await design(null,null,true);
  add("a window with no repeat blames Tm and GC, not a repeat that is not there",
      noRoom.pairs===0&&/riche en AT|AT-rich/.test(noRoom.note)
        &&!/répétition génomique|genomic repeat/.test(noRoom.note),
      noRoom.note.slice(0,200));
}

/* ---- 5. RT-qPCR, where the mask has to survive the exon flip ----
 * The qPCR tabs work on the SPLICED transcript, so the mask is spliced beside
 * it, and on a minus-strand gene that splice reverse-complements every exon.
 * RC() maps anything it does not recognise to "N" - lower case included - so
 * a mask sent through RC() arrives uppercase and reads as 0 % masked: every
 * minus-strand gene would be silently exempt, and the chip's absence would be
 * read as a clean primer. The unit suite asserts splice() with the flip passed
 * in, which proves splice and not the tab; this drives the tab.
 *
 * A wholly masked window is the fixture, because it needs no coordinate
 * targeting to be decisive: with the mask intact no primer can pass, and with
 * the mask lost every primer passes. Measured by mutation - dropping RCk() at
 * the call site leaves the unit suite green and fails this. */
async function qpcr(mask,strand){
  const qp=[]; if(mask) qp.push("m="+mask); if(strand) qp.push("s="+encodeURIComponent(strand));
  await pg.goto(`http://127.0.0.1:${PORT}/index.html${qp.length?"?"+qp.join("&"):""}`,
                {waitUntil:"networkidle"});
  return pg.evaluate(async({sp})=>{
    document.querySelector('[data-tab="qpcr"]').click();
    document.getElementById("qGene").value="SYNTH";
    document.getElementById("qSpecies").value="hg38";
    document.getElementById("qSeq").value=sp;
    document.getElementById("goQpcr").click();
    for(let i=0;i<800&&document.getElementById("goQpcr").disabled;i++)
      await new Promise(r=>setTimeout(r,20));
    await new Promise(r=>setTimeout(r,200));
    const Q=window.__crisprDesign.S.qpcr;
    const out=document.getElementById("qOut");
    return {pairs:Q&&Q.picked?Q.picked.length:0,
            chips:[...out.querySelectorAll('[data-tipkey="g.repeat"]')].length,
            msg:(out.textContent||"").replace(/\s+/g," ").trim().slice(0,160)};
  },{sp:SPACER});
}
for(const strand of ["+","-"]){
  const q0=await qpcr(null,strand), q1=await qpcr(`0-${CHR.length}`,strand);
  add(`RT-qPCR designs pairs on the ${strand} strand fixture`,q0.pairs>0,q0);
  add(`...and reports no repeat on a clean window (${strand})`,q0.chips===0,q0.chips);
  add(`...while a wholly repeated transcript yields no pair (${strand})`,
      q1.pairs===0,JSON.stringify({pairs:q1.pairs,msg:q1.msg}));
}

/* ---- 6. the fallback band the repeat rule opens ----
 * Measured on a real locus: on 9 of one gene's 15 usable guides the whole
 * forward band was refused, and all of its candidates were 100 % masked - the
 * only stretches that looked like primers WERE the Alu. Those nine guides had
 * no Sanger assay at all until the search could go further out.
 * The cost is read quality at the cut, not specificity, so it is a fallback
 * and not the default: the band widens ONLY when repeats emptied the near
 * one. A window emptied by Tm or GC must not widen - those primers would be
 * no better out there, and moving the goalposts would hide a hard locus.
 * The near band is cut-310..cut-150 and candidates reach back to cut-336, so
 * masking cut-360..cut-140 refuses every one of them and leaves the far band
 * clean. */
{
  /* The cut in CHR coordinates, from the page rather than re-derived: the
     window origin is the tab's own, and recomputing it here would be a second
     home for a number this harness does not own. */
  const cutAbs=clean.winA+clean.cut;
  const near=await design(`${cutAbs-360}-${cutAbs-140}`);
  add("a wholly repeated forward band does not end the design, it widens it",
      near.pairs>0&&near.widened&&near.widened.F===true&&near.widened.R===false,
      JSON.stringify({pairs:near.pairs,widened:near.widened,note:near.notes[0]&&near.notes[0].slice(0,90)}));
  add("...and the forward primer really is out past the normal band",
      (near.toCuts||[]).every(t=>t>TOCUT_BAND[1])
        &&(near.toCuts||[]).every(t=>t<=FAR_BAND+10),
      JSON.stringify(near.toCuts));
  add("...the pair carries the measured distance on a chip",
      near.farChips.length>0&&near.farChips.some(t=>/\d/.test(t)),
      JSON.stringify(near.farChips));
  add("...and the page says why it went further, not just that it did",
      near.widenNote&&near.widenNote.sides==="F"
        &&/élargie|widened/.test(near.widenNote.text)
        &&/répétition|repeat/.test(near.widenNote.text)
        &&/amont|[Uu]pstream/.test(near.widenNote.text),
      JSON.stringify(near.widenNote&&near.widenNote.text.slice(0,140)));
  /* The OTHER side, and the reason this exists: the first version of the
     fallback widened the forward band only, and the gene that prompted it was
     blocked downstream - an Alu filling cut+250..cut+550 on all 15 of that
     exon's cut sites. The design still returned nothing, having searched the
     one side that was fine. So the reverse band gets the same fallback, and a
     harness that only ever masks upstream would not have noticed.
     Masked from cut+240 to cut+580, which covers every reverse candidate in
     the near band and leaves the far band clean. */
  const down=await design(`${cutAbs+REV_BAND[0]-10}-${cutAbs+REV_BAND[1]+30}`);
  add("a wholly repeated reverse band widens downstream, not upstream",
      down.pairs>0&&down.widened&&down.widened.R===true&&down.widened.F===false,
      JSON.stringify({pairs:down.pairs,widened:down.widened}));
  add("...the reverse primer really is out past the normal band",
      (down.rEnds||[]).every(d=>d>REV_BAND[1])&&(down.rEnds||[]).every(d=>d<=FAR_REV),
      JSON.stringify(down.rEnds));
  add("...the forward primer stays where it was, so no read margin is spent",
      (down.toCuts||[]).every(t=>t<=TOCUT_BAND[1])&&down.farChips.length===0,
      JSON.stringify({toCuts:down.toCuts,farChips:down.farChips}));
  /* The two sides cost different things and the note must not blur them:
     upstream costs read margin, downstream only amplicon length. */
  add("...and the note says downstream, names the amplicon as the cost, and "
      +"does not claim read margin was spent",
      down.widenNote&&down.widenNote.sides==="R"
        &&/aval|[Dd]ownstream/.test(down.widenNote.text)
        &&/amplicon/.test(down.widenNote.text)
        &&!/amont|[Uu]pstream/.test(down.widenNote.text)
        &&!/lecture longue|long read/.test(down.widenNote.text),
      JSON.stringify(down.widenNote&&down.widenNote.text.slice(0,160)));
  /* The negative: emptied by Tm and GC, so no widening and no distant pair. */
  const atOnly=await design(null,null,true);
  add("a band emptied by Tm and GC is NOT widened",
      atOnly.pairs===0&&(!atOnly.widened||(!atOnly.widened.F&&!atOnly.widened.R))
        &&atOnly.farChips.length===0,
      JSON.stringify({pairs:atOnly.pairs,widened:atOnly.widened}));
  /* And a clean locus is untouched: the widening must not change a design
     that already worked, which is the whole reason it is conditional. */
  add("a clean window is designed from the normal bands, unwidened",
      clean.widened&&!clean.widened.F&&!clean.widened.R
        &&(clean.toCuts||[]).every(t=>t<=TOCUT_BAND[1])
        &&(clean.rEnds||[]).every(d=>d<=REV_BAND[1])
        &&clean.farChips.length===0,
      JSON.stringify({widened:clean.widened,toCuts:clean.toCuts,rEnds:clean.rEnds}));
}

/* ---- 7. the three numbers on the card, explained ----
 * Asked, in these words: "amplicon 955 pb, is that ok?" - so the card was
 * printing a number the reader could not judge. tools/test.mjs already
 * refuses a data-tipkey with no entry and an entry with no tipkey, which
 * covers the wiring; what it cannot see is whether the span survives into the
 * rendered card and whether the delegated focusin handler reaches it, since
 * these cards are built after load and the tooltip listener is bound to the
 * document. Driven through focus, not hover, because that is also the
 * keyboard path and the only one a reader without a mouse has. */
{
  /* A clean design first: the block above left the page on a failure message,
     so #pOut holds a note and no cards. Asserting against whatever the last
     case happened to leave behind is how a passing tooltip test ends up
     measuring an empty panel. */
  const shown=await design(null);
  add("a card is on screen to carry the tooltips",shown.pairs>0,shown.pairs);
  const tip=await pg.evaluate(async()=>{
    const keys=["p.amp","p.tocut","p.after"];
    const out={found:[],opened:[],text:{}};
    for(const k of keys){
      const el=document.querySelector(`#pOut [data-tipkey="${k}"]`);
      if(!el) continue;
      out.found.push(k);
      el.focus();
      await new Promise(r=>setTimeout(r,120));
      const t=document.querySelector(".tip,#tip,[class*=tip]");
      const txt=(t&&t.textContent||"").replace(/\s+/g," ").trim();
      if(txt.length>80){ out.opened.push(k); out.text[k]=txt.slice(0,400); }
      el.blur();
      await new Promise(r=>setTimeout(r,80));
    }
    return out;
  });
  add("the card's three length figures each carry a tooltip",
      tip.found.length===3,JSON.stringify(tip.found));
  add("...and each one opens from the keyboard, on a card built after load",
      tip.opened.length===3,JSON.stringify(tip.opened));
  /* The substance, not just that something opened: the amplicon tooltip has
     one job, which is to say that this number is NOT what governs the read. */
  add("...the amplicon tooltip points at the cut distance instead of itself",
      /Coupure à|Cut at/.test(tip.text["p.amp"]||""),
      (tip.text["p.amp"]||"").slice(0,160));
  add("...and the cut-distance tooltip is the one that claims read quality",
      /qualité de lecture|read quality/.test(tip.text["p.tocut"]||""),
      (tip.text["p.tocut"]||"").slice(0,160));
}

add("no uncaught exception anywhere in the run",errs.length===0,errs.slice(0,3));
{ const stranded=await pg.evaluate(()=>window.__rejFallback||[]);
  const all=rejected.concat(stranded);
  add("no promise rejected unhandled, on any document this run visited",
      all.length===0,all.slice(0,3)); }

await browser.close(); srv.close();
console.log(`\n[${ENGINE}] ${p}/${n} passed`);
process.exit(p===n?0:1);
