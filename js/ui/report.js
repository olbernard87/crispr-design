/* A problem report a stranger can produce, and the author can reproduce from.
 *
 * Every defect in this repository so far was found by one person sitting in
 * front of it. The day the site is public that stops: someone hits a gene with
 * no coding transcript, a species the catalogue spells differently, a CRISPOR
 * export from a version nobody here has seen - and there is no server, so
 * nothing of it is ever known. The Contact link in the footer predates this
 * module and is the right channel; what it was missing is the content. "It
 * does not work" cannot be reproduced. This builds the rest.
 *
 * Copied to the clipboard rather than posted anywhere. The site has no server
 * and this module does not give it one: the reader sees the whole text, in
 * their own clipboard, before deciding to send it. The gene they typed is in
 * there, and on an unpublished target that is their business to weigh, not
 * this tool's to transmit.
 *
 * The errors are the part nobody can reconstruct afterwards, so they are
 * captured as they happen, in a small ring buffer installed at boot. */
import {VERSION} from "../version.js";
import {S} from "../core/state.js";
import {exonMinWords} from "./exon-floor.js";

const MAX=6;
const errs=[];

/** Installed once, at boot. A thrown error and a rejected promise are the two
 *  ways this application fails without saying anything, and both are silent
 *  by the time a reader thinks to describe what happened. */
export function installErrorCapture(w){
  const host=w||window;
  /* BOTH halves capped, and the query string dropped. split("/").pop() was
     meant to shorten a path to a basename; for a URL it keeps the query
     string and for a data: URI it keeps the entire payload - neither of
     which is a file name, and both of which end up in text the reader is
     invited to paste into an email. */
  const where_=w=>String(w||"").split("?")[0].split("#")[0].slice(0,120);
  const push=(kind,msg,where)=>{
    const line=`${kind}: ${String(msg||"").slice(0,300)}`
      +(where?`  @ ${where_(where)}`:"");
    if(errs[errs.length-1]!==line) errs.push(line);
    while(errs.length>MAX) errs.shift();
  };
  /* Drain what the inline script in <head> caught before any module existed,
     then switch it off: its listeners test __preErr and stop pushing once it
     is null, so an error is never recorded twice and that array cannot grow
     unbounded. This is the half of the buffer that catches a boot failure -
     the listeners below cannot, whatever a comment claims, because the module
     that installs them is itself part of what can fail to load. */
  const pre=host.__preErr;
  if(pre&&pre.forEach) pre.forEach(x=>push(x&&x[0],x&&x[1],x&&x[2]));
  try{ host.__preErr=null; }catch(e){}

  /* CAPTURE phase, same reason as the inline script in <head>: a file that
     fails to LOAD - a module, a stylesheet, an image - dispatches its error
     on the element, and the event reaches window only on the way down. With
     the bubble-phase listener this buffer recorded nothing at all for the one
     failure a reader cannot describe. e.target is window for a thrown
     exception and the element for a resource. */
  host.addEventListener("error",e=>{
    const t=e&&e.target;
    if(t&&t!==host&&(t.src||t.href))
      return push("load failed","a file did not load",String(t.src||t.href));
    push("error",e.message||(e.error&&e.error.message),
         e.filename?`${String(e.filename).split("/").pop()}:${e.lineno}`:"");
  },true);
  host.addEventListener("unhandledrejection",e=>push("promise",
    (e.reason&&(e.reason.message||e.reason))||"rejected",""));
}

/** For the suite: the buffer, and a way to empty it between cases. */
export const capturedErrors=()=>errs.slice();
export function resetErrorCapture(){ errs.length=0; }

const pad=(k,fr)=>((fr?k.fr:k.en)+"                  ").slice(0,18);

/* Every field above describes the Design flow. A reader whose RT-qPCR run
   misbehaved filed a report that did not mention RT-qPCR at all - the tab was
   named (when the selector worked) and nothing else. Each tab parks its
   result on its own key of S; this lists the ones holding something, with the
   gene each was run on, and takes every label from the tab's own button so
   the line follows the interface language with no second dictionary entry to
   keep in step. The active tab is left out: it already has its own field. */
