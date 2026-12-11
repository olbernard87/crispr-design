import {LOCUS_PAD, bestExon, buildExonModel} from "../bio/model.js";
import {clearNear, noGeneFound} from "../ui/genes.js";
import {NUC, crisporUrl, pamCovers, pamRegex, tRun} from "../bio/nucleases.js";
import {GC, RC, baeOOF, cleanSeq} from "../bio/seq.js";
import {appliesTo, explainIndel, forecastGuide} from "../bio/forecast.js";
import {CFD_MIN} from "../bio/score.js";
import {exonView, guideRows, guidesExport, lookupRow, metaMismatch, offtargetExport, offtargetRows, readMeta, targetWithPam} from "../bio/crispor-rows.js";
import {ownExport} from "../io/crispor.js";
import {fileToText} from "../io/crispor.js";
import {$, copy, esc, needGene, say} from "../core/dom.js";
import {F, assemblyWords, badLetters, coord, exonWords, specWords} from "../core/i18n.js";
import {S} from "../core/state.js";
import {xlRow} from "../io/export.js";
import {dropZone, showClear, showName, wireClear, wireDrop} from "../ui/dropzone.js";
import {exonFloorField, wireExonFloor} from "../ui/exon-floor.js";
import {canonSymbol, gencodeTx, jget, locateGene, refseqTx} from "../data/ucsc.js";

/* How a T run reads depends on delivery, exactly as gates() decides it on
   the Design tab: a Pol-III terminator cannot apply to a synthetic sgRNA
   where no transcription happens, and Gao 2017 / Chey 2025 put full
   termination at T>=6, not at the four T the old flat /TTTT/ test used. */
export function tRunCell(tr,u6,fr,chip){
  if(tr<4) return chip("c-pass",`T${tr} max`);
  if(!u6)  return `T${tr} ${chip("c-pass",fr?"sans objet en RNP":"irrelevant with RNP")}`;
  if(tr>=6) return `T${tr} ${chip("c-fail",fr?"terminateur Pol-III":"Pol-III terminator")}`;
  return `T${tr} ${chip("c-warn",fr?"terminateur partiel":"partial terminator")}`;
}

/** Every index at which `needle` occurs in `hay`, overlaps included. */
export function allIdx(hay,needle){
  const out=[];
  if(!needle) return out;
  for(let i=hay.indexOf(needle);i>=0;i=hay.indexOf(needle,i+1)) out.push(i);
  return out;
}

/* The CRISPOR search, said twice: a user asked why the site sends them to
 * CRISPOR twice and whether it is the same off-target search. It is. Step 4 of
 * the Design flow submits the whole exon window in one go, so the ranking gets
 * a score for every candidate; this block submits ONE protospacer, the same
 * measurement asked about a single guide - and the only route for a guide the
 * site never designed. The internal note at the old call site already said "it
 * is the same errand"; this puts it in front of the reader.
 * `hadStep4` is whether a step-4 Guides file is actually in hand (S.fileGuides),
 * not which tab is open: this one block renders both inside the Design flow and
 * as the standalone tab. With a file in hand it can be reused here if it covers
 * this guide; the page refuses one whose interval does not - the drop handler's
 * own message reads "ne recouvre pas ce guide" / "does not overlap this guide",
 * and this copy stays consistent with each language's verb. With no step-4 file
 * the reuse offer is dropped and only the refusal rule is stated, so the
 * standalone context never claims a step 4 that did not happen, and the Design
 * context never pretends the file is absent. Pure, so both readings are
 * testable without a DOM. */
export const crisporSamePass=(fr,hadStep4)=>fr
  ? `C'est la même mesure qu'à l'étape off-targets du flux Design, posée un protospacer à la fois plutôt que sur une région — et c'est aussi la seule voie pour un guide que ce site n'a pas dessiné. ${hadStep4
      ? "Le fichier Guides déjà chargé à l'étape 4 convient ici si son intervalle recouvre ce guide ; sinon la page le refuse."
      : "Un fichier Guides dont l'intervalle ne recouvre pas ce guide est refusé."}`
  : `This is the same measurement as the Design flow's off-target step, asked one protospacer at a time rather than as a region — and it is also the only route for a guide this site never designed. ${hadStep4
      ? "The Guides file already loaded in step 4 can be dropped here if its interval overlaps this guide; otherwise the page refuses it."
      : "A Guides file whose interval does not overlap this guide is refused."}`;

/* How to READ the predicted-repair table, which a user asked for and the page
 * never gave - it explained the VALUE of the model (R=0.81, cell lines, the two
 * blocks below the table) but not how to read a row. Six things, kept to one
 * dense paragraph: a row is one outcome of a DISTRIBUTION, not a step; its %
 * is the predicted share of edited alleles with exactly that outcome, not an
 * edit-success probability and not a measured frequency; the complement at THIS
 * guide's frameshift says how many alleles keep frame, with the bulk-vs-clone
 * consequence; a dominant spectrum genotypes more cleanly than a flat one, and
 * a high overall frameshift whose single likeliest outcome is in-frame is the
 * trap; and the Bae line answers the same question by a cruder heuristic, which
 * is why FORECasT sits above it and wins a disagreement. The dash case is not
 * handled here: it is the verdict row and the fcWhy note that say why there is
 * no number, so this text only exists where a number does.
 * `frameshift` is this guide's FORECasT value; the in-frame complement is
 * 100-frameshift, computed here so it is right at every value - including the
 * 70-99 band where the verdict note is silent - and never a typed number, so
 * tools/prose.mjs stays satisfied. */
export const forecastReading=(fr,frameshift)=>{
  const inFrame=(100-frameshift).toFixed(0), fs=frameshift.toFixed(0);
  return fr
    ? `Chaque ligne est une issue de réparation possible, pas une étape : le pourcentage est la part prédite des allèles édités portant exactement ce résultat — ni une probabilité que l'édition réussisse, ni une fréquence mesurée dans vos cellules. À ${fs} % de décalage du cadre, environ ${inFrame} % des allèles édités restent en phase et peuvent coder une protéine encore fonctionnelle : en population bulk c'est un mélange, sur un clone chaque allèle se génotype à part. Un spectre dominé par une seule issue se génotype plus proprement qu'un spectre plat ; méfiez-vous d'un décalage global élevé dont l'issue la plus probable reste pourtant en phase, et quand cette ligne et le score de Bae plus haut divergent, c'est FORECasT, modèle entraîné placé au-dessus de l'heuristique, qui prime.`
    : `Each row is one possible repair outcome, not a step: the percentage is the predicted share of edited alleles carrying exactly that outcome — neither a probability that the edit succeeds nor a frequency measured in your cells. At ${fs} % frame shift, about ${inFrame} % of edited alleles stay in frame and may still code a working protein: in bulk it is a mixture, in a clone each allele is genotyped separately. A spectrum dominated by one outcome genotypes more cleanly than a flat one; beware a high overall frame shift whose single most likely outcome stays in frame, and when this line and the Bae score above disagree, FORECasT — a trained model placed above the heuristic — is the one that prevails.`;
};

/* Where a spacer sits, which PAM the genome actually carries beside it, and
 * where the enzyme cuts. All three depend on the nuclease: the PAM can be 3'
 * (Cas9) or 5' (Cas12a) of the protospacer, the spacer is 20, 21 or 23 nt,
 * and the cut offset differs. This was hard-coded to SpCas9 - slice(pos+20,
 * pos+23) and pos+17 - so a SaCas9 or Cas12a guide was told it had no PAM
 * and was given a cut site in the wrong place.
 *
 * Kept separate from revLookup, and exported, so it can be round-tripped
 * against scanPAM, which derives the same coordinates independently.
 */
