import {GC, RC} from "./seq.js";

/* Nearest-neighbour parameters: SantaLucia 1998, "A unified view of polymer,
   dumbbell, and oligonucleotide DNA nearest-neighbor thermodynamics",
   PNAS 95:1460 (doi 10.1073/pnas.95.4.1460), Table 2. DH in kcal/mol,
   DS in cal/K/mol, at 1 M NaCl.

   This FILE previously used the Breslauer 1986 set. Measured against the
   unified set on fifteen real primers from CFTR and TP53, Breslauer ran
   7.99 C hot on average and up to 14.7 C, and the 57-66 C acceptance window
   flipped its verdict on 8 of those 15. That is not a cosmetic difference
   here: js/tabs/primers.js sets the annealing temperature as
   min(F.tm, R.tm) + 1, so an inflated Tm is handed straight to the
   thermocycler. A primer reported at 60 C whose real Tm is 50.6 C was being
   given an annealing temperature of 61 C - about ten degrees above where it
   anneals, which yields no product and no clue why.

   The unified set is what Primer3 and the commercial oligo calculators use,
   so the numbers this tool prints are now comparable with theirs. */
const NN={AA:[-7.9,-22.2],AT:[-7.2,-20.4],TA:[-7.2,-21.3],CA:[-8.5,-22.7],GT:[-8.4,-22.4],
          CT:[-7.8,-21.0],GA:[-8.2,-22.2],CG:[-10.6,-27.2],GC:[-9.8,-24.4],GG:[-8.0,-19.9]};
/* Helix initiation, applied once per duplex END and depending on that end's
   base pair. Breslauer had a single DS term and no DH term, which is most of
   the discrepancy on short oligos. */
const INIT_GC=[0.1,-2.8], INIT_AT=[2.3,4.1];

/* The ten parameters above cover one of each complementary pair; the other
   six were reached through RC() at lookup time, INSIDE primerTm's per-base
   loop. RC splits, reverses, maps and joins - four allocations per
   dinucleotide, per primer - and primerTm is the hottest function here: the
   RT-qPCR tab calls primerStats eight times per mRNA position, which is
   ~49k calls on a 6 kb transcript and ~800k on a 100 kb one.
   Expanded once, at module load. The values are the SAME parameters, reached
   by the same rule; only the moment changes. */
const NN2=(()=>{
  const t=Object.create(null);
  for(const k of Object.keys(NN)){ t[k]=NN[k]; const r=RC(k); if(!(r in t)) t[r]=NN[k]; }
  return t;
})();
const GAS_R=1.987, NA_M=0.05;

/* Primer concentration, in nM, and why it is a parameter rather than the
   constant it used to be.
 *
 * Tm depends on how much primer is in the tube - the term is R*ln(C/4) - and
 * the file was pinned at 50 nM. That is Primer3's default, written for
 * endpoint PCR; an RT-qPCR master mix runs at 200-500 nM, where the same
 * oligo melts about 2 C higher. The consequence was not cosmetic: every Tm
 * was reported ~2 C low, so reaching the 60 C target took longer primers, and
 * the tab handed out 25-mers where 20-22 would do. Reported by a user who
 * noticed his primers were long and cross-checked the Tm elsewhere.
 *
 * 250 nM is the default because it is the middle of the range the qPCR mixes
 * are written for. The others are offered because a protocol that specifies
 * its concentration should be able to say so and get the Tm that goes with
 * it, rather than a number computed for someone else's tube. */
/* How many pairs the two tabs will hand back, and the ceiling on the control.
   The cap was the literal 5, written in pickPairs, in the Sanger designer and
   a third time as the last <option> of two selects - four copies of one
   number, which is the drift this file keeps constants for. Raised to 10 on
   a locus where the first three pairs all looked disqualified and the reader
   wanted more to choose from. Past the independent set the extras are
   variants of the same amplicon, which the page already labels as such, so a
   higher ceiling costs nothing but offers a way out of an awkward window. */
