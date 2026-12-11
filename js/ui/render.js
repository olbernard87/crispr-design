/* ui/render.js — turns state into DOM. Nothing here reaches upward.
   The render layer must not call flow or io directly: that was the one real
   architectural cycle in the original single file (renderExons called
   chooseExon, which called renderExons back). Instead this module announces
   intent as DOM events and app.js, which sits above everything, decides what
   runs. Outbound interface:
       exon:choose    {n}                            exon picked in the table
       crispor:parse                                 parse the pasted table
       crispor:file   {file, kind:"guides"|"offtargets"}
*/
const emit=(name,detail)=>document.dispatchEvent(new CustomEvent(name,{detail}));

import {EXON_PAD, PRIOR_ASM, bestExon, refHowLabel} from "../bio/model.js";
import {GC_COMFORT, GC_SEVERE, NUC, T_RUN_FAIL, T_RUN_WARN, crisporUrl} from "../bio/nucleases.js";
import {appliesTo, forecastScanned} from "../bio/forecast.js";
import {$, copy, esc, say} from "../core/dom.js";
import {F, L, coord, exonWords, sE, sF} from "../core/i18n.js";
import {S, ioInvalidate} from "../core/state.js";
import {SEED_NT, chips as ctxChips} from "../data/variants.js";
import {renderMap} from "./map.js";
import {SORT, sortHint, sortRows, th} from "./sort.js";
import {CFD_MIN, setAside, TIER_NOISE, tierTie} from "../bio/score.js";
import {dropZone, showClear, wireClear, wireDrop} from "./dropzone.js";
import {exonFloorField, exonMinWords, wireExonFloor} from "./exon-floor.js";

export function renderGateTable(){
  const fr=S.lang==="fr";
  const rows=[
    ["G1", fr?`Spécificité CFD (<i>Cutting Frequency Determination</i>) ≥ ${CFD_MIN} et zéro off-target à 0, 1 ou 2 mismatches`:`CFD (<i>Cutting Frequency Determination</i>) specificity ≥ ${CFD_MIN} and zero off-target at 0, 1 or 2 mismatches`, fr?"CRISPOR, fichiers Guides + Off-targets":"CRISPOR, Guides + Off-targets files"],
    /* The floor is named here because it decides what this row REPORTS, and
       because the row is drawn whether or not the control below is on screen:
       the policy must be readable before the Off-targets file is loaded. */
    ["G1b", fr?`Off-targets exoniques, toutes distances : signalés (${exonMinWords(true)}), départagés par leur CFD, pas éliminatoires`:`Exonic off-targets, any mismatch distance: flagged (${exonMinWords(false)}), ordered by their CFD, not disqualifying`, fr?"CRISPOR, fichier Off-targets":"CRISPOR, Off-targets file"],
    /* What the code DOES, not what the row used to promise. Only a run of
       T_RUN_FAIL under U6 eliminates; a shorter run warns, and neither does
       anything at all under RNP - which is the default delivery here. GC
       never eliminates: js/bio/nucleases.js says so in its own comment, the
       r.gc tooltip says so, and this row said the opposite by sitting in a
       column headed "Gate" with no qualifier. */
    ["G2", fr?`Sous U6 : ${T_RUN_FAIL} T de suite dans le spacer éliminent (terminateur Pol-III) ; ${T_RUN_WARN} ou ${T_RUN_FAIL-1} sont signalés. Sans effet en RNP.`
             :`Under U6: a run of ${T_RUN_FAIL} T in the spacer disqualifies (Pol-III terminator); ${T_RUN_WARN} or ${T_RUN_FAIL-1} are flagged. No effect for RNP.`, fr?"ce site":"this site"],
    ["G3", fr?`GC entre ${GC_COMFORT[0]} % et ${GC_COMFORT[1]} % : signalé hors bande, pas éliminatoire`:`GC between ${GC_COMFORT[0]}% and ${GC_COMFORT[1]}%: flagged outside the band, not disqualifying`, fr?"ce site":"this site"],
    /* G4, G5 and G6 disqualify nothing either. Checked against the code, not
       against this table: gateFail is only ever "G1" (js/io/crispor.js), the
       only push into the failure list is the T-run under U6
       (js/bio/nucleases.js), the SNP columns render chips and nothing else,
       and the U6 5' rule sets needG - an ordering instruction. G5 is about
       the EXON, not the guide: an excluded exon scores 0.00 in the exon table
       and is not recommended, but a reader who targets it still gets guides. */
    ["G4", fr?`Pas de SNP commun dans le PAM ni les ${SEED_NT} nt de la graine\u00a0: signal\u00e9, pas \u00e9liminatoire`:`No common SNP in the PAM or the ${SEED_NT} nt seed: flagged, not disqualifying`, "CRISPOR"],
    ["G5", fr?"Coupure dans un exon codant constitutif, hors dernier exon et zone NMD\u00a0: crit\u00e8re de l'exon, pas du guide \u2014 un exon exclu est not\u00e9 0,00 et non recommand\u00e9, mais reste ciblable":"Cut in a constitutive coding exon, outside the last exon and NMD zone: a criterion on the exon, not the guide \u2014 an excluded exon scores 0.00 and is not recommended, but can still be targeted", fr?"ce site":"this site"],
    ["G6", fr?"Si U6\u00a0: première base = G, sinon ajouter un G en 5′\u00a0: consigne de commande, pas un rejet":"If U6: first base = G, otherwise prepend a G: an ordering instruction, not a rejection", fr?"ce site":"this site"]
  ];
  $("gateTable").innerHTML="<thead><tr><th>"+(fr?"Critère":"Gate")+"</th><th>"+(fr?"Condition":"Criterion")+"</th><th>"+(fr?"Calculé par":"Computed by")+"</th></tr></thead><tbody>"+
    rows.map(r=>`<tr><td class="seq">${r[0]}</td><td style="white-space:normal">${r[1]}</td><td>${r[2]}</td></tr>`).join("")+"</tbody>";
}

