/* tools/validate-eff.mjs - does what this tool computes agree with MEASURED
 * cutting efficiency?
 *
 * The Method lists this as the project's main gap: "aucune efficacite mesuree
 * ne remonte vers le score ... les poids de la formule restent defendables
 * sans etre valides". That was framed as feedback to wait for from users. It
 * need not be: the measurements are already published. Haeussler et al. 2016
 * assembled them to evaluate the predictors this tool relies on, and the
 * tables are public.
 *
 * So this harness answers, on published data and with the SHIPPED modules:
 *
 *   1. Does our Bae out-of-frame implementation agree with CRISPOR's, at
 *      scale and on real sequence? They are the same model read at different
 *      positions - CRISPOR splits at the first base of the PAM, we split at
 *      the double-strand break three nucleotides upstream - so they must
 *      correlate strongly and must NOT be identical. Both halves are the
 *      claim js/io/crispor.js makes in prose; this measures it.
 *
 *   2. How well does the S score rank guides by measured activity? The CFD
 *      term cannot be computed here - it needs a genome-wide alignment - so
 *      scoreSet runs with cfd missing, which is not a special case: it is
 *      exactly what the shipped code does when a pasted Guides file carries
 *      no CFD column, and scoreSet renormalises the remaining weights.
 *
 *   3. Does the tool's own warning hold? The Method says Rule Set 2 was
 *      trained on U6 lentiviral screens and does not transfer to T7 in-vitro
 *      transcription in fish embryos. If that is true, the same score that
 *      ranks on the U6 sets must collapse on the T7 ones. A validation that
 *      only confirms where the tool claims to work has not been tested.
 *
 * The data is NOT vendored: crisporPaper carries no licence, so redistributing
 * its tables here would be a licence nobody granted. Clone it and point this
 * script at effData/ instead. The commit the published numbers came from is
 * recorded in VALIDATION.md, so the run is reproducible.
 *
 *   git clone https://github.com/maximilianh/crisporPaper
 *   node tools/validate-eff.mjs --data=crisporPaper/effData
 */
import {readFileSync, existsSync} from "fs";
import {GC, RC, baeOOF} from "../js/bio/seq.js";
import {scoreSet, VALIDATION, WEIGHTS} from "../js/bio/score.js";
import {GC_COMFORT} from "../js/bio/nucleases.js";
/* The statistics live in tools/stats.mjs so that `npm run check` can test
   them: this harness needs a dataset that is deliberately not vendored, so
   nothing here is ever run by the standard suite. */
import {auc, ranks, spearman} from "./stats.mjs";

const arg=k=>{const a=process.argv.find(x=>x.startsWith("--"+k+"="));return a?a.slice(k.length+3):null;};
/* The default is tried in both spellings the clone can land in: the
   documented command above clones "crisporPaper" with a capital P, while the
   default here was lowercase - on a case-sensitive filesystem the documented
   path missed the default, on the one harness whose numbers are published to
   readers. */
/* --optional: say so and exit 0 when the dataset is not here. The data is
   deliberately not vendored (crisporPaper carries no licence), so a developer
   who has not cloned it must still be able to run `npm run check` - but the
   harness has to be IN that script, because it is the only one whose figures
   are published to readers and it sat outside every run. */
const OPTIONAL=process.argv.includes("--optional");
const DIR=arg("data")||["../maximilianh/crisporPaper/effData",
                        "../maximilianh/crisporpaper/effData",
                        "crisporPaper/effData","crisporpaper/effData"]
                       .find(d=>existsSync(d))
          ||"../maximilianh/crisporPaper/effData";
if(!existsSync(DIR)){
  const msg=`validate-eff: dataset not found at ${DIR}`;
  if(OPTIONAL){ console.log(msg+" - skipped (clone crisporPaper to run it)"); process.exit(0); }
  console.error(msg+"\n  git clone https://github.com/maximilianh/crisporPaper\n"
    +"  node tools/validate-eff.mjs --data=crisporPaper/effData");
  process.exit(1);
}

/* U6-expressed screens in mammalian cells - the context Rule Set 2 was
   trained in, and the context this tool is for. */
const U6=["doench2016_hg19","doench2014-Hs","wang2015_hg19",
          "hart2016-Hct1161lib1Avg","xu2015TrainHl60","xu2015TrainKbm7",
          "chari2015Train293T"];