/* Repeat-masked bases, and why this file now counts them.
 *
 * UCSC serves soft-masked sequence: a base inside a RepeatMasker annotation
 * comes back in lowercase. Measured on one 300 bp window of a human intron:
 * 131 of 300. Every caller here used to do .toUpperCase() on arrival, so the
 * annotation was downloaded on every search and thrown away one line later.
 *
 * What it cost: the Sanger tab offered a reverse primer whose twenty bases
 * are an Alu - thirteen of them the consensus exactly - and an earlier run
 * offered one matching the Alu consensus over all nineteen. An Alu is in the
 * human genome about a million times, so such a primer has no annealing site,
 * it has hundreds of thousands. That is precisely the mixed Sanger trace the
 * tab's own warning describes, and nothing checked for it: the gates were
 * length, Tm, GC, homopolymer and N.
 *
 * Two levels, because a repeat under the 5' end is not the same defect as a
 * primer sitting inside one. HALF or more masked and the primer is refused;
 * anything masked at all is reported, so the reader can weigh it.
 */
export const REPEAT_REFUSE=0.5;

/** How much of this stretch RepeatMasker called repeat, as a fraction. Takes
 *  the sequence WITH its original case - the whole point is the case. */
export function repeatFrac(masked){
  const s=String(masked||"");
  if(!s.length) return 0;
  return (s.match(/[acgtn]/g)||[]).length/s.length;
}

/* Where a Sanger forward primer sits, in bp from its 5' end to the cut, and
   how far the search goes when the repeat rule has emptied that band.
   They live here rather than in the tab because the tooltip quotes all three,
   and js/core/tips.js may import from bio/ while the reverse would close a
   cycle. A number with two homes is a number that will disagree with itself. */
export const TOCUT_BAND=[170,320];
export const FAR_BAND=600;

/* The same two numbers for the REVERSE primer's 3' end, in bp downstream of
   the cut. Widening here is the cheaper of the two: the Sanger read is
   anchored on the FORWARD primer and only has to cross toCut to reach the
   cut, so where the reverse primer sits does not touch read quality at all -
   it only lengthens the PCR product, and the tab already scales the extension
   time from the amplicon. Measured on CASP3 exon 4: an Alu fills the
   250-550 window on every one of the exon's 15 usable cut sites, 11 of which
   had NO acceptable reverse primer at all, while reaching to 900 gave every
   one of the 15 between 904 and 1111. */
export const REV_BAND=[250,550];
export const FAR_REV=1000;

/* The Sanger amplicon window, and the trace that must remain past the cut for
   ICE or TIDE to have anything to align either side of it. Here rather than in
   the tab for the same reason as the bands above: three tooltips quote them. */
export const AMP_BAND=[450,900];
export const AFTER_MIN=280;

export const PAIRS_MAX=10, PAIRS_DEFAULT=3;

export const PRIMER_NM=250;
export const PRIMER_NM_CHOICES=[50,100,250,500,1000];

/** Duplex melting temperature in C, for a non-self-complementary oligo.
 *  `nM` is the primer concentration; omitted, it is PRIMER_NM. */
export function primerTm(s,nM){
  if(!s||s.length<2) return NaN;
  let dH=0,dS=0;
  for(let i=0;i<s.length-1;i++){
    const v=NN2[s.slice(i,i+2)];
    if(!v) return NaN;
    dH+=v[0]; dS+=v[1];
  }
  for(const end of [s[0],s[s.length-1]]){
    const [h,e]=(end==="G"||end==="C")?INIT_GC:INIT_AT;
    dH+=h; dS+=e;
  }
  /* Salt correction, same paper: DS([Na+]) = DS(1 M) + 0.368 * N * ln[Na+],
     with N the number of phosphates per strand, i.e. length - 1. Applied to
     the entropy rather than as a flat offset on Tm, which is why it scales
     with length instead of shifting every oligo by the same amount. */
  dS += 0.368*(s.length-1)*Math.log(NA_M);
  const oligo=(isFinite(+nM)&&+nM>0?+nM:PRIMER_NM)*1e-9;
  return (1000*dH)/(dS+GAS_R*Math.log(oligo/4))-273.15;
}

const maxRun=s=>{let m=1,c=1;for(let i=1;i<s.length;i++){c=s[i]===s[i-1]?c+1:1;if(c>m)m=c;}return m;};

const gcClamp=s=>/[GC]$/.test(s);

const gcLast5=s=>(s.slice(-5).match(/[GC]/g)||[]).length;

export function dimer3(a,b){
  const t=a.slice(-5), u=RC(b.slice(-5));
  /* Four-mers only. This was written for(let k=4;k>=4;k--), which runs
     exactly one iteration and reads as if some other floor were intended -
     verified equivalent on 50 000 random pairs. The threshold is 4 because
     that is the shortest 3-prime overlap that primes measurably; if it ever
     needs to span a range, make the range explicit rather than hiding it in
     a loop bound. */
  const K=4;
  for(let i=0;i+K<=5;i++) if(u.includes(t.slice(i,i+K))) return true;
  return false;
}