export function renderExons(){
  const fr=S.lang==="fr";
  const t=S.ref;
  /* No reference transcript means there is no exon table to draw, and the
     next line reads t.name. Called from a cleared state - which is now what
     a new gene search starts from, so that a failed lookup cannot leave the
     previous gene's exons on screen - this threw a TypeError before the
     search had begun. It went unseen because the throw happens inside an
     async handler: an unhandled rejection is not a "pageerror", so every
     harness watching for one saw a clean run.
     Same shape as the renderCrispor guard: draw nothing, rather than draw
     something belonging to a gene the reader has moved on from. */
  if(!t||!S.exons||!S.exons.length){
    const i=$("txInfo"); if(i) i.innerHTML="";
    const w=$("exonWell"); if(w) w.innerHTML="";
    return;
  }
  $("txInfo").innerHTML=[
    // Say which rule chose this transcript: it is what every exon number and
    // every c. coordinate on the site is relative to, and "longest CDS" is a
    // fallback the user should see rather than a decision made for them.
    `${fr?"Référence":"Reference"} <b>${t.name}</b> ${
      S.refHow==="longest"
        ? `<span class="chip c-warn" data-tipkey="ex.how" tabindex="0">${refHowLabel(S.refHow,fr)}</span>`
        : `<span class="chip c-pass">${refHowLabel(S.refHow,fr)}</span>`}`,
    `${fr?"Brin":"Strand"} <b>${t.strand}</b>`,
    `<b>${t.chrom}:${coord(t.txStart+1)}–${coord(t.txEnd)}</b>`,
    /* The catalogue, and - when it is not the one the reader picked - a chip
       saying so. The status line above says it too, but that line is rewritten
       by the next step; this one stays on screen for as long as the gene does,
       which is how long the mismatch between the Annotation menu and the
       numbers below it lasts. */
    `<span data-tipkey="ex.src" tabindex="0">${fr?"Transcrits codants":"Coding transcripts"}</span> <b>${S.tx.length}</b> · ${S.src||"—"}${
      S.srcAsked?` <span class="chip c-warn" data-tipkey="ex.fell" tabindex="0">${fr?`${S.srcAsked} vide ici`:`${S.srcAsked} empty here`}</span>`:""}`
  ].map(x=>`<div>${x}</div>`).join("");

  const head=fr
    ?["Exon","Transcrits","Longueur","Codant","% CDS","≢ 3","NMD","Domaines","Score"]
    :["Exon","Transcripts","Length","Coding","% CDS","≢ 3","NMD","Domains","Score"];
  const D=S.dom||{};
  const abbr=f=>{
    /* UniProt feature abbreviations. These were French in BOTH languages, so an
       English reader saw "site actif, liaison" in the Domains column - and
       those features usually carry no description, so the fallback fires. */
    const ABBR={Domain:["dom","dom"],Repeat:["rep","rep"],Motif:["motif","motif"],
      "Active site":["site actif","active site"],"Binding site":["liaison","binding"],
      Transmembrane:["TM","TM"],"Zinc finger":["Zn","Zn"],"Coiled coil":["coil","coil"],
      "DNA binding":["ADN","DNA"]};
    const t=(ABBR[f.type]||[f.type,f.type])[fr?0:1];
    return (f.desc?f.desc.replace(/\s*\d+$/,""):t).slice(0,14);
  };
  const body=sortRows("exon",S.exons).map(e=>{
    const isSel=S.exon&&S.exon.n===e.n, isReco=S.reco===e.n;
    const sel=(isSel?"sel ":"")+(isReco?"reco ":"")+(!isSel&&e.score===0?"dead":"");
    const nmd=e.nmdRisk?`<span class="chip c-fail">${fr?"risque":"risk"}</span>`:`<span class="chip c-pass">ok</span>`;
    const m3=e.mod3?`<span class="chip c-pass">${fr?"oui":"yes"}</span>`:`<span class="chip c-warn">${fr?"non":"no"}</span>`;
    return `<tr class="${sel}" data-exon="${e.n}" style="cursor:pointer">
      <td class="seq"><button type="button" class="exbtn" data-exon="${e.n}" aria-pressed="${isSel?"true":"false"}"
        aria-label="${fr?`Cibler l'exon ${e.n}`:`Target exon ${e.n}`}">${e.n}${e.isLast?" ⌁":""}</button>${isReco?`<span class="star" data-tipkey="ex.reco" tabindex="0">★</span>`:""}</td>
      <td class="num-c">${e.nTx}/${e.nTot}</td>
      <td class="num-c">${e.len}</td>
      <td class="num-c">${e.cl}</td>
      <td class="num-c">${(100*e.pos).toFixed(0)}%</td>
      <td>${m3}</td><td>${nmd}</td>
      <td>${!D.ok?'<span class="chip c-mut">—</span>'
            :e.cl<=0?''
            :e.dom.length?`<span class="chip c-pass">${[...new Set(e.dom.map(abbr))].slice(0,2).join(", ")}${e.dom.length>2?" +"+(e.dom.length-2):""}</span>`
            :e.afterAll?`<span class="chip c-warn">${fr?"après tout":"past all"}</span>`
            :`<span class="chip c-mut">${fr?"aucun":"none"}</span>`}</td>
      <td class="num-c">${e.score.toFixed(2)}${D.ok&&e.afterAll&&e.base>0?`<span class="star" title="×0.6">↓</span>`:""}</td></tr>`;
  }).join("");
  const hk=["ex.n","ex.tx","ex.len","ex.cds","ex.pct","ex.mod3","ex.nmd","ex.dom","ex.score"];
  const domNote=!D.ok
    ? `<div class="note warn" style="margin-top:12px"><b>${fr?"Domaines protéiques non appliqués.":"Protein domains not applied."}</b> ${
        D.reason==="length"
          ? (fr?`L'entrée UniProt fait ${D.got} acides aminés, le transcrit de référence en prédit ${D.expected}. Les coordonnées porteraient sur une autre isoforme et chaque attribution d'exon serait fausse, donc rien n'est affiché et le score n'est pas modifié.`
               :`The UniProt entry is ${D.got} amino acids, the reference transcript predicts ${D.expected}. The coordinates would belong to a different isoform and every exon assignment would be wrong, so nothing is shown and the score is untouched.`)
          : D.reason==="nofeat"
          ? (fr?"UniProt ne décrit aucun domaine, répétition, site actif ni segment transmembranaire pour cette protéine."
               :"UniProt describes no domain, repeat, active site or transmembrane segment for this protein.")
          : (fr?"Aucune entrée UniProt trouvée pour ce gène et cette espèce."
               :"No UniProt entry found for this gene and species.")}</div>`
    : `<div class="note" style="margin-top:12px"><b>${D.acc}</b> · ${D.len} ${fr?"acides aminés":"amino acids"} · ${D.n} ${fr?"éléments fonctionnels":"functional elements"} · ${fr?"dernier se terminant en":"last ending at"} ${D.lastEnd}
        ${D.reviewed?`<span class="chip c-pass">${fr?"relu (Swiss-Prot)":"reviewed (Swiss-Prot)"}</span>`
                    :`<span class="chip c-warn">${fr?"non relu (TrEMBL)":"unreviewed (TrEMBL)"}</span>`}
        <br>${fr?`Un exon situé entièrement en aval du dernier élément voit son score multiplié par 0,6 : y tronquer la protéine laisse toute sa machinerie intacte.`
                 :`An exon lying entirely downstream of the last element has its score multiplied by 0.6: truncating the protein there leaves all its machinery intact.`}</div>`;
  const reco=S.exons.find(e=>e.n===S.reco);
  const legend=`<div class="legend">
    <i><span class="bar"></span>${fr?"★ exon recommandé":"★ recommended exon"}</i>
    <i><span class="swatch"></span>${fr?"exon actuellement ciblé":"exon currently targeted"}</i>
    <i>${fr?"⌁ dernier exon":"⌁ last exon"}</i>
  </div>`;
  let moved="";
  if(reco&&S.exon&&S.exon.n!==reco.n){
    moved=`<div class="note">${fr
      ?`Vous ciblez l'<b>exon ${S.exon.n}</b> (score ${S.exon.score.toFixed(2)}, ${S.exon.cl} pb codantes). Le mieux noté reste l'<b>exon ${reco.n}</b> ★ (score ${reco.score.toFixed(2)}, ${reco.cl} pb codantes, ${reco.nTx}/${reco.nTot} transcrits). Un exon plus long offre plus de guides candidats.`
      :`You are targeting <b>exon ${S.exon.n}</b> (score ${S.exon.score.toFixed(2)}, ${S.exon.cl} coding bp). The best-scoring one remains <b>exon ${reco.n}</b> ★ (score ${reco.score.toFixed(2)}, ${reco.cl} coding bp, ${reco.nTx}/${reco.nTot} transcripts). A longer exon offers more candidate guides.`}</div>`;
  }
  let alt="";
  if(S.alt&&S.alt.best){
    const mine=bestExon(S.exons);
    const same=mine&&S.alt.best.start===mine.start&&S.alt.best.end===mine.end;
    const pos=e=>`${S.ref.chrom}:${coord(e.start+1)}–${coord(e.end)}`;
    /* "numbers it differently" was asserted whenever the two catalogues agreed
       on the genomic exon - and `same` is computed from start/end alone, so
       the sentence claimed a difference in numbering even when the numbers
       were identical. Checked now, and said only when true. */
    const renum=same&&mine&&S.alt.best.n!==mine.n;
    alt=same
      ? `<div class="note">${fr
          ?`Les deux catalogues désignent le même exon génomique.${renum?` <b>${S.alt.source}</b> (${S.alt.n} transcrits, référence ${S.alt.ref}) le numérote exon ${S.alt.best.n} et non ${mine.n}, mais c'est la même séquence`:` <b>${S.alt.source}</b> (${S.alt.n} transcrits, référence ${S.alt.ref}) lui donne le même numéro`} : votre choix d'annotation ne change rien ici.`
          :`Both catalogues point at the same genomic exon.${renum?` <b>${S.alt.source}</b> (${S.alt.n} transcripts, reference ${S.alt.ref}) numbers it exon ${S.alt.best.n} rather than ${mine.n}, but it is the same sequence`:` <b>${S.alt.source}</b> (${S.alt.n} transcripts, reference ${S.alt.ref}) gives it the same number`}: your annotation choice changes nothing here.`}</div>`
      : `<div class="note warn">${fr
          ?`<b>Les deux catalogues ne désignent pas le même exon.</b> Avec ${S.src} : exon ${mine?mine.n:"—"}, ${mine?pos(mine):"—"}. Avec ${S.alt.source} (${S.alt.n} transcrits) : exon ${S.alt.best.n}, ${pos(S.alt.best)}. Vous ne couperez pas au même endroit selon l'annotation retenue. Les guides eux-mêmes et leurs off-targets ne dépendent pas de ce choix.`
          :`<b>The two catalogues point at different exons.</b> With ${S.src}: exon ${mine?mine.n:"—"}, ${mine?pos(mine):"—"}. With ${S.alt.source} (${S.alt.n} transcripts): exon ${S.alt.best.n}, ${pos(S.alt.best)}. You would not cut in the same place depending on the annotation. The guides themselves and their off-targets do not depend on this choice.`}</div>`;
  }
  /* Choosing an exon was mouse-only: the row carried an onclick and nothing
     else, so the one decision this site exists to inform could not be made
     from a keyboard. A real <button> in the first cell, not tabindex on the
     row: a button takes focus, Enter and Space in every browser with no key
     handler to get wrong, and a screen reader announces it as something to
     press. The click still bubbles to the row, so the mouse path is
     unchanged and nothing fires twice.
     The map above draws the same exons and stays a pointer convenience: one
     keyboard stop per exon, not two, which on a 50-exon gene is the
     difference between a table and a hundred presses of Tab.
     The whole table is redrawn on every choice, which would drop the focus on
     <body> and send a keyboard reader back to the top of the page - so the
     button that had it gets it back. */
  const ae=document.activeElement;
  const hadFocus=ae&&ae.classList&&ae.classList.contains("exbtn")?ae.dataset.exon:null;
  $("exonWell").innerHTML=`<div class="well"><table><thead><tr>${head.map((h,i)=>th("exon",i,h,i>0&&i<6?"num-c":"",hk[i])).join("")}</tr></thead><tbody>${body}</tbody></table></div>${legend}${sortHint()}${domNote}${moved}${alt}`;
  $("exonWell").querySelectorAll("tr[data-exon]").forEach(tr=>{
    tr.onclick=()=>emit("exon:choose",{n:+tr.dataset.exon});
  });
  if(hadFocus){
    const b=$("exonWell").querySelector(`.exbtn[data-exon="${hadFocus}"]`);
    if(b) b.focus();
  }
  renderMap();
}

export function renderGuides(){
  const fr=S.lang==="fr";
  /* Nothing scanned means nothing to draw. Without this, a cleared state drew
     an empty table shell above whatever nuclease panel the PREVIOUS gene's
     scan had left in S.nucScan. Same rule as renderExons and renderCrispor:
     a panel belonging to a gene the reader has moved on from comes off the
     screen. */
  if(!S.cfg||!S.guides||!S.guides.length){
    const w=$("guideWell"); if(w) w.innerHTML="";
    return;
  }
  /* The spacer length belongs to the nuclease: 20 nt for SpCas9, 21 for
     SaCas9, 23 for Cas12a. Hardcoding 20 printed a wrong number on four of
     the seven nucleases, and tools/prose.mjs does not cover js/ui/. */
  const sl=NUC(S.cfg.nuc).spacer;
  const head=fr?["#","Brin",`Spacer ${sl} nt (à commander)`,"PAM","GC %","OOF","Coupure","Critères","Séquence du donneur"]
               :["#","Strand",`Spacer ${sl} nt (to order)`,"PAM","GC %","OOF","Cut","Gates","Donor sequence"];
  /* Five rows, then a button. A scan of a long exon returns dozens of
     candidates and the table pushed the CRISPOR step off the screen; the
     first five are what anyone reads. The cap is on the DISPLAY only - every
     guide is still scanned, scored and exported. */
  const GUIDE_PREVIEW=5;
  const sorted=sortRows("guide",S.guides);
  const shown=S.guideShowAll?sorted:sorted.slice(0,GUIDE_PREVIEW);
  const hidden=sorted.length-shown.length;
  const body=shown.map(g=>{
    // Failures delete a guide, warnings only mark it: both have to be visible,
    // or a demoted criterion silently becomes no criterion at all.
    /* ONE tooltip per CRITERION, not one per severity. The branch read
       `f==="GC!"` and gave everything else the ordinary GC explanation, so a
       T4 chip - the Pol III terminator warning, raised only under U6 - was
       explained as "GC of 55 %, outside the comfortable band", which is the
       wrong criterion AND a false statement about the number it quotes. The
       reader clicks the chip precisely because they want to know what it
       means. Found by an outside review. gates() raises exactly three kinds
       here: T<n>, GC and GC!. */
    const wc=(g.warns||[]).map(f=>{
      if(/^T\d+$/.test(f)){
        const t=+f.slice(1);
        return `<span class="chip c-warn" data-tip="${esc(fr
          ? `Suite de ${t} T consécutifs dans le spacer. Sous promoteur U6 c'est un signal de terminaison de l'ARN polymérase III : la transcription du sgRNA peut s'arrêter dans le spacer, et l'ARN tronqué ne guide rien. ${T_RUN_WARN} T avertissent, ${T_RUN_FAIL} éliminent — entre les deux la terminaison est partielle et le rendement baisse sans disparaître. En RNP ou en ARNm la question ne se pose pas : le sgRNA est synthétisé, pas transcrit, et ce guide ne porterait aucun avertissement.`
          : `Run of ${t} consecutive T in the spacer. Under a U6 promoter that is an RNA polymerase III termination signal: transcription of the sgRNA can stop inside the spacer, and the truncated RNA guides nothing. ${T_RUN_WARN} T warn, ${T_RUN_FAIL} eliminate — in between, termination is partial and yield drops without disappearing. With RNP or mRNA delivery the question does not arise: the sgRNA is synthesised, not transcribed, and this guide would carry no warning at all.`)}" tabindex="0">${f}</span>`;
      }
      const sev=f==="GC!";
      return `<span class="chip ${sev?"c-fail":"c-warn"}" data-tip="${esc(sev
        ? (fr?`GC de ${g.gc.toFixed(0)} %, hors de ${GC_SEVERE[0]}–${GC_SEVERE[1]} %. À ce niveau l'hybridation du spacer est mauvaise en soi : trop bas il ne tient pas sur sa cible, trop haut il tient partout. Ce guide n'est pas éliminé — aucun seuil publié ne justifie de le supprimer — mais il part avec un handicap qu'un bon score RS2 ne compense pas. Si tous les guides de cet exon sont dans ce cas, changez d'exon.`
             :`GC of ${g.gc.toFixed(0)} %, outside ${GC_SEVERE[0]}–${GC_SEVERE[1]} %. At that level the spacer hybridises badly in itself: too low it will not hold on its target, too high it holds everywhere. The guide is not eliminated — no published threshold justifies deleting it — but it starts with a handicap a good RS2 does not offset. If every guide in this exon looks like this, change exon.`)
        : (fr?`GC de ${g.gc.toFixed(0)} %, hors de la fourchette confortable ${GC_COMFORT[0]}–${GC_COMFORT[1]} % mais pas extrême. C'est un avertissement, pas un rejet : le GC est un déterminant continu, déjà pris en compte par le score RS2, et aucune publication ne fixe de coupure nette. Comparez avec les autres guides plutôt que d'écarter celui-ci d'office.`
             :`GC of ${g.gc.toFixed(0)} %, outside the comfortable ${GC_COMFORT[0]}–${GC_COMFORT[1]} % band but not extreme. This is a warning, not a rejection: GC is a continuous determinant already captured by the RS2 score, and no publication sets a sharp cut. Compare against the other guides rather than discarding this one outright.`))}" tabindex="0">${f}</span>`;
    }).join(" ");
    const chips=(g.fails.length
      ? g.fails.map(f=>`<span class="chip c-fail">${f}</span>`).join(" ")
      : (wc?"":(g.needG?"":`<span class="chip c-pass">ok</span>`)))
      +(wc?(g.fails.length?" ":"")+wc:"")
      +(g.needG?` <span class="chip c-warn">+G 5′</span>`:"");
    return `<tr class="${g.fails.length?"dead":""}">
      <td class="num-c">${g.rank}</td><td class="seq">${g.strand}</td>
      <td class="seq">${g.needG?'<span style="color:var(--warn)">g</span>':''}${g.spacer}</td>
      <td class="seq pam">${g.pam}</td>
      <td class="num-c">${g.gc.toFixed(0)}</td>
      <td class="num-c">${g.oof==null?"—":g.oof.toFixed(0)}</td>
      <td class="num-c">${coord(g.cut+1)}</td>
      <td>${chips}</td>
      <td>${ctxChips(g,fr)||'<span style="color:var(--fg-faint)">—</span>'}</td></tr>`;
  }).join("");
  const hk=["g.n","g.strand","g.spacer","g.pam","g.gc","g.oof","g.cut","g.gates","g.ctx"];
  const moreBtn = (hidden>0||S.guideShowAll)
    ? `<div class="row" style="margin-top:9px"><button class="btn ghost" id="guideMore" type="button">${
        S.guideShowAll
          ? (fr?`Afficher seulement les ${GUIDE_PREVIEW} premiers`:`Show only the first ${GUIDE_PREVIEW}`)
          : (fr?`Afficher les ${hidden} autres candidats`:`Show the ${hidden} other candidates`)}</button>
       <span class="sorthint">${fr
         ? `${shown.length} affichés sur ${sorted.length}. Tous sont analysés et exportés, quel que soit l'affichage.`
         : `${shown.length} of ${sorted.length} shown. All are analysed and exported regardless of what is displayed.`}</span></div>`
    : "";
  $("guideWell").innerHTML=`<div class="well"><table><thead><tr>${head.map((h,i)=>th("guide",i,h,"",hk[i])).join("")}</tr></thead><tbody>${body}</tbody></table></div>${sortHint()}
    ${moreBtn}
    ${nucPanel(fr)}
    <div class="note">${(()=>{const z=NUC(S.cfg&&S.cfg.nuc);return fr
      ? `Nucléase : <b>${z.label}</b> — PAM <b>${z.pam}</b> en ${z.side===5?"5′ du protospacer":"3′ du protospacer"}, spacer de ${z.spacer} nt, coupure ${z.stagger?"décalée (extrémités cohésives de "+(z.stagger-z.cut)+" nt)":"franche"}. Le PAM est du contexte génomique : il ne fait pas partie de ce que vous commandez.${z.u6G?" Un <b>g</b> minuscule signale le G à ajouter en 5′ pour l'expression U6.":" L'ARN guide portant son répétition directe en 5′, la contrainte du G initial ne s'applique pas."}`
      : `Nuclease: <b>${z.label}</b> — PAM <b>${z.pam}</b> ${z.side===5?"5′ of the protospacer":"3′ of the protospacer"}, ${z.spacer} nt spacer, ${z.stagger?"staggered cut ("+(z.stagger-z.cut)+" nt cohesive ends)":"blunt cut"}. The PAM is genomic context: it is not part of what you order.${z.u6G?" A lowercase <b>g</b> marks the G to prepend for U6 expression.":" The guide RNA carries its direct repeat at the 5′ end, so the initial-G constraint does not apply."}`;})()}</div>`;
  const mb=$("guideMore");
  if(mb) mb.onclick=()=>{ S.guideShowAll=!S.guideShowAll; renderGuides(); };
  renderMap();
}

const NUC_WHY={
 spcas9:{fr:"La référence. C'est pour elle qu'existent les modèles d'efficacité, les librairies publiées et la plupart des protocoles. À prendre par défaut quand elle trouve des sites convenables.",
         en:"The reference. The efficiency models, the published libraries and most protocols exist for this enzyme. Take it by default whenever it finds workable sites."},
 hifi:{fr:"Même PAM que SpCas9 WT, moins d'off-targets, un peu moins d'activité. À prendre quand la cible a des parents proches dans le génome, ou pour toute application thérapeutique.",
       en:"Same PAM as SpCas9 WT, fewer off-targets, slightly less activity. Take it when the target has close relatives in the genome, or for anything therapeutic."},
 relaxed:{fr:"PAM élargi : des sites là où NGG n'en offre aucun, et le seul moyen de placer une coupure à une position précise. En contrepartie la spécificité baisse, parce qu'un PAM permissif reconnaît aussi beaucoup plus d'off-targets. À réserver aux cas où la position compte plus que la propreté.",
          en:"A relaxed PAM: sites where NGG offers none, and the only way to place a cut at an exact position. Specificity drops in return, because a permissive PAM also matches far more off-targets. Keep it for cases where position matters more than cleanliness."},
 compact:{fr:"Assez petite pour tenir dans un AAV avec son promoteur, ce que SpCas9 ne permet pas. C'est le seul argument décisif : en culture, SpCas9 reste préférable. Le PAM est long, donc les sites sont rares.",
          en:"Small enough to fit in an AAV together with its promoter, which SpCas9 cannot. That is the one decisive argument: in culture SpCas9 remains preferable. The PAM is long, so sites are sparse."},
 cas12a:{fr:"Son intérêt n'est pas le nombre de sites : TTTV est plus rare que NGG dans presque tout exon humain, et le tableau ci-dessus le montre. Il est positionnel et mécanique — elle offre une coupure là où aucun NGG ne tombe au bon endroit, elle coupe loin du PAM en laissant des extrémités cohésives de 5 nt, ce qui aide pour une insertion orientée, et son ARN guide court et auto-maturé rend le multiplexage simple. L'écart avec SpCas9 se resserre quand la séquence s'appauvrit en G/C.",
         en:"Its value is not site count: TTTV is rarer than NGG in nearly any human exon, as the table above shows. It is positional and mechanical — it offers a cut where no NGG falls in the right place, it cuts far from the PAM leaving 5 nt cohesive ends, which helps for directional insertion, and its short self-processing guide RNA makes multiplexing simple. The gap with SpCas9 narrows as the sequence gets poorer in G/C."}
};

function nucPanel(fr){
  const L=S.nucScan; if(!L||!L.length) return "";
  const cur=(S.cfg&&S.cfg.nuc)||"wt";
  const mine=L.find(x=>x.key===cur)||L[0];
  const best=L.slice().sort((a,b)=>b.passing-a.passing)[0];
  const rows=L.map(x=>{
    const sel=x.key===cur;
    return `<tr${sel?' class="sel"':''}><td>${sel?"<b>"+x.label+"</b>":x.label}</td>
      <td class="seq">${x.pam}</td>
      <td class="num-c">${x.total}</td>
      <td class="num-c">${x.passing?x.passing:'<span class="chip c-fail">0</span>'}</td>
      <td class="wrapcol" style="font-size:12px;color:var(--fg-dim)">${(NUC_WHY[x.note]||{})[fr?"fr":"en"]||""}</td></tr>`;
  }).join("");
  let verdict;
  if(mine.passing===0){
    verdict=fr?`<b>Aucun guide utilisable avec ${mine.label} sur cet exon.</b> Ce n'est pas un défaut de la cible, c'est l'absence de PAM ${mine.pam} à portée. ${best.passing?`${best.label} en trouve ${best.passing} ici.`:"Aucune nucléase du catalogue n'en trouve : changez d'exon."}`
            :`<b>No usable guide with ${mine.label} in this exon.</b> That is not a flaw in the target, it is the absence of a ${mine.pam} PAM within reach. ${best.passing?`${best.label} finds ${best.passing} here.`:"No nuclease in the catalogue finds one: change exon."}`;
  }else if(best.passing>=3*mine.passing&&best.key!==cur){
    verdict=fr?`${mine.label} donne ${mine.passing} guide${sF(mine.passing)} retenu${sF(mine.passing)} ici, ${best.label} en donnerait ${best.passing}. Un choix plus large n'est utile que si vous devez placer la coupure à un endroit précis : au-delà de trois ou quatre bons guides, le nombre cesse d'être le critère et la spécificité reprend la main.`
            :`${mine.label} yields ${mine.passing} kept guide${sE(mine.passing)} here, ${best.label} would yield ${best.passing}. A wider choice only helps if you must place the cut at a precise spot: past three or four good guides, count stops being the criterion and specificity takes over.`;
  }else{
    verdict=fr?`${mine.label} donne ${mine.passing} guide${sF(mine.passing)} retenu${sF(mine.passing)} sur cet exon, ce qui suffit. Élargir le PAM n'apporterait rien ici et coûterait de la spécificité.`
            :`${mine.label} yields ${mine.passing} kept guide${sE(mine.passing)} in this exon, which is enough. Relaxing the PAM would gain nothing here and would cost specificity.`;
  }
  const head=fr?["Nucléase","PAM","Sites","Retenus","Quand la choisir"]
               :["Nuclease","PAM","Sites","Kept","When to choose it"];
  return `<details style="margin-top:14px"><summary style="cursor:pointer;font-size:13px;color:var(--accent)">
      <span data-tipkey="g.nucscan" tabindex="0">${fr?"Comparer les nucléases sur cette cible":"Compare nucleases on this target"}</span></summary>
    <div class="well" style="margin-top:9px"><table><thead><tr>${head.map(h=>`<th>${h}</th>`).join("")}</tr></thead>
      <tbody>${rows}</tbody></table></div>
    <div class="note">${verdict}</div></details>`;
}

