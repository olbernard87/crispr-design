import {RC} from "../bio/seq.js";
import {$, say, setStep} from "../core/dom.js";
import {F, coord} from "../core/i18n.js";
import {S} from "../core/state.js";
import {scoreSet, setAside} from "../bio/score.js";
import {renderFinal} from "../ui/render.js";
import {SORT} from "../ui/sort.js";

async function fileToText(file){
  const buf=await file.arrayBuffer();
  const u=new Uint8Array(buf.slice(0,8));
  const isZip=u[0]===0x50&&u[1]===0x4B;                                // .xlsx
  const isOle=u[0]===0xD0&&u[1]===0xCF&&u[2]===0x11&&u[3]===0xE0;      // legacy .xls
  if(isZip||isOle){
    const wb=XLSX.read(buf,{type:"array"});
    return XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]],{FS:"\t"});
  }
  return new TextDecoder("utf-8").decode(buf);
}

/* Loading a file no longer computes the ranking.
   It used to parse immediately, which meant the table appeared before the
   user had loaded the Off-targets file - so the first ranking they saw was
   the one computed WITHOUT the mismatch counts, and the better one replaced
   it a moment later. Two different answers, no indication which was which.
   Now both files are loaded, their names are shown, and the user presses the
   button when the inputs are the ones they meant. */
/* crispr-design's own Excel export was called <GENE>_guides_<genome>.xlsx and
   this drop zone asks for "the Guides file": the two names met in the same
   Downloads folder, and the export came back in here. Reported by Olivier with
   HMMR_guides_hg38.xlsx loaded and the ranking answering "no column
   recognised" - true, and useless, because the real answer is "this is one of
   OUR files". The export is now named <GENE>_crispr-design_<genome>.xlsx
   (js/app.js), and recognised here whatever it is called, since the old files
   are already on disk. Matched on the header io/export.js writes and on the
   provenance string stamped in its last column, in both languages. */
export function ownExport(text){
  const t=String(text||"").slice(0,8000);
  if(/crispr-design\.fr/i.test(t)) return true;
  /* The length belongs to the nuclease - 20 for SpCas9, 21 for SaCas9, 23 for
     Cas12a - so matching a literal 20 stopped recognising our own export the
     moment the header started telling the truth. That failure is the one this
     detector exists to prevent: the user pastes our workbook into the CRISPOR
     box and is told no columns were recognised. */
  return /\bScore S\b/.test(t)&&/Spacer \d+ nt (À COMMANDER|TO ORDER)/i.test(t);
}

export async function loadCrisporFile(file){
  try{
    say("st4",(fr)=>F().reading(file.name));
    const txt=await fileToText(file);
    /* Rejected before it reaches the textarea: dropping it there would leave
       the wrong table sitting in the box, ready to be parsed by hand. */
    if(ownExport(txt)){ say("st4",(fr)=>F().ownExport(file.name),true); return; }
    const box=$("crisporIn"); if(box) box.value=txt;
    S.fileGuides=file.name;
    showLoadedFiles();
    say("st4",(fr)=>F().fileReady(file.name));
  }catch(e){ say("st4",(fr)=>F().fileFail,true); }
}

/* The names stay on screen, not just in the status line, which the next
   message overwrites. Without them there is nothing to tell you WHICH file
   you dropped, and the two CRISPOR downloads are both called "guides". */
export function showLoadedFiles(){
  const fr=S.lang==="fr";
  const set=(id,name)=>{ const e=$(id); if(!e) return;
    e.textContent=name?(fr?"Chargé : ":"Loaded: ")+name:"";
    e.hidden=!name; };
  set("guidesFileName",S.fileGuides);
  set("otFileName",S.fileOfft);
}

function readMeta(lines){
  const meta={};
  lines.forEach(l=>{
    const m=/^#\s*(Genome|Position|Name|PAM)\b[\t ,;]+(.+)$/i.exec(l);
    if(m) meta[m[1].toLowerCase()]=m[2].trim().replace(/[\t,;].*$/,"");
  });
  return meta;
}

function metaProblem(meta){
  if(meta.genome && meta.genome.toLowerCase()!==S.cfg.species.toLowerCase())
    return F().wrongGenome(meta.genome,S.cfg.species);
  const mp=/^(chr[\w.]+):([\d,]+)[-–]([\d,]+)/.exec(meta.position||"");
  if(mp){
    const c=mp[1], a=+mp[2].replace(/,/g,""), b=+mp[3].replace(/,/g,"");
    const myA=S.seqStart, myB=S.seqStart+S.seq.length;
    // Overlap, not equality: UCSC is 0-based and CRISPOR prints 1-based, so
    // an exact comparison would reject a perfectly valid file by one base.
    if(!((c===S.ref.chrom)&&(Math.min(b,myB)-Math.max(a,myA)>0)))
      return F().wrongLocus(`${c}:${coord(a)}–${coord(b)}`,
        `${S.ref.chrom}:${coord(myA+1)}–${coord(myB)}`);
  }
  return null;
}