/* Direction of the measurement, per dataset, and it is TWO questions.

   A dropout screen reports a log fold change: an effective guide kills the
   cell, so the number goes DOWN. Read as if higher meant better, such a set
   gives a negative correlation - which is what the first run of this harness
   produced for xu2015.

   ORIENT is the direction that makes "higher = more active", which is what
   every figure reported here needs. Three of these files are dropout screens
   and only two of them were negated before they were written:

     xu2015Train*      stored as the raw fold change; crisporPaper negates
                       every dataset whose name starts "xu2015Train" at
                       scoring time (annotateOffs.py:1860, "inverse sign ->
                       higher = better"), which is what covers BOTH of these.
                       Its figure axis reads "-log2 sgRNA fold change" for
                       Hl60 (compEffScores.py:195); the Kbm7 plot is
                       commented out at :252, so that line is evidence for
                       Hl60 only and the negation rule is what carries Kbm7.
     hart2016          negated by its own converter (effData/hart2016/
                       convert2.py:33, str(-float(foldChange))) - already the
                       right way round in the file, median +2.27.
     wang2015_hg19     stored as log2(final)-log2(init) and filtered to
                       ESSENTIAL genes only (effData/wang2015/convert.py:42
                       and :58), median -2.35, and negated nowhere. Its axis
                       reads plainly "Log-Fold Change" (compEffScores.py:201).

   So wang2015 is the same experiment as hart2016 with the opposite sign, and
   reading it unoriented is what produced a published Spearman of -0.168 for
   a predictor that scores +0.369 on the other. */
const ORIENT={xu2015TrainHl60:-1, xu2015TrainKbm7:-1, wang2015_hg19:-1};

/* THEIRS is the other question: what crisporPaper's own pipeline did, which
   is what its published table reports. It negates xu2015Train and nothing
   else. The anchor below has to be compared under THEIR convention or this
   harness would "fail" to reproduce a number it reproduces exactly - and the
   one dataset where the two maps differ is the finding, not an error. */
const THEIRS={xu2015TrainHl60:-1, xu2015TrainKbm7:-1};

/* Their published Spearman for the Fusi/Doench score, read from
   out/effScoreComp.tsv at the commit recorded in VALIDATION.md. Not data:
   eight numbers kept as the ANCHOR of this harness. Reproducing them says
   that locating the 23mer in the context, placing the cut and reading the
   columns were all done the way the evaluation did - and a harness that
   cannot reproduce a published number has no business publishing a new one. */
const PUBLISHED={
  "xu2015TrainHl60":0.485, "doench2014-Hs":0.657, "chari2015Train293T":0.381,
  "wang2015_hg19":-0.168, "hart2016-Hct1161lib1Avg":0.369,
  "morenoMateos2015":0.120, "varshney2015":0.219, "gagnon2014":0.104,
  "farboud2015":0.541
};
/* T7 in-vitro transcription, fish and worm embryos - where the Method says
   the model does NOT transfer. The negative control. */
const T7=["morenoMateos2015","varshney2015","gagnon2014","farboud2015"];

function readTab(f){
  const lines=readFileSync(f,"utf8").split(/\r?\n/).filter(l=>l.trim());
  const h=lines[0].split("\t");
  return lines.slice(1).map(l=>{
    const c=l.split("\t"); const o={};
    h.forEach((k,i)=>{o[k]=c[i];}); return o;
  });
}
const num=v=>{const x=parseFloat(v);return isFinite(x)?x:null;};

/* The 20 nt spacer, the PAM and the cut, located inside the 100 bp context.
   Taken from the context rather than from coordinates: the cut is three bases
   5' of the PAM on the protospacer strand, and that is the only position our
   Bae implementation is defined at. Both strands are searched because the
   table stores the protospacer as read, not as it sits in the context. */
function locate(longSeq,seq){
  const L=String(longSeq||"").toUpperCase().replace(/[^ACGT]/g,"");
  let s=String(seq||"").toUpperCase().replace(/[^ACGT]/g,"");
  if(s.length>23) s=s.slice(0,23);
  const sp=s.length>=23?s.slice(0,20):s;
  for(const [hay,strand] of [[L,"+"],[RC(L),"-"]]){
    const i=hay.indexOf(sp);
    if(i<0) continue;
    if(i+23>hay.length) continue;
    const pam=hay.slice(i+20,i+23);
    if(!/^.GG$/.test(pam)) continue;
    return {ctx:hay, spacer:sp, pam, cut:i+17, strand};
  }
  return null;
}

