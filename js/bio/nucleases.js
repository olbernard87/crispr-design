import {GC, RC, cleanSeq} from "./seq.js";

const IUPAC={A:"A",C:"C",G:"G",T:"T",R:"[AG]",Y:"[CT]",S:"[GC]",W:"[AT]",
             K:"[GT]",M:"[AC]",B:"[CGT]",D:"[AGT]",H:"[ACT]",V:"[ACG]",N:"[ACGT]"};

/* The two GC bands, named once. They were spelled out as literals here and
   restated as prose six more times - four in js/ui/render.js, two in
   js/core/tips.js - so moving a band meant finding six sentences. Exported so
   the sentences interpolate them instead. */
export const GC_SEVERE=[25,85];
export const GC_COMFORT=[35,75];

export const pamRegex=p=>new RegExp("^"+p.split("").map(c=>IUPAC[c]||c).join("")+"$");

/* The set of bases one IUPAC letter stands for. */
const bases=c=>(IUPAC[c]||c).replace(/[\[\]]/g,"").split("");

/* Does a PAM search over motif `wide` cover every site motif `narrow`
   matches? Same length, and every position of narrow a subset of wide.
 *
 * Why it is needed: a CRISPOR run searches for off-targets under ONE PAM,
 * and the file says which in its "# PAM" header - which nothing read. A file
 * computed for NGG was being accepted as the specificity of an SpG design,
 * whose PAM is NGN: the on-target matches, because an NGG site is also an
 * NGN site, so no sequence check can catch it, and the guide is then
 * presented as assessed against a search that never looked at three
 * quarters of its off-target space. Found by an outside review, which cites
 * the SpG paper's own warning about additional sites from relaxed PAM
 * recognition.
 * Containment, not equality: a file computed under a WIDER PAM than the one
 * configured searched everything the configured one would have and more, so
 * it is sound to use. The narrower direction is the one that has to be
 * refused. */
export function pamCovers(wide,narrow){
  const w=String(wide||"").toUpperCase().replace(/\s/g,"");
  const n=String(narrow||"").toUpperCase().replace(/\s/g,"");
  if(!w||!n||w.length!==n.length) return false;
  for(let i=0;i<w.length;i++){
    const W=new Set(bases(w[i]));
    if(!bases(n[i]).every(b=>W.has(b))) return false;
  }
  return true;
}

export const NUCLEASES={
  wt:    {label:"SpCas9 WT",                  pam:"NGG",    side:3, spacer:20, cut:17, stagger:0, u6G:true,
          crispor:"20bp-NGG — SpCas9",               note:"spcas9"},
  hf:    {label:"SpCas9-HF1 / eSpCas9 1.1",   pam:"NGG",    side:3, spacer:20, cut:17, stagger:0, u6G:true,
          crispor:"20bp-NGG — SpCas9-HF1 / eSpCas9 1.1", note:"hifi"},
  spg:   {label:"SpG",                        pam:"NGN",    side:3, spacer:20, cut:17, stagger:0, u6G:true,
          crispor:"20bp-NGN — SpG",                  note:"relaxed"},
  spry:  {label:"SpRY",                       pam:"NRN",    side:3, spacer:20, cut:17, stagger:0, u6G:true,
          crispor:"20bp-NRN — SpRY",                 note:"relaxed"},
  sa:    {label:"SaCas9",                     pam:"NNGRRT", side:3, spacer:21, cut:18, stagger:0, u6G:true,
          crispor:"21bp-NNGRRT — SaCas9",            note:"compact"},
  sakkh: {label:"SaCas9-KKH",                 pam:"NNNRRT", side:3, spacer:21, cut:18, stagger:0, u6G:true,
          crispor:"21bp-NNNRRT — SaCas9-KKH",        note:"compact"},
  cas12a:{label:"AsCas12a / LbCas12a (Cpf1)", pam:"TTTV",   side:5, spacer:23, cut:18, stagger:23, u6G:false,
          crispor:"23bp-TTTV — Cas12a (Cpf1)",       note:"cas12a"}
};

export const NUC=k=>NUCLEASES[k]||NUCLEASES.wt;

