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

const arg=k=>{const a=process.argv.find(x=>x.startsWith("--"+k+"="));return a?a.slice(k.length+3):null;};
const DIR=arg("data")||"../maximilianh/crisporpaper/effData";

/* U6-expressed screens in mammalian cells - the context Rule Set 2 was
   trained in, and the context this tool is for. */
const U6=["doench2016_hg19","doench2014-Hs","wang2015_hg19",
          "hart2016-Hct1161lib1Avg","xu2015TrainHl60","xu2015TrainKbm7",
          "chari2015Train293T"];

/* Direction of the measurement, per dataset. A dropout screen reports a log
   fold change: an EFFECTIVE guide kills the cell, so the number goes DOWN.
   Reading those files as if higher meant better turns a correlation of +0.49
   into -0.49 - which is what the first run of this harness produced, and the
   reason it is not published that way.
   Not inferred: the authors' own figure for these two sets is labelled
   "-log2 sgRNA fold change" (compEffScores.py:195,251), and their published
   table gives +0.485, which is what this orientation reproduces. */
const ORIENT={xu2015TrainHl60:-1, xu2015TrainKbm7:-1, xu2015TrainMEsc:-1};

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

/* Spearman: rank both, average tied ranks, Pearson on the ranks. */
function ranks(v){
  const idx=v.map((x,i)=>[x,i]).sort((a,b)=>a[0]-b[0]);
  const r=new Array(v.length);
  for(let i=0;i<idx.length;){
    let j=i; while(j+1<idx.length&&idx[j+1][0]===idx[i][0]) j++;
    const avg=(i+j)/2+1;
    for(let k=i;k<=j;k++) r[idx[k][1]]=avg;
    i=j+1;
  }
  return r;
}
function spearman(a,b){
  const pair=a.map((x,i)=>[x,b[i]]).filter(([x,y])=>isFinite(x)&&isFinite(y));
  if(pair.length<8) return null;
  const ra=ranks(pair.map(p=>p[0])), rb=ranks(pair.map(p=>p[1]));
  const n=ra.length, m=k=>k.reduce((s,x)=>s+x,0)/n;
  const ma=m(ra), mb=m(rb);
  let num=0,da=0,db=0;
  for(let i=0;i<n;i++){ const x=ra[i]-ma, y=rb[i]-mb; num+=x*y; da+=x*x; db+=y*y; }
  return (da&&db)?{rho:num/Math.sqrt(da*db),n}:null;
}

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
  /* How often a guide inside the GC band out-performs one outside it, over
     every pair - the common-language effect size behind Mann-Whitney. 0.5 is
     "the band separates nothing"; a median comparison alone cannot say that.
     Ties count as half, which is what the statistic does. */
  const auc=(a,b)=>{
    if(!a.length||!b.length) return null;
    const rk=ranks(a.concat(b)), sa=rk.slice(0,a.length).reduce((s,x)=>s+x,0);
    return (sa-a.length*(a.length+1)/2)/(a.length*b.length);
  };
  return {
    name, n:keep.length, placed, total:rows.length,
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
const avg=(l,k)=>l.length?l.reduce((s,r)=>s+(r[k]?r[k].rho:0),0)/l.length:null;
/* The anchor. Before any new number is believed, the harness has to land on
   the published one for the score the evaluation already measured. */
console.log("* not covered by the published table: reported, never averaged.\n");
console.log("Against the published evaluation (Fusi/Doench Spearman):");
let worst=0, checked=0;
for(const r of ok){
  const want=PUBLISHED[r.name];
  if(want==null||!r.rs2) continue;
  const d=Math.abs(r.rs2.rho-want); worst=Math.max(worst,d); checked++;
  console.log(`  ${r.name.padEnd(24)} published ${want>=0?" ":""}${want.toFixed(3)}`
    +`   here ${f(r.rs2)}   delta ${d.toFixed(4)}`);
}
console.log(`  ${checked} datasets checked, largest deviation ${worst.toFixed(4)}`
  +(worst<0.01?"  - the pipeline reproduces the published evaluation":
               "  - DOES NOT REPRODUCE: do not publish these numbers"));
console.log("");
console.log(`guides placed: ${ok.reduce((s,r)=>s+r.n,0)} of ${ok.reduce((s,r)=>s+r.total,0)}`);
const nOf=l=>l.reduce((s,r)=>s+r.n,0);
console.log(`mean Spearman over ANCHORED sets only`
  +(loose.length?`  (left out of the means: ${loose.join(", ")})`:""));
console.log(`  U6, ${u6.length} sets, ${nOf(u6)} guides : rs2 ${avg(u6,"rs2").toFixed(3)}`
  +`   S ${avg(u6,"S").toFixed(3)}   oof alone ${avg(u6,"oofOurs").toFixed(3)}`);
console.log(`  T7, ${t7.length} sets, ${nOf(t7)} guides : rs2 ${avg(t7,"rs2").toFixed(3)}`
  +`   S ${avg(t7,"S").toFixed(3)}   oof alone ${avg(t7,"oofOurs").toFixed(3)}`);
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
  ["u6Rs2",    avg(u6,"rs2"),                  VALIDATION.u6Rs2,    0.005],
  ["u6S",      avg(u6,"S"),                    VALIDATION.u6S,      0.005],
  ["t7Sets",   t7.length,                      VALIDATION.t7Sets,   0.5],
  ["t7Guides", nOf(t7),                        VALIDATION.t7Guides, 0.5],
  ["t7Rs2",    avg(t7,"rs2"),                  VALIDATION.t7Rs2,    0.005],
  ["t7S",      avg(t7,"S"),                    VALIDATION.t7S,      0.005],
  ["oofHelps", helps.length,                   VALIDATION.oofHelps, 0.5],
  ["oofOf",    u6.length+t7.length,            VALIDATION.oofOf,    0.5],
  ["oofCost",  avg(u6.concat(t7),"rs2")-avg(u6.concat(t7),"S"),
                                               VALIDATION.oofCost,  0.005],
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
    +`${typeof got==="number"?got.toFixed(k.match(/Sets|Guides|Helps|Of|anchor|guides/)?0:3):got}`
    +`   published ${want}`);
}
console.log(drift
  ? `\n${drift} figure(s) in js/bio/score.js no longer match this run.`
  : `\nEvery figure the Method states is the one this run measured.`);
process.exit(drift?1:0);
