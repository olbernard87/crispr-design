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
  const push=(kind,msg,where)=>{
    const line=`${kind}: ${String(msg||"").slice(0,300)}`+(where?`  @ ${where}`:"");
    if(errs[errs.length-1]!==line) errs.push(line);
    while(errs.length>MAX) errs.shift();
  };
  host.addEventListener("error",e=>push("error",
    e.message||(e.error&&e.error.message),
    e.filename?`${String(e.filename).split("/").pop()}:${e.lineno}`:""));
  host.addEventListener("unhandledrejection",e=>push("promise",
    (e.reason&&(e.reason.message||e.reason))||"rejected",""));
}

/** For the suite: the buffer, and a way to empty it between cases. */
export const capturedErrors=()=>errs.slice();
export function resetErrorCapture(){ errs.length=0; }

const pad=(k,fr)=>((fr?k.fr:k.en)+"                  ").slice(0,18);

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
  const tab=typeof document!=="undefined"
    &&document.querySelector('.tabs button[aria-pressed="true"]');
  add("Onglet","Tab",tab?(tab.dataset.tab||tab.textContent.trim()):"");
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
