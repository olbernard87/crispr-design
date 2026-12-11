/* The export question: this page only, or the whole project.
 *
 * Why this file exists: "export" meant two different things depending on which
 * button the user happened to find. The button under a tab wrote that tab's
 * table; the button in the header wrote the whole session as one workbook. The
 * second was invisible from inside a tab, so someone who had designed guides,
 * Sanger primers and qPCR primers for one gene left with three files and no
 * way to know a single workbook existed. The download now asks, and this
 * drives that question in a real browser.
 *
 * XLSX.writeFile is stubbed, so what is asserted is the workbook that WOULD be
 * written - its sheet names and count - rather than a file on disk.
 *
 * Run:  node tools/e2e-export.mjs        (ENGINE=chromium|firefox|webkit)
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
await pg.setViewportSize({width:1280,height:900});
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
/* index.html pulls SheetJS from a CDN. Offline that request simply fails, so
   the page ends up with no XLSX at all and the harness behaves differently from
   a machine with a network - which is exactly how the first version of this
   file came to pass here and fail on the user's. The request is answered locally
   with a stand-in that behaves like the real script tag: it REPLACES
   window.XLSX at load time. Both environments now run the same test. */
/* Host-agnostic: index.html's spreadsheet library moved from cdnjs to
   jsdelivr and three harnesses pinned the old HOST, so the route stopped
   matching, the page got no XLSX at all and twelve assertions failed for a
   reason that had nothing to do with what they test. Match any OFF-SITE
   request for an xlsx bundle instead - the local server is 127.0.0.1. */
await pg.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)[^ ]*xlsx[^ ]*\.js/i,route=>route.fulfill({
  status:200, contentType:"text/javascript",
  body:`window.XLSX={utils:{book_new:()=>({SheetNames:[],Sheets:{}}),
    aoa_to_sheet:a=>({__aoa:a}),
    book_append_sheet:(wb,ws,n)=>{wb.SheetNames.push(n);wb.Sheets[n]=ws;},
    encode_cell:({r,c})=>{let s="",n=c;for(;;){s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26)-1;if(n<0)break;}return s+(r+1);},
    sheet_to_csv:()=>""},read:()=>({SheetNames:[],Sheets:{}}),
    writeFile:()=>{}};`
}));
await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});

/* The recorder replaces XLSX.writeFile AFTER the page has loaded, not before.
   Installed in an init script it worked offline and silently did nothing on a
   machine with a network: index.html pulls SheetJS from a CDN, and that script
   replaces window.XLSX wholesale, taking the recorder with it. The test then
   passed here and failed on the user's machine for a reason that had nothing to
   do with the feature. Wrapping whatever XLSX the page ended up with - real or,
   offline, a stand-in created here - is load-order independent.
   What is asserted below is therefore the workbook the app ASKS to be written:
   its sheet names and its file name. SheetJS's own serialisation is not under
   test. */
const rec=await pg.evaluate(()=>{
  window.__written=[];
  /* Read a worksheet back as rows. The stand-in used offline kept the array
     it was handed on `__aoa`; the real SheetJS keeps addressed cells and a
     "!ref" range instead, so reading `__aoa` returned nothing and nine
     assertions about sheet CONTENT silently passed on a stub and failed the
     moment the library was self-hosted. Handles both. */
  const aoaOf=ws=>{
    if(!ws) return null;
    if(ws.__aoa) return ws.__aoa;
    const ref=ws["!ref"]; if(!ref) return [];
    const X=window.XLSX, r=X.utils.decode_range(ref), out=[];
    for(let R=r.s.r;R<=r.e.r;R++){
      const row=[];
      for(let C=r.s.c;C<=r.e.c;C++){
        const cell=ws[X.utils.encode_cell({r:R,c:C})];
        row.push(cell?cell.v:undefined);
      }
      out.push(row);
    }
    return out;
  };
  const had=typeof window.XLSX!=="undefined";
  if(!had) window.XLSX={utils:{
    book_new:()=>({SheetNames:[],Sheets:{}}),
    aoa_to_sheet:a=>({__aoa:a}),
    book_append_sheet:(wb,ws,name)=>{ wb.SheetNames.push(name); wb.Sheets[name]=ws; },
    encode_cell:({r,c})=>{let s="",n=c;for(;;){s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26)-1;if(n<0)break;}return s+(r+1);},
    sheet_to_csv:()=>""}};
  window.XLSX.writeFile=(wb,file)=>{ window.__written.push({file,sheets:wb.SheetNames.slice(),
    cols:wb.SheetNames.map(n=>{const c=wb.Sheets[n]&&wb.Sheets[n]["!cols"];return c?c.map(x=>x.wch):null;}),
    /* The first two rows of every sheet, so content can be asserted here and
       not by a regex over js/io/project.js. The unit suite cannot reach this:
       S.primers and S.qpcr only exist once a tab has really designed
       something, which is exactly what this harness does. */
    head:wb.SheetNames.map(n=>{const a=aoaOf(wb.Sheets[n]);
      return a?a.slice(0,2).map(r=>(r||[]).map(v=>v==null?"":String(v))):null;}),
    /* The first twelve rows too: a single-tab sheet names its guide inside a
       context block, not on row 0, so two rows are not enough to see it. */
    rows:wb.SheetNames.map(n=>{const a=aoaOf(wb.Sheets[n]);
      return a?a.slice(0,12).map(r=>(r||[]).map(v=>v==null?"":String(v))):null;}),
    /* The fills. paintSheet writes a cell object keyed by address with a .s,
       so a sheet that asked for colour has addressable keys carrying one.
       Recorded as the list of fill colours per sheet: a count alone would be
       satisfied by painting everything the same, which is not a legend. */
    fills:wb.SheetNames.map(n=>{const ws=wb.Sheets[n]; if(!ws) return null;
      return Object.keys(ws).filter(k=>ws[k]&&ws[k].s&&ws[k].s.fill)
                    .map(k=>ws[k].s.fill.fgColor.rgb);}),
    /* Every row, flattened, so the legend block at the foot can be found. */
    all:wb.SheetNames.map(n=>{const a=aoaOf(wb.Sheets[n]);
      return a?a.map(r=>(r||[]).map(v=>v==null?"":String(v))):null;})}); };
  return {had, recording:window.XLSX.writeFile.toString().includes("__written")};
});
add("the workbook writer is recorded, not run"+(rec.had?" (real SheetJS)":" (stand-in, offline)"),
    rec.recording,rec);


