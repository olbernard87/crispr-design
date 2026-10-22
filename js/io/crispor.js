import {exonView, guideRows, lookupRow, metaMismatch, offtargetRows, ownExport, readMeta} from "../bio/crispor-rows.js";
export {ownExport};
import {$, say, setStep} from "../core/dom.js";
import {F, coord} from "../core/i18n.js";
import {S} from "../core/state.js";
import {syncHandoffFields} from "../ui/handoff.js";
import {CFD_MIN, scoreSet, setAside} from "../bio/score.js";
import {renderFinal} from "../ui/render.js";
import {SORT} from "../ui/sort.js";
import {showClear} from "../ui/dropzone.js";

export async function fileToText(file){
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
  /* The remove control follows the name. Toggling it only inside
     renderCrispor() meant it appeared on the next full redraw - an exon
     change - and not when a file was actually dropped, which is the moment
     the reader might want it back. */
  showClear("clrGuides",!!S.fileGuides);
  showClear("clrOt",!!S.fileOfft);
}

/* Formats what js/bio/crispor-rows.js reports. The reason travels as data
   so the guide-check tab can phrase the same mismatch its own way. */
function metaProblem(meta){
  const r=metaMismatch(meta,{species:S.cfg.species,chrom:S.ref&&S.ref.chrom,
                             from:S.seqStart,to:S.seqStart+(S.seq?S.seq.length:0)});
  if(!r) return null;
  if(r.kind==="genome") return F().wrongGenome(r.got,r.want);
  return F().wrongLocus(`${r.got.chrom}:${coord(r.got.from)}\u2013${coord(r.got.to)}`,
    `${r.want.chrom}:${coord(r.want.from+1)}\u2013${coord(r.want.to)}`);
}

export async function loadOfftargetFile(file){
  try{
    say("st4",(fr)=>F().reading(file.name));
    const txt=await fileToText(file);
    const lines=txt.split(/\r?\n/);
    const bad=metaProblem(readMeta(lines));
    if(bad){ say("st4",(fr)=>bad,true); return; }
    const agg=offtargetRows(txt);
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
  const map=guideRows(raw);
  if(!map){say("st4",(fr)=>F().parseFail,true);return;}
  if(!map.size){say("st4",(fr)=>F().noRows,true);return;}

  const pool=S.guides.filter(g=>!g.fails.length);
  let matched=0;
  const out=pool.map(g=>{
    const r=lookupRow(map,g.spacer);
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
    let mm=r?r.mm:null, offTotal=r?r.offTotal:null, exon3=null, exon3Genes=[],
        exon3Hits=[], exonWorst=null;
    /* exon3Hits carries the CFD of each exonic site and exonWorst the worst of
       them. Derived explicitly: the aggregate once had them and the merged
       guide did not, so ui/render.js fell back to the name-only path and the
       chip printed "CDKL3 ?" - the number was computed and then dropped one
       step before the screen. */
    if(ot){ mm=ot.counts.slice(0,4); offTotal=ot.total;
            /* The floor is applied HERE, not when the file was read, so the
               reader can change it and get a new ranking from the same file. */
            const v=exonView(ot,S.exonMin);
            exon3=v.exon3; exon3Genes=v.exon3Genes;
            exon3Hits=v.exon3Hits; exonWorst=v.exonWorst; }
    // Absent from the pasted table is "not assessed", never "rejected":
    // a partial paste must not look like a wall of failures.
    // `why` records WHICH of G1's two conditions failed and with what value, so
    // the verdict can be explained rather than merely asserted. "G1" alone was
    // the whole reason until now, and it is the same string either way.
    let gateFail=null, unverified=null, notScored=false; const why=[];
    if(!r) notScored=true;
    else{
      if(cfd!=null&&cfd<CFD_MIN){ gateFail="G1"; why.push({k:"cfd",v:cfd}); }
      else if(cfd==null) unverified="CFD";
      if(mm){
        const near=(mm[0]||0)+(mm[1]||0)+(mm[2]||0);
        if(near>0){ gateFail="G1"; why.push({k:"mm",v:near,d:mm.slice(0,3)}); }
      }
      else if(!unverified) unverified="MM";
    }
    return Object.assign({},g,{cfd,mit,rs2,oofFinal,mm,offTotal,exon3,exon3Genes,exon3Hits,exonWorst,gateFail,unverified,notScored,why});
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
  /* The ranking changes which guide is "the best one": before the CRISPOR file
     it is the first that passes the local gates, after it the one ranked n° 1.
     The two hand-off tabs are prefilled from that, so they are refreshed here
     as well - a field the reader typed is left alone either way. */
  syncHandoffFields();
  /* Bring the END of step 5 into view, not its top. The ranking table is the
     first thing drawn and the reader was left looking at it, with the exon
     verdict, the order line and the shortfall note below the fold - the three
     blocks that say whether the table should be acted on at all. Aligning the
     bottom of the panel with the bottom of the window shows those and keeps as
     much of the table as still fits.
     Done HERE and not in renderFinal(): that function also runs on a column
     sort, a language switch and the show-rejected toggle, and yanking the page
     on every one of those would be worse than the problem. */
  const panel=$("s5");
  if(panel&&panel.scrollIntoView) panel.scrollIntoView({block:"end"});
  say("st4",(fr)=>locusNote?F().parsedOk(matched,locusNote):F().parsed(matched));
}