const out=[];
function run(name){
  const f=DIR+"/"+name+".scores.tab";
  if(!existsSync(f)) return {name,skip:"no file"};
  const rows=readTab(f);
  const keep=[];
  let placed=0;
  for(const r of rows){
    const raw=num(r.modFreq);
    if(raw==null) continue;
    const mod=raw*(ORIENT[name]||1);
    const loc=locate(r.longSeq100Bp,r.seq);
    if(!loc) continue;
    placed++;
    const ours=baeOOF(loc.ctx,loc.cut);
    keep.push({mod, rs2:num(r.fusi), theirOof:num(r.oof), oof:ours,
               spacer:loc.spacer,
               gc:GC(loc.spacer), tttt:/TTTT/.test(loc.spacer)});
  }
  if(keep.length<30) return {name,skip:`only ${keep.length} placed of ${rows.length}`};
  if(new Set(keep.map(k=>k.mod)).size<3)
    return {name,skip:`measured activity is constant (${keep.length} rows) - nothing to rank`};
  /* The SHIPPED scorer, with cfd missing - the same path the site takes when
     a pasted Guides file carries no CFD column. */
  const S=scoreSet(keep.map(k=>({rs2:k.rs2,cfd:null,oof:k.oof}))).scores;
  const mod=keep.map(k=>k.mod);
  const band=keep.filter(k=>k.gc>=GC_COMFORT[0]&&k.gc<=GC_COMFORT[1]).map(k=>k.mod);
  const outside=keep.filter(k=>k.gc<GC_COMFORT[0]||k.gc>GC_COMFORT[1]).map(k=>k.mod);
  const med=v=>{const s=v.slice().sort((a,b)=>a-b);return s.length?s[Math.floor(s.length/2)]:null;};
  return {
    name, n:keep.length, placed, total:rows.length,
    spacers:keep.map(k=>k.spacer),
    rs2:spearman(mod,keep.map(k=>k.rs2)),
    oofOurs:spearman(mod,keep.map(k=>k.oof)),
    oofTheirs:spearman(mod,keep.map(k=>k.theirOof)),
    S:spearman(mod,S),
    port:spearman(keep.map(k=>k.oof),keep.map(k=>k.theirOof)),
    identical:keep.filter(k=>k.oof!=null&&k.theirOof!=null
                            &&Math.abs(k.oof-k.theirOof)<0.5).length,
    bothOof:keep.filter(k=>k.oof!=null&&k.theirOof!=null).length,
    gcIn:band.length, gcOut:outside.length,
    gcInMed:med(band), gcOutMed:med(outside), gcAuc:auc(band,outside),
    anchored:PUBLISHED[name]!=null
  };
}

const f=v=>v==null?"   -  ":(v.rho>=0?" ":"")+v.rho.toFixed(3);
console.log(`weights ${JSON.stringify(WEIGHTS)}  (cfd absent here: needs a genome-wide search)`);
console.log(`data ${DIR}\n`);
for(const [label,list] of [["U6 lentiviral screens, mammalian cells",U6],
                           ["T7 in vitro, fish and worm embryos (negative control)",T7]]){
  console.log(label);
  console.log("  dataset                       n      rs2     oof      S   | port rho  identical");
  for(const name of list){
    const r=run(name); out.push(r);
    if(r.skip){ console.log(`  ${name.padEnd(24)} SKIP ${r.skip}`); continue; }
    /* A row the published table does not cover is marked, and left out of
       the means: this harness may read an aggregate differently from the
       evaluation that produced it, and a mean is exactly where that would
       hide. Printing it unmarked beside anchored rows would lend it their
       credibility. */
    console.log(`  ${(r.name+(r.anchored?"":" *")).padEnd(26)} ${String(r.n).padStart(5)} `
      +`${f(r.rs2)} ${f(r.oofOurs)} ${f(r.S)}  | ${f(r.port)}  `
      +`${r.identical}/${r.bothOof}`);
  }
  console.log("");
}
const ok=out.filter(r=>!r.skip);
/* Means over the ANCHORED datasets only. An unanchored set may be an
   aggregate this harness reads differently from the evaluation that made it,
   and a mean is exactly where such a difference would hide. */