export function renderCrispor(){
  const fr=S.lang==="fr";
  /* Everything below reads S.seq, and S.exon is set BEFORE the fetch that
     loads it: js/flow.js assigns S.exon the moment an exon is clicked, then
     awaits UCSC for the sequence. If that call is slow or fails, the catch
     reports it and leaves S.exon set with S.seq null - and it stays that way.
     Any language switch after that reaches here through applyLang and threw
     on S.seq.length, which aborted the switch half-done and left the page in
     two languages at once. Found by a browser probe that pressed the
     problem-report button and then switched language.
     Guarded on what this function actually reads, not on the one field the
     caller happened to check, and the box says what to do rather than
     keeping whatever the previous exon left in it. */
  if(!S.cfg||!S.exon||!S.ref||!S.seq){
    /* FOUR states, not one. The message below used to blame UCSC for all of
       them, and since clearGeneModel started redrawing this panel, the most
       common of the four is "the reader has not picked an exon yet" - so
       every ordinary gene search displayed "the UCSC request failed" while
       nothing had failed. Found by running a real search against the real
       API; the harnesses only ever exercised the failure, where the sentence
       was right. Only "an exon IS chosen and its sequence is missing" is a
       failure. The busy state was added after the first fix, because
       "start a gene search" was then shown for the whole 4.5 s of the search
       the reader had just started. */
    const box=$("crisporBox");
    const noGene=!S.cfg||!S.ref;
    const failed=!!S.exon&&!S.seq&&!S.busy;
    const msg=
      S.busy  ? (fr?"Recherche du gène en cours : la séquence à coller dans CRISPOR s'affichera dès qu'un exon sera choisi."
                   :"Looking the gene up: the sequence to paste into CRISPOR will appear as soon as an exon is picked.")
    : failed  ? (fr?"La séquence de cet exon n'a pas été chargée — la requête UCSC a échoué ou n'a pas abouti. Cliquez à nouveau sur l'exon pour réessayer."
                   :"This exon's sequence was never loaded — the UCSC request failed or never completed. Click the exon again to retry.")
    : noGene  ? (fr?"Lancez une recherche de gène, puis choisissez un exon : la séquence à coller dans CRISPOR s'affichera ici."
                   :"Search for a gene, then pick an exon: the sequence to paste into CRISPOR will appear here.")
    :           (fr?"Choisissez un exon ci-dessus : la séquence à coller dans CRISPOR s'affichera ici."
                   :"Pick an exon above: the sequence to paste into CRISPOR will appear here.");
    if(box) box.innerHTML=`<div class="note${failed?" warn":""}">${msg}</div>`;
    return;
  }
  const nucTxt=NUC(S.cfg.nuc).crispor;
  /* ONE name, used by the copy button and by the link. They were built
     separately and could drift: the box said GENE_exonN_assembly while the
     link said nothing at all, so the same design arrived at CRISPOR labelled
     two different ways depending on which route the reader took. */
  const fastaName=`${S.cfg.gene}_exon${S.exon.n}_${S.cfg.species}`;
  const fasta=`>${fastaName}\n${S.seq}`;
  const locus=`${S.ref.chrom}:${coord(S.seqStart+1)}–${coord(S.seqStart+S.seq.length)}`;
  /* The example is dropped rather than left blank if a genome is ever added
     without a prior release named for it: "par exemple  au lieu de rn7" is
     worse than no example at all. */
  const prior=PRIOR_ASM[S.cfg.species]||null;
  const egFr=prior?`, par exemple ${prior} au lieu de ${S.cfg.species},`:",";
  const egEn=prior?`, for example ${prior} instead of ${S.cfg.species},`:",";
  /* CRISPOR accepts the genome and the sequence in its URL WITHOUT running,
     so two of the three manual steps - copy several hundred bases, paste
     them, set the genome - collapse into one link that cannot be answered
     wrongly. The PAM is deliberately NOT sent: it is the parameter CRISPOR
     executes on, and a link that starts a job on a public server the reader
     never asked to use is not a convenience. See crisporUrl().
     The three steps remain as the fallback, because crisporUrl() returns null
     rather than guessing whenever it cannot build the link honestly: a window
     past CRISPOR's own length limit, or one of the relaxed PAMs whose real
     limit has not been measured. The sequence box below stays in both cases;
     a reader who prefers to paste loses nothing. */
  const deep=crisporUrl({species:S.cfg.species,seq:S.seq,name:fastaName,nuc:S.cfg.nuc});
  const deepSteps=deep?`<li>${fr
    ? `<a href="${deep}" target="_blank" rel="noopener"><b>Ouvrez CRISPOR</b></a> — le génome (${S.cfg.species}) et la séquence de l'exon (${locus}) y sont déjà remplis, rien à copier. <b>Rien ne se lance à l'ouverture</b> : choisissez le PAM à l'étape 3, <b>${nucTxt}</b>, puis cliquez sur le bouton de soumission de CRISPOR.`
    : `<a href="${deep}" target="_blank" rel="noopener"><b>Open CRISPOR</b></a> — the genome (${S.cfg.species}) and the exon sequence (${locus}) are already filled in, nothing to copy. <b>Nothing runs when it opens</b>: choose the PAM in its step 3, <b>${nucTxt}</b>, then click CRISPOR's submit button.`}</li>`:"";
  $("crisporBox").innerHTML=`
    <ol style="padding-left:19px;margin:0 0 12px;color:var(--fg-dim);font-size:13.5px">
      ${deepSteps||`<li>${fr?"Copiez la s\u00e9quence ci-dessous.":"Copy the sequence below."}</li>
      <li>${fr?'Ouvrez <a href="https://crispor.gi.ucsc.edu/" target="_blank" rel="noopener">CRISPOR</a> et collez-la dans l\'\u00e9tape 1.':'Open <a href="https://crispor.gi.ucsc.edu/" target="_blank" rel="noopener">CRISPOR</a> and paste it into step 1.'}</li>
      <li>${fr?"\u00c9tape 2, g\u00e9nome : ":"Step 2, genome: "}<b>${S.cfg.species}</b>. ${fr?"\u00c9tape 3, PAM : ":"Step 3, PAM: "}<b>${nucTxt}</b>.</li>`}
      <li>${fr?'Sur la page de résultats, cliquez <b>Download as Excel tables : Guides</b>, ouvrez le fichier, sélectionnez tout (Ctrl+A) et copiez (Ctrl+C). Ne copiez pas une séquence — c\'est le tableau de scores qu\'il faut.':'On the results page, click <b>Download as Excel tables: Guides</b>, open the file, select all (Ctrl+A) and copy (Ctrl+C). Do not copy a sequence — the score table is what is needed.'}</li>
      <li>${fr?"Collez-le dans le champ plus bas.":"Paste it into the field below."}</li>
    </ol>
    <div class="note warn">${fr
      ?`<b>Vérifiez le génome sur la page CRISPOR.</b> Son titre doit indiquer <b>${S.cfg.species}</b> et un locus proche de <b>${locus}</b>. S'il affiche un autre assemblage${egFr} les off-targets ne correspondent pas à ce design et le classement sera faux. Les coordonnées diffèrent de plusieurs centaines de milliers de bases entre assemblages.`
      :`<b>Check the genome on the CRISPOR page.</b> Its title must show <b>${S.cfg.species}</b> and a locus close to <b>${locus}</b>. If it shows another assembly${egEn} the off-targets do not match this design and the ranking will be wrong. Coordinates differ by hundreds of thousands of bases between assemblies.`}</div>
    <label class="f"><span>${fr?`Séquence de l'exon ciblé (± ${EXON_PAD} pb)`:`Target exon sequence (± ${EXON_PAD} bp)`}</span>
      <textarea id="fastaOut" rows="4" readonly>${fasta}</textarea></label>
    <div class="row"><button class="btn ghost" id="cpFasta" type="button">${fr?"Copier la séquence":"Copy sequence"}</button></div>
    ${dropZone({id:"dropZone",inputId:"crisporFile",nameId:"guidesFileName",clearId:"clrGuides",clearLabel:fr?"\u2715 Retirer ce fichier":"\u2715 Remove this file",
      title:fr?"Déposez ici le fichier Guides de CRISPOR":"Drop the CRISPOR Guides file here",
      hint:fr?"ou cliquez pour le choisir — .xls, .xlsx, .tsv, .csv ou .txt":"or click to choose — .xls, .xlsx, .tsv, .csv or .txt"})}
    ${dropZone({id:"dropOt",inputId:"otFile",nameId:"otFileName",hintId:"otState",clearId:"clrOt",clearLabel:fr?"\u2715 Retirer ce fichier":"\u2715 Remove this file",style:"margin-top:10px",
      title:fr?"Puis le fichier Off-targets (recommandé)":"Then the Off-targets file (recommended)",
      hint:fr?"Sans lui, le critère G1 ne vérifie que le score CFD, pas le nombre de mismatches.":"Without it, gate G1 checks only the CFD score, not the mismatch counts."})}
    ${/* Drawn whether or not a file is in. Gating it on S.offt looked tidier
          and was wrong twice over: loading the Off-targets file does not
          redraw this panel, so the control would not have appeared until the
          next exon change - and redrawing the panel to make it appear would
          empty the textarea the Guides file was just read into. It is also a
          policy worth reading before the file arrives, which is what the
          status line below says when it is changed early. */""}
    ${exonFloorField("exonMin",fr)}
    <div class="orsep">${fr?"ou":"or"}</div>
    <label class="f"><span>${fr?"Collez le tableau à la main":"Paste the table by hand"}</span>
      <textarea id="crisporIn" rows="4" placeholder="guideId&#9;targetSeq&#9;mitSpecScore&#9;cfdSpecScore&#9;…"></textarea></label>
    <div class="row"><button class="btn" id="goParse" type="button">${fr?"Calculer le classement":"Compute ranking"}</button>
      <span class="sorthint">${fr
        ?"Rien n'est calculé tant que vous n'avez pas cliqué : chargez vos deux fichiers d'abord."
        :"Nothing is computed until you click: load both files first."}</span></div>`;
  /* Names rendered from state, not imported from the loader: crispor.js
     already imports this module, so the reverse import would be a cycle. */
  {const fr2=fr, nm=(id,v)=>{const e=$(id); if(!e)return; e.textContent=v?(fr2?"Chargé : ":"Loaded: ")+v:""; e.hidden=!v;};
   nm("guidesFileName",S.fileGuides); nm("otFileName",S.fileOfft);}
  /* The box is rebuilt empty by the markup above, so a redraw used to leave
     the page announcing a loaded file over nothing, with "Compute ranking"
     reading an empty string. The table is in state now and is put back.
     Found by an outside review, which noted the comments already admitted a
     redraw would empty the input and nothing had been done about it. */
  {const box=$("crisporIn"); if(box&&S.guidesRaw) box.value=S.guidesRaw;}
  $("cpFasta").onclick=e=>copy(fasta,"st4",e.currentTarget);
  /* The button means "rank it with what the form says NOW". How many guides
     to propose is a presentation choice - it decides which rows read
     "choice n" and which read "backup", and nothing else - but it was
     snapshotted into S.cfg by runGene() along with the fields that decide
     which guides exist at all, and never read again. Changing the menu and
     pressing this button therefore changed nothing, and the button looked
     broken. Read here rather than inside parseCrispor: reading a form field
     is this layer's job, and crispor:parse is also emitted programmatically
     - by the floor control, and by the harnesses - where the caller's own
     S.cfg must stand. */
  $("goParse").onclick=()=>{
    const wanted=+($("nGuides")||{}).value;
    if(wanted&&S.cfg) S.cfg.n=wanted;
    emit("crispor:parse");
  };
  $("crisporFile").onchange=e=>{const f=e.target.files&&e.target.files[0];if(f)emit("crispor:file",{file:f,kind:"guides"});};
  $("otFile").onchange=e=>{const f=e.target.files&&e.target.files[0];if(f)emit("crispor:file",{file:f,kind:"offtargets"});};
  wireDrop($("dropZone"),f=>emit("crispor:file",{file:f,kind:"guides"}));
  wireDrop($("dropOt"),f=>emit("crispor:file",{file:f,kind:"offtargets"}));
  /* Removing a file takes the ranking with it. The ranking WAS that file, so
     leaving it on screen would be the same lie as the stale name this change
     also fixes: the page showing a result whose input is gone. */
  const forget=(kind)=>{
    /* A read in flight for this slot must not undo the removal a moment
       after it is pressed. */
    ioInvalidate(kind==="guides"?"guides":"offt");
    if(kind==="guides"){ S.fileGuides=null; S.guidesRaw=null; if($("crisporIn")) $("crisporIn").value=""; }
    else { S.fileOfft=null; S.offt=null; }
    S.final=[]; SORT.final=null;
    renderCrispor(); renderFinal();
    say("st4",(fr)=>fr?"Fichier retir\u00e9. Rechargez-en un et relancez le classement."
                      :"File removed. Load another and compute the ranking again.");
  };
  wireClear("clrGuides",()=>forget("guides"));
  wireClear("clrOt",()=>forget("offtargets"));
  /* Changing the floor re-ranks from the SAME file: the sites were kept raw by
     offtargetRows, so nothing has to be read again. renderCrispor is not
     redrawn here - the select already holds the new value, and rebuilding the
     panel mid-event would throw away the node the event came from. */
  wireExonFloor("exonMin",()=>{
    renderGateTable();
    if(S.final.length&&S.guidesRaw) emit("crispor:parse",{raw:S.guidesRaw});
    else say("st4",(fr)=>fr
      ?`Seuil retenu : ${exonMinWords(true)}. Il s'appliquera au prochain classement.`
      :`Floor set to ${exonMinWords(false)}. It applies to the next ranking.`);
  });
  showClear("clrGuides",!!S.fileGuides);
  showClear("clrOt",!!S.fileOfft);
  if(S.offt&&$("otState")) $("otState").textContent=F().offtLoaded(Object.keys(S.offt).length);
}

