import {LOCUS_PAD, buildCds, buildExonModel, refHowLabel} from "../bio/model.js";
import {clearNear, noGeneFound} from "../ui/genes.js";
import {GC, RC} from "../bio/seq.js";
import {$, needGene, say} from "../core/dom.js";
import {F, coord} from "../core/i18n.js";
import {S} from "../core/state.js";
import {xlRow} from "../io/export.js";
import {canonSymbol, gencodeTx, jget, locateGene, refseqTx} from "../data/ucsc.js";
import {pamOk} from "./base.js";

const SGRNA_SCAFFOLD="GTTTTAGAGCTAGAAATAGCAAGTTAAAATAAGGCTAGTCCGTTATCAACTTGAAAAAGTGGCACCGAGTCGGTGC";

/* The nCas9(H840A) nick is 3 nt 5' of the PAM. Anchoring it to the PAM instead
   of to the protospacer start is what keeps the arithmetic correct when the
   spacer length is not 20 - which it stops being the moment a 5' G is
   prepended for U6, giving a 21 nt spacer whose nick sits between 18 and 19.
   Returns the LAST spacer position 5' of the nick. */
export const nickFromPam = spacerLen => spacerLen-3;
const SPACER_LEN=20;
/* RTT ceiling, from Doman et al. 2022: "the optimal RTT range is even
   larger (10 to 74 nt)". Module scope because the renderer has to quote it
   when the ceiling is what trimmed the screening matrix. */
export const RTT_MAX=74;

/* Does the edit destroy the PAM? Whether it does depends on the nuclease the
   user picked, not on a hardcoded G: NGG (/^.GG$/) dies as soon as either G
   goes, NG (/^.G./) only when the G at position 2 goes, and NRN (/^.[AG]./)
   survives G->A outright. So the decision is pamOk against the PAM read back
   off the EDITED protospacer strand - never ed.alt, which is in cDNA
   orientation and disagrees with the protospacer on half the gene-strand x
   protospacer-strand combinations.
   Returns null when nothing happened to the PAM, "weak" when the G became an A
   (SpCas9 tolerates NAG and NGA, so the PAM is hit rather than destroyed), and
   "gone" otherwise. Exported so the nuclease dependence is testable.

   It used to take the edit offset, demand it be 5 or 6, and then judge the ONE
   base at that offset. Both halves were wrong for an edit longer than a base,
   which is most of what this tab is for. A codon swap whose first change lands
   on the PAM's N - AGG -> TTT - reported nothing at all, so a design that
   destroys the PAM outright lost the green chip that is one of its selling
   points; and AGG -> AAT reported "weak", printing "PAM hit (to A)" over a PAM
   whose third base is a T. The edited PAM is already read back off the edited
   strand by the caller, so it IS the evidence: comparing it with the original
   needs no offset, and the parameter is gone rather than left to mislead.

   "weak" is a claim about a measured tolerance - SpCas9 still uses NAG and NGA,
   badly - and the test for it is a property of the EDITED PAM, not of which
   bases moved: the PAM is one restored G away from working, at a position
   holding an A. NAA is not NAG and gets no credit; CAG is, even though the N
   also changed, because the N was never required. Written as a probe against
   the nuclease's own pattern so SpG and SpRY answer for themselves. The chip
   is green for "gone" and amber for "weak", so over-reporting weakness is not
   the safe direction either - it withholds a real advantage of the design. */
export function pamDestroyed(pam,edPam,pamKind){
  if(!pam||!edPam||edPam===pam) return null;
  if(!pamOk(pam,pamKind)) return null;           // nothing was there to destroy
  if(pamOk(edPam,pamKind)) return null;          // still a substrate
  for(let i=0;i<edPam.length;i++){
    if(edPam[i]!=="A") continue;
    if(pamOk(edPam.slice(0,i)+"G"+edPam.slice(i+1),pamKind)) return "weak";
  }
  return "gone";
}

/* The PE3 secondary-nick window, and the strip inside it the 2022 protocol
   calls less good. Written as bare literals in two guards and restated in
   three tooltip sentences and the Method page, with nothing connecting them.
     PE3_MIN..PE3_MAX  the band a PE3 nick must fall in at all;
     PE3_GOOD_MIN      below this the design is still offered but flagged
                       off-band, because PE3_MIN was the 2019 lower bound and
                       the 2022 protocol tightened the optimum.
   PE3b has no window at all - see the comment at the guard. */
export const PE3_MIN=40, PE3_MAX=90, PE3_GOOD_MIN=50;

/* Where the edit sits in each of the two windows the PE3 scanner reads.
 *
 * The anchor gEdit is the first edited base IN THE GENE'S DIRECTION, so on a
 * minus-strand gene it is the HIGHEST forward coordinate of the edit - and
 * applyEdit knows that: it writes a codon from at-2, and splices an insertion
 * in BEFORE at where the plus strand splices it in after. This used to be
 * re-derived by mapping the anchor forward by the insertion length, which
 * landed on the first base AFTER the insert on a minus-strand gene, on the
 * base before it on a plus-strand one, and on the wrong end of a minus-strand
 * codon. A PE3b guide whose spacer really does cover the inserted bases was
 * then tested against an interval that misses them, and vanished - the quiet
 * direction, since the better design is the one that disappears.
 *
 * Two windows, two spans, because an insertion exists in one and not the
 * other. In the edited window the insert occupies [spliceAt, spliceAt+len-1];
 * in the reference there is nothing there yet and what a PE3 guide must stay
 * clear of is the junction it will be spliced into, so the span is the pair
 * of bases around it. A deletion is the mirror: n bases in the reference, a
 * junction in the edited window.
 *
 * spliceAt, delta and gone are applyEdit's own splice point, length change
 * and deleted count, passed in rather than recomputed.
 */
export function editSpans({kind,atRef,spliceAt,delta,gone,geneMinus}){
  const span=(a0,n0)=>({at:Math.max(0,a0),len:Math.max(1,n0)});
  const codonAt = geneMinus?atRef-2:atRef;
  return {
    editEd:  kind==="ins"   ? span(spliceAt,delta)
           : kind==="del"   ? span(spliceAt-1,2)
           : kind==="codon" ? span(codonAt,3)
           :                  span(atRef,1),
    editRef: kind==="ins"   ? span(spliceAt-1,2)
           : kind==="del"   ? span(spliceAt,gone)
           : kind==="codon" ? span(codonAt,3)
           :                  span(atRef,1)
  };
}

/* The PE3 / PE3b secondary-nick scanner.
 *
 * Lifted out of designPrime and exported, because two coordinate conventions
 * met inside it and nothing could assert the result. The suite's own header
 * counts nine blocks that re-implement production logic locally; the reason
 * is always the same, a pure rule living inside a DOM-bound entry point. This
 * one is pure, so it is a function.
 *
 * Two geometries it has to get right, both found by an outside review:
 *
 *  - The nick scales. A plus-strand protospacer is stored here by the LAST
 *    BASE 5' of its nick; a minus-strand one by the BOUNDARY itself. The
 *    secondary guide is always on the opposite strand to the pegRNA, so the
 *    distance always crossed the two conventions and was always one out: a
 *    guide at exactly PE3_MAX read as PE3_MAX+1 and was dropped, one at
 *    PE3_MIN read as PE3_MIN-1 and was dropped. Both are converted to the
 *    boundary here before anything is subtracted.
 *
 *  - WHERE the edit is. `edit` is a half-open-free {at,len} span in the
 *    window being scanned, and the caller supplies a different one for the
 *    edited window and the reference - an insertion exists in one and not the
 *    other. It used to be derived by mapping the reference anchor forward,
 *    which pointed past the insert on a minus-strand gene and before it on a
 *    plus-strand one.
 *
 * Returns the candidates in window order; the caller ranks them.
 */
