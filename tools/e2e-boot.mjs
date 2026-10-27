/* What the page does when it does NOT come up.
 *
 * Why this file exists: everything else here tests a page that loaded. The
 * one failure nobody can describe is the page that did not - a module 404 from
 * a half-finished deploy, a syntax error in a file nobody ran. There is no
 * server behind this site, so a reader who meets that has no way to say so:
 * js/app.js never ran, nothing on the page can build a report, and the error
 * is gone by the time anyone thinks to look.
 *
 * index.html therefore carries one inline <script> in <head> - the only
 * non-module code on the page - which captures what happens before the
 * modules exist and, if they never arrive, prints it into a textarea itself.
 *
 * Two things this harness measured that reading could not:
 *   1. A module that 404s does NOT fire a bubbling window error. The event is
 *      dispatched on the <script> element and reaches window only in the
 *      CAPTURE phase. With the bubble-phase listener the dead-page report
 *      said "none captured" on a page that was dead for exactly that reason.
 *   2. On a healthy page the fallback must stay silent past its own timeout,
 *      which no other harness waits long enough to see.
 *
 * Run:  node tools/e2e-boot.mjs        (ENGINE=chromium|firefox|webkit)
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

/* The fallback's own delay, read from the page rather than typed here: a
   harness that waits a number the page no longer uses tests nothing. */
const HTML=fs.readFileSync(path.join(ROOT,"index.html"),"utf8");
const HEAD=HTML.slice(0,HTML.indexOf("</head>"));
const DELAY=Number((HEAD.match(/\},(\d{4,6})\);/)||[])[1]);
let n=0,p=0;
const add=(name,c,extra="")=>{n++;console.log(`${c?"PASS":"FAIL"} [${ENGINE}] ${name}`
  +(c?"":"  "+JSON.stringify(extra)));if(c)p++;};
add("the fallback's delay is read from the page, not typed here",
    Number.isFinite(DELAY)&&DELAY>=5000&&DELAY<=30000,{DELAY});

/* One module can be made to 404, which is what a half-finished deploy looks
   like from the browser's side. */