/* Why this guide carries this verdict, in words, with its own numbers.
   Built per row rather than looked up in TIP: the whole point is the values.
   Attribute-escaped by `att` at the call site.
   Exported so the SENTENCE is asserted against this function rather than
   against a copy of it. An outside review found it claiming "no off-target
   at 0, 1 or 2 mismatches" for a row that carried no mismatch evidence, and
   nothing in the suite could have said so: the suite's own header counts
   nine blocks that re-implement production logic because it was not
   exported, and that is how the minus-strand cut survived five
   implementations. */
export function verdictWhy(g,fr){
  const n=S.cfg.n;
  if(g.notScored) return fr
    ? "Ce spacer n'apparaît pas dans le tableau CRISPOR collé, donc sa spécificité n'a jamais été mesurée. Ce n'est pas un rejet, c'est une absence de donnée : collez le tableau CRISPOR complet pour le départager."
    : "This spacer is absent from the pasted CRISPOR table, so its specificity was never measured. That is not a rejection but missing data: paste the complete CRISPOR table to rank it.";

  const mmPart=w=>{
    const d=w.d||[0,0,0];
    return fr
      ? `${w.v} off-target${sF(w.v)} à au plus 2 mismatches (${d[0]} identique${sF(d[0])}, ${d[1]} à 1 MM, ${d[2]} à 2 MM)`
      : `${w.v} off-target${sE(w.v)} at 2 mismatches or fewer (${d[0]} identical, ${d[1]} at 1 MM, ${d[2]} at 2 MM)`;
  };
  const cfdPart=w=>fr
    ? `la spécificité CFD vaut ${w.v.toFixed(0)}, sous le seuil de ${CFD_MIN}`
    : `CFD specificity is ${w.v.toFixed(0)}, below the threshold of ${CFD_MIN}`;

  if(g.gateFail){
    const r=(g.why||[]).map(w=>w.k==="cfd"?cfdPart(w):mmPart(w));
    const joined=r.length?r.join(fr?", et ":", and "):(fr?"une condition du critère G1 a échoué":"a G1 condition failed");
    return (fr
      ? `Écarté par le critère G1 : ${joined}. Un seul de ces deux motifs suffit, quel que soit le score S (${g.S.toFixed(1)} ici) : S mesure l'efficacité prédite sur la cible, pas ce que le guide coupe ailleurs dans le génome.`
      : `Rejected by gate G1: ${joined}. Either reason alone is enough, whatever the S score (${g.S.toFixed(1)} here): S measures predicted on-target efficiency, not what the guide cuts elsewhere in the genome.`);
  }

  /* Kept. S is now RELATIVE: each of RS2, CFD and OOF is normalised across the
     surviving guides rather than against 0-100, so 100 means "best of these"
     and not "good". Explaining that here matters more than a decomposition,
     because a reader who takes the number as absolute will over-trust it. */
  const t=[{l:"RS2",v:g.rs2},{l:"CFD",v:g.cfd},{l:"OOF",v:g.oofFinal}]
          .filter(x=>x.v!=null);
  const worst=t.length?t.reduce((a,b)=>(b.v<a.v?b:a)):{l:"—"};
  /* Only claim what was actually checked. With no per-mismatch breakdown, "no
     off-target at 0, 1 or 2 mismatches" is not a result — it is an untested
     half of G1, and asserting it would be the worst kind of false reassurance. */
  const cfdTxt=g.cfd==null?"—":g.cfd.toFixed(0);
  /* Read from the DATA, not from the one-word summary. The summary had a
     single slot for two independent gaps, so a table missing both filed as
     "CFD" and this sentence then opened with "No off-target at 0, 1 or 2
     mismatches" over a row carrying no mismatch evidence at all. The slot
     now says BOTH; this branches on g.cfd and g.mm regardless, because the
     evidence for each half of the claim is the field that half is about. */
  const noCfd=g.cfd==null, noMm=!g.mm;
  const pass=(noCfd&&noMm)
    ? (fr?`Ni le score CFD ni le détail par nombre de mismatches ne figurent dans le tableau collé : AUCUNE des deux conditions de G1 n'a pu être vérifiée pour ce guide. Il est classé sur son efficacité prédite seule, ce qui ne dit rien de ce qu'il coupe ailleurs dans le génome. Chargez les deux fichiers de CRISPOR avant de commander.`
         :`Neither the CFD score nor the per-mismatch breakdown is in the pasted table: NEITHER of G1's two conditions could be checked for this guide. It is ranked on predicted efficiency alone, which says nothing about what it cuts elsewhere in the genome. Load both CRISPOR files before ordering.`)
    : noMm
    ? (fr?`Passe la seule moitié de G1 vérifiable ici : spécificité CFD ${cfdTxt} (seuil ${CFD_MIN}). Le détail par nombre de mismatches manque dans le tableau collé, donc l'absence d'off-target proche n'est pas établie — chargez le fichier Off-targets de CRISPOR pour la contrôler.`
         :`Passes the only half of G1 that can be checked here: CFD specificity ${cfdTxt} (threshold ${CFD_MIN}). The per-mismatch breakdown is missing from the pasted table, so the absence of close off-targets is not established — load CRISPOR's Off-targets file to check it.`)
    : noCfd
    ? (fr?`Aucun off-target à 0, 1 ou 2 mismatches. En revanche le score CFD manque dans le tableau collé, donc cette moitié de G1 n'est pas vérifiée.`
         :`No off-target at 0, 1 or 2 mismatches. The CFD score, however, is missing from the pasted table, so that half of G1 is unverified.`)
    : (fr?`Passe les deux conditions du critère G1 : spécificité CFD ${cfdTxt} (seuil ${CFD_MIN}) et aucun off-target à 0, 1 ou 2 mismatches.`
         :`Passes both G1 conditions: CFD specificity ${cfdTxt} (threshold ${CFD_MIN}) and no off-target at 0, 1 or 2 mismatches.`);
  const rank=(g.finalRank&&g.finalRank<=n)
    ? (fr?`Classé n° ${g.finalRank} et donc exporté.`:`Ranked #${g.finalRank} and therefore exported.`)
    // Not "it passes everything": with half of G1 unverified that would be false.
    : (fr?`Classé au-delà des ${n} guides demandés, d'où « réserve » — un rang, pas un rejet.`
         :`Ranked beyond the ${n} guides requested, hence “backup” — a rank, not a rejection.`);
  const decomp=fr
    ? `S = ${g.S.toFixed(0)} sur 100, et c'est un score RELATIF : RS2, CFD et out-of-frame sont ramenés à l'écart observé entre les guides survivants de cette liste. 100 veut dire « le meilleur d'ici », pas « bon dans l'absolu », et le score n'est pas comparable d'un gène à l'autre. Les termes d'exon et de constitutivité ont été retirés : identiques sur toutes les lignes, ils ne classaient rien. ${worst.l==="—"?"":`Ici c'est ${worst.l} qui le tire le plus vers le bas.`}`
    : `S = ${g.S.toFixed(0)} out of 100, and it is a RELATIVE score: RS2, CFD and out-of-frame are rescaled to the spread actually observed among the surviving guides in this list. 100 means "best of these", not "good in absolute terms", and the score is not comparable between genes. The exon and constitutivity terms have been removed: identical on every row, they ranked nothing. ${worst.l==="—"?"":`Here ${worst.l} is what pulls it down most.`}`;
  return `${pass} ${rank} ${decomp}`;
}


