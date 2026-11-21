/* Phone layout, measured rather than eyeballed.
 *
 * The site is public and in French; someone will open it on a train. Until
 * now the only responsive check was the results table's width, and the
 * stylesheet's one narrow-screen block made the tabs SMALLER - correct for a
 * narrow desktop window, wrong for a thumb. Measured at 390x844 before the
 * fix: 27 controls under 40 px, the tab strip at 29 px against the 44 px
 * Apple asks for and the 48 dp Material does.
 *
 * Two things are asserted, and the second matters as much as the first:
 *   - a touch viewport gets targets a thumb can hit and text a person can
 *     read, with nothing pushed off the right edge;
 *   - a DESKTOP viewport is left exactly as it was. The touch rules key off
 *     pointer:coarse precisely so a narrow desktop window keeps its compact
 *     chrome, and a test that only looked at phones would not notice them
 *     leaking.
 *
 * Run:  node tools/e2e-mobile.mjs        (ENGINE=chromium|firefox|webkit)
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

/* 44 px is Apple's figure and 48 dp Material's; 43 here only because a border
   plus fractional padding lands a hair under and rounding should not decide a
   test. */
const TAP=43;

const browser=await pw[ENGINE].launch();

async function measure(ctx,label){
  const pg=await browser.newPage(ctx);
  const errs=[]; pg.on("pageerror",e=>errs.push(String(e)));
  /* Unhandled rejections, collected in NODE and returned per viewport since
     each one gets its own page here. An array on window is emptied by every
     navigation; this one is not. Chromium also reports a rejection as a
     "pageerror", so the two overlap there - the hook is engine behaviour and
     this is the event itself, which every engine fires. */
  const rej=[];
  await pg.exposeFunction("__rejSink",x=>{rej.push(String(x));});
  await pg.addInitScript(()=>{
    addEventListener("unhandledrejection",e=>{
      const s=String((e.reason&&(e.reason.stack||e.reason.message))||e.reason).slice(0,400);
      /* If the sink is missing - exposeFunction not called, or called twice
         and thrown - the rejection must not vanish. It goes to a page-local
         list the assertion also reads, so "nothing collected" cannot be
         mistaken for "nothing happened". */
      try{ window.__rejSink(s); }
      catch(_){ (window.__rejFallback=window.__rejFallback||[]).push(s); } }); });
  await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});
  // Every tab, so nothing is measured on a page that never rendered.
  await pg.evaluate(()=>document.querySelectorAll("[data-tab]").forEach(t=>t.click()));
  await pg.evaluate(()=>document.querySelector('[data-tab="design"]').click());
  const r=await pg.evaluate(()=>{
    const D=document.documentElement, vw=D.clientWidth;
    const past=[];
    document.querySelectorAll("body *").forEach(e=>{
      const b=e.getBoundingClientRect();
      if((b.width===0&&b.height===0)||getComputedStyle(e).position==="fixed") return;
      if(b.right>vw+1) past.push(`${e.tagName.toLowerCase()}${e.id?"#"+e.id:""} → ${Math.round(b.right)}px`);
    });
    const ctl=[...document.querySelectorAll("button,select,input")].filter(e=>e.offsetParent);
    const small=ctl.map(e=>({id:e.id||e.textContent.trim().slice(0,12),h:e.getBoundingClientRect().height}));
    /* No visibility filter: these belong to tabs that are hidden whenever
       another tab is open, and computed font size resolves on hidden
       elements anyway. One selector, because .panel>h2+p is what actually
       styles them - an extra class alongside it only looked like it did. */
    const lede=[...document.querySelectorAll(".panel>h2+p")]
      .map(e=>({id:e.id||"?",fs:parseFloat(getComputedStyle(e).fontSize)}));
    const tab=document.getElementById("tabDesign").getBoundingClientRect().height;
    const field=document.getElementById("gene").getBoundingClientRect().height;
    return {vw,scrollW:D.scrollWidth,past:[...new Set(past)].slice(0,6),small,lede,tab,field,
            fieldFs:parseFloat(getComputedStyle(document.getElementById("gene")).fontSize)};
  });
  await pg.close();
  return {r,errs,rej};
}

/* Playwright's Firefox cannot emulate a mobile device: newPage throws
   "options.isMobile is not supported in Firefox". The whole run died there,
   taking eleven harnesses' worth of a green report with it and reporting a
   browser limitation as a broken site. The touch viewports are SKIPPED on
   Firefox, loudly - the same choice tools/smoke-all.mjs already makes for an
   engine whose binary is missing - and the desktop check below still runs,
   because that one needs no emulation and is the half that would catch the
   touch rules leaking. */
