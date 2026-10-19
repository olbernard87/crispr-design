import {NUC} from "../bio/nucleases.js";
import {jget} from "./ucsc.js";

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
export async function fetchContext(species,chrom,start,end){
  const out={snps:[],reps:[],snpOk:!!SNP_TRACK[species],failed:false};
  const get=async track=>{
    try{ return rows(await jget("/getData/track",{genome:species,track,chrom,start,end})); }
    catch(e){ out.failed=true; return []; }
  };
  /* The SNP track and rmsk are independent queries to the same host, and
     they used to be awaited one after the other: the second request was not
     even sent until the first had come back, so one exon cost two full UCSC
     round-trips end to end. Nothing in either depends on the other, and
     get() still swallows its own failure, so both can be in flight at once
     and the slower one sets the wall time. */
  const [snps,reps]=await Promise.all([
    out.snpOk?get(SNP_TRACK[species]):Promise.resolve([]),
    get("rmsk")
  ]);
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
  const {sp0,sp1,pam0,pam1,pamFirst}=spans(g,nucKey);
  const hit=(a,b,x,y)=>x<b&&y>a;

  if(ctx.snpOk){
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
    g.snpPam=inPam;
    g.snpSpacer=inSpacer;
    g.snpSeed=inSpacer.some(v=>v.seed);
  }
  const over=ctx.reps.filter(r=>hit(sp0,sp1,r.s,r.e)||hit(pam0,pam1,r.s,r.e));
  g.rep=over.length?over[0]:null;
  g.repDispersed=over.some(r=>DISPERSED.test(r.cls||""));
}

/** Short chips for a table cell. Never returns "" for an unchecked species:
 *  an empty cell reads as "checked, clean", which is the exact false
 *  reassurance this whole feature exists to prevent. */
export function chips(g,fr){
  const out=[];
  if(g.snpPam===undefined&&g.snpSpacer===undefined)
    return `<span class="chip c-mut" data-tip="${
      fr?`Variants non vérifiés pour cette espèce. Seul hg38 dispose d'une piste filtrée sur la fréquence (dbSnp155Common, MAF >= 1 %). Souris et rat n'ont qu'evaSnp, sans filtre de fréquence : environ 476 variants par 10 kb en mm39, soit un tous les 21 pb, ce qui signalerait presque tous les guides sans rien dire d'utile. Une case vide ici ne veut donc pas dire « propre », elle veut dire « pas regardé ». Sur une lignée consanguine la question est de toute façon différente : c'est l'écart entre VOTRE souche et la référence qui compte, et aucune piste publique ne le donne.`
         :`Variants not checked for this species. Only hg38 has a frequency-filtered track (dbSnp155Common, MAF >= 1 %). Mouse and rat have only evaSnp, unfiltered: about 476 variants per 10 kb in mm39, one every 21 bp, which would flag almost every guide while saying nothing useful. An empty cell here does not mean "clean", it means "not looked at". On an inbred line the question is different anyway: what matters is how YOUR strain differs from the reference, and no public track answers that.`
    }" tabindex="0">${fr?"non vérifié":"not checked"}</span>`;
  if(g.snpPam&&g.snpPam.length)
    out.push(`<span class="chip c-fail" data-tip="${
      fr?`Un variant commun tombe dans le PAM (${g.snpPam.map(v=>v.id).join(", ")}). Chez un donneur porteur de l'allèle alternatif, le PAM n'existe pas et la nucléase ne coupe pas du tout cet allèle. C'est le pire cas : le guide marche chez les uns et pas chez les autres, sans rien qui le signale dans les scores.`
         :`A common variant falls inside the PAM (${g.snpPam.map(v=>v.id).join(", ")}). In a donor carrying the alternative allele the PAM does not exist and the nuclease does not cut that allele at all. This is the worst case: the guide works in some donors and not others, with nothing in the scores to say so.`
    }" tabindex="0">${fr?"SNP PAM":"PAM SNP"}</span>`);
  if(g.snpSpacer&&g.snpSpacer.length){
    const seed=g.snpSpacer.filter(v=>v.seed);
    const cls=seed.length?"c-warn":"c-mut";
    out.push(`<span class="chip ${cls}" data-tip="${
      fr?`${g.snpSpacer.length} variant${g.snpSpacer.length>1?"s":""} commun${g.snpSpacer.length>1?"s":""} sous le spacer (${g.snpSpacer.map(v=>`${v.id} à ${v.off+1} nt du PAM`).join(", ")}).${seed.length?` Au moins un est dans la graine, les ${SEED_NT} nt côté PAM, où un mésappariement fait chuter l'activité : attendez-vous à une efficacité très inégale entre donneurs.` : " Tous sont du côté opposé au PAM, où un mésappariement est mieux toléré — l'effet devrait rester limité."} Sans objet sur une lignée isogénique.`
         :`${g.snpSpacer.length} common variant${g.snpSpacer.length>1?"s":""} under the spacer (${g.snpSpacer.map(v=>`${v.id} at ${v.off+1} nt from the PAM`).join(", ")}).${seed.length?` At least one sits in the seed, the ${SEED_NT} nt next to the PAM, where a mismatch collapses activity: expect efficiency to vary sharply between donors.` : " All are on the PAM-distal side, where a mismatch is better tolerated — the effect should stay limited."} Irrelevant on an isogenic line.`
    }" tabindex="0">${g.snpSpacer.length} SNP</span>`);
  }
  if(g.rep)
    out.push(`<span class="chip ${g.repDispersed?"c-warn":"c-mut"}" data-tip="${
      fr?`Le protospacer chevauche un élément répété : ${g.rep.name} (${g.rep.cls}).${g.repDispersed?" C'est un répété dispersé, présent en de nombreuses copies ailleurs dans le génome : ce guide a des off-targets par construction, et CRISPOR en trouvera beaucoup." : " C'est une région de faible complexité : la spécificité est moins en cause que la synthèse de l'oligo et la PCR de validation, souvent difficiles ici."}`
         :`The protospacer overlaps a repeat: ${g.rep.name} (${g.rep.cls}).${g.repDispersed?" It is an interspersed repeat with many copies elsewhere in the genome: this guide has off-targets by construction, and CRISPOR will find plenty." : " It is a low-complexity region: specificity is less the issue than oligo synthesis and the validation PCR, both often awkward here."}`
    }" tabindex="0">${g.rep.cls==="Low_complexity"||g.rep.cls==="Simple_repeat"?(fr?"faible compl.":"low compl."):g.rep.cls}</span>`);
  return out.join(" ");
}