/* Shared by the chip and its tooltip so the two cannot disagree. */
const cfdTxt=(v,fr)=>v==null?"?":(fr?v.toFixed(2).replace(".",","):v.toFixed(2));
const hitsOf=g=>(g.exonHits&&g.exonHits.length)
  ? g.exonHits : (g.exonGenes||[]).map(x=>({g:x,cfd:null,mm:null}));
const mmTxt=(v,fr)=>v==null?(fr?"MM ?":"? MM"):`${v} MM`;
function exonList(g,fr){
  return hitsOf(g).map(x=>`${x.g} (${cfdTxt(x.cfd,fr)}, ${mmTxt(x.mm,fr)})`).join(", ");
}
/* ONE site on the chip - the worst - with its score and its distance, plus how
   many more are being held back. Two were shown while only three-mismatch
   sites counted and there were rarely more than two; now that every distance
   is read, a real exon brings a dozen, and a chip listing two of twelve reads
   as "there are two". The rest are in the tooltip, which has room. */
function exonLabel(g,fr){
  const h=hitsOf(g);
  if(!h.length) return (g.exonN||0)+(fr?" exon.":" exonic");
  const w=h[0], rest=h.length-1;
  return (fr?"exon. ":"exonic ")+`${w.g} ${cfdTxt(w.cfd,fr)} (${mmTxt(w.mm,fr)})`
         +(rest>0?` +${rest}`:"");
}