async function session(breakPath,slowPath,slowMs,replace){
  const srv=http.createServer((q,r)=>{
    let f=decodeURIComponent(q.url.split("?")[0]); if(f==="/")f="/index.html";
    if(breakPath&&f===breakPath){ r.writeHead(404); return r.end("gone"); }
    /* A file served with a different body: a module that LOADS and then
       throws is a different failure from one that 404s, and the sentinel
       could not tell them apart. */
    if(replace&&replace[f]){ r.writeHead(200,{"content-type":"text/javascript"});
      return r.end(replace[f]); }
    /* A file served LATE rather than not at all. Reviewer-measured: cold at
       400 kbps this page boots in about 30 s, so the notice fires on a link
       that is merely slow, and nothing else ever writes that element. */
    if(slowPath&&f===slowPath){
      const p2=path.join(ROOT,f), body=fs.readFileSync(p2);
      return setTimeout(()=>{ r.writeHead(200,{"content-type":"text/javascript"});
        r.end(body); }, slowMs||DELAY+2500);
    }
    const p=path.join(ROOT,f);
    if(!p.startsWith(ROOT)||!fs.existsSync(p)||!fs.statSync(p).isFile()){
      r.writeHead(404); return r.end(); }
    r.writeHead(200,{"content-type":MIME[path.extname(p)]||"application/octet-stream"});
    r.end(fs.readFileSync(p));
  });
  await new Promise(r=>srv.listen(0,r));
  const PORT=srv.address().port;
  const b=await pw[ENGINE].launch();
  const ctx=await b.newContext();
  const pg=await ctx.newPage();
  /* A CLIPBOARD WE CONTROL, installed before any script on the page.
     The real one was reached through ctx.grantPermissions(["clipboard-read",
     "clipboard-write"]), and WebKit does not know those names:

         browserContext.newPage: Unknown permission: clipboard-write

     Note WHERE that is thrown. grantPermissions does not validate the names
     when it is called - it returns, and the context applies them when a page
     is created. The try/catch sat around grantPermissions, so it caught
     nothing, and the throw came out of ctx.newPage() one line later, outside
     it. A guard in the wrong place looks exactly like a dependency handled.
     The harness died before its first assertion, which is why the summary
     could only name the file, and why re-running it alone through a filter
     for lines beginning "FAIL" showed nothing at all.
     e2e-boot and e2e-offline were the only two harnesses using the real
     clipboard, and the only two that failed under WebKit, while smoke.mjs,
     which already stubs it this way, passed on all three.
     The stub is not a weakening: what these cases assert is what the BUTTON
     produces, and a writeText that records its argument is a better witness
     than a real clipboard behind a permission. */
  await pg.addInitScript(()=>{
    window.__clip=[];
    try{
      Object.defineProperty(navigator,"clipboard",{configurable:true,value:{
        writeText:t=>{ window.__clip.push(String(t)); return Promise.resolve(); },
        readText:()=>Promise.resolve(window.__clip[window.__clip.length-1]||"")
      }});
    }catch(e){ /* a browser that refuses leaves __clip empty, and the
                  assertion that reads it fails loudly rather than silently */ }
  });

  await pg.route("**",r=>r.request().url().includes(`:${PORT}`)?r.continue():r.abort());
  await pg.goto(`http://localhost:${PORT}/index.html`,{waitUntil:"load"})
    .catch(()=>{});                       // a slow module can outlast "load"
  await pg.waitForTimeout(DELAY+(slowPath?5000:1500));
  const out=await pg.evaluate(async()=>{
    const sf=document.getElementById("stFoot");
    const dump=document.getElementById("bootDump");
    /* READ BEFORE CLICKING. Pressing the button writes "Copié dans le
       presse-papier." into this very element and drops the err class, so a
       read taken afterwards can never see the dead-page notice - which is how
       the assertion that the notice must NOT fire on a healthy page passed
       while the notice was firing. Caught by mutating the guard it depends on
       and finding the test unmoved. */
    const foot=sf?sf.textContent.trim():"";
    const footErr=sf?/\berr\b/.test(sf.className):false;
    /* The diagnostic is PRINTED now, not copied: the footer control that
       copied it was removed, and a notice pointing at a button that is not
       there would be worse than none. So it is read off the textarea the
       inline script inserts. */
    const copied=dump?dump.value:null;
    return {booted:!!window.__booted,
            warned:!!window.__bootWarned,
            citeHidden:!!(document.getElementById("f-cite")||{}).hidden,
            pre:window.__preErr===null?"drained":(window.__preErr||[]).length,
            foot, footErr,
            handler:!!dump,
            copied:copied?String(copied):null};
  });
  await b.close(); srv.close();
  return {...out,PORT};
}

