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

/* PCR ion conditions, now set by the reader rather than pinned. In mM.
 *
 * Na+   : 50 mM monovalent. This is NA_M (0.05 M) under another name, kept as
 *         the default so the Tm this file has always printed - validated here
 *         against Primer3 PRIMER_SALT_CORRECTIONS=1, see the SantaLucia block
 *         below - does not move. A real buffer's monovalent is mostly KCl and
 *         Tris, not NaCl; it enters the salt model the same way, so the reader
 *         gives the buffer's monovalent total here.
 * Mg2+  : 0 mM by default, which is the one value that leaves every existing
 *         number untouched: with no divalent ion the Owczarzy increment below
 *         is exactly zero and the Tm is the SantaLucia monovalent one. A PCR
 *         buffer actually carries 1.5-2 mM (see PCR_PROFILES), and a Tm read
 *         at 0 mM Mg2+ is NOT the temperature the primer anneals at - so the
 *         reader is pushed to pick a polymerase profile or type the buffer's
 *         Mg2+, and the default is conservative only so nothing shifts under a
 *         reader who has not looked.
 * dNTP  : 0 mM total by default. dNTPs chelate Mg2+ roughly one-for-one, so
 *         the FREE Mg2+ that stabilises the duplex is less than the total in
 *         the tube. "Total" here is the sum of the four (dATP+dCTP+dGTP+dTTP),
 *         200 uM each being 0.8 mM total. See freeMg for the chelation step
 *         and why total, not free, is what the reader can measure. */
export const NA_DEFAULT=50, MG_DEFAULT=0, DNTP_DEFAULT=0;

/* Documented buffer compositions, for the "polymerase profile" the reader can
   pick instead of typing four numbers. Only values the manufacturer states are
   used - the task's rule, and the right one: a buffer's Mg2+ is not a thing to
   guess. Na is the monovalent the salt model needs; the buffers are KCl/Tris
   and NEB does not publish a single monovalent figure, so it is left at the
   50 mM default and the reader adjusts it if their protocol differs - the
   divalent term is what Mg2+ drives, and that is the documented part.
     Q5      final [Mg2+] in 1X Q5 Reaction Buffer = 2.0 mM (NEB, M0491/M0493
             protocol: "provides 2.0 mM Mg++ at the 1X concentration").
     Phusion 1X Phusion HF Buffer = 1.5 mM MgCl2 (NEB/Thermo Phusion manual:
             5X HF Buffer is 7.5 mM MgCl2, 1.5 mM at 1X).
     GoTaq   1X GoTaq Reaction Buffer = 1.5 mM MgCl2 (Promega 9PIM300: "Both
             buffers contain MgCl2 at a concentration of 7.5mM for a final
             concentration of 1.5mM in the 1X reaction" - the 5X Green and the
             5X Colorless buffer alike). Promega's Flexi systems let the reader
             titrate Mg2+ anywhere in 1.0-4.0 mM and "strongly advise"
             optimising it (TB254 4.B); this is the ready-made buffer's figure,
             which is the one a reader who did not titrate is actually at.
   All three recommend 200 uM of each dNTP, i.e. 0.8 mM total. "custom" carries
   the defaults, so selecting it reproduces the module's historical behaviour.
     A consequence worth stating, because it is the answer to "does the enzyme
   change the result": Mg2+ enters the Owczarzy divalent correction, so the Tm
   this module computes moves with the profile, so which pairs survive the Tm
   window and the Tm-spread filter moves with it too. The enzyme is not a label
   on the output, it is an input to the design. */
export const PCR_PROFILES={
  custom:  {na:NA_DEFAULT, mg:MG_DEFAULT, dntp:DNTP_DEFAULT},
  q5:      {na:NA_DEFAULT, mg:2.0, dntp:0.8},
  phusion: {na:NA_DEFAULT, mg:1.5, dntp:0.8},
  gotaq:   {na:NA_DEFAULT, mg:1.5, dntp:0.8}
};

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

