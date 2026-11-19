/* The page notices it is running code the server has since replaced.
 *
 * The footer stamp says WHICH build is running. It cannot say whether that
 * build is still the current one, and no cache header can either: a tab left
 * open re-fetches nothing on its own. That is not a hypothetical - on
 * 2026-11-19 a sentence corrected and shipped was read back off a tab loaded
 * before the correction, and nothing on the screen could tell the two apart.
 *
 * What is asserted here is the whole contract, including the half that says
 * nothing:
 *   - builds agree            -> no bar, and the element is really not drawn
 *   - builds differ           -> a bar, in the reader's language
 *   - the check cannot run    -> no bar, no console noise
 *   - the body makes no sense -> no bar
 *   - a tab returning to the foreground asks again
 *   - the button actually reloads
 * The silent cases are the point. A page that announces "you are out of date"
 * because an institutional network blocked one request is the same class of
 * lie as an empty warning column that reads as "checked, clean".
 *
 * Run:  node tools/e2e-stale.mjs        (ENGINE=chromium|firefox|webkit)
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
const MIME={".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".woff2":"font/woff2"};

/* What the server answers for js/version.js. Everything else is served as it
   is on disk, so the page under test is the real page. */
let MODE="same";
const REAL=fs.readFileSync(path.join(ROOT,"js/version.js"),"utf8");
const OTHER=REAL.replace(/build:"[0-9a-f]+"/,'build:"0000000000"');

const srv=http.createServer((req,res)=>{
  let f=decodeURIComponent(req.url.split("?")[0]); if(f==="/")f="/index.html";
  /* Only the check's own request is answered differently. The module import
     that gives the page its VERSION carries no query and must be the real
     file: serving the altered build to BOTH made the two agree again, and the
     harness sat waiting for a bar that was right not to appear. */
  if(f==="/js/version.js"&&/[?&]fresh=/.test(req.url)&&MODE!=="same"){
    if(MODE==="fail"){ res.writeHead(503); return res.end("no"); }
    const body=MODE==="junk"?"this is not a module":OTHER;
    res.writeHead(200,{"content-type":"text/javascript"});
    return res.end(body);
  }
  const p=path.join(ROOT,f);
  if(!p.startsWith(ROOT)||!fs.existsSync(p)){ res.writeHead(404); return res.end(); }
  res.writeHead(200,{"content-type":MIME[path.extname(p)]||"application/octet-stream"});
  res.end(fs.readFileSync(p));
});
await new Promise(r=>srv.listen(0,r));
const PORT=srv.address().port;

let n=0,p=0;
const add=(name,c,extra="")=>{n++;console.log(`${c?"PASS":"FAIL"} [${ENGINE}] ${name}`+(c?"":"  "+JSON.stringify(extra)));if(c)p++;};

const browser=await pw[ENGINE].launch();
const pg=await browser.newPage();
const errs=[]; pg.on("pageerror",e=>errs.push(String(e)));
const noise=[]; pg.on("console",m=>{ if(m.type()==="error") noise.push(m.text()); });

const load=async()=>{
  await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});
  await pg.waitForTimeout(250);
};
/* Drawn, not merely "not hidden": display:flex overrides the browser's own
   rule for the hidden attribute, and a bar that reappears that way would look
   exactly like this assertion passing. */
const barState=()=>pg.evaluate(()=>{
  const b=document.getElementById("stale-bar");
  if(!b) return {missing:true};
  return {hidden:b.hidden, display:getComputedStyle(b).display,
          drawn:!!b.offsetParent||getComputedStyle(b).position==="fixed"&&getComputedStyle(b).display!=="none",
          text:(document.getElementById("stale-msg")||{}).textContent||"",
          btn:(document.getElementById("stale-go")||{}).textContent||""};
});

/* ---- 1. the builds agree ---- */
MODE="same"; await load();
let b=await barState();
add("the bar is in the page at all",!b.missing,b);
add("...and stays out of sight when the server holds the same build",
    b.hidden===true&&b.display==="none"&&b.drawn===false,b);

/* ---- 2. the server has moved on ---- */
MODE="new";
await pg.evaluate(()=>{window.__crisprDesign.FRESH.minMs=0;});
await pg.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
await pg.waitForTimeout(400);
b=await barState();
add("a tab coming back to the foreground asks again, and is told",
    b.hidden===false&&b.display!=="none",b);
add("...and says so in French",/nouvelle version/i.test(b.text)&&/Recharger/.test(b.btn),b);

/* ---- 3. it is translated like everything else ---- */
await pg.click('[data-lang="en"]'); await pg.waitForTimeout(200);
const en=await barState();
add("...and in English after a language switch",
    /newer version/i.test(en.text)&&/Reload/.test(en.btn)&&en.text!==b.text,[b.text,en.text]);
add("...and the switch does not put it away again",en.hidden===false,en);

/* ---- 4. the check cannot run ---- */
MODE="fail"; await load();
b=await barState();
add("a check the network refuses says nothing at all",
    b.hidden===true&&b.display==="none",b);
/* The browser logs its own line for a request that 503s, and no page can
   suppress that - it comes from the network stack, not from here. What is
   pinned is that OUR code adds nothing to it and that nothing throws: a
   failed freshness check must cost the reader a silent no-op, not a stack
   trace in a console a colleague is looking at. */
const ours=noise.filter(t=>!/Failed to load resource/i.test(t));
add("...and reports nothing of its own to the console",
    errs.length===0&&ours.length===0,[errs,ours,noise]);

/* ---- 5. a body that is not a stamp ---- */
MODE="junk"; await load();
b=await barState();
add("a reply that carries no build says nothing either",
    b.hidden===true&&b.display==="none",b);

/* ---- 6. on load, and the button ---- */
MODE="new"; await load();
b=await barState();
add("a page loaded against a newer build is told at once, without waiting",
    b.hidden===false,b);
await pg.evaluate(()=>{window.__staleMark=1;});
await pg.click("#stale-go");
await pg.waitForLoadState("networkidle"); await pg.waitForTimeout(250);
const gone=await pg.evaluate(()=>typeof window.__staleMark==="undefined");
add("...and the button really reloads the document",gone,gone);

add("no uncaught exception anywhere in the run",errs.length===0,errs);

console.log(`\n[${ENGINE}] ${p}/${n} passed`);
await browser.close(); srv.close();
process.exit(p===n?0:1);
