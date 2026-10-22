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

/* Our own workbook, pasted back in by mistake. Reported with
   HMMR_guides_hg38.xlsx loaded and the ranking answering "no column
   recognised" - true, and useless, because the real answer is "this is one of
   OUR files". Matched on the header io/export.js writes and on the provenance
   string in its last column, in both languages. The spacer length belongs to
   the nuclease, so matching a literal 20 stopped recognising our own export
   the moment the header started telling the truth. */
export function ownExport(text){
  const t=String(text||"").slice(0,8000);
  if(/crispr-design\.fr/i.test(t)) return true;
  return /\bScore S\b/.test(t)&&/Spacer \d+ nt (À COMMANDER|TO ORDER)/i.test(t);
}

/** The `# Genome`, `# Position`, `# Name`, `# PAM` lines CRISPOR writes. */
export function readMeta(lines){
  const meta={};
  lines.forEach(l=>{
    const m=/^#\s*(Genome|Position|Name|PAM)\b[\t ,;]+(.+)$/i.exec(l);
    if(m) meta[m[1].toLowerCase()]=m[2].trim().replace(/[\t,;].*$/,"");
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
  if(mp&&want.chrom!=null&&isFinite(want.from)&&isFinite(want.to)){
    const c=mp[1], a=+mp[2].replace(/,/g,""), b=+mp[3].replace(/,/g,"");
    if(!((c===want.chrom)&&(Math.min(b,want.to)-Math.max(a,want.from)>0)))
      return {kind:"locus",got:{chrom:c,from:a,to:b},
                            want:{chrom:want.chrom,from:want.from,to:want.to}};
  }
  return null;
}

/** The Guides file, as a table keyed by the 20 nt spacer. Null if no column
 *  carrying a sequence was recognised. */
export function guideRows(raw){
  const lines=String(raw||"").split(/\r?\n/).filter(l=>l.trim());
  if(!lines.length) return null;
  let hdrIdx=lines.findIndex(l=>/targetseq|guideseq|guideid/i.test(l));
  if(hdrIdx<0) hdrIdx=0;
  const split=l=>l.split(/\t|(?:\s{2,})/).map(x=>x.trim());
  const hdr=split(lines[hdrIdx]).map(h=>h.toLowerCase());
  const find=(...pats)=>hdr.findIndex(h=>pats.some(p=>h.includes(p)));
  const iSeq=find("targetseq","guideseq","sequence");
  if(iSeq<0) return null;
  const iCfd=find("cfdspec","cfd spec","cfd");
  const iMit=find("mitspec","mit spec","mit");
  const iDoe=find("doench","rule set","azimuth","deephf");
  const iOof=find("out-of-frame","outofframe","out of frame");
  const iOff=find("offtargetcount","off-target count","mismatch");
  const map=new Map();
  for(let i=hdrIdx+1;i<lines.length;i++){
    const c=split(lines[i]);
    if(c.length<2) continue;
    let s=(c[iSeq]||"").toUpperCase().replace(/[^ACGT]/g,"");
    if(s.length>20) s=s.slice(0,20);
    if(s.length!==20) continue;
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
  return map.size?map:null;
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

/** The Off-targets file, aggregated per spacer. Only this file carries the
 *  per-mismatch breakdown and the exonic hits. */
export function offtargetRows(text){
  const lines=String(text||"").split(/\r?\n/);
  const hi=lines.findIndex(l=>/guideseq/i.test(l)&&/mismatchcount/i.test(l));
  if(hi<0) return null;
  const h=lines[hi].split("\t").map(s=>s.trim().toLowerCase());
  const iG=h.indexOf("guideseq"), iM=h.indexOf("mismatchcount"), iL=h.indexOf("locusdesc");
  /* The CFD of each exonic hit, not only its gene. A 3-mismatch site in a
     paralogue's coding sequence at CFD 0.00 and one at 0.55 are different
     facts, and a list of names alone presents them as the same. Measured on
     MAPK15: guide 2's MAPK13 hit scores 0.000 while guide 3's CDKL3 scores
     0.550, and on screen they looked identical. */
  const iC=h.indexOf("cfdofftargetscore");
  if(iG<0||iM<0) return null;
  const agg={};
  for(let i=hi+1;i<lines.length;i++){
    const c=lines[i].split("\t");
    if(c.length<3) continue;
    const seq=String(c[iG]||"").toUpperCase().replace(/[^ACGT]/g,"");
    if(seq.length<20) continue;
    const mm=parseInt(c[iM],10);
    if(!isFinite(mm)) continue;
    const key=seq.slice(0,20);
    const a=agg[key]||(agg[key]={counts:[0,0,0,0,0],exon3:0,exon3Genes:[],exon3Hits:[],total:0});
    if(mm<=4) a.counts[mm]++;
    a.total++;
    /* Keep the GENE an exonic off-target lands in, not just the count. For a
       paralogous family the 3-mismatch hits concentrate in the paralogue's
       coding sequence precisely because of conservation, so "2 exonic 3MM" and
       "3MM exonic in KRT5" are different pieces of information: one is a
       number, the other tells you the experiment may co-edit the gene you are
       comparing against. CRISPOR carries it in locusDesc and it was discarded. */
    if(mm===3 && iL>=0){
      const d=String(c[iL]||"").trim();
      if(/^exon/i.test(d)){
        const cfd=iC>=0?parseFloat(c[iC]):NaN;
        /* A site below the floor is not counted and not named: it is noise the
           evaluation above says to discard, and counting it demoted guides for
           sites predicted not to cut. When the file carries no CFD column at
           all the site is kept, because silence is not evidence of absence. */
        if(isFinite(cfd)&&cfd<EXON_CFD_MIN) continue;
        a.exon3++;
        const g=d.replace(/^exon[:\s]*/i,"").split(/[\s,;(]/)[0].trim();
        if(g&&!/^\d+$/.test(g)){
          const seen=a.exon3Hits.find(x=>x.g===g);
          /* Keep the WORST score for a gene hit more than once: the question is
             whether this guide can cut that coding sequence at all. */
          if(seen){ if(isFinite(cfd)&&(!isFinite(seen.cfd)||cfd>seen.cfd)) seen.cfd=cfd; }
          else a.exon3Hits.push({g,cfd:isFinite(cfd)?cfd:null});
        }
      }
    }
  }
  /* Ordered by CFD, worst first, and exon3Genes derived from it rather than
     collected separately - one list, one order, so the chip and the tooltip
     cannot disagree about which hit matters most. */
  for(const k in agg){
    const a=agg[k];
    a.exon3Hits.sort((x,y)=>(y.cfd==null?-1:y.cfd)-(x.cfd==null?-1:x.cfd));
    a.exon3Genes=a.exon3Hits.map(x=>x.g);
    /* The single worst exonic site, which is what a reader actually weighs:
       one site at 0.55 is a different experiment from eight at 0.05. */
    a.exonWorst=a.exon3Hits.length?a.exon3Hits[0].cfd:null;
  }
  return Object.keys(agg).length?agg:null;
}

/* A guide is found by its SEQUENCE, on either strand: CRISPOR reports the
   protospacer as read on the strand it found, which is the reverse complement
   of what a user pasted half the time. This is what lets one pasted spacer be
   looked up in a file built for a whole exon. */
export const lookupRow=(map,spacer)=>{
  if(!map||!spacer) return null;
  const s=String(spacer).toUpperCase().replace(/[^ACGT]/g,"").slice(0,20);
  const get=k=>(map instanceof Map)?map.get(k):map[k];
  return get(s)||get(RC(s))||null;
};