function parseOfftargets(text){
  const lines=text.split(/\r?\n/);
  const hi=lines.findIndex(l=>/guideseq/i.test(l)&&/mismatchcount/i.test(l));
  if(hi<0) return null;
  const h=lines[hi].split("\t").map(s=>s.trim().toLowerCase());
  const iG=h.indexOf("guideseq"), iM=h.indexOf("mismatchcount"), iL=h.indexOf("locusdesc");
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
    const a=agg[key]||(agg[key]={counts:[0,0,0,0,0],exon3:0,exon3Genes:[],total:0});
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
        a.exon3++;
        const g=d.replace(/^exon[:\s]*/i,"").split(/[\s,;(]/)[0].trim();
        if(g&&!/^\d+$/.test(g)&&a.exon3Genes.indexOf(g)<0&&a.exon3Genes.length<4) a.exon3Genes.push(g);
      }
    }
  }
  return Object.keys(agg).length?agg:null;
}

export async function loadOfftargetFile(file){
  try{
    say("st4",(fr)=>F().reading(file.name));
    const txt=await fileToText(file);
    const lines=txt.split(/\r?\n/);
    const bad=metaProblem(readMeta(lines));
    if(bad){ say("st4",(fr)=>bad,true); return; }
    const agg=parseOfftargets(txt);
    if(!agg){ say("st4",(fr)=>F().offtFail,true); return; }
    S.offt=agg;
    S.fileOfft=file.name;
    showLoadedFiles();
    const n=Object.keys(agg).length;
    // Also no longer re-ranks on its own: the user asks for the ranking.
    say("st4",(fr)=>F().offtReady(n));
    if($("otState")) $("otState").textContent=F().offtLoaded(n);
  }catch(e){ say("st4",(fr)=>F().offtFail,true); }
}

