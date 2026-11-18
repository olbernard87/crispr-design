import {NUC, pamRegex} from "../bio/nucleases.js";
import {RC} from "../bio/seq.js";
import {jget, NO_SUCH_TRACK} from "./ucsc.js";
/* Every tooltip body goes through esc(). A straight double quote in an
   English sentence - "clean", "not looked at", and UCSC's own wording -
   closes the data-tip attribute, and the rest of the sentence is parsed as
   fifty junk attributes on the span. Measured in Chrome on SMN1 exon 7: the
   refusal chip rendered with data-tip="UCSC: " and nothing else, so the one
   sentence the reader needed was the part that got eaten. The helper was
   already here and already used by js/ui/render.js and js/tabs/guide.js;
   this file was the one that had never called it. */
import {esc} from "../core/dom.js";
import {CRISPR_TRACK, TRACK_BUILT, matchRow, readScore, rowSpan, trackCovers} from "./crispr-track.js";

/* Common variants and repeats under the protospacer.
 *
 * A guide whose spacer or PAM sits on a common polymorphism works in one donor
 * and fails in another, which is invisible in every number the site computes
 * from the reference alone. Nothing here needs a server: both tracks answer
 * from the same UCSC REST API the rest of the app already uses, and one query
 * per exon window covers every candidate.
 *
 * Human only, on purpose. hg38's dbSnp155Common is filtered to MAF >= 1 % in
 * at least one population, which is the question that matters for primary
 * cells from several donors. mm39 and rn7 have no equivalent: their evaSnp
 * tracks list every submitted variant with no frequency filter — measured at
 * 476 in 10 kb for mouse, one every 21 bp, so a 23 nt spacer would almost
 * always overlap one. In an inbred line the genome is defined anyway; the real
 * question there is strain versus reference, which these tracks cannot answer.
 */

/* The seed: the PAM-proximal window where a mismatch collapses activity.
   Named because three user-facing sentences state it - two here and the G4
   row of the gate table - and tools/prose.mjs cannot see a typed copy of it:
   its ALLOW list carried an entry claiming "this tool does not compute a seed
   length anywhere", which was false the day it was written. */
export const SEED_NT=12;

const SNP_TRACK={hg38:"dbSnp155Common"};

const rows=j=>{ const k=Object.keys(j||{}).find(x=>Array.isArray(j[x])); return k?j[k]:[]; };

/** One fetch per window, not per guide. Never throws: the annotation is a
 *  bonus, and losing it must not take the design down with it. */
export async function fetchContext(species,chrom,start,end,nucKey){
  /* nucKey, because the third track below exists for one PAM only and asking
     for it under another nuclease would answer a question nobody put. */
  const out={snps:[],reps:[],snpOk:!!SNP_TRACK[species],
             crispr:[],crisprOk:trackCovers(nucKey||"wt"),
             failed:false,snpFailed:false,repFailed:false,crisprFailed:false};
  /* WHICH query failed, not merely that one did. The two tracks answer two
     different questions and one chip each, so a single `failed` flag could
     only be reported as "something went wrong somewhere" - which is why it
     was set for a year and read by nobody, and an empty result from a refused
     request was rendered as a clean guide. Per-track flags let each half say
     the truth about itself. */
  const get=async(track,flag)=>{
    try{ return rows(await jget("/getData/track",{genome:species,track,chrom,start,end})); }
    catch(e){
      /* "This assembly has no such track" is not an outage, and must not be
         reported as one. The CRISPR pre-check exists for some assemblies and
         not others; on the others it simply does not apply, exactly as it
         does not apply to a nuclease that is not NGG - and a chip on every
         row saying UCSC is unavailable would be a false alarm about a check
         nobody was promised. The variant and repeat tracks keep their old
         behaviour: they are asked for everywhere this app runs. */
      if(track===CRISPR_TRACK&&e&&NO_SUCH_TRACK.has(e.status)){
        out.crisprOk=false; return [];
      }
      out.failed=true; out[flag]=true; return [];
    }
  };
  /* The SNP track and rmsk are independent queries to the same host, and
     they used to be awaited one after the other: the second request was not
     even sent until the first had come back, so one exon cost two full UCSC
     round-trips end to end. Nothing in either depends on the other, and
     get() still swallows its own failure, so both can be in flight at once
     and the slower one sets the wall time. */
  const [snps,reps,crispr]=await Promise.all([
    out.snpOk?get(SNP_TRACK[species],"snpFailed"):Promise.resolve([]),
    get("rmsk","repFailed"),
    out.crisprOk?get(CRISPR_TRACK,"crisprFailed"):Promise.resolve([])
  ]);
  out.crispr=crispr;
  /* A window the pre-check knows NOTHING about is a fact about the window,
     not about each guide in it. Said once by saying nothing - every row
     carrying "not in the pre-check" would be eight copies of one sentence,
     and the sentence would be about UCSC's coverage rather than about any
     guide. "Not found" is kept for what it should mean: the window IS
     covered, other guides here have rows, and this one does not. */
  if(out.crisprOk&&!out.crisprFailed&&!crispr.length) out.crisprOk=false;
  out.snps=snps.map(v=>({
    s:v.chromStart, e:v.chromEnd, id:v.name, ref:v.ref, alts:(v.alts||"").replace(/,+$/,"")
  }));
  out.reps=reps.map(r=>({
    s:r.genoStart, e:r.genoEnd, name:r.repName, cls:r.repClass, fam:r.repFamily
  }));
  return out;
}

