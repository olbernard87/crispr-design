/* Headless boot test. Needs no network and no UCSC: it blocks every external
   request and asserts the page still comes up with no uncaught exception.
   That is exactly the failure a template-string edit causes, and it is the
   one class of bug the acorn audit cannot see.

   Run:  node tools/smoke.mjs        (from the project root)
*/
import http from "http"; import fs from "fs"; import path from "path";

/* Resolve Playwright the normal way first, so this runs unchanged on a CI
   runner, and fall back to the absolute path this dev container keeps it at. */
async function loadPlaywright(){
  const tried=[];
  for(const spec of ["playwright","/opt/npm-tools/node_modules/playwright/index.js"]){
    try{ const m=await import(spec); return m.default||m; }
    catch(e){ tried.push(spec+": "+e.code||e.message); }
  }
  throw new Error("playwright not found. Tried "+tried.join(" | "));
}
const pw=await loadPlaywright();

/* One engine per run, chosen by ENGINE, so CI can fan out across chromium,
   firefox and webkit from the same file. Nothing below is engine-specific. */
const ENGINE=(process.env.ENGINE||"chromium").toLowerCase();
const launcher=pw[ENGINE];
if(!launcher) throw new Error(`unknown ENGINE "${ENGINE}" (chromium | firefox | webkit)`);
const ROOT=process.cwd();
const MIME={".html":"text/html",".js":"text/javascript",".css":"text/css"};
const srv=http.createServer((req,res)=>{
  let f=decodeURIComponent(req.url.split("?")[0]); if(f==="/")f="/index.html";
  const p=path.join(ROOT,f);
  if(!p.startsWith(ROOT)||!fs.existsSync(p)||!fs.statSync(p).isFile()){res.writeHead(404);return res.end("x");}
  res.writeHead(200,{"Content-Type":MIME[path.extname(p)]||"application/octet-stream"});
  res.end(fs.readFileSync(p));
});
await new Promise(r=>srv.listen(8099,r));
const b=await launcher.launch();
const pg=await b.newPage();
const crashes=[];                       // uncaught exceptions only
const noise=[];                         // deliberately blocked externals
/* The STACK, not the message. "Cannot read properties of null" names
   nothing: the same sentence covers a hundred defects, and this harness
   reports it from a page that has been through forty states. The stack
   pointed straight at renderCrispor reading S.seq after a language switch. */
pg.on("pageerror",e=>crashes.push(String(e.stack||e.message).slice(0,500)));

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
pg.on("console",m=>{ if(m.type()==="error"){
  (/ERR_FAILED|ERR_BLOCKED|net::/.test(m.text())?noise:crashes).push(m.text()); }});
await pg.route("**", r => r.request().url().startsWith("http://localhost:8099") ? r.continue() : r.abort());
await pg.goto("http://localhost:8099/index.html",{waitUntil:"load"});
await pg.waitForTimeout(1000);

const checks=[];
const add=(n,ok,got)=>checks.push({n,ok,got});
const s=await pg.evaluate(()=>({
  api:!!window.__crisprDesign,
  steps:document.querySelectorAll(".step-toggle").length,
  tabs:document.querySelectorAll("[data-tab]").length,
  ph:[...new Set(["gene","revGene","pGene","eGene","bGene","xGene","qGene"]
      .map(i=>document.getElementById(i).placeholder))],
  empty:["gene","revGene","pGene","eGene","bGene","xGene","qGene"]
      .every(i=>document.getElementById(i).value==="")}));
add("app module graph loaded",s.api===true,s.api);
add("5 collapsible steps",s.steps===5,s.steps);
add("9 tabs",s.tabs===9,s.tabs);
add("one placeholder gene, HPRT1",s.ph.length===1&&s.ph[0]==="HPRT1",s.ph);
add("every gene field starts empty",s.empty===true,s.empty);

