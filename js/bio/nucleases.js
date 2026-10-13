import {GC, RC} from "./seq.js";

const IUPAC={A:"A",C:"C",G:"G",T:"T",R:"[AG]",Y:"[CT]",S:"[GC]",W:"[AT]",
             K:"[GT]",M:"[AC]",B:"[CGT]",D:"[AGT]",H:"[ACT]",V:"[ACG]",N:"[ACGT]"};

const pamRegex=p=>new RegExp("^"+p.split("").map(c=>IUPAC[c]||c).join("")+"$");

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

export function scanPAM(seq,offset,exStart,exEnd,nucKey){
  const nz=NUC(nucKey), rx=pamRegex(nz.pam), unit=nz.spacer+nz.pam.length;
  const out=[];
  const push=(h,cut,strand,gStart)=>{
    if(/[^ACGT]/.test(h.spacer+h.pam)) return;
    if(cut<exStart||cut>exEnd) return;
    out.push({spacer:h.spacer,pam:h.pam,cut,strand,gStart,nuc:nucKey});
  };
  scanStrand(seq,nz,rx).forEach(h=>push(h,offset+h.cutLocal,"+",offset+h.uStart));
  // On the reverse strand, index k maps to forward index n-1-k, so a span
  // [a..b] in the reverse complement occupies forward [n-1-b .. n-1-a].
  const r=RC(seq), n=seq.length;
  scanStrand(r,nz,rx).forEach(h=>
    push(h, offset+(n-1-h.cutLocal), "-", offset+(n-h.uStart-unit)));
  return out;
}

export function gates(g,cfg){
  const f=[];
  if(/TTTT/.test(g.spacer)) f.push("TTTT");
  const gc=GC(g.spacer);
  if(gc<35||gc>75) f.push("GC");
  // The U6 5'-G rule applies to an sgRNA, whose spacer IS the transcript's
  // 5' end. A Cas12a crRNA begins with its direct repeat, so the spacer is
  // unconstrained and flagging it would reject perfectly good guides.
  if(cfg.deliv==="u6"&&NUC(cfg.nuc).u6G&&g.spacer[0]!=="G") g.needG=true;
  g.gc=gc;
  g.fails=f;
  return f.length===0;
}
