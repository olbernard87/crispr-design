/* Every tooltip is RENDERED, in both languages, in a real browser.
 *
 * Why this harness exists: tools/test.mjs reads js/core/tips.js as text, so it
 * can prove a sentence is present and cannot prove it ever reaches the screen.
 * The gap is real for a keyed entry written as a FUNCTION, evaluated at display
 * time: showTip does `(typeof v==="function")?v():v`, so a function that throws
 * takes the tooltip down, and one assigned where the caller expects a string
 * prints "[object Function]" with every text assertion still green. f.cfd and
 * f.mit became function entries when the CFD rejection threshold stopped being
 * typed and started being read from CFD_MIN, which is the edit that prompted
 * this file - but the failure mode belongs to every entry, so every entry is
 * rendered here rather than those two.
 *
 * The keys are read out of the source rather than listed, for the reason
 * tips.js gives about its own dictionary: a hand-kept list of what is in a
 * file drifts away from the file.
 *
 *   node tools/e2e-tips.mjs           (ENGINE=chromium|firefox|webkit)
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

/* The dictionary's keys, from the file. Entries sit at exactly one space of
   indent; nothing else in tips.js does. */
const SRC=fs.readFileSync("js/core/tips.js","utf8");
const KEYS=[...SRC.matchAll(/\n "([^"]+)":\{/g)].map(m=>m[1]);
add("the tooltip dictionary was found in the source",KEYS.length>40,{found:KEYS.length});
/* Which of them are written as functions - the entries this harness exists
   for. Asserted non-empty so that the day someone turns the last one back
   into a string, this file says so instead of quietly testing nothing. */
const FNKEYS=KEYS.filter(k=>{
  const i=SRC.indexOf('\n "'+k+'":{');
  const j=SRC.indexOf('\n "',i+1);
  return /\b(?:fr|en):\(\)=>/.test(SRC.slice(i,j>0?j:undefined));
});
add("...and some entries are functions, which is what this harness is for",
    FNKEYS.length>0,{functions:FNKEYS});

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
/* No network: the page must not reach UCSC to show a tooltip, and if it tried
   the harness would be measuring a timeout rather than a rendering. */
await pg.addInitScript(()=>{ window.fetch=async()=>({ok:false,status:504,json:async()=>({})}); });
/* Host-agnostic: index.html's spreadsheet library moved from cdnjs to
   jsdelivr and three harnesses pinned the old HOST, so the route stopped
   matching, the page got no XLSX at all and twelve assertions failed for a
   reason that had nothing to do with what they test. Match any OFF-SITE
   request for an xlsx bundle instead - the local server is 127.0.0.1. */
await pg.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)[^ ]*xlsx[^ ]*\.js/i,r=>r.fulfill({status:200,contentType:"text/javascript",body:"window.XLSX={};"}));
await pg.goto(`http://localhost:${PORT}/index.html`,{waitUntil:"load"});
await pg.waitForFunction(()=>!!document.querySelector("#tab-guide,[data-tab],main"),null,{timeout:10000}).catch(()=>{});

const render=async(lang)=>pg.evaluate(async({keys,lang})=>{
  const tips=await import("/js/core/tips.js");
  const st=await import("/js/core/state.js");
  st.S.lang=lang;
  const probe=document.createElement("span");
  document.body.appendChild(probe);
  const out={};
  for(const k of keys){
    probe.setAttribute("data-tipkey",k);
    try{
      tips.showTip(probe);
      out[k]={html:tips.tipEl.innerHTML,shown:tips.tipEl.hidden===false};
    }catch(e){ out[k]={err:String(e&&e.message||e)}; }
  }
  probe.remove();
  return out;
},{keys:KEYS,lang});

const R={fr:await render("fr"),en:await render("en")};

