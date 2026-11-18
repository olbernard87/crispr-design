import {exonView, guideRows, guidesExport, lookupRow, metaMismatch, offtargetExport, offtargetRows, ownExport as ownExportRaw, readMeta} from "../bio/crispor-rows.js";
import {SITE} from "../core/site.js";
/* Bound to the site's own address here, where the constant can be read. */
export const ownExport=t=>ownExportRaw(t,SITE);
import {$, say, setStep} from "../core/dom.js";
import {F, coord} from "../core/i18n.js";
import {S, ioEpoch, ioInvalidate} from "../core/state.js";
import {NUC} from "../bio/nucleases.js";
import {syncHandoffFields} from "../ui/handoff.js";
import {CFD_MIN, TIER_NOISE, scoreSet, setAside} from "../bio/score.js";
import {renderFinal} from "../ui/render.js";
import {SORT} from "../ui/sort.js";
import {showClear} from "../ui/dropzone.js";

/* THE WORKBOOK READER IS NOT THE WORKBOOK WRITER, and that is the point.
 *
 * vendor/xlsx.bundle.js is xlsx-js-style 1.2.0 - SheetJS 0.18.5 with cell
 * styling added on write - and 0.18.5 carries CVE-2023-30533, prototype
 * pollution reached by "reading specially crafted files", and CVE-2024-22363,
 * a ReDoS. SheetJS's own advisory for the first says exporting is unaffected.
 * Raised by an outside review.
 * This site writes four workbooks out of data it computed itself and reads
 * exactly one file that somebody else made - this one. So the fork keeps the
 * writing, where its styling is the reason it is here and the known flaws are
 * not, and vendor/xlsx-read.js - SheetJS CE 0.20.3, past both fixes - does
 * the reading. Nothing untrusted goes through 0.18.5 any more.
 *
 * Loaded on demand rather than in <head>: it is 954 kB, and the ordinary path
 * through this function never touches it. CRISPOR's tables arrive as text and
 * leave by the return below; only a file whose first bytes say it really is a
 * workbook pays for the parser. The promise is kept so a second workbook does
 * not fetch it twice, and window.XLSX is put back afterwards because the
 * build's last line sets it when nothing else has - true in a test page, not
 * here, and not something to depend on either way. */
let readLib=null, readLoad=null;
export function xlsxReader(){
  if(readLib) return Promise.resolve(readLib);
  if(readLoad) return readLoad;
  readLoad=new Promise((resolve,reject)=>{
    const prev=window.XLSX;
    const done=()=>{ if(prev!==undefined) window.XLSX=prev; };
    const s=document.createElement("script");
    s.src="vendor/xlsx-read.js";
    s.onload=()=>{ done(); readLib=window.__xlsxReadLib||null;
      readLib?resolve(readLib)
             :reject(new Error("vendor/xlsx-read.js exposed no library")); };
    s.onerror=()=>{ done(); readLoad=null;
      reject(new Error("vendor/xlsx-read.js could not be loaded")); };
    document.head.appendChild(s);
  });
  return readLoad;
}