// Interspersed repeats carry copies elsewhere in the genome, so a guide inside
// one has off-targets by construction. Low-complexity and simple repeats are a
// different problem: synthesis and PCR, not specificity.
const DISPERSED=/^(SINE|LINE|LTR|DNA|Retroposon|RC)/i;

/** Where the spacer and the PAM actually sit, in forward genomic coordinates.
 *
 *  g.gStart is ALREADY absolute (scanPAM adds its offset) and marks the start
 *  of the whole spacer+PAM unit, not of the spacer. Which half comes first in
 *  forward coordinates flips with the strand: a Cas9 site read on the minus
 *  strand has its PAM at the LOWER coordinate, because the unit was found in
 *  the reverse complement and mapped back. Getting this wrong silently shifts
 *  every span and reports no overlaps at all, which looks exactly like a clean
 *  region — so spans() is checked against the sequence itself in the tests. */
export function spans(g,nucKey){
  const z=NUC(nucKey), pamLen=g.pam.length;
  const pamFirst = z.side===3 ? g.strand==="-" : g.strand==="+";
  const pam0 = pamFirst ? g.gStart : g.gStart+z.spacer;
  const sp0  = pamFirst ? g.gStart+pamLen : g.gStart;
  return {sp0, sp1:sp0+z.spacer, pam0, pam1:pam0+pamLen, pamFirst};
}