export function renderFinal(){
  const fr=S.lang==="fr";
  if(!S.final.length){$("finalWell").innerHTML="";$("exportRow").hidden=true;return;}
  const nNot=S.final.filter(g=>g.notScored).length;
  const nOk=S.final.filter(g=>g.finalRank).length;
  const short=nOk<S.cfg.n && S.exon;

  /* ABSOLUTE floor, because the score is relative.
     Normalising across survivors means the best of a poor set still reads 100,
     and demoting the GC gate to a warning means a poor set now LOOKS full
     rather than short - so the "only N usable guides" notice no longer fires.
     Together those two changes can present an AT-rich exon as four comfortable
     choices. This checks the top guide against criteria that do not depend on
     the ranking at all.

     Deliberately NOT built on an RS2 cut. Labuhn et al. 2017 (NAR) measured
     430 sgRNAs against five predictors and found correlations of r = 0.04-0.20
     with actual activity, and Haeussler et al. 2016 (Genome Biol), CRISPOR's
     own paper, found the best predictor depends on how the guide is expressed.
     There is no defensible threshold to put on RS2, so none is invented here. */
  const best=S.final.filter(g=>g.finalRank===1)[0]||null;
  const floor=[];
  if(best){
    if(best.gcSevere) floor.push(fr
      ? `son GC de ${best.gc.toFixed(0)} % sort de la fourchette ${GC_SEVERE[0]}–${GC_SEVERE[1]} %, où le spacer s'hybride mal quoi qu'en dise un score`
      : `its GC of ${best.gc.toFixed(0)} % falls outside ${GC_SEVERE[0]}–${GC_SEVERE[1]} %, where the spacer hybridises badly whatever a score says`);
    /* Named for what it is. The term carries real weight in the ranking, so
       the sentence that explains a low one has to say which model produced it
       and that better ones exist off-site. */
    if(best.oofFinal!=null&&best.oofFinal<40) floor.push(fr
      ? `son score out-of-frame de ${best.oofFinal.toFixed(0)}/100 annonce que la majorité des délétions prédites resteraient dans le cadre de lecture — heuristique de Bae 2014, à confirmer avec <a href="https://indelphi.giffordlab.mit.edu/" target="_blank" rel="noopener">inDelphi</a> ou <a href="https://partslab.sanger.ac.uk/FORECasT" target="_blank" rel="noopener">FORECasT</a>`
      : `its out-of-frame score of ${best.oofFinal.toFixed(0)}/100 predicts that most deletions would stay in frame — Bae 2014 heuristic, worth confirming with <a href="https://indelphi.giffordlab.mit.edu/" target="_blank" rel="noopener">inDelphi</a> or <a href="https://partslab.sanger.ac.uk/FORECasT" target="_blank" rel="noopener">FORECasT</a>`);
  }
  const altEx=short
    ? S.exons.filter(e=>e.score>0&&e.n!==S.exon.n).sort((a,b)=>b.score-a.score||b.cl-a.cl).slice(0,3)
    : [];
  const sl=NUC(S.cfg.nuc).spacer;
  const head=fr?["Rang","S",`Spacer ${sl} nt`,"PAM","Brin","RS2","CFD","MIT","OOF","Cadre %","0/1/2/3 MM","Verdict","Valider"]
               :["Rank","S",`Spacer ${sl} nt`,"PAM","Strand","RS2","CFD","MIT","OOF","Frame %","0/1/2/3 MM","Verdict","Validate"];
  /* The rejected guides are kept in the table but folded away. On HMMR exon 7
     three guides are ranked and twelve are written off by the off-target gate,
     so the answer sat in the top three rows and the eye had to walk past four
     screens of red to be sure nothing else mattered. They are not deleted: a
     high S beside a rejected guide is the point of showing them at all - it is
     what you would have ordered without the off-target check - and one click
     brings them back. */
  const sortedF=sortRows("final",S.final);
  const isOut=setAside;          // one predicate, from bio/score.js
  const outRows=sortedF.filter(isOut);
  /* Only the guides the reader asked for are shown by default. A final table
     lists every guide that survived the gate - 14 on HMMR exon 7 - and the 3
     chosen sat in the first rows with eleven reserves below, which is what the
     reader scrolled past to get to the next step. The reserves and the
     rejected ones are folded, each behind its own button, and none of it is
     removed: the exports read S.final, not the rows drawn here. */
  const isTopG=g=>!!(g.finalRank&&g.finalRank<=S.cfg.n);
  const backRows=sortedF.filter(g=>!isOut(g)&&!isTopG(g));
  const rows=sortedF.filter(g=>isOut(g)?S.finalShowOut:(isTopG(g)||S.finalShowBackup));
  const body=rows.map(g=>{
    const top=g.finalRank&&g.finalRank<=S.cfg.n;
    const out=setAside(g);
    // The reason rides on the verdict chip itself, keyboard-reachable like the
    // other tips. data-tip (literal) rather than data-tipkey (lookup): the text
    // is this guide's own numbers.
    const w=` data-tip="${esc(verdictWhy(g,fr))}" tabindex="0"`;
    const v=g.notScored
      ? `<span class="chip c-mut"${w}>${fr?"non évalué":"not assessed"}</span>`
      : g.gateFail
      ? `<span class="chip c-fail"${w}>${fr?"écarté":"rejected"} ${g.gateFail}</span>`
      : (top
          ? `<span class="chip c-pass"${w}>${fr?`Choix n° ${g.finalRank}`:`Choice #${g.finalRank}`}</span>`
          : `<span class="chip c-mut"${w}>${fr?"réserve":"backup"}</span>`)
        +(g.unverified?` <span class="chip c-warn">G1 ${fr?"partiel":"partial"}</span>`:"")
        +(g.exonN?` <span class="chip ${(g.exonTop||g.exonTopPick)?"c-warn":"c-mut"}" data-tip="${esc(
            (g.exonGenes&&g.exonGenes.length)
            ? (fr?`Cibles hors cible dans la séquence codante de ${exonList(g,true)}. Entre parenthèses : le CFD du site, puis sa distance en mésappariements. Le CFD est ce qui compte — un site à 4 MM scoré 0,55 est plus susceptible d'être coupé qu'un site à 3 MM scoré 0,02, et Fu et al. 2013 ont mesuré des coupures jusqu'à cinq mésappariements. Dans une famille de paralogues c'est l'écueil principal : les sites se concentrent dans le paralogue à cause de la conservation de séquence, et vous pouvez obtenir un knock-out propre du gène visé accompagné d'une édition du gène auquel vous le comparez. Vérifiez ces loci par séquençage avant d'interpréter le phénotype.${g.exonTop?" Cette pastille est colorée parce que ce guide porte le pire site exonique de tout le classement — c'est relatif, pas un seuil absolu." : g.exonTopPick?" Cette pastille est colorée parce que ce guide porte le pire site exonique parmi ceux proposés à la commande. Une réserve plus bas dans le tableau en porte un pire encore." : " Pastille neutre : à ce seuil, pratiquement tout guide d'un exon réel porte au moins un site exonique. Ce qui départage, c'est le CFD du pire d'entre eux."} Ce guide est classé après tous les guides sans cible exonique, et à score équivalent après ceux dont le pire site score plus bas.`
                 :`Off-target sites in the coding sequence of ${exonList(g,false)}. In brackets: the site's CFD, then its mismatch distance. The CFD is what matters — a 4 MM site scoring 0.55 is likelier to be cut than a 3 MM site scoring 0.02, and Fu et al. 2013 measured cleavage at up to five mismatches. In a paralogous family this is the main trap: sites concentrate in the paralogue because of sequence conservation, so you can get a clean knockout of your target plus an edit in the gene you are comparing it against. Sequence those loci before interpreting the phenotype.${g.exonTop?" This chip is coloured because this guide carries the worst exonic site in the whole ranking — relative, not an absolute threshold." : g.exonTopPick?" This chip is coloured because this guide carries the worst exonic site among those offered to order. A backup further down the table carries a worse one." : " Neutral chip: at this floor virtually every guide in a real exon carries at least one exonic site. What separates them is the CFD of the worst one."} This guide ranks after every guide with no exonic off-target, and at equal score after those whose worst site scores lower.`)
            : (fr?`${g.exonN} cible(s) hors cible en séquence codante, gène non nommé par le fichier CRISPOR. Ce guide est classé après tous les guides sans cible exonique : un indel dans la CDS d'un autre gène produit un second knock-out dont vous ne saurez rien.`
                 :`${g.exonN} off-target site(s) in coding sequence, gene not named by the CRISPOR file. This guide ranks after every guide with no exonic off-target: an indel in another gene's CDS is a second knockout you will not know about.`)
          )}" tabindex="0">${exonLabel(g,fr)}</span>`:"");
    /* Every hit, worst CFD first, each with its score. A gene named without a
       number reads the same at CFD 0.00 as at 0.55, and those are opposite
       facts. Nothing is dropped silently: when the chip cannot show them all
       it says how many it is holding back. */
    const ctxc=ctxChips(g,fr);
    const picked=!out&&g.spacer===S.sel;
    return `<tr class="${out?"dead":(top?"sel":"")}${picked?" picked":""}${out?"":" pickable"}"${out?"":` data-pick="${g.spacer}"`}>
      <td class="num-c">${g.finalRank||"—"}${g.tier&&S.tieMax>1?`<span class="chip c-mut" style="margin-left:5px" data-tip="${esc(fr?`Niveau ${g.tier}. Les guides d'un même niveau sont séparés par moins de ${TIER_NOISE} points sur 100, ce qui est en dessous de la résolution des prédicteurs : leur ordre relatif n'est pas une information. Mesuré sur un exon réel (tools/sensitivity.mjs, graine fixe, 4 000 tirages) : en faisant varier d'un quart les pondérations du score, l'ordre de deux guides séparés de moins de deux points s'inverse dans 17 % des tirages, 7 % entre deux et quatre points, 2 % entre quatre et six, et plus aucune inversion au-delà de huit points. L'identité du guide classé premier change dans 52 % des tirages, alors que l'ensemble des guides retenus, lui, ne bouge jamais (0 %). Choisissez à l'intérieur d'un niveau sur un autre critère — position dans l'exon, variants, répétitions, facilité de validation.`:`Tier ${g.tier}. Guides in the same tier are separated by less than ${TIER_NOISE} points out of 100, below the resolution of the predictors: their relative order is not information. Measured on a real exon (tools/sensitivity.mjs, fixed seed, 4,000 draws): varying the score's weights by a quarter flips the order of two guides less than two points apart in 17 % of draws, 7 % between two and four points, 2 % between four and six, and none at all beyond eight points. Which guide ranks first changes in 52 % of draws, while the set of kept guides never moves (0 %). Choose within a tier on another criterion — position in the exon, variants, repeats, ease of validation.`)}" tabindex="0">T${g.tier}</span>`:""}</td>
      <td class="num-c"><b>${g.notScored?"—":g.S.toFixed(1)}</b></td>
      <td class="seq">${g.needG?'<span style="color:var(--warn)">g</span>':''}${g.spacer}</td>
      <td class="seq pam">${g.pam}</td><td class="seq">${g.strand}</td>
      <td class="num-c">${fmt(g.rs2)}</td><td class="num-c">${fmt(g.cfd)}</td><td class="num-c">${fmt(g.mit)}</td>
      <td class="num-c">${fmt(g.oofFinal)}</td>
      <td class="num-c">${g.fs==null?(g.fsPending?"…":"—"):g.fs.toFixed(0)}</td>
      <td class="num-c">${g.mm?g.mm.join("/"):(g.offTotal!=null?"Σ "+g.offTotal:"—")}</td>
      <td class="wrapv">${v}${ctxc?" "+ctxc:""}</td>
      <td class="num-c">${out?"":`<button class="mini-btn pick${picked?" on":""}" data-pick="${g.spacer}" type="button" aria-pressed="${picked}"
          title="${fr?"Vérifier ce guide, puis concevoir ses amorces Sanger et RT-qPCR plus bas":"Check this guide, then design its Sanger and RT-qPCR primers below"}">${picked?(fr?"Choisi":"Chosen"):(fr?"Valider":"Validate")}</button>`}</td></tr>`;
  }).join("");
  const hk=["f.rank","f.S","g.spacer","g.pam","g.strand","f.rs2","f.cfd","f.mit","g.oof","f.fs","f.mm","f.verdict","f.handoff"];
  // Verdict is the one column whose width is driven by data (paralogue names).
  const hcls=["","","","","","","","","","","","wrapv",""];
  /* Counted separately, because "rejected" and "not assessed" are different
     verdicts and a button that merges them under one word would be lying. */
  const nGate=outRows.filter(g=>g.gateFail).length, nUn=outRows.filter(g=>g.notScored).length;
  const outLabel=fr
    ? (nGate&&nUn ? `${outRows.length} guides écartés ou non évalués`
      : nGate ? `${nGate} guide${sF(nGate)} écarté${sF(nGate)}`
      : `${nUn} guide${sF(nUn)} non évalué${sF(nUn)}`)
    : (nGate&&nUn ? `${outRows.length} rejected or unassessed guides`
      : nGate ? `${nGate} rejected guide${sE(nGate)}`
      : `${nUn} unassessed guide${sE(nUn)}`);
  const backBtn = backRows.length
    ? `<div class="row" style="margin-top:9px"><button class="btn ghost" id="finalBackup" type="button">${
        S.finalShowBackup ? (fr?`Masquer les ${backRows.length} autre${sF(backRows.length)} guide${sF(backRows.length)} classé${sF(backRows.length)}`
                                :`Hide the ${backRows.length} other ranked guide${sE(backRows.length)}`)
                          : (fr?`Afficher les ${backRows.length} autre${sF(backRows.length)} guide${sF(backRows.length)} classé${sF(backRows.length)}`
                                :`Show the ${backRows.length} other ranked guide${sE(backRows.length)}`)}</button>
       <span class="sorthint">${fr
         ? `Les ${S.cfg.n} guides demandés sont affichés ; les autres restent des réserves, classées dans le même ordre.`
         : `The ${S.cfg.n} guides you asked for are shown; the others stay as backups, ranked in the same order.`}</span></div>`
    : "";
  const outBtn = outRows.length
    ? `<div class="row" style="margin-top:9px"><button class="btn ghost" id="finalMore" type="button">${
        S.finalShowOut ? (fr?`Masquer les ${outLabel}`:`Hide the ${outLabel}`)
                       : (fr?`Afficher les ${outLabel}`:`Show the ${outLabel}`)}</button>
       <span class="sorthint">${fr
         ? `Ils restent dans le classeur « Tout le projet », avec leur verdict.`
         : `They stay in the “whole project” workbook, with their verdict.`}</span></div>`
    : "";
  $("finalWell").innerHTML=`<div class="well"><table><thead><tr>${head.map((h,i)=>th("final",i,h,hcls[i],hk[i])).join("")}</tr></thead><tbody>${body}</tbody></table></div>${sortHint()}
   ${backBtn}${outBtn}
   ${(()=>{
     /* What is wrong with the EXON, said where the ordering decision is made.
        These judgements apply identically to every guide inside one exon,
        which is why they never entered the ranking - and is exactly why the
        ranking cannot be the only thing on screen. Reported on HMMR exon 18:
        the exon table flagged it "risque" at step 2, the conclusion here read
        "Commandez les choix n° 1 à 3", and the same guide pasted into the
        guide-check tab came back "Inutilisable tel quel". One function now
        writes both, so they cannot say different things again.
        Placed FIRST, above every other note: a blocker found after the order
        has been read is a blocker found too late. */
     const ew=exonWords(S.exon,fr);
     if(!ew.blocking.length&&!ew.reservations.length) return "";
     const li=a=>a.map(t=>`<li>${t}</li>`).join("");
     const bad=ew.blocking.length;
     return `<div class="note ${bad?"fail":"warn"}">
       <b>${bad
         ? (fr?`L'exon ${S.exon.n} ne permet pas un knock-out par décalage de cadre.`
              :`Exon ${S.exon.n} cannot give a frameshift knockout.`)
         : (fr?`L'exon ${S.exon.n} se prête au knock-out, avec des réserves.`
              :`Exon ${S.exon.n} will work, with reservations.`)}</b>
       ${bad?`<ul style="margin:5px 0 0;padding-left:19px">${li(ew.blocking)}</ul>`:""}
       ${ew.reservations.length?`<div style="margin-top:5px">${fr?"Réserves":"Reservations"}<ul style="margin:3px 0 0;padding-left:19px">${li(ew.reservations)}</ul></div>`:""}
       ${(()=>{
         /* An exon in the NMD-escape zone is not the same kind of wrong as a
            cut in an untranslated region. The last exon is a deliberate target
            when the aim is to truncate a C-terminal domain rather than to
            silence the gene - so the note states the trade-off and leaves the
            decision where it belongs. A UTR cut has no such case: nothing is
            gained, the protein is untouched, and the sentence stays directive.
            The user's position, asked and answered: the reader may design on a
            risky exon knowingly; the tool's job is to make sure they know. */
         if(!bad||!(S.exon.cl>0&&S.exon.nmdRisk)) return "";
         return `<div style="margin-top:6px">${fr
           ? "Si vous visez une protéine tronquée plut\u00f4t qu'un gène éteint, c'est un choix défendable et vous pouvez poursuivre : un stop ici laisse un transcrit stable et une protéine amputée de son extrémité C-terminale. Pour une extinction, non."
           : "If you are after a truncated protein rather than a silenced gene, this is a defensible choice and you can go on: a stop here leaves a stable transcript and a protein missing its C-terminal end. For a knockout, it is not."}</div>`;
       })()}
       <div style="margin-top:6px">${bad
         ? (fr?"Le classement ci-dessus compare les guides <i>entre eux</i> dans cet exon ; il ne dit rien de l'exon. Pour une extinction, choisissez-en un autre à l'étape 2 avant de commander."
              :"The ranking above compares the guides <i>with each other</i> inside this exon; it says nothing about the exon. For a knockout, pick another one at step 2 before ordering.")
         : (fr?"Le classement ci-dessus compare les guides entre eux ; ces réserves valent pour tous."
              :"The ranking above compares the guides with each other; these reservations apply to all of them.")}</div>
     </div>`;
   })()}
   ${S.flat&&nOk>1?`<div class="note warn">${fr
     ?`<b>Ce classement ne sépare rien.</b> Tous les guides retenus tiennent dans moins de ${TIER_NOISE} points sur 100, soit en dessous de la résolution des prédicteurs d'efficacité. Prenez-les comme équivalents et départagez-les sur autre chose : position dans l'exon, variant commun ou répétition sous le protospacer, facilité de la PCR de validation.`
     :`<b>This ranking separates nothing.</b> Every kept guide falls within ${TIER_NOISE} points out of 100, below the resolution of the efficiency predictors. Treat them as equivalent and choose on something else: position in the exon, a common variant or repeat under the protospacer, ease of the validation PCR.`}</div>`:""}
   ${(()=>{
     /* How many guides there ARE to order, not how many were asked for. This
        read "Commandez les choix n° 1 à ${S.cfg.n}" whatever survived, so an
        exon that yielded two guides out of three requested told the reader to
        order a choice n° 3 that is not in the table - with the note just below
        correctly saying "Seulement 2 guides exploitables sur les 3 demandés".
        Two sentences on one screen, disagreeing about what exists.
        The spare-guide clause goes with it: there is no reserve in a list of
        one, and the remark about rejected guides is for a reader who can see
        some. Each part is now shown only when it is true. */
     const nOrder=Math.min(S.cfg.n,nOk);
     if(!nOrder) return "";
     const order=nOrder>1
       ? (fr?`Commandez les choix n° 1 à ${nOrder}.`:`Order choices 1 to ${nOrder}.`)
       : (fr?`Commandez le choix n° 1.`:`Order choice 1.`);
     /* "Choix n° 1, 2, 3" reads as a podium, and this tool's own measurement
        says it is not one: varying the weights by a quarter changes WHICH
        guide ranks first in 52 % of draws, while the set of kept guides never
        moves (tools/sensitivity.mjs). Inside one tier that is true by
        construction - a tier spans less than the resolution of the
        predictors - so when the guides being ordered share the top tier, the
        numbering is a way to refer to a row, not a preference. Said here
        rather than left to the tier chip, because this is the sentence the
        reader acts on.
        Not when S.flat already fired: that note says the same thing about the
        whole list, and two notes saying it is worse than one. */
     /* From S.final, not from the SORTED rows: the table can be sorted by any
        column, and "the first few" must mean the first few by rank, not
        whatever the reader clicked. The count and the decision come from
        js/bio/score.js, so that the harness checking this sentence can ask
        what it should say instead of working it out a second time. */
     const {tied,say:sayLevel}=tierTie(S.final,nOrder,S.flat);
     const level=sayLevel
       ? (fr?` Les ${tied} premiers sont au même niveau : à moins de ${TIER_NOISE} points sur 100, leur ordre relatif n'est pas une information. Départagez-les sur la position dans l'exon, un variant ou une répétition sous le protospacer, ou la facilité de la PCR de validation.`
            :` The first ${tied} share one tier: within ${TIER_NOISE} points out of 100, their relative order is not information. Choose between them on position in the exon, a variant or repeat under the protospacer, or ease of the validation PCR.`)
       : "";
     const spare=nOrder>1
       ? (fr?" Les prédicteurs on-target sont faibles : la réserve existe pour ça."
            :" On-target predictors are weak: that is what the spares are for.")
       : (fr?" C'est le seul guide retenu ici, donc sans réserve si celui-ci échoue."
            :" It is the only guide kept here, so there is no spare if it fails.");
     const out=outRows.length
       ? (fr?" Un score S élevé en face d'un guide écarté montre seulement ce que vous auriez choisi sans contrôle des off-targets."
            :" A high S next to a rejected guide shows only what you would have picked without an off-target check.")
       : "";
     return `<div class="note">${order}${level}${spare}${out}</div>`;
   })()}
   ${floor.length?`<div class="note warn">${fr
     ?`<b>Le meilleur guide de cette liste est faible dans l'absolu.</b> Le score S classe les guides les uns par rapport aux autres : le premier affiche toujours 100, même quand tout l'exon est mauvais. Ici ${floor.join(", et ")}. Essayez un autre exon avant de commander celui-ci. À noter que ce constat ne s'appuie pas sur le score d'efficacité RS2 : les prédicteurs on-target ne corrèlent que faiblement avec l'activité mesurée (r = 0,04 à 0,20 sur 430 guides, Labuhn et al. 2017), donc aucun seuil n'est appliqué dessus.`
     :`<b>The best guide in this list is weak in absolute terms.</b> The S score ranks guides against each other: the top one always reads 100, even when the whole exon is poor. Here ${floor.join(", and ")}. Try another exon before ordering this one. Note this verdict does not rest on the RS2 efficiency score: on-target predictors correlate only weakly with measured activity (r = 0.04 to 0.20 across 430 guides, Labuhn et al. 2017), so no threshold is applied to it.`}</div>`:""}
   ${short?`<div class="note warn">${fr
      ?`<b>Seulement ${nOk} guide${sF(nOk)} exploitable${sF(nOk)} sur les ${S.cfg.n} demandés</b> dans l'exon ${S.exon.n}. Les prédicteurs d'efficacité étant faibles, un guide unique est un pari. Exons alternatifs les mieux notés : ${altEx.map(e=>`<b>exon ${e.n}</b> (score ${e.score.toFixed(2)}, ${e.cl} pb codantes, ${e.nTx}/${e.nTot} transcrits)`).join(", ")}. Cliquez la ligne correspondante dans le tableau de l'étape 2 pour y basculer.`
      :`<b>Only ${nOk} usable guide${sE(nOk)} out of the ${S.cfg.n} requested</b> in exon ${S.exon.n}. Efficiency predictors being weak, a single guide is a gamble. Best-scoring alternative exons: ${altEx.map(e=>`<b>exon ${e.n}</b> (score ${e.score.toFixed(2)}, ${e.cl} coding bp, ${e.nTx}/${e.nTot} transcripts)`).join(", ")}. Click that row in the step 2 table to switch.`}</div>`:""}
   ${nNot?`<div class="note warn">${fr?`<b>${nNot} guide${sF(nNot)} non évalué${sF(nNot)}.</b> ${nNot>1?"Ils ne figurent":"Il ne figure"} pas dans le tableau collé, donc ${nNot>1?"leur":"sa"} spécificité est inconnue — ce n'est pas un rejet. Collez le tableau CRISPOR complet pour ${nNot>1?"les départager":"le classer"}.`:`<b>${nNot} guide${sE(nNot)} not assessed.</b> ${nNot===1?"It is":"They are"} absent from the pasted table, so ${nNot===1?"its":"their"} specificity is unknown — this is not a rejection. Paste the full CRISPOR table to rank ${nNot===1?"it":"them"}.`}</div>`:""}`;
  const fb=$("finalMore");
  if(fb) fb.onclick=()=>{ S.finalShowOut=!S.finalShowOut; renderFinal(); };
  const bb=$("finalBackup");
  if(bb) bb.onclick=()=>{ S.finalShowBackup=!S.finalShowBackup; renderFinal(); };
  $("exportRow").hidden=false;
  renderMap();
  forecastShortlist();
}