/* Where to send a reader to have a design checked genome-wide, with the locus
   and the enzyme already filled in.

   The page used to say "copy the sequence below, open CRISPOR, paste it into
   step 1, then set the genome in step 2 and the PAM in step 3". The thing to
   copy is the exon plus its flanks - several hundred bases through the
   clipboard - and the two dropdowns ask again for facts this page already
   knows. Three chances to answer differently, and the warning underneath
   exists precisely because readers answered the genome one wrong. CRISPOR
   takes all three in a URL.

   MEASURED, not inferred, because one parameter fails silently. A request for
   chr19:51078000-51079000 came back from the live site titled
   chr19:51078001-51079000, so `pos` carries a 0-BASED start and CRISPOR adds
   the one for display. S.seqStart is 0-based already (it is UCSC's
   getData/sequence `start`), so it goes across untouched. Passing the
   1-based number the interface prints would shift every guide by a base, and
   neither page would say a word.

   `pam` is NUC(k).pam unchanged. CRISPOR's own pamDesc table carries NGG,
   NGN, NRN, NNGRRT, NNNRRT and TTTV and pairs them with the guide lengths
   this file already uses - 20, 20, 20, 21, 21, 23 - so the mapping is the
   identity. The suite asserts that, because a nuclease added here with a PAM
   CRISPOR spells differently would produce a link that runs and answers about
   the wrong enzyme. */

/* How long a region CRISPOR will take, per PAM. Every figure below was read
   off the running site by asking it for an over-long region and keeping what
   it said, because its source was not a reliable guide: crispor.py defines
   MAXSEQLEN2 and MAXSEQLEN3 without using them in the file that was read, and
   a first pass here treated the relaxed PAMs as simply unsupported on the
   strength of two of its numbers that contradicted each other.

   Measured 2026-11-15 against crispor.gi.ucsc.edu, version 5.2:
   - 2300 is the general ceiling. 2300 bp of chr19 runs; 3000 answers "Input
     sequence range too long. Please retry with a sequence range shorter than
     2300 bp." Confirmed for NGG and, separately, for TTTV - Cas12a is NOT
     one of the slow enzymes, whatever the message below names.
   - NGN answers "xCas9, SCanis and enCas12a have so many PAM sites that we
     are restricting the input sequence length to 600 bp".
   - NRN answers "SpRY has so many PAM sites that we are restricting the input
     sequence length to 150 bp".
   NNGRRT and NNNRRT were not measured individually; neither appears in either
   restriction message, so they take the general ceiling.

   One trap for anyone re-measuring: a region that is too long is accepted,
   given a batch id and shown as "Job Status: Converting alignments" for about
   half a minute before the error replaces it. A single quick look says the
   opposite of the truth. */
export const CRISPOR_MAXSEQ=2300;
const CRISPOR_PAM_MAXSEQ={NGN:600, NRN:150};
export const crisporMaxSeq=pam=>CRISPOR_PAM_MAXSEQ[pam]||CRISPOR_MAXSEQ;

/** CRISPOR's form, PREFILLED but not run, or null when it cannot be built
 *  honestly.
 *
 *  This used to send org + pos + pam, which CRISPOR executes on the GET: the
 *  reader clicked a link and a job started on a public server they had not
 *  asked to use. Measured against the live site on 2026-12-11:
 *
 *      ?org                 form, that genome selected      nothing runs
 *      ?org&seq             form, genome AND sequence in    nothing runs
 *      ?org&seq&pam         the run starts
 *      ?org&pam (no pos)    Error
 *      ?org&pos&pam         the run starts
 *
 *  So pam is the trigger, and the most that can be handed over without
 *  starting anything is the genome and the sequence. Both are carried here;
 *  the PAM is named in the step text instead, for the reader to pick before
 *  submitting. The genome stays prefilled, which is what the warning under
 *  this step exists for - readers were setting it wrongly by hand.
 *
 *  The ceilings in crisporMaxSeq still apply: they are CRISPOR's limits on
 *  the SEQUENCE it accepts, which is exactly what seq= carries. */
export function crisporUrl({species,seq,name,nuc}){
  if(!species||!seq) return null;
  const pam=NUC(nuc).pam;
  /* The ceiling is measured against the SEQUENCE, so it is checked before the
     header is added. A FASTA name is a label, not bases, and counting it
     would refuse a window CRISPOR would have taken. */
  if(seq.length>crisporMaxSeq(pam)) return null;
  /* The name travels twice, on purpose. As a FASTA header it rides inside the
     sequence box, which is where the copy-and-paste path has always put it -
     so the link and the copy button hand CRISPOR the same text. As seqName it
     fills CRISPOR's own "Sequence name" field, which is what titles the
     results page; without it a reader with several runs open cannot tell them
     apart. Measured 2026-12-11: seqName fills the field, a header inside seq
     is accepted, and neither starts the run. */
  const body=name?">"+name+"\n"+seq:seq;
  return "https://crispor.gi.ucsc.edu/crispor.py"
    +"?org="+encodeURIComponent(species)
    +"&seq="+encodeURIComponent(body)
    +(name?"&seqName="+encodeURIComponent(name):"");
}