/* The citation line asks readers to name the version they used, so the version
   has to BE there - and still be there after a language switch. applyLang
   rewrites the text of every element whose id it finds in the dictionary, so a
   translated citation would have wiped the build id the moment the reader
   pressed EN. Read in the real page, in both languages, rather than reasoned
   about. */
{
  const cite=await pg.evaluate(async()=>{
    const read=()=>({lead:(document.getElementById("f-cite")||{}).textContent||"",
                     ver:(document.getElementById("f-build")||{}).textContent||"",
                     sameLine:(()=>{const a=document.getElementById("f-cite"),b=document.getElementById("f-build");
                       return !!a&&!!b&&Math.abs(a.getBoundingClientRect().top-b.getBoundingClientRect().top)<4;})()});
    /* What the exported workbooks carry, from the same VERSION: the build hash
       left the citation line on purpose and must survive HERE, where a result
       sent to a colleague is traced back to the code that produced it.
       Imported outside read(), which is not async. */
    let verLabel="";
    try{ verLabel=(await import("/js/io/export.js")).versionLabel(); }catch(e){}
    const fr=Object.assign(read(),{verLabel});
    document.querySelector('[data-lang="en"]').click();
    await new Promise(r=>setTimeout(r,60));
    const en=read();
    document.querySelector('[data-lang="fr"]').click();
    await new Promise(r=>setTimeout(r,60));
    return {fr,en,back:read()};
  });
  add("the footer asks for the version to be cited",
      /publication/i.test(cite.fr.lead)&&/publication/i.test(cite.en.lead),cite);
  add("...and the lead is translated",cite.fr.lead!==cite.en.lead,
      [cite.fr.lead,cite.en.lead]);
  /* The citation line now carries the VERSION, which is what a paper can cite;
     the build hash moved out of it, on purpose, and lives on in every exported
     workbook through versionLabel(). Pinning "build [0-9a-f]{10}" here was
     pinning the old wording, not the property. The property is that the line
     names the tool and something citable - a released version when there is
     one, the build when there is not yet. */
  add("...and the version itself is printed",
      /crispr-design/.test(cite.fr.ver)
        &&(/v\d+\.\d+\.\d+/.test(cite.fr.ver)||/build [0-9a-f]{10}/.test(cite.fr.ver)),
      cite.fr.ver);
  /* And the hash is not simply gone: a result sent to a colleague must still
     be traceable to the code that produced it. */
  add("...while the build hash stays where a result can be traced by it",
      /build [0-9a-f]{10}/.test(cite.fr.verLabel||""),cite.fr.verLabel);
  add("...on the same line as the sentence that asks for it",cite.fr.sameLine,cite.fr);
  add("...and a language switch does not wipe it",
      cite.en.ver===cite.fr.ver&&cite.back.ver===cite.fr.ver,
      [cite.fr.ver,cite.en.ver,cite.back.ver]);
}

// every tab, both languages, every step folded and unfolded
await pg.evaluate(()=>{
  document.querySelectorAll("[data-tab]").forEach(t=>t.click());
  document.querySelector('[data-lang="en"]').click();
  document.querySelector('[data-lang="fr"]').click();
  document.querySelectorAll(".step-toggle").forEach(b=>{b.click();b.click();});
});
await pg.waitForTimeout(400);
const msgs=await pg.evaluate(async()=>{
  ["goGene","goRev","goPrimers","goExc","goBase","goPrime","goQpcr"]
    .forEach(id=>document.getElementById(id)&&document.getElementById(id).click());
  await new Promise(r=>setTimeout(r,400));
  return ["st1","stRev","stP","stE","stB","stX","stQ"]
    .map(id=>(document.getElementById(id)||{}).textContent||"");
});
add("all 7 tabs answer an empty submit",msgs.every(m=>/gène|gene/i.test(m)),msgs);

/* The Excision and guide-check tabs used to borrow the nuclease, the delivery
   mode and the annotation source from selectors that live on the Design tab
   and are hidden while those tabs are open. Each now has its own, and each
   new label must translate - a missing i18n key leaves the French text in
   place and would otherwise pass unnoticed. */
const sel=await pg.evaluate(()=>{
  const ids=["eNuc","revNuc","revDeliv","revAnnot"];
  const present=ids.filter(i=>document.getElementById(i));
  const opts=Object.fromEntries(present.map(i=>[i,document.getElementById(i).options.length]));
  const labels=["l-enuc","l-rnuc","l-rdeliv","l-rannot"];
  document.querySelector('[data-lang="en"]').click();
  const en=labels.map(i=>(document.getElementById(i)||{}).textContent||"");
  document.querySelector('[data-lang="fr"]').click();
  const fr=labels.map(i=>(document.getElementById(i)||{}).textContent||"");
  return {present,opts,en,fr};
});
add("the Excision and guide-check tabs carry their own selectors",sel.present.length===4,sel.present);
add("the two nuclease menus list all 7 enzymes",sel.opts.eNuc===7&&sel.opts.revNuc===7,sel.opts);
add("their labels are translated, not left in French",
    sel.en.every(t=>t.length>0)&&sel.en.join("|")!==sel.fr.join("|"),sel.en.join("|")+" / "+sel.fr.join("|"));

/* Render paths, exercised offline with synthetic state.
   Every renderer above is only reached after a UCSC round-trip, so with the
   network blocked none of them ever ran here - which is how an undefined
   identifier inside a renderPrime template literal survived both the unit
   tests (no DOM) and this file (no state). Feeding each renderer a minimal
   hand-built state object costs nothing and closes that hole. */
const renderErr=await pg.evaluate(async()=>{
  const S=(await import("/js/core/state.js")).S;
  const prime=await import("/js/tabs/prime.js");
  const row=(pbsL,homo)=>({pbsL,homo,rttLen:homo+2,RTT:"ACGTACGTACGT",PBS:"ACGTACGTAC",
    ext:"ACGTACGTACGTACGTACGTAC",extGC:50,startsC:false,poly:{n:0,sev:null},polyT:false,
    iis:[],flapAfter:"G",flapBefore:"A",gcPbs:50,d:5,spacer:"ACGTACGTACGTACGTACGT",
    pam:"TGG",strand:"+",nickPlus:100,pamG:false,pamWeak:false,reNick:true,edLen:0});
  const errs=[];
  for(const mmrClass of [true,false]) for(const pamKind of ["NGG","NRN"]) for(const lang of ["fr","en"]){
    const head=Object.assign(row(13,12),{needG:true,
      matrix:[10,13,15].flatMap(p=>[7,12,17].map(h=>row(p,h))),
      nick2:[{spacer:"ACGTACGTACGTACGTACGT",pam:"TGG",strand:"-",dist:45,pe3b:false,
              offBand:true,needG:true,tRun:4}]});
    S.lang=lang;
    S.prime={gene:"X",species:"hg38",sys:"pe3",pamKind,chrom:"chr1",ref:"T.1",refHow:"mane",
      ed:{kind:"sub",cdsPos:1,ref:"G",alt:"A"},gEdit:100,cdsLen:300,picked:[head],
      mmrClass,exon:2};
    try{ prime.renderPrime(); }catch(e){ errs.push(lang+"/"+pamKind+"/mmr="+mmrClass+": "+e.message); }
  }
  S.lang="fr";
  return errs;
});
add("renderPrime survives every flag combination, both languages",
    renderErr.length===0,renderErr);