const COMP={A:"T",T:"A",G:"C",C:"G"};

/* The longest PERFECT duplex anchored at a's 3' end, anywhere along b.
 *
 * dimer3 above compares a's last five bases with the last five of b, so it
 * can only see two 3' ends meeting. A 3' end pairing with the INTERIOR of the
 * other primer is invisible to it, and that is the dimer that matters: the
 * polymerase extends from a 3' end, and what sits opposite that end is
 * whatever the geometry puts there.
 * Found by an outside review with this pair, both written 5'->3':
 *   AGTACCTGGCCGCTTGCGCACA  /  ATAGTGTGCGCAAGCGGCCAGGTTTC
 * Nineteen of the first primer's 3'-terminal bases pair with an internal
 * stretch of the second. dimer3 answered false both ways round and
 * bestPair() accepted the pair; primer3 2.4.0 puts the heterodimer at
 * 66.26 C, and this file's own table puts the perfect 19-mer at 64.71 C.
 *
 * Antiparallel pairing: a[len-1-t] pairs with b[j+t]. Returns the paired
 * stretch of a, 5'->3', or "" when a's 3' base pairs with nothing.
 */
export function dimer3Run(a,b){
  let best=0, at=-1;
  const last=COMP[a[a.length-1]];
  for(let j=0;j<b.length;j++){
    if(b[j]!==last) continue;
    let t=0;
    while(t<a.length&&j+t<b.length&&COMP[a[a.length-1-t]]===b[j+t]) t++;
    if(t>best){ best=t; at=a.length-t; }
  }
  return best?a.slice(at):"";
}

/* Above this, a duplex that is not the one you wanted is stable at the
   temperature where the primer is supposed to be annealing.
   Primer3's thermodynamic thresholds - PRIMER_MAX_SELF_END_TH,
   PRIMER_PAIR_MAX_COMPL_END_TH, PRIMER_MAX_HAIRPIN_TH - all default to 47 C,
   and its manual states the reason: "The default value is 10 degrees lower
   than the default value of PRIMER_MIN_TM", which is 57. TM_PREF[0] here is
   57 as well, so the same subtraction gives the same number, and it is
   derived rather than copied. */
export const STRUCT_TM_DROP=10;
export const structTmMax=()=>TM_PREF[0]-STRUCT_TM_DROP;

/* Does either primer's 3' end form a duplex with the other that is stable at
 * the annealing temperature?
 *
 * Measured against primer3-py 2.4.0 on 4400 pairs - 4000 random 18-26mers
 * and 400 built to be complementary over 6 to 18 bases - at 50 mM monovalent,
 * 0 divalent, 0 dNTP, 250 nM oligo, calling a pair hot when primer3's
 * heterodimer Tm reaches 47 C:
 *     the old 4-mer rule   caught   2 of 106, and raised 62 false alarms
 *     the run Tm alone     caught  85 of 106, and raised  1
 *     the two together     catch   86 of 106, flagging 149 of 4400
 * The 20 it still misses are structures primer3 finds with internal
 * mismatches and bulges, which a perfect-run scan cannot see by
 * construction. This is a screen, not a replacement for a thermodynamic
 * aligner, and the numbers above say by how much.
 *
 * Those counts were measured while the two directions were ranked by run
 * LENGTH, which was wrong (see dimerRisk below). Re-measured after the fix,
 * against the same primer3-py 2.4.0 at the same conditions: on 4400 freshly
 * drawn pairs the two rankings give the SAME counts, and on 200 000 random
 * 18-26mers both ends carry a run of 5 or more in 308 pairs, the two
 * rankings disagree about which run to report in 20 of those, and the
 * verdict flips in none. The fix is therefore not a better score on random
 * primers; it closes a shape random primers almost never take and designed
 * ones do - a GC clamp at one 3' end against an AT-rich stretch at the
 * other - where the longer run is the colder one and the hotter duplex was
 * discarded before its Tm was computed. The fixture in dimerRisk is that
 * shape, and the old rule passes it.
 */
