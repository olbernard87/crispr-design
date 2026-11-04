import {F} from "./i18n.js";
import {S} from "./state.js";

export const $=id=>document.getElementById(id);

export function setStep(n){for(let i=1;i<=5;i++){const e=$("s"+i);e.classList.toggle("on",i<=n);e.classList.toggle("off",i>n);}
  /* A step the user folded earlier must re-open when it becomes the live one,
     or its new content fills in behind a closed title and looks like nothing
     happened. This used to be done HERE, by hand, to keep dom.js free of UI
     imports - and the copy was incomplete: it set aria-expanded but not the
     button's title and aria-label, so a screen reader kept announcing
     "Expand" on a section that had just opened. The two copies also looked up
     the button with different selectors.
     Announced as an event instead, which is this project's own mechanism for
     ui/ acting on an intention from below (see exon:choose, crispor:parse).
     js/ui/steps.js listens and calls expandStep, so there is one
     implementation and it is the one that also fixes the labels. */
  document.dispatchEvent(new CustomEvent("step:activate",{detail:{n}}));
  /* Going back to an earlier step discards the guide chosen in step 5 and the
     steps 6-8 built on it: they describe a ranking that no longer exists. */
  if(n<5) document.dispatchEvent(new CustomEvent("validate:reset"));
}

/* A status line is the only thing on screen that tells the reader WHY
   nothing happened, and it was the only thing that never followed the
   language: say() wrote textContent and forgot. 103 call sites, 79 of which
   leave a message up, and applyLang could not redraw a single one.

   So say() REMEMBERS. Passed a function, it keeps it and re-runs it on a
   language switch; passed a plain string it keeps nothing, which is what an
   already-translated literal or a cleared line wants. One map, keyed by
   element, so a later message always replaces an earlier one.

   The function is called WITH the language, and its parameter is named fr so
   it shadows the `const fr` the call site captured. Without that, re-running
   the thunk returns the language it was written in - which is the very defect
   this is for, moved one level in. */
const SAID=new Map();
export function say(id,msg,err){
  const e=$(id); if(!e) return;
  const txt=(typeof msg==="function")?msg(S.lang==="fr"):msg;
  if(typeof msg==="function") SAID.set(id,{fn:msg,err:!!err}); else SAID.delete(id);
  e.textContent=txt||"";
  e.classList.toggle("err",!!err);
}
/* Re-run every remembered status. Called by applyLang, beside the tabs that
   redraw their results. A status whose element has gone is dropped rather
   than kept forever. */
export function relabelSay(){
  for(const [id,v] of [...SAID]){
    const e=$(id);
    if(!e){ SAID.delete(id); continue; }
    e.textContent=v.fn(S.lang==="fr")||"";
    e.classList.toggle("err",v.err);
  }
}

/* The same sentence, in both languages, at eight entry points: the Design
   flow and every tab that asks for a gene. Eight copies is eight places to
   miss when the wording changes, and preference is that a term changed
   anywhere is changed everywhere. One function, one pair of strings. It is
   a thunk, so say() re-runs it on a language switch like any other. */
/* The LOCAL day, and the local minute. toISOString() is UTC: a run at 00:30
   in Paris was stamped with the PREVIOUS day, under headers that read "day
   UCSC was read" and "exported on" - a date a reader is meant to be able to
   go back to. Nine call sites each wrote the expression out again, so each
   one carried the same defect and any fix would have had to be made nine
   times. The hours are deliberately absent from today(): a day is what the
   UCSC read can honestly claim, since the API serves the current track and
   does not report its version. */
const p2=n=>String(n).padStart(2,"0");
export const today=(d=new Date())=>
  d.getFullYear()+"-"+p2(d.getMonth()+1)+"-"+p2(d.getDate());
export const nowStamp=()=>{const d=new Date();
  return today(d)+" "+p2(d.getHours())+":"+p2(d.getMinutes());};

export const needGene=id=>say(id,(fr)=>fr?"Renseignez un g\u00e8ne.":"Enter a gene.",true);

/* One HTML escaper. There were two: js/ui/render.js escaped & " < > and
   js/tabs/primers.js escaped & < > but not the quote, so the same helper
   name meant two different guarantees and only one of them was safe to drop
   into an attribute. The strict set is the one that is always correct. */
export const esc=s=>String(s).replace(/&/g,"&amp;").replace(/"/g,"&quot;")
                             .replace(/</g,"&lt;").replace(/>/g,"&gt;");

/* The label is captured EACH TIME, unless the button is already flashing.
   dataset.orig was set once and never refreshed, so the first language a
   button was copied in became its label for the life of the page: copy in
   French, switch to English, copy again, and the button comes back reading
   "Copier le tableau". An outstanding timer could also restore a label the
   translator had just replaced. say() remembers its message as a thunk and
   re-runs it on a language switch, which is the same problem solved for
   status lines; this path is the button, and it was not. Found by an outside
   review. The guard is the flashing class rather than a flag, because that
   is the state that says "textContent is mine, not the page's", and the
   restore clears it so the next copy reads the label as it is then. */
function flash(btn,msg){
  if(!btn) return;
  if(!btn.classList.contains("ok")) btn.dataset.orig=btn.textContent;
  btn.textContent=msg;
  btn.classList.add("ok");
  clearTimeout(btn._t);
  btn._t=setTimeout(()=>{
    btn.textContent=btn.dataset.orig;
    delete btn.dataset.orig;
    btn.classList.remove("ok");
  },2200);
}

export function copy(txt,statusId,btn){
  /* A THUNK, not a string. say() remembers a function and relabels it on a
     language switch; given a string it deletes the memory instead, so every
     "copied" confirmation in this application stayed in the language of the
     click. The guard in tools/test.mjs scans say() CALL SITES, and this one
     is inside copy(), so it never looked here. */
  const win=()=>{say(statusId,(fr)=>F().copied);flash(btn,F().copiedBtn);};
  try{
    navigator.clipboard.writeText(txt).then(win,fallback);
  }catch(e){ fallback(); }
  /* execCommand signals failure by RETURNING false, not by throwing, so the
     old `try{ execCommand(); win(); }` announced a successful copy whenever it
     quietly did nothing. That path is reached precisely when the async
     clipboard write was rejected, and by then the user gesture has expired -
     which is when execCommand refuses in Firefox. The result was a UI that
     said "copied" over an empty clipboard. Trust the return value. */
  function fallback(){
    const ta=document.createElement("textarea");
    ta.value=txt; ta.style.position="fixed"; ta.style.opacity="0";
    document.body.appendChild(ta); ta.select();
    let done=false;
    try{ done=document.execCommand("copy")===true; }catch(_){ done=false; }
    ta.remove();
    if(done) win(); else say(statusId,(fr)=>F().copyFail,true);
  }
}