/* ---------- a page that comes up ---------- */
{
  const ok=await session(null);
  add("the page boots",ok.booted,ok);
  add("...and the pre-boot buffer is drained and switched off",
      ok.pre==="drained",ok);
  /* The fallback has had its full delay and must have stayed out of the way:
     a false alarm on a slow connection is worse than no alarm. */
  add("...the dead-page notice does not fire on a page that works",
      !ok.footErr&&!/n'a pas fini|did not finish/.test(ok.foot),ok);
  add("...and leaves no diagnostic box behind on a page that works",
      !ok.handler&&!ok.copied,{dump:ok.copied});
}

/* ---------- a page whose entry module is not there ---------- */
{
  const dead=await session("/js/app.js");
  add("a missing entry module leaves the application unbooted",!dead.booted,dead);
  add("...the page says so, in both languages, since the dictionary never ran",
      dead.footErr&&/met du temps/.test(dead.foot)&&/taking a long time/.test(dead.foot),
      dead.foot.slice(0,160));
  /* It used to name a button to press. That button was removed, so the
     notice has to point at the text instead - naming a control that is not
     on the page is the one wording worse than silence. */
  add("...pointing at the text below rather than a button that is gone",
      /copiez le texte/.test(dead.foot)&&/copy the\s+text below/i.test(dead.foot)
      &&!/bouton|button above/.test(dead.foot),
      dead.foot.slice(0,220));
  /* The citation promises a version that lives in a module which never ran:
     it would copy a line with a hole in it, under a heading ending in a
     colon with nothing after it. */
  add("...and the citation block is hidden rather than left half-empty",
      dead.citeHidden,{citeHidden:dead.citeHidden});
  add("...the diagnostic box is on screen even though js/app.js never ran",
      dead.handler,dead);
  add("...and it names the file that failed",
      !!dead.copied&&/load failed/.test(dead.copied)&&/app\.js/.test(dead.copied),
      (dead.copied||"(nothing copied)").slice(0,220));
  /* The measurement that prompted the capture-phase fix. */
  add("...rather than 'none captured', which is what a bubbling listener saw",
      !/none captured/.test(dead.copied||"x"),(dead.copied||"").slice(-120));
  add("...and the report carries the address, so a bad deploy can be located",
      /http:\/\/localhost:\d+\//.test(dead.copied||""),(dead.copied||"").slice(0,160));
}

/* ---------- a module deeper in the import graph that 404s ---------- */
{
  const dead=await session("/js/ui/render.js");
  add("a module that 404s deeper in the graph also stops the boot",!dead.booted,dead);
  add("...and is reported too",
      !!dead.copied&&/load failed/.test(dead.copied),
      (dead.copied||"(nothing copied)").slice(0,200));
}

/* ---------- the application throws AFTER publishing its debug seam ------
 * The sentinel used to test window.__crisprDesign, which js/app.js publishes
 * 38 lines before it finishes wiring the page. A throw in between produced
 * the one state the whole mechanism exists for and could not see: a dead
 * page and no notice at all.
 * Reproduced by serving a js/app.js with a throw injected right after the
 * seam - which is where this commit's own two blocks live. */
{
  /* AFTER the seam, not before it: the point is the window between
     window.__crisprDesign being published and the page being wired. An
     injection above the seam fails with either sentinel and proves nothing -
     which is what the first version of this case did. */
  const appSrc=fs.readFileSync(path.join(ROOT,"js/app.js"),"utf8");
  const at=appSrc.indexOf("installErrorCapture(window);");
  if(at<0) add("the injection point exists in js/app.js",false,"installErrorCapture not found");
  const broken=appSrc.slice(0,at)
    +'throw new Error("HARNESS: thrown after the seam, before the button");\n'
    +appSrc.slice(at);
  const r=await session(null,null,null,{"/js/app.js":broken});
  add("a throw after the debug seam still counts as not booted",!r.booted,
      {booted:r.booted,warned:r.warned});
  add("...so the notice fires",r.footErr&&/met du temps|taking a long time/.test(r.foot),
      r.foot.slice(0,120));
  add("...and the footer button works",r.handler&&!!r.copied,
      (r.copied||"(nothing copied)").slice(0,120));
}

/* ---------- the page boots, but a RESOURCE beside it did not -----------
 * The Excel library and the two stylesheets load before any module. The
 * inline script used to sit below them, so a 404 on vendor/xlsx.bundle.js -
 * which index.html's own comment calls "in the critical path of every export
 * and of reading every CRISPOR file" - produced a problem report that said
 * there had been no errors. The failure is invisible at run time too:
 * js/app.js catches the export throw and only says "download blocked".
 * So the reader gets a blocked export, an unstyled page, and a report
 * claiming nothing went wrong. */
for(const [file,what] of [["/vendor/xlsx.bundle.js","the Excel library"],
                          ["/css/app.css","the stylesheet"]]){
  const r=await session(file,null,null);
  add(`a 404 on ${what} does not stop the page booting`,r.booted,
      {booted:r.booted,file});
  /* The page says so itself now. It used to take pressing a button nobody
     presses on a page that looks fine - and before that, the report claimed
     there had been no errors at all. */
  add(`...and the page names the file that failed, without being asked`,
      r.footErr&&r.foot.includes(file.split("/").pop()),
      r.foot.slice(0,200)||"(nothing said)");
}

/* ---------- a page that is merely SLOW ---------- */
{
  const late=await session(null,"/js/app.js",null);
  add("a page whose entry module arrives late still boots",late.booted,late);
  add("...the notice did fire while it was still arriving",late.warned,late);
  /* And is taken back. A banner that was true at 15 s and false at 20 is
     worse than none, on the one page with no server to correct it. */
  add("...and is taken back once the modules arrive",
      !late.footErr&&!/met du temps|taking a long time/.test(late.foot),
      {foot:late.foot.slice(0,120),footErr:late.footErr});
  add("...with the citation block put back",!late.citeHidden,late);
}

console.log(`\n[${ENGINE}] ${p}/${n} passed`);
process.exit(p===n?0:1);