await pg.evaluate(async()=>{
  document.querySelector('[data-tab="design"]').click();
  document.getElementById("gene").value="SYNTH";
  document.getElementById("species").value="hg38";
  document.getElementById("goGene").click();
  for(let i=0;i<500&&document.getElementById("goGene").disabled;i++) await new Promise(r=>setTimeout(r,20));
  for(let i=0;i<400;i++){ await new Promise(r=>setTimeout(r,20));
    if(document.querySelectorAll("#geneMap svg").length>1) break; }
});

/* The Design tab's download button lives in step 5 and is only shown once a
   ranking exists, so the question is driven from the button that IS reachable
   here: a tab export. The Sanger tab needs a spacer from the scan. */
const ready=await pg.evaluate(async()=>{
  const g=(window.__crisprDesign.S.guides||[]).filter(x=>!x.fails.length)[0];
  if(!g) return {ok:false};
  document.querySelector('[data-tab="primers"]').click();
  document.getElementById("pGene").value="SYNTH";
  document.getElementById("pSeq").value=g.spacer;
  document.getElementById("goPrimers").click();
  for(let i=0;i<600&&document.getElementById("goPrimers").disabled;i++) await new Promise(r=>setTimeout(r,20));
  await new Promise(r=>setTimeout(r,200));
  return {ok:!!document.querySelector('[data-xl="primers"][data-xlmode="dl"]'),spacer:g.spacer};
});
add("the fixture reaches a tab with its own export button",ready.ok,ready);

/* The Sanger pair count is the reader's choice. Asked for below and above the
   default, because a selector that always returned three would satisfy a test
   that checked one value. The design is then put back to three so every
   assertion below sees the fixture it was written against. */
{
  const counts=await pg.evaluate(async({sp})=>{
    const run=async n=>{
      document.getElementById("pCount").value=String(n);
      window.__crisprDesign.S.primers=null;
      document.getElementById("pSeq").value=sp;
      document.getElementById("goPrimers").click();
      for(let i=0;i<600&&document.getElementById("goPrimers").disabled;i++)
        await new Promise(r=>setTimeout(r,20));
      await new Promise(r=>setTimeout(r,150));
      const S=window.__crisprDesign.S.primers;
      return {n:S&&S.picked?S.picked.length:0,
              cards:document.querySelectorAll("[data-ucscpair]").length};
    };
    const one=await run(1), three=await run(3);
    return {one,three};
  },{sp:ready.spacer});
  add("asking for one Sanger pair gives exactly one",counts.one.n===1,counts);
  add("...and the tab draws exactly that many pairs",counts.one.cards===1,counts);
  add("...while the default still gives three",counts.three.n===3,counts);
}