export async function fileToText(file){
  const buf=await file.arrayBuffer();
  const u=new Uint8Array(buf.slice(0,8));
  const isZip=u[0]===0x50&&u[1]===0x4B;                                // .xlsx
  const isOle=u[0]===0xD0&&u[1]===0xCF&&u[2]===0x11&&u[3]===0xE0;      // legacy .xls
  if(isZip||isOle){
    const X=await xlsxReader();
    const wb=X.read(buf,{type:"array"});
    return X.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]],{FS:"\t"});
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
  /* Taken BEFORE the read and checked after it: see ioEpoch in
     js/core/state.js for the three ways the slot can have moved on while the
     file was being read. Invalidating first is what makes a second drop
     supersede the first rather than race it. */
  ioInvalidate("guides");
  const epoch=ioEpoch("guides");
  try{
    say("st4",(fr)=>F().reading(file.name));
    const txt=await fileToText(file);
    if(epoch!==ioEpoch("guides")) return;
    /* Rejected before it reaches the textarea: dropping it there would leave
       the wrong table sitting in the box, ready to be parsed by hand. */
    if(ownExport(txt)){ say("st4",(fr)=>F().ownExport(file.name),true); return; }
    /* And CRISPOR's other file, refused HERE rather than at parse time: the
       check further down catches it, but only after the name has been shown
       as loaded and the text dropped into the textarea, which leaves the
       wrong table sitting in the box ready to be parsed by hand - the same
       reason our own export is refused on this line. */
    if(offtargetExport(txt)){ say("st4",(fr)=>F().slotOt,true); return; }
    /* Kept in STATE as well as in the box. The textarea was the only copy of
       a loaded file's table until the panel was redrawn - which rebuilds it
       empty - so after any redraw the page still announced "Loaded:
       guides.xls" over an empty box, and "Compute ranking" read nothing.
       Found by an outside review. renderCrispor restores the box from here.
       S.guidesRaw is also what the exon-floor control re-ranks from, so the
       two uses now have one source instead of a DOM value and a copy. */
    const box=$("crisporIn"); if(box) box.value=txt;
    S.guidesRaw=txt;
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
  /* The PAM goes in too. It was collected by readMeta and read by nobody, so
     a file computed under NGG was accepted as the specificity of an SpG
     design: the on-target matches either way and no sequence check can tell,
     while three quarters of that design's off-target space was never
     searched. Found by an outside review. */
  const z=NUC(S.cfg&&S.cfg.nuc);
  const r=metaMismatch(meta,{species:S.cfg.species,chrom:S.ref&&S.ref.chrom,
                             from:S.seqStart,to:S.seqStart+(S.seq?S.seq.length:0),
                             pam:z&&z.pam});
  if(!r) return null;
  if(r.kind==="genome") return F().wrongGenome(r.got,r.want);
  if(r.kind==="pam") return F().wrongPam(r.got,r.want,(z&&z.label)||"");
  return F().wrongLocus(`${r.got.chrom}:${coord(r.got.from)}\u2013${coord(r.got.to)}`,
    `${r.want.chrom}:${coord(r.want.from+1)}\u2013${coord(r.want.to)}`);
}