export function dimerRisk(a,b,nM){
  /* The two directions are ranked by Tm, not by length, and that is the whole
     point of the check. Sorting by length and then taking that run's Tm asks
     a thermodynamic question and answers it with a ruler: a 12 nt AT run
     melts at 7.5 C and a 10 nt GC run at 50.1 C, so the longer run is
     routinely the colder one. Found by an outside review; this pair, both
     25-mers, went through unflagged:
       TCGCCGCGGCCTTATATATATATAT  /  AATATATATATATTTGGCCGCGGCG
     dimer3 answers false both ways, the AT run wins on length at 7.5 C, and
     the 50.1 C duplex that actually forms at the anneal is never looked at.
     Where neither run reaches the 5 nt the Tm table needs, there is no Tm to
     rank by and the longer run is still the better one to report. */
  const tmOf=s=>s.length>=5?primerTm(s,nM):null;
  const seen=[dimer3Run(a,b),dimer3Run(b,a)].map(run=>({run,tm:tmOf(run)}));
  seen.sort((x,y)=>(y.tm===null?-Infinity:y.tm)-(x.tm===null?-Infinity:x.tm)
                 ||y.run.length-x.run.length);
  const {run,tm}=seen[0];
  return {run, tm, hot:tm!==null&&tm>=structTmMax(),
          end:dimer3(a,b)||dimer3(b,a)};
}

/* SECONDARY STRUCTURE WITHIN ONE PRIMER IS NOT SCREENED HERE, and the reason
 * is a measurement rather than an omission nobody noticed.
 *
 * An outside review supplied ACATCTCCGGTTTAAACCGGAGATGT, which primerStats
 * passes with ok:true and which primer3 puts at a hairpin Tm of 72.27 C - an
 * 11 bp stem round a 4 nt loop, so the primer spends the anneal folded on
 * itself rather than available. The obvious patch is to scan for the longest
 * perfect self-complementary stem and refuse above some length. Measured on
 * 6000 random 18-26mers against primer3's own hairpin model at the same
 * ionic conditions:
 *     18.5 % of ordinary primers already exceed primer3's 47 C threshold
 *     a stem >= 4 rule flags 23 % of all primers and catches 54 % of those
 *     a stem >= 5 rule flags  4 % and catches 15 %
 * A perfect-stem scan is a poor proxy because primer3's model folds with
 * bulges, internal mismatches and dangling ends, which is most of what it
 * finds. Shipping that scan would add a check that LOOKS like a hairpin
 * check and is not one, which is the exact failure this file's history is
 * made of.
 * A correct one needs the unimolecular form - no concentration term, so
 * Tm = dH/dS - plus hairpin-loop penalties, and those were never published.
 * Primer3 folds hairpins in thal.c, whose parameters came from UNAFold and
 * before that from mfold. Zuker 2003 (Nucleic Acids Res 31:3406) records
 * where each set came from: the DNA stacking, single-mismatch and
 * dangling-end values were measured in the SantaLucia lab, but "the
 * remaining terminal stacking and loop parameters were estimated by
 * SantaLucia", entered mfold by personal communication, and remain
 * unpublished. The table cannot be transcribed out of the literature
 * because it is not in the literature. SantaLucia & Hicks 2004 does publish
 * a DNA hairpin set, but nothing says it is the set inside thal.c, so an
 * implementation built on it and benchmarked against primer3 would measure
 * the distance between two parameter sets and report it as implementation
 * error - the same false precision the perfect-stem scan above was rejected
 * for. That is the stronger reason, and it is the one the sentence states.
 * Checked against the sources on 2026-11-19: the NN table at the top of this
 * file is Table 2 of SantaLucia 1998 (PNAS 95:1460), all twelve values, and
 * that paper carries no loop parameters at all - it is duplex-only.
 * So the honest thing is to say so where a reader can see it rather than to
 * let an empty warning column read as "checked, clean". hairpinUnchecked is
 * what the tabs print. */