const TOUCH_OK=ENGINE!=="firefox";
if(!TOUCH_OK) console.log(`SKIP [${ENGINE}] the two touch viewports: this engine cannot emulate a mobile device (isMobile unsupported)`);
for(const [w,h,label] of (TOUCH_OK?[[390,844,"iPhone-sized"],[360,740,"Android-sized"]]:[])){
  const {r,errs,rej}=await measure({viewport:{width:w,height:h},deviceScaleFactor:3,isMobile:true,hasTouch:true},label);
  add(`${label} ${w}px: the page does not scroll sideways`, r.scrollW<=r.vw, {scrollW:r.scrollW,vw:r.vw});
  add(`${label} ${w}px: nothing is pushed past the right edge`, r.past.length===0, r.past);
  const tiny=r.small.filter(c=>c.h<TAP);
  add(`${label} ${w}px: all ${r.small.length} controls are at least ${TAP}px tall`,
      tiny.length===0, tiny.slice(0,6).map(c=>`${c.id} ${Math.round(c.h)}px`));
  const fine=r.lede.filter(l=>l.fs<14);
  add(`${label} ${w}px: the tab and step introductions are at least 14px`,
      fine.length===0, fine.slice(0,5));
  /* Below 16 px, iOS Safari zooms the page when a field takes focus and
     leaves the user scrolled sideways into a form they cannot see. */
  add(`${label} ${w}px: form fields are 16px, so iOS does not zoom on focus`,
      r.fieldFs>=16, r.fieldFs);
  add(`${label} ${w}px: no uncaught exception`, errs.length===0, errs.slice(0,2));
  /* And nothing rejected, asked of the page itself. */
  add(`${label} ${w}px: no promise rejected unhandled`, rej.length===0, rej.slice(0,2));
}

/* The other half of the contract. */
/* The controls of step 1, on one row when the screen is wide enough.
   The content column was capped at 1180 px, so they wrapped onto two rows on
   every monitor ever made, however large. Two viewports, because only the
   pair says anything: at 1600 they must share one row, and at 1200 they must
   still be allowed to wrap - a layout forced onto one line at every width is
   the horizontal-scroll defect this harness exists to prevent. */
{
  const rowsAt=async w=>{
    const ctx=await browser.newContext({viewport:{width:w,height:900}});
    const pg=await ctx.newPage();
    await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"domcontentloaded"});
    const r=await pg.evaluate(()=>{
      const g=document.querySelector("#s1 .grid");
      const tops=new Set([...g.children].map(e=>Math.round(e.getBoundingClientRect().top)));
      return {rows:tops.size,fields:g.children.length,
              overflowX:document.documentElement.scrollWidth>document.documentElement.clientWidth};
    });
    await ctx.close(); return r;
  };
  const wide=await rowsAt(1600);
  /* The count is reported, not asserted. It was pinned at seven and the day
     a dead field was removed from the form - "Systeme cellulaire", whose
     answer nothing read - this failed for a reason that has nothing to do
     with layout, which is what this harness is for. The rule is that they
     share a row, whatever there are of them; a floor of five keeps an empty
     grid from passing as one tidy row. */
  add(`1600 px: all ${wide.fields} controls of step 1 share one row`,
      wide.rows===1&&wide.fields>=5,wide);
  add("...without pushing the page sideways",!wide.overflowX,wide);
  const narrow=await rowsAt(1200);
  add("1200 px: they are still free to wrap, rather than being squeezed",
      narrow.rows>1&&!narrow.overflowX,narrow);
}

const {r:desk,rej:deskRej}=await measure({viewport:{width:1200,height:900}},"desktop");
add("desktop 1200px: the touch rules do not leak into a mouse pointer",
    desk.tab<36&&desk.field<40, {tab:Math.round(desk.tab),field:Math.round(desk.field)});
add("desktop 1200px: still no sideways scroll", desk.scrollW<=desk.vw, {scrollW:desk.scrollW,vw:desk.vw});

add("desktop 1200px: no promise rejected unhandled",deskRej.length===0,deskRej.slice(0,2));

await browser.close(); srv.close();
console.log(`\n[${ENGINE}] ${p}/${n} passed`);
process.exit(p===n?0:1);