/* ------------------------------------------------------------------ *
 * Layout, measured per engine.
 *
 * The final table once overflowed its container and cut the qPCR button
 * off the right edge. The fix was measured in Chrome - 1177 px needed in a
 * 1040 px container - and font metrics are NOT the same across engines, so
 * "fits exactly" in one is not "fits" in another, and exactly is the worst
 * possible margin. This is the check that makes the three-engine run worth
 * running.
 * ------------------------------------------------------------------ */
/* ---------- the theme button has an accessible name, in both languages ---
 * It carries a glyph and no text, so applyLang's id-keyed pass cannot reach
 * it: that pass writes textContent, and what needs translating is the
 * ACCESSIBLE NAME. It was written once in French in index.html and stayed
 * French in the English interface, where it is the only thing a screen-reader
 * user has to go on. The key is themeAria and NOT themeBtn on purpose -
 * themeBtn is an element id, and the id pass would have written the sentence
 * over the glyph, which is the trap this file documents. */
const theme=await pg.evaluate(async()=>{
  const b=document.getElementById("themeBtn");
  const read=()=>({label:b.getAttribute("aria-label"),glyph:(b.textContent||"").trim()});
  document.querySelector('[data-lang="fr"]').click();
  await new Promise(r=>setTimeout(r,120)); const fr=read();
  document.querySelector('[data-lang="en"]').click();
  await new Promise(r=>setTimeout(r,120)); const en=read();
  document.querySelector('[data-lang="fr"]').click();
  await new Promise(r=>setTimeout(r,120));
  return {fr,en};
});
add("the theme button is named in French",/Th.me/.test(theme.fr.label||""),theme.fr);
add("...and that name follows the language",
    !!theme.en.label&&theme.en.label!==theme.fr.label&&/theme/i.test(theme.en.label),
    JSON.stringify(theme));
add("...and the glyph survives the id-keyed pass, which could overwrite it",
    theme.fr.glyph===theme.en.glyph&&theme.fr.glyph.length<=2&&theme.fr.glyph.length>0,
    JSON.stringify({fr:theme.fr.glyph,en:theme.en.glyph}));

/* ---------- a folded step re-opens, labels included -------------------------
 * The re-open was implemented TWICE: once in js/ui/steps.js (expandStep ->
 * toggleStep -> sync) and once inline in js/core/dom.js setStep, to avoid a
 * core -> ui import. The inline copy set aria-expanded but left the button's
 * title and aria-label saying "Expand" on a section it had just opened, and
 * the two copies looked the button up with different selectors. setStep now
 * announces step:activate and steps.js listens, so there is one
 * implementation. What is asserted is the accessible name, not the class. */
const reopen=await pg.evaluate(async()=>{
  const {setStep}=await import("/js/core/dom.js");
  const {S}=await import("/js/core/state.js");
  const read=()=>{
    const st=document.getElementById("s2");
    const b=st&&st.querySelector(":scope > .panel > .step-toggle");
    return {collapsed:!!st&&st.classList.contains("collapsed"),
            expanded:b?b.getAttribute("aria-expanded"):null,
            title:b?b.getAttribute("title"):null,
            label:b?b.getAttribute("aria-label"):null};
  };
  const out={};
  for(const lang of ["fr","en"]){
    S.lang=lang;
    const st=document.getElementById("s2");
    const b=st.querySelector(":scope > .panel > .step-toggle");
    b.click();                                  // fold it, as a user would
    out[lang+"/folded"]=read();
    setStep(2);                                 // step 2 becomes the live one
    await new Promise(r=>setTimeout(r,30));
    out[lang+"/reopened"]=read();
  }
  S.lang="fr";
  return out;
});
for(const lang of ["fr","en"]){
  const f=reopen[lang+"/folded"], o=reopen[lang+"/reopened"];
  add(`a user can fold step 2 (${lang})`,f.collapsed===true&&f.expanded==="false",JSON.stringify(f));
  add(`...and it re-opens when it becomes the live step (${lang})`,
      o.collapsed===false&&o.expanded==="true",JSON.stringify(o));
  add(`...and its accessible name follows, instead of still saying expand (${lang})`,
      !!o.title&&!!o.label&&o.title===o.label&&o.title!==f.title,
      JSON.stringify({folded:f.title,reopened:o.title}));
}

