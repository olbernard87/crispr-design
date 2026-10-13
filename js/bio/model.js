export function bestExon(rows){
  return rows.filter(e=>e.score>0).sort((a,b)=>b.score-a.score||b.cl-a.cl)[0]||null;
}

function parseExons(t){
  const ss=String(t.exonStarts).split(",").filter(x=>x!=="").map(Number);
  const ee=String(t.exonEnds).split(",").filter(x=>x!=="").map(Number);
  return ss.map((s,i)=>({start:s,end:ee[i]}));
}

function codingLen(ex,cdsStart,cdsEnd){
  const a=Math.max(ex.start,cdsStart), b=Math.min(ex.end,cdsEnd);
  return Math.max(0,b-a);
}

function posTerm(p){
  if(p>=0.15&&p<=0.55) return 1;
  if(p>=0.10&&p<0.15) return 0.6;
  if(p>0.55&&p<=0.68) return 0.6;
  if(p>=0.05&&p<0.10) return 0.25;
  return 0;
}

export function buildExonModel(tx){
  // reference transcript = longest CDS
  const withLen=tx.map(t=>{
    const ex=parseExons(t);
    const cl=ex.reduce((a,e)=>a+codingLen(e,t.cdsStart,t.cdsEnd),0);
    return {t,ex,cl};
  }).sort((a,b)=>b.cl-a.cl);
  // Reference transcript, in descending order of authority:
  //   MANE Select       — RefSeq and Ensembl agreed on it (human only)
  //   Ensembl_canonical — GENCODE's representative, for mouse
  //   RefSeq Select     — the RefSeq representative, hg38 and mm39
  //   longest CDS       — last resort, and the only option on rn7
  // This is not cosmetic: the reference transcript fixes exon numbering and
  // every c. coordinate the site reports. Falling through to "longest CDS"
  // picks isoforms no database considers canonical, which also silently
  // disables the UniProt domain weighting when the lengths disagree.
  const pick=withLen.find(o=>o.t.mane) ? {o:withLen.find(o=>o.t.mane),how:"mane"}
           : withLen.find(o=>o.t.canon) ? {o:withLen.find(o=>o.t.canon),how:"canon"}
           : {o:withLen[0],how:"longest"};
  const ref=pick.o;
  const minus=ref.t.strand==="-";
  const ordered=ref.ex.slice().sort((a,b)=>minus?b.start-a.start:a.start-b.start);
  const totalCds=ref.cl;
  let cum=0;
  const rows=ordered.map((e,i)=>{
    const cl=codingLen(e,ref.t.cdsStart,ref.t.cdsEnd);
    const before=cum; cum+=cl;   // CDS offset, needed to map amino acids onto exons
    const nTx=withLen.filter(o=>o.ex.some(x=>{
      const ov=Math.min(x.end,e.end)-Math.max(x.start,e.start);
      return ov>0 && ov>=0.5*(e.end-e.start);
    })).length;
    const frac=nTx/withLen.length;
    const isLast=i===ordered.length-1;
    const isPenult=i===ordered.length-2;
    const pos=totalCds? (before+cl/2)/totalCds : 0;
    const len=e.end-e.start;
    const mod3=cl>0 ? (cl%3!==0) : (len%3!==0);
    const nmdRisk=isLast || (isPenult && cl>0 && cl<50);
    let sc=0.5*frac + 0.3*(mod3?1:0) + 0.2*posTerm(pos);
    if(nmdRisk) sc=0;
    if(cl===0) sc=0;
    return {n:i+1,start:e.start,end:e.end,len,cl,nTx,nTot:withLen.length,frac,pos,mod3,isLast,nmdRisk,
            cdsBefore:before,score:sc,base:sc,dom:[],afterAll:false};
  });
  return {ref:ref.t,rows,all:withLen,totalCds,refHow:pick.how};
}

function refHowLabel(how,fr){
  return how==="mane"    ? "MANE Select"
       : how==="canon"   ? (fr?"canonique":"canonical")
       : (fr?"plus long CDS":"longest CDS");
}

export function buildCds(ref,rows,dna,winA){
  let seq="",map=[];
  const minus=ref.strand==="-";
  rows.forEach(e=>{
    if(e.cl<=0) return;
    const a=Math.max(e.start,ref.cdsStart), b=Math.min(e.end,ref.cdsEnd);
    const idx=[];
    for(let g=a;g<b;g++) idx.push(g);
    if(minus) idx.reverse();
    idx.forEach(g=>{
      const ch=dna[g-winA];
      if(ch==null) return;
      seq+= minus ? ({A:"T",T:"A",G:"C",C:"G"}[ch]||"N") : ch;
      map.push({g,exon:e.n});
    });
  });
  return {seq,map,minus};
}