/** Annotate one guide in place with what overlaps its protospacer and PAM. */
export function annotate(g,ctx,nucKey){
  const z=NUC(nucKey);
  const {sp0,sp1,pam0,pam1,pamFirst}=spans(g,nucKey);
  const hit=(a,b,x,y)=>x<b&&y>a;

  /* A refused request is not an empty answer. fetchContext never throws - the
     annotation is a bonus and must not take the design down - so a UCSC
     outage came back as zero variants, annotate set snpPam and snpSpacer to
     empty arrays, and chips() printed nothing at all: the cell read "checked,
     clean" for a check that never happened. That is the exact false
     reassurance this module's own docblock says it exists to prevent, arrived
     at by the one route nobody had closed. */
  g.snpFailed=!!(ctx.snpOk&&ctx.snpFailed);
  if(ctx.snpOk&&!ctx.snpFailed){
    const inPam=[], inSpacer=[];
    for(const v of ctx.snps){
      if(hit(pam0,pam1,v.s,v.e)){ inPam.push(v); continue; }
      if(!hit(sp0,sp1,v.s,v.e)) continue;
      /* Distance from the PAM-proximal end of the spacer: a mismatch in the
         seed costs far more than one at the far end. Which end that is follows
         from the layout above, not from the nuclease alone. */
      const off = pamFirst ? v.s-sp0 : sp1-v.e;                // 0 = touching PAM
      inSpacer.push(Object.assign({},v,{off,seed:off<SEED_NT}));
    }
    /* WHETHER the variant actually destroys the PAM, rather than whether it
       merely lands on it. The chip asserted "in a donor carrying the
       alternative allele the PAM does not exist and the nuclease does not cut
       that allele at all" from positional overlap alone - which is false
       wherever the PAM is degenerate. SpCas9 reads NGG: a variant at the N
       changes nothing at all, and AGG -> CGG was being called the worst case.
       So each alternative allele is substituted into the PAM and tested
       against the nuclease's own pattern. A PAM written 5'->3' on the guide
       strand needs the genomic offset mirrored and the base complemented on
       the minus strand - the same reflection that was wrong in the cut, so it
       is asserted on both strands rather than reasoned about once.
       Only clean single-base substitutions are judged. An indel or anything
       of another length is left as unknown: it may well destroy the PAM, and
       guessing either way would be the same mistake in the other direction.
       Found by an outside review: the unjudged alleles used to be DROPPED
       rather than remembered. A site reading alts "C,CTT" kept the C, found
       it harmless, and landed in pamSafe - whose chip states that the
       nuclease cuts both alleles. The insertion, which may well remove the
       PAM, had vanished. "Unsure" only fired when EVERY allele was dropped,
       so the one shape where a site is part-judged produced a positive claim
       from a partial reading. Each allele is now either judged or recorded as
       skipped, and one skipped allele is enough to refuse the verdict: a site
       whose other alleles are harmless says nothing about the one nobody
       looked at. */
    /* The motif travels with the guide: chips() renders from g alone and has
       no nuclease key to look it up with. */
    g.pamMotif=z.pam;
    const rx=pamRegex(z.pam);
    for(const v of inPam){
      const alts=String(v.alts||"").split(",").map(x=>x.trim()).filter(Boolean);
      const simple=alts.length&&String(v.ref||"").length===1&&v.e-v.s===1;
      const judged=[], skipped=[];
      for(const a of alts){
        if(!simple||a.length!==1){ skipped.push(a); continue; }
        const off = g.strand==="-" ? (pam1-1-v.s) : (v.s-pam0);
        const b = g.strand==="-" ? RC(a) : a;
        /* Off the motif after the reflection: not a judgement either. */
        if(off<0||off>=g.pam.length){ skipped.push(a); continue; }
        judged.push(g.pam.slice(0,off)+b+g.pam.slice(off+1));
      }
      v.pamAlts = judged;
      v.pamSkipped = skipped;
      v.pamKept = judged.length ? judged.filter(x=>rx.test(x)) : null;
      v.pamLost = judged.length ? judged.filter(x=>!rx.test(x)) : null;
    }
    /* Three outcomes, kept apart and ordered worst-first: at least one allele
       really removes the PAM, every allele was judged and leaves a working
       one, or something was not judged. The middle one is the only positive
       claim this module makes, so it is the one that has to be earned. */
    const unjudged=v=>!v.pamAlts||!v.pamAlts.length||(v.pamSkipped&&v.pamSkipped.length);
    g.pamBreaks=inPam.filter(v=>v.pamLost&&v.pamLost.length);
    g.pamSafe  =inPam.filter(v=>v.pamKept&&v.pamKept.length&&v.pamLost&&!v.pamLost.length
                               &&!unjudged(v));
    g.pamUnsure=inPam.filter(v=>!(v.pamLost&&v.pamLost.length)&&unjudged(v));
    g.snpPam=inPam;
    g.snpSpacer=inSpacer;
    g.snpSeed=inSpacer.some(v=>v.seed);
  }
  /* UCSC's precomputed CRISPR Targets row for this exact guide, if it has
     one. Triage only - see js/data/crispr-track.js for what this may and may
     not be used for. Three states are kept apart deliberately: the nuclease
     is not covered by the track, the request did not come back, or we have a
     row. A fourth - a row whose sequence disagrees with ours - means one of
     the two strand conventions is wrong, and reading a neighbour's score as
     this guide's is exactly the silent failure this file exists to refuse. */
  g.trkOk=!!ctx.crisprOk;
  g.trkFailed=!!(ctx.crisprOk&&ctx.crisprFailed);
  g.trkRow=null; g.trkFound=null; g.trkDisagrees=false;
  g.trkScored=null; g.trkWhy=null;
  if(ctx.crisprOk&&!ctx.crisprFailed){
    const m=matchRow(g,ctx.crispr);
    g.trkFound=m.found;
    g.trkRow=m.row;
    /* Two independent checks of the same claim: the sequence we think is at
       that coordinate, and the layout we derive for it. Either disagreeing is
       a reason to say nothing about this guide rather than to say something
       from a row that is not its own. */
    const rs=m.row?rowSpan(m.row):null;
    g.trkDisagrees=!!(m.found&&(m.disagrees||!rs
      ||rs.sp0!==sp0||rs.sp1!==sp1||rs.pam0!==pam0||rs.pam1!==pam1));
    /* The one thing read out of the row, and it is not the score. UCSC's own
       words travel with it so the chip quotes the source rather than our
       paraphrase of it. */
    if(m.found&&!g.trkDisagrees){
      const r=readScore(m.row);
      g.trkScored=r.scored;
      g.trkWhy=r.why;
    }else{ g.trkScored=null; g.trkWhy=null; }
  }else{ g.trkScored=null; g.trkWhy=null; }

  /* Same for rmsk, which has no species gate at all: every guide claimed "no
     repeat" whenever that one request failed. */
  g.repFailed=!!ctx.repFailed;
  const over=ctx.repFailed?[]
    :ctx.reps.filter(r=>hit(sp0,sp1,r.s,r.e)||hit(pam0,pam1,r.s,r.e));
  g.rep=over.length?over[0]:null;
  g.repDispersed=over.some(r=>DISPERSED.test(r.cls||""));
}