/* The cycling line and the polymerase, read off the rendered page. Source-level
   assertions cannot carry this: the old line was a template string with 98 C
   typed into it four times and the label picked by `P.pol==="q5"?"Q5":"Phusion"`,
   so a grep for "98" found it and proved nothing about what a reader sees under
   a third enzyme. GoTaq is Taq-family - 95 C, an anneal BELOW the lower Tm, and
   a slower extension - so every number on the line has to move with the choice.
   The design is re-run per enzyme, because the Mg2+ of the chosen buffer enters
   the Tm and therefore the pairs themselves, and put back to Q5 afterwards so
   the assertions below this see the fixture they were written against. */
{
  const cyc=await pg.evaluate(async({sp})=>{
    const read=async pol=>{
      document.getElementById("pPol").value=pol;
      window.__crisprDesign.S.primers=null;
      document.getElementById("pSeq").value=sp;
      document.getElementById("goPrimers").click();
      for(let i=0;i<600&&document.getElementById("goPrimers").disabled;i++)
        await new Promise(r=>setTimeout(r,20));
      await new Promise(r=>setTimeout(r,180));
      const line=[...document.querySelectorAll("#pOut .sorthint")]
        .map(x=>x.textContent.replace(/\s+/g," ").trim())
        .find(t=>/Cyclage|cycling/.test(t))||"";
      const notes=[...document.querySelectorAll("#pOut .note")]
        .map(x=>x.textContent.replace(/\s+/g," ").trim());
      const S=window.__crisprDesign.S.primers||{};
      const det=[...document.querySelectorAll("#pOut details")]
        .find(d=>/Protocole de PCR|PCR protocol/.test(d.querySelector("summary").textContent));
      if(det) det.open=true;
      const rows=det?[...det.querySelectorAll("tr")]
        .map(tr=>[...tr.children].map(td=>td.textContent.replace(/\s+/g," ").trim())):[];
      return {line,
              caution:notes.filter(t=>/GoTaq/.test(t)).length,
              amp:(S.picked&&S.picked[0]&&S.picked[0].amp)||0,
              proto:!!det, rows, protoText:det?det.textContent.replace(/\s+/g," ").trim():""};
    };
    const gotaq=await read("gotaq"), q5=await read("q5");
    return {gotaq,q5};
  },{sp:ready.spacer});

  const secs=t=>{const m=t.match(/(\d+) °C (\d+) s\]/); return m?+m[2]:null;};
  add("the Sanger tab prints a cycling programme at all",
      /Cyclage|cycling/.test(cyc.q5.line)&&/Cyclage|cycling/.test(cyc.gotaq.line),cyc);
  add("...naming the enzyme the reader picked, not one of two",
      /GoTaq/.test(cyc.gotaq.line)&&/Q5/.test(cyc.q5.line)
      &&!/GoTaq/.test(cyc.q5.line)&&!/\bQ5\b/.test(cyc.gotaq.line),
      {gotaq:cyc.gotaq.line,q5:cyc.q5.line});
  add("...denaturing GoTaq at 95 °C, never at the 98 °C the line used to hardcode",
      /95 °C/.test(cyc.gotaq.line)&&!/98 °C/.test(cyc.gotaq.line),cyc.gotaq.line);
  add("...while the high-fidelity enzyme still denatures at 98 °C",
      /98 °C/.test(cyc.q5.line)&&!/95 °C/.test(cyc.q5.line),cyc.q5.line);
  /* This read "the 5 min both makers publish" for one release, which was the
     mistake itself: NEB's GENERIC Phusion example says 5 min, but Q5's own
     protocol (M0491) says 2, and the screen had said 2 all along. The final
     hold is per enzyme like the rest of the programme, so the assertion is
     that the two DIFFER on screen - if they ever print alike again, the
     shared constant is back. */
  add("...holding the final extension for each enzyme's own time, not one shared figure",
      /72 °C 2 min/.test(cyc.q5.line)&&/72 °C 5 min/.test(cyc.gotaq.line),
      {q5:cyc.q5.line,gotaq:cyc.gotaq.line});
  add("...and giving GoTaq strictly longer to extend the same locus",
      secs(cyc.gotaq.line)!=null&&secs(cyc.q5.line)!=null
      &&secs(cyc.gotaq.line)>secs(cyc.q5.line),
      {gotaq:secs(cyc.gotaq.line),q5:secs(cyc.q5.line)});
  /* The anneal is the one number the tab computes, and its SIGN is what the
     old single "boost" could not hold. Read from the line itself, against the
     lower primer Tm of the pair the same run produced. */
  add("GoTaq is told to anneal BELOW the lower primer Tm, Q5 above it",
      (()=>{const a=cyc.gotaq.line.match(/, (\d+) °C 20 s/),
                b=cyc.q5.line.match(/, (\d+) °C 20 s/);
            return !!a&&!!b&&+a[1]<+b[1];})(),
      {gotaq:cyc.gotaq.line,q5:cyc.q5.line});
  add("the GoTaq caution is drawn under GoTaq",cyc.gotaq.caution===1,cyc.gotaq.caution);
  add("...and not under a high-fidelity enzyme, which needs no warning",
      cyc.q5.caution===0,cyc.q5.caution);

/* THE PROTOCOL. A cycling line on its own is not a protocol - the reader
   still cannot set a tube up - so the tab prints the reaction mix beside it,
   from the chosen enzyme's own REACTION SETUP table. Read off the page,
   because that is the only place the mix and the cycling have to agree with
   each other and with the enzyme that was picked. */
  const cell=(rows,re)=>(rows.find(r=>re.test(r[0]||""))||[]);
  const q5r=cyc.q5.rows, gtr=cyc.gotaq.rows;
  add("a reaction mix is printed, not only a cycling line",
      cyc.q5.proto&&cyc.gotaq.proto,{q5:cyc.q5.proto,gotaq:cyc.gotaq.proto});
  add("...naming the buffer of the enzyme that was picked",
      /Q5 Reaction Buffer/.test(cyc.q5.protoText)
      &&/GoTaq Reaction Buffer/.test(cyc.gotaq.protoText),
      {q5:cell(q5r,/Buffer|Tampon/)[0],gotaq:cell(gtr,/Buffer|Tampon/)[0]});
  add("...and not the other enzyme's buffer alongside it",
      !/GoTaq Reaction Buffer/.test(cyc.q5.protoText)
      &&!/Q5 Reaction Buffer/.test(cyc.gotaq.protoText),
      {q5:cyc.q5.protoText.slice(0,120)});
  add("...with a genomic template amount, which differs between the two makers",
      cell(q5r,/Genomic|génomique/).length>0&&cell(gtr,/Genomic|génomique/).length>0
      &&cell(q5r,/Genomic|génomique/)[2]!==cell(gtr,/Genomic|génomique/)[2],
      {q5:cell(q5r,/Genomic|génomique/)[2],gotaq:cell(gtr,/Genomic|génomique/)[2]});
}