export function parseCrispor(rawIn){
  const raw=String(rawIn!=null?rawIn:$("crisporIn").value).trim();
  if(!raw){say("st4",(fr)=>F().parseFail,true);return;}
  if(ownExport(raw)){say("st4",(fr)=>F().ownExport(),true);return;}
  const lines=raw.split(/\r?\n/).filter(l=>l.trim());
  const meta=readMeta(lines);
  const bad=metaProblem(meta);
  if(bad){say("st4",(fr)=>bad,true);return;}
  const locusNote=meta.position?(meta.genome||S.cfg.species):"";
  S.guidesRaw=raw;
  let hdrIdx=lines.findIndex(l=>/targetseq|guideseq|guideid/i.test(l));
  if(hdrIdx<0) hdrIdx=0;
  const split=l=>l.split(/\t|(?:\s{2,})/).map(x=>x.trim());
  const hdr=split(lines[hdrIdx]).map(h=>h.toLowerCase());
  const find=(...pats)=>hdr.findIndex(h=>pats.some(p=>h.includes(p)));
  const iSeq=find("targetseq","guideseq","sequence");
  const iCfd=find("cfdspec","cfd spec","cfd");
  const iMit=find("mitspec","mit spec","mit");
  const iDoe=find("doench","rule set","azimuth","deephf");
  const iOof=find("out-of-frame","outofframe","out of frame");
  const iOff=find("offtargetcount","off-target count","mismatch");
  if(iSeq<0){say("st4",(fr)=>F().parseFail,true);return;}

  const map=new Map();
  for(let i=hdrIdx+1;i<lines.length;i++){
    const c=split(lines[i]);
    if(c.length<2) continue;
    let s=(c[iSeq]||"").toUpperCase().replace(/[^ACGT]/g,"");
    if(s.length>20) s=s.slice(0,20);
    if(s.length!==20) continue;
    const num=j=>{if(j<0||c[j]==null)return null;const v=parseFloat(String(c[j]).replace(",","."));return isFinite(v)?v:null;};
    // CRISPOR's results page shows a per-mismatch breakdown ("0 - 0 - 1 - 12");
    // its downloadable TSV gives offtargetCount as a single total. Three or
    // more numbers means a real breakdown; one number is only a total and
    // must never be read as "n off-targets at 0 mismatches".
    const mmTxt=iOff>=0?String(c[iOff]||""):"";
    const nums=(mmTxt.match(/\d+/g)||[]).map(Number);
    const mm=nums.length>=3?nums.slice(0,4):null;
    const offTotal=nums.length===1?nums[0]:null;
    map.set(s,{cfd:num(iCfd),mit:num(iMit),rs2:num(iDoe),oof:num(iOof),mm,offTotal});
  }
  if(!map.size){say("st4",(fr)=>F().noRows,true);return;}

  const pool=S.guides.filter(g=>!g.fails.length);
  let matched=0;
  const out=pool.map(g=>{
    const r=map.get(g.spacer)||map.get(RC(g.spacer))||null;
    if(r) matched++;
    const cfd=r?r.cfd:null, mit=r?r.mit:null, rs2=r?r.rs2:null;
    /* Always our own out-of-frame score, never the pasted one.
       Two reasons, and the second is the one that matters.
       Both are Bae 2014, but CRISPOR splits the sequence at the first base of
       the PAM rather than at the double-strand break three nucleotides
       upstream - its code trims to 30 nt either side of "the beginning of
       PAM". The two are therefore the same model answering at different
       positions, and on one GSDMD guide they read 66 and 56.
       The second reason: scoreSet() reads the `oof` property, and these
       objects carry `oof` from the guide itself. So S has always ranked on our
       value while this column displayed the pasted one - the table showed a
       number the ranking was not using. On a real GSDMD run the column read
       76/69/72 while the score was computed from 76/76/65. Making them one
       value removes that, and it is why the ranking does not move when this
       changes: it never depended on the pasted figure. */
    const oofFinal=g.oof;
    // The off-targets file, when loaded, supersedes the Guides file's single
    // total: only it carries the per-mismatch breakdown the gate needs.
    const ot=S.offt?S.offt[g.spacer]:null;
    let mm=r?r.mm:null, offTotal=r?r.offTotal:null, exon3=null, exon3Genes=[];
    if(ot){ mm=ot.counts.slice(0,4); offTotal=ot.total; exon3=ot.exon3; exon3Genes=ot.exon3Genes||[]; }
    // Absent from the pasted table is "not assessed", never "rejected":
    // a partial paste must not look like a wall of failures.
    // `why` records WHICH of G1's two conditions failed and with what value, so
    // the verdict can be explained rather than merely asserted. "G1" alone was
    // the whole reason until now, and it is the same string either way.
    let gateFail=null, unverified=null, notScored=false; const why=[];
    if(!r) notScored=true;
    else{
      if(cfd!=null&&cfd<50){ gateFail="G1"; why.push({k:"cfd",v:cfd}); }
      else if(cfd==null) unverified="CFD";
      if(mm){
        const near=(mm[0]||0)+(mm[1]||0)+(mm[2]||0);
        if(near>0){ gateFail="G1"; why.push({k:"mm",v:near,d:mm.slice(0,3)}); }
      }
      else if(!unverified) unverified="MM";
    }
    return Object.assign({},g,{cfd,mit,rs2,oofFinal,mm,offTotal,exon3,exon3Genes,gateFail,unverified,notScored,why});
  });
  if(!matched){say("st4",(fr)=>F().noMatch,true);return;}

  /* Score the SURVIVORS against each other. Scoring the whole table would put
     rejected guides into the normalisation range and move everyone else, and
     the exon term is gone entirely - it is identical within an exon, so it
     ranked nothing. A rejected guide still gets a number so the table can show
     what a gate spared you, but it is computed on the same scale. */
  const live=out.filter(g=>!setAside(g));
  const ref=live.length?live:out.filter(g=>!g.notScored);
  const sc=scoreSet(ref);
  /* Two objects were built here from sc.terms and read by nothing. They
     looked as if per-term ranges fed the display; they did not. */
  const one=g=>{
    const row={rs2:g.rs2,cfd:g.cfd,oof:g.oofFinal};
    return scoreSet(ref.concat([row])).scores.pop();
  };
  ref.forEach((g,i)=>{ g.S=sc.scores[i]; });
  out.forEach(g=>{ if(g.S==null) g.S=g.notScored?0:one(g); });
  S.spread=sc.spread;
  S.flat=sc.flat||sc.spread<4;     // below 4 points the order is noise

  /* A guide with an exonic off-target at 3 mismatches ranks below every clean
     guide, whatever its score. Not a gate: making it eliminating would empty
     the pool on exactly the paralogous families where a guide is hardest to
     find, and the data comes from CRISPOR's OPTIONAL off-targets file, so a
     gate would fire for users who load it and silently not exist for those who
     do not. Demotion costs nothing when the file is absent. */
  const risky=g=>(g.exon3||0)>0?1:0;
  out.sort((a,b)=>(a.notScored?1:0)-(b.notScored?1:0)||(a.gateFail?1:0)-(b.gateFail?1:0)
                 ||risky(a)-risky(b)||b.S-a.S);
  /* Tiers are assigned ALONG the final order, not on raw score. Computing them
     from the score alone put tier 1 on a demoted guide and tier 2 on rank 1,
     so the two labels contradicted each other on screen. A tier advances when
     the score drops by more than the noise band OR when the risk class changes,
     which keeps tier monotonic with rank by construction. */
  const ranked=out.filter(g=>!setAside(g));
  let tier=0, anchor=null, anchorRisk=null;
  ranked.forEach(g=>{
    const rk=risky(g);
    if(anchor===null||anchor-g.S>4||rk!==anchorRisk){ tier++; anchor=g.S; anchorRisk=rk; }
    g.tier=tier;
  });
  S.tieMax=tier;
  let k=0; out.forEach(g=>{ if(!setAside(g)) g.finalRank=++k; });
  SORT.final=null;
  S.final=out;renderFinal();setStep(5);
  say("st4",(fr)=>locusNote?F().parsedOk(matched,locusNote):F().parsed(matched));
}
