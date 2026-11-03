export const RC=s=>s.split("").reverse().map(c=>({A:"T",T:"A",G:"C",C:"G",N:"N"}[c]||"N")).join("");

/* The same, with UCSC's soft-masking kept. RC() normalises case away - every
   character it does not know becomes "N", lower-case bases included - which
   is exactly what the repeat check needs to survive. A mask track therefore
   cannot ride through RC(); it rides through this. Only the case matters to
   repeatFrac, but complementing properly costs nothing and keeps the string a
   real sequence. */
export const RCk=s=>s.split("").reverse()
  .map(c=>({A:"T",T:"A",G:"C",C:"G",N:"N",
            a:"t",t:"a",g:"c",c:"g",n:"n"}[c]||"N")).join("");

export const GC=s=>100*((s.match(/[GC]/g)||[]).length)/s.length;

/* One sanitiser for every pasted sequence, because there were five.
 *
 * identifySite was fixed to refuse a letter it cannot place rather than
 * delete it - a 21 nt paste ending in N became a 20 nt spacer and was
 * accepted - and the fix could not bite, because four callers in three tabs
 * ran .toUpperCase().replace(/[^ACGT]/g,"") on the textarea FIRST. By the
 * time identifySite saw the value the N was gone, so the check it had just
 * grown had nothing left to refuse. The repository has paid for a rule
 * written out by hand in several places before; this one is written once.
 *
 * Whitespace, digits and 5'/3' decoration cannot be bases, so they go. U is
 * the RNA spelling of the same sequence and is read as T. Everything else
 * left standing is reported, never removed: deleting it would splice the
 * flanks together into a sequence the user never pasted, which is the one
 * outcome worse than refusing.
 *
 * Returns {seq, bad} - bad is the distinct unplaceable letters, empty when
 * the whole paste was understood. */
export function cleanSeq(raw){
  const seq=String(raw||"").toUpperCase()
    .replace(/[\s\d'\u2019\u2032\-\u2013\u2014:.,]/g,"")
    .replace(/U/g,"T");
  return {seq,bad:[...new Set(seq.match(/[^ACGT]/g)||[])]};
}

/* Bae 2014 microhomology out-of-frame score, Supplementary File 1.
 *
 * This is a faithful port, not a paraphrase, and it replaces one that was
 * wrong in two ways at once. Both were found by comparing a real guide
 * against CRISPOR rather than by reading the code.
 *
 *   - It required microhomology of at least THREE bases. The paper says two:
 *     "deletion patterns ... associated with microhomology of at least two
 *     bases". Three left one real guide with five surviving patterns, and a
 *     score computed from five patterns moved by 15 points when the window
 *     was widened - it was reporting noise.
 *
 *   - It enumerated only the maximal match for each start pair and skipped
 *     the rest, which is NOT the same set the published algorithm keeps.
 *     Measured over 2000 random 60-mers, that shortcut disagreed with the
 *     reference by up to 11 points, and by more than one point on 448 of
 *     them. The reference costs 0.27 ms per guide against the shortcut's
 *     0.02 ms, which is nothing next to being right.
 *
 * The two doctests shipped with CRISPOR's own copy are in the test suite, so
 * any future rewrite has to reproduce published numbers to pass.
 *
 * On the breakpoint: this splits the sequence at the DSB, 3 nt 5' of the PAM.
 * CRISPOR splits it at the first base OF the PAM instead - its code trims to
 * 30 nt either side of "the beginning of PAM" - so its out-of-frame figure is
 * computed 3 nt downstream of the cut and runs a few points different. For
 * this guide: 56 here, 66 there, from the same algorithm on the same
 * sequence. */
export function baeOOF(seq,cutIdx){
  const W=30;
  const a=Math.max(0,cutIdx-W), b=Math.min(seq.length,cutIdx+W);
  const s=seq.slice(a,b), left=cutIdx-a;
  if(s.length<30||left<6||left>s.length-6) return null;
  /* An ambiguous window has no repair prediction. The enumeration below
     compares substrings, so N matches N and the scoring step then gives
     those positions the same weight as a real A/T pair: baeOOF("N"x60,30)
     returned 64.91, a confident-looking figure built entirely out of
     assembly gap. The PAM scanner refuses a spacer containing N but says
     nothing about the 60 nt of flank this window reads, which is where a
     reference gap actually turns up. null is what every caller already
     handles for a window too short to score. */
  if(/[^ACGT]/.test(s)) return null;
  const r=baeSplit(s,left);
  return r?r.oof:null;
}

/** The algorithm itself, on a sequence already split at `left`. Separate so
 *  the published worked examples can be run against it unchanged. */
export function baeSplit(seq,left){
  const s=seq.toUpperCase();
  const right=s.length-left, LW=20;

  // Every repeated k-mer spanning the break, longest k first.
  const rows=[];
  for(let k=left-1;k>=2;k--)
    for(let j=left;j<=left+right-k;j++)
      for(let i=0;i<=left-k;i++)
        if(s.slice(i,i+k)===s.slice(j,j+k)) rows.push([s.slice(i,i+k),i,i+k,j,j+k,j-i]);
  if(!rows.length) return null;

  /* A shorter repeat sitting inside a longer one at the same offsets is the
     same deletion counted twice; the longer came first, so it wins. */
  let in3=0,notIn3=0;
  for(let x=0;x<rows.length;x++){
    const [mh,ls,le,rs,re,del]=rows[x];
    let nested=false;
    for(let y=0;y<x;y++){
      const [,lsr,ler,rsr,rer]=rows[y];
      if(ls>=lsr&&le<=ler&&rs>=rsr&&re<=rer&&(ls-lsr)===(rs-rsr)&&(le-ler)===(re-rer)){nested=true;break;}
    }
    if(nested) continue;
    const lf=Math.round(1000/Math.exp(del/LW))/1000;   // the paper rounds to 3 dp
    const gc=(mh.match(/[GC]/g)||[]).length;
    const sc=100*lf*((mh.length-gc)+2*gc);
    if(del%3===0) in3+=sc; else notIn3+=sc;
  }
  const tot=in3+notIn3;
  return tot>0 ? {mh:tot, oof:100*notIn3/tot} : null;
}