/* ---------- the tooltip that says what to ORDER says the right length -----
 * "The 20 nucleotides to order" and "the three extra bases" of PAM shipped
 * flat, true for SpCas9 only: SaCas9 takes a 21 nt spacer with a 6 nt PAM
 * (NNGRRT) and Cas12a a 23 nt spacer with a 4 nt PAM (TTTV). Of every tooltip
 * in the app this is the one where a wrong number costs money, since it is the
 * oligo the user orders. Checked in the browser because js/core/tips.js is not
 * importable under node, and here it runs on all three engines. */
const tipNuc=await pg.evaluate(async()=>{
  const {S}=await import("/js/core/state.js");
  const T=await import("/js/core/tips.js");
  const {NUC}=await import("/js/bio/nucleases.js");
  const el=document.querySelector('[data-tipkey="g.spacer"]')
        ||Object.assign(document.createElement("span"),{});
  el.setAttribute("data-tipkey","g.spacer");
  if(!el.isConnected) document.body.appendChild(el);
  const out={};
  for(const nuc of ["wt","sa","cas12a"]){
    S.cfg={nuc,gene:"X",species:"hg38",deliv:"rnp",n:3};
    const got={};
    for(const lang of ["fr","en"]){
      S.lang=lang;
      for(const key of ["g.spacer","c.rev"]){
        el.setAttribute("data-tipkey",key);
        T.showTip(el);
        got[key+"/"+lang]=(document.getElementById("tip")||{textContent:""}).textContent
                          ||(T.tipEl&&T.tipEl.textContent)||"";
      }
    }
    out[nuc]={want:{sp:NUC(nuc).spacer,pam:NUC(nuc).pam.length},got};
  }
  T.hideTip&&T.hideTip();
  S.lang="fr";
  return out;
});
for(const nuc of ["wt","sa","cas12a"]){
  const r=tipNuc[nuc], sp=String(r.want.sp), pam=String(r.want.pam);
  add(`the order tooltip states ${nuc}'s own ${sp} nt spacer, both languages`,
      ["g.spacer/fr","g.spacer/en"].every(k=>r.got[k].includes(sp)),
      JSON.stringify({want:sp,fr:r.got["g.spacer/fr"].slice(0,70)}));
  add(`the paste tooltip states ${nuc}'s own ${pam} PAM bases, both languages`,
      ["c.rev/fr","c.rev/en"].every(k=>r.got[k].includes(pam)),
      JSON.stringify({want:pam,fr:r.got["c.rev/fr"].slice(0,70)}));
}

const layout=await pg.evaluate(async()=>{
  /* Every tab was clicked above, so the Design view is hidden and everything
     in it measures 0x0. A hidden element satisfies "fits" and "inside"
     trivially, which is how this block first passed while asserting nothing.
     Bring Design back to the front before measuring. */
  document.querySelector('[data-tab="design"]').click();
  await new Promise(r=>requestAnimationFrame(r));
  const S=(await import("/js/core/state.js")).S;
  const {renderFinal}=await import("/js/ui/render.js");
  /* exonHits carries the CFD and the mismatch distance the chip prints, so a
     fixture without it measures a narrower table than the one that ships -
     which is the whole point of this block, the longest paralogue list. */
  const g=(rank,tier,sc,sp,pam,strand,ex,genes)=>({finalRank:rank,tier,S:sc,spacer:sp,pam,strand,
    cut:100,gc:55,rs2:43,cfd:95,mit:95,oofFinal:65,mm:[0,0,0,12],
    exonN:ex,exonGenes:genes,
    exonHits:(genes||[]).map((n,i)=>({g:n,cfd:+(0.6-i*0.1).toFixed(2),mm:3+(i%2)})),
    exonWorst:genes&&genes.length?0.6:null, exonTop:!!(genes&&genes.length>1),
    needG:false,warns:[],fails:[]});
  S.cfg={gene:"RHO",species:"hg38",n:3,deliv:"rnp",nuc:"spcas9"};
  S.exon={n:3,nTx:10,nTot:15,len:200,pos:0.24}; S.ref={chrom:"chr15"};
  S.lang="fr"; S.tieMax=4;
  // Worst case the code can emit: the longest paralogue list (4 names).
  S.final=[g(1,1,76,"TGTGGCAATAGTCCGGCCTT","TGG","+",0,[]),
           g(2,2,24,"AGCAAGTTACCTTTATAGGT","TGG","-",0,[]),
           g(3,3,37.7,"TGCAGCCTGTGGCAATAGTC","CGG","+",1,["STAC"]),
           g(4,4,23.9,"GCAAGTTACCTTTATAGGTT","GGG","-",4,["ARHGAP32","TMEM168","SMAD3","KRT5"])];
  renderFinal();
  await new Promise(r=>requestAnimationFrame(r));
  const well=document.querySelector("#finalWell .well");
  if(!well) return {error:"final table did not render"};
  if(well.clientWidth<200) return {error:"final table has no layout (clientWidth "+well.clientWidth+") - measuring a hidden element proves nothing"};
  const host=well.parentElement, orig=host.style.width;
  const at=[];
  for(const w of [1200,1040,900,700,480]){
    host.style.width=w+"px";
    await new Promise(r=>requestAnimationFrame(r));
    const tbl=well.querySelector("table");
    const wr=well.getBoundingClientRect();
    const btns=[...tbl.querySelectorAll("tbody button[data-handoff]")];
    at.push({w,
      needs:tbl.scrollWidth, box:well.clientWidth,
      fits:tbl.scrollWidth<=well.clientWidth+1,
      // When it cannot fit, the user must be able to REACH the far edge.
      scrollable:(()=>{ well.scrollLeft=1e5; const got=well.scrollLeft; well.scrollLeft=0;
                        return got>0; })(),
      buttons:btns.length,
      // At the widths where it fits, every action button must be inside the box.
      inside:btns.every(b=>{const r=b.getBoundingClientRect();
                            return r.right<=wr.right+1 && r.left>=wr.left-1;})});
  }
  host.style.width=orig;
  return {at};
});
if(layout.error){ add("layout measurable",false,layout.error); }
else{
  const wide=layout.at.find(x=>x.w===1200), typical=layout.at.find(x=>x.w===1040);
  add("the final table renders its action buttons",wide.buttons===8,wide.buttons);
  add("at 1200 px the table fits with room to spare",wide.fits,wide);
  add("at 1200 px every action button is inside the container",wide.inside,wide);
  add("at the 1040 px reference width it still fits in THIS engine",typical.fits,typical);
  add("...with every button inside",typical.inside,typical);
  // Below the point where a 20 nt monospace column can fit, overflow is
  // expected - what must hold is that the far edge stays reachable.
  const narrow=layout.at.filter(x=>!x.fits);
  add("wherever it overflows, it can be scrolled to the end",
      narrow.every(x=>x.scrollable),narrow.filter(x=>!x.scrollable));
  console.log("    widths: "+layout.at.map(x=>`${x.w}->${x.needs}/${x.box}${x.fits?" fit":" scroll"}`).join("  "));
}

