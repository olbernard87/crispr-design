/* primerNM: the primer concentration the reader chose, or null for the
   default in js/bio/primers.js - same rule as exonMin, one place for the
   default and a null that means "untouched" rather than a copy of it.
   exonMin: the CFD floor the reader chose for exonic off-targets, or null for
   "the default". Null rather than the number, so the default has exactly one
   home - EXON_CFD_MIN in js/bio/crispor-rows.js - and cannot drift from it. */
export const S={lang:"fr",cfg:null,busy:false,tx:[],src:null,srcAsked:null,ref:null,exons:[],exon:null,seq:null,seqStart:0,guides:[],final:[],exonMin:null,primerNM:null,fetched:null};