function scanStrand(s,nz,rx){
  const out=[], pl=nz.pam.length, sl=nz.spacer;
  for(let p=0;p+pl<=s.length;p++){
    if(!rx.test(s.slice(p,p+pl))) continue;
    let ps, uStart;
    if(nz.side===3){ ps=p-sl; uStart=ps; }        // PAM follows the spacer
    else           { ps=p+pl; uStart=p;  }        // PAM precedes the spacer
    if(ps<0||ps+sl>s.length) continue;
    out.push({ps,uStart,spacer:s.slice(ps,ps+sl),pam:s.slice(p,p+pl),cutLocal:ps+nz.cut});
  }
  return out;
}

/* [exStart, exEnd) is HALF-OPEN, like every UCSC coordinate fed to it.
 * It used to be inclusive, while flow.js passes min(exon.end, cdsEnd) - an
 * exclusive end - so one guide per exon per strand, the one cutting exactly
 * at the first base after the coding exon, was reported as cutting inside it
 * and scored with the exonic out-of-frame model. */
/* The identity of a cut site: strand, spacer, cut. Two nucleases that share a
   PAM find the same site twice, and scanPAM reports both, so every caller
   deduplicated - and the key was written out by hand in three places
   (js/flow.js twice, js/tabs/excision.js once). Three hand-written copies of
   an identity is three chances for one of them to drift, which is exactly how
   the same guide can be counted once in the shortlist and twice in the
   nuclease comparison. One function, called by all three. */
export const siteKey=g=>g.strand+g.spacer+g.cut;
export function dedupeSites(hits){
  const seen=new Set();
  return hits.filter(g=>{const k=siteKey(g); if(seen.has(k)) return false; seen.add(k); return true;});
}

/* The inverse of scanPAM: given a spacer somebody PASTED and the locus it
   belongs to, work out which nuclease it came from and where it cuts.

   The Sanger and RT-qPCR tabs used to do this with two literals, `pos+17` and
   `pos+2`, after truncating the pasted sequence with `raw.slice(0,20)`. Both
   are SpCas9 with a 20 nt spacer, written out by hand, in tabs that have no
   nuclease selector - so a SaCas9 or Cas12a guide was quietly cut to length
   and its cut placed by the wrong geometry. Measured against this scanner on
   a 60 kb window: 0 nt of error for the four SpCas9 variants, 1 nt for
   SaCas9, 2 nt for Cas12a. Small, but it was a published coordinate (both
   tabs print the cut, and the RT-qPCR workbook exports it) and it fed one
   DISCRETE decision - js/tabs/qpcr.js keeps only the junctions downstream of
   the cut - where 2 nt can change which primer pair is recommended.

   Nothing needs to be asked of the user: the spacer's length and the PAM in
   its flank already say which enzyme it is. 23 nt preceded by TTTV is Cas12a;
   21 nt followed by NNGRRT is SaCas9; 20 nt followed by NGG is SpCas9, SpG or
   SpRY, which all share cut:17, so the ambiguity does not reach the geometry.

   Refuses rather than guesses. No flanking PAM, or several sites with
   DIFFERENT geometry, and the caller gets a reason instead of a position -
   the old code took indexOf's first hit and said nothing.

   Coordinates are mirrored from scanStrand so the two cannot drift:
     plus  cut = pos + z.cut            (protospacer starts at pos)
     minus cut = pos + z.spacer - z.cut
   The minus form is n-(ps_r+z.cut) rewritten with ps_r = n-sl-pos. It was
   n-1-(ps_r+z.cut): the reflection a BASE index needs, applied to a value
   that is a boundary between two bases. Both this function and scanPAM
   carried it, so they agreed with each other and a round trip proved
   nothing - which is why it survived. What found it was a sequence holding
   one bond reachable from both strands: the two guides must name the same
   cut, and they named 17 and 16. */
export const SPACER_LENGTHS=[...new Set(Object.keys(NUCLEASES).map(k=>NUCLEASES[k].spacer))]
                              .sort((a,b)=>a-b);