/* ------------------------------------------------------------------ *
 * The thank-you box and the clipboard fallback. Both are pure UI with no
 * network, both shipped untested, and both have a failure mode that is
 * silent rather than loud: a box that nags on every download, or a status
 * line that says "copied" over an empty clipboard.
 * ------------------------------------------------------------------ */
const ui=await pg.evaluate(async()=>{
  const T=await import("/js/ui/thanks.js");
  const S=(await import("/js/core/state.js")).S;
  const out={};
  const host=document.createElement("div");
  host.innerHTML='<button id="probeBtn">x</button>';
  document.body.appendChild(host);
  const anchor=host.querySelector("#probeBtn");
  /* It is a <dialog> over the page now, not a .note inserted into it. */
  const count=()=>document.querySelectorAll(".thanksdlg").length;
  const dlg=()=>document.querySelector(".thanksdlg");

  S.lang="fr"; T.resetThanks();
  T.thanks(anchor);                       out.appearsOnce=count()===1;
  T.thanks(anchor);                       out.neverTwice=count()===1;
  const box=dlg();
  out.isDialog=box.tagName==="DIALOG";
  /* ":modal" is newer than <dialog> itself, and an engine that lacks it
     throws a SyntaxError on the selector rather than returning false - which
     would fail this assertion for a reason that has nothing to do with the
     box. Fall back to the attribute showModal() sets. */
  out.isModal=(()=>{ try{ return box.matches(":modal"); }
                     catch(e){ return box.hasAttribute("open"); } })();
  out.hasDismiss=!!box.querySelector(".thanks-x");
  out.hasGo=!!box.querySelector(".thanks-go");
  out.frText=/servi|gratuit/i.test(box.textContent);

  /* THE defect, as photographed: exported in French, switched to English,
     and the box stayed French while the page around it changed. It is read
     while OPEN, which is the state the screenshot showed - re-opening it in
     the other language proves nothing about that. */
  /* relabelThanks() directly, not applyLang(): this page has no gene loaded,
     and applyLang redraws every tab that holds a result, so it dies on the
     empty state for reasons that have nothing to do with this box. That the
     language switch actually CALLS it is asserted in tools/e2e-crispor.mjs,
     on a page where the switch can really be clicked. */
  S.lang="en"; T.relabelThanks();
  out.retranslates=/help|free/i.test(dlg().textContent)&&!/servi|gratuit/i.test(dlg().textContent);
  S.lang="fr"; T.relabelThanks();
  out.retranslatesBack=/servi|gratuit/i.test(dlg().textContent);

  dlg().querySelector(".thanks-no").click(); out.dismisses=count()===0;

  S.lang="en"; T.resetThanks(); T.thanks(anchor);
  const en=dlg();
  out.enText=/help|free/i.test(en.textContent);
  en.querySelector(".thanks-x").click();  out.xDismisses=count()===0;

  // The go button must reach the Dons tab, not a dead element.
  S.lang="fr"; T.resetThanks(); T.thanks(anchor);
  dlg().querySelector(".thanks-go").click();
  out.reachesDonate=!document.getElementById("viewDonate").hidden;
  out.closesAfterGo=count()===0;
  host.remove();
  document.querySelector('[data-tab="design"]').click();

  /* Clipboard: execCommand reports failure by RETURNING false, not by
     throwing. The status line must distinguish the two. */
  const dom=await import("/js/core/dom.js");
  const st=document.createElement("div"); st.id="probeStatus"; document.body.appendChild(st);
  const btn=document.createElement("button"); document.body.appendChild(btn);
  const realClip=Object.getOwnPropertyDescriptor(navigator,"clipboard");
  const realExec=document.execCommand;
  Object.defineProperty(navigator,"clipboard",
    {value:{writeText:()=>Promise.reject(new Error("denied"))},configurable:true});

  document.execCommand=()=>false;
  st.textContent=""; dom.copy("X","probeStatus",btn);
  await new Promise(r=>setTimeout(r,120));
  out.failureReported=/échou|failed/i.test(st.textContent);
  out.notClaimedCopied=!/presse-papier|clipboard\./i.test(st.textContent);

  document.execCommand=()=>true;
  st.textContent=""; dom.copy("X","probeStatus",btn);
  await new Promise(r=>setTimeout(r,120));
  out.successReported=/presse-papier|clipboard/i.test(st.textContent);

  /* The problem-report button, through the SAME clipboard path and on the
     real footer. The unit suite checks what the text contains; this checks
     that a reader pressing the button in a browser gets it, which is the only
     part that can silently not exist. */
  {
    let got=null;
    Object.defineProperty(navigator,"clipboard",
      {value:{writeText:t=>{got=t;return Promise.resolve();}},configurable:true});
    const b=document.getElementById("f-report");
    out.reportButtonExists=!!b;
    if(b){
      /* A real failure first, so the text cannot come from a stale capture. */
      window.dispatchEvent(new ErrorEvent("error",
        {message:"smoke-probe-boom",filename:"/js/ui/render.js",lineno:7}));
      b.click();
      await new Promise(r=>setTimeout(r,150));
      out.reportCopied=typeof got==="string"&&got.length>40;
      out.reportHasBuild=!!got&&/build [0-9a-f]{6,}/.test(got);
      out.reportHasError=!!got&&/smoke-probe-boom/.test(got);
      out.reportHasPrompt=!!got&&/Ce qui s'est pass|What happened instead/.test(got);
      /* It must be the LANGUAGE on screen, not the one the module was
         written in. */
      document.querySelector('.lang button[data-lang="en"]').click();
      await new Promise(r=>setTimeout(r,100));
      got=null; b.click();
      await new Promise(r=>setTimeout(r,150));
      out.reportFollowsLanguage=!!got&&/problem report/.test(got)&&!/rapport/.test(got);

      /* WHICH STATUS it writes into. Both footer buttons used to write into
         the step-1 status, which destroyed the error the reader had pressed
         them to report: the text was replaced and the "err" class dropped,
         and nothing could bring the original line back. */
      const s1=document.getElementById("st1");
      const sf=document.getElementById("stFoot");
      out.footStatusExists=!!sf;
      if(s1&&sf){
        s1.textContent="SMOKE-STEP1-ERROR"; s1.className="status err";
        sf.textContent="";
        b.click();
        await new Promise(r=>setTimeout(r,150));
        out.footerLeavesStep1Alone=s1.textContent==="SMOKE-STEP1-ERROR"
                                 &&/err/.test(s1.className);
        out.footerSaysCopied=/clipboard|presse-papier/i.test(sf.textContent);
        /* say() given a finished sentence forgets it; the confirmation then
           stays in the language of the click for ever. The interface is in
           English here, so the switch below has to turn it French. */
        const before=sf.textContent;
        document.querySelector('.lang button[data-lang="fr"]').click();
        await new Promise(r=>setTimeout(r,120));
        out.footerConfirmFollowsLanguage=sf.textContent!==before
          &&/presse-papier/.test(sf.textContent);
        s1.textContent=""; s1.className="status"; sf.textContent="";
      }
      document.querySelector('.lang button[data-lang="fr"]').click();
      await new Promise(r=>setTimeout(r,100));
    }
  }

  /* The citation button, same clipboard path. A line a reader pastes into a
     methods section is a deliverable like any other. */
  {
    let got=null;
    Object.defineProperty(navigator,"clipboard",
      {value:{writeText:t=>{got=t;return Promise.resolve();}},configurable:true});
    const c=document.getElementById("f-cite-copy");
    out.citeButtonExists=!!c;
    if(c){
      c.click();
      await new Promise(r=>setTimeout(r,150));
      out.citeCopied=typeof got==="string"&&got.length>40;
      out.citeHasAuthor=!!got&&/Bernard O\./.test(got);
      out.citeHasBuild=!!got&&/build [0-9a-f]{6,}/.test(got);
      out.citeNoFakeDoi=!!got&&!/doi\.org/.test(got);
    }
  }

  /* flash() stored the label it found the FIRST time a button was used and
     restored it when the flash ended, so a button clicked in French reverted
     to French under an English interface - and did it again on every later
     flash, because the pinned value never changed. */
  {
    const c=document.getElementById("f-cite-copy");
    if(c){
      document.querySelector('.lang button[data-lang="fr"]').click();
      await new Promise(r=>setTimeout(r,100));
      c.click();                                   // pins the label, in French
      await new Promise(r=>setTimeout(r,150));
      document.querySelector('.lang button[data-lang="en"]').click();
      await new Promise(r=>setTimeout(r,120));
      out.flashOrigFollowsLanguage=c.dataset.orig==="Copy the citation";
      await new Promise(r=>setTimeout(r,2300));    // let the flash run out
      out.flashRestoresCurrentLanguage=c.textContent==="Copy the citation";
      document.querySelector('.lang button[data-lang="fr"]').click();
      await new Promise(r=>setTimeout(r,120));
    }
  }

  /* Every field in the report described the Design flow, whatever tab the
     reader was on: an RT-qPCR run that misbehaved was filed without the words
     RT-qPCR appearing anywhere. The label comes from the tab's own button, so
     it is in the interface language with no dictionary entry to keep in step. */
  {
    let got=null;
    Object.defineProperty(navigator,"clipboard",
      {value:{writeText:t=>{got=t;return Promise.resolve();}},configurable:true});
    const St=(await import("/js/core/state.js")).S;
    const keep=St.qpcr;
    document.querySelector('[data-tab="design"]').click();
    St.qpcr={gene:"SMOKEGENE",species:"hg38"};
    document.getElementById("f-report").click();
    await new Promise(r=>setTimeout(r,150));
    out.reportNamesOtherTabs=!!got&&/SMOKEGENE/.test(got)&&/RT-qPCR/.test(got);
    /* And the tab the reader is actually on, which was never found at all:
       the selector asked for aria-pressed, which in this page belongs to the
       two language buttons. */
    out.reportNamesActiveTab=!!got&&/Onglet\s*:\s*Design/.test(got);
    St.qpcr=keep;
  }

  /* The defect the probe above uncovered, pinned on its own. S.exon is set
     before the sequence is fetched, so a failed UCSC call leaves it standing
     with S.seq null - and every later language switch went through
     renderCrispor and threw, aborting the switch half-done. */
  {
    const St=(await import("/js/core/state.js")).S;
    const keep={exon:St.exon,seq:St.seq,ref:St.ref,cfg:St.cfg};
    St.exon={n:3}; St.seq=null;
    let threw=null;
    try{ document.querySelector('.lang button[data-lang="en"]').click();
         await new Promise(r=>setTimeout(r,100));
         document.querySelector('.lang button[data-lang="fr"]').click();
         await new Promise(r=>setTimeout(r,100)); }
    catch(e){ threw=String(e&&e.message); }
    out.langSwitchSurvivesHalfLoadedExon=threw===null;
    out.halfLoadedExonSaysSo=/UCSC/.test(
      (document.getElementById("crisporBox")||{textContent:""}).textContent);
    Object.assign(St,keep);
  }

  document.execCommand=realExec;
  if(realClip) Object.defineProperty(navigator,"clipboard",realClip);
  st.remove(); btn.remove();
  return out;
});
/* The synonymous-codon picker. It only appears for a p.XnY request, and only
   when more than one codon encodes the residue - which is most of them. */