export const hairpinUnchecked=fr=>fr
  ? "Les structures secondaires internes \u00e0 une amorce (\u00e9pingles \u00e0 cheveux) ne sont pas \u00e9valu\u00e9es ici : ce module calcule un duplex bimol\u00e9culaire, et une \u00e9pingle est unimol\u00e9culaire \u2014 il lui faudrait les p\u00e9nalit\u00e9s de boucle, et celles que Primer3 utilise n'ont jamais \u00e9t\u00e9 publi\u00e9es (Zuker 2003, Nucleic Acids Res 31:3406). Mesur\u00e9 sur 6 000 amorces al\u00e9atoires de 18 \u00e0 26 nt, 18,5 % d\u00e9passent d\u00e9j\u00e0 le seuil de 47 \u00b0C de Primer3, donc une case vide ici ne veut pas dire \u00ab propre \u00bb. Avant de commander, passez les amorces dans Primer3 ou IDT OligoAnalyzer."
  : "Secondary structure inside a single primer - hairpins - is not assessed here: this module computes a bimolecular duplex, and a hairpin is unimolecular, which needs the loop penalties, and the ones Primer3 uses have never been published (Zuker 2003, Nucleic Acids Res 31:3406). Measured on 6,000 random 18-26 nt primers, 18.5 % already exceed Primer3's 47 C threshold, so an empty cell here does not mean \"clean\". Run the primers through Primer3 or IDT OligoAnalyzer before ordering.";

/* Preferred window: 57-66 C, which is the convenience range standard thermal
   cycling protocols are written around and close to Primer3's 57-63 default.
   ACCEPTABLE window: 52-68 C. The difference matters because correcting the
   nearest-neighbour set lowered every Tm by about 8 C, and a hard 57 C floor
   then returned "no primer meets the criteria" on AT-rich targets - CFTR
   exon 11 among them, which is one of the most-studied loci there is.
   Nothing is physically wrong with a 53 C pair: it is annealed at 53 C, and
   this file already reports the annealing temperature as min(Tm) + 1, so it
   adapts on its own. Refusing those designs would hide workable primers
   behind a protocol convention.
   The 52 and 68 bounds are judgement, not citation, and are labelled as such:
   below roughly 50 C mispriming starts to dominate ordinary PCR. Designs
   outside the PREFERRED window are kept, flagged, and ranked below those
   inside it - the same treatment this codebase gives out-of-band GC and a
   cytosine-leading 3' extension. */
/* The primer GC window, named because js/tabs/qpcr.js states it to the
   reader in both languages and typed it out twice. */
export const PRIMER_GC=[35,65];

export const TM_PREF=[57,66], TM_OK=[52,68];

/* How far above the lower primer Tm the annealing temperature is set, by
   polymerase. Written out as (pol==="q5"?3:1) in THREE files - the Sanger
   tab, the Excel export and the project workbook - and stated a fourth time
   in prose by the c.pol tooltip, which is four places to keep in step for one
   number. Q5 tolerates a hotter anneal than Taq; that is a property of the
   enzyme, so it lives here with the thermodynamics. */
/* The 3-prime end penalty for a PAIR of primers: a missing GC clamp, a
   homopolymer run of 4 or more, and a GC-heavy last five bases are what makes
   a primer misprime. Written out identically in THREE tabs - Sanger, RT-qPCR
   and Excision - two of which carried a comment promising they matched, with
   nothing enforcing it. One function now, so they cannot disagree about what
   a good primer end looks like.
   Returns a penalty, so higher is worse, and the caller adds it to its own
   terms (Tm spread, amplicon size) which legitimately differ per tab. */
export const END_RUN_MIN=4, END_LAST5_MAX=3;
export function endPenalty(a,b){
  const one=p=>(p.clamp?0:1)+(p.run>=END_RUN_MIN?1.5:0)+(p.last5>END_LAST5_MAX?1:0);
  return one(a)+one(b);
}

export const TA_BOOST={q5:3, taq:1};
export const taBoost=pol=>TA_BOOST[pol==="q5"?"q5":"taq"];

/** `masked` is the same stretch with UCSC's case kept, when the caller has it.
 *  Omitted, the repeat terms read 0 and nothing changes - which is what every
 *  caller did before the masking was noticed. */
export function primerStats(s,nM,masked){
  const seq=String(s||"").toUpperCase();
  const tm=primerTm(seq,nM), gc=GC(seq), run=maxRun(seq);
  const tmPref = tm>=TM_PREF[0] && tm<=TM_PREF[1];
  const rep=masked==null?0:repeatFrac(masked);
  const ok = seq.length>=18 && seq.length<=27 && tm>=TM_OK[0] && tm<=TM_OK[1]
             && gc>=PRIMER_GC[0] && gc<=PRIMER_GC[1] && run<=5 && !/N/.test(seq)
             && rep<REPEAT_REFUSE;
  return {seq,tm,gc,run,clamp:gcClamp(seq),last5:gcLast5(seq),ok,tmPref,
          rep,inRepeat:rep>0};
}
