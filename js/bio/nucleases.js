import {GC, RC} from "./seq.js";

const IUPAC={A:"A",C:"C",G:"G",T:"T",R:"[AG]",Y:"[CT]",S:"[GC]",W:"[AT]",
             K:"[GT]",M:"[AC]",B:"[CGT]",D:"[AGT]",H:"[ACT]",V:"[ACG]",N:"[ACGT]"};

export const pamRegex=p=>new RegExp("^"+p.split("").map(c=>IUPAC[c]||c).join("")+"$");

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

/* [exStart, exEnd) is HALF-OPEN, like every UCSC coordinate fed to it.
 * It used to be inclusive, while flow.js passes min(exon.end, cdsEnd) - an
 * exclusive end - so one guide per exon per strand, the one cutting exactly
 * at the first base after the coding exon, was reported as cutting inside it
 * and scored with the exonic out-of-frame model. */
export function scanPAM(seq,offset,exStart,exEnd,nucKey){
  const nz=NUC(nucKey), rx=pamRegex(nz.pam), unit=nz.spacer+nz.pam.length;
  const out=[];
  const push=(h,cut,strand,gStart)=>{
    if(/[^ACGT]/.test(h.spacer+h.pam)) return;
    if(cut<exStart||cut>=exEnd) return;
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
export function gates(g,cfg){
  const f=[], w=[];
  const u6=cfg.deliv==="u6";
  const t=tRun(g.spacer);
  if(u6&&t>=6) f.push("T"+t);
  else if(u6&&t>=4) w.push("T"+t);
  const gc=GC(g.spacer);
  /* Two bands, because "warning" should not read the same at 34 % and at 20 %.
     35-75 is the conventional comfort range; outside 25-85 the spacer really
     does hybridise badly and no amount of ranking rescues it. Neither band
     eliminates - the measurement showed gating here cost 64 % of candidates in
     AT-rich sequence, for a threshold no publication supports. */
  if(gc<25||gc>85){ w.push("GC!"); g.gcSevere=true; }
  else if(gc<35||gc>75) w.push("GC");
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
