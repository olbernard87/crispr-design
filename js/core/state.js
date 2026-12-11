/* primerNM: the primer concentration the reader chose, or null for the
   default in js/bio/primers.js - same rule as exonMin, one place for the
   default and a null that means "untouched" rather than a copy of it.
   pcrNa / pcrMg / pcrDntp: the PCR buffer ion conditions the reader set, in
   mM, or null for the documented default (NA_DEFAULT / MG_DEFAULT / DNTP_DEFAULT
   in js/bio/primers.js) - the same null-means-untouched rule, so the one place
   a default lives is that file and a control left alone cannot pin a copy of
   it. These are site-wide, exactly like primerNM, so the Sanger and RT-qPCR
   tabs cannot anneal the same oligo at two temperatures.
   pcrProfile: which polymerase-buffer profile is selected ("custom", "q5",
   "phusion", "gotaq"); "custom" means the reader types the four values, and is the
   default so nothing is pre-filled under a reader who has not chosen. It is a
   label on the three numbers above, not a fifth independent value.
   exonMin: the CFD floor the reader chose for exonic off-targets, or null for
   "the default". Null rather than the number, so the default has exactly one
   home - EXON_CFD_MIN in js/bio/crispor-rows.js - and cannot drift from it. */
export const S={lang:"fr",cfg:null,busy:false,tx:[],src:null,srcAsked:null,ref:null,exons:[],exon:null,seq:null,seqStart:0,guides:[],final:[],exonMin:null,primerNM:null,pcrNa:null,pcrMg:null,pcrDntp:null,pcrProfile:"custom",fetched:null,ioEpoch:{guides:0,offt:0}};

/* WHICH READ a loaded-file slot may still be written by.
 *
 * js/io/crispor.js awaits the file, then writes what it read into S. Between
 * those two moments the reader can drop a second file, press the slot's
 * remove control, or change gene or exon - and the write still lands, because
 * nothing had told it the question had moved on. Three real outcomes, all of
 * them silent: two drops in a row commit whichever read finished LAST, which
 * on a large file followed by a small one is the file the reader replaced; a
 * remove is undone a moment after it is pressed; and a file read against one
 * exon is committed against another. Found by an outside review.
 *
 * Per slot rather than one counter for the page: dropping the Guides file and
 * then the Off-targets file is the normal way to use the step, and must not
 * cancel the first read. Passing no slot invalidates both, which is what a
 * change of gene or exon means. */
export const ioEpoch=slot=>S.ioEpoch[slot];
export const ioInvalidate=slot=>{
  if(slot) S.ioEpoch[slot]++;
  else for(const k of Object.keys(S.ioEpoch)) S.ioEpoch[k]++;
};

/* Has the off-target assessment HAPPENED, as opposed to having produced
   nothing?
 *
 * S.final is written in exactly one place - js/io/crispor.js, once a file has
 * been read and the table built - and cleared to [] everywhere else, so a
 * non-empty S.final is the fact itself rather than an inference from it.
 *
 * It lives here, beside S, because two modules need it and they already
 * import each other in one direction: js/io/scope.js reads the workbook
 * builders out of js/io/project.js, so project.js cannot import from scope.js
 * without closing a cycle that tools/audit.js refuses.
 *
 * Why it exists at all: both of them fell back to "the first guide that
 * passes the gates computable without a genome" whenever nothing was ranked,
 * which conflates two states calling for opposite answers - CRISPOR has not
 * been run yet, and CRISPOR ran and rejected every candidate. In the second,
 * the fallback offered for ordering, and printed under "TO ORDER" in the
 * Summary sheet, a guide the assessment had just thrown out. Found by an
 * outside review. */
export const assessed=()=>((S.final||[]).length>0);

/* WHAT THE READER ANSWERED to the specificity gate, and WHICH OLIGOS they
   answered about.

   The gate (js/ui/gate.js) has always had three answers, and "skip" is a real
   one: it carries on, by design, so that the button is not a second Validate.
   But the answer was read once, in js/app.js, to decide whether to keep
   asking - and then thrown away. So two workbooks could be identical while one
   reader had run In-Silico PCR and confirmed a single product and the other
   had pressed skip. The file is what survives the session; of the two facts it
   carried the ordering sequences and not whether anybody had checked them.
   Raised by an outside review of the architecture.

   The answer is stored WITH a signature of the oligos it was given about, and
   read back only if the signature still matches. A confirmation is about
   specific sequences, not about a tab: redesign the pair - a different
   concentration, a widened window, another guide - and the old "ok" lapses by
   itself rather than being inherited by oligos nobody looked at. That is the
   same reason S.prefill records what it wrote (js/ui/handoff.js): state that
   describes other state has to say which state it described.

   It lives beside assessed() for the same reason assessed() does: io/project.js
   and ui/gate.js both need it, and neither can import the other without
   closing a cycle tools/audit.js refuses. */
const oligoSig=kind=>{
  const D=kind==="sanger"?S.primers:kind==="qpcr"?S.qpcr:null;
  if(!D) return null;
  /* Under a hydrolysis probe the site designs no oligos at all, so there is
     nothing for a specificity check to be about - and gate.js does not ask.
     That is not an unanswered check, and must not be reported as one. */
  if(kind==="qpcr"&&D.chem==="probe") return "probe";
  const picked=D.picked||[];
  if(!picked.length) return null;
  return picked.map(p=>(p.F&&p.F.seq||"")+"/"+(p.R&&p.R.seq||"")).join(",");
};

export function noteCheck(kind,answer){
  const sig=oligoSig(kind);
  if(!sig) return;
  (S.checked||(S.checked={}))[kind]={answer,sig};
}

/* "ok" - the reader said they checked these very oligos.
   "skip" - they were asked about them and declined.
   "probe" - a catalogue assay: no oligos of ours, nothing to check.
   null - never asked, or asked about oligos that have since been redesigned. */
export function checkStatus(kind){
  const sig=oligoSig(kind);
  if(!sig) return null;
  if(sig==="probe") return "probe";
  const rec=(S.checked||{})[kind];
  return rec&&rec.sig===sig?rec.answer:null;
}