const u6=ok.filter(r=>U6.includes(r.name)&&r.anchored);
const t7=ok.filter(r=>T7.includes(r.name)&&r.anchored);
const loose=ok.filter(r=>!r.anchored).map(r=>r.name);
/* A dataset whose correlation came back null - fewer than eight pairs, or a
   constant column - is DROPPED from the mean, not counted as a zero. Adding
   0 to the numerator while leaving 1 in the denominator would report a mean
   of four correlations and a zero under a label saying five, which is the
   same shape as the isFinite(null) defect this project fixed one level up in
   tools/stats.mjs. Not live on this data; latent is how that one started. */
const avg=(l,k)=>{
  const v=l.map(r=>r[k]&&r[k].rho).filter(x=>Number.isFinite(x));
  return v.length?v.reduce((s,x)=>s+x,0)/v.length:null;
};
/* The anchor. Before any new number is believed, the harness has to land on
   the published one for the score the evaluation already measured. */
console.log("* not covered by the published table: reported, never averaged.\n");
console.log("Against the published evaluation (Fusi/Doench Spearman):");
let worst=0, checked=0;
for(const r of ok){
  const want=PUBLISHED[r.name];
  if(want==null||!r.rs2) continue;
  /* Spearman is antisymmetric in the sign of one variable, so reading the
     same series under their convention is one multiplication. */
  const flip=(ORIENT[r.name]||1)/(THEIRS[r.name]||1);
  const mine=r.rs2.rho*flip;
  const d=Math.abs(mine-want); worst=Math.max(worst,d); checked++;
  console.log(`  ${r.name.padEnd(24)} published ${want>=0?" ":""}${want.toFixed(3)}`
    +`   here ${(mine>=0?" ":"")+mine.toFixed(3)}   delta ${d.toFixed(4)}`
    +(flip<0?"   (read the other way here - see ORIENT)":""));
}
console.log(`  ${checked} datasets checked, largest deviation ${worst.toFixed(4)}`
  +(worst<0.01?"  - the pipeline reproduces the published evaluation":
               "  - DOES NOT REPRODUCE: do not publish these numbers"));
console.log("");
console.log(`guides placed: ${ok.reduce((s,r)=>s+r.n,0)} of ${ok.reduce((s,r)=>s+r.total,0)}`);
const nOf=l=>l.reduce((s,r)=>s+r.n,0);
/* MEASURED, not assumed: spearman() drops any pair where either side is not a
   finite number and reports the count it actually used. nOf() sums the guides
   that were PLACED, which is a different number the moment one of them has no
   score - and the figure printed beside a correlation has to be the one the
   correlation was computed over. */
const nUsed=(l,k)=>l.reduce((s,r)=>s+((r[k]&&r[k].n)||0),0);

/* WEIGHTED by the number of guides, beside the unweighted mean the page
   publishes. An independent review pointed out that a mean of per-dataset
   correlations printed next to a guide COUNT invites the reader to take it
   for a correlation over those guides, and that the two differ most exactly
   where it matters: farboud2015 (n=50, rho 0.54) carries the same weight as
   morenoMateos2015 (n=1020, rho 0.12). Both are now measured, and the page
   says which is which. */
const wavg=(l,k)=>{
  const u=l.filter(r=>r[k]&&r[k].n);
  const tot=u.reduce((s,r)=>s+r[k].n,0);
  return tot?u.reduce((s,r)=>s+r[k].n*r[k].rho,0)/tot:NaN;
};
/* DISTINCT sequences, across every dataset: two of the eleven are the same
   guides read in a second cell line, so the observation count is not a guide
   count. VALIDATION.md said so; the Method page said "guides". Measured here
   rather than taken from the prose. */
const distinct=new Set();
ok.forEach(r=>(r.spacers||[]).forEach(x=>distinct.add(x)));
const nDistinct=distinct.size;
/* WHERE the duplication comes from. The page says "because two of the
   datasets are the same guides read in a second cell line" - true for the
   largest share, but not the whole of it: independent screens overlap too.
   Measured rather than asserted, so the sentence can say "mostly". */
const dupTotal=nOf(ok)-nDistinct;
const seenOnce=new Set(), seenTwice=new Set();
ok.forEach(r=>(r.spacers||[]).forEach(x=>{
  if(seenOnce.has(x)) seenTwice.add(x); else seenOnce.add(x); }));
