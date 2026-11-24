/* Reading a CRISPOR export, without knowing who is asking.

   This logic lived inside js/io/crispor.js, wrapped around the Design flow:
   it started from S.guides, scored the pool, redrew the final table and moved
   the stepper. None of that is wrong there, and none of it is reusable by the
   guide-check tab, which describes ONE pasted guide and ranks nothing.

   So the reading moves down here and the orchestration stays up there, the
   way js/bio/gdna.js holds the gDNA decision for two tabs. It is also what
   keeps the module graph acyclic: js/tabs/guide.js already imports
   js/io/export.js, so an io/ module reaching back into the guide tab would
   close a cycle. js/bio/ reaches nobody.

   Nothing here touches the DOM or S, and nothing here writes a sentence: a
   caller gets facts and phrases them in its own words, because the same fact
   reads differently to a batch being ranked and to a single guide being
   checked. */
import {RC} from "./seq.js";
import {NUC, pamCovers} from "./nucleases.js";

/* CRISPOR writes the guide WITH its PAM in one column, and WHICH SIDE the PAM
   sits on is the enzyme's business, not a constant. Its own writer says so:

     def concatGuideAndPam(guideSeq, pamSeq, pamPlusSeq=""):
         " return guide+pam or pam+guide, depending on pamIsFirst "

   and pamIsFirst is True for Cpf1 - `elif pamIsCpf1(pam): GUIDELEN = 23;
   pamIsFirst = True`. Every reader here used to take the first 20 characters,
   which is the right answer for exactly one family: SpCas9 and its relatives,
   20 nt with the PAM in 3'. SaCas9 survived by luck - 21 nt with the PAM
   still in 3', so the first 20 characters are the first 20 of the spacer on
   both sides of the comparison and they match each other. Cas12a did not: its
   file carries TTTV + 23 nt, so the first 20 characters are the PAM plus 16
   nt of spacer, which equals no guide the site ever generated. The site
   offered the nuclease, told the reader to run CRISPOR with "23bp-TTTV", and
   then rejected the file it had asked for with "the table contains none of
   the guides selected here" - blaming the reader for its own arithmetic.
   js/tabs/primers.js and js/tabs/qpcr.js already carry a note about the same
   slice(0,20) cutting a Cas12a guide; this is the same defect in the reader.

   Measured in Chrome against a file written each way: PAM-first matched 0 of
   1, spacer-first and spacer+PAM matched 1 of 1. */
/* The inverse: a protospacer written the way CRISPOR writes it, which is the
   way a reader must paste it back in.

   js/tabs/guide.js built this as `spacer+pam` for every nuclease. That is
   right for six of the seven and wrong for Cas12a, whose PAM sits in 5' -
   `side:5` in nucleases.js, which THIS file already honours two lines below,
   and which the same guide.js honours when it EXTRACTS the PAM. So the tab
   read the genome correctly and then told the reader to paste a 27-mer with
   the motif on the wrong end, which is not the site they designed.

   CRISPOR's own writer says the same thing:
       def concatGuideAndPam(guideSeq, pamSeq, pamPlusSeq=""):
           " return guide+pam or pam+guide, depending on pamIsFirst "
   with pamIsFirst true for Cpf1.

   The rule already existed in tools/e2e-nucleases.mjs, which writes fixture
   files CRISPOR-style and had it right - so the harness knew what production
   did not, and no assertion compared the two. It now calls this function, so
   there is one rule rather than a correct copy and an incorrect one. Found
   by an outside review. */
export const targetWithPam=(spacer,pam,nucKey)=>
  NUC(nucKey).side===5 ? String(pam||"")+String(spacer||"")
                       : String(spacer||"")+String(pam||"");

export const spacerFromTarget=(seq,nucKey)=>{
  const n=NUC(nucKey);
  const s=String(seq||"").toUpperCase().replace(/[^ACGT]/g,"");
  if(s.length<n.spacer) return "";
  return n.side===5 ? s.slice(s.length-n.spacer) : s.slice(0,n.spacer);
};

/* Our own workbook, pasted back in by mistake. Reported with
   HMMR_guides_hg38.xlsx loaded and the ranking answering "no column
   recognised" - true, and useless, because the real answer is "this is one of
   OUR files". Matched on the header io/export.js writes and on the provenance
   string in its last column, in both languages. The spacer length belongs to
   the nuclease, so matching a literal 20 stopped recognising our own export
   the moment the header started telling the truth. */