export function identifySite(dna,raw){
  /* Formatting is removed; LETTERS are not. The line used to be
     .replace(/[^ACGT]/g,""), which deleted every character it did not
     recognise before the length checks below ever ran - so a 21 nt paste
     ending in N became a 20 nt spacer and was accepted as SpCas9, and an
     internal N was deleted with its flanks spliced together into a guide the
     user never pasted. identifySite(dna, spacer+"N") returned ok:true.
     That defeats the two checks immediately below, whose whole point is to
     say "21 nt is not a spacer length" rather than guess.
     Whitespace, digits and 5'/3' decoration cannot be bases, so they go. U is
     the RNA spelling of the same spacer and is read as T. Anything else left
     standing is a base this code cannot place, and is refused by name.
     The rule itself lives in cleanSeq, in js/bio/seq.js, because the tabs
     have to apply it to the textarea before this function ever runs - they
     used to strip the N themselves and hand over a sequence with nothing
     left to refuse. */
  const {seq,bad}=cleanSeq(raw);
  if(bad.length) return {ok:false,why:"letters",bad:bad.join(" "),len:seq.length};
  /* Length first, so "21 nt is not a spacer length" is said as that, and not
     as "no PAM borders it" - the two send the user to different mistakes. */
  /* Too short and wrong length are different mistakes: below the shortest
     spacer the reader has pasted a fragment, between or above it they have
     most likely pasted the spacer WITH its PAM. */
  if(seq.length<SPACER_LENGTHS[0])
    return {ok:false,why:"short",len:seq.length,lens:SPACER_LENGTHS};
  if(!SPACER_LENGTHS.includes(seq.length))
    return {ok:false,why:"length",len:seq.length,lens:SPACER_LENGTHS};
  const hits=[]; let located=false;
  for(const key of Object.keys(NUCLEASES)){
    const z=NUCLEASES[key], sl=z.spacer, pl=z.pam.length;
    /* Only a spacer of exactly this nuclease's length can BE this nuclease's
       spacer. Accepting a prefix of a longer paste is what let a 23 nt Cas12a
       guide be read as a 20 nt SpCas9 one whenever an NGG happened to follow
       its 20th base - about one time in sixteen. */
    if(seq.length!==sl) continue;
    const rx=pamRegex(z.pam);
    for(const strand of ["+","-"]){
      const needle=strand==="+"?seq:RC(seq);
      for(let pos=dna.indexOf(needle);pos>=0;pos=dna.indexOf(needle,pos+1)){
        located=true;
        const pamStart=((strand==="+")===(z.side===3))?pos+sl:pos-pl;
        if(pamStart<0||pamStart+pl>dna.length) continue;
        const slice=dna.slice(pamStart,pamStart+pl);
        const pam=strand==="+"?slice:RC(slice);
        if(!rx.test(pam)) continue;
        hits.push({nuc:key,strand,pos,pam,
                   cut:strand==="+"?pos+z.cut:pos+sl-z.cut,
                   gA:Math.min(pos,pamStart), gB:Math.max(pos+sl,pamStart+pl)});
      }
    }
  }
  /* Found in the locus but unflanked, versus not in the locus at all: the
     first is usually a spacer pasted with its PAM still attached or on the
     wrong strand, the second a wrong gene or species. */
  if(!hits.length) return {ok:false,why:located?"nopam":"absent"};
  /* Several nucleases may fit the same site - NGG is inside NGN is inside NRN,
     so an SpCas9 site is also an SpG and an SpRY site. That is not ambiguity:
     they share spacer and cut, so the geometry is one. Ambiguity is two
     DIFFERENT places or orientations, which is a repeat, and nothing in the
     pasted sequence can say which copy was edited. */
  const geom=g=>g.strand+":"+g.cut;
  const keys=[...new Set(hits.map(geom))];
  if(keys.length>1) return {ok:false,why:"ambiguous",n:keys.length};
  const h=hits[0];
  const z=NUCLEASES[h.nuc];
  return {ok:true,strand:h.strand,pos:h.pos,cut:h.cut,pam:h.pam,gA:h.gA,gB:h.gB,
          spacer:seq,len:seq.length,side:z.side,stagger:!!z.stagger,
          /* How far the break sits from the PAM, which is the number a reader
             checks against the enzyme's datasheet. */
          fromPam:z.side===3?z.spacer-z.cut:z.cut,
          nucs:[...new Set(hits.map(x=>x.nuc))],
          labels:[...new Set(hits.map(x=>NUCLEASES[x.nuc].label))]};
}