export async function loadOfftargetFile(file){
  ioInvalidate("offt");
  const epoch=ioEpoch("offt");
  try{
    say("st4",(fr)=>F().reading(file.name));
    const txt=await fileToText(file);
    if(epoch!==ioEpoch("offt")) return;
    const lines=txt.split(/\r?\n/);
    const bad=metaProblem(readMeta(lines));
    if(bad){ say("st4",(fr)=>bad,true); return; }
    /* The Guides export here is a named mistake, not an unreadable file:
       "off-targets file unreadable" sent the reader looking for a corrupt
       download instead of at the two zones. */
    if(guidesExport(txt)){ say("st4",(fr)=>F().slotGuides,true); return; }
    const agg=offtargetRows(txt,S.cfg&&S.cfg.nuc);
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
  /* CRISPOR's Off-targets export, dropped in the Guides slot. It carries a
     guideSeq column, so guideRows() read it as a table of guides and took
     each row's cfdOfftargetScore for the guide's cfdSpecScore - a per-site
     score where a specificity was meant. On a real export that put
     every guide under the G1 floor and reported "22 guides matched" over it,
     with no hint that the wrong file had been read. The Off-targets slot has
     always refused a Guides file; this is the same refusal, the other way
     round. */
  if(offtargetExport(raw)){say("st4",(fr)=>F().slotOt,true);return;}
  const lines=raw.split(/\r?\n/).filter(l=>l.trim());
  const meta=readMeta(lines);
  const bad=metaProblem(meta);
  if(bad){say("st4",(fr)=>bad,true);return;}
  const locusNote=meta.position?(meta.genome||S.cfg.species):"";
  S.guidesRaw=raw;
  const map=guideRows(raw,S.cfg&&S.cfg.nuc);
  if(!map){say("st4",(fr)=>F().parseFail,true);return;}
  if(!map.size){say("st4",(fr)=>F().noRows,true);return;}

  const pool=S.guides.filter(g=>!g.fails.length);
  let matched=0;
  const out=pool.map(g=>{
    const r=lookupRow(map,g.spacer,S.cfg&&S.cfg.nuc);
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
    let mm=r?r.mm:null, offTotal=r?r.offTotal:null, exonN=null, exonGenes=[],
        exonHits=[], exonWorst=null;
    /* exonHits carries the CFD of each exonic site and exonWorst the worst of
       them. Derived explicitly: the aggregate once had them and the merged
       guide did not, so ui/render.js fell back to the name-only path and the
       chip printed "TUBB6 ?" - the number was computed and then dropped one
       step before the screen. */
    if(ot){ mm=ot.counts.slice(0,4); offTotal=ot.total;
            /* The floor is applied HERE, not when the file was read, so the
               reader can change it and get a new ranking from the same file. */
            const v=exonView(ot,S.exonMin);
            exonN=v.exonN; exonGenes=v.exonGenes;
            exonHits=v.exonHits; exonWorst=v.exonWorst; }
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
      /* One slot, two independent facts. `else if(!unverified)` meant that a
         table missing BOTH the CFD and the per-mismatch breakdown was filed
         as "CFD": the first gap won the slot and the second vanished, and
         the verdict then opened with "No off-target at 0, 1 or 2 mismatches"
         over a row that carried no mismatch evidence at all - a false
         reassurance about the half of G1 that decides whether the guide cuts
         anywhere else. Found by an outside review. BOTH says both. */
      else unverified = unverified==="CFD" ? "BOTH" : "MM";
    }
    return Object.assign({},g,{cfd,mit,rs2,oofFinal,mm,offTotal,exonN,exonGenes,exonHits,exonWorst,gateFail,unverified,notScored,why});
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
  S.flat=sc.flat||sc.spread<TIER_NOISE;   // below that, the order is noise

  /* A guide carrying an exonic off-target ranks below every guide carrying
     none, whatever its score. Not a gate: making it eliminating would empty
     the pool on exactly the paralogous families where a guide is hardest to
     find, and the data comes from CRISPOR's OPTIONAL off-targets file, so a
     gate would fire for users who load it and silently not exist for those who
     do not. Demotion costs nothing when the file is absent.

     What changed, and why. This used to read (exon3||0)>0 - exonic sites at
     exactly THREE mismatches. Measured on two real exports: of the 230 exonic
     sites in the PTEN file, 196 are at four mismatches, and 66 of those
     score higher than their own guide's worst three-mismatch site. The single
     worst site in that file, IKZF2 at 0.670, sat on a guide the rule called
     clean; in the HMMR file every exonic site is at four mismatches and that
     guide was likewise reported as carrying no exonic risk. The distance is a
     proxy; the CFD is the measurement Haeussler 2016 validated.

     But widening the rule alone turns it into a flag everyone carries: at the
     default floor all 17 PTEN guides have at least one exonic site, and the
     worst-per-guide runs from 0.101 to 0.670 with no gap to cut at. No
     published figure says "above X this site is cut", so inventing a second
     threshold here would be inventing a number. Instead the magnitude ORDERS
     what the flag no longer separates: inside a score band, the guide whose
     worst exonic site scores lower comes first. */
  const risky=g=>(g.exonN||0)>0?1:0;
  /* An exonic site the file gave no CFD for ranks as the worst possible one.
     A floor must not delete what it cannot judge, and an order must not
     reward it either. */
  const exonKey=g=>g.exonWorst==null?((g.exonN||0)>0?1:0):g.exonWorst;

  /* The score band, computed BEFORE the final sort and used as a sort key.
     It has to be a key rather than a condition inside the comparator: a
     comparator that says "order by score if they differ by more than 4,
     otherwise by exonic CFD" is not transitive - 10 vs 12 and 12 vs 15 both
     fall inside the band while 10 vs 15 does not - and an intransitive
     comparator makes the result depend on the sort algorithm. */
  const NOISE=TIER_NOISE;               // the resolution of the predictors
  const bandOrder=out.slice().sort((a,b)=>(a.notScored?1:0)-(b.notScored?1:0)
                                        ||(a.gateFail?1:0)-(b.gateFail?1:0)
                                        ||risky(a)-risky(b)||b.S-a.S);
  { let band=0, anchor=null, cls=null;
    bandOrder.forEach(g=>{
      const k=(g.notScored?2:g.gateFail?1:0)+"/"+risky(g);
      if(anchor===null||k!==cls||anchor-g.S>NOISE){ band++; anchor=g.S; cls=k; }
      g.band=band;
    }); }
  out.sort((a,b)=>(a.notScored?1:0)-(b.notScored?1:0)
                 ||(a.gateFail?1:0)-(b.gateFail?1:0)
                 ||risky(a)-risky(b)
                 ||a.band-b.band
                 ||exonKey(a)-exonKey(b)
                 ||b.S-a.S);
  /* Tiers follow the BAND, not the raw score: the band is what the order was
     built from, so reading the tier off anything else lets the two contradict
     each other on screen - which is exactly what happened when tiers were
     computed from the score alone. */
  const ranked=out.filter(g=>!setAside(g));
  let tier=0, anchorBand=null, anchorRisk=null;
  ranked.forEach(g=>{
    const rk=risky(g);
    if(anchorBand===null||g.band!==anchorBand||rk!==anchorRisk){
      tier++; anchorBand=g.band; anchorRisk=rk; }
    g.tier=tier;
  });
  S.tieMax=tier;
  let k=0; out.forEach(g=>{ if(!setAside(g)) g.finalRank=++k; });

  /* The chip colour is RELATIVE, like the score itself. At the default floor
     every guide on a real exon carries an exonic site - 17 of 17 in a real
     PTEN export - so colouring all of them warns about nothing and talks the
     reader out of every candidate. Only the worst is coloured.

     Two scopes, not one, and that is deliberate. The worst site of the whole
     ranking can sit on a backup nobody will order, and then the top of the
     table goes grey again and says nothing about the guides actually being
     proposed. So the worst among the guides offered to order is coloured too,
     when it is not already the global one. The tooltip says which is which;
     without that the two chips would look like one claim.

     Computed here, after finalRank, because "offered to order" IS finalRank.
     Ranked guides only: a row G1 rejected renders "écarté G1" and no exonic
     chip at all, so letting it hold the maximum left the whole table grey -
     reported on a real run, TUBB6 at 0.55 leading the list with
     nothing coloured. */
  { const seen=out.filter(g=>!setAside(g));
    const maxOf=rs=>rs.reduce((m,g)=>Math.max(m,g.exonWorst==null?-1:g.exonWorst),-1);
    const top=maxOf(seen);
    const topPick=maxOf(seen.filter(g=>g.finalRank<=S.cfg.n));
    out.forEach(g=>{
      const v=(!setAside(g)&&g.exonWorst!=null)?g.exonWorst:null;
      g.exonTop     = v!=null&&top>0&&v===top;
      g.exonTopPick = !g.exonTop&&v!=null&&topPick>0&&v===topPick
                      &&g.finalRank<=S.cfg.n;
    });
  }
  SORT.final=null;
  /* A new ranking can drop or reorder the guide chosen from the previous one. */
  document.dispatchEvent(new CustomEvent("validate:reset"));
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
