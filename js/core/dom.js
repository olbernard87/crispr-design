import {F} from "./i18n.js";

export const $=id=>document.getElementById(id);

export function setStep(n){for(let i=1;i<=5;i++){const e=$("s"+i);e.classList.toggle("on",i<=n);e.classList.toggle("off",i>n);}
  // A step the user folded earlier must re-open when it becomes the live one,
  // or its new content fills in behind a closed title and looks like nothing
  // happened. Done by class here to keep dom.js free of UI imports.
  const cur=$("s"+n);
  if(cur&&cur.classList.contains("collapsed")){
    cur.classList.remove("collapsed");
    const b=cur.querySelector(".step-toggle");
    if(b) b.setAttribute("aria-expanded","true");
  }}

export function say(id,msg,err){const e=$(id);e.textContent=msg||"";e.classList.toggle("err",!!err);}

function flash(btn,msg){
  if(!btn) return;
  if(btn.dataset.orig==null) btn.dataset.orig=btn.textContent;
  btn.textContent=msg;
  btn.classList.add("ok");
  clearTimeout(btn._t);
  btn._t=setTimeout(()=>{btn.textContent=btn.dataset.orig;btn.classList.remove("ok");},2200);
}

export function copy(txt,statusId,btn){
  const win=()=>{say(statusId,F().copied);flash(btn,F().copiedBtn);};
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
    if(done) win(); else say(statusId,F().copyFail,true);
  }
}