/* FORECasT for the guides that will actually be ordered.
 *
 * Not for the whole scan: a gene scan produces hundreds of guides and each one
 * costs about a quarter of a second, which would freeze the tab for a minute.
 * The shortlist is the handful the user is choosing between, so the better
 * grounded number lands exactly where the decision is made, for about a second
 * of work. Runs once per guide and leaves the ranking alone - the order was
 * computed before this column existed and does not move under the reader. */
let fcRun=0;
async function forecastShortlist(){
  const run=++fcRun;
  const nz=NUC((S.cfg&&S.cfg.nuc)||"wt");
  if(appliesTo(nz)||!S.seq) return;
  const todo=S.final.filter(g=>g.finalRank&&g.finalRank<=S.cfg.n&&g.fs===undefined);
  if(!todo.length) return;
  todo.forEach(g=>{g.fsPending=true;});
  for(const g of todo){
    if(run!==fcRun) return;            // a newer render superseded this one
    try{
      const f=await forecastScanned(S.seq,S.seqStart,g,nz);
      g.fs=f?f.frameshift:null;
    }catch(e){ g.fs=null; }
    g.fsPending=false;
  }
  if(run===fcRun&&S.final.length) renderFinal();
}

const fmt=v=>v==null?"—":(typeof v==="number"?v.toFixed(0):v);