const codonUI=await pg.evaluate(async()=>{
  const S=(await import("/js/core/state.js")).S;
  const {renderPrime}=await import("/js/tabs/prime.js");
  const row=(pbsL,homo)=>({pbsL,homo,rttLen:homo+2,RTT:"ACGTACGTACGT",PBS:"ACGTACGTAC",
    ext:"ACGTACGTACGTACGTACGTAC",extGC:50,startsC:false,poly:{n:0,sev:null},polyT:false,
    iis:[],flapAfter:"G",flapBefore:"A",gcPbs:50,d:5,spacer:"ACGTACGTACGTACGTACGT",
    pam:"TGG",strand:"+",nickPlus:100,pamG:false,pamWeak:false,reNick:false,edLen:0});
  const head=Object.assign(row(13,12),{needG:false,
    matrix:[10,13,15].flatMap(p=>[7,12,17].map(h=>row(p,h))),nick2:[]});
  const base={gene:"X",species:"hg38",sys:"pe3",pamKind:"NGG",chrom:"chr1",ref:"T.1",
    refHow:"mane",gEdit:100,cdsLen:300,picked:[head],mmrClass:true,exon:2};
  const out={};
  // a protein-level edit with a tie: H -> Q from CAT gives CAA and CAG
  S.lang="fr";
  S.prime=Object.assign({},base,{ed:{kind:"sub",cdsPos:1,ref:"T",alt:"A",
    alts:[{c:"CAA",d:1,pos:[2]},{c:"CAG",d:1,pos:[2]}],
    fromCod:"CAT",aaFrom:"H",aaTo:"Q",aaPos:133,alt3:null}});
  renderPrime();
  const btns=[...document.querySelectorAll("#xOut [data-codon]")];
  out.shown=btns.length===2;
  out.codons=btns.map(b=>b.dataset.codon).join(",");
  out.labelHasCount=/substitution/i.test(btns[0].textContent);
  out.frCopy=/pas le seul codon/i.test(document.getElementById("xOut").textContent);
  S.lang="en"; renderPrime();
  out.enCopy=/not the only possible codon/i.test(document.getElementById("xOut").textContent);
  // a nucleotide-level edit has no alternatives and must show nothing
  S.lang="fr";
  S.prime=Object.assign({},base,{ed:{kind:"sub",cdsPos:400,ref:"G",alt:"A"}});
  renderPrime();
  out.hiddenWhenNotApplicable=document.querySelectorAll("#xOut [data-codon]").length===0;
  // a single-codon residue (M, W) must not offer a choice either
  S.prime=Object.assign({},base,{ed:{kind:"codon",cdsPos:1,ref:"ATA",alt:"ATG",
    alts:[{c:"ATG",d:1,pos:[2]}],fromCod:"ATA",aaFrom:"I",aaTo:"M",aaPos:7}});
  renderPrime();
  out.hiddenWhenOnlyOne=document.querySelectorAll("#xOut [data-codon]").length===0;
  return out;
});
add("the codon picker offers every synonymous codon",
    codonUI.shown&&codonUI.codons==="CAA,CAG",codonUI);
