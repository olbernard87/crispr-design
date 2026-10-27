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
    <!-- "One band" alone sends the reader to the wrong verdict, and did: on the
         TRANSCRIPT target In-Silico PCR prints one line per isoform of the
         same gene, so a specific RT-qPCR pair returns a dozen lines - which
         reads as a dozen bands to anyone who has not been told otherwise. One
         gel band, several isoform lines. What disqualifies a pair is another
         GENE in the list, or a second product on the genome; and for a primer
         that spans a junction the genome is EXPECTED to give nothing at all,
         which also is not a failure. The two targets are therefore spelled
         out separately.
         The genome half gained a second trap the day a reader hit it: all
         three pairs offered for one gene returned TWO products, and both were
         the same amplicon - one on the main chromosome, one on an _alt
         contig, an alternative haplotype of the same region. Nothing was
         wrong with the primers, but "expect a single product" says they
         were. -->
    <div style="margin-top:6px">${fr
      ? `Le site contrôle la géométrie et les Tm, pas le fait qu'une paire n'amplifie qu'un seul endroit : ce contrôle ne peut pas être automatisé depuis le navigateur. Ouvrez <b>In-Silico PCR</b> depuis la paire qui vous intéresse ci-dessus, puis lisez le résultat ainsi.<br>
         <b>Sur les transcrits</b> — plusieurs lignes sont normales : il y en a une par isoforme du gène, et toutes donnent la même bande sur un gel. Ce qui disqualifie une paire, c'est le nom d'un <i>autre gène</i> dans la liste, ou une taille qui ne correspond pas à l'amplicon annoncé.<br>
         <b>Sur le génome</b> — attendez un seul produit à la taille annoncée, <b>sur les chromosomes principaux</b>. Un second produit identique sur un contig dont le nom finit par <code>_alt</code> ou <code>_fix</code> n'est pas un second site : hg38 représente certaines régions deux fois, en haplotypes alternatifs, et c'est la même séquence — donc une seule bande sur un gel. Pour une amorce à cheval sur une jonction, l'absence de tout produit est le résultat recherché, pas un échec.`
      : `The site controls geometry and Tm, not whether a pair amplifies a single place: that check cannot be automated from the browser. Open <b>In-Silico PCR</b> from whichever pair interests you above, then read the result like this.<br>
         <b>Against transcripts</b> — several lines are normal: there is one per isoform of the gene, and they all give the same band on a gel. What disqualifies a pair is <i>another gene</i>'s name in the list, or a size that does not match the amplicon stated above.<br>
         <b>Against the genome</b> — expect a single product at the stated size, <b>on the main chromosomes</b>. A second, identical product on a contig whose name ends in <code>_alt</code> or <code>_fix</code> is not a second site: hg38 represents some regions twice, as alternative haplotypes, and it is the same sequence — one band on a gel. For a primer that spans a junction, no product at all is the intended result, not a failure.`}</div>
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