/* The primer volumes in that mix are computed from the concentration the
   READER set, not from the maker's table, because that is the concentration
   the Tm on screen was computed at. Printing the maker's 0.5 uM volume beside
   a Tm computed at 250 nM would be two numbers describing different tubes. */
{
  const vols=await pg.evaluate(async()=>{
    const grab=()=>{
      const det=[...document.querySelectorAll("#pOut details")]
        .find(d=>/Protocole de PCR|PCR protocol/.test(d.querySelector("summary").textContent));
      if(!det) return null;
      det.open=true;
      const r=[...det.querySelectorAll("tr")]
        .map(tr=>[...tr.children].map(td=>td.textContent.replace(/\s+/g," ").trim()))
        .find(r=>/Forward primer|Amorce FORWARD/.test(r[0]||""));
      return r?{vol:r[1],fin:r[2],says:det.textContent.replace(/\s+/g," ")}:null;
    };
    const set=async v=>{
      const c=document.getElementById("pConc");
      c.value=String(v); c.dispatchEvent(new Event("change",{bubbles:true}));
      await new Promise(r=>setTimeout(r,500));
      return grab();
    };
    const a=await set(250), b=await set(500);
    await set(250);
    return {a,b};
  });
  const ul=s=>s?parseFloat(String(s).replace(",",".")):null;
  add("the mix gives a volume for each primer",
      !!vols.a&&!!vols.b&&ul(vols.a.vol)>0,vols);
  add("...stating the concentration the reader set as the final one",
      /250 nM/.test(vols.a.fin)&&/500 nM/.test(vols.b.fin),
      {at250:vols.a.fin,at500:vols.b.fin});
  add("...and doubling that concentration doubles the volume pipetted",
      Math.abs(ul(vols.b.vol)-2*ul(vols.a.vol))<1e-6,
      {at250:vols.a.vol,at500:vols.b.vol});
  add("...while the maker's own figure is still shown, not silently replaced",
      /0\.5 µM|0,5 µM/.test(vols.a.says),vols.a.says.slice(-260));
}