add("...labelled with the substitution count",codonUI.labelHasCount,codonUI);
add("...in French and in English",codonUI.frCopy&&codonUI.enCopy,codonUI);
add("...and is absent for a nucleotide-level edit",codonUI.hiddenWhenNotApplicable,codonUI);
add("...and absent when only one codon encodes the residue",codonUI.hiddenWhenOnlyOne,codonUI);

add("thank-you box appears after a download",ui.appearsOnce,ui);
add("...and never a second time in one page load",ui.neverTwice,ui);
add("...carries a dismiss control and a support link",ui.hasDismiss&&ui.hasGo,ui);
add("...renders in French and in English",ui.frText&&ui.enText,ui);
/* It was photographed: the page in English, this box still in French.
   Opening it twice, once per language, never caught that - the box is built
   from S.lang at OPEN time, and nothing re-read it afterwards. The assertion
   is about the box while it is open, which is the state that was wrong. */
add("...and re-translates while open, instead of staying in the language it was opened in",
    ui.retranslates&&ui.retranslatesBack,ui);
/* A box over the page, not a block pushed into it: inserted in the flow it
   moved everything below it at the moment the reader was looking at what they
   had just exported. */
add("...and it is a modal box over the page, not text inserted into it",
    ui.isDialog&&ui.isModal,ui);
