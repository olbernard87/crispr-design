import {S} from "../core/state.js";

/* A quiet ask, shown once, after the user has actually got something.
 *
 * Placed after a SUCCESSFUL download rather than on the page: before the file
 * exists the tool has not helped yet, and a permanent banner is something
 * people learn to look past. Once per page load, dismissible, and never on a
 * download that failed - asking for money right after something broke is the
 * worst possible moment.
 *
 * It links to the Dons tab instead of restating the terms, so the "not yet
 * active" notice lives in exactly one place and comes out in one edit when
 * GitHub Sponsors onboarding completes.
 */
let shown=false;

/** Call after a download succeeds. `anchor` is the element to insert after. */
export function thanks(anchor){
  if(shown||!anchor||!anchor.parentNode) return;
  shown=true;
  const fr=S.lang==="fr";
  const box=document.createElement("div");
  box.className="note thanks";
  box.setAttribute("role","note");
  box.innerHTML=`
    <button type="button" class="thanks-x" aria-label="${fr?"Fermer":"Dismiss"}">×</button>
    <b>${fr?"Ce fichier vous a servi ?":"Did this file help?"}</b>
    ${fr
      ? `Le site est gratuit, sans compte, sans publicité et sans serveur : tout tourne dans votre navigateur. Il n'y a donc rien à vendre et aucune donnée à revendre. S'il vous fait gagner une semaine de manip, vous pouvez soutenir son entretien — sinon, utilisez-le librement, c'est fait pour ça.`
      : `The site is free, with no account, no ads and no server: everything runs in your browser. So there is nothing to sell and no data to resell. If it saves you a week at the bench you can support its upkeep — otherwise use it freely, that is what it is for.`}
    <div class="row" style="margin-top:10px">
      <button type="button" class="btn ghost thanks-go">${fr?"Voir comment soutenir":"How to support it"}</button>
      <button type="button" class="btn ghost thanks-no">${fr?"Non merci":"No thanks"}</button>
    </div>`;
  const close=()=>box.remove();
  box.querySelector(".thanks-x").onclick=close;
  box.querySelector(".thanks-no").onclick=close;
  box.querySelector(".thanks-go").onclick=()=>{
    const t=document.querySelector('[data-tab="donate"]');
    if(t){ t.click(); const v=document.getElementById("viewDonate"); if(v) v.scrollIntoView({block:"start"}); }
    close();
  };
  anchor.parentNode.insertBefore(box,anchor.nextSibling);
  box.scrollIntoView({block:"nearest",behavior:"smooth"});
}

/** Test seam: lets the harness re-arm the once-per-load guard. */
export function resetThanks(){ shown=false; }