const pairDup=(()=>{
  const a=ok.find(r=>r.name==="xu2015TrainHl60"), b=ok.find(r=>r.name==="xu2015TrainKbm7");
  if(!a||!b) return 0;
  const B=new Set(b.spacers||[]);
  return (a.spacers||[]).filter(x=>B.has(x)).length;
})();
/* The smallest out-of-band group behind the G3 figure. Two of the eight are
   single digits and carry the same weight as a group of 355. */
const gcOut=ok.filter(r=>r.gcAuc!=null).map(r=>r.gcOut).sort((a,b)=>a-b);
console.log(`mean Spearman over ANCHORED sets only`
  +(loose.length?`  (left out of the means: ${loose.join(", ")})`:""));
console.log(`  duplicated observations: ${dupTotal}  (the xu cell-line pair accounts`
  +` for ${pairDup}; the rest are overlaps between independent screens)`);
console.log(`  distinct guide sequences across all ${ok.length} sets: ${nDistinct}`
  +`   (observations: ${nOf(ok)})`);
console.log(`  smallest out-of-band group behind the GC figure: ${gcOut[0]}`
  +`   (groups: ${gcOut.join(", ")})`);
console.log(`  U6, ${u6.length} sets, ${nOf(u6)} guides : rs2 ${avg(u6,"rs2").toFixed(3)}`
  +`   S ${avg(u6,"S").toFixed(3)}   oof alone ${avg(u6,"oofOurs").toFixed(3)}`);
console.log(`  T7, ${t7.length} sets, ${nOf(t7)} guides : rs2 ${avg(t7,"rs2").toFixed(3)}`
  +`   S ${avg(t7,"S").toFixed(3)}   oof alone ${avg(t7,"oofOurs").toFixed(3)}`);
console.log(`  the SAME means weighted by guide count:`
  +`  U6 rs2 ${wavg(u6,"rs2").toFixed(3)}  S ${wavg(u6,"S").toFixed(3)}`
  +`   |  T7 rs2 ${wavg(t7,"rs2").toFixed(3)}  S ${wavg(t7,"S").toFixed(3)}`);
/* The term that pays for itself, or does not. S carries OOF at weight 24 of
   100; if adding it never improves the ranking against a measurement, that is
   worth knowing even though OOF was never meant to predict cutting. */
const helps=u6.concat(t7).filter(r=>r.S&&r.rs2&&r.S.rho>r.rs2.rho);
console.log(`  adding the out-of-frame term improves the ranking on `
  +`${helps.length} of ${u6.length+t7.length} anchored sets`
  +`  (mean cost ${(avg(u6.concat(t7),"rs2")-avg(u6.concat(t7),"S")).toFixed(3)} Spearman)`);
console.log("\nGate G3, GC band 35-75 %. P(a guide inside beats one outside):");
const aucs=[];
for(const r of ok){
  if(r.gcAuc==null){ console.log(`  ${r.name.padEnd(24)} no guide outside the band`); continue; }
  aucs.push(r.gcAuc);
  console.log(`  ${r.name.padEnd(24)} in ${String(r.gcIn).padStart(5)} med `
    +`${r.gcInMed.toFixed(3)}   out ${String(r.gcOut).padStart(4)} med `
    +`${r.gcOutMed.toFixed(3)}   P ${r.gcAuc.toFixed(3)}`);
}
if(aucs.length) console.log(`  ${aucs.filter(a=>a>0.5).length} of ${aucs.length} `
  +`datasets above 0.5, mean ${(aucs.reduce((s,a)=>s+a,0)/aucs.length).toFixed(3)}`);

/* The port claim, in one line: same model, different split position. It must
   correlate strongly and must NOT be identical, and js/io/crispor.js says so
   in prose a few lines from the code that depends on it. */
const ports=ok.filter(r=>r.port).map(r=>r.port.rho);
const idPct=100*ok.reduce((s,r)=>s+r.identical,0)/ok.reduce((s,r)=>s+r.bothOof,0);
console.log(`\nOur Bae out-of-frame against CRISPOR's, ${ok.length} datasets:`);
console.log(`  Spearman ${Math.min(...ports).toFixed(3)} to ${Math.max(...ports).toFixed(3)}`
  +`, and ${idPct.toFixed(1)} % of values agree to within 0.5 point`);
console.log(`  same model, read at different positions - which is what`);
console.log(`  js/io/crispor.js claims and this measures.`);