add("...is dismissed by both controls",ui.dismisses&&ui.xDismisses,ui);
add("...and its button actually reaches the Dons tab",ui.reachesDonate&&ui.closesAfterGo,ui);
add("clipboard reports FAILURE when execCommand returns false",
    ui.failureReported&&ui.notClaimedCopied,ui);
add("clipboard reports success when it really copied",ui.successReported,ui);
/* The problem-report button, through the same clipboard path and on the real
   footer. The unit suite checks what the text holds; only a browser can say
   the button is there and wired. */
add("the problem-report button is on the page",ui.reportButtonExists,ui);
add("...pressing it puts a report on the clipboard",ui.reportCopied,ui);
add("...carrying the build, so a result can be pinned to the code",ui.reportHasBuild,ui);
add("...and the error that had just been thrown",ui.reportHasError,ui);
add("...and the two questions the reader has to answer",ui.reportHasPrompt,ui);
add("...in the language on screen, not the one it was written in",
    ui.reportFollowsLanguage,ui);
add("the citation button is on the page",ui.citeButtonExists,ui);
add("...and copies a line naming the author and the build",
    ui.citeCopied&&ui.citeHasAuthor&&ui.citeHasBuild,ui);
add("...with no DOI in it, because there is not one yet",ui.citeNoFakeDoi,ui);
/* The footer has a status of its own. Before it did, these two buttons wrote
   into step 1 and destroyed the message the reader was reporting. */
add("the footer has a status of its own",ui.footStatusExists,ui);
add("...so reporting a problem does not erase the problem",
    ui.footerLeavesStep1Alone,ui);
add("...and the footer confirms the copy where the button is",ui.footerSaysCopied,ui);
add("...in the language on screen, even after the switch",
    ui.footerConfirmFollowsLanguage,ui);
add("a flashed button remembers its label in the current language",
    ui.flashOrigFollowsLanguage,ui);
add("...and restores it in that language, not the first one it ever saw",
    ui.flashRestoresCurrentLanguage,ui);
add("the report names the tab the reader is on",ui.reportNamesActiveTab,ui);
add("...and the other tabs that have a result, with the gene each ran on",
    ui.reportNamesOtherTabs,ui);
add("a language switch survives an exon whose sequence never loaded",
    ui.langSwitchSurvivesHalfLoadedExon,ui);
add("...and the CRISPOR box says what happened instead of keeping stale text",
    ui.halfLoadedExonSaysSo,ui);

add("no uncaught exception",crashes.length===0,crashes);

/* And nothing rejected, asked of the page itself. */
{ const stranded=await pg.evaluate(()=>window.__rejFallback||[]);
  const all=rejected.concat(stranded);
  add("no promise rejected unhandled, on any document this run visited",
      all.length===0,all.slice(0,3)); }

await b.close(); srv.close();
const bad=checks.filter(c=>!c.ok);
checks.forEach(c=>console.log((c.ok?"PASS ":"FAIL ")+"["+ENGINE+"] "+c.n+(c.ok?"":"  got "+JSON.stringify(c.got))));
console.log(`\n[${ENGINE}] ${checks.length-bad.length}/${checks.length} passed` +
            (noise.length?`  (${noise.length} blocked external requests ignored)`:""));
process.exit(bad.length?1:0);