const OTHER=[["rev","guide"],["revSpec","guide"],["primers","primers"],
             ["exc","excision"],["base","base"],["prime","prime"],
             ["qpcr","qpcr"],["qpcrRun","qpcr"],["verify","qpcr"]];
function otherTabs(active,fr){
  if(typeof document==="undefined") return "";
  const seen=[],out=[];
  OTHER.forEach(([key,tab])=>{
    const v=S[key];
    if(!v||tab===active||seen.indexOf(tab)>=0) return;
    seen.push(tab);
    const b=document.querySelector(`[role="tab"][data-tab="${tab}"]`);
    const lab=(b&&b.textContent.trim())||tab;
    const gene=(v&&typeof v==="object"&&v.gene)||"";
    out.push(lab+(gene?` (${gene})`:""));
  });
  return out.join(" \u00b7 ");
}

/** The report, as plain text. Fields the session never set are LEFT OUT
 *  rather than printed empty: a report full of blanks reads as a broken tool
 *  and buries the two lines that matter. */
export function buildReport(fr){
  const L=[];
  const add=(labFr,labEn,v)=>{ if(v==null||v==="") return;
    L.push(pad({fr:labFr,en:labEn},fr)+": "+v); };
  const ver=(VERSION.version!=="0.0.0"?"v"+VERSION.version+" ":"")
            +"build "+VERSION.build+" ("+VERSION.date+")";
  L.push(fr?"crispr-design - rapport de problème":"crispr-design - problem report");
  L.push("");
  add("Version","Version",ver);
  add("Navigateur","Browser",typeof navigator!=="undefined"?navigator.userAgent:"");
  add("Langue","Language",S.lang);
  /* aria-SELECTED. The tabs are role="tab" and carry aria-selected;
     aria-pressed exists in this page on the two language buttons and nowhere
     else, so '.tabs button[aria-pressed="true"]' matched nothing and this
     field was silently absent from every report ever produced. A selector
     that finds nothing fails exactly like a field the session never set,
     which is why add() skipping it hid the defect. */
  const tab=typeof document!=="undefined"
    &&document.querySelector('[role="tab"][aria-selected="true"]');
  const active=tab?(tab.dataset.tab||""):"";
  add("Onglet","Tab",tab?(tab.textContent.trim()||active):"");
  if(S.cfg) add("Cible","Target",[S.cfg.gene,S.cfg.species,S.src||S.cfg.annot,
                                  S.cfg.nuc,S.cfg.deliv].filter(Boolean).join(" · "));
  if(S.exon) add("Exon","Exon",`${S.exon.n}`+((S.ref&&S.ref.name)?` · ${S.ref.name}`:"")
                               +(S.fetched?` · UCSC ${S.fetched}`:""));
  add("Seuil exonique","Exonic floor",S.offt?exonMinWords(fr):"");
  if(S.guides&&S.guides.length)
    add("Guides","Guides",`${S.guides.length} `+(fr?"trouvés":"found")
        +(S.final&&S.final.length?`, ${S.final.filter(g=>g.finalRank).length} `
          +(fr?"classés":"ranked"):""));
  add("Fichiers CRISPOR","CRISPOR files",
      [S.fileGuides,S.fileOfft].filter(Boolean).join(", "));
  add("Autres onglets","Other tabs",otherTabs(active,fr));
  L.push("");
  L.push(fr?"Erreurs observées :":"Errors seen:");
  if(errs.length) errs.forEach(e=>L.push("  "+e));
  else L.push(fr?"  aucune" : "  none");
  L.push("");
  L.push(fr?"Ce que j'attendais :":"What I expected:");
  L.push("");
  L.push(fr?"Ce qui s'est passé :":"What happened instead:");
  L.push("");
  return L.join("\n");
}