export function scanNick2({win,nickIdx,nickStrand,edit,opp,pamKind,refWin,fromEdited}){
  const out=[];
  const nickB = nickStrand==="+" ? nickIdx+1 : nickIdx;
  const editIdx=edit.at, editLen=edit.len;
  for(let i=0;i+23<=win.length;i++){
    let sp,pm,nick2;
    if(opp==="+"){ sp=win.slice(i,i+20); pm=win.slice(i+20,i+23); nick2=i+17; }
    else{ sp=RC(win.slice(i+3,i+23)); pm=RC(win.slice(i,i+3)); nick2=i+6; }
    if(/[^ACGT]/.test(sp)||!pamOk(pm,pamKind)) continue;
    const spLo=opp==="+"?i:i+3, spHi=opp==="+"?i+19:i+22;   // spacer span in window
    const covers = editIdx+editLen-1>=spLo && editIdx<=spHi;
    if(fromEdited!==covers) continue;        // PE3b from edited, PE3 from reference
    const dist=Math.abs(nick2-nickB);
    /* PE3: Doman 2022 gives "the optimal secondary nick is 50-90 nt
       upstream or downstream of the epegRNA-guided nick" - 40 was the
       2019 figure. 40-50 is kept but ranked below the recommended band
       rather than accepted silently.
       PE3b: the protocol gives NO distance window. Its only rule is to
       position the protospacer so it "overlaps with the edited base(s)",
       and it recommends trying PE3b "whenever possible". The old 15 nt
       floor came from double-strand-break reasoning that does not apply
       here - a PE3b guide can only anneal once the edit is installed, so
       the two nicks are not contemporaneous, which is the whole mechanism
       by which PE3b lowers indels. Worse, the d/6 term favours small
       nick-to-edit distances, where almost every PE3b offset fell under
       15: the tool preferred pegRNAs for which it then reported no PE3b.
       The 100 nt cap was unreachable anyway and is gone. */
    if(!fromEdited&&(dist<PE3_MIN||dist>PE3_MAX)) continue;
    /* A PE3b guide is only PE3b if its spacer cannot anneal to the UNEDITED
       allele. Covering the edit is not enough: inserting into a homopolymer,
       or a change inside a repeat, can leave the edited spacer still present
       in the reference. Then it cuts both alleles and is just a badly placed
       PE3 guide. */
    if(fromEdited&&refWin&&(refWin.indexOf(sp)>=0||refWin.indexOf(RC(sp))>=0)) continue;
    out.push({spacer:sp,pam:pm,strand:opp,dist,pe3b:fromEdited,
              needG:sp[0]!=="G", tRun:tMax(sp),
              offBand:!fromEdited&&(dist<PE3_GOOD_MIN)});
  }
  return out;
}

/* The three PBS lengths the protocol prescribes, hoisted out of designPrime
   and exported: the x.pbslen tooltip restates them as "10, 13 et 15 nt" in
   both languages, and tools/test.mjs parsed them out of the source with a
   regex because there was nothing to import. */
export const PBS_LENGTHS=[10,13,15];
/* Doman 2022 puts MMR-evading silent mutations at "insertions and deletions
   of fewer than 13 nt". The prose quotes that sentence verbatim, inside
   quotation marks, so it is a citation and stays literal; the constant is
   named here and pinned to the quoted figure by the test suite, which is what
   stops the code drifting away from the sentence beside it. */
export const MMR_MAX_NT=13;

/** Longest run of consecutive T. */
export function tMax(s){ let b=0,n=0; for(const c of s){ n=c==="T"?n+1:0; if(n>b)b=n; } return b; }

/* Poly-T, measured the way PRIDICT measured it. Mathis et al., Nat Biotechnol
   2023 define the quantity as "consecutive T bases in the spacer or extension
   sequence (RTT + PBS)" - the extension CONCATENATED, so a run that straddles
   the RTT/PBS junction counts. Checking RTT and PBS separately, which is what
   this file did, misses exactly that case: an RTT ending TT followed by a PBS
   starting TT is a 4T tract the old test called clean.
   Their measured median editing efficiency: 55 % with no tract, 43 % at three
   consecutive T, 10 % at four, 1 % at five. So this is graded, not binary, and
   the step that matters is 3 -> 4, a 4.3-fold loss.
   This is a Pol III effect and applies to U6-driven expression only; a
   chemically synthesised pegRNA is unaffected. */
export function polyRank(spacer,ext){
  const n=Math.max(tMax(spacer),tMax(ext));
  return n>=5?{n,sev:"dead"} : n===4?{n,sev:"bad"} : n===3?{n,sev:"mild"} : {n,sev:null};
}

/* Type IIS recognition sites that break the standard Golden Gate assembly the
   protocol uses: BsaI (GGTCTC) for the acceptor plasmids and Esp3I/BsmBI
   (CGTCTC), which the PRIDICT library cloning itself relies on. Both strands. */
const TYPEIIS=[["BsaI","GGTCTC","GAGACC"],["Esp3I/BsmBI","CGTCTC","GAGACG"]];
export function typeIIS(seq){
  return TYPEIIS.filter(([,f,r])=>seq.includes(f)||seq.includes(r)).map(x=>x[0]);
}

/* Every codon encoding a residue, not just the nearest one.
   The old rule kept whichever codon needed the fewest substitutions and threw
   the rest away - and when two tied, which one survived was decided by
   Object.keys() iteration order. For H->Q from CAT, CAA and CAG both need one
   substitution; the user silently got CAA and never learned CAG existed. They
   are not interchangeable: they install a different base, so they form a
   different heteroduplex mismatch, and only one of them may fall on a G of the
   PAM - the single case where PRIDICT measured efficiency going UP and
   unintended editing going DOWN.
   Sorted by substitution count, then alphabetically so the order is stated
   rather than incidental. */
export function codonOptions(cod,toAA){
  const out=[];
  for(const c of Object.keys(CODE)){
    if(CODE[c]!==toAA) continue;
    const pos=[]; for(let k=0;k<3;k++) if(c[k]!==cod[k]) pos.push(k);
    out.push({c,d:pos.length,pos});
  }
  return out.sort((a,b)=>a.d-b.d||(a.c<b.c?-1:1));
}
/* Set by the UI when the user picks an alternative codon; cleared on a new
   edit. A module-level seam rather than a parameter, because parseEdit is
   called from several places and none of them should have to know. */
let FORCED_CODON=null;
export function setForcedCodon(c){ FORCED_CODON=c||null; }

const CODE={TTT:"F",TTC:"F",TTA:"L",TTG:"L",CTT:"L",CTC:"L",CTA:"L",CTG:"L",ATT:"I",ATC:"I",ATA:"I",ATG:"M",
 GTT:"V",GTC:"V",GTA:"V",GTG:"V",TCT:"S",TCC:"S",TCA:"S",TCG:"S",CCT:"P",CCC:"P",CCA:"P",CCG:"P",
 ACT:"T",ACC:"T",ACA:"T",ACG:"T",GCT:"A",GCC:"A",GCA:"A",GCG:"A",TAT:"Y",TAC:"Y",TAA:"*",TAG:"*",
 CAT:"H",CAC:"H",CAA:"Q",CAG:"Q",AAT:"N",AAC:"N",AAA:"K",AAG:"K",GAT:"D",GAC:"D",GAA:"E",GAG:"E",
 TGT:"C",TGC:"C",TGA:"*",TGG:"W",CGT:"R",CGC:"R",CGA:"R",CGG:"R",AGT:"S",AGC:"S",AGA:"R",AGG:"R",
 GGT:"G",GGC:"G",GGA:"G",GGG:"G"};

const AA3={Ala:"A",Arg:"R",Asn:"N",Asp:"D",Cys:"C",Gln:"Q",Glu:"E",Gly:"G",His:"H",Ile:"I",Leu:"L",
 Lys:"K",Met:"M",Phe:"F",Pro:"P",Ser:"S",Thr:"T",Trp:"W",Tyr:"Y",Val:"V",Ter:"*"};

export function parseEdit(txt,cds){
  const t=txt.trim().replace(/\s+/g,"");
  let m;
  if((m=/^c\.(\d+)([ACGT])>([ACGT])$/i.exec(t)))
    return {kind:"sub",cdsPos:+m[1],ref:m[2].toUpperCase(),alt:m[3].toUpperCase()};
  if((m=/^c\.(\d+)_?(\d+)?ins([ACGT]+)$/i.exec(t))){
    const a=+m[1], b=m[2]===undefined?null:+m[2];
    /* HGVS writes an insertion between the two FLANKING nucleotides, so the
       second coordinate is the first plus one and nothing else. The regex
       captured it and the code then threw it away, so c.400_900insATG came
       back as an ordinary insertion after c.400: a contradictory request
       silently reinterpreted into a design that looks entirely normal, which
       is the worst way to be wrong here. Refused by name instead. */
    if(b!==null&&b!==a+1) return {err:"ins-span",from:a,to:b};
    return {kind:"ins",cdsPos:a,ins:m[3].toUpperCase()};
  }
  if((m=/^c\.(\d+)_(\d+)del$/i.exec(t))){
    const a=+m[1], b=+m[2];
    /* A reversed range parsed, and the negative length it implies travelled
       downstream rather than stopping here. */
    if(b<a) return {err:"del-reversed",from:a,to:b};
    return {kind:"del",cdsPos:a,cdsEnd:b};
  }
  if((m=/^c\.(\d+)del$/i.exec(t)))
    return {kind:"del",cdsPos:+m[1],cdsEnd:+m[1]};
  if((m=/^p\.([A-Z][a-z]{2}|[A-Z])(\d+)([A-Z][a-z]{2}|[A-Z]|\*)$/.exec(t))){
    const from=AA3[m[1]]||m[1], to=m[3]==="*"?"*":(AA3[m[3]]||m[3]), aa=+m[2];
    // Reject letters that are not amino acids, rather than reporting them as a
    // mismatch against the protein — the user mistyped, they did not miscount.
    const AA1="ACDEFGHIKLMNPQRSTVWY";
    if(!AA1.includes(from)) return {err:"bad-aa",which:m[1]};
    if(to!=="*"&&!AA1.includes(to)) return {err:"bad-aa",which:m[3]};
    const i=(aa-1)*3, cod=cds.slice(i,i+3);
    if(cod.length<3) return {err:"aa-range"};
    if(CODE[cod]!==from) return {err:"aa-mismatch",found:CODE[cod],cod};
    const alts=codonOptions(cod,to);
    if(!alts.length) return {err:"no-codon"};
    /* FORCED overrides the default. The default is still the fewest
       substitutions, but it is no longer the only thing the user can see:
       alts travels with the edit so the UI can offer the rest. */
    const best = (FORCED_CODON && alts.find(a=>a.c===FORCED_CODON)) || alts[0];
    /* Which codon is actually in use, carried explicitly. The UI used to infer
       it from `alt`, which only holds a codon when the swap needs two or three
       substitutions; for the common one-substitution case alt is a single base,
       so no button was ever marked as current and two codons that look
       identical in the list were indistinguishable. */
    const meta={alts,fromCod:cod,aaFrom:from,aaTo:to,aaPos:aa,chosen:best.c};
    if(best.d===1) return Object.assign({kind:"sub",cdsPos:i+best.pos[0]+1,ref:cod[best.pos[0]],alt:best.c[best.pos[0]],
                           note:`${from}${aa}${to} · ${cod}→${best.c}`},meta);
    return Object.assign({kind:"codon",cdsPos:i+1,ref:cod,alt:best.c,
                          note:`${from}${aa}${to} · ${cod}→${best.c} (${best.d} substitutions)`},meta);
  }
  return null;
}