export function guideGeom(dna,spacer,nucKey){
  const nz=NUC(nucKey), SL=nz.spacer, PL=nz.pam.length;
  const fwd=allIdx(dna,spacer), rev=allIdx(dna,RC(spacer));
  const nHits=fwd.length+rev.length;
  if(!nHits) return null;
  const plus=fwd.length>0, pos=plus?fwd[0]:rev[0];
  const pam=plus
    ? (nz.side===3 ? dna.slice(pos+SL,pos+SL+PL) : dna.slice(Math.max(0,pos-PL),pos))
    : (nz.side===3 ? RC(dna.slice(Math.max(0,pos-PL),pos)) : RC(dna.slice(pos+SL,pos+SL+PL)));
  /* nz.cut is the offset of the cut from the spacer's own 5' end, so on the
     minus strand it is measured back from the far end of the footprint - but
     it counts a BOUNDARY between two bases, not a base, so the reflection is
     SL-cut and not SL-1-cut. This line was the fourth copy of that same
     off-by-one: js/bio/nucleases.js had it in scanPAM and in identifySite,
     verify.js reproduced it from its own derivation, and the round-trip
     assertion in tools/test.mjs compared two of the four and passed. Four
     agreeing derivations of one misconception. What broke the tie was a
     sequence holding a single bond reachable from both strands: the two
     guides named 17 and 16. */
  const cutLocal=plus ? pos+nz.cut : pos+SL-nz.cut;
  return {plus,pos,pam,cutLocal,nHits,fwd,rev,
          validPam:pam.length===PL&&pamRegex(nz.pam).test(pam)};
}

/* The two CRISPOR files, read into S.revSpec.

   Parsing lives in js/bio/crispor-rows.js, shared with the Design flow, so a
   column CRISPOR renames is recognised in one place rather than two. What is
   specific here is the MATCH: one pasted spacer looked up in a file built for
   a whole exon, on either strand, and the three states that follow from it.

   The result is kept in state rather than in the DOM because this panel is
   rebuilt on every render and on every language switch. */
/* S.revSpec with its off-target entry read at the floor in force. Shallow
   copies only: two objects, so nothing downstream can write the floored view
   back over the raw sites. */
function flooredSpec(sp){
  if(!sp||!sp.ot) return sp;
  return Object.assign({},sp,{ot:Object.assign({},sp.ot,exonView(sp.ot,S.exonMin))});
}

/* WHICH file established each check, so that removing one can undo it.
   These two flags were merged into a single shared object and never reset:
   load a Guides file carrying "# Genome: hg38", remove it, and the verdict
   went on saying the assembly had been checked on the strength of a file
   that was no longer there. Same shape as the PAM field one round earlier -
   one field, two files - and the removal path is the half that fix missed.
   Kept per slot and merged on read, so the consumer in js/core/i18n.js
   still sees one object and nothing downstream changes. Found by an outside
   review. */
const mergeChecked=q=>({
  genome:!!((q.checkedGuides&&q.checkedGuides.genome)||(q.checkedOfft&&q.checkedOfft.genome)),
  locus :!!((q.checkedGuides&&q.checkedGuides.locus )||(q.checkedOfft&&q.checkedOfft.locus ))
});

