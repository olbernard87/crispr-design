import {S} from "../core/state.js";

/* A quiet ask, shown once, after the user has actually got something.
 *
 * Shown after a SUCCESSFUL download rather than sitting on the page: before
 * the file exists the tool has not helped yet, and a permanent banner is
 * something people learn to look past. Once per page load, dismissible, and
 * never on a download that failed - asking for money right after something
 * broke is the worst possible moment.
 *
 * It is a DIALOG, not a paragraph inserted into the page. Olivier: "instead of
 * a text in the page, display after export a box with the support message
 * (fr or en) and the link to the donate page." Inserted in the flow it read as
 * one more block of prose among the results, below the fold on a short window,
 * and it pushed everything under it down at the exact moment the reader was
 * looking at what they had just exported. A dialog appears over the page,
 * takes one glance to dismiss, and leaves the layout alone.
 *
 * It links to the Dons tab instead of restating the terms, so the "not yet
 * active" notice lives in exactly one place and comes out in one edit when
 * GitHub Sponsors onboarding completes.
 */
let shown=false;
let dlg=null;          // the open dialog, while it is open

const TXT={
  fr:{title:"Ce fichier vous a servi ?",
      body:"Le site est gratuit, sans compte, sans publicité et sans serveur : tout tourne dans votre navigateur. Il n'y a donc rien à vendre et aucune donnée à revendre. S'il vous fait gagner une semaine de manip, vous pouvez soutenir son entretien — sinon, utilisez-le librement, c'est fait pour ça.",
      go:"Voir comment soutenir", no:"Non merci", close:"Fermer"},
  en:{title:"Did this file help?",
      body:"The site is free, with no account, no ads and no server: everything runs in your browser. So there is nothing to sell and no data to resell. If it saves you a week at the bench you can support its upkeep — otherwise use it freely, that is what it is for.",
      go:"How to support it", no:"No thanks", close:"Dismiss"}
};

function paint(){
  if(!dlg) return;
  const t=TXT[S.lang==="fr"?"fr":"en"];
  dlg.innerHTML=`
    <button type="button" class="thanks-x" aria-label="${t.close}">×</button>
    <b>${t.title}</b>
    <p>${t.body}</p>
    <div class="row">
      <button type="button" class="btn thanks-go">${t.go}</button>
      <button type="button" class="btn ghost thanks-no">${t.no}</button>
    </div>`;
  const close=()=>{ try{ dlg.close(); }catch(e){} if(dlg&&dlg.parentNode) dlg.remove(); dlg=null; };
  dlg.querySelector(".thanks-x").onclick=close;
  dlg.querySelector(".thanks-no").onclick=close;
  dlg.querySelector(".thanks-go").onclick=()=>{
    const tab=document.querySelector('[data-tab="donate"]');
    close();
    if(tab){ tab.click(); const v=document.getElementById("viewDonate");
             if(v&&v.scrollIntoView) v.scrollIntoView({block:"start"}); }
  };
}

/** Call after a download succeeds. `anchor` is no longer used - the box is a
 *  dialog over the page rather than a block inserted next to a button - but
 *  the parameter is kept so the four call sites stay as they are. */
export function thanks(anchor){                                   // eslint-disable-line no-unused-vars
  if(shown||typeof document==="undefined") return;
  shown=true;
  dlg=document.createElement("dialog");
  dlg.className="thanksdlg";
  dlg.id="thanksDlg";
  document.body.appendChild(dlg);
  paint();
  /* showModal when the browser has it, which every current one does; the
     fallback keeps the box usable rather than invisible on an old build. */
  if(typeof dlg.showModal==="function") dlg.showModal(); else dlg.setAttribute("open","");
  /* Esc closes a modal dialog by itself, but the element stays in the DOM and
     would be repainted by a later language switch. */
  dlg.addEventListener("close",()=>{ if(dlg&&dlg.parentNode) dlg.remove(); dlg=null; });
}

/** Re-translate the box if it is open when the language changes.
 *  Olivier exported in French, switched to English, and the box stayed French
 *  while everything around it changed - the same defect the status lines are
 *  already guarded against ("no status message is frozen in the language it
 *  was written in"). Reading S.lang at paint time rather than at open time is
 *  what makes that impossible here too. */
export function relabelThanks(){ paint(); }

/** Test seam: lets the harness re-arm the once-per-load guard. */
export function resetThanks(){ shown=false; if(dlg&&dlg.parentNode) dlg.remove(); dlg=null; }