export async function designPrime(){
  const fr=S.lang==="fr";
  let gene=$("xGene").value.trim(), species=$("xSpecies").value;
  const sys=$("xSys").value, pamKind=$("xPam").value;
  $("xOut").innerHTML="";
  /* Cleared before the run, so a failure cannot leave the previous result in
     state. applyLang re-renders every tab that holds one, so a language switch
     after a failed run used to paint the old success back over the error. */
  S.prime=null;
  if(!gene){ needGene("stX"); return; }
  if(!$("xEdit").value.trim()){ say("stX",(fr)=>fr?"Décrivez l'édition voulue.":"Describe the edit you want.",true); return; }
  $("goPrime").disabled=true;
  try{
    say("stX",(fr)=>fr?"Analyse du gène…":"Analysing the gene…");
    const loc=await locateGene(gene,species);
    if(!loc){ noGeneFound("stX","xGene"); return; }
    const a=Math.max(0,loc.start-LOCUS_PAD), b=loc.end+LOCUS_PAD;
    let tx=await gencodeTx(gene,species,loc.chrom,a,b);
    if(!tx.length) tx=await refseqTx(gene,species,loc.chrom,a,b);
    if(!tx.length){ say("stX",(fr)=>F().noCoding,true); return; }
    gene=canonSymbol(tx,gene);
    /* Remembered only once the annotation has confirmed it, in the spelling
       the annotation uses - so the suggestion list never teaches a typo. */
    clearNear("xGene");
    const m=buildExonModel(tx), ref=m.ref;
    const j=await jget("/getData/sequence",{genome:species,chrom:loc.chrom,start:a,end:b});
    const dna=String(j.dna||"").toUpperCase();
    const C=buildCds(ref,m.rows,dna,a);

    const ed=parseEdit($("xEdit").value,C.seq);
    if(!ed||ed.err){
      say("stX","");
      $("xOut").innerHTML=`<div class="note warn">${fr
        ? (ed&&ed.err==="aa-mismatch"
            ? `L'acide aminé demandé ne correspond pas à la protéine : le codon à cette position est <b>${ed.cod}</b>, soit ${ed.found}. Vérifiez la numérotation, qui dépend du transcrit de référence (${ref.name}).`
            : ed&&ed.err==="aa-range" ? `Position hors de la séquence codante : le transcrit ${ref.name} code ${Math.floor(C.seq.length/3)-1} acides aminés.`
            : ed&&ed.err==="bad-aa" ? `<b>${ed.which}</b> n'est pas un acide aminé. Utilisez le code à une lettre (R, H, W…) ou à trois lettres (Arg, His, Trp…), ou <code>*</code> pour un codon stop.`
            : ed&&ed.err==="ins-span" ? `Une insertion se note entre les deux nucléotides qui l'encadrent, donc deux positions consécutives : <code>c.${ed.from}_${ed.from+1}ins…</code>. <code>c.${ed.from}_${ed.to}ins…</code> ne décrit pas une insertion. Précisez où elle doit tomber.`
            : ed&&ed.err==="del-reversed" ? `Intervalle inversé : <code>c.${ed.from}_${ed.to}del</code> finit avant de commencer. Écrivez <code>c.${ed.to}_${ed.from}del</code> si c'est bien cette délétion que vous voulez.`
            : "Syntaxe non reconnue. Formats acceptés : <code>c.400G&gt;A</code>, <code>p.R133H</code>, <code>c.400_401insATG</code>, <code>c.400_405del</code>.")
        : (ed&&ed.err==="aa-mismatch"
            ? `The requested amino acid does not match the protein: the codon at that position is <b>${ed.cod}</b>, i.e. ${ed.found}. Check the numbering, which depends on the reference transcript (${ref.name}).`
            : ed&&ed.err==="aa-range" ? `Position outside the coding sequence: transcript ${ref.name} codes for ${Math.floor(C.seq.length/3)-1} amino acids.`
            : ed&&ed.err==="bad-aa" ? `<b>${ed.which}</b> is not an amino acid. Use the one-letter code (R, H, W…) or the three-letter code (Arg, His, Trp…), or <code>*</code> for a stop codon.`
            : ed&&ed.err==="ins-span" ? `An insertion is written between the two nucleotides that flank it, so two consecutive positions: <code>c.${ed.from}_${ed.from+1}ins…</code>. <code>c.${ed.from}_${ed.to}ins…</code> does not describe an insertion. Say where it should land.`
            : ed&&ed.err==="del-reversed" ? `Reversed interval: <code>c.${ed.from}_${ed.to}del</code> ends before it starts. Write <code>c.${ed.to}_${ed.from}del</code> if that is the deletion you meant.`
            : "Unrecognised syntax. Accepted: <code>c.400G&gt;A</code>, <code>p.R133H</code>, <code>c.400_401insATG</code>, <code>c.400_405del</code>.")}</div>`;
      return;
    }
    // Validate the reference base(s) against the real CDS.
    const i0=ed.cdsPos-1;
    // Out of range first: otherwise a position past the stop codon is reported
    // as a base mismatch against an undefined base, which reads as a bug.
    const last = ed.kind==="del" ? ed.cdsEnd : ed.kind==="ins" ? ed.cdsPos+1 : ed.cdsPos;
    if(i0<0||last>C.seq.length){
      say("stX","");
      $("xOut").innerHTML=`<div class="note warn">${fr
        ?`Position hors de la séquence codante : le transcrit ${ref.name} compte ${C.seq.length} nucléotides codants (${Math.floor(C.seq.length/3)-1} acides aminés), donc c.1 à c.${C.seq.length}.`
        :`Position outside the coding sequence: transcript ${ref.name} has ${C.seq.length} coding nucleotides (${Math.floor(C.seq.length/3)-1} amino acids), so c.1 to c.${C.seq.length}.`}</div>`;
      return;
    }
    if(ed.kind==="sub"&&C.seq[i0]!==ed.ref){
      say("stX","");
      $("xOut").innerHTML=`<div class="note warn">${fr
        ?`La base de référence ne correspond pas : la position c.${ed.cdsPos} porte un <b>${C.seq[i0]||"?"}</b>, pas un ${ed.ref}. La numérotation dépend du transcrit ${ref.name}.`
        :`The reference base does not match: position c.${ed.cdsPos} carries a <b>${C.seq[i0]||"?"}</b>, not a ${ed.ref}. Numbering depends on transcript ${ref.name}.`}</div>`;
      return;
    }
    const mp=C.map[i0];
    if(!mp){ say("stX",(fr)=>fr?"Position hors de la séquence codante.":"Position outside the coding sequence.",true); return; }
    // The edit is written into one contiguous stretch of genomic DNA, so every
    // CDS base it touches must be genomically adjacent and in the same exon.
    // A codon, an insertion point or a deletion straddling a splice junction
    // cannot be written by a single pegRNA — refuse instead of writing nonsense.
    const span = ed.kind==="codon" ? 3
               : ed.kind==="del"   ? (ed.cdsEnd-ed.cdsPos+1)
               : ed.kind==="ins"   ? 2
               : 1;
    for(let k=0;k<span-1;k++){
      const u=C.map[i0+k], v=C.map[i0+k+1];
      if(!u||!v||u.exon!==v.exon||Math.abs(v.g-u.g)!==1){
        say("stX","");
        $("xOut").innerHTML=`<div class="note warn">${fr
          ?`L'édition demandée franchit une jonction exon-exon (exon ${u?u.exon:"?"} → exon ${v?v.exon:"?"} dans le transcrit ${ref.name}). Les bases concernées ne sont pas contiguës dans le génome : un seul pegRNA ne peut pas les réécrire. Décomposez l'édition, ou visez une position entièrement interne à un exon.`
          :`The requested edit crosses an exon-exon junction (exon ${u?u.exon:"?"} → exon ${v?v.exon:"?"} in transcript ${ref.name}). The bases involved are not contiguous in the genome, so a single pegRNA cannot rewrite them. Split the edit, or target a position wholly inside one exon.`}</div>`;
        return;
      }
    }
    const gEdit=mp.g;                       // genomic position of the first edited base
    const geneMinus=C.minus;
    say("stX",(fr)=>fr?"Recherche des protospacers…":"Searching protospacers…");

    // Apply the edit to a genomic window, on the + strand of the genome.
    const applyEdit=(seqPlus,offset)=>{
      const s=seqPlus.split("");
      const at=gEdit-offset;
      if(ed.kind==="sub"){ s[at]= geneMinus?RC(ed.alt):ed.alt; return s.join(""); }
      if(ed.kind==="codon"){
        const alt=geneMinus?RC(ed.alt):ed.alt;
        const start=geneMinus?at-2:at;
        for(let k=0;k<3;k++) s[start+k]=alt[k];
        return s.join("");
      }
      if(ed.kind==="ins"){
        const ins=geneMinus?RC(ed.ins):ed.ins;
        s.splice(geneMinus?at:at+1,0,ins); return s.join("");
      }
      if(ed.kind==="del"){
        const n=ed.cdsEnd-ed.cdsPos+1;
        const gs=[]; for(let k=0;k<n;k++){ const q=C.map[i0+k]; if(q) gs.push(q.g); }
        gs.sort((x,y)=>x-y);
        const from=gs[0]-offset;
        s.splice(from,n); return s.join("");
      }
      return seqPlus;
    };

    /* Design bounds follow Doman et al., Nat Protoc 2022 (PMC9799714), the
       current Liu-lab protocol, rather than the 2019 paper.

       HOMOLOGY depends on the EDIT, which the old fixed {10,13,16} ignored:
       "For small changes such as SNPs, the shortest RTT length tested should
       encode at least 7 nt of homology downstream of the edit... For larger
       edits such as the insertion of epitope tags, a longer stretch of
       downstream homology (~20 nt minimum) is recommended", plus "two longer
       RTT lengths (~4-10 nt longer than the minimum)". With a 16 nt ceiling
       every indel design the tool emitted sat below the recommended minimum.
       The 1-4 nt indel row interpolates between the two published rules and is
       labelled as judgement, not citation. */
    const edLen = ed.kind==="ins" ? ed.ins.length
                : ed.kind==="del" ? (ed.cdsEnd-ed.cdsPos+1)
                : 0;                                    // sub / codon swap
    const HOMO = edLen===0   ? [7,12,17]
               : edLen>=5    ? [20,25,30]
               : [10,15,20];                            // 1-4 nt indel: judgement
    /* PBS: the protocol's first-pass panel is three lengths, verbatim - "PBS
       lengths of 10, 13, and 15 are promising candidates for most sites". It
       also reports optimal lengths "ranged from 8 to 15 nt", but 8 and 12 are
       the SECOND round ("if the optimal PBS length is found to be 10 nt in the
       initial screen, PBS lengths of 9 and 11 nt can be tried"). Shipping five
       lengths turned the advertised 3 PBS x 3 RTT = 9 panel into 15 oligos per
       protospacer, 30 across the pair, which is not what is cited below. */
    const PBSL=PBS_LENGTHS;
    /* RTT_MAX is module scope (74 nt, Doman 2022): the old hard reject at 40
       excluded designs its own authors found best. Long RTTs are ranked down,
       not deleted. */

    const cands=[];
    const W=260;                                  // search window around the edit
    // The horizon follows the RTT budget instead of a magic 35: no published
    // maximum nick-to-edit distance was found, and in practice it is the RTT
    // ceiling that binds.
    const DMAX=Math.min(70,RTT_MAX-Math.min(...HOMO));
    for(const strand of ["+","-"]){
      for(let d=1;d<=DMAX;d++){                   // nick-to-edit distance
        // nick sits d nt upstream (5' on the protospacer strand) of the edit
        const nickPlus = strand==="+" ? gEdit-d : gEdit+d;
        // protospacer position from the nick
        let spacer,pam,protoStartPlus;
        const L=SPACER_LEN, nk=nickFromPam(L), pamLen=3;
        if(strand==="+"){
          protoStartPlus=nickPlus-(nk-1);         // nick after position nk
          spacer=dna.slice(protoStartPlus-a,protoStartPlus-a+L);
          pam=dna.slice(protoStartPlus-a+L,protoStartPlus-a+L+pamLen);
        }else{
          const protoEndPlus=nickPlus+(nk-1);
          spacer=RC(dna.slice(protoEndPlus-a-(L-1),protoEndPlus-a+1));
          pam=RC(dna.slice(protoEndPlus-a-(L-1)-pamLen,protoEndPlus-a-(L-1)));
        }
        if(!spacer||spacer.length!==L||/[^ACGT]/.test(spacer)) continue;
        if(!pamOk(pam,pamKind)) continue;
        // Build the edited sequence read 5'->3' on the protospacer strand,
        // starting one base 3' of the nick.
        const wStart=Math.min(nickPlus,gEdit)-W, wEnd=Math.max(nickPlus,gEdit)+W;
        const winPlus=dna.slice(wStart-a,wEnd-a);
        const editedPlus=applyEdit(winPlus,wStart);
        const strandSeq = strand==="+" ? editedPlus : RC(editedPlus);
        // index of the base just 3' of the nick, in strandSeq
        const nickIdx = strand==="+" ? (nickPlus-wStart+1) : (wEnd-nickPlus);
        // PBS comes from the UNEDITED genome, 5' of the nick
        const unStrand = strand==="+" ? winPlus : RC(winPlus);
        // Locate the edit on the protospacer strand by diffing the edited and
        // unedited sequences, instead of inferring it from the CDS distance.
        // The CDS runs in the gene's direction, which may be opposite to the
        // protospacer strand, so a multi-base edit (a codon swap, a deletion)
        // can straddle the nick even though its first base looks downstream.
        // Everything the flap must rewrite has to lie 3' of the nick: if the
        // first difference falls at or before the nick, the PBS would anneal
        // to bases that the edit removes or changes, and the design is void.
        let fd=0; const lim=Math.min(unStrand.length,strandSeq.length);
        while(fd<lim && unStrand[fd]===strandSeq[fd]) fd++;
        let k=0;
        while(k<lim-fd && unStrand[unStrand.length-1-k]===strandSeq[strandSeq.length-1-k]) k++;
        const lastEd=strandSeq.length-1-k;      // last changed index, edited strand
        if(fd<nickIdx) continue;                // edit straddles or precedes the nick
        const reach=lastEd+1-nickIdx;           // nt the flap must write to realise the edit
        for(const pbsL of PBSL){
          const pbsStart=nickIdx-pbsL;
          if(pbsStart<0) continue;
          const pbsGen=unStrand.slice(pbsStart,nickIdx);        // 5'->3' on protospacer strand
          if(pbsGen.length!==pbsL||/[^ACGT]/.test(pbsGen)) continue;
          const PBS=RC(pbsGen);
          for(const homo of HOMO){
            // From position 18 the flap carries: the run up to and through the
            // edit (`reach`), then `homo` nt of homology to the genome.
            const need=Math.max(reach,0)+homo;
            if(need>RTT_MAX) continue;
            const rttLen=need;
            const templ=strandSeq.slice(nickIdx,nickIdx+rttLen);
            if(templ.length!==rttLen||/[^ACGT]/.test(templ)) continue;
            const RTT=RC(templ);
            /* The protocol says to omit designs whose 3' extension begins with
               cytosine, but is explicit that it is their observation and "not
               others". Dropping ~25 % of candidates on a single-lab effect is
               how a usable target returns nothing, so these are kept, flagged,
               and heavily penalised - and only surfaced at all when no clean
               design exists. */
            const startsC=RTT[0]==="C";
            /* Poly-U, graded and measured across the RTT/PBS junction. See
               polyRank above for why the old per-component test was wrong. */
            const ext=RTT+PBS;
            const poly=polyRank(spacer,ext);
            const polyT=poly.sev!==null;
            /* The base of the genome immediately 3' of where the flap ends,
               and the last base of the flap itself. PRIDICT's SHAP analysis:
               "a G after the edited flap (flapbaseafter_G) leading to higher
               editing efficiency and a G before the edited flap end
               (flapbasebefore_G) leading to a lower editing efficiency", and
               flapbaseafter_G moved intended and unintended editing in
               OPPOSITE directions - consistent with protection against the
               single-base scaffold insertion, the scaffold ending in C.
               This is a preference used to choose among homology lengths that
               are already allowed; it never reopens the homology bound. */
            const flapAfter = strandSeq[nickIdx+rttLen] || "";
            const flapBefore= templ[templ.length-1] || "";
            /* Golden Gate: a Type IIS site anywhere in what you clone kills the
               assembly, and the spacer and extension are the two parts you
               order as oligos. */
            const iis=typeIIS(spacer+ext);
            // Report the distance actually measured on the protospacer strand,
            // from position 18 to the first base the flap changes.
            const dEff=fd-nickIdx+1;
            /* Does the edit land on a G of the NGG PAM? The nick sits between
               positions 17 and 18, so dEff 5 and 6 are PAM positions 22 and 23.
               Mathis 2023 (PRIDICT, 92,423 pegRNAs) found efficiency INCREASED
               and unintended editing DECREASED when the edited base was one of
               those G's, because destroying the PAM stops the editor
               re-targeting the corrected locus. It is the one place where
               moving the edit AWAY from the nick helps, which the old d/6 term
               actively penalised. The same screen notes G-to-A underperforms
               G-to-C and G-to-T there, since SpCas9 tolerates NAG and NGA. */
            /* Is the EDITED allele still a substrate? Everything 5' of the nick
               is unchanged by construction, so only spacer positions 18-20 and
               the PAM can have moved. Read them back off the edited strand
               rather than inferring from dEff, which gets insertions wrong.
               If the PAM is still valid and those three seed bases are
               unchanged, the prime editor can nick the corrected allele again,
               which drives reversion and indels. The protocol calls PAM- and
               seed-disrupting silent mutations "almost always beneficial". */
            const edPam  = strandSeq.slice(nickIdx+3,nickIdx+6);
            const edSeed = strandSeq.slice(nickIdx,nickIdx+3);
            const unSeed = unStrand.slice(nickIdx,nickIdx+3);
            const reNick = pamOk(edPam,pamKind) && edSeed===unSeed;
            const pamState= pamDestroyed(pam,edPam,pamKind);
            const pamG    = !!pamState;
            const pamWeak = pamState==="weak";
            const extGC=GC(ext);
            cands.push({strand,spacer,pam,d:dEff,pbsL,PBS,rttLen,RTT,homo,
              ext, nickPlus, startsC, polyT, poly, edLen, pamG, pamWeak, extGC,
              gcPbs:GC(PBS), flapAfter, flapBefore, iis, reNick,
              });
          }
        }
      }
    }
    if(!cands.length){
      say("stX","");
      /* Said "35 nt" long after the horizon stopped being 35: it follows the
         RTT budget, so it is RTT_MAX minus the shortest homology arm this edit
         needs — 67 nt for a substitution, 54 for an insertion or deletion of
         5 nt or more. Quoting a shorter reach than was searched tells the user
         to look for something the tool already looked at. */
      /* Two different failures used to share one message. If the edit alone
         already blows the RTT budget, no PAM helps: the flap would have to be
         longer than a pegRNA extension can be, and sending the user to SpG or
         SpRY asks them to re-run a search that cannot succeed. The floor is
         the edit's own span plus the shortest homology arm this edit class
         allows - 20 nt for an indel of 5 nt or more, so 55 nt of insertion is
         already past 74. */
      const floor=edLen+Math.min(...HOMO);
      if(edLen>0&&floor>RTT_MAX){
        /* Carry the article with the noun: "La insertion" is wrong, and an
           elision rule applied to a one-off template is not worth writing. */
        const kindFr=ed.kind==="ins"?"L'insertion":"La délétion", kindEn=ed.kind==="ins"?"insertion":"deletion";
        $("xOut").innerHTML=`<div class="note warn">${fr
          ?`${kindFr} demandée fait ${edLen} nt. Rien que pour l'écrire, le flap doit porter ces ${edLen} nt plus le bras d'homologie le plus court admis pour ce type d'édition (${Math.min(...HOMO)} nt), soit ${floor} nt — au-delà du RTT maximal de ${RTT_MAX} nt. Aucun protospacer et aucun PAM ne change cela : ce n'est pas un problème de portée, c'est la longueur de la matrice. Le prime editing simple n'est pas l'outil pour une édition de cette taille — voir twinPE et PRIME-Del (deux pegRNA), PASTE (intégrase) ou une recombinaison homologue classique.`
          :`The requested ${kindEn} is ${edLen} nt. To write it at all the flap must carry those ${edLen} nt plus the shortest homology arm this edit class allows (${Math.min(...HOMO)} nt), i.e. ${floor} nt — beyond the maximum RTT of ${RTT_MAX} nt. No protospacer and no PAM changes that: it is not a reach problem, it is template length. Plain prime editing is not the tool for an edit this size — see twinPE and PRIME-Del (two pegRNAs), PASTE (integrase), or classical homologous recombination.`}</div>`;
        return;
      }
      $("xOut").innerHTML=`<div class="note warn">${fr
        ?`Aucun protospacer utilisable avec un PAM ${pamKind} ne place un nick dans les ${DMAX} nt en amont de l'édition. Cette portée n'est pas arbitraire : elle vaut le RTT maximal (${RTT_MAX} nt) moins le bras d'homologie le plus court que cette édition exige (${Math.min(...HOMO)} nt). Élargissez le PAM (SpG ou SpRY) : c'est le cas d'usage principal de ces variants en édition prime.`
        :`No usable protospacer with an ${pamKind} PAM places a nick within ${DMAX} nt upstream of the edit. That reach is not arbitrary: it is the maximum RTT (${RTT_MAX} nt) minus the shortest homology arm this edit requires (${Math.min(...HOMO)} nt). Relax the PAM (SpG or SpRY): this is the main use case for those variants in prime editing.`}</div>`;
      return;
    }
    /* No score. The old penalty was a distance sort with decoration: d spanned
       5.67 units while the other three terms together reached 2.85, so nothing
       could reverse an ordering d had decided by more than ~17 nt - and two of
       those three pointed the wrong way against the PRIDICT screen of 92,423
       pegRNAs (Mathis 2023), where higher extension GC RAISED efficiency and
       longer RTT overhangs raised it further. A hand-weighted linear function
       of four variables is the weakest member of a family that screen already
       beat. Candidates are now SORTED by nick-to-edit distance and presented
       with their parameters.

       Deduplicating by spacer also threw away the wrong axis. Within one
       spacer d is fixed, so the survivor was whichever sat nearest PBS 13 and
       homology 13, and three "different" designs were the same point in design
       space at three spacers - zero PBS or RTT variation. In that screen the
       median spread between the worst and best pegRNA on the SAME protospacer
       was 31 percentage points. That is the axis the user must screen. */
    const bySpacer=new Map();
    for(const c of cands){ if(!bySpacer.has(c.spacer)) bySpacer.set(c.spacer,[]); bySpacer.get(c.spacer).push(c); }
    const spacers=[...bySpacer.values()].sort((A,B)=>A[0].d-B[0].d);
    /* Two protospacers, deliberately diversified rather than the two closest.
       Picking by smallest d alone can return protospacers offset by one or two
       nucleotides on the same strand, sharing 18 of 20 bases - which fail
       together if the cause is chromatin, secondary structure or spacer
       activity. Prefer the opposite strand, else a nick at least 5 nt away. */
    const chosen=[];
    if(spacers.length){
      chosen.push(spacers[0]);
      const first=spacers[0][0];
      const far=spacers.slice(1).find(g=>g[0].strand!==first.strand)
             || spacers.slice(1).find(g=>Math.abs(g[0].nickPlus-first.nickPlus)>=5);
      if(far) chosen.push(far);
    }
    /* For each, the protocol's own first-pass panel: "a 3 PBS x 3 RTT matrix,
       representing 9 epegRNAs total". One pegRNA is not an experiment. */
    const picked=chosen.map(group=>{
      const byKey=new Map();
      group.forEach(c=>byKey.set(c.pbsL+"|"+c.homo,c));
      const matrix=[...byKey.values()].sort((x,y)=>x.pbsL-y.pbsL||x.homo-y.homo);
      /* The head is only the row shown expanded; the whole matrix is ordered.
         Rank it by how much is measurably lost: a 5T tract costs 54 of 55
         points of median efficiency, a 4T tract 45, a 3T tract 12, and the
         C-start is a single-lab observation. A G after the flap end is a
         tie-break among rows that are otherwise equal. */
      const cost=c=>(c.poly.sev==="dead"?100:c.poly.sev==="bad"?60:c.poly.sev==="mild"?12:0)
                  + (c.startsC?8:0) + (c.iis.length?40:0)
                  + (c.flapAfter==="G"?-2:0) + (c.flapBefore==="G"?2:0);
      const head=matrix.slice().sort((x,y)=>cost(x)-cost(y))[0]||group[0];
      /* U6 needs a 5' G to initiate. PRIDICT's own library was built as
         "g + 19bp protospacer" rather than by substituting the first base,
         which preserves the protospacer and therefore the nick position. */
      const needG = head.spacer[0]!=="G";
      return Object.assign({},head,{matrix,needG});
    });
    /* MMR susceptibility of the edit itself, which is a property of the EDIT,
       not of any one pegRNA. Doman 2022: MMR-evading silent mutations are
       "particularly useful for desired edits that are point mutations and
       insertions and deletions of fewer than 13 nt" - larger edits distort the
       helix enough to evade MMR on their own. PRIDICT measured MLH1dn raising
       efficiency 3-fold in K562 and 2.1-fold in U2OS, and not at all in
       MMR-deficient HEK293T, so this changes the transfection mix, not the
       oligo. */
    const mmrClass = ed.kind==="sub" || ed.kind==="codon" || (edLen>0 && edLen<MMR_MAX_NT);

    // Secondary nicking guides, on the strand opposite the pegRNA's.
    //
    // Two regimes, and they are NOT the same search:
    //  - PE3: the nick is deliberately placed 40-90 nt from the pegRNA nick,
    //    which is where Anzalone 2019 found the best efficiency/indel balance.
    //    Its spacer must not touch the edit, so it also cuts the unedited
    //    allele — hence the indels.
    //  - PE3b: the spacer COVERS the edited base, so the guide only anneals
    //    once the edit is installed. That constraint fixes its position close
    //    to the edit, so the 40-90 nt window would exclude it entirely. It is
    //    searched separately, over whatever offsets the geometry allows, and
    //    its spacer must be read from the EDITED sequence — that is the oligo
    //    to order, and the point of the design.
    if(sys==="pe3") picked.forEach(p=>{
      const opp=p.strand==="+"?"-":"+";
      // local window with the edit installed, in plus-strand orientation
      const L0=Math.min(p.nickPlus,gEdit)-170, L1=Math.max(p.nickPlus,gEdit)+170;
      if(L0<a||L1>b) { p.nick2=[]; return; }
      const refWin=dna.slice(L0-a,L1-a);
      const edWin=applyEdit(refWin,L0);
      // Map the pegRNA nick from reference-window indices to edited-window
      // indices, using the exact splice point applyEdit uses.
      const nickIdxRef=p.nickPlus-L0, atRef=gEdit-L0;
      let spliceAt=atRef, delta=0, gone=0;
      if(ed.kind==="ins"){ spliceAt=geneMinus?atRef:atRef+1; delta=ed.ins.length; }
      else if(ed.kind==="del"){
        const n=ed.cdsEnd-ed.cdsPos+1, gs=[];
        for(let k=0;k<n;k++){ const q=C.map[i0+k]; if(q) gs.push(q.g); }
        gs.sort((x,y)=>x-y);
        spliceAt=gs[0]-L0; delta=-n; gone=n;
      }
      const nickIdxEd = nickIdxRef>=spliceAt+gone ? nickIdxRef+delta
                      : nickIdxRef<spliceAt ? nickIdxRef : spliceAt;
      /* WHERE THE EDIT IS, in each window, taken from applyEdit's own splice
         point rather than re-derived from the anchor a second time.
         The anchor gEdit is the first edited base IN THE GENE'S DIRECTION, so
         on a minus-strand gene it is the HIGHEST forward coordinate of the
         edit, and applyEdit knows that: it writes a codon from at-2 and
         splices an insertion in BEFORE at, where the plus strand splices it
         in after. Mapping the anchor forward by the insertion length and
         calling the result the start of the inserted interval therefore
         pointed at the first base AFTER the insert on a minus-strand gene,
         and at the base before it on a plus-strand one - and at the wrong end
         of a minus-strand codon. A PE3b guide whose spacer covers the
         inserted bases was tested against an interval that misses them and
         vanished from the list, which is the quiet direction: the better
         design is the one that disappears.
         The two windows need two spans. In the edited window the insert
         exists and occupies [spliceAt, spliceAt+len-1]; in the reference it
         does not exist at all, and what a PE3 guide must stay clear of is the
         junction it will be spliced into, so the span is the pair of bases
         around it. A deletion is the mirror: n bases in the reference, a
         junction in the edited window. */
      const {editEd,editRef}=editSpans({kind:ed.kind,atRef,spliceAt,delta,gone,geneMinus});
      const out=[]
        .concat(scanNick2({win:edWin, nickIdx:nickIdxEd, nickStrand:p.strand,
                           edit:editEd,  opp, pamKind, refWin, fromEdited:true}))
        .concat(scanNick2({win:refWin,nickIdx:nickIdxRef,nickStrand:p.strand,
                           edit:editRef, opp, pamKind, refWin, fromEdited:false}));
      // Show both regimes: PE3b first because it is the better compromise,
      // but always keep one plain PE3 option so the user is not left without
      // a fallback when the PE3b guide has a poor spacer.
      // PE3 ranked toward the middle of the recommended 50-90 band; anything
      // in the legacy 40-50 strip sorts after everything inside it.
      const rank=l=>l.sort((x,y)=>x.pe3b? x.dist-y.dist
                   : (x.offBand?1:0)-(y.offBand?1:0)||Math.abs(x.dist-70)-Math.abs(y.dist-70));
      const b3=rank(out.filter(n=>n.pe3b)), p3=rank(out.filter(n=>!n.pe3b));
      const seen=new Set(), keep=[];
      const take=(n)=>{ if(!n||seen.has(n.spacer)) return; seen.add(n.spacer); keep.push(n); };
      take(b3[0]); take(p3[0]); take(b3[1]); take(p3[1]);
      p.nick2=keep.slice(0,3);
    });

    S.prime={gene,species,sys,pamKind,chrom:loc.chrom,ref:ref.name,refHow:m.refHow,ed,
             gEdit,cdsLen:C.seq.length,picked,mmrClass,exon:(C.map[i0]||{}).exon};
    say("stX","");
    renderPrime();
  }catch(e){
    /* Saying "the UCSC API did not respond" for every exception is how a plain
       ReferenceError spent a test cycle looking like an outage. Only name the
       network when the failure actually came from a fetch. */
    const net = e instanceof TypeError || /fetch|network|NetworkError|Failed to/i.test(e.message||"");
    say("stX",(fr)=>net ? F().net+" ("+e.message+")"
                   : (S.lang==="fr"?"Erreur interne — rien n'a été calculé : ":"Internal error, nothing was computed: ")+e.message, true);
    console.error("[prime]",e);
  }
  finally{ $("goPrime").disabled=false; }
}

export function renderPrime(){
  const P=S.prime; if(!P) return;
  const fr=S.lang==="fr";
  const ed=P.ed, mmrClass=P.mmrClass, pamKind=P.pamKind;
  const what = ed.kind==="sub" ? `c.${ed.cdsPos}${ed.ref}>${ed.alt}`
    : ed.kind==="codon" ? `c.${ed.cdsPos} ${ed.ref}→${ed.alt}`
    : ed.kind==="ins" ? `c.${ed.cdsPos} ins${ed.ins}`
    : `c.${ed.cdsPos}_${ed.cdsEnd} del`;
  const blocks=P.picked.map((p,i)=>`
    <div class="panel" style="margin-top:14px;background:var(--bg)">
      <h3 style="font-size:14px;margin-bottom:4px">${fr?`Protospacer ${i+1} sur ${P.picked.length}`:`Protospacer ${i+1} of ${P.picked.length}`}</h3>
      <!-- Said "9" unconditionally. The matrix is 3 PBS x 3 homology arms only
           while every combination fits the RTT ceiling; a nick far from the
           edit leaves 6 rows, or 3, and the heading then counted constructs
           that were not on the screen. -->
      <div class="sorthint" style="margin-bottom:9px">${fr
        ?`Les ${p.matrix.length} pegRNA ci-dessous ne sont pas des alternatives : c'est le panel de criblage à commander en bloc.${p.matrix.length<9?` La matrice complète du protocole en compte 9 (3 PBS × 3 bras d'homologie) ; ici le nick est à ${p.d} nt de l'édition, et les bras les plus longs dépasseraient le RTT maximal de ${RTT_MAX} nt.`:""}`
        :`The ${p.matrix.length} pegRNAs below are not alternatives: they are the screening panel, ordered together.${p.matrix.length<9?` The protocol's full matrix holds 9 (3 PBS × 3 homology arms); here the nick sits ${p.d} nt from the edit, and the longer arms would exceed the ${RTT_MAX} nt maximum RTT.`:""}`}</div>
      <div class="kv">
        <div class="seq">${p.spacer} <span class="pam">${p.pam}</span> · ${fr?"brin":"strand"} ${p.strand}</div>
        <div>${fr?"Nick → édition":"Nick → edit"} <b>${p.d} nt</b></div>
        ${p.pamG?`<div><span class="chip ${p.pamWeak?"c-warn":"c-pass"}" data-tipkey="x.pamg" tabindex="0">${
          fr?(p.pamWeak?"PAM touché (vers A)":"PAM détruit"):(p.pamWeak?"PAM hit (to A)":"PAM destroyed")}</span></div>`:""}
        ${p.reNick?`<div><span class="chip c-warn" data-tipkey="x.renick" tabindex="0">${
          fr?"allèle corrigé re-nickable":"corrected allele re-nickable"}</span></div>`:""}
        ${p.needG?`<div><span class="chip c-warn" data-tipkey="x.g5" tabindex="0">${
          fr?"ajouter un G en 5′ (U6)":"prepend a 5′ G (U6)"}</span></div>`:""}
      </div>
      <div class="well" style="margin-top:9px"><table>
        <thead><tr>
          <th>#</th><th class="num-c"><span data-tipkey="x.pbslen" tabindex="0">PBS</span></th>
          <th class="num-c">${fr?"Homol.":"Homol."}</th><th class="num-c">RTT</th>
          <th class="num-c">GC ext.</th><th>${fr?"Extension 3′ (RTT+PBS)":"3′ extension (RTT+PBS)"}</th><th></th>
        </tr></thead>
        <tbody>${p.matrix.map((m,k)=>`<tr>
          <td class="num-c">${k+1}</td>
          <td class="num-c">${m.pbsL}</td>
          <td class="num-c">${m.homo}</td>
          <td class="num-c">${m.rttLen}</td>
          <td class="num-c">${m.extGC.toFixed(0)}</td>
          <td class="seq" style="white-space:normal;word-break:break-all;font-size:11.5px">${m.ext}</td>
          <td>${m.startsC?`<span class="chip c-warn" data-tipkey="x.startc" tabindex="0">C</span> `:""}${
               m.poly.sev?`<span class="chip ${m.poly.sev==="mild"?"c-warn":"c-fail"}" data-tipkey="x.polyt" tabindex="0">T${m.poly.n}</span> `:""}${
               m.iis.length?`<span class="chip c-fail" data-tipkey="x.iis" tabindex="0">${m.iis.join(" ")}</span> `:""}${
               m.flapAfter==="G"?`<span class="chip c-pass" data-tipkey="x.flapg" tabindex="0">+G</span>`:""}</td>
        </tr>`).join("")}</tbody></table></div>
      <details style="margin-top:9px">
        <summary style="cursor:pointer;font-size:13px;color:var(--accent)">${fr?"pegRNA n° 1 en entier":"pegRNA #1 in full"}</summary>
        <div class="seq" style="white-space:normal;word-break:break-all;margin-top:7px;font-size:12px;line-height:1.6">
          <b>${p.spacer}</b><span style="color:var(--fg-faint)">${SGRNA_SCAFFOLD}</span><span style="color:var(--accent)">${p.matrix[0].RTT}</span><span style="color:var(--pass)">${p.matrix[0].PBS}</span></div>
        <div class="sorthint">${fr?"spacer · scaffold · RTT · PBS — remplacez RTT et PBS par la ligne voulue":"spacer · scaffold · RTT · PBS — swap RTT and PBS for the row you want"}</div>
      </details>
      ${p.nick2&&p.nick2.length?`<div class="well" style="margin-top:10px"><table>
        <thead><tr><th>${fr?"Nick secondaire":"Nicking guide"}</th><th>PAM</th><th>${fr?"Brin":"Strand"}</th><th class="num-c">${fr?"Distance":"Distance"}</th><th></th></tr></thead>
        <tbody>${p.nick2.map(n=>`<tr><td class="seq">${n.spacer}${
          n.needG?` <span class="chip c-warn" data-tipkey="x.g5" tabindex="0">+G</span>`:""}${
          n.tRun>=4?` <span class="chip c-fail" data-tipkey="x.polyt" tabindex="0">T${n.tRun}</span>`:""}</td><td class="seq pam">${n.pam}</td><td class="seq">${n.strand}</td><td class="num-c">${n.dist} nt${n.offBand?` <span class="chip c-warn" data-tipkey="x.offband" tabindex="0">40–50</span>`:""}</td>
          <td>${n.pe3b?'<span class="chip c-pass">PE3b</span>':'<span class="chip c-mut">PE3</span>'}</td></tr>`).join("")}</tbody></table></div>`:""}
    </div>`).join("");
  $("xOut").innerHTML=`
    <div class="kv" style="margin-top:4px">
      <div>${fr?"Édition":"Edit"} <b>${what}</b>${ed.note?` · ${ed.note}`:""}</div>
      <div>${fr?"Transcrit":"Transcript"} <b>${P.ref}</b>${P.refHow&&P.refHow!=="longest"?"":` <span class="chip c-warn" data-tipkey="ex.how" tabindex="0">${refHowLabel(P.refHow,fr)}</span>`} · ${fr?"exon":"exon"} ${P.exon||"—"}</div>
      <div>${fr?"Position génomique":"Genomic position"} <b>${P.chrom}:${coord(P.gEdit+1)}</b></div>
      <div>${fr?"Système":"System"} <b>${P.sys.toUpperCase()}</b> · PAM ${P.pamKind}</div>
    </div>
    ${(ed.alts&&ed.alts.length>1)?`<div class="note" style="margin-top:12px">${fr
      ?`<b>Ce n'est pas le seul codon possible.</b> ${ed.aaFrom}${ed.aaPos}${ed.aaTo} peut s'écrire de ${ed.alts.length} façons depuis <code>${ed.fromCod}</code>. Le site a pris celle qui change le moins de bases, mais ce n'est pas forcément la meilleure : une substitution unique est le type d'édition le plus exposé à la réparation des mésappariements, et deux codons à égalité installent des bases différentes — donc un mésappariement différent, et parfois l'un tombe sur un G du PAM et l'autre non. Cliquez pour reconcevoir avec un autre codon.`
      :`<b>This is not the only possible codon.</b> ${ed.aaFrom}${ed.aaPos}${ed.aaTo} can be written ${ed.alts.length} ways from <code>${ed.fromCod}</code>. The site took the one changing fewest bases, which is not necessarily the best: a single substitution is the edit type most exposed to mismatch repair, and two codons tied on substitution count install different bases — a different mismatch, and sometimes one lands on a PAM G while the other does not. Click to redesign with another codon.`}
      <div class="row" style="margin-top:9px">${ed.alts.map(a=>`<button type="button" class="btn ghost mini-btn" data-codon="${a.c}"${a.c===ed.chosen?' disabled style="opacity:.55"':''}>${ed.fromCod}→${a.c} · ${a.d} ${fr?(a.d>1?"substitutions":"substitution"):(a.d>1?"substitutions":"substitution")}${a.c===ed.chosen?` · ${fr?"utilisé":"in use"}`:""}</button>`).join("")}</div>
      </div>`:""}
    <div class="note warn" style="margin-top:12px">${fr
      ?`<b>Ce que vous commandez est un panel, pas un pegRNA.</b> Les longueurs de PBS et de bras d'homologie ne se prédisent pas : le protocole de référence (Doman et al., Nat Protoc 2022) demande une matrice 3 PBS × 3 RTT, soit <b>9 constructions par protospacer</b>, en première approche. Le criblage PRIDICT de 92 423 pegRNA (Mathis et al., Nat Biotechnol 2023) donne l'ordre de grandeur de ce qui est en jeu : entre le pire et le meilleur pegRNA d'un <i>même</i> protospacer, l'écart médian d'efficacité est de <b>31 points de pourcentage</b>. C'est l'axe que vous devez cribler — pas le choix du protospacer.`
      :`<b>What you order is a panel, not a pegRNA.</b> PBS and homology-arm lengths cannot be predicted: the reference protocol (Doman et al., Nat Protoc 2022) calls for a 3 PBS × 3 RTT matrix, <b>9 constructs per protospacer</b>, as a first pass. The PRIDICT screen of 92,423 pegRNAs (Mathis et al., Nat Biotechnol 2023) shows what is at stake: between the worst and best pegRNA on the <i>same</i> protospacer, the median efficiency gap is <b>31 percentage points</b>. That is the axis to screen — not the choice of protospacer.`}</div>
    <div class="note" style="margin-top:10px">${fr
      ?`<b>Utilisez des epegRNA.</b> Le protocole est sans ambiguïté : « we strongly suggest the use of epegRNAs for all prime editing applications ». Un motif structural en 3′ (tevopreQ1 ou mpknot) protège l'extension de la dégradation et améliore l'efficacité d'un facteur <b>1,5 à 4</b>. Le site ne le génère pas : entre le PBS et le motif il faut un linker de 8 nt choisi pour ne pas s'apparier avec le spacer, le PBS ou le scaffold, ce que calcule <a href="http://peglit.liugroup.us/" target="_blank" rel="noopener">PegLIT</a> par repliement d'ARN. Réimplémenter cet algorithme dans le navigateur sans pouvoir valider la sortie produirait des oligos faux avec assurance. Prenez la séquence ci-dessus, passez-la par PegLIT, ajoutez le motif.`
      :`<b>Use epegRNAs.</b> The protocol is unambiguous: "we strongly suggest the use of epegRNAs for all prime editing applications". A 3′ structural motif (tevopreQ1 or mpknot) protects the extension from degradation and improves efficiency <b>1.5 to 4-fold</b>. This site does not generate it: between the PBS and the motif you need an 8 nt linker chosen so it does not pair with the spacer, PBS or scaffold, which <a href="http://peglit.liugroup.us/" target="_blank" rel="noopener">PegLIT</a> computes by RNA folding. Reimplementing that in the browser with no way to validate the output would produce confidently wrong oligos. Take the sequence above, run it through PegLIT, append the motif.`}</div>
    ${blocks}
    <div class="note" style="margin-top:12px">${fr
      ?`<b>Avant de commander, passez par <a href="https://pridict.it/" target="_blank" rel="noopener">PRIDICT2.0</a>.</b> Ce site classe par distance nick→édition et vous montre les paramètres ; il ne prédit pas l'efficacité, et il ne prétend pas le faire. PRIDICT est entraîné sur des dizaines de milliers d'éditions mesurées et atteint un R de Spearman de 0,85 sur l'édition voulue ; les pegRNA notés au-dessus de 70 éditent 10 à 12 fois mieux que ceux en dessous. Il ne tourne pas dans un navigateur — c'est un modèle, pas une formule.`
      :`<b>Before ordering, run these through <a href="https://pridict.it/" target="_blank" rel="noopener">PRIDICT2.0</a>.</b> This site sorts by nick-to-edit distance and shows you the parameters; it does not predict efficiency and does not claim to. PRIDICT is trained on tens of thousands of measured edits and reaches a Spearman R of 0.85 on the intended edit; pegRNAs scoring above 70 edit 10 to 12-fold better than those below. It does not run in a browser — it is a model, not a formula.`}</div>
    <div class="note">${fr
      ?`<b>Ce que le site ne fait pas.</b> Il produit le pegRNA cœur — spacer, scaffold, RTT, PBS — qui se déduit sans ambiguïté de la géométrie. Il ne produit pas d'epegRNA : le motif 3′ stabilisateur (tevopreQ1 ou mpknot) doit être relié au PBS par un <b>linker calculé</b> pour ne pas s'apparier avec le spacer ou le scaffold. Ce linker se détermine avec <a href="https://peglit.liugroup.us/" target="_blank" rel="noopener">PegLIT</a>, pas à la main. Le gain d'un epegRNA est de 3 à 4 fois, donc l'étape vaut la peine.`
      :`<b>What the site does not do.</b> It produces the core pegRNA — spacer, scaffold, RTT, PBS — which follows unambiguously from the geometry. It does not produce an epegRNA: the stabilising 3′ motif (tevopreQ1 or mpknot) must be joined to the PBS by a <b>computed linker</b> that does not pair with the spacer or scaffold. That linker is determined with <a href="https://peglit.liugroup.us/" target="_blank" rel="noopener">PegLIT</a>, not by hand. An epegRNA gains 3 to 4 fold, so the step is worth taking.`}</div>
    ${mmrClass?`<div class="note warn">${fr
      ?`<b>Cette édition est de la classe réparée par le MMR.</b> Le protocole situe exactement ici l'intérêt des mutations silencieuses anti-MMR : « particularly useful for desired edits that are point mutations and insertions and deletions of fewer than 13 nt ». Les éditions plus grandes déforment assez l'hélice pour y échapper seules. Conséquence pratique : en cellules compétentes pour le MMR, le criblage PRIDICT mesure un gain de <b>3×</b> en K562 et <b>2,1×</b> en U2OS en co-transfectant MLH1 dominant-négatif (donc PE4 au lieu de PE2, PE5 au lieu de PE3), et <b>aucun gain</b> en HEK293T, qui est déficient pour le MMR. Chen et al. 2021, qui ont introduit PE4 et PE5, rapportent de leur côté une moyenne de <b>7,7×</b> pour PE4 contre PE2 et de <b>2,0×</b> pour PE5 contre PE3 sur 191 éditions dans sept types cellulaires, et un rapport édition/indels amélioré de 3,4× en cellules compétentes pour le MMR : l'écart avec les chiffres de PRIDICT tient au type cellulaire, ce n'est pas une contradiction. Un criblage réussi en HEK293T ne prédit donc pas le résultat en cellules primaires. Le site ne propose pas de mutations silencieuses anti-MMR : le protocole demande d'optimiser d'abord PBS et RTT sans elles, et note que leur effet est moins constant que celui d'une mutation du PAM.`
      :`<b>This edit is in the MMR-repaired class.</b> The protocol places the value of MMR-evading silent mutations exactly here: "particularly useful for desired edits that are point mutations and insertions and deletions of fewer than 13 nt". Larger edits distort the helix enough to evade MMR unaided. What follows in practice: in MMR-proficient cells the PRIDICT screen measures <b>3-fold</b> in K562 and <b>2.1-fold</b> in U2OS from co-transfecting dominant-negative MLH1 (so PE4 instead of PE2, PE5 instead of PE3), and <b>no gain</b> in HEK293T, which is MMR-deficient. Chen et al. 2021, who introduced PE4 and PE5, report an average of <b>7.7-fold</b> for PE4 over PE2 and <b>2.0-fold</b> for PE5 over PE3 across 191 edits in seven cell types, with the edit/indel ratio improved 3.4-fold in MMR-proficient cells: the gap with the PRIDICT figures is cell type, not a contradiction. A screen that succeeds in HEK293T therefore does not predict primary cells. The site does not propose MMR-evading silent mutations: the protocol says to optimise PBS and RTT without them first, and notes their effect is less consistent than a PAM mutation.`}</div>`:""}
    ${pamKind!=="NGG"?`<div class="note warn">${fr
      ?`<b>Ce PAM impose un autre éditeur.</b> Les candidats ci-dessus utilisent un PAM ${pamKind}, qui n'est pas reconnu par le SpCas9 du prime editor standard. Il vous faut une construction prime editor portant le domaine correspondant (SpG pour NG, SpRY pour NRN) — à cloner ou à acheter en plus. Le protocole note que ces variants éditent moins efficacement que SpCas9 sur un PAM NGG. Vérifiez que vous disposez du plasmide avant de commander les oligos.`
      :`<b>This PAM requires a different editor.</b> The candidates above use a ${pamKind} PAM, which the standard prime editor's SpCas9 does not recognise. You need a prime editor construct carrying the matching domain (SpG for NG, SpRY for NRN) — cloned or bought separately. The protocol notes these variants edit less efficiently than SpCas9 on an NGG PAM. Check you have the plasmid before ordering the oligos.`}</div>`:""}
    <div class="note warn">${fr
      ?`<b>Choix du système.</b> PE2 n'utilise que le pegRNA : le moins d'indels, le moins efficace. PE3 ajoute un nick sur le brin non édité et gagne en efficacité au prix d'indels. <b>PE3b</b> est le meilleur compromis quand il est disponible : son spacer chevauche la base éditée, donc il ne coupe qu'une fois l'édition installée — même gain, bien moins d'indels. En cellules compétentes pour la réparation des mésappariements, co-exprimer MLH1 dominant-négatif (PE4 ou PE5) apporte encore environ un facteur 2.`
      :`<b>Choosing the system.</b> PE2 uses the pegRNA alone: fewest indels, lowest efficiency. PE3 adds a nick on the non-edited strand, gaining efficiency at the cost of indels. <b>PE3b</b> is the best compromise where available: its spacer overlaps the edited base, so it only cuts once the edit is installed — same gain, far fewer indels. In mismatch-repair-proficient cells, co-expressing dominant-negative MLH1 (PE4 or PE5) adds roughly another twofold.`}</div>
    <div class="note warn">${fr
      ?`<b>Spécificité non évaluée.</b> Un spacer de pegRNA reste un site cible Cas9 ordinaire : il peut avoir des off-targets, et le spacer du nick secondaire aussi. Le site ne peut pas les chercher — l'alignement génome entier (BLAT) n'est pas accessible depuis un navigateur — donc il ne les a pas cherchés. Passez chaque spacer affiché ici par <a href="https://crispor.gi.ucsc.edu/" target="_blank" rel="noopener">CRISPOR</a> avant de commander, exactement comme pour l'onglet Design. Le PBS et le RTT ne s'apparient qu'au site visé et ne sont pas concernés.`
      :`<b>Specificity not assessed.</b> A pegRNA spacer is still an ordinary Cas9 target site: it can have off-targets, and so can the nicking guide's spacer. The site cannot look for them — genome-wide alignment (BLAT) is not reachable from a browser — so it has not. Run every spacer shown here through <a href="https://crispor.gi.ucsc.edu/" target="_blank" rel="noopener">CRISPOR</a> before ordering, exactly as for the Design tab. The PBS and RTT anneal only at the target site and are not affected.`}</div>
    <div class="sorthint">${fr
      ?"Validation : séquençage d'amplicon analysé par <a href='https://crispresso2.pinellolab.org/' target='_blank' rel='noopener'>CRISPResso2</a>, jamais TIDE ni ICE, qui ne lisent que les indels et seraient aveugles à une substitution. Vérifiez aussi le taux d'indels au site, qui est l'effet secondaire propre à PE3."
      :"Validation: amplicon sequencing analysed with <a href='https://crispresso2.pinellolab.org/' target='_blank' rel='noopener'>CRISPResso2</a>, never TIDE or ICE, which read only indels and would be blind to a substitution. Also check the indel rate at the site, the side effect specific to PE3."}</div>
    ${xlRow("prime",fr)}`;
}