function bindSpecFiles(target,specId){
  /* S.rev.spacer, not a slice of `target`. The caller hands spacer+pam in
     that fixed order whatever the enzyme - it is what the copy button offers
     - so deriving the spacer back out of it needs the opposite rule from the
     one a CRISPOR column needs, and a 23 nt Cas12a guide came back shifted by
     its PAM. The bare spacer is already carried, and it is the only thing
     here that is the spacer by construction rather than by arithmetic.
     (A plain slice(0,20) stood here before, which cut 21 nt SaCas9 and 23 nt
     Cas12a guides down to a sequence no file ever carried - the same defect
     js/tabs/primers.js and js/tabs/qpcr.js already note.) */
  const nucKey=(S.rev&&S.rev.nuc)||($("revNuc")&&$("revNuc").value);
  const spacer=(S.rev&&S.rev.spacer)
            ||String(target||"").toUpperCase().replace(/[^ACGT]/g,"");
  /* The PAM goes in, exactly as js/io/crispor.js passes it on the Design
     side. It did not, and metaMismatch's PAM branch requires want.pam to
     run at all - so this tab accepted a file computed under NGG as the
     specificity of an SpG or SpRY guide, whose PAM is NGN or NRN. The
     on-target matches either way, because an NGG site is also an NGN site,
     so no sequence check can see it; what was never searched is most of the
     off-target space. The Design flow refused that file and this one took
     it. Found by an outside review. */
  const want=S.rev?{species:S.rev.species,chrom:S.rev.chrom,
                    from:S.rev.gStart,to:S.rev.gEnd+1,
                    pam:NUC(nucKey).pam}:null;
  const take=async (file,kind)=>{
    if(!file) return;
    const sp=S.revSpec||(S.revSpec={loaded:false,row:null,ot:null,cfdMin:CFD_MIN});
    try{
      const txt=await fileToText(file);
      if(ownExport(txt)){ say("stRev",(fr)=>fr
        ?"Ce fichier est un export de ce site, pas un r\u00e9sultat CRISPOR."
        :"That file is an export from this site, not a CRISPOR result.",true); return; }
      const meta=readMeta(txt.split(/\r?\n/));
      const bad=metaMismatch(meta,want);
      /* Three kinds, three sentences. With only two, a PAM refusal fell into
         the locus branch and read "describes undefined:NaN-NaN", which tells
         the reader nothing about the one thing that was wrong. The wording
         for it is the dictionary's, the same one the Design side prints. */
      if(bad){ say("stRev",(fr)=>bad.kind==="genome"
        ? (fr?`Ce fichier a \u00e9t\u00e9 calcul\u00e9 sur ${bad.got}, pas sur ${bad.want}.`
             :`That file was computed on ${bad.got}, not on ${bad.want}.`)
        : bad.kind==="pam"
        ? F().wrongPam(bad.got,bad.want,NUC(nucKey).label)
        : (fr?`Ce fichier d\u00e9crit ${bad.got.chrom}:${coord(bad.got.from)}\u2013${coord(bad.got.to)}, qui ne recouvre pas ce guide.`
             :`That file describes ${bad.got.chrom}:${coord(bad.got.from)}\u2013${coord(bad.got.to)}, which does not overlap this guide.`),true);
        return; }
      /* The wrong one of CRISPOR's two files, in either slot. Both carry a
         column named after the guide, so each reader found something to read
         in the other's file and said nothing: the Off-targets export, taken
         as a table of guides, had its per-site cfdOfftargetScore read as the
         guide's specificity and silently turned a verdict. A file is refused
         by what it IS, before either reader is asked. */
      if(kind==="guides"&&offtargetExport(txt)){
        say("stRev",(fr)=>F().slotOt,true); return; }
      if(kind!=="guides"&&guidesExport(txt)){
        say("stRev",(fr)=>F().slotGuides,true); return; }
      /* And a file of the right kind that yields nothing still has to say so.
         Both readers answer null for "header only" exactly as they do for
         "unreadable", and both answers were dropped on the floor here, which
         left the zone reading "Loaded" over a verdict computed without it. */
      if(kind==="guides"){
        const m=guideRows(txt,nucKey);
        if(!m||!m.size){ say("stRev",(fr)=>F().noRows,true); return; }
        sp.row=lookupRow(m,spacer,nucKey);
      } else {
        const agg=offtargetRows(txt,nucKey);
        if(!agg||!Object.keys(agg).length){ say("stRev",(fr)=>F().noRows,true); return; }
        sp.ot=lookupRow(agg,spacer,nucKey);
      }
      /* WHICH check was possible, not merely that none complained:
         metaMismatch answers null both for a file that matches and for a file
         with no header to match against, and those two must not look alike. */
      sp[kind==="guides"?"checkedGuides":"checkedOfft"]={
        genome:!!meta.genome,
        locus:/^chr[\w.]+:[\d,]+[-\u2013][\d,]+/.test(meta.position||"")
      };
      sp.checked=mergeChecked(sp);
      /* The PAM this file was searched under, kept PER SLOT so that changing
         the nuclease later can be judged rather than assumed.
         It was one shared field, and there are two files: loading an
         off-targets export - which carries no "# PAM" header - wrote null
         over what the guides file had recorded, and the retention check
         below reads that field, so an incompatible first file survived a
         widening it should not have survived. The first file alone behaved;
         a second file concealed it. Found by an outside review, one day
         after the single-file case was fixed. */
      sp[kind==="guides"?"pamGuides":"pamOfft"]=meta.pam||null;
      sp.loaded=true;
      sp.forGuide=specId;
      if(kind==="guides") sp.nameGuides=file.name; else sp.nameOfft=file.name;
      say("stRev","");
      /* Keep the zone the user just used where it is on screen. The redraw
         inserts the table, the verdict and the FORECasT block ABOVE this
         block, so the page grows by several hundred pixels above the current
         scroll position and the zone drops out of view - measured in Chrome
         on a 949 px window: the Off-targets zone went from 434 px to 1325 px
         while the page grew 919 px, which reads as the page jumping to the
         top. The scroll is shifted by exactly what the anchor moved, so the
         zone stays put and the new content appears above it.
         Measured around the redraw rather than computed from the page height:
         the two differ whenever anything below also changes size. */
      /* ...until the SECOND file lands. With both files in, the verdict is
         complete - the Guides file carries CFD and MIT, the Off-targets file
         the per-mismatch breakdown and the exonic hits - and there is nothing
         left to drop on, so holding the reader at an empty drop zone keeps
         them away from the answer they just finished asking for. Reported:
         "when the two files are uploaded, go up to the conclusion table".
         Judged on the FILE NAMES, not on sp.row/sp.ot: a file that parsed but
         matched no row is still a file the reader has finished supplying. */
      const both=!!(sp.nameGuides&&sp.nameOfft);
      const anchorId=kind==="guides"?"revDropGuides":"revDropOt";
      const a0=$(anchorId), before=(!both&&a0)?a0.getBoundingClientRect().top:null;
      if(S.revDraw) S.revDraw();
      if(both){
        const t=$("revTable");
        if(t&&t.scrollIntoView) t.scrollIntoView({block:"start"});
      }else if(before!=null){
        const a1=$(anchorId);
        if(a1) window.scrollBy(0,Math.round(a1.getBoundingClientRect().top-before));
      }
    }catch(e){ say("stRev",(fr)=>fr?"Fichier illisible.":"File could not be read.",true); }
  };
  const g=$("revCrisporFile"), o=$("revOtFile");
  if(g) g.onchange=ev=>take(ev.target.files&&ev.target.files[0],"guides");
  if(o) o.onchange=ev=>take(ev.target.files&&ev.target.files[0],"offt");
  /* Dragged as well as clicked, like the Design tab. Bound on every draw
     because the markup is rebuilt each time and the listeners go with the
     nodes they were attached to. */
  wireDrop($("revDropGuides"),f=>take(f,"guides"));
  wireDrop($("revDropOt"),f=>take(f,"offt"));
  /* The names live INSIDE the zones now, where the Design tab puts them,
     instead of on a line underneath. S.revSpec.names is the order they were
     loaded in, which is not necessarily guides-then-off-targets, so each
     zone is given its own name rather than a share of one list. */
  const fr=S.lang==="fr", sp=S.revSpec;
  showName("revGuidesName",sp&&sp.nameGuides,fr);
  showName("revOtName",sp&&sp.nameOfft,fr);
  /* Removing a file takes what it said with it. Drop the last one and the
     table and the conclusion go back behind the gate, because the verdict
     they carried came from the file that is no longer there. */
  const forget=kind=>{
    const q=S.revSpec; if(!q) return;
    /* Everything that slot recorded, not merely its rows and its name. The
       PAM and the genome/locus checks outlived the file they came from, so a
       later nuclease change judged the REMAINING file on the departed one's
       header and dropped it. Found by an outside review. */
    if(kind==="guides"){ q.row=null; q.nameGuides=null; q.pamGuides=null; q.checkedGuides=null; }
    else { q.ot=null; q.nameOfft=null; q.pamOfft=null; q.checkedOfft=null; }
    q.checked=mergeChecked(q);
    if(!q.row&&!q.ot) S.revSpec=null;
    else q.loaded=!!(q.nameGuides||q.nameOfft);
    if(S.revDraw) S.revDraw();
    say("stRev",(fr)=>fr?"Fichier retir\u00e9.":"File removed.");
  };
  wireClear("revClrGuides",()=>forget("guides"));
  wireClear("revClrOt",()=>forget("offt"));
  /* Same control, same S.exonMin, as the Design flow: one value for the site,
     because two that could disagree would be two answers to one question. */
  wireExonFloor("exonMinRev",()=>{ if(S.revDraw) S.revDraw(); });
  showClear("revClrGuides",!!(sp&&sp.nameGuides));
  showClear("revClrOt",!!(sp&&sp.nameOfft));
}