export function ownExport(text,site){
  const t=String(text||"").slice(0,8000);
  /* The address is PASSED IN, not written here. js/bio/ imports nothing
     above itself, so this file cannot read the constant - and the literal
     that used to sit in the regex was invisible to the suite's "the address
     is written once" scan, because the escaped dot means the file does not
     contain the domain as text. So the one copy the scan exists to prevent
     was the one copy it could not see, and the day the domain changed this
     guard would have stopped working in silence: the user would get "no
     column recognised" instead of "this is one of your own files". Found
     while reviewing the exports. */
  if(site&&t.indexOf(site)>=0) return true;
  return /\bScore S\b/.test(t)&&/Spacer \d+ nt (À COMMANDER|TO ORDER)/i.test(t);
}

/* CRISPOR's OTHER file, handed to the slot that wants the first one.

   Both exports name a column after the guide, so guideRows() recognised the
   Off-targets file as a table of guides: it reads `guideSeq`, and then its
   loose "cfd" and "mit" column search matched cfdOfftargetScore and
   mitOfftargetScore - the score of ONE predicted site - where it meant to
   read cfdSpecScore and mitSpecScore, the specificity of the guide. The two
   are unrelated quantities on the same 0-1 and 0-100 scales. Measured on a
   real export: the guide whose specificity is 95 and which the ranking
   puts first was declared "unusable as it stands, CFD score 0.034272532,
   below the floor" - the raw unrounded float being the tell that no sentence
   had ever been written for this path. Nothing was said; the verdict simply
   changed.

   The signature is the Off-targets header itself, the same one
   offtargetRows() keys on: a guide column beside a per-site mismatch count,
   which the Guides export has no reason to carry. Cheap, and it cannot
   misfire on the file it is protecting. */
export function offtargetExport(text){
  return String(text||"").split(/\r?\n/)
    .some(l=>/guideseq/i.test(l)&&/mismatchcount/i.test(l)&&!/cfdspec/i.test(l));
}

/* And the mirror, for the slot that wants the Off-targets file. The Design
   tab already refused a Guides export there; the guide-check tab accepted it
   in silence. */
export function guidesExport(text){
  return String(text||"").split(/\r?\n/)
    .some(l=>/targetseq|cfdspec|mitspec/i.test(l)&&!/mismatchcount/i.test(l));
}

/** The `# Genome`, `# Position`, `# Name`, `# PAM` lines CRISPOR writes. */
export function readMeta(lines){
  const meta={};
  lines.forEach(l=>{
    /* A colon counts as a separator. The class here was [\t ,;] only, so
       "# Genome: hg38" parsed as nothing at all - and a header this reader
       does not recognise is not an error anywhere downstream, it is simply
       absent: metaMismatch returns null for a missing field, which reads as
       "nothing to object to". Every genome, locus and PAM guard would have
       been silently off for a file written that way. Which separator CRISPOR
       actually emits could not be confirmed from this machine, so the reader
       accepts both rather than betting on one. */
    const m=/^#\s*(Genome|Position|Name|PAM)\b\s*[:\t ,;]\s*(.+)$/i.exec(l);
    if(!m) return;
    const key=m[1].toLowerCase();
    let val=m[2].trim();
    /* A position carries grouped digits - chr1:1,001-4,400 - and cutting the
       value at the first comma left "chr1:1", which the interval regex below
       cannot match. An unmatched position is not an error: metaMismatch skips
       the locus comparison when it cannot read one, so a file describing
       another chromosome was accepted in silence. Only a tab or a semicolon
       ends the value here, and the grouping commas are removed rather than
       obeyed; a trailing CSV field is harmless, because the interval is read
       from the start of the value and not anchored at its end.
       Found by an outside review. */
    if(key==="position"){
      val=val.replace(/[\t;].*$/,"").replace(/(\d),(?=\d{3}\b)/g,"$1").trim();
    }else{
      val=val.replace(/[\t,;].*$/,"");
    }
    meta[key]=val;
  });
  return meta;
}

/* Does this file describe the thing the caller is looking at? Returns a
   REASON, not a sentence: {kind:"genome"|"locus", got, want}. The Design flow
   compares against the exon window it fetched; the guide-check tab compares
   against the locus it placed the pasted spacer in. Same question, different
   expectations, so the expectation is passed in.
   Overlap, not equality: UCSC is 0-based and CRISPOR prints 1-based, so an
   exact comparison rejects a perfectly valid file by one base. */