/* The second argument to primerTm, primerStats and dimerRisk used to be a bare
 * primer concentration in nM, and still may be: a NUMBER is read exactly as
 * before - {nM: that number} at the default ions - so every value this file
 * has ever printed, and every exact-number test pinned to it, is unchanged. An
 * OBJECT carries the full conditions the reader now sets: {nM, na, mg, dntp},
 * na/mg/dntp in mM. Omitted or invalid fields fall back to the documented
 * defaults, so a half-filled object cannot produce NaN - the UI validates too,
 * but a salt of 0 reaching ln() here would be the kind of silent NaN this
 * codebase keeps getting bitten by. */
function pcrCondOf(c){
  const num=v=>isFinite(+v)&&+v>0;
  const nnz=v=>isFinite(+v)&&+v>=0;
  if(c&&typeof c==="object"){
    return {nM:  num(c.nM)  ?+c.nM  :PRIMER_NM,
            na:  num(c.na)  ?+c.na  :NA_DEFAULT,     // 0 or invalid -> default, never into ln(0)
            mg:  nnz(c.mg)  ?+c.mg  :MG_DEFAULT,
            dntp:nnz(c.dntp)?+c.dntp:DNTP_DEFAULT};
  }
  return {nM: num(c)?+c:PRIMER_NM, na:NA_DEFAULT, mg:MG_DEFAULT, dntp:DNTP_DEFAULT};
}

/* Free Mg2+ from total Mg2+ and total dNTP, both mol/L.
 *
 * dNTPs bind Mg2+ with high affinity, so the Mg2+ free to stabilise the duplex
 * is less than the amount pipetted - and the reader can only know the amount
 * pipetted. A flat [Mg2+]-[dNTP] subtraction is the common shorthand but it
 * goes negative, and the Owczarzy divalent term below takes ln[Mg2+]: a
 * negative or zero argument there is a NaN waiting to happen the first time a
 * reader types more dNTP than Mg2+. The 1:1 binding equilibrium has a closed
 * form that stays positive, which is what Biopython's MeltingTemp uses for the
 * Owczarzy 2008 correction (saltcorr=7); Ka = 3e4 /M is its Mg:dNTP
 * association constant, after von Ahsen et al. 2001 (Clin Chem 47:1956).
 *   mgF = ( -(Ka*d - Ka*mg + 1) + sqrt((Ka*d - Ka*mg + 1)^2 + 4*Ka*mg) ) / 2Ka
 * At dNTP 0 this is just the total Mg2+; at dNTP >= Mg2+ it tends to a small
 * positive residue rather than crossing zero. */
const MG_DNTP_KA=3e4;
export function freeMg(mgM,dntpM){
  const mg=mgM>0?mgM:0;
  if(!(dntpM>0)) return mg;
  const t=MG_DNTP_KA*dntpM - MG_DNTP_KA*mg + 1;
  return (-t+Math.sqrt(t*t+4*MG_DNTP_KA*mg))/(2*MG_DNTP_KA);
}

/* Owczarzy monovalent and divalent salt corrections, each a term added to
 * 1/Tm (units 1/K). mon and mg in mol/L, N the oligo length, fGC the GC
 * fraction (0-1). Monovalent is Owczarzy et al. 2004 (Biochemistry 43:3537);
 * divalent is Owczarzy et al. 2008 (Biochemistry 47:5336), which switches
 * among three regimes on R = sqrt[Mg2+]/[mon]: below 0.22 the solution is
 * monovalent-dominant and the divalent term reduces to the monovalent one;
 * above 6.0 it is divalent-dominant with constant coefficients; between, the
 * coefficients a, d, g carry a monovalent-dependent correction. Every constant
 * here was checked against Biopython's MeltingTemp saltcorr 6 and 7. These are
 * used only to form the Mg2+ INCREMENT in primerTm (owczDiv - owczMono), never
 * as the monovalent correction itself - that stays SantaLucia, see primerTm. */