for(const lang of ["fr","en"]){
  const r=R[lang];
  const threw=KEYS.filter(k=>r[k].err);
  add(`${lang}: no tooltip throws when it is displayed`,threw.length===0,
      threw.map(k=>k+": "+r[k].err).slice(0,5));
  const blank=KEYS.filter(k=>!r[k].err&&!(r[k].html||"").trim());
  add(`${lang}: no tooltip renders empty`,blank.length===0,blank.slice(0,8));
  /* The failure a text assertion cannot see: an entry handed to innerHTML
     without being called prints its own source. */
  const raw=KEYS.filter(k=>/\[object |\(\)\s*=>|=&gt;/.test(r[k].html||""));
  add(`${lang}: no tooltip prints a function instead of calling it`,raw.length===0,raw.slice(0,8));
  const unhidden=KEYS.filter(k=>!r[k].err&&!r[k].shown);
  add(`${lang}: the tooltip element is actually revealed`,unhidden.length===0,unhidden.slice(0,8));
}

/* The two halves must differ: a dictionary entry whose en falls back to fr
   renders the French sentence to an English reader, and every text assertion
   that looks at the source still passes. Entries that are legitimately
   identical in both languages - a bare formula, a gene name - are allowed by
   measuring the proportion, not each one. */
{
  const same=KEYS.filter(k=>!R.fr[k].err&&R.fr[k].html===R.en[k].html);
  add("the English dictionary is not the French one with a few exceptions",
      same.length<=KEYS.length*0.1,{identical:same.length,of:KEYS.length,keys:same.slice(0,6)});
}

/* The edit this harness was written for, checked where it lands rather than
   in the source: the CFD threshold on screen is the constant the gate uses. */
{
  const {CFD_MIN}=await import("../js/bio/score.js").catch(()=>({}));
  const want=String(CFD_MIN);
  for(const lang of ["fr","en"]){
    const h=R[lang]["f.cfd"].html||"";
    add(`${lang}: f.cfd displays the gate's own threshold`,
        CFD_MIN!=null&&new RegExp("(?<![\\d.])"+want+"(?![\\d.])").test(h),
        {want,tail:h.slice(-90)});
  }
}

/* A tooltip that is positioned off the window is not displayed, whatever the
   prose in it says. Only x was ever clamped; y chose a side and stopped,
   which was invisible while every entry was a line or two. Measured in
   a real Chrome at 1680x949 with the new f.cfd (584 px tall): anchored
   350 px down it lost 10 px off the bottom, anchored 500 px down it lost 160
   - the "what the aggregate hides" paragraph, the reason the entry exists.
   Both sides are checked at every height, including a window shorter than
   the tooltip, where no placement fits and the box must scroll instead. */
const place=async(h)=>{
  await pg.setViewportSize({width:1280,height:h});
  return pg.evaluate(async(keys)=>{
    const tips=await import("/js/core/tips.js");
    const probe=document.createElement("span");
    probe.textContent="x";
    probe.style.cssText="position:fixed;width:20px;height:16px";
    document.body.appendChild(probe);
    const out=[];
    /* Both edges, not just the middle. With the anchor parked at x=600 in a
       1280 px window no tooltip could reach either side, so the horizontal
       assertion passed with the x clamp deleted - it was measuring nothing.
       Caught by mutation, which is the only way a tautology shows itself. */
    const XS=[2,600,innerWidth-24];
    for(const k of keys){
      probe.setAttribute("data-tipkey",k);
      for(const top of [4,120,300,480,660,840,980]){
        if(top>innerHeight-20) continue;
        probe.style.left=XS[(top/60|0)%XS.length]+"px";
        probe.style.top=top+"px";
        tips.showTip(probe);
        const t=tips.tipEl.getBoundingClientRect();
        out.push({k,top,x:Math.round(probe.getBoundingClientRect().left),
          cut:Math.round(Math.max(0,t.bottom-innerHeight)),
          above:Math.round(Math.max(0,-t.top)),
          left:Math.round(Math.max(0,-t.left)),
          right:Math.round(Math.max(0,t.right-innerWidth)),
          scrolls:tips.tipEl.scrollHeight>tips.tipEl.clientHeight+1});
      }
    }
    probe.remove(); tips.hideTip();
    return out;
  },KEYS);
};
for(const h of [949,600,320]){
  const r=await place(h);
  const off=r.filter(o=>o.cut||o.above||o.left||o.right);
  add(`a ${h} px window places every tooltip inside it`,off.length===0,
      off.slice(0,4));
  /* ...and when it cannot fit, it scrolls rather than being cut. Asserted
     only on the short window, where something MUST overflow: requiring a
     scrollbar at 949 px would pin a layout detail, not a behaviour. */
  if(h===320)
    add("...and a window too short for a tooltip makes it scroll",
        r.some(o=>o.scrolls),{scrolling:r.filter(o=>o.scrolls).length,of:r.length});
}
await pg.setViewportSize({width:1280,height:949});

/* Every Method paragraph must RENDER in French and CHANGE under English.
   The unit suite checks that both strings exist; it cannot see the page. A
   section added to index.html but left out of METHOD_IDS renders fine in
   French and silently stays French in English - which is exactly how the
   base-editing and excision sections first shipped. */
{
  await pg.click('[data-lang="fr"]');
  /* The ids are read from the PAGE, not from METHOD_IDS. Reading them from
     METHOD_IDS would make the check blind to the one failure that matters:
     a section added to index.html and never registered. */
  const ids=await pg.evaluate(()=>{
    document.querySelector('[data-tab="method"]')?.click();
    return [...document.querySelectorAll('[id^="m-"]')].map(e=>e.id);
  });
  const reg=await pg.evaluate(()=>window.__crisprDesign.METHOD_IDS||[]);
  if(!ids.length) add("Method ids are reachable for the language check",false,"none found");
  else{
    const unreg=ids.filter(i=>reg.indexOf(i)<0);
    add("every Method element in the page is registered for translation",
        unreg.length===0,unreg.slice(0,6));
    const grab=()=>pg.evaluate(xs=>{
      document.querySelector('[data-tab="method"]')?.click();
      const o={}; for(const i of xs){const e=document.getElementById(i); o[i]=e?e.textContent.trim():null;}
      return o;
    },ids);
    const fr=await grab();
    await pg.click('[data-lang="en"]');
    const en=await grab();
    const missing=ids.filter(i=>fr[i]===null);
    const empty  =ids.filter(i=>fr[i]!==null&&!fr[i]);
    /* A few headings are the same word in both languages and are registered
       with an identical English entry on purpose. Listed by id, so a NEW
       untranslated section still fails instead of being absorbed. */
    const SAME_BY_DESIGN=["m-h8"];        // "Sources"
    const stuck  =ids.filter(i=>fr[i]&&en[i]&&en[i]===fr[i]&&SAME_BY_DESIGN.indexOf(i)<0);
    add("every Method id is present in the page",missing.length===0,missing.slice(0,6));
    add("...and none renders empty",empty.length===0,empty.slice(0,6));
    add("...and every one of them changes when the language does",
        stuck.length===0,stuck.slice(0,6));
    /* The last link in the chain. The measurement feeds VALIDATION in
       js/bio/score.js, the harness exits non-zero on drift, the English
       Method interpolates those constants and the FR/EN parity holds the
       French to the English. None of that says the numbers reach the SCREEN:
       an applyLang that silently skipped m-p24 would leave the whole claim
       un-rendered and every one of those checks still green. */
    const shown=await pg.evaluate(async()=>{
      const {VALIDATION}=await import("/js/bio/score.js");
      const txt=id=>{const e=document.getElementById(id);
                     return e?e.textContent.replace(/\s+/g," "):"";};
      return {V:VALIDATION, p24:txt("m-p24"), p25:txt("m-p25"), p23:txt("m-p23")};
    });
    const has=(t,v)=>t.includes(String(v));
    add("the measured Spearman reaches the rendered Method page",
        has(shown.p24,shown.V.u6S)&&has(shown.p24,shown.V.u6Rs2),
        {u6S:shown.V.u6S,u6Rs2:shown.V.u6Rs2,text:shown.p24.slice(0,140)});
    add("...so does the count of guides it was measured on",
        /18,568/.test(shown.p23),shown.p23.slice(0,140));
    add("...and the finding that the out-of-frame term does not pay for itself",
        has(shown.p25,shown.V.oofHelps)&&has(shown.p25,shown.V.oofOf)
        &&has(shown.p25,shown.V.oofCost),
        {helps:shown.V.oofHelps,of:shown.V.oofOf,cost:shown.V.oofCost,
         text:shown.p25.slice(-220)});
    add("...and the gate G3 effect size",
        has(shown.p25,shown.V.gcWin)&&has(shown.p25,shown.V.gcSets),
        {gcWin:shown.V.gcWin,text:shown.p25.slice(0,200)});
    await pg.click('[data-lang="fr"]');
  }

  /* The two catalogues, RENDERED, in both languages. The unit suite checks
     the sources; only a browser can say the figures survive applyLang - and
     this paragraph is one of the ones applyLang rewrites wholesale, which is
     exactly where an interpolation evaluated at module load goes stale. */
  for(const lang of ["fr","en"]){
    await pg.click(`[data-lang="${lang}"]`);
    await pg.waitForTimeout(140);
    const cat=await pg.evaluate(async()=>{
      const {CATALOGUE}=await import("/js/bio/model.js");
      const t=id=>{const e=document.getElementById(id);
                   return e?e.textContent.replace(/\s+/g," "):"";};
      /* The tooltip, opened the way a reader opens it. */
      const probe=document.createElement("span");
      probe.setAttribute("data-tipkey","ex.src");
      probe.setAttribute("tabindex","0");
      document.body.appendChild(probe);
      probe.dispatchEvent(new MouseEvent("mouseenter",{bubbles:true}));
      probe.focus();
      await new Promise(r=>setTimeout(r,120));
      const box=[...document.querySelectorAll("#tip,.tip,[role=tooltip]")]
        .map(e=>e.textContent.replace(/\s+/g," ")).filter(x=>x.length>40);
      probe.remove();
      return {C:CATALOGUE, p2b:t("m-p2b"), tip:box.join(" | ")};
    });
    const C=cat.C, inP=v=>cat.p2b.includes(String(v));
    add(`${lang}: the rendered Method paragraph names both example genes`,
        inP(C.wideGene)&&inP(C.deepGene),
        {wide:C.wideGene,deep:C.deepGene,text:cat.p2b.slice(0,160)});
    add(`${lang}: ...with all four measured counts`,
        inP(C.wideGencode)&&inP(C.wideRefseq)&&inP(C.deepRefseq)&&inP(C.deepGencode),
        {want:[C.wideGencode,C.wideRefseq,C.deepRefseq,C.deepGencode],
         text:cat.p2b.slice(0,220)});
    /* The same day, in each language's own form. English keeps the ISO
       string the constant holds; French writes it the French way, because
       "mesuré le 2026-10-23" is not how a date is written after "le". Both
       are derived from the constant, so neither can drift from it. */
    const iso=String(C.on), [yy,mm,dd]=iso.split("-");
    const wanted=lang==="fr"?`${dd}/${mm}/${yy}`:iso;
    add(`${lang}: ...and the day they were read, written the ${lang} way`,
        cat.p2b.includes(wanted),{wanted,text:cat.p2b.slice(-140)});
    /* And the assembly beside it: the site serves mm39 and rn7, and a human
       count with no marker is a trap for a mouse reader. */
    add(`${lang}: ...on a named assembly`,cat.p2b.includes(String(C.genome)),
        {genome:C.genome,text:cat.p2b.slice(-140)});
    /* The claim itself: a reader must not be told one catalogue is the
       fuller one. Both directions are in the paragraph, so neither word
       belongs in it. */
    add(`${lang}: ...and never calls one catalogue the conservative one`,
        !/sous-estime|surestime|understates|overstates/.test(cat.p2b),
        cat.p2b.slice(0,220));
    if(cat.tip)
      add(`${lang}: the catalogue tooltip shows the measurement too`,
          cat.tip.includes(String(C.wideGencode))&&cat.tip.includes(String(C.deepRefseq)),
          cat.tip.slice(0,200));
  }
  await pg.click('[data-lang="fr"]');
}

add("no uncaught exception",errs.length===0,errs.slice(0,3));

/* And nothing rejected, asked of the page itself. */
{ const stranded=await pg.evaluate(()=>window.__rejFallback||[]);
  const all=rejected.concat(stranded);
  add("no promise rejected unhandled, on any document this run visited",
      all.length===0,all.slice(0,3)); }

await browser.close(); srv.close();
console.log(`\n[${ENGINE}] ${p}/${n} passed`);
process.exit(p===n?0:1);