export function metaMismatch(meta,want){
  if(!meta||!want) return null;
  if(meta.genome && want.species &&
     meta.genome.toLowerCase()!==String(want.species).toLowerCase())
    return {kind:"genome",got:meta.genome,want:want.species};
  const mp=/^(chr[\w.]+):([\d,]+)[-–]([\d,]+)/.exec(meta.position||"");
  /* Number.isFinite throughout: isFinite(null) is true and null then behaves
     as 0, so a caller passing a window it had not worked out yet would have
     this compare against position zero and report an overlap, or its
     absence, about a locus nobody named. */
  if(mp&&want.chrom!=null&&Number.isFinite(want.from)&&Number.isFinite(want.to)){
    const c=mp[1], a=+mp[2].replace(/,/g,""), b=+mp[3].replace(/,/g,"");
    if(!((c===want.chrom)&&(Math.min(b,want.to)-Math.max(a,want.from)>0)))
      return {kind:"locus",got:{chrom:c,from:a,to:b},
                            want:{chrom:want.chrom,from:want.from,to:want.to}};
  }
  /* The PAM the search was run under. readMeta has always collected it and
     nothing read it, so a file computed for NGG was accepted as the
     specificity of an SpG design, whose PAM is NGN - the on-target matches
     either way, because an NGG site is also an NGN site, so no sequence
     check can catch it, and three quarters of the off-target space was never
     searched. Found by an outside review.
     Containment rather than equality: a file computed under a WIDER PAM
     searched everything the configured one would have, and more. */
  if(meta.pam && want.pam && !pamCovers(meta.pam,want.pam))
    return {kind:"pam",got:meta.pam,want:want.pam};
  return null;
}

/* The delimiter has to be sniffed from the HEADER, and the header is not
   necessarily the first line: CRISPOR writes "# Genome: hg38" and its
   companions above it. A comment line carries neither tab nor comma, so the
   sniff fell through to its tab default, and recordsOf then took the branch
   that splits on every newline without regard for quotes. A quoted field
   containing a line break was cut in two and the columns after it came back
   empty: a guide score blanked, an off-target record vanished. The same file
   parsed correctly with the comment line removed, which is why the defect
   survived a parser that had already been fixed for quoted newlines.
   Plain newlines are enough to LOCATE the header, because metadata lines are
   comments and a comment cannot be quoted: no quoted newline can precede the
   header. Found by an outside review. */