/** Short chips for a table cell. Never returns "" for an unchecked species:
 *  an empty cell reads as "checked, clean", which is the exact false
 *  reassurance this whole feature exists to prevent. */
export function chips(g,fr){
  const out=[];
  /* A failed query is said BEFORE anything else, and in its own words: the
     "not checked" badge below explains that this species has no
     frequency-filtered track, which is a true sentence about mouse and a
     false one about a human run that lost its connection. Two different
     reasons for the same empty cell need two different sentences. */
  if(g.snpFailed||g.repFailed){
    const which=fr
      ? (g.snpFailed&&g.repFailed?"des variants et des répétés"
        :g.snpFailed?"des variants":"des répétés")
      : (g.snpFailed&&g.repFailed?"variants and repeats"
        :g.snpFailed?"variants":"repeats");
    out.push(`<span class="chip c-warn" data-tip="${esc(
      fr?`La requête UCSC ${which} a échoué pour cette fenêtre. Rien n'a été regardé, et une case vide ne veut donc pas dire « propre » : il faut relancer l'analyse avant de commander. Les autres colonnes sont intactes, cette vérification-là ne dépend d'aucune autre.`
         :`The UCSC query for ${which} failed for this window. Nothing was looked at, so an empty cell here does not mean "clean": re-run the analysis before ordering. The other columns are unaffected - this check depends on none of them.`
    )}" tabindex="0">${fr?"UCSC indisponible":"UCSC unavailable"}</span>`);
  }
  /* The species badge and the failure chip are independent: a mouse run whose
     rmsk request failed has BOTH to say - no variant track for this species,
     and no repeat answer either. Pushed rather than returned for that reason;
     the early return it replaced hid the second one. */
  if(g.snpPam===undefined&&g.snpSpacer===undefined&&!g.snpFailed)
    out.push(`<span class="chip c-mut" data-tip="${esc(
      fr?`Variants non vérifiés pour cette espèce. Seul hg38 dispose d'une piste filtrée sur la fréquence (dbSnp155Common, MAF >= 1 %). Souris et rat n'ont qu'evaSnp, sans filtre de fréquence : environ 476 variants par 10 kb en mm39, soit un tous les 21 pb, ce qui signalerait presque tous les guides sans rien dire d'utile. Une case vide ici ne veut donc pas dire « propre », elle veut dire « pas regardé ». Sur une lignée consanguine la question est de toute façon différente : c'est l'écart entre VOTRE souche et la référence qui compte, et aucune piste publique ne le donne.`
         :`Variants not checked for this species. Only hg38 has a frequency-filtered track (dbSnp155Common, MAF >= 1 %). Mouse and rat have only evaSnp, unfiltered: about 476 variants per 10 kb in mm39, one every 21 bp, which would flag almost every guide while saying nothing useful. An empty cell here does not mean "clean", it means "not looked at". On an inbred line the question is different anyway: what matters is how YOUR strain differs from the reference, and no public track answers that.`
    )}" tabindex="0">${fr?"non vérifié":"not checked"}</span>`);
  /* UCSC's precomputed -NGG pre-check. Only the states that change what the
     reader should DO are drawn; a guide UCSC scored gets no chip, because the
     panel above already says in so many words that off-target specificity has
     not been assessed yet. Silence here is therefore not the "checked, clean"
     this file refuses elsewhere - the claim is made once, in the panel, and
     not re-made per row.
     Its own failure chip rather than a line in the one above: the two tracks
     answer different questions, and a single "something went wrong somewhere"
     is the shape that was set for a year and read by nobody. */
  if(g.trkFailed)
    out.push(`<span class="chip c-warn" data-tip="${esc(
      fr?`La requête UCSC du pré-contrôle CRISPR a échoué pour cette fenêtre. Ce guide n'a donc pas été comparé au catalogue des cibles -NGG : une case vide ne veut pas dire « unique ». Les autres colonnes sont intactes.`
         :`The UCSC CRISPR pre-check query failed for this window, so this guide was not compared against the catalogue of -NGG targets: an empty cell here does not mean "unique". The other columns are unaffected.`
    )}" tabindex="0">${fr?"pré-contrôle indisponible":"pre-check unavailable"}</span>`);
  if(g.trkScored===false)
    out.push(`<span class="chip c-fail" data-tip="${esc(
      fr?`UCSC : « ${g.trkWhy||""} » Autrement dit, ce protospacer de 20 nt existe ailleurs dans le génome à l'identique, et la nucléase coupera donc aussi ces autres copies — un guide à écarter plutôt qu'à faire évaluer. C'est un pré-contrôle figé au ${TRACK_BUILT}, sur les nucléases NGG seulement ; l'évaluation de spécificité reste celle de l'étape 4.`
         :`UCSC: "${g.trkWhy||""}" That is, this 20 nt protospacer exists identically elsewhere in the genome, so the nuclease will cut those copies too — a guide to drop rather than to send for assessment. This is a pre-check frozen at ${TRACK_BUILT}, for NGG nucleases only; the specificity assessment is still step 4's.`
    )}" tabindex="0">${fr?"séquence non unique":"sequence not unique"}</span>`);
  if(g.trkOk&&!g.trkFailed&&g.trkFound===false)
    out.push(`<span class="chip c-mut" data-tip="${esc(
      fr?`Ce guide n'a pas de ligne dans le catalogue UCSC des cibles -NGG (version du ${TRACK_BUILT}). Rien n'en est donc su, ni dans un sens ni dans l'autre : ce n'est pas « unique », c'est « pas trouvé ». Un assemblage mis à jour depuis cette date suffit à l'expliquer.`
         :`This guide has no row in UCSC's catalogue of -NGG targets (built ${TRACK_BUILT}). Nothing is known about it either way: this is "not found", not "unique". An assembly updated since that date is enough to explain it.`
    )}" tabindex="0">${fr?"absent du pré-contrôle":"not in the pre-check"}</span>`);
  if(g.trkDisagrees)
    out.push(`<span class="chip c-warn" data-tip="${esc(
      fr?`La ligne UCSC trouvée à cette coordonnée ne décrit pas ce guide : la séquence ou la géométrie ne concordent pas. Rien n'en est rapporté — lire le score d'un guide voisin serait indiscernable d'une vraie réponse.`
         :`The UCSC row found at this coordinate does not describe this guide: the sequence or the layout disagree. Nothing is reported from it — reading a neighbour's row would be indistinguishable from a real answer.`
    )}" tabindex="0">${fr?"pré-contrôle ignoré":"pre-check skipped"}</span>`);
  /* Landing on the PAM is not the same as destroying it. The three cases are
     said apart, because they ask the donor different questions. */
  /* The classification is the annotator's; this function must still speak if
     it is absent. A caller that set snpPam without it - an older record, a
     fixture, a path that never reached annotate() - would otherwise lose the
     warning entirely, which is the one failure mode this whole feature exists
     to prevent. Unclassified therefore means UNJUDGED, not harmless. */
  const known=!!(g.pamBreaks||g.pamSafe||g.pamUnsure);
  const brk=known?(g.pamBreaks||[]):[];
  const safe=known?(g.pamSafe||[]):[];
  const unsure=known?(g.pamUnsure||[]):(g.snpPam||[]);
  if(brk.length||unsure.length)
    out.push(`<span class="chip c-fail" data-tip="${esc(
      fr?`Un variant commun tombe dans le PAM (${brk.concat(unsure).map(v=>v.id).join(", ")}).${brk.length?` L'allèle alternatif détruit le motif ${g.pamMotif} : chez un donneur qui le porte, le PAM n'existe pas et la nucléase ne coupe pas du tout cet allèle. C'est le pire cas, le guide marche chez les uns et pas chez les autres, sans rien qui le signale dans les scores.`:``}${unsure.length?` L'effet sur le motif n'a pas pu être évalué pour ${unsure.map(v=>v.id).join(", ")} — insertion, délétion ou allèle de longueur inattendue. Lorsqu'un site porte plusieurs allèles, un seul allèle non évalué suffit : que les autres soient inoffensifs ne dit rien de celui-là. Vérifiez l'allèle à la main avant de commander.`:``}`
         :`A common variant falls inside the PAM (${brk.concat(unsure).map(v=>v.id).join(", ")}).${brk.length?` The alternative allele destroys the ${g.pamMotif} motif: in a donor carrying it the PAM does not exist and the nuclease does not cut that allele at all. That is the worst case - the guide works in some donors and not others, with nothing in the scores to say so.`:``}${unsure.length?` The effect on the motif could not be judged for ${unsure.map(v=>v.id).join(", ")} - an insertion, a deletion or an allele of unexpected length. Where a site carries several alleles, one unjudged allele is enough: the others being harmless says nothing about it. Check the allele by hand before ordering.`:``}`
    )}" tabindex="0">${fr?"SNP PAM":"PAM SNP"}</span>`);
  if(safe.length&&!brk.length&&!unsure.length)
    out.push(`<span class="chip c-mut" data-tip="${esc(
      fr?`Un variant commun tombe dans le PAM (${safe.map(v=>v.id).join(", ")}), mais à une position dégénérée : l'allèle alternatif donne ${safe.map(v=>(v.pamKept||[]).join("/")).join(", ")}, qui satisfait encore le motif ${g.pamMotif}. La nucléase coupe les deux allèles. Rien à faire, et c'est dit plutôt que tu, parce qu'un variant dans le PAM est exactement ce qu'on vérifie ici.`
         :`A common variant falls inside the PAM (${safe.map(v=>v.id).join(", ")}), but at a degenerate position: the alternative allele gives ${safe.map(v=>(v.pamKept||[]).join("/")).join(", ")}, which still satisfies the ${g.pamMotif} motif. The nuclease cuts both alleles. Nothing to do - said rather than left out, because a variant in the PAM is exactly what this check is for.`
    )}" tabindex="0">${fr?"SNP PAM toléré":"PAM SNP tolerated"}</span>`);
  if(g.snpSpacer&&g.snpSpacer.length){
    const seed=g.snpSpacer.filter(v=>v.seed);
    const cls=seed.length?"c-warn":"c-mut";
    out.push(`<span class="chip ${cls}" data-tip="${esc(
      fr?`${g.snpSpacer.length} variant${g.snpSpacer.length>1?"s":""} commun${g.snpSpacer.length>1?"s":""} sous le spacer (${g.snpSpacer.map(v=>`${v.id} à ${v.off+1} nt du PAM`).join(", ")}).${seed.length?` Au moins un est dans la graine, les ${SEED_NT} nt côté PAM, où un mésappariement fait chuter l'activité : attendez-vous à une efficacité très inégale entre donneurs.` : " Tous sont du côté opposé au PAM, où un mésappariement est mieux toléré — l'effet devrait rester limité."} Sans objet sur une lignée isogénique.`
         :`${g.snpSpacer.length} common variant${g.snpSpacer.length>1?"s":""} under the spacer (${g.snpSpacer.map(v=>`${v.id} at ${v.off+1} nt from the PAM`).join(", ")}).${seed.length?` At least one sits in the seed, the ${SEED_NT} nt next to the PAM, where a mismatch collapses activity: expect efficiency to vary sharply between donors.` : " All are on the PAM-distal side, where a mismatch is better tolerated — the effect should stay limited."} Irrelevant on an isogenic line.`
    )}" tabindex="0">${g.snpSpacer.length} SNP</span>`);
  }
  if(g.rep)
    out.push(`<span class="chip ${g.repDispersed?"c-warn":"c-mut"}" data-tip="${esc(
      fr?`Le protospacer chevauche un élément répété : ${g.rep.name} (${g.rep.cls}).${g.repDispersed?" C'est un répété dispersé, présent en de nombreuses copies ailleurs dans le génome : ce guide a des off-targets par construction, et CRISPOR en trouvera beaucoup." : " C'est une région de faible complexité : la spécificité est moins en cause que la synthèse de l'oligo et la PCR de validation, souvent difficiles ici."}`
         :`The protospacer overlaps a repeat: ${g.rep.name} (${g.rep.cls}).${g.repDispersed?" It is an interspersed repeat with many copies elsewhere in the genome: this guide has off-targets by construction, and CRISPOR will find plenty." : " It is a low-complexity region: specificity is less the issue than oligo synthesis and the validation PCR, both often awkward here."}`
    )}" tabindex="0">${g.rep.cls==="Low_complexity"||g.rep.cls==="Simple_repeat"?(fr?"faible compl.":"low compl."):g.rep.cls}</span>`);
  return out.join(" ");
}
