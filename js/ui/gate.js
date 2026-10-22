import {$} from "../core/dom.js";
import {S} from "../core/state.js";

/* The one check that matters most is the one this site cannot run. BLAT and
   In-Silico PCR are served by a UCSC host that refuses cross-origin requests,
   so whether a pair amplifies a single place in the genome can only be
   answered by the reader, on UCSC, by hand. An export that runs the design and
   races on to write the workbook ships oligos nobody verified.
 *
 * So the export stops at the design, points at step 2, and waits. Three
 * answers, and they genuinely differ:
 *   "ok"     - checked, carry on;
 *   "skip"   - not checking now, carry on AND stop asking for the rest of this
 *              export, so the button is not just a second Validate;
 *   "cancel" - write nothing. Closing the box counts as cancel, because an
 *              export nobody approved should not arrive.
 */
const WHERE={ sanger:{out:"pOut", fr:"Primers Sanger",   en:"Sanger primers"},
              qpcr  :{out:"qOut", fr:"Amorces RT-qPCR", en:"RT-qPCR primers"} };

/* Nothing of ours to verify, nothing to ask. Under hydrolysis-probe chemistry
   the RT-qPCR tab designs no oligos: it lists the usable exon-exon junctions
   and sends the reader to a vendor catalogue, and the vendor validates its own
   assay. Asking for an In-Silico PCR there pointed at pairs that do not exist
   on that view - a stop with no way to answer it. */
function nothingToCheck(kind){
  return kind==="qpcr" && !!(S.qpcr && S.qpcr.chem==="probe");
}

export function askCheck(kind,fr){
  const w=WHERE[kind];
  if(!w||typeof document==="undefined"||nothingToCheck(kind)) return Promise.resolve("ok");
  const host=$(w.out);
  if(!host||!host.parentNode) return Promise.resolve("ok");
  host.parentNode.querySelectorAll("[data-gate]").forEach(n=>n.remove());

  const box=document.createElement("div");
  box.className="note"; box.setAttribute("role","note"); box.setAttribute("data-gate",kind);
  box.innerHTML=`<b>${fr?"Étape 2 — vérifiez la spécificité avant de continuer."
                       :"Step 2 — check specificity before continuing."}</b>
    <div style="margin-top:6px">${fr
      ? `Le site contrôle la géométrie et les Tm, pas le fait qu'une paire n'amplifie qu'un seul endroit du génome : ce contrôle ne peut pas être automatisé depuis le navigateur. Ouvrez <b>In-Silico PCR</b> depuis la paire qui vous intéresse ci-dessus, vérifiez qu'une seule bande est attendue, puis revenez ici.`
      : `The site controls geometry and Tm, not whether a pair amplifies a single place in the genome: that check cannot be automated from the browser. Open <b>In-Silico PCR</b> from whichever pair interests you above, confirm a single band is expected, then come back here.`}</div>
    <div class="row" style="margin-top:10px">
      <button type="button" class="btn" data-gateans="ok">${fr?"J'ai vérifié — continuer":"I've checked — continue"}</button>
      <button type="button" class="btn ghost" data-gateans="skip">${fr
        ?"Passer la vérification (ne plus demander pour cet export)"
        :"Skip the check (don't ask again for this export)"}</button>
      <button type="button" class="btn ghost" data-gateans="cancel">${fr?"Annuler l'export":"Cancel the export"}</button>
    </div>`;
  host.parentNode.insertBefore(box,host.nextSibling);
  if(box.scrollIntoView) box.scrollIntoView({block:"center"});

  return new Promise(resolve=>{
    let done=false;
    const answer=a=>{ if(done) return; done=true; box.remove(); resolve(a); };
    box.querySelectorAll("[data-gateans]").forEach(b=>{
      b.onclick=()=>answer(b.dataset.gateans);
    });
  });
}