export const headerLine=text=>
  String(text==null?"":text).split(/\r?\n/).find(l=>l.trim()&&!/^\s*#/.test(l))||"";

/* The file picker advertises .csv and this module only ever split on tabs,
   so a comma-delimited export was accepted, announced as loaded, and then
   produced no usable rows: the headers were recognised - they are one cell
   each when nothing splits - and every data line came back as a single
   field. The reader saw "loaded" and an empty ranking. Found by an outside
   review.
   The delimiter is sniffed from the HEADER line rather than from the data,
   because CRISPOR's own position cells carry commas ("chr1:1,001-4,400") and
   splitting a TSV on those would cut rows apart. A header has names in it,
   not numbers. Quoted cells are honoured, including the doubled quote that
   escapes one, because a quoted field is the only way a CSV can carry a
   comma of its own. */
export function sniffDelim(header){
  const h=String(header||"");
  if(h.includes("\t")) return "\t";
  /* ONE comma is enough once there is no tab. The bar was two, which read a
     two-column CSV - "guideId,targetSeq" - as tab-delimited, so it produced
     a single cell per line and no rows at all, while the same table as TSV
     produced its row. Two columns is the smallest table this parser is ever
     handed, and it was the one shape the sniff could not see. Found by an
     outside review. */
  return h.includes(",") ? "," : "\t";
}

/* Records, not lines. RFC 4180 section 2 allows a newline inside a quoted
   field, and both parsers here split on newlines before looking at quotes -
   so a quoted annotation containing a line break ended the record early and
   the columns after it came back empty: an identifier survived and its score
   became null. Splitting the text into records first, with the quote state
   carried across line endings, is the only order that can read one.
   Tab-delimited text has no quoting convention to honour, so it is split the
   way it always was. */
export function recordsOf(text,delim){
  const t=String(text==null?"":text);
  if(delim!==",") return t.split(/\r?\n/);
  const out=[]; let cur="", q=false;
  for(let i=0;i<t.length;i++){
    const c=t[i];
    if(q){
      if(c==='"'){ if(t[i+1]==='"'){ cur+='""'; i++; } else { q=false; cur+=c; } }
      else cur+=c;
    }
    else if(c==='"'){ q=true; cur+=c; }
    else if(c==="\r"&&t[i+1]==="\n"){ out.push(cur); cur=""; i++; }
    else if(c==="\n"||c==="\r"){ out.push(cur); cur=""; }
    else cur+=c;
  }
  out.push(cur);
  return out;
}
export function cellsOf(line,delim){
  const l=String(line==null?"":line);
  if(delim!==",") return l.split(/\t|(?:\s{2,})/).map(x=>x.trim());
  const out=[]; let cur="", q=false;
  for(let i=0;i<l.length;i++){
    const c=l[i];
    if(q){
      if(c==='"'){ if(l[i+1]==='"'){ cur+='"'; i++; } else q=false; }
      else cur+=c;
    }
    else if(c==='"') q=true;
    else if(c===","){ out.push(cur.trim()); cur=""; }
    else cur+=c;
  }
  out.push(cur.trim());
  return out;
}

/** The Guides file, as a table keyed by the 20 nt spacer. Null if no column
 *  carrying a sequence was recognised. */
export function guideRows(raw,nucKey){
  /* Sniffed from the header, before records are cut, because cutting them
     needs the delimiter and sniffing it needs only that one line. */
  const d0=sniffDelim(headerLine(raw));
  const lines=recordsOf(raw,d0).filter(l=>l.trim());
  if(!lines.length) return null;
  let hdrIdx=lines.findIndex(l=>/targetseq|guideseq|guideid/i.test(l));
  if(hdrIdx<0) hdrIdx=0;
  const delim=sniffDelim(lines[hdrIdx]);
  const split=l=>cellsOf(l,delim);
  const hdr=split(lines[hdrIdx]).map(h=>h.toLowerCase());
  /* A header naming an OFF-TARGET is never the answer to "where is the
     guide's score": cfdOfftargetScore contains "cfd" and mitOfftargetScore
     contains "mit", so the loose search below matched them both. The caller
     refuses that file outright now, and this is the second lock: a column
     about one predicted site cannot be read as a property of the guide,
     whatever file it arrives in. */
  const find=(...pats)=>hdr.findIndex(h=>!/offtargetscore/.test(h)&&pats.some(p=>h.includes(p)));
  const iSeq=find("targetseq","guideseq","sequence");
  if(iSeq<0) return null;
  const iCfd=find("cfdspec","cfd spec","cfd");
  const iMit=find("mitspec","mit spec","mit");
  /* rs2 means Doench 2016 / Rule Set 2, the model the score weights were
     fitted against. CRISPOR can export several efficiency columns at once -
     Doench '14 beside Doench '16, Rule Set 3, Azimuth in-vitro, DeepHF - and
     this took the FIRST header containing "doench", so a file listing '14
     before '16 handed a 2014 score to a weight meant for 2016. Reversing the
     two columns reversed the number, which is the shape of a defect nobody
     sees: both values are plausible.
     So: an explicitly-2016 column wins; otherwise a generic Doench or
     Azimuth column is accepted; a column that names ANOTHER model is never
     read as rs2, and if that is all the file has, rs2 stays unknown. The
     score treats a missing term as missing, which is the honest answer. */
  const OTHER_MODEL=/('14|\b2014\b|rule ?set ?3|ruleset3|\brs3\b|in.?vitro|deephf|lindel|wu.?crispr)/;
  const RS2_NAMED=/('16|\b2016\b|rule ?set ?2|ruleset2|azimuth)/;
  const findModel=()=>{
    const usable=hdr.map((h,i)=>({h,i}))
      .filter(x=>!/offtargetscore/.test(x.h)&&!OTHER_MODEL.test(x.h));
    const named=usable.find(x=>RS2_NAMED.test(x.h));
    if(named) return named.i;
    const generic=usable.find(x=>/doench|rule set|azimuth/.test(x.h));
    return generic?generic.i:-1;
  };
  const iDoe=findModel();
  const iOof=find("out-of-frame","outofframe","out of frame");
  const iOff=find("offtargetcount","off-target count","mismatch");
  const map=new Map();
  for(let i=hdrIdx+1;i<lines.length;i++){
    const c=split(lines[i]);
    if(c.length<2) continue;
    const s=spacerFromTarget(c[iSeq],nucKey);
    if(!s) continue;
    const num=j=>{if(j<0||c[j]==null)return null;
      const v=parseFloat(String(c[j]).replace(",","."));return isFinite(v)?v:null;};
    /* CRISPOR's results page shows a per-mismatch breakdown ("0 - 0 - 1 - 12");
       its downloadable TSV gives offtargetCount as a single total. Three or
       more numbers means a real breakdown; one number is only a total and must
       never be read as "n off-targets at 0 mismatches". */
    const nums=((iOff>=0?String(c[iOff]||""):"").match(/\d+/g)||[]).map(Number);
    map.set(s,{cfd:num(iCfd),mit:num(iMit),rs2:num(iDoe),oof:num(iOof),
               mm:nums.length>=3?nums.slice(0,4):null,
               offTotal:nums.length===1?nums[0]:null});
  }
  /* An empty map, not null, when the HEADER was understood and the rows were
     not: the two are different answers and io/crispor.js has always had a
     sentence for each - "no column recognised" and "headers recognised, but
     no usable guide rows". Collapsing both into null made the second one
     unreachable, so a file holding nothing but its header was blamed on its
     columns, which were the one part of it that was right. */
  return map;
}

/* Below this CFD a predicted off-target is not worth reporting as one.
   Haeussler et al. 2016 (Genome Biol 17:148), the independent evaluation of
   625 experimentally validated off-targets behind CRISPOR itself, measured
   this exact operating point: "adding a minimal CFD off-target score of 0.023
   decreases false positives by 57 % while reducing true positives by only
   2 %. At this cutoff, no off-targets with a modification frequency >1 % are
   missed." The same analysis puts CFD ahead of MIT, CCTop and CROP-IT at
   telling validated sites from false positives (AUC 0.91 against 0.87).
   Without this floor a site the model scores at 0.000 - predicted not to cut
   at all - demoted a guide exactly as hard as one scored at 0.550. */
export const EXON_CFD_MIN=0.023;

/* The floor is a CHOICE, and the three defensible ones are named here rather
   than left to a free dial. A dial invites 0.4 "to be safe", which is not
   safer but quieter: it hides sites the evaluation above says are real. Each
   value below is somebody's published operating point.
     0.023  the measured one, and the default (Haeussler 2016, above);
     0.1    CRISPOR's own per-site floor when it computes a specificity score,
            roughly four times stricter - fewer names, each worth chasing;
     0      no floor at all, which is what you want when inspecting a locus
            rather than deciding between guides.
   Ordered strictest-reported-last on purpose: 0 is not the safe end. */
export const EXON_FLOORS=[0.023,0.1,0];

/** The Off-targets file, aggregated per spacer. Only this file carries the
 *  per-mismatch breakdown and the exonic hits. */
export function offtargetRows(text,nucKey){
  const d1=sniffDelim(headerLine(text));
  const lines=recordsOf(text,d1);
  const hi=lines.findIndex(l=>/guideseq/i.test(l)&&/mismatchcount/i.test(l));
  if(hi<0) return null;
  const dl=sniffDelim(lines[hi]);
  const h=cellsOf(lines[hi],dl).map(s=>s.trim().toLowerCase());
  const iG=h.indexOf("guideseq"), iM=h.indexOf("mismatchcount"), iL=h.indexOf("locusdesc");
  /* The CFD of each exonic hit, not only its gene. Two sites in a paralogue's
     coding sequence, one at CFD 0.00 and one at 0.55, are different facts,
     and a list of names alone presents them as the same. Measured on a real
     export: one guide's hit scores 0.000 while another's scores 0.550, and on
     screen they looked identical. */
  const iC=h.indexOf("cfdofftargetscore");
  if(iG<0||iM<0) return null;
  const agg={};
  for(let i=hi+1;i<lines.length;i++){
    const c=cellsOf(lines[i],dl);
    if(c.length<3) continue;
    const seq=spacerFromTarget(c[iG],nucKey);
    if(!seq) continue;
    const mm=parseInt(c[iM],10);
    if(!isFinite(mm)) continue;
    const key=seq;
    const a=agg[key]||(agg[key]={counts:[0,0,0,0,0],exonAll:[],total:0});
    if(mm<=4) a.counts[mm]++;
    a.total++;
    /* Keep the GENE an exonic off-target lands in, not just the count. For a
       paralogous family the hits concentrate in the paralogue's coding
       sequence precisely because of conservation, so "2 exonic sites" and
       "exonic in KRT5" are different pieces of information: one is a number,
       the other tells you the experiment may co-edit the gene you are
       comparing against. CRISPOR carries it in locusDesc and it was discarded.

       Collected at EVERY mismatch distance, not only three. Measured on
       real export files: in one PTEN export, 196 of the 230 exonic sites
       are at four mismatches, and the single worst site in the whole file -
       IKZF2 at CFD 0.670 - sits on a guide with no three-mismatch exonic site
       at all, so the three-mismatch rule called it clean. In the HMMR export
       every one of the 21 exonic sites is at four mismatches, worst 0.351,
       and the guide was likewise reported as carrying no exonic risk. Fu et
       al. 2013 (Nat Biotechnol 31:822) measured sites at up to five
       mismatches cut at frequencies comparable to the intended target: the
       distance is a proxy, the CFD is the measurement.

       Raw: with the distance, with the CFD, floor NOT applied. The floor used
       to be applied right here, which made it unchangeable without re-reading
       the file - and by the time anyone asks, the text is gone. exonView()
       below applies it. */
    if(iL>=0){
      const d=String(c[iL]||"").trim();
      if(/^exon/i.test(d)){
        /* The same comma normalisation guideRows does. Without it a file
           exported under a French locale gave parseFloat("0,55") === 0, the
           default floor then dropped the site, and a real exonic off-target
           left no trace at all - the silent direction of the two. */
        const cfd=iC>=0?parseFloat(String(c[iC]).replace(",",".")):NaN;
        const g=d.replace(/^exon[:\s]*/i,"").split(/[\s,;(]/)[0].trim();
        a.exonAll.push({g:(g&&!/^\d+$/.test(g))?g:null,
                        cfd:isFinite(cfd)?cfd:null, mm});
      }
    }
  }
  return Object.keys(agg).length?agg:null;
}

/* What one aggregate entry looks like UNDER a given floor: the count of
   exonic sites that clear it, the genes they fall in with the worst CFD each,
   and the worst of all. Pure, so the same entry can be re-read at another
   floor without the file - which is the whole reason the floor moved out of
   the loop above.
   min null means "the default", so no caller has to know the number.
   A site the file gave no CFD for is always kept: silence is not evidence of
   absence, and a floor must not delete what it cannot judge.
   Genes are deduped keeping the WORST score, because the question a reader
   asks is whether this guide can cut that coding sequence at all; the
   mismatch distance travels with the score it belongs to. */
export function exonView(a,min){
  const lim=(min==null||!isFinite(min))?EXON_CFD_MIN:min;
  const hits=[]; let n=0;
  const all=(a&&a.exonAll)||[];
  for(const s of all){
    if(s.cfd!=null&&s.cfd<lim) continue;
    n++;
    if(!s.g) continue;
    const seen=hits.find(x=>x.g===s.g);
    if(seen){ if(s.cfd!=null&&(seen.cfd==null||s.cfd>seen.cfd)){ seen.cfd=s.cfd; seen.mm=s.mm; } }
    else hits.push({g:s.g,cfd:s.cfd,mm:s.mm});
  }
  /* One list, one order, so the chip and the tooltip cannot disagree about
     which hit matters most. */
  hits.sort((x,y)=>(y.cfd==null?-1:y.cfd)-(x.cfd==null?-1:x.cfd));
  /* The worst of ALL retained sites, which is what the word promises. It
     used to be hits[0].cfd, and `hits` holds only the sites whose gene name
     could be read - so a scored site in coding sequence the file did not
     name was counted in exonN and then left out of the worst. A 0.90 beside
     an unnamed gene reported 0.10 as the worst. The parser keeps those sites
     deliberately: an unreadable gene name is not evidence of a harmless
     site. */
  let worst=null;
  for(const s of all){
    if(s.cfd==null||s.cfd<lim) continue;
    if(worst==null||s.cfd>worst) worst=s.cfd;
  }
  return {exonN:n,exonHits:hits,exonGenes:hits.map(x=>x.g),exonWorst:worst};
}

/* A guide is found by its SEQUENCE, on either strand: CRISPOR reports the
   protospacer as read on the strand it found, which is the reverse complement
   of what a user pasted half the time. This is what lets one pasted spacer be
   looked up in a file built for a whole exon. */
export const lookupRow=(map,spacer,nucKey)=>{
  if(!map||!spacer) return null;
  /* The caller hands a bare spacer, so there is no PAM to strip - but it may
     be longer than the enzyme's spacer if a PAM came with it, and taking the
     first 20 of a 23 nt Cas12a guide was how the pasted side went wrong too. */
  const s=spacerFromTarget(spacer,nucKey)
        ||String(spacer).toUpperCase().replace(/[^ACGT]/g,"");
  const get=k=>(map instanceof Map)?map.get(k):map[k];
  return get(s)||get(RC(s))||null;
};