/* The enzyme/buffer caution must name the enzyme that is SELECTED. It was the
   one control in the conditions block left unwired, so the line was drawn once
   at boot under the default enzyme and never redrawn: picking GoTaq left a
   caution that went on naming Q5's buffer - the silent disagreement the note
   exists to break, reappearing inside the note. Stated as a rule over whatever
   the control offers, and over the option LABELS the page itself carries, so a
   fourth enzyme is covered without being named here. */
{
  const buf=await pg.evaluate(async()=>{
    const sel=document.getElementById("pPol");
    /* The distinguishing first word of each option's label - "Q5", "Phusion",
       "GoTaq" - which is what the caution prints. */
    const word=o=>o.textContent.trim().split(/[\s(]/)[0];
    const all=[...sel.options].map(o=>({v:o.value,w:word(o)}));
    const out=[];
    for(const {v,w} of all){
      sel.value=v;
      sel.dispatchEvent(new Event("change",{bubbles:true}));
      await new Promise(r=>setTimeout(r,250));
      const t=(document.getElementById("pCondBuf")||{}).textContent||"";
      out.push({v,w,text:t.replace(/\s+/g," ").trim(),
                named:all.filter(o=>new RegExp("\\b"+o.w+"\\b").test(t)).map(o=>o.w)});
    }
    sel.value="q5"; sel.dispatchEvent(new Event("change",{bubbles:true}));
    await new Promise(r=>setTimeout(r,250));
    return out;
  });
  add("the buffer caution is drawn for every enzyme the control offers",
      buf.length>=2&&buf.every(b=>b.text.length>0),buf.map(b=>[b.v,b.text]));
  for(const b of buf)
    add(`...and under ${b.v} it names ${b.w}'s buffer and no other`,
        b.named.length===1&&b.named[0]===b.w,b);
}

/* "recommandée" is a verdict the site cannot earn: specificity is the one check
   it cannot run. A user hit the consequence - pair 1 was badged recommended
   and In-Silico PCR returned two bands. The badge is now withheld until the
   reader answers for that pair, moves to whichever pair they confirm, and a
   multi-band answer both flags the pair and drops it from the export. */
{
  const v=await pg.evaluate(async()=>{
    const txt=()=>[...document.querySelectorAll("#pOut .panel h3")].map(h=>h.textContent.replace(/\s+/g," ").trim());
    const set=(i,val)=>{const s=document.querySelector(`.pverif[data-pair="${i}"]`);
      s.value=val; s.dispatchEvent(new Event("change",{bubbles:true}));};
    const ticked=()=>[...document.querySelectorAll(".ppick")].filter(c=>c.checked).map(c=>+c.dataset.pair);
    const before=txt();
    set(0,"many"); await new Promise(r=>setTimeout(r,120));
    const afterMany=txt(), tickedAfter=ticked();
    set(2,"one");  await new Promise(r=>setTimeout(r,120));
    const afterOne=txt();
    set(0,""); set(2,""); await new Promise(r=>setTimeout(r,120));
    return {before,afterMany,afterOne,tickedAfter,
            chosen:(window.__crisprDesign.S.primers||{}).chosen};
  });
  add("no pair is recommended before its specificity is answered",
      v.before.length>0&&!v.before.some(t=>/recommandée|recommended/.test(t)),v.before);
  add("...they are marked as still to check instead",
      v.before.every(t=>/à vérifier|to check/.test(t)),v.before);
  add("a pair reported as multi-band is flagged as such",
      /plusieurs bandes|several bands/.test(v.afterMany[0]||""),v.afterMany);
  add("...and is dropped from the export selection",
      v.tickedAfter.indexOf(0)<0,{ticked:v.tickedAfter,chosen:v.chosen});
  add("...and confirming a single band recommends THAT pair, not the first",
      /recommandée|recommended/.test(v.afterOne[2]||"")
      &&!/recommandée|recommended/.test(v.afterOne[0]||""),v.afterOne);
}

/* The ordering advice used to open by naming ONE pair - "check pair #1" - which
   stopped being right once every pair carried its own link. It is a tip now,
   about whichever pair the reader means to order, and it must read that way in
   both languages. */
{
  const tip=await pg.evaluate(async()=>{
    const grab=()=>{
      const n=[...document.querySelectorAll("#pOut .note")]
        .map(x=>x.textContent.replace(/\s+/g," ").trim());
      return n.find(t=>/Conseil|Tip\./.test(t))||"";
    };
    document.querySelector('[data-lang="fr"]').click();
    await new Promise(r=>setTimeout(r,200));
    const fr=grab();
    document.querySelector('[data-lang="en"]').click();
    await new Promise(r=>setTimeout(r,250));
    const en=grab();
    document.querySelector('[data-lang="fr"]').click();
    await new Promise(r=>setTimeout(r,200));
    return {fr,en};
  });
  add("the ordering advice opens as a tip, not an instruction about one pair",
      /^Conseil\./.test(tip.fr)&&/^Tip\./.test(tip.en),
      {fr:tip.fr.slice(0,70),en:tip.en.slice(0,70)});
  add("...and no longer names a pair number there",
      !/paire n° 1|pair #1/.test(tip.fr+tip.en), {fr:tip.fr.slice(0,110)});
  add("...while keeping the ordering advice that followed it",
      /25 nmol/.test(tip.fr)&&/25 nmol/.test(tip.en), {fr:tip.fr.slice(-90)});
}

const opened=await pg.evaluate(async()=>{
  document.querySelector('[data-xl="primers"][data-xlmode="dl"]').click();
  await new Promise(r=>setTimeout(r,120));
  const el=document.getElementById("xlScope");
  const ticks=el?[...el.querySelectorAll(".xlsheet")]:[];
  return {shown:!!el, text:el?el.textContent.replace(/\s+/g," ").trim():"",
          picks:el?[...el.querySelectorAll("[data-xlpick]")].map(b=>b.dataset.xlpick):[],
          ticks:ticks.length, checked:ticks.filter(c=>c.checked).length,
          sheets:ticks.length,
          written:window.__written.length};
});
add("downloading from a tab asks what to export",opened.shown,opened);
add("...and offers a selection, this page alone, and a way out",
    JSON.stringify(opened.picks)===JSON.stringify(["sel","one","cancel"]),opened.picks);
add("...and nothing is written until the reader answers",opened.written===0,opened);
add("...and offers one tick per sheet the session holds",
    opened.ticks>=3,opened);
add("...all ticked to begin with",opened.checked===opened.ticks,opened);
add("...each labelled with its sheet name",
    /R\u00e9sum\u00e9/.test(opened.text)&&/Exons/.test(opened.text),opened.text.slice(0,200));

const cancelled=await pg.evaluate(async()=>{
  document.querySelector('[data-xlpick="cancel"]').click();
  await new Promise(r=>setTimeout(r,80));
  return {panel:!!document.getElementById("xlScope"),written:window.__written.length};
});
add("cancelling writes nothing and closes the question",
    !cancelled.panel&&cancelled.written===0,cancelled);

const one=await pg.evaluate(async()=>{
  window.__written=[];
  document.querySelector('[data-xl="primers"][data-xlmode="dl"]').click();
  await new Promise(r=>setTimeout(r,120));
  document.querySelector('[data-xlpick="one"]').click();
  await new Promise(r=>setTimeout(r,150));
  return {written:window.__written.slice(),panel:!!document.getElementById("xlScope")};
});
add("“this page only” writes one file with one sheet",
    one.written.length===1&&one.written[0].sheets.length===1,one.written);
add("...with its widths set too",
    one.written.length===1&&Array.isArray(one.written[0].cols[0])&&one.written[0].cols[0].length>0,
    one.written[0]&&one.written[0].cols);
add("...and the question is gone",!one.panel,one);
/* The per-tab download and the project workbook build their Sanger sheet from
   DIFFERENT code - js/io/export.js's sanger() and js/io/project.js's own block
   - because one honours the pair ticks and the other wants every pair. Removing
   the legend from sanger() left the project assertions below green, which is
   how this gap was found: each sheet has to be checked where it is built. */
{
  const w=one.written[0]||{}, rows=w.all?w.all[0]:null;
  const li=rows?rows.findIndex(r=>/Légende des pastilles|Chip glossary/.test(r.join(""))):-1;
  const hi=rows?rows.findIndex(r=>r.indexOf("Statut")>=0||r.indexOf("Status")>=0):-1;
  const col=n2=>hi>=0?rows[hi].indexOf(n2):-1;
  const cS=Math.max(col("Statut"),col("Status")),
        cE=Math.max(col("Extrémité 3\'"),col("3\' end"));
  const explained=li>=0?rows.slice(li+1).map(r=>r[0]).filter(Boolean):[];
  const judged=rows&&li>hi&&hi>=0
    ?[...new Set(rows.slice(hi+1,li).flatMap(r=>[r[cS],r[cE]]).filter(Boolean))]:[];
  add("the single-sheet download carries the pair standing and the 3′ end too",
      hi>=0&&cS>=0&&cE>=0,hi>=0?rows[hi]:null);
  add("...with its own legend, not only the project workbook's",
      li>=0&&explained.length>0,(rows||[]).slice(-6).map(r=>r.join(" | ")));
  add("...covering every term it printed",
      judged.length>0&&judged.every(t=>explained.indexOf(t)>=0),{judged,explained});
  const fills=w.fills?w.fills[0]:null;
  add("...and its cells are filled in more than one colour",
      Array.isArray(fills)&&new Set(fills).size>1,fills&&[...new Set(fills||[])]);
  /* The buffer caution, on THIS route. Found in a real export: the sheet
     recorded "GoTaq / Taq, no proofreading" and "0 mM Mg2+" on consecutive
     rows with nothing saying those cannot both describe one tube, so the
     annealing temperature printed under them was 5 C low. The caution lived
     on screen and died at the export - and the workbook is what is read six
     months later. The default buffer profile is Custom (0 mM Mg2+), which
     matches no enzyme's buffer, so the caution is expected here; the silent
     case is asserted in tools/test.mjs against the pure function. */
  const polRow=rows?rows.find(r=>/Polym(erase|érase)/.test(String(r[0]||""))):null;
  const warnRow=rows?rows.find(r=>/WARNING . buffer|ATTENTION . tampon/.test(String(r[0]||""))):null;
  add("the single-sheet download carries the buffer caution, not only the conditions",
      !!warnRow,polRow?polRow.join(" | "):"(no polymerase row)");
  add("...naming the same enzyme the sheet records a few rows above",
      !!warnRow&&!!polRow
      &&String(warnRow[1]).indexOf(String(polRow[1]).split(" /")[0])>=0,
      {pol:polRow&&polRow[1],warn:warnRow&&String(warnRow[1]).slice(0,110)});
  add("...and saying which way the annealing temperature will be wrong",
      !!warnRow&&/TOO LOW|TOO HIGH|TROP BASSE|TROP HAUTE/.test(String(warnRow[1])),
      warnRow&&String(warnRow[1]).slice(0,150));
}

const all=await pg.evaluate(async()=>{
  window.__written=[];
  document.querySelector('[data-xl="primers"][data-xlmode="dl"]').click();
  await new Promise(r=>setTimeout(r,120));
  const listed=document.querySelectorAll("#xlScope .xlsheet").length;
  document.querySelector('[data-xlpick="sel"]').click();
  await new Promise(r=>setTimeout(r,250));
  return {written:window.__written.slice(),listed:+listed};
});
add("“the whole project” writes one file with every sheet",
    all.written.length===1&&all.written[0].sheets.length===all.listed,all);
add("...including the guides AND the Sanger primers, which is the point",
    all.written.length===1&&all.written[0].sheets.some(s=>/[Gg]uides/.test(s))
      &&all.written[0].sheets.some(s=>/Sanger|[Pp]rimers/.test(s)),
    all.written[0]&&all.written[0].sheets);
/* Measured on a real HMMR workbook with openpyxl: not one sheet carried a
   width, so Excel used its 8.43-character default and cut every spacer in
   half. */
add("...and every sheet in it carries column widths",
    all.written.length===1&&all.written[0].cols.every(c=>Array.isArray(c)&&c.length>0),
    all.written[0]&&all.written[0].cols);
add("...wide enough for a 20 nt spacer",
    all.written.length===1&&all.written[0].cols.some(c=>c&&c.some(w=>w>=22)),
    all.written[0]&&all.written[0].cols);
add("...and the file is named for the gene, not for a tab",
    all.written.length===1&&/^SYNTH_crispr-design_/.test(all.written[0].file),
    all.written[0]&&all.written[0].file);

/* The chip terms and their colours. A user could read "GC clamp" and
   "répétition 5" on screen and found neither word in the workbook - the file
   recorded every measurement and none of the judgements. Three things have to
   hold for that to be fixed, and each is asserted separately because they fail
   separately: the words are in the rows, a legend says what they mean, and the
   cells carrying them are filled in more than one colour. */
{
  const w=all.written[0]||{};
  const i=(w.sheets||[]).findIndex(n=>/Sanger|[Pp]rimers/.test(n));
  const rows=i>=0&&w.all?w.all[i]:null;
  const flat=rows?rows.map(r=>r.join("|")).join("\n"):"";
  const hdr=rows?(rows.find(r=>r.indexOf("Statut")>=0||r.indexOf("Status")>=0)||[]):[];
  add("the Sanger sheet names each pair's standing",
      hdr.indexOf("Statut")>=0||hdr.indexOf("Status")>=0,hdr);
  add("...and carries the 3′-end verdict the chips show",
      /GC clamp|pas de clamp|no clamp/.test(flat),flat.slice(0,200));
  /* The legend lists the terms the sheet actually used, so pinning a specific
     word - "répétition N" - asserted the fixture, not the feature: this locus
     yields no homopolymer run and the row rightly never appears. The property
     is coverage: every term printed in a judgement column is explained below. */
  const li=rows?rows.findIndex(r=>/Légende des pastilles|Chip glossary/.test(r.join(""))):-1;
  const explained=li>=0?rows.slice(li+1).map(r=>r[0]).filter(Boolean):[];
  /* Read the judgement columns BY THEIR HEADER, not by a fixed index: this
     sheet is preceded by a "guide validated" row, and the per-tab export by a
     whole context block, so the same columns sit at different offsets in the
     two files. Taking r[1] and r[6] blindly swept up the header labels and the
     spacer itself. */
  const hi=rows?rows.findIndex(r=>r.indexOf("Statut")>=0||r.indexOf("Status")>=0):-1;
  const col=n=>hi>=0?rows[hi].indexOf(n):-1;
  const cS=Math.max(col("Statut"),col("Status")),
        cE=Math.max(col("Extrémité 3'"),col("3' end"));
  const judged=rows&&li>hi&&hi>=0
    ?[...new Set(rows.slice(hi+1,li).flatMap(r=>[r[cS],r[cE]]).filter(Boolean))]
    :[];
  add("...and ends with a legend saying what those words mean",
      li>=0&&explained.length>0,(rows||[]).slice(-6).map(r=>r.join(" | ")));
  add("...covering every term the sheet actually printed, none left unexplained",
      judged.length>0&&judged.every(t=>explained.indexOf(t)>=0),
      {judged,explained});
  const fills=i>=0&&w.fills?w.fills[i]:null;
  add("...and the cells carrying them are filled",
      Array.isArray(fills)&&fills.length>0,fills&&fills.length);
  /* More than one colour: painting every cell the same would satisfy a count
     while telling the reader nothing. */
  add("...in more than one colour, so the fill is a verdict and not decoration",
      Array.isArray(fills)&&new Set(fills).size>1,fills&&[...new Set(fills||[])]);
  /* Every colour written must be one the glossary defines - a typo in an ARGB
     string is invisible until someone opens the file. */
  const OK=["FFE4F3E9","FFFCF0D4","FFFBE3E3","FFF1F2F4"];
  add("...and every colour is one the glossary defines",
      Array.isArray(fills)&&fills.every(c=>OK.indexOf(c)>=0),
      fills&&[...new Set(fills||[])]);
}

/* The point of ticks rather than a yes/no: a reader can take two of three. */
const subset=await pg.evaluate(async()=>{
  window.__written=[];
  document.querySelector('[data-xl="primers"][data-xlmode="dl"]').click();
  await new Promise(r=>setTimeout(r,120));
  const boxes=[...document.querySelectorAll("#xlScope .xlsheet")];
  const dropped=boxes[1].value; boxes[1].checked=false;
  document.querySelector('[data-xlpick="sel"]').click();
  await new Promise(r=>setTimeout(r,250));
  return {dropped,written:window.__written.slice(),total:boxes.length};
});
add("unticking a sheet leaves it out of the workbook",
    subset.written.length===1&&subset.written[0].sheets.length===subset.total-1
    &&subset.written[0].sheets.indexOf(subset.dropped)<0,subset);

/* The question is built when it is asked, not translated in place afterwards,
   so it has to be built in the reader's language. */
const en=await pg.evaluate(async()=>{
  document.querySelector('[data-lang="en"]').click();
  await new Promise(r=>setTimeout(r,80));
  document.querySelector('[data-xl="primers"][data-xlmode="dl"]').click();
  await new Promise(r=>setTimeout(r,120));
  const el=document.getElementById("xlScope");
  const text=el?el.textContent.replace(/\s+/g," ").trim():"";
  if(el) document.querySelector('[data-xlpick="cancel"]').click();
  document.querySelector('[data-lang="fr"]').click();
  return text;
});
add("the question is asked in English too",
    /What do you want to export/.test(en)&&/One workbook/.test(en)&&/Summary/.test(en),en.slice(0,160));

/* ---------- each primer sheet names the guide it was designed from -----
 * This replaced a regex over js/io/project.js (/forGuide\(S\.primers\.spacer\)/),
 * which pinned a call spelling and said nothing about the workbook. Writing it
 * properly uncovered that the old assertion's own label was wrong: there are
 * TWO sheets called "Primers Sanger", built by two different functions.
 *   - the PROJECT workbook (io/project.js, forGuide) opens with
 *     "Guide d'origine de la conception | <spacer>" in its lead block;
 *   - a SINGLE-TAB workbook (io/export.js, sanger()) opens with a context
 *     block - "Gène", "Espèce", ... - and names the spacer further down.
 * Both name the guide; only one does it on the first line. Asserted as it is,
 * per path, with the row index measured rather than assumed. */
{
  const grab=async pick=>pg.evaluate(async p=>{
    window.__written=[];
    document.querySelector('[data-xl="primers"][data-xlmode="dl"]').click();
    await new Promise(r=>setTimeout(r,140));
    const b=document.querySelector(`[data-xlpick="${p}"]`);
    if(!b) return {missing:p};
    b.click();
    await new Promise(r=>setTimeout(r,220));
    return {written:window.__written.slice(),
            spacer:(window.__crisprDesign.S.primers||{}).spacer};
  },pick);

  const one=await grab("one");
  const bk1=(one.written||[])[0];
  add("a single-tab workbook is written, with one sheet",
      !!bk1&&bk1.sheets.length===1,bk1&&bk1.sheets);
  add("...and the single-tab sheet names the guide it was designed from",
      !!bk1&&!!one.spacer&&JSON.stringify(bk1.rows||bk1.head).includes(one.spacer),
      JSON.stringify({spacer:one.spacer,rows:(bk1&&(bk1.rows||bk1.head))}).slice(0,300));

  const sel=await grab("sel");
  const bk2=(sel.written||[])[0];
  const idx=bk2?bk2.sheets.findIndex(nm=>/Primers Sanger|Sanger primers/.test(nm)):-1;
  add("the project workbook carries more than the one tab",
      !!bk2&&bk2.sheets.length>1,bk2&&bk2.sheets);
  /* The lead block, not row 0. An outside review pointed out that the
     validated guide names a SPACER and says nothing about which gene it sits
     in - so a workbook whose Summary says one gene could carry another
     gene's primers with that gene's name nowhere in the file. The sheet now
     opens with its own gene and assembly and names the guide after them, and
     what has to hold is that both are there before the table starts. */
  const leadOf=i=>{ const rows=(bk2&&bk2.rows&&bk2.rows[i])||[];
    const h=rows.findIndex(r=>/^(Paire|Pair)$/.test(String((r||[])[0])));
    return rows.slice(0,h<0?Math.min(rows.length,8):h); };
  add("...and its primer sheet names the guide and the gene before the table",
      idx>=0&&!!sel.spacer
      &&leadOf(idx).some(r=>(r||[]).join(" | ").includes(sel.spacer))
      &&leadOf(idx).some(r=>/Gène de cette feuille|Gene for this sheet/.test(String((r||[])[0]))
                           &&String((r||[])[1]||"").length>0),
      JSON.stringify({sheet:bk2&&bk2.sheets[idx],spacer:sel.spacer,lead:leadOf(idx)}).slice(0,320));

  /* The Summary sheet of the workbook a COLLEAGUE receives. The per-tab
     Design sheet has carried the day UCSC was read since the exonic floor
     landed; this one did not, and it is the same question - an exon number
     means nothing without the release it was numbered in, and UCSC's API
     serves the current track without reporting a version. Asserted on the
     workbook, not on a regex over js/io/project.js. */
  const si=bk2?bk2.sheets.findIndex(nm=>/^(Résumé|Summary)$/.test(nm)):-1;
  const sum=si>=0?(bk2.rows[si]||[]):[];
  const cell=lab=>{const r=sum.find(r=>(r||[])[0]===lab);return r?r[1]:undefined;};
  add("the project workbook opens on a Summary sheet",si>=0,bk2&&bk2.sheets);
  add("...which says what day UCSC was read",
      /^20\d\d-\d\d-\d\d$/.test(cell("Données UCSC lues le")||""),
      JSON.stringify(sum.slice(0,9)));
  /* Today's date, read from the browser rather than from node. That the day
     is the LOCAL one and not the UTC one cannot be shown here - this
     container runs in UTC, where the two are the same, and an assertion that
     is true by coincidence is worse than none. It is proven in
     tools/test.mjs, in a child process with TZ set. */
  const localDay=await pg.evaluate(()=>{const d=new Date();
    return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")
           +"-"+String(d.getDate()).padStart(2,"0");});
  add("...which is today, as the browser reckons it",
      cell("Données UCSC lues le")===localDay,
      JSON.stringify({cell:cell("Données UCSC lues le"),localDay}));
  /* The catalogue, spelled once. project.js kept its own fallback and the two
     modules could name the same catalogue differently in one session. */
  add("...and names the catalogue the Design sheet names",
      cell("Annotation")==="GENCODE",JSON.stringify({annot:cell("Annotation")}));
  add("...and the reference transcript it was numbered against",
      /\S/.test(cell("Transcrit de référence")||""),
      JSON.stringify({tx:cell("Transcrit de référence")}));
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