function owczMono(fGC,mon){
  const l=Math.log(mon);
  return (4.29*fGC-3.95)*1e-5*l + 9.40e-6*l*l;
}
function owczDiv(fGC,N,mon,mg){
  const R=Math.sqrt(mg)/mon;
  if(R<0.22) return owczMono(fGC,mon);
  let a=3.92e-5, d=1.42e-5, g=8.31e-5;
  const b=-9.11e-6, c=6.26e-5, e=-4.82e-4, f=5.25e-4;
  if(R<6.0){
    const lm=Math.log(mon), sm=Math.sqrt(mon);
    a=3.92e-5*(0.843-0.352*sm*lm);
    d=1.42e-5*(1.279-4.03e-3*lm-8.03e-3*lm*lm);
    g=8.31e-5*(0.486-0.258*lm+5.25e-3*lm*lm*lm);
  }
  const lg=Math.log(mg);
  return a + b*lg + fGC*(c+d*lg) + (1/(2*(N-1)))*(e+f*lg+g*lg*lg);
}

/** Duplex melting temperature in C, for a non-self-complementary oligo.
 *  `cond` is the PCR conditions - a number (primer nM, legacy) or
 *  {nM, na, mg, dntp}; see pcrCondOf. Omitted, the documented defaults. */
export function primerTm(s,cond){
  if(!s||s.length<2) return NaN;
  const c=pcrCondOf(cond);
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
  /* Monovalent salt correction, SantaLucia 1998: DS([Na+]) = DS(1 M) +
     0.368 * N * ln[Na+], with N the number of phosphates per strand, i.e.
     length - 1. Applied to the entropy rather than as a flat offset on Tm,
     which is why it scales with length instead of shifting every oligo by the
     same amount. This is Primer3's PRIMER_SALT_CORRECTIONS=1 and is what the
     exact-number tests in tools/test.mjs pin; the default na is NA_DEFAULT mM
     = NA_M, so with no Mg2+ the result is byte-identical to before this file
     grew ion parameters. */
  const naM=c.na*1e-3;
  dS += 0.368*(s.length-1)*Math.log(naM);
  const oligo=c.nM*1e-9;
  const tmC=(1000*dH)/(dS+GAS_R*Math.log(oligo/4))-273.15;
  /* Divalent (Mg2+) stabilisation. SantaLucia's entropy term is monovalent
     only; a buffer that also carries Mg2+ needs a method built for the mix,
     and applying the Na+ correction to a Mg2+ tube would be the "arbitrary
     single Na+ correction" the task warns against. Owczarzy 2008 is that
     method. It is added here as the INCREMENT owczDiv - owczMono: the Mg2+
     effect ABOVE a pure-monovalent solution, so SantaLucia's monovalent term
     is NOT corrected a second time (no double salt correction), and the Tm is
     continuous as Mg2+ -> 0, where the increment is exactly 0 and tmC is
     returned untouched. The one approximation this leaves is that the
     monovalent baseline is SantaLucia's rather than Owczarzy's own 2004 one;
     they differ by up to ~2 C on AT-rich oligos at 50 mM, and keeping
     SantaLucia is the deliberate choice that preserves Primer3 comparability
     and every validated number here - stated in VALIDATION.md as a limitation.
     free Mg2+, not total: dNTP chelation is handled by freeMg. */
  const mgFree=freeMg(c.mg*1e-3,c.dntp*1e-3);
  if(!(mgFree>0)) return tmC;
  const fGC=GC(s)/100;
  const incr=owczDiv(fGC,s.length,naM,mgFree)-owczMono(fGC,naM);
  return 1/(1/(tmC+273.15)+incr)-273.15;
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
export function dimerRisk(a,b,cond){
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
  const tmOf=s=>s.length>=5?primerTm(s,cond):null;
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

/* SIGNED, and the sign is the datum. The Pyrococcus-like enzymes anneal ABOVE
   the lower primer Tm, a Taq anneals BELOW it, so no single "boost" magnitude
   can carry both and the old `pol==="q5"?"q5":"taq"` could not be extended
   without lying about one of them.
     q5, phusion  +3  NEB, Guidelines for PCR Optimization with Thermophilic
                      DNA Polymerases: "Typical annealing temperatures are
                      0-3 C higher than the lowest Tm when using Q5 and
                      Phusion". ONE rule for the two of them - which is the
                      defect this table replaces: Phusion fell through to the
                      "taq" branch and was told +1, a Taq-family figure for an
                      enzyme NEB groups with Q5. Nothing on screen said so,
                      because +1 is a plausible-looking number.
     gotaq        -5  Promega 9PIM300 / TB254 4.G: optimise by "performing the
                      reaction at several temperatures starting approximately
                      5 C below the calculated Tm", the annealing temperature
                      being "dependent upon the primer with the lowest Tm".
   An enzyme not in the table anneals at the lower Tm itself: 0 is the one
   value that cannot be some other enzyme's rule wrongly attributed. */
export const TA_BOOST={q5:3, phusion:3, gotaq:-5};
/* The length at or below which the published offset stops applying. NEB's
   Phusion protocol (M0530, note 8) sets the anneal at 3 C above the lower
   primer's Tm for "primers greater than 20 nucleotides in length", and at the
   lower primer's Tm itself below that. The generic NEB page's "0-3 C higher
   than the lowest Tm when using Q5 and Phusion" is that same clause read as a
   range, so the rule is applied to both members of the chemistry rather than
   to Phusion alone - NEB groups them, and the Q5 protocol states no competing
   length clause of its own (it defers to the NEB Tm Calculator).
     The Taq-family offset carries no length clause in Promega's protocol, so
   it is left alone: a rule invented for an enzyme whose maker did not state it
   would be exactly the kind of silent attribution TA_BOOST exists to stop. */
export const TA_SHORT_NT=20;
/** `nt` is the length of the primer the anneal is set FROM - the one with the
 *  lower Tm, not the longer of the pair. Omitted, the enzyme's plain offset
 *  comes back, which is what the three callers did before the length clause
 *  was noticed. */
export const taBoost=(pol,nt)=>{
  if(!Object.prototype.hasOwnProperty.call(TA_BOOST,pol)) return 0;
  const b=TA_BOOST[pol];
  return (b>0&&nt!=null&&nt<=TA_SHORT_NT)?0:b;
};

/** The annealing temperature for one pair, rounded, as the screen, the Excel
 *  export and the project workbook all print it. It was written out three
 *  times as Math.round(Math.min(F.tm,R.tm)+taBoost(pol)) - which both lost the
 *  length clause in three places at once and could not see WHICH primer the
 *  lower Tm belonged to, since Math.min returns the number and drops the
 *  primer it came from. */
export const pairTa=(pol,F,R)=>{
  const lo=(+F.tm<=+R.tm)?F:R;
  return Math.round(+lo.tm+taBoost(pol,String(lo.seq||"").length||null));
};

/* The thermal programme, per enzyme, from that enzyme's own manufacturer. The
   Sanger tab used to write the cycling line out inline with 98 C hardcoded in
   four places, so putting a Taq-family enzyme in the control would have
   printed a 98 C programme for an enzyme whose protocol says 95 C - and
   tools/prose.mjs could not have caught it, because an ALLOW entry excused
   "98 C" as a fixed property of the programme. It is not fixed; it is per
   enzyme, so it lives here and the ALLOW entry is gone.
     den     denaturation temperature, C
     init    initial denaturation hold, s
     cyc     per-cycle denaturation hold, s
     perKb   extension seconds per kb of amplicon
     extMin  floor on the extension time, s
     q5, phusion  98 C / 30 s / 10 s / 30 s per kb / 15 s floor. NEB, same
                  guidelines: "Initial denaturation at 94-98 C for 30 seconds
                  is recommended"; the Phusion worked example cycles 98 C 10 s;
                  "30 sec per 1,000 base pairs for high complexity DNA
                  templates" - and genomic DNA is the high-complexity case,
                  the only template this tab designs against, so 30 and not
                  the 15 quoted for low-complexity DNA.
     gotaq        95 C / 120 s / 30 s / 60 s per kb / 60 s floor. Promega
                  9PIM300 Table 1: initial denaturation 95 C 2 min,
                  denaturation 95 C 0.5-1 min, extension 72 C 1 minute/kb;
                  TB254 4.H sets a "minimum extension time of 1 minute".
     final   final extension hold, s
   Extension runs at 72 C for all three, so that is a constant. The final hold
   is NOT: it was briefly made one, at 5 min, on the strength of NEB's generic
   Phusion worked example - and the Q5 protocol (M0491) says 2 minutes, which
   is what the screen had said all along. Promega Table 1 and NEB M0530 both
   say 5 min (M0530: 5-10). So a column, from each enzyme's own protocol, and
   not an average of them. */
export const POL_CYCLE={
  q5:      {den:98, init:30,  cyc:10, perKb:30, extMin:15, final:120},
  phusion: {den:98, init:30,  cyc:10, perKb:30, extMin:15, final:300},
  gotaq:   {den:95, init:120, cyc:30, perKb:60, extMin:60, final:300}
};
export const EXT_C=72, PCR_CYCLES=35;

/* The reaction itself, per enzyme, from that enzyme's own REACTION SETUP
   table at the 50 ul scale. A cycling programme with no mix beside it is not
   a protocol: the reader still cannot set the tube up.
     buf/bufUl   the 5X buffer by its published name, and its volume at 50 ul
     dntpUl      volume of a 10 mM dNTP mix, giving 200 uM of each
     polU/polUl  units per 50 ul reaction, and the volume of the stock
     gdna        [min, max] ng of GENOMIC template per 50 ul; min null where
                 the maker states only a ceiling
     primerUM    [lo, hi] uM of EACH primer the maker prescribes in the tube.
                 Printed as the maker's figure beside the reader's own, which
                 is usually different: this module's default is PRIMER_NM, and
                 a Tm is only the tube's Tm at the concentration it was
                 computed at. A range where the maker gives one.
     ice         whether the maker's protocol says to assemble on ice. NEB
                 says so for both of its enzymes ("Assemble all reaction
                 components on ice"); Promega's sheet does not say it, so it
                 is not said for GoTaq. A handling instruction attributed to a
                 maker who did not give it is still an invention.
     add         the optional additive the maker lists, or null
     Q5       NEB M0491: 10 ul 5X Q5 Reaction Buffer, 1 ul 10 mM dNTPs
              (200 uM each), 0.5 ul polymerase = 1.0 unit/50 ul; genomic
              template 1 ng-1 ug; optional 5X Q5 High GC Enhancer, 10 ul.
     Phusion  NEB M0530: 10 ul 5X Phusion HF Buffer, 1 ul 10 mM dNTPs,
              0.5 ul polymerase = 1.0 unit/50 ul ("do not exceed 2 units/50 ul
              reaction"); genomic template 50-250 ng; optional DMSO to 3 %.
     GoTaq    Promega 9PIM300: 10 ul 5X Green or Colorless GoTaq Reaction
              Buffer (1X, 1.5 mM MgCl2), 1 ul 10 mM PCR Nucleotide Mix
              (0.2 mM each), 0.25 ul of 5 u/ul = 1.25 u; template
              "<0.5 ug/50 ul", a ceiling with no floor given.
   Primer VOLUME is deliberately absent: it is computed from the concentration
   the reader set, because that is the concentration the Tm on screen was
   computed at. NEB's own table says 0.5 uM, which is not this module's
   default - printing NEB's volume beside a Tm computed at another
   concentration would be two numbers describing different tubes. */
export const RXN_UL=50, PRIMER_STOCK_UM=10, DNTP_STOCK_MM=10;
export const PCR_MIX={
  q5:      {buf:"5X Q5 Reaction Buffer",          bufUl:10, dntpUl:1,
            polU:1.0,  polUl:0.5,  gdna:[1,1000], primerUM:[0.5,0.5], ice:true,
            add:{name:"5X Q5 High GC Enhancer", ul:10, note:"1X"}},
  phusion: {buf:"5X Phusion HF Buffer",           bufUl:10, dntpUl:1,
            polU:1.0,  polUl:0.5,  gdna:[50,250], primerUM:[0.5,0.5], ice:true,
            add:{name:"DMSO", ul:1.5, note:"3 %"}},
  gotaq:   {buf:"5X Green GoTaq Reaction Buffer", bufUl:10, dntpUl:1,
            polU:1.25, polUl:0.25, gdna:[null,500], primerUM:[0.1,1.0], ice:false,
            add:null}
};
/** One reaction, resolved against the primer concentration in force. Returns
 *  null for an enzyme with no published table rather than inventing one - a
 *  made-up reaction mix is worse than none, because it reads like a protocol.
 *  Volumes in ul; `water` is what is left once the template's own volume is
 *  taken out, so it is given as a top-up rather than a number. */
export function pcrMix(pol,nM){
  const m=PCR_MIX[pol]; if(!m) return null;
  const conc=(+nM>0)?+nM:PRIMER_NM;
  /* nM -> uM -> volume of a PRIMER_STOCK_UM stock in RXN_UL. Two decimals:
     1.25 ul at 250 nM is a real pipetting volume, 1.2537 is not. */
  const primerUl=Math.round(conc/1000/PRIMER_STOCK_UM*RXN_UL*100)/100;
  return {rxn:RXN_UL, buf:m.buf, bufUl:m.bufUl,
          dntpUl:m.dntpUl, dntpStock:DNTP_STOCK_MM,
          /* uM of EACH dNTP in the tube, from the stock and the volume, so a
             change to either moves the stated concentration with it. */
          dntpEachUM:Math.round(m.dntpUl*DNTP_STOCK_MM*1000/RXN_UL),
          primerUl, primerNM:conc, primerStock:PRIMER_STOCK_UM,
          makerUM:m.primerUM, ice:m.ice,
          polU:m.polU, polUl:m.polUl, gdna:m.gdna, add:m.add};
}
/* An enzyme outside the table falls back to the high-fidelity programme, the
   one the two default choices share; taBoost above returns 0 for it, so the
   anneal is not attributed either way. */
export const polCycle=pol=>POL_CYCLE[pol]||POL_CYCLE.q5;
/* Seconds of extension for one amplicon under one enzyme. Read by the Sanger
   tab and by the project workbook, which each used to do the arithmetic
   themselves against a hardcoded 30. */
export const extSeconds=(pol,amp)=>{
  const c=polCycle(pol);
  return Math.max(c.extMin,Math.round((+amp||0)/1000*c.perKb));
};

/** `masked` is the same stretch with UCSC's case kept, when the caller has it.
 *  Omitted, the repeat terms read 0 and nothing changes - which is what every
 *  caller did before the masking was noticed. */
export function primerStats(s,cond,masked){
  const seq=String(s||"").toUpperCase();
  const tm=primerTm(seq,cond), gc=GC(seq), run=maxRun(seq);
  const tmPref = tm>=TM_PREF[0] && tm<=TM_PREF[1];
  const rep=masked==null?0:repeatFrac(masked);
  const ok = seq.length>=18 && seq.length<=27 && tm>=TM_OK[0] && tm<=TM_OK[1]
             && gc>=PRIMER_GC[0] && gc<=PRIMER_GC[1] && run<=5 && !/N/.test(seq)
             && rep<REPEAT_REFUSE;
  return {seq,tm,gc,run,clamp:gcClamp(seq),last5:gcLast5(seq),ok,tmPref,
          rep,inRepeat:rep>0};
}