export async function revLookup(){
  const fr=S.lang==="fr";
  let gene=$("revGene").value.trim();
  const species=$("revSpecies").value;
  // Was $("annot"), a selector that lives on the Design tab and is hidden
  // while this one is open: the annotation source was being decided by a
  // control the user could not see from here.
  const annot=$("revAnnot").value;
  const deliv=$("revDeliv").value;
  const nucKey=$("revNuc").value, nz=NUC(nucKey);
  const SL=nz.spacer, PL=nz.pam.length, pamRe=pamRegex(nz.pam);
  /* Stripped of formatting, NOT of letters. These four handlers used to run
     .replace(/[^ACGT]/g,"") on the textarea, which deleted an N and spliced
     its flanks together - so everything downstream, identifySite included,
     searched for a molecule the user never pasted, and the refusal
     identifySite had been given could never fire. cleanSeq reports what it
     cannot place and the run stops on it. */
  const {seq:raw,bad:rawBad}=cleanSeq($("revSeq").value);
  $("revOut").innerHTML="";
  /* Cleared with the pane: a stale closure would redraw the PREVIOUS guide
     on the next language switch, which is the same stale-state defect the
     five other tabs were fixed for. */
  S.revDraw=null; S.rev=null;
  /* The loaded CRISPOR files survive a re-run of the SAME guide. Clearing
     them unconditionally was harmless while the table was drawn anyway - it
     only downgraded the verdict to "non évaluée" - but now that the table
     waits for a file, it blanked the whole page. The Délivrance and Nucléase
     selectors live on this tab precisely so a reader can watch the T-run and
     first-base rows change between two deliveries; re-dropping both files to
     do that is not a comparison. Identity is the gene, the spacer and the
     species, which is what the file is matched on: change any of them and it
     no longer describes what is on screen. */
  const specId=[gene,raw,species].join("|");
  /* ...and the nuclease, which the identity above deliberately leaves out so
     that the Delivrance and Nuclease selectors can be moved without
     re-dropping both files. For the PAM that reasoning does not hold: a file
     searched under NGG does not describe the off-target space of an NGN or
     NRN guide, so switching to one of those has to let it go. Containment,
     not equality - a WIDER search still covers a narrower nuclease, and
     keeping it is correct. The reason is recorded so the empty zone can say
     why it emptied rather than simply blanking. */
  S.revSpecDropped=null;
  if(S.revSpec&&S.revSpec.forGuide===specId){
    /* EVERY slot, not one field. The verdict on screen is built from both
       files together, so one of them being searched under a PAM this
       nuclease outgrows is enough to invalidate it; a slot that states no
       PAM says nothing either way and is left out of the judgement. */
    const want=NUC(nucKey).pam;
    const stale=["pamGuides","pamOfft"]
      .map(k=>S.revSpec[k])
      .filter(Boolean)
      .find(p=>!pamCovers(p,want));
    if(stale){
      S.revSpecDropped={got:stale,want,label:NUC(nucKey).label};
      S.revSpec=null;
    }
  }
  if(!(S.revSpec&&S.revSpec.forGuide===specId)) S.revSpec=null;
  if(!gene){ needGene("stRev"); return; }
  if(rawBad.length){ say("stRev",(fr)=>badLetters(fr,rawBad,"spacer"),true); return; }
  if(raw.length<SL){ say("stRev",(fr)=>fr?`Séquence trop courte : ${raw.length} nt utilisables, ${SL} minimum pour ${nz.label}.`:`Sequence too short: ${raw.length} usable nt, ${SL} required for ${nz.label}.`,true); return; }
  $("goRev").disabled=true;
  try{
    say("stRev",(fr)=>fr?`Recherche dans ${gene}…`:`Searching ${gene}…`);
    const loc=await locateGene(gene,species);
    if(!loc){ noGeneFound("stRev","revGene"); return; }
    const a=Math.max(0,loc.start-LOCUS_PAD), b=loc.end+LOCUS_PAD;
    const useRefseq=annot==="refseq";
    const tx=useRefseq
      ? (await refseqTx(gene,species,loc.chrom,a,b))
      : (await gencodeTx(gene,species,loc.chrom,a,b));
    // Only fall back if the first source was GENCODE; re-issuing the same
    // RefSeq query that just came back empty cannot return anything else.
    const tx2=tx.length?tx:(useRefseq?tx:await refseqTx(gene,species,loc.chrom,a,b));
    if(!tx2.length){ say("stRev",(fr)=>F().noCoding,true); return; }
    gene=canonSymbol(tx2,gene);
    /* Remembered only once the annotation has confirmed it, in the spelling
       the annotation uses - so the suggestion list never teaches a typo. */
    clearNear("revGene");
    const m=buildExonModel(tx2);
    const winA=Math.max(0,loc.start-2000), winB=loc.end+2000;
    const j=await jget("/getData/sequence",{genome:species,chrom:loc.chrom,start:winA,end:winB});
    const dna=String(j.dna||"").toUpperCase();

    /* How to read what was pasted. For a 3'-PAM nuclease the spacer is the
       first SL nt and anything after it is the PAM. Cas12a's PAM comes
       first, so "TTTV + spacer" would otherwise have four bases of PAM read
       as spacer. Rather than guess which the user meant, both readings are
       tried against the genome and the one that actually matches wins. */
    const readings=[{sp:raw.slice(0,SL), pamIn:(nz.side===3&&raw.length>=SL+PL)?raw.slice(SL,SL+PL):null}];
    if(nz.side===5&&raw.length>=SL+PL&&pamRe.test(raw.slice(0,PL)))
      readings.push({sp:raw.slice(PL,PL+SL), pamIn:raw.slice(0,PL)});

    /* "The one that matches" was not enough. For Cas12a both readings match:
       the first 23 bases of a genuine TTTV+spacer footprint occur in the
       genome too, being part of the same stretch - so the bare-spacer
       reading, which is first, won every time and the real spacer was never
       considered. The cut then came out 4 nt off and the PAM shown was
       whatever happened to sit beside the wrong window, flagged invalid.
       A reading whose PAM is valid is structurally the right one; locating
       alone only says the letters are present. Found by an outside review. */
    let spacer=readings[0].sp, givenPam=readings[0].pamIn, geom=null, fb=null;
    for(const rd of readings){
      const g=guideGeom(dna,rd.sp,nucKey);
      if(!g) continue;
      if(!fb) fb={sp:rd.sp,pamIn:rd.pamIn,g};
      if(g.validPam){ spacer=rd.sp; givenPam=rd.pamIn; geom=g; break; }
    }
    /* Nothing with a valid PAM: fall back to whatever did locate, so a guide
       pasted against the wrong nuclease still gets the page that explains
       why its PAM is unusable rather than "not found in this gene". */
    if(!geom&&fb){ spacer=fb.sp; givenPam=fb.pamIn; geom=fb.g; }
    if(!geom){
      say("stRev","");
      $("revOut").innerHTML=`<div class="note warn">${fr
        ?`<b>Séquence absente de ${gene}.</b> Les ${SL} premiers nucléotides (<span class="seq">${spacer}</span>, longueur attendue pour ${nz.label}) ne correspondent à aucune position du locus ${loc.chrom} (± 2 kb), sur aucun des deux brins. Soit le guide cible un autre gène, soit il contient une erreur de saisie, soit il vient d'une autre espèce, d'un autre assemblage — ou la nucléase choisie n'est pas la bonne, auquel cas la longueur de spacer lue ici est fausse. Pour une recherche sur le génome entier, passez par CRISPOR : aucun navigateur ne peut le faire seul.`
        :`<b>Sequence not found in ${gene}.</b> The first ${SL} nucleotides (<span class="seq">${spacer}</span>, the spacer length ${nz.label} expects) match no position in the ${loc.chrom} locus (± 2 kb), on either strand. Either the guide targets another gene, or it contains a typo, or it comes from another species or assembly — or the selected nuclease is wrong, in which case the spacer length read here is wrong too. For a genome-wide search use CRISPOR: no browser can do it alone.`}</div>`;
      return;
    }
    const {plus,pos,pam,cutLocal,nHits,validPam}=geom;
    const cut=winA+cutLocal;
    const gStart=winA+pos, gEnd=winA+pos+SL-1;
    const oof=baeOOF(dna,cutLocal);
    const gc=GC(spacer);
    // UCSC exon coordinates are 0-based half-open: `end` is the first base
    // AFTER the exon, so <=e.end attributed the first intronic base to it.
    const exon=m.rows.find(e=>cut>=e.start&&cut<e.end)||null;
    const best=bestExon(m.rows);
    const chip=(cls,txt)=>`<span class="chip ${cls}">${txt}</span>`;
    const tr=tRun(spacer), u6=deliv==="u6";
    /* FORECasT, awaited rather than patched in after the verdict.
       It costs about a quarter of a second plus a one-off weight fetch, on a
       page that has already spent seconds on UCSC, and awaiting it means the
       conclusion can be written from the better-grounded number instead of
       being contradicted by a block underneath it. */
    let fc=null, fcWhy=appliesTo(nz);
    if(!fcWhy){ try{ fc=await forecastGuide(dna,pos,plus,nz); }catch(e){ fcWhy="unavailable"; } }

    /* Everything below is REDRAWN on a language switch, so it is stored as a
       closure rather than run once. The alternative was to lift these 171
       lines into an exported renderRev() and hand it its inputs - but that
       means enumerating some twenty-five bindings by hand, and a binding
       missed there fails silently at the only moment it matters. A closure
       captures the scope it already has, exactly, with nothing to enumerate.

       Two things are fixed by the same line. The result pane stopped
       following the language: js/core/tips.js applyLang redraws six tabs that
       hold a result and this one was not among them, because guide.js
       exported no render function. And S.rev is reassigned at the bottom of
       this closure, so the Excel sheet - which reads R.sense, R.verdict,
       R.bl/iss/nt - stops carrying the language the check was RUN in and
       carries the one it is EXPORTED in.

       `fr` is re-read here, not captured from revLookup: capturing it is what
       froze the language in the first place. */
    /* ONE answer to "is this guide on the gene's strand", used by the screen
       and by the workbook.

       The two were computed separately and disagreed. UCSC stores a strand as
       the ASCII "-"; the row below compared it against the typographic minus
       U+2212 it also uses to PRINT the strand, so the comparison was false for
       every minus-strand gene and the screen called a gene-sense guide
       antisense. The S.rev line further down used ASCII and was right - so a
       reader saw one answer on the page and the opposite in the exported
       sheet. Found by an outside review.

       The glyph stays in the printed value, where it belongs; it has no place
       in a comparison against data. */
    const geneSense=m.ref.strand===(plus?"+":"-");
    S.revDraw=()=>{
    const fr=S.lang==="fr";
      const rows=[
        [fr?"Nucléase":"Nuclease", `${nz.label} · ${fr?"spacer":"spacer"} ${SL} nt · PAM ${nz.pam} ${nz.side===3?(fr?"en 3′":"at the 3′ end"):(fr?"en 5′":"at the 5′ end")}`,"c.nuc"],
        [fr?"Gène et brin":"Gene and strand", `<b>${gene}</b> · ${fr?"brin":"strand"} <b>${plus?"+":"−"}</b> · ${geneSense?(fr?"sens du gène":"gene sense"):(fr?"antisens du gène":"gene antisense")}`,"r.gene"],
        [fr?"Position":"Position", `<span class="seq">${loc.chrom}:${coord(gStart+1)}–${coord(gEnd+1)}</span>${nHits>1?` ${chip("c-warn",fr?`${nHits} occurrences dans ce locus`:`${nHits} occurrences in this locus`)}`:""}`,"r.pos"],
        ["PAM", validPam
          ? `<span class="seq pam">${pam}</span> ${chip("c-pass",nz.pam+" ok")}${givenPam&&givenPam!==pam?` ${chip("c-warn",fr?`vous aviez écrit ${givenPam}`:`you wrote ${givenPam}`)}`:""}`
          : `<span class="seq">${pam||"—"}</span> ${chip("c-fail",fr?`pas de ${nz.pam} — inutilisable avec ${nz.label}`:`not ${nz.pam} — unusable with ${nz.label}`)}`,"r.pam"],
        [fr?"Site de coupure":"Cut site", `<span class="seq">${loc.chrom}:${coord(cut+1)}</span>`,"r.cut"],
        [fr?"Exon touché":"Exon hit", exon
          ? `${fr?"exon":"exon"} <b>${exon.n}</b>${best&&best.n===exon.n?' <span class="star">★</span>':""} · ${exon.cl>0?`${exon.nTx}/${exon.nTot} ${fr?"transcrits":"transcripts"} · ${Math.round(100*exon.pos)}% ${fr?"de la CDS":"of CDS"}`:(fr?"région non traduite":"untranslated region")} · ${exon.cl>0?(exon.mod3?chip("c-pass",fr?"≢ 3 ok":"≢ 3 ok"):chip("c-warn",fr?"longueur multiple de 3":"length multiple of 3")):""} ${exon.nmdRisk?chip("c-fail",fr?"zone NMD":"NMD zone"):""}`
          : chip("c-warn",fr?"intronique ou hors exon — pas de knock-out par frameshift":"intronic or outside an exon — no frameshift knockout"),"r.exon"],
        // Same two bands as gates() on the Design tab, and like there GC is a
        // warning, never a verdict: no published threshold eliminates on it.
        ["GC", `${gc.toFixed(0)} % ${(gc>=35&&gc<=75)?chip("c-pass","35–75")
          :((gc<25||gc>85)?chip("c-warn",fr?"très hors bornes":"far out of range"):chip("c-warn",fr?"hors 35–75":"outside 35–75"))}`,"r.gc"],
        [fr?"Répétition de T":"T run", tRunCell(tr,u6,fr,chip),"r.tttt"],
        ...(nz.u6G&&u6
          ? [[fr?"Première base":"First base", spacer[0]==="G"?chip("c-pass","G"):`${spacer[0]} ${chip("c-warn",fr?"ajouter un G en 5′":"prepend a G")}`,"r.first"]]
          : []),
        /* FORECasT first, Bae under it. The order follows the evidence: Allen
           2019 reports R=0.81 against measured repair with a replicate ceiling
           of 0.89, and the 2014 microhomology heuristic has no comparable
           published figure. Where FORECasT does not apply it says so rather
           than leaving a blank the reader fills in with the number below. */
        [fr?"Décalage de cadre — FORECasT":"Frame shift — FORECasT",
          fc ? `${fc.frameshift.toFixed(0)} % ${fc.frameshift>=70?chip("c-pass",fr?"majoritaire":"majority"):fc.frameshift>=50?chip("c-warn",fr?"partagé":"split"):chip("c-warn",fr?"minoritaire":"minority")}`
             : `— <span class="sorthint">${fr?"ne s'applique pas à cette nucléase":"does not apply to this nuclease"}</span>`,
          "r.forecast"],
        // c-warn, not c-fail: a 2014 heuristic should not render like a blocker.
        [fr?"Score out-of-frame (Bae 2014)":"Out-of-frame score (Bae 2014)", oof==null?"—":`${oof.toFixed(0)} / 100 ${oof<40?chip("c-warn",fr?"faible":"low"):oof<60?chip("c-warn",fr?"moyen":"moderate"):chip("c-pass",fr?"bon":"good")}`,"r.oof"]
      ];
  
  
      // Verdict: blockers make the guide unusable, issues make it a compromise.
      const bl=[], iss=[], nt=[];
      if(!validPam) bl.push(fr?`Aucun PAM ${nz.pam} ${nz.side===3?"en 3′":"en 5′"} : ${nz.label} ne peut pas couper ici.`:`No ${nz.pam} PAM at the ${nz.side===3?"3′":"5′"} end: ${nz.label} cannot cut here.`);
      if(nHits>1) iss.push(fr?`Ce spacer apparaît ${nHits} fois dans le locus de ${gene} (± 2 kb). Tout ce qui suit décrit la première occurrence ; les autres ne sont pas analysées, et une telle répétition annonce en général beaucoup d'off-targets.`:`This spacer occurs ${nHits} times in the ${gene} locus (± 2 kb). Everything below describes the first occurrence; the others are not analysed, and that kind of repetition usually means many off-targets.`);
      /* The same judgements the Design tab now states about its chosen exon,
         from the same function, so the two tabs cannot word them differently
         or disagree about which one blocks. */
      {
        const ew=exonWords(exon,fr);
        ew.blocking.forEach(t=>bl.push(t));
        ew.reservations.forEach(t=>iss.push(t));
      }
      /* GC was a blocker here and a mere warning in gates() on the Design tab,
         so the same spacer could be offered as a ranked candidate on one tab
         and declared "unusable as is" on the other. No published work supports
         a hard 35-75 % cut, and GC is already a graded term inside the Doench
         model the final score weights; it warns, in two bands, and never
         eliminates. */
      if(gc<25||gc>85) iss.push(fr?`GC de ${gc.toFixed(0)} %, très loin de la fourchette 35–75 : à ce point l'hybridation du spacer est réellement compromise.`:`GC of ${gc.toFixed(0)}%, far outside the 35–75 range: spacer hybridisation really is compromised at this point.`);
      else if(gc<35||gc>75) iss.push(fr?`GC de ${gc.toFixed(0)} %, hors de la fourchette de confort 35–75. Aucun seuil publié n'élimine sur ce seul critère.`:`GC of ${gc.toFixed(0)}%, outside the 35–75 comfort range. No published threshold eliminates on this criterion alone.`);
      else if(gc>65||gc<40) nt.push(fr?`GC de ${gc.toFixed(0)} %, en limite de fourchette.`:`GC of ${gc.toFixed(0)}%, at the edge of the range.`);
      if(u6&&tr>=6) bl.push(fr?`T${tr} dans le spacer : sous promoteur U6 la Pol-III termine la transcription dans le guide, qui n'est jamais produit en entier.`:`T${tr} in the spacer: under a U6 promoter Pol-III terminates transcription inside the guide, which is never made full length.`);
      else if(u6&&tr>=4) iss.push(fr?`T${tr} dans le spacer : terminateur Pol-III partiel. Gao 2017 mesure T4 comme terminateur minimal, l'efficacité complète n'étant atteinte qu'à partir de T6 — une partie des transcrits sera tronquée.`:`T${tr} in the spacer: a partial Pol-III terminator. Gao 2017 measures T4 as a minimal terminator, with full efficiency only from T6 — some transcripts will be truncated.`);
      else if(tr>=4) nt.push(fr?`T${tr} dans le spacer : sans objet ici, puisque le sgRNA est synthétique et n'est pas transcrit. Ce guide serait à éviter sous promoteur U6.`:`T${tr} in the spacer: irrelevant here, since the sgRNA is synthetic and not transcribed. This guide would be one to avoid under a U6 promoter.`);
      /* Demoted from a reservation to something worth knowing. The score is
         Bae 2014's microhomology heuristic, and inDelphi (Shen 2018) and
         FORECasT (Allen 2019) both predict repair outcomes substantially
         better, from measured editing rather than a formula. A verdict of
         "usable with reservations" was giving a 2014 heuristic the same weight
         as a missing PAM. It is reported, with its provenance and with where to
         settle the question properly. */
      /* Which model gets to raise the flag.
         It used to be Bae's, unconditionally - so a guide could be flagged by
         the 2014 heuristic while a trained model sat lower down the page saying
         something else. FORECasT speaks when it applies; Bae speaks when it is
         the only one that can. */
      if(fc && fc.frameshift<70) nt.push(fr
        ?`Décalage du cadre prédit chez ${fc.frameshift.toFixed(0)} % des réparations : coupure efficace n'est pas knock-out, et une part des allèles restera en phase. Le score de Bae 2014 sous cette ligne, ${oof==null?"non calculable":oof.toFixed(0)+"/100"}, est une heuristique de microhomologie et n'a pas la même valeur probante.`
        :`Frame shift predicted in ${fc.frameshift.toFixed(0)} % of repairs: efficient cutting is not knockout, and a share of alleles will stay in frame. The Bae 2014 score on the line below, ${oof==null?"not computable":oof.toFixed(0)+"/100"}, is a microhomology heuristic and does not carry the same weight.`);
      else if(!fc && oof!=null && oof<60) nt.push(fr
        ?`Score out-of-frame de ${oof.toFixed(0)}/100 : environ ${(100-oof).toFixed(0)} % des délétions prédites conserveraient le cadre de lecture — coupure efficace n'est pas knock-out. C'est le modèle de microhomologie de Bae 2014, une heuristique, et le seul signal de réparation disponible pour cette nucléase : <a href="https://indelphi.giffordlab.mit.edu/" target="_blank" rel="noopener">inDelphi</a> et <a href="https://partslab.sanger.ac.uk/FORECasT" target="_blank" rel="noopener">FORECasT</a> prédisent mieux, à partir d'éditions mesurées, mais aucun des deux ne tourne dans un navigateur pour ce cas. Si vous comparez avec CRISPOR : il applique le même modèle mais place la cassure au premier nucléotide du PAM, en aval de la coupure réelle, et son chiffre diffère donc de quelques points.`
        :`Out-of-frame score of ${oof.toFixed(0)}/100: roughly ${(100-oof).toFixed(0)}% of predicted deletions would keep the reading frame — efficient cutting is not knockout. This is Bae 2014's microhomology model, a heuristic, and the only repair signal available for this nuclease: <a href="https://indelphi.giffordlab.mit.edu/" target="_blank" rel="noopener">inDelphi</a> and <a href="https://partslab.sanger.ac.uk/FORECasT" target="_blank" rel="noopener">FORECasT</a> predict better, from measured editing, but neither runs in a browser for this case. If you compare with CRISPOR: it uses the same model but places the break at the first base of the PAM, downstream of the actual cut, so its figure runs a few points different.`);
      // The U6 5'-G rule applies to an sgRNA, whose spacer is the transcript's
      // 5' end. A Cas12a crRNA starts with its direct repeat, so its spacer is
      // unconstrained (NUC.u6G is false) and the advice would be wrong.
      if(nz.u6G&&u6&&spacer[0]!=="G") nt.push(fr?"Première base différente de G : ajoutez un G en 5′ pour une expression sous U6.":"First base is not G: prepend a G for U6 expression.");
      if(nz.stagger) nt.push(fr?`${nz.label} coupe en quinconce, loin du PAM, et laisse des extrémités cohésives. Le site de coupure affiché est la position du premier brin coupé, et le score out-of-frame — bâti sur un modèle de microhomologie pour coupure franche — n'est ici qu'indicatif.`:`${nz.label} cuts in a staggered fashion, far from the PAM, leaving sticky ends. The cut site shown is the position of the first strand cut, and the out-of-frame score — built on a blunt-cut microhomology model — is only indicative here.`);
      /* The specificity result belongs in the Conclusion, not only in the
         panel below it. This line used to be pushed unconditionally, so the
         verdict went on announcing "Spécificité non évaluée" after the CRISPOR
         files had been read and answered. Reproduced in Chrome on the user's
         own ACTB guide: fed two sites at zero
         mismatches and a CFD of 31, the panel below read "Inutilisable tel
         quel" while the chip above still read "Utilisable avec réserves" -
         the page contradicting itself, two blocks apart, on the only question
         that decides whether the guide gets ordered.
         Computed once here and handed to the CRISPOR block below, so the two
         cannot drift: one call, one answer, rendered twice. */
      /* The exonic hits are floored HERE, not when the file was read, so the
         control under the drop zone changes this verdict without the file
         being loaded again. sp.ot holds every exonic site raw; exonView picks
         the ones that clear S.exonMin. A copy, never a mutation: the raw list
         has to survive for the next value the reader tries. */
      const spec=S.revSpec?specWords(flooredSpec(S.revSpec),fr):null;
      if(!spec)
        nt.push(fr?"Spécificité non évaluée : seule une recherche génome entier par CRISPOR dira si ce guide coupe ailleurs.":"Specificity not assessed: only a genome-wide CRISPOR search will tell whether this guide cuts elsewhere.");
      else if(spec.level==="fail") bl.push(spec.lead);
      else if(spec.level==="warn") iss.push(spec.lead);
      else nt.push(spec.lead);
  
      const vClass=bl.length?"c-fail":(iss.length>=2?"c-warn":(iss.length?"c-warn":"c-pass"));
      const vText=bl.length?(fr?"Inutilisable tel quel":"Unusable as is")
        :(iss.length>=2?(fr?"Utilisable avec réserves":"Usable with reservations")
        :(iss.length?(fr?"Utilisable avec une réserve":"Usable with one reservation")
        :(fr?"Bon guide":"Good guide")));
      const li=arr=>arr.map(x=>`<li>${x}</li>`).join("");
      const verdict=`<div class="note ${bl.length||iss.length?"warn":""}" style="margin-top:14px">
        <div style="font-size:14px;margin-bottom:6px"><b>${fr?"Conclusion":"Conclusion"} :</b> <span class="chip ${vClass}">${vText}</span></div>
        ${bl.length?`<div style="margin-bottom:5px"><b>${fr?"Bloquant":"Blocking"}</b><ul style="margin:3px 0 0;padding-left:19px">${li(bl)}</ul></div>`:""}
        ${iss.length?`<div style="margin-bottom:5px"><b>${fr?"Réserves":"Reservations"}</b><ul style="margin:3px 0 0;padding-left:19px">${li(iss)}</ul></div>`:""}
        ${nt.length?`<div><b>${fr?"À savoir":"Worth knowing"}</b><ul style="margin:3px 0 0;padding-left:19px">${li(nt)}</ul></div>`:""}
      </div>`;
      say("stRev","");
      // Kept as plain facts, not markup: the Excel sheet needs the values, and
      // the on-screen table above renders the same ones with chips around them.
      S.rev={gene,species,spacer,chrom:loc.chrom,gStart,gEnd,cut,
             nuc:nucKey,nucLabel:nz.label,deliv,annot,hits:nHits,tRun:tr,
             strand:plus?"+":"-",
             sense:geneSense?(fr?"sens du gène":"gene sense"):(fr?"antisens du gène":"gene antisense"),
             pam,validPam,pamSpec:nz.pam,
             exon:exon?exon.n:null, exonTx:exon?`${exon.nTx}/${exon.nTot}`:"",
             cdsPct:(exon&&exon.cl>0)?Math.round(100*exon.pos):null,
             nmd:!!(exon&&exon.nmdRisk),
             gc,first:spacer[0],oof,
             verdict:vText,bl,iss,nt};
      /* The Design tab walks the user into CRISPOR step by step; this tab only
         said "specificity not assessed" and left them to work it out. One
         spacer is a simpler errand than a whole exon - paste the protospacer
         with its PAM, pick the assembly, read the off-target counts - but it is
         the same errand, and the assembly warning matters as much here: an
         hg19 result for an hg38 design is not a check, it is a different gene. */
      /* PAM-first for Cas12a. See targetWithPam in bio/crispor-rows.js. */
      const target=targetWithPam(spacer,pam,nucKey);
      const locus=`${loc.chrom}:${coord(gStart+1)}–${coord(gEnd+1)}`;
      /* The two CRISPOR passes, said to the reader; branched on whether a
         step-4 Guides file is actually in hand. See crisporSamePass above. */
      const samePass=crisporSamePass(fr,!!S.fileGuides);
      /* The same hand-over as step 4 of the Design tab, and for the same
         reason: CRISPOR renders its form prefilled from org + seq and starts
         nothing, while pam is what makes it run. Here the sequence is one
         protospacer with its PAM rather than a whole exon, so it clears every
         ceiling - but the link is still built through crisporUrl(), which
         holds the measured limits in one place and returns null rather than
         guessing. The four manual steps stay as the fallback, and the box
         below stays in both cases: a reader who prefers to paste loses
         nothing. */
      const revDeep=crisporUrl({species,seq:target,name:`${gene}_guide_${species}`,nuc:nucKey});
      const crisporBlock=`<div class="panel" style="margin-top:14px;background:var(--bg)">
        <h3 style="font-size:14px;margin-bottom:4px">${fr?"Étape 2 — Vérifier la spécificité sur CRISPOR":"Step 2 — Check specificity with CRISPOR"}</h3>
        <div class="sorthint" style="margin-bottom:9px">${fr
          ?"Cette page n'a regardé que le locus de ce gène. Un spacer parfait ici peut couper ailleurs dans le génome, et seul un alignement génome entier le dira."
          :"This page looked only at this gene's locus. A spacer that is perfect here can cut elsewhere in the genome, and only a genome-wide alignment will say so."}</div>
        <div class="sorthint" style="margin-bottom:9px">${samePass}</div>
        <ol style="padding-left:19px;margin:0 0 10px;color:var(--fg-dim)">
          ${revDeep?`<li>${fr
            ? `<a href="${revDeep}" target="_blank" rel="noopener"><b>Ouvrez CRISPOR</b></a> — le génome (${species}) et le protospacer y sont déjà remplis, rien à copier. <b>Rien ne se lance à l'ouverture</b> : choisissez le PAM à l'étape 3, <b>${nz.crispor}</b>, puis cliquez sur le bouton de soumission de CRISPOR.`
            : `<a href="${revDeep}" target="_blank" rel="noopener"><b>Open CRISPOR</b></a> — the genome (${species}) and the protospacer are already filled in, nothing to copy. <b>Nothing runs when it opens</b>: choose the PAM in its step 3, <b>${nz.crispor}</b>, then click CRISPOR's submit button.`}</li>`
          :`<li>${fr?"Copiez le protospacer avec son PAM ci-dessous.":"Copy the protospacer with its PAM below."}</li>
          <li>${fr?'Ouvrez <a href="https://crispor.gi.ucsc.edu/" target="_blank" rel="noopener">CRISPOR</a> et collez-le dans son étape 1, à lui.':'Open <a href="https://crispor.gi.ucsc.edu/" target="_blank" rel="noopener">CRISPOR</a> and paste it into CRISPOR\'s own step 1.'}</li>
          <li>${fr?"Toujours dans CRISPOR, étape 2, génome : ":"Still in CRISPOR, step 2, genome: "}<b>${species}</b>. ${fr?"Étape 3, PAM : ":"Step 3, PAM: "}<b>${nz.crispor}</b>.</li>`}
          <li>${fr?"Sur la page de résultats, lisez le nombre d'off-targets à 0, 1, 2 et 3 mésappariements, et les scores MIT et CFD (<i>Cutting Frequency Determination</i>).":"On the results page, read the off-target counts at 0, 1, 2 and 3 mismatches, and the MIT and CFD (<i>Cutting Frequency Determination</i>) scores."}</li>
        </ol>
        <label class="f"><span>${fr?"Protospacer + PAM à coller":"Protospacer + PAM to paste"}</span>
          <input id="revCrispor" readonly value="${target}" style="font-family:var(--font-mono);letter-spacing:.05em"></label>
        <div class="row" style="margin-top:9px"><button class="btn ghost" id="cpRevSpacer" type="button">${fr?"Copier":"Copy"}</button></div>
        ${(()=>{
          /* The two files come back here. Both matter: the Guides file
             carries CFD, MIT and Doench, only the Off-targets file carries
             the per-mismatch breakdown and the exonic hits. The verdict is
             rendered from S.revSpec, never from the inputs themselves, so a
             language switch - which rebuilds this whole block - keeps what
             was loaded and simply says it again in the other language. */
          const w=spec;   // computed once, above, with the verdict
          /* The same zones as the Design tab, from the same module. These were
             two bare file inputs: the same errand wearing a different face,
             and the only one of the two that could not take a dragged file -
             a plain input does not look droppable, so nobody tries. */
          return `${dropZone({id:"revDropGuides",inputId:"revCrisporFile",nameId:"revGuidesName",clearId:"revClrGuides",clearLabel:fr?"\u2715 Retirer ce fichier":"\u2715 Remove this file",
              title:fr?"D\u00e9posez ici le fichier Guides de CRISPOR":"Drop the CRISPOR Guides file here",
              hint:fr?"ou cliquez pour le choisir \u2014 .xls, .xlsx, .tsv, .csv ou .txt":"or click to choose \u2014 .xls, .xlsx, .tsv, .csv or .txt"})}
          ${dropZone({id:"revDropOt",inputId:"revOtFile",nameId:"revOtName",clearId:"revClrOt",clearLabel:fr?"\u2715 Retirer ce fichier":"\u2715 Remove this file",style:"margin-top:10px",
              title:fr?"Puis le fichier Off-targets (recommand\u00e9)":"Then the Off-targets file (recommended)",
              hint:fr?"Sans lui, le verdict ne pourra pas compter les sites \u00e0 z\u00e9ro, un et deux m\u00e9sappariements.":"Without it, the verdict cannot count the sites at zero, one and two mismatches."})}
          ${exonFloorField("exonMinRev",fr)}
          ${S.revSpecDropped?`<div class="note warn" style="margin-top:10px">${
              esc(F().wrongPam(S.revSpecDropped.got,S.revSpecDropped.want,S.revSpecDropped.label))
            }</div>`:""}
          ${w?`<div class="note ${w.level}" style="margin-top:10px">${w.html}</div>`:""}`;
        })()}
        ${(()=>{
          const a=assemblyWords(S.revSpec,{species,locus},fr);
          return `<div class="${a.warn?"note warn":a.instruction?"sorthint":"note"}" style="margin-top:10px">${a.html}</div>`;
        })()}
      </div>`;
      /* Predicted repair, from FORECasT. Rendered from the value awaited above,
         so the page arrives in one piece instead of growing a block after the
         reader has already drawn a conclusion. */
      const WT=NUC("wt");
      const forecastBlock = fcWhy
        ? `<div class="note" style="margin-top:14px"><b>${fr?"Réparation prédite":"Predicted repair"}</b> — ${
            fcWhy==="unavailable"
              ? (fr?"le modèle n'a pas pu être chargé. Rien d'autre sur cette page n'en dépend."
                   :"the model could not be loaded. Nothing else on this page depends on it.")
              : (fr?`FORECasT a été entraîné sur des coupures franches de SpCas9 à ${WT.spacer-WT.cut} nt d'un PAM NGG. ${nz.label} ne rentre pas dans ce cadre, et un chiffre produit ici serait inventé. Le score de Bae ci-dessus reste le seul signal de réparation pour cette nucléase.`
                   :`FORECasT was trained on blunt SpCas9 cuts ${WT.spacer-WT.cut} nt from an NGG PAM. ${nz.label} falls outside that, and a number produced here would be invention. The Bae score above remains the only repair signal for this nuclease.`)}</div>`
        : !fc ? "" : `<div class="panel" style="margin-top:14px;background:var(--bg)">
            <h3 style="font-size:14px;margin-bottom:4px"><span data-tipkey="f.notation" tabindex="0">${fr?"Réparation prédite — FORECasT":"Predicted repair — FORECasT"}</span></h3>
            <div class="sorthint" style="margin-bottom:7px">${fr
              ?"Issues les plus probables, sur les réparations prédites :"
              :"Most likely outcomes, among predicted repairs:"}</div>
            <table><tbody>${fc.top.map(t=>
              `<tr><td style="font-family:var(--font-mono)"><span data-tip="${esc(explainIndel(t.label,fr))}" tabindex="0">${t.label}</span></td><td style="width:22%">${t.pct.toFixed(1)} %</td></tr>`).join("")}</tbody></table>
            <div class="sorthint" style="margin-top:9px">${forecastReading(fr,fc.frameshift)}</div>
            <div class="sorthint" style="margin-top:9px">${fr
              ?`Modèle de <a href="https://doi.org/10.1038/nbt.4317" target="_blank" rel="noopener">Allen et al. 2019</a>, porté ici tel quel — ses résultats sont reproduits à l'identique, y compris ses défauts connus. Sur données retenues il prédit la part des mutations qui conservent le cadre avec un R de Pearson de 0,81, contre 0,89 entre réplicats biologiques : il est proche de la limite fixée par la reproductibilité de la mesure elle-même.`
              :`Model from <a href="https://doi.org/10.1038/nbt.4317" target="_blank" rel="noopener">Allen et al. 2019</a>, ported here unchanged — its results are reproduced exactly, including its known defects. On held-out data it predicts the share of mutations that keep the reading frame with a Pearson R of 0.81, against 0.89 between biological replicates: close to the ceiling set by the repeatability of the measurement itself.`}</div>
            <div class="note warn" style="margin-top:10px">${fr
              ?`<b>Entraîné sur des lignées cellulaires.</b> K562 pour l'essentiel, avec une divergence médiane allant de 0,79 dans les cellules CHO à 1,25 dans les cellules ES de souris. L'équilibre entre jonction d'extrémités classique et jonction médiée par microhomologie dépend du type cellulaire et de son état de différenciation : aucune mesure n'existe pour des cellules primaires différenciées. Lisez ce chiffre comme un ordre de grandeur dans vos cellules, pas comme une prédiction calibrée.`
              :`<b>Trained on cell lines.</b> K562 for the most part, with median divergence ranging from 0.79 in CHO cells to 1.25 in mouse ES cells. The balance between classical end joining and microhomology-mediated end joining depends on cell type and differentiation state, and no measurement exists for primary differentiated cells. Read this figure as an order of magnitude in your cells, not as a calibrated prediction.`}</div>
          </div>`;
      /* Until a CRISPOR file has been read, the CRISPOR block is the WHOLE
         page. Asked for directly: the table and the conclusion rest on the
         locus alone, and a verdict given before the genome-wide search covers
         half the data - the gene, not the genome. The page used to show that
         half-verdict first and let CRISPOR amend it afterwards, which is how a
         guide with two off-targets at zero mismatches could be headed
         "Utilisable avec réserves" until the files arrived.
         Everything is still COMPUTED: S.rev feeds the Excel export and the
         Sanger and qPCR hand-offs, and the CRISPOR block itself needs the
         located guide to say what to paste, which assembly and which PAM. Only
         the rendering waits. */
      const loaded=!!(S.revSpec&&S.revSpec.loaded);
      const waiting=`<div class="note" style="margin-top:14px">${fr
        ? "<b>Le tableau et la conclusion s\u2019afficheront d\u00e8s qu\u2019un fichier sera charg\u00e9.</b> Ce site n\u2019a regard\u00e9 que le locus de ce g\u00e8ne. Un verdict rendu avant la recherche g\u00e9nome entier porterait sur la moiti\u00e9 des donn\u00e9es\u00a0: le g\u00e8ne, pas le g\u00e9nome."
        : "<b>The table and the conclusion appear as soon as a file is loaded.</b> This page has looked only at this gene\u2019s locus. A verdict given before the genome-wide search would rest on half the data: the gene, not the genome."}</div>`;
      /* RESULTS BELOW THE STEP THAT PRODUCES THEM.
         The table, the verdict and the forecast used to render ABOVE the
         CRISPOR block, which is where the two drop zones live. So dropping a
         file grew the page above the thing the reader was looking at: the
         zones slid down the screen and the view jumped upwards to follow the
         new table. Reported as "the window moves up to display the results".
         Reading order and growth order now agree - step 2 stays where it is,
         and its answer appears underneath it. The scroll to the table when
         both files are in (see take(), above) therefore moves DOWN now, which
         is the direction a reader is already going. */
      /* La reparation predite n'attend PAS le fichier. Le verrou ci-dessus
         protege le tableau et la conclusion, qui porteraient sur la moitie
         des donnees avant la recherche genome entier. FORECasT ne lit que le
         guide : il est calcule au meme moment que S.rev et ne doit rien a
         CRISPOR. Le laisser derriere le verrou n'ajoutait aucune prudence,
         cela cachait seulement une reponse deja connue - et avec elle le
         texte qui explique comment la lire. L'avertissement `waiting` le
         precede, de sorte que la specificite est annoncee non evaluee avant
         que le premier chiffre n'apparaisse. */
      $("revOut").innerHTML = !loaded ? `${crisporBlock}${waiting}${forecastBlock}${xlRow("guide",fr)}` : `
        ${crisporBlock}
        <div class="well" id="revTable" style="margin-top:14px"><table><tbody>
          ${rows.map(([k,v,tip])=>`<tr><td style="color:var(--fg-dim);width:34%"><span data-tipkey="${tip}" tabindex="0">${k}</span></td><td style="white-space:normal">${v}</td></tr>`).join("")}
        </tbody></table></div>
        ${verdict}
        ${forecastBlock}
        ${xlRow("guide",fr)}`;
  
      // Rebuilt on every render, so bound here rather than once at startup.
      const cp=$("cpRevSpacer");
      if(cp) cp.onclick=ev=>copy(target,"stRev",ev.currentTarget);
      /* Rebuilt on every render like the copy button, so bound here too. */
      bindSpecFiles(target,specId);
    };
    S.revDraw();
  }catch(e){ say("stRev",(fr)=>F().net+" ("+e.message+")",true); }
  finally{ $("goRev").disabled=false; }
}
