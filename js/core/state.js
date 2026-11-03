/* primerNM: the primer concentration the reader chose, or null for the
   default in js/bio/primers.js - same rule as exonMin, one place for the
   default and a null that means "untouched" rather than a copy of it.
   exonMin: the CFD floor the reader chose for exonic off-targets, or null for
   "the default". Null rather than the number, so the default has exactly one
   home - EXON_CFD_MIN in js/bio/crispor-rows.js - and cannot drift from it. */
export const S={lang:"fr",cfg:null,busy:false,tx:[],src:null,srcAsked:null,ref:null,exons:[],exon:null,seq:null,seqStart:0,guides:[],final:[],exonMin:null,primerNM:null,fetched:null};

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