export function scanPAM(seq,offset,exStart,exEnd,nucKey){
  const nz=NUC(nucKey), rx=pamRegex(nz.pam), unit=nz.spacer+nz.pam.length;
  const out=[];
  const push=(h,cut,strand,gStart)=>{
    if(/[^ACGT]/.test(h.spacer+h.pam)) return;
    if(cut<exStart||cut>=exEnd) return;
    out.push({spacer:h.spacer,pam:h.pam,cut,strand,gStart,nuc:nucKey});
  };
  scanStrand(seq,nz,rx).forEach(h=>push(h,offset+h.cutLocal,"+",offset+h.uStart));
  /* On the reverse strand a BASE index k maps to forward index n-1-k, so a
     span [a..b] in the reverse complement occupies forward [n-1-b .. n-1-a] -
     and uStart below is a base, so it keeps that form.
     cutLocal is NOT a base. It is the boundary BEFORE base cutLocal: the
     plus branch above returns ps+z.cut, which for SpCas9 is the gap between
     protospacer bases 16 and 17, three from the PAM. Reflecting a boundary
     takes n-k, not n-1-k, and this line used n-1-k for years.
     Measured with one phosphodiester bond reachable from both strands - a
     plus site whose PAM follows it, and a minus site whose PAM precedes it,
     arranged to cut the same gap: the scanner reported 17 for the plus guide
     and 16 for the minus one. Every minus-strand cut this site has ever
     published was one base to the left of the bond the nuclease breaks. */
  const r=RC(seq), n=seq.length;
  scanStrand(r,nz,rx).forEach(h=>
    push(h, offset+(n-h.cutLocal), "-", offset+(n-h.uStart-unit)));
  return out;
}

/** Longest run of consecutive T in the spacer. */
export function tRun(s){
  let best=0,n=0;
  for(const c of s){ n = c==="T" ? n+1 : 0; if(n>best) best=n; }
  return best;
}

/* What eliminates a guide, and what merely warns.
 *
 * TTTT was eliminating for everyone, which is wrong twice over. It is a
 * Pol-III termination signal, so it cannot apply to a synthetic sgRNA
 * delivered as RNP where no transcription happens — and RNP is the default
 * here, so the commonest path was discarding good guides. The site's own
 * tooltip already said the motif "est sans effet" in RNP; only the code
 * disagreed. Length matters too: Gao et al. 2017 (Mol Ther Nucleic Acids)
 * measured T4 as a MINIMAL terminator with full efficiency reached only at
 * T>=6, and Chey et al. 2025 (BMC Genomics) found 4T in the scaffold often
 * costs no measurable editing. So T4-T5 is a warning and T>=6 eliminates,
 * under U6 only.
 *
 * GC is now a warning rather than a gate. No published work supports a hard
 * 35-75 % cut; GC is a graded determinant already inside the Doench RS2 model
 * the final score weights at 40, so gating on it both emptied the surviving
 * range and double-counted what was left. Out-of-range guides are still
 * flagged and still rank low — they are simply no longer deleted from view.
 */
/* The two T-run thresholds, named because the gate table states them to the
   reader and the table used to say "no TTTT in the spacer" - which is neither
   the length that eliminates nor the only condition under which it does. */
export const T_RUN_FAIL=6, T_RUN_WARN=4;

export function gates(g,cfg){
  const f=[], w=[];
  const u6=cfg.deliv==="u6";
  const t=tRun(g.spacer);
  if(u6&&t>=T_RUN_FAIL) f.push("T"+t);
  else if(u6&&t>=T_RUN_WARN) w.push("T"+t);
  const gc=GC(g.spacer);
  /* Two bands, because "warning" should not read the same at 34 % and at 20 %.
     35-75 is the conventional comfort range; outside 25-85 the spacer really
     does hybridise badly and no amount of ranking rescues it. Neither band
     eliminates - the measurement showed gating here cost 64 % of candidates in
     AT-rich sequence, for a threshold no publication supports. */
  if(gc<GC_SEVERE[0]||gc>GC_SEVERE[1]){ w.push("GC!"); g.gcSevere=true; }
  else if(gc<GC_COMFORT[0]||gc>GC_COMFORT[1]) w.push("GC");
  // The U6 5'-G rule applies to an sgRNA, whose spacer IS the transcript's
  // 5' end. A Cas12a crRNA begins with its direct repeat, so the spacer is
  // unconstrained and flagging it would reject perfectly good guides.
  if(u6&&NUC(cfg.nuc).u6G&&g.spacer[0]!=="G") g.needG=true;
  g.gc=gc;
  g.tRun=t;
  g.fails=f;
  g.warns=w;
  return f.length===0;
}