/* The published figures, checked against this run. js/bio/score.js carries
   them because the Method page states them, and a number on a page that no
   longer matches the measurement behind it is the defect tools/prose.mjs
   exists to catch - one level up. Tolerance is half a display unit: the
   constants are stored at the precision they are shown at, so that the
   sentence and the constant are the same number and not two roundings. */
console.log("\nAgainst the figures js/bio/score.js publishes:");
const near=(a,b,tol)=>a!=null&&b!=null&&Math.abs(a-b)<=tol;
const CHECK=[
  ["guides",   ok.reduce((s,r)=>s+r.n,0),      VALIDATION.guides,   0.5],
  ["anchor",   checked,                        VALIDATION.anchor,   0.5],
  ["u6Sets",   u6.length,                      VALIDATION.u6Sets,   0.5],
  ["u6Guides", nOf(u6),                        VALIDATION.u6Guides, 0.5],
  /* The same count, arrived at the other way: what spearman() actually
     ranked. Measured as equal on crisporPaper 33a8225 (11405 and 1283), so
     the published figure counts nothing the correlation did not see - and if
     a data refresh ever brings in a guide with no score, these two rows
     disagree and the run says so instead of printing a number that quietly
     covers more guides than the rho beside it. */
  ["u6GuidesRanked", nUsed(u6,"S"),            VALIDATION.u6Guides, 0.5],
  ["u6Rs2",    avg(u6,"rs2"),                  VALIDATION.u6Rs2,    0.005],
  ["u6S",      avg(u6,"S"),                    VALIDATION.u6S,      0.005],
  ["t7Sets",   t7.length,                      VALIDATION.t7Sets,   0.5],
  ["t7Guides", nOf(t7),                        VALIDATION.t7Guides, 0.5],
  ["t7GuidesRanked", nUsed(t7,"S"),            VALIDATION.t7Guides, 0.5],
  ["t7Rs2",    avg(t7,"rs2"),                  VALIDATION.t7Rs2,    0.005],
  ["t7S",      avg(t7,"S"),                    VALIDATION.t7S,      0.005],
  ["oofHelps", helps.length,                   VALIDATION.oofHelps, 0.5],
  ["oofOf",    u6.length+t7.length,            VALIDATION.oofOf,    0.5],
  ["oofCost",  avg(u6.concat(t7),"rs2")-avg(u6.concat(t7),"S"),
                                               VALIDATION.oofCost,  0.005],
  ["sets",     ok.length,                      VALIDATION.sets,     0.5],
  ["distinct", nDistinct,                      VALIDATION.distinct, 0.5],
  ["excluded", ok.length-(u6.length+t7.length),VALIDATION.excluded, 0.5],
  ["u6Rs2W",   wavg(u6,"rs2"),                 VALIDATION.u6Rs2W,   0.005],
  ["u6SW",     wavg(u6,"S"),                   VALIDATION.u6SW,     0.005],
  ["t7Rs2W",   wavg(t7,"rs2"),                 VALIDATION.t7Rs2W,   0.005],
  ["t7SW",     wavg(t7,"S"),                   VALIDATION.t7SW,     0.005],
  ["gcOutMin", gcOut[0],                       VALIDATION.gcOutMin, 0.5],
  ["gcOutMax", gcOut[gcOut.length-1],          VALIDATION.gcOutMax, 0.5],
  ["gcSets",   aucs.length,                    VALIDATION.gcSets,   0.5],
  ["gcWin",    aucs.reduce((s,a)=>s+a,0)/aucs.length, VALIDATION.gcWin, 0.005],
  ["portLo",   Math.min(...ports),             VALIDATION.portLo,   0.005],
  ["portHi",   Math.max(...ports),             VALIDATION.portHi,   0.005],
  ["portSame", idPct,                          VALIDATION.portSame, 0.05]
];
let drift=0;
for(const [k,got,want,tol] of CHECK){
  const good=near(got,want,tol);
  if(!good) drift++;
  console.log(`  ${good?"ok  ":"DRIFT"} ${k.padEnd(9)} measured `
    +`${typeof got==="number"?got.toFixed(k.match(/Sets|Guides|Helps|Of|anchor|guides|sets/)?0:3):got}`
    +`   published ${want}`);
}
console.log(drift
  ? `\n${drift} figure(s) in js/bio/score.js no longer match this run.`
  : `\nEvery figure the Method states is the one this run measured.`);
process.exit(drift?1:0);
