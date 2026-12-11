/* Unit tests for the design rules. No network, no DOM.
   Run:  node tools/test.mjs
   Every assertion here exists because a specific rule changed and the change
   had to be shown to do what was claimed. */
/* ===================== MIRROR DEBT, measured 2026-10-16 ==================
 * Nine blocks in this file re-implement production logic locally instead of
 * calling it. Their section headers below are prefixed MIRROR so the suite's
 * own output says so.
 *
 * HOW MANY assertions this actually costs: 15, measured by mutation on
 * 2026-10-16 - each local helper was broken in turn and the failures counted.
 *   gene 1 | risky/cmp 2 | floorOf 2 | homoFor 6 | pe3ok 1 | offBand 1 | label 2
 * Counting the assertions INSIDE the labelled sections gives 51, and counting
 * them by grepping for helper names gives anything from 26 to 64 depending on
 * the regex - three of my own attempts were wrong before the mutation settled
 * it. 15 is the number; the others measure something else.
 *
 * In every one of the nine, the production function is NOT EXPORTED: it is
 * inline in a DOM-bound entry point (parseCrispor, designPrime, designBase,
 * renderFinal) or in a non-exported helper (parseOfftargets). The suite does
 * not mirror out of laziness; it mirrors because the code is not factored to
 * be called. Fixing it means extracting pure functions, which is a refactor,
 * not a test change.
 *
 *   test.mjs:99      gene()        -> js/io/crispor.js:128     (parseOfftargets)
 *   test.mjs:102-103 risky(), cmp()-> js/io/crispor.js:270     (parseCrispor)
 *   test.mjs:184     floorOf()     -> js/ui/render.js:385      (renderFinal)
 *   test.mjs:218     assign()      -> js/io/crispor.js:278     (parseCrispor)
 *   test.mjs:242     homoFor()     -> js/tabs/prime.js:263     (designPrime)
 *   test.mjs:277     fits()        -> js/tabs/prime.js:337     (designPrime)
 *   test.mjs:285     pe3ok()       -> js/tabs/prime.js:541     (designPrime)
 *   test.mjs:295     offBand()     -> js/tabs/prime.js:550     (designPrime)
 *   test.mjs:1074    dmax()        -> js/tabs/prime.js:283     (designPrime)
 *   test.mjs:1084    rows()        -> js/tabs/prime.js:333-337 (designPrime)
 *   test.mjs:768     label()       -> js/tabs/base.js:135-136  (designBase)
 *
 * Line numbers re-derived in the working tree on 2026-10-16, after the
 * coord()/qty() imports shifted every js/ file by a line. They will drift
 * again; the helper NAMES above are the stable handle.
 *
 * A mirror is still worth keeping until then: it documents the intended rule
 * and it fails if someone edits the copy carelessly. It is just not evidence
 * about what ships, and nothing here should be read as if it were.
 * ======================================================================== */

import {gates, GC_COMFORT, GC_SEVERE, identifySite, NUCLEASES, scanPAM, SPACER_LENGTHS, T_RUN_FAIL, T_RUN_WARN, tRun} from "../js/bio/nucleases.js";
import {allIdx,guideGeom,tRunCell} from "../js/tabs/guide.js";
import {CUT_MARGIN, DEL_HEADROOM, DEL_MAX_BASE, DEL_MIN, EXON_CLEAR, INTRON_KEEP, PAIR_SEP, bestPair, delWindow, minFlankIntron, minPossibleDel, sharedPcr} from "../js/tabs/excision.js";
import {dimer3, PRIMER_GC, primerStats} from "../js/bio/primers.js";
import {TERMS as GTERMS, XL_LEVEL, chip as gchip, legend as glegend, tipEntries as gtips} from "../js/core/glossary.js";
import {tMax, polyRank, typeIIS, nickFromPam, pamDestroyed, RTT_MAX as RTT_MAX_LIVE, PBS_LENGTHS, PE3_MIN, PE3_MAX, PE3_GOOD_MIN} from "../js/tabs/prime.js";
import {BE_EDITOR,BE_WINDOW} from "../js/tabs/base.js";
import {CFD_MIN, TIER_NOISE, VALIDATION, scoreSet, WEIGHTS, setAside, tierTie} from "../js/bio/score.js";
import {chips} from "../js/data/variants.js";
import {existsSync, readFileSync, readdirSync} from "fs";
import {execFileSync} from "child_process";
import {buildHash,storedVersion,pkgVersion} from "./stamp.mjs";
import {sourceFiles} from "./stamp.mjs";
import {shipped as shippedFiles,hashed,ROOT_FILES,TREES,HASHED,SERVED,ext} from "./shipping.mjs";
import {RC as RC2, baeSplit} from "../js/bio/seq.js";
import {T} from "../js/core/i18n.js";
import {generateIndels, validateTarget} from "../js/bio/forecast-gen.js";
import {predictProfile, frameshiftFraction, featureNames} from "../js/bio/forecast-score.js";
import {appliesTo} from "../js/bio/forecast.js";
import {nearNames,aliasOf,locateGene,geneSuggestions} from "../js/data/ucsc.js";
import {ownExport} from "../js/io/crispor.js";
import {fitCols, versionLabel} from "../js/io/export.js";
import {pairFlips, weightSweep} from "./sensitivity.mjs";
import {CATALOGUE, EXON_PAD, NMD_PENULT_NT, POS_FLAT, PRIOR_ASM} from "../js/bio/model.js";
import {exonLabels} from "../js/ui/map.js";
import {G_POSSIBLE, G_TOO_LONG} from "../js/bio/gdna.js";   // TA_QPCR/TM_MARGIN arrivent deja par le destructuring ligne 382

let n=0,p=0,group="";
const G=t=>{group=t;console.log("\n"+t);};
const ok=(name,c,extra="")=>{n++;console.log("  "+(c?"PASS ":"FAIL ")+name+(c?"":"  "+extra));if(c)p++;};
const eq=(name,got,want)=>ok(name,JSON.stringify(got)===JSON.stringify(want),
  `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
const near=(name,got,want,tol=1e-9)=>ok(`${name}`,Math.abs(got-want)<tol,`got ${got} want ${want}`);

G("T-tract: Pol III terminator, delivery-aware (Gao 2017, Chey 2025)");
eq("tRun counts the longest run",[tRun("AATTTTAA"),tRun("ATTTTTTA"),tRun("ACGACG"),tRun("ATTGTTA")],[4,6,0,2]);
const run=(s,deliv,nuc="wt")=>{const g={spacer:s,pam:"TGG"};gates(g,{deliv,nuc});
  return {f:g.fails,w:g.warns.filter(x=>/^T\d/.test(x)),t:g.tRun,needG:!!g.needG};};
eq("RNP ignores T4",run("GCAGCTTTTAGCAGCTAGCA","rnp"),{f:[],w:[],t:4,needG:false});
eq("RNP ignores T8",run("GCTTTTTTTTAGCAGCTAGC","rnp"),{f:[],w:[],t:8,needG:false});
eq("U6 warns at T4",run("GCAGCTTTTAGCAGCTAGCA","u6"),{f:[],w:["T4"],t:4,needG:false});
eq("U6 warns at T5",run("GCAGTTTTTAGCAGCTAGCA","u6"),{f:[],w:["T5"],t:5,needG:false});
eq("U6 eliminates at T6",run("GCAGTTTTTTAGCAGCTAGC","u6"),{f:["T6"],w:[],t:6,needG:false});
ok("U6 flags a non-G first base",run("ACAGCTAGCAGCTAGCAGCT","u6").needG===true);
ok("RNP does not",run("ACAGCTAGCAGCTAGCAGCT","rnp").needG===false);
ok("Cas12a crRNA is exempt from the 5'-G rule",run("ACAGCTAGCAGCTAGCAGCTAGC","u6","cas12a").needG===false);

G("GC: two warning bands, never eliminating");
const mk=pc=>{const k=Math.round(20*pc/100);return "G".repeat(k)+"A".repeat(20-k);};
const g2=s=>{const g={spacer:s,pam:"TGG"};gates(g,{deliv:"rnp",nuc:"wt"});return g;};
ok("50 % is clean",g2(mk(50)).warns.filter(w=>w.startsWith("GC")).length===0);
ok("30 % is the mild band",g2(mk(30)).warns.includes("GC"));
ok("20 % is the severe band",g2(mk(20)).warns.includes("GC!"));
ok("90 % is the severe band",g2(mk(90)).warns.includes("GC!"));
ok("bands are exclusive",!(g2(mk(20)).warns.includes("GC")&&g2(mk(20)).warns.includes("GC!")));
ok("severe GC never eliminates",g2(mk(10)).fails.length===0);
ok("mild GC never eliminates",g2(mk(30)).fails.length===0);

G("Relative scoring across survivors");
eq("weights renormalise to 100",WEIGHTS.rs2+WEIGHTS.cfd+WEIGHTS.oof,100);
let r=scoreSet([{rs2:80,cfd:95,oof:70},{rs2:40,cfd:55,oof:30}]);
near("best of the set is 100",r.scores[0],100,0.01);
near("worst of the set is 0",r.scores[1],0,0.01);
r=scoreSet([{rs2:50,cfd:50,oof:50},{rs2:50,cfd:100,oof:50}]);
near("CFD uses its FULL weight despite the >=50 gate",r.scores[1]-r.scores[0],100,0.01);
r=scoreSet([{rs2:80,cfd:70,oof:50},{rs2:40,cfd:70,oof:50}]);
near("a term constant across survivors is dropped",r.scores[0]-r.scores[1],100,0.01);
near("a missing term does not crash",scoreSet([{rs2:null,cfd:90,oof:60},{rs2:null,cfd:50,oof:20}]).scores[0],100,0.01);
ok("an identical set is flat",scoreSet([{rs2:60,cfd:80,oof:40},{rs2:60,cfd:80,oof:40}]).flat===true);
ok("a single guide is flat",scoreSet([{rs2:60,cfd:80,oof:40}]).flat===true);
/* Two assertions on tiers() lived here. The function is gone: it was the
   score-only tier rule, exported from js/bio/score.js, called by nothing in
   js/, and shipping with the exact bug js/io/crispor.js documents. */

G("MIRROR of crispor.js:128,269 - exonic off-targets: gene name kept, guide demoted");
const gene=d=>d.replace(/^exon[:\s]*/i,"").split(/[\s,;(]/)[0].trim();
eq("locusDesc variants",[gene("exon:KRT5"),gene("exon KRT6A"),gene("exon:SMAD3 (intron 2)"),gene("Exon:CFTR")],
   ["KRT5","KRT6A","SMAD3","CFTR"]);
/* MIRROR of the ranking in js/io/crispor.js. The rule it used to mirror keyed
   on exonic sites at exactly THREE mismatches; it now keys on whether there is
   an exonic site at all, and orders the ones that have one by the CFD of the
   worst, inside a score band. Measured reason: of 230 exonic sites in a real
   PTEN export, 196 are at four mismatches, and the worst site in the file -
   0.670 - sat on a guide the three-mismatch rule called clean. */
const risky=g=>(g.exonN||0)>0?1:0;
const exonKey=g=>g.exonWorst==null?((g.exonN||0)>0?1:0):g.exonWorst;
const NOISE=4;
const bands=rows=>{
  const o=rows.slice().sort((a,b)=>(a.notScored?1:0)-(b.notScored?1:0)
                                 ||(a.gateFail?1:0)-(b.gateFail?1:0)
                                 ||risky(a)-risky(b)||b.S-a.S);
  let band=0,anchor=null,cls=null;
  o.forEach(g=>{ const k=(g.notScored?2:g.gateFail?1:0)+"/"+risky(g);
    if(anchor===null||k!==cls||anchor-g.S>NOISE){band++;anchor=g.S;cls=k;}
    g.band=band; });
  return rows;
};
const cmp=(a,b)=>(a.notScored?1:0)-(b.notScored?1:0)||(a.gateFail?1:0)-(b.gateFail?1:0)
               ||risky(a)-risky(b)||a.band-b.band||exonKey(a)-exonKey(b)||b.S-a.S;
const order=rows=>bands(rows).slice().sort(cmp).map(x=>x.id);

const rows=[{id:"exonic98",S:98,exonN:2,exonWorst:0.4},{id:"clean60",S:60,exonN:0},
            {id:"clean40",S:40,exonN:0},{id:"rejected",S:99,gateFail:"G1"},
            {id:"unscored",S:0,notScored:true},{id:"clean70",S:70,exonN:0}];
const ord=order(rows);
eq("clean guides first, by score",ord.slice(0,3),["clean70","clean60","clean40"]);
ok("a 98-score exonic guide loses to a 40-score clean one",ord.indexOf("clean40")<ord.indexOf("exonic98"),ord.join(" > "));
ok("still ranked above rejected guides",ord.indexOf("exonic98")<ord.indexOf("rejected"));
eq("with no off-targets file, order is pure score",
   order([{id:"a",S:90,exonN:null},{id:"b",S:70,exonN:null}]),["a","b"]);

/* The new half of the rule. Inside the noise band the worst exonic CFD
   decides; outside it the score still does, because a 4-point gap is a real
   difference and a CFD gap must not overturn one. */
eq("inside a score band, the lower worst-exonic CFD comes first",
   order([{id:"bad",S:100,exonN:1,exonWorst:0.67},
          {id:"mild",S:97,exonN:1,exonWorst:0.10}]),
   ["mild","bad"]);
eq("...but a real score gap is never overturned by a CFD gap",
   order([{id:"high",S:100,exonN:1,exonWorst:0.67},
          {id:"low",S:80,exonN:1,exonWorst:0.10}]),
   ["high","low"]);
eq("...and an exonic site the file never scored ranks as the worst possible",
   order([{id:"unscoredSite",S:100,exonN:1,exonWorst:null},
          {id:"scored",S:99,exonN:1,exonWorst:0.90}]),
   ["scored","unscoredSite"]);
/* The guard that matters most here. Writing this as a CONDITION inside the
   comparator - "by score if they differ by more than 4, otherwise by exonic
   CFD" - is intransitive: 10 vs 12 and 12 vs 15 both sit inside the band
   while 10 vs 15 does not, so the answer depends on the sort algorithm. The
   band is therefore computed first, as a key. This asserts the consequence:
   the same guides give the same order whatever sequence they arrive in. */
{
  const base=[{id:"a",S:100,exonN:1,exonWorst:0.5},{id:"b",S:98,exonN:1,exonWorst:0.1},
              {id:"c",S:95,exonN:1,exonWorst:0.9},{id:"d",S:92,exonN:1,exonWorst:0.2},
              {id:"e",S:60,exonN:0},{id:"f",S:59,exonN:1,exonWorst:0.05}];
  const want=order(base.map(x=>({...x})));
  const perms=[];
  for(let i=0;i<24;i++){
    const r=base.map(x=>({...x}));
    for(let j=r.length-1;j>0;j--){ const k=(i*7+j*3+1)%(j+1); [r[j],r[k]]=[r[k],r[j]]; }
    perms.push(order(r).join(","));
  }
  ok("the order does not depend on the sequence the guides arrive in",
     perms.every(p=>p===want.join(",")),
     {want:want.join(","),seen:[...new Set(perms)]});
}

/* The chip colour is relative, like the score: only the worst exonic site is
   coloured, not every guide that has one. At the default floor nearly every
   guide in a real exon carries one - 17 of 17 in the PTEN export - so
   colouring them all warns about nothing.
   Two scopes, because the worst site of the whole ranking can sit on a backup
   nobody will order, and then the guides actually offered say nothing. */
{
  const mark=rs=>{
    const seen=rs.filter(g=>!g.out);
    const maxOf=l=>l.reduce((m,g)=>Math.max(m,g.exonWorst==null?-1:g.exonWorst),-1);
    const top=maxOf(seen), topPick=maxOf(seen.filter(g=>g.rank<=g.n));
    rs.forEach(g=>{
      const v=(!g.out&&g.exonWorst!=null)?g.exonWorst:null;
      g.exonTop=v!=null&&top>0&&v===top;
      g.exonTopPick=!g.exonTop&&v!=null&&topPick>0&&v===topPick&&g.rank<=g.n;
    });
    return rs;
  };
  const row=(id,rank,worst,extra)=>Object.assign({id,rank,n:3,exonWorst:worst},extra);
  const m=mark([row("a",1,0.67),row("b",2,0.10),row("c",3,null)]);
  ok("only the worst exonic site in the list is coloured",
     m[0].exonTop===true&&m[1].exonTop===false&&m[2].exonTop===false,
     m.map(g=>g.id+":"+g.exonTop).join(" "));
  ok("...and when it is already one of the offered guides, no second chip lights up",
     m.every(g=>!g.exonTopPick),m.map(g=>g.id+":"+g.exonTopPick).join(" "));
  ok("...a list with no exonic site colours nothing",
     mark([row("x",1,null),row("y",2,null)]).every(g=>!g.exonTop&&!g.exonTopPick));
  ok("...while a tie at the worst value colours both, not an arbitrary one",
     mark([row("p",1,0.4),row("q",2,0.4)]).every(g=>g.exonTop));
  /* The case option A exists for: the worst site sits on a backup. The top of
     the table must still say which of the offered guides is the one to watch,
     or it goes silent about exactly the guides the reader will order. */
  const far=mark([row("pick1",1,0.12),row("pick2",2,0.30),row("pick3",3,null),
                  row("backup",9,0.80)]);
  ok("...a worst site on a backup still colours that backup",
     far[3].exonTop===true&&!far[3].exonTopPick,far.map(g=>g.id+":"+g.exonTop).join(" "));
  ok("...and the worst among the guides offered to order is coloured as well",
     far[1].exonTopPick===true&&far[1].exonTop===false,
     far.map(g=>g.id+":"+g.exonTopPick).join(" "));
  ok("...but no third chip: the other offered guides stay neutral",
     !far[0].exonTop&&!far[0].exonTopPick&&!far[2].exonTop&&!far[2].exonTopPick,
     far.map(g=>g.id+":"+(g.exonTop||g.exonTopPick)).join(" "));
  /* A guide G1 rejected renders no exonic chip at all, so it must not hold a
     maximum - that left the whole table grey on a real run. */
  const rej=mark([row("kept",1,0.20),row("rejected",null,0.90,{out:true})]);
  ok("...and a rejected guide never takes a colour the table cannot show",
     rej[0].exonTop===true&&rej[1].exonTop===false,
     rej.map(g=>g.id+":"+g.exonTop).join(" "));
}

G("Variant panel: unchecked must not look clean");
ok("unchecked species shows a badge (FR)",/non vérifié/.test(chips({},true)));
ok("unchecked species shows a badge (EN)",/not checked/.test(chips({},false)));
ok("checked and clean shows nothing",chips({snpPam:[],snpSpacer:[],rep:null},true)==="");
ok("a PAM variant still shows",/SNP PAM/.test(chips({snpPam:[{id:"rs1"}],snpSpacer:[],rep:null},true)));

G("Exon position term is continuous, not a staircase");
const src=readFileSync(new URL("../js/bio/model.js",import.meta.url),"utf8");
const body=src.slice(src.indexOf("function posTerm"));
/* The constant is passed IN rather than left to the eval's empty scope: the
   flat optimum is now named (POS_FLAT) so the tooltip that states it in prose
   can interpolate it, and this extraction broke the moment it did. The scope
   is asserted first - an indexOf that misses would slice to the file's last
   character and every assertion below would run on an empty function. */
ok("posTerm was extracted from the module",
   body.indexOf("function posTerm")===0&&body.indexOf("\n}")>40,body.slice(0,40));
const pt=new Function("POS_FLAT",
   body.slice(0,body.indexOf("\n}")+2)+"; return posTerm;")(POS_FLAT);
ok("...and it reads the named flat optimum, not two typed numbers",
   /POS_FLAT\[0\]/.test(body)&&/POS_FLAT\[1\]/.test(body),body.slice(0,160));
const stair=x=>{ if(x>=0.15&&x<=0.55)return 1; if(x>=0.10&&x<0.15)return 0.6;
                 if(x>0.55&&x<=0.68)return 0.6; if(x>=0.05&&x<0.10)return 0.25; return 0; };
near("plateau across the CDS middle",pt(0.30),1);
near("zero at the extreme 5' end",pt(0.02),0);
near("zero at the extreme 3' end",pt(0.80),0);
const jump=(f,h)=>{let m=0;for(let x=0;x<=1;x+=h)m=Math.max(m,Math.abs(f(x+h)-f(x)));return m;};
const j1=jump(pt,0.001), j2=jump(pt,0.0005), s1=jump(stair,0.001), s2=jump(stair,0.0005);
ok(`continuous: halving the step halves the jump (${j1.toFixed(4)} -> ${j2.toFixed(4)})`,Math.abs(j2/j1-0.5)<0.1);
/* A control on the METRIC, not on production: `stair` is a reconstruction of
   behaviour that no longer exists in js/, so this cannot fail from a code
   change - and it is not meant to. It proves the jump ratio above can tell a
   continuous function from a step function at all. Without it, a broken
   metric that returned 0.5 for everything would make the line above pass. */
ok(`control: the jump ratio does discriminate - a step function gives ${s1.toFixed(3)} -> ${s2.toFixed(3)}`,
   Math.abs(s2/s1-0.5)>0.3);
ok("bounded to 0..1",(()=>{for(let x=0;x<=1;x+=0.001)if(pt(x)<0||pt(x)>1)return false;return true;})());

G("Pipeline: AT-rich windows, all seven nucleases");
/* Seeded, like the two primer-yield fixtures below. It used to draw from the
   global unseeded generator, so the counts printed beside these assertions
   changed on every run - 203 candidates one time, 181 the next, SpRY 3980 then
   3979 - on the same code. The
   assertions are relative and passed either way, which is exactly the problem:
   a number that moves on its own cannot be used to compare two versions of the
   code, and this suite's whole method is to compare. */
let aSeed=20261015;
/* Written as a plain LCG, it was not one: aSeed*1103515245 reaches 2.4e18,
   past 2^53, so the low bits were lost in double arithmetic BEFORE the mask
   and the period collapsed to 13 724. At 4000 draws the fixture never
   wrapped and was statistically indistinguishable from random - 0 repeated
   12-mers against 4 for a crypto-random control, 29.95 % GC against 30.30 % -
   so nothing was wrong with it, and nothing would have been until somebody
   lengthened it. Math.imul keeps the multiply in 32 bits, which is the LCG
   this line always meant: period past 5 000 000. Swapping it changed the
   printed counts once and not one assertion, because every assertion drawn
   from this fixture is relative or ranged. */
const arnd=()=>((aSeed=(Math.imul(aSeed,1103515245)+12345)&0x7fffffff)/0x7fffffff);
const rnd=(len,gc)=>{let s="";for(let i=0;i<len;i++){const q=arnd();
  s+= q<gc/2?"G":q<gc?"C":q<gc+(1-gc)/2?"A":"T";}return s;};
const seq=rnd(4000,0.30);
/* The generator is the fixture: if it ever stops being deterministic, every
   count below becomes noise again without a single assertion failing. */
{
  const again=(()=>{const keep=aSeed; aSeed=20261015; const q=rnd(4000,0.30); aSeed=keep; return q;})();
  ok("the AT-rich fixture is reproducible from its seed",again===seq);
  ok(`...and is the AT-rich sequence it claims (${(100*seq.split("").filter(c=>c==="G"||c==="C").length/seq.length).toFixed(1)} % GC)`,
     Math.abs(seq.split("").filter(c=>c==="G"||c==="C").length/seq.length-0.30)<0.03);
}
const hits=scanPAM(seq,0,0,4000,"wt");
ok(`AT-rich window still yields candidates (${hits.length})`,hits.length>20);
const rnp=hits.map(h=>({...h})); rnp.forEach(g=>gates(g,{deliv:"rnp",nuc:"wt"}));
const u6 =hits.map(h=>({...h})); u6 .forEach(g=>gates(g,{deliv:"u6", nuc:"wt"}));
ok("RNP eliminates nothing on T-run or GC",rnp.every(g=>g.fails.length===0));
ok("U6 eliminations are all T>=6",u6.filter(g=>g.fails.length).every(g=>g.tRun>=6));
const GCpc=s=>s.split("").filter(c=>c==="G"||c==="C").length/s.length*100;
const oldKept=hits.filter(h=>!/TTTT/.test(h.spacer)&&GCpc(h.spacer)>=35&&GCpc(h.spacer)<=75).length;
ok(`recovers guides the old gates deleted (${rnp.length} vs ${oldKept})`,rnp.length>oldKept);
ok("every out-of-range GC guide carries a band, none a failure",
   rnp.filter(g=>g.gc<35||g.gc>75).every(g=>(g.warns.includes("GC")||g.warns.includes("GC!"))&&!g.fails.includes("GC")));
let allNuc=true,det=[];
for(const k of Object.keys(NUCLEASES)){
  try{ const h=scanPAM(seq,0,0,4000,k); h.forEach(g=>gates(g,{deliv:"u6",nuc:k})); det.push(`${k}:${h.length}`); }
  catch(e){ allNuc=false; det.push(k+":ERR"); }
}
ok("all seven nucleases scan and gate — "+det.join(" "),allNuc);
/* ...and under the OTHER delivery, which that loop never ran. Every rule U6
   switches ON was exercised; every rule it switches OFF was not. Both of the
   latter are Pol-III facts with no meaning in RNP - the T-run terminator and
   the 5'-G requirement - so a regression that applied them to an RNP design,
   or quietly dropped them from U6, passed this file unseen. Raised by the
   question "have you tested all the nucleases, delivery, species?", whose
   honest answer was no: delivery had never been crossed with the nucleases. */
{
  let okRnp=true, det2=[], leak=[];
  for(const k of Object.keys(NUCLEASES)){
    let r;
    try{
      r=scanPAM(seq,0,0,4000,k);
      r.forEach(g=>gates(g,{deliv:"rnp",nuc:k}));
    }catch(e){ okRnp=false; det2.push(k+":ERR"); continue; }
    det2.push(`${k}:${r.length}`);
    for(const g of r){
      if(g.fails.length) leak.push(`${k} fails ${g.fails.join("/")}`);
      if(g.warns.some(w=>/^T\d/.test(w))) leak.push(`${k} T-run warning under RNP`);
      if(g.needG) leak.push(`${k} asked for a 5' G under RNP`);
    }
  }
  ok("all seven nucleases also scan and gate under RNP — "+det2.join(" "),okRnp);
  /* Nothing eliminates under RNP, and neither Pol-III flag may appear. */
  ok("...and no U6-only rule reaches an RNP design",leak.length===0,leak.slice(0,4).join(" ;; "));
  /* The mirror, or the assertion above is satisfied by a gates() that does
     nothing at all: U6 must still apply what U6 is for. */
  const u=scanPAM(seq,0,0,4000,"wt"); u.forEach(g=>gates(g,{deliv:"u6",nuc:"wt"}));
  ok("...while U6 still asks for the 5' G, of every spacer that lacks one",
     u.some(g=>g.needG)&&u.filter(g=>g.spacer[0]!=="G").every(g=>g.needG),
     u.filter(g=>g.spacer[0]!=="G"&&!g.needG).length);
  /* And never of a Cas12a crRNA: its spacer is not the transcript's 5' end,
     so the rule does not apply even under U6. That is u6G:false, and this is
     the only place the flag is read as a rule rather than as a field. */
  const c=scanPAM(seq,0,0,4000,"cas12a"); c.forEach(g=>gates(g,{deliv:"u6",nuc:"cas12a"}));
  ok("...and never of a Cas12a crRNA, even under U6",
     c.length>0&&c.every(g=>!g.needG),c.filter(g=>g.needG).length);
}
/* The AT-rich fixture above is drawn from an LCG whose multiply exceeds 2^53
   in double arithmetic, so it is not a true LCG and its period is 13724 - it
   does not wrap at 4000 draws, and every 20-mer in the fixture is distinct
   today. Asserted, because the day somebody lengthens the fixture past that
   period the sequence starts repeating itself, every "unique spacer" claim
   below becomes false, and nothing else in this suite would notice. */
ok("the fixture contains no repeated 20-mer, so a spacer identifies one site",
   (()=>{const S=new Set();for(let i=0;i+20<=seq.length;i++)S.add(seq.slice(i,i+20));
     return S.size===seq.length-19;})(),seq.length-19);

G("A pasted spacer says which nuclease it came from, and where it cuts");
/* js/tabs/primers.js and js/tabs/qpcr.js take a spacer the user PASTES, with
   no nuclease selector anywhere on those two tabs. They used to truncate it
   with raw.slice(0,20) and place the cut with two literals, pos+17 and pos+2
   - SpCas9 with a 20 nt spacer, written by hand. Measured against scanPAM on
   a 60 kb window: 0 nt of error for the four SpCas9 variants, 1 nt for
   SaCas9, 2 nt for Cas12a. The amplicon windows (150-310 bp before the cut,
   280 after) absorb that completely, but two things do not - the cut is
   PRINTED as a genomic coordinate and exported to the workbook, and
   js/tabs/qpcr.js keeps only the junctions with J.at > cutM, a discrete test
   that 2 nt can flip.

   identifySite is the inverse of scanPAM, so the two are checked against each
   other here: every site the scanner finds must be recoverable from its
   spacer alone. The fixture uses mulberry32 rather than the LCG above,
   because at 20 kb that LCG wraps and the duplicate spacers it creates are
   rightly refused as ambiguous - which looks like a defect and is not. */
{
  const mk=a0=>()=>{a0|=0;a0=a0+0x6D2B79F5|0;let t=Math.imul(a0^a0>>>15,1|a0);
    t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
  const R2=mk(20261018);
  let D=""; for(let i=0;i<20000;i++) D+="ACGT"[Math.floor(R2()*4)];
  const per=[];
  let wrong=0, total=0, refused=0;
  for(const k of Object.keys(NUCLEASES)){
    const sites=scanPAM(D,0,0,D.length,k);
    let good=0;
    for(const g of sites){
      total++;
      const r=identifySite(D,g.spacer);
      if(!r.ok){ refused++; continue; }
      if(r.cut===g.cut&&r.strand===g.strand&&r.nucs.includes(k)) good++; else wrong++;
    }
    per.push(`${k}:${good}/${sites.length}`);
  }
  ok(`every site the scanner finds is recoverable from its spacer alone (${total} sites) — `+per.join(" "),
     wrong===0&&total>1000,{total,wrong,refused});
  /* The two the literals got wrong. Named one at a time, so a regression says
     WHICH geometry drifted instead of only that something did. */
  for(const k of ["sa","cas12a"]){
    const z=NUCLEASES[k], sites=scanPAM(D,0,0,D.length,k).slice(0,200);
    const old=sites.map(g=>{
      const f=D.indexOf(g.spacer), rr=D.indexOf(RC2(g.spacer));
      const plus=f>=0, pos=plus?f:rr;
      return (plus?pos+17:pos+2)-g.cut;          // the literals, as they stood
    });
    const now=sites.map(g=>{const r=identifySite(D,g.spacer); return r.ok?r.cut-g.cut:NaN;});
    ok(`${z.label}: spacer ${z.spacer} nt, the old literals were off by ${[...new Set(old)].sort().join("/")} nt, identifySite by 0`,
       sites.length>20&&now.every(v=>v===0)&&old.some(v=>v!==0),
       {n:sites.length,old:[...new Set(old)],now:[...new Set(now)]});
  }
  /* Refusals. The instruction was to refuse rather than fall back on SpCas9,
     so each refusal is named and checked - a silent default is the defect. */
  const c12=scanPAM(D,0,0,D.length,"cas12a")[0];
  ok("a Cas12a guide cut to 20 nt is refused, not read as SpCas9",
     (()=>{const r=identifySite(D,c12.spacer.slice(0,20));
       return !r.ok||r.cut!==c12.cut;})(),c12&&c12.spacer);
  /* Three refusals that must stay distinguishable, because each sends the
     reader to a different mistake: wrong gene or species; spacer pasted with
     its PAM still attached, or the wrong strand; a length that is no
     nuclease's spacer. A single "invalid" would hide all three. */
  ok("a spacer absent from the locus says so, rather than blaming the PAM",
     identifySite(D,"ACGTACGTACGTACGTACGT").why==="absent");
  ok("a spacer present but unflanked blames the PAM, not the locus",
     (()=>{const g=scanPAM(D,0,0,D.length,"wt")[0];
       /* the same protospacer in a locus where nothing valid follows it */
       /* ACA defeats all three 20 nt PAMs at once: NGG and NGN need a G in
          position 2, NRN needs A or G, and this has a C. */
       return identifySite(g.spacer+"ACATTTTTTT",g.spacer).why==="nopam";})());
  ok(`a length that is no spacer length is named as that (${SPACER_LENGTHS.join("/")} nt)`,
     identifySite(D,"ACGTACGTACGTACGTACGTAC").why==="length");
  /* Below the shortest spacer is a fragment, not a wrong enzyme - a separate
     reason, because the two send the reader to different corrections, and
     tools/e2e-qpcr-base.mjs pins the shorter sentence on screen. */
  ok("a fragment shorter than any spacer is called too short, not mis-sized",
     identifySite(D,"ACGT").why==="short");
  /* A repeat carrying the same protospacer twice: nothing in the pasted
     sequence can say which copy was edited, so the old behaviour - take
     indexOf's first hit and print its coordinate - was a coin toss presented
     as a measurement. */
  ok("a protospacer present twice in the locus is refused as ambiguous, not resolved to the first hit",
     (()=>{const g=scanPAM(D,0,0,D.length,"wt")[0];
       const unit=g.spacer+D.slice(D.indexOf(g.spacer)+20,D.indexOf(g.spacer)+23);
       const twin=D+"TTTTTTTTTT"+unit+"TTTTTTTTTT";
       const r=identifySite(twin,g.spacer);
       return !r.ok&&r.why==="ambiguous"&&r.n===2;})());
  ok("the nuclease name is not claimed when several share the geometry",
     (()=>{const g=scanPAM(D,0,0,D.length,"wt")[0], r=identifySite(D,g.spacer);
       return r.ok&&r.nucs.length>1&&r.nucs.includes("wt");})());
}


G("MIRROR of render.js:385 - absolute floor: a relative 100 must not imply quality");
/* Mirrors the condition in renderFinal. The regression it guards: relative
   scoring plus GC-as-warning can make a poor exon look full of good options,
   because the top guide always reads 100 and the short-pool notice no longer
   fires. The floor must be built only on criteria independent of the ranking. */
const floorOf=best=>{
  const f=[];
  if(best.gcSevere) f.push("gc");
  if(best.oofFinal!=null&&best.oofFinal<40) f.push("oof");
  return f;
};
eq("severe GC on the top guide trips the floor",floorOf({gcSevere:true,oofFinal:70}),["gc"]);
eq("low out-of-frame trips the floor",floorOf({gcSevere:false,oofFinal:22}),["oof"]);
eq("both trip together",floorOf({gcSevere:true,oofFinal:10}),["gc","oof"]);
eq("a healthy top guide trips nothing",floorOf({gcSevere:false,oofFinal:75}),[]);
eq("missing OOF does not trip it",floorOf({gcSevere:false,oofFinal:null}),[]);
ok("OOF 40 is not low (boundary)",floorOf({gcSevere:false,oofFinal:40}).length===0);
ok("OOF 39 is low (boundary)",floorOf({gcSevere:false,oofFinal:39}).length===1);
/* The floor must NOT depend on RS2: Labuhn 2017 measured r = 0.04-0.20 between
   predicted and actual activity, so no threshold on it is defensible.
   There used to be an assertion here passing rs2:1 to floorOf. floorOf has no
   rs2 branch, so the property was read by nothing and the assertion was a
   constant. The claim is checked below, against the real source. */
const srcR=readFileSync(new URL("../js/ui/render.js",import.meta.url),"utf8");
/* Anchored on "const floor=[]" and the NEXT occurrence of "const head=" after
   it, not on the literal first cell "Rang": render.js has three `const head=`
   lines, and anchoring on the header's wording meant that renaming one cell
   made indexOf return -1 and silently widened the slice to the rest of the
   file - changing what this assertion reads without failing. */
const floorAt=srcR.indexOf("const floor=[]");
const blk=srcR.slice(floorAt,srcR.indexOf("const head=",floorAt));
ok("the exonic-floor block was extracted from js/ui/render.js",
   floorAt>0&&blk.length>200,blk.length+" chars");
ok("the floor slice really is bounded, not the rest of the file",
   floorAt>0&&blk.length>0&&blk.length<4000,"slice "+blk.length+" chars");
ok("renderFinal's floor references no RS2 threshold",!/rs2\s*[<>]/.test(blk));

G("MIRROR of crispor.js:277 - tiers follow the final order, not the raw score");
/* The bug this guards: tiers computed from score alone put tier 1 on a guide
   demoted to rank 5 and tier 2 on rank 1, so the two labels contradicted each
   other in the table. */
const assign=rows=>{                    // mirrors the loop in crispor.js
  let t=0,ab=null,ar=null;
  rows.forEach(g=>{ const rk=risky(g);
    if(ab===null||g.band!==ab||rk!==ar){t++;ab=g.band;ar=rk;}
    g.tier=t; });
  return rows;
};
/* Tiers now follow the BAND the order was built from, not the raw score. Read
   off anything else they can contradict the rank they sit beside, which is
   the bug this block has guarded since it was written. */
const inOrder=rs=>{ bands(rs); return rs.slice().sort(cmp); };
const ranked=assign(inOrder([{id:"clean41",S:41,exonN:0},{id:"clean16",S:16,exonN:0},
                     {id:"clean14",S:14,exonN:0},{id:"clean0",S:0,exonN:0},
                     {id:"exonic91",S:91,exonN:2,exonWorst:0.5}]));
ok("tier never decreases down the ranking",ranked.every((g,i,a)=>i===0||g.tier>=a[i-1].tier),
   JSON.stringify(ranked.map(g=>g.id+":T"+g.tier)));
ok("the top-ranked guide is tier 1",ranked[0].tier===1);
ok("a demoted guide is never tier 1",ranked.find(g=>g.id==="exonic91").tier>1);
ok("near-equal adjacent scores share a tier",
   assign(inOrder([{S:70,exonN:0},{S:68,exonN:0},{S:50,exonN:0}])).map(g=>g.tier).join(",")==="1,1,2");
ok("a risk-class change always starts a new tier",
   assign(inOrder([{S:70,exonN:0},{S:69,exonN:1,exonWorst:0.3}])).map(g=>g.tier).join(",")==="1,2");
/* Two guides reordered by their exonic CFD inside one band stay in one tier:
   the band is what the tier reads, and they share it by construction. */
ok("a CFD tie-break inside a band does not split the tier",
   assign(inOrder([{S:70,exonN:1,exonWorst:0.8},{S:69,exonN:1,exonWorst:0.1}]))
     .map(g=>g.tier).join(",")==="1,1");

G("MIRROR of prime.js:263,336 - prime editing bounds (Doman 2022, Nat Protoc, PMC9799714)");
/* Mirrors the constants in prime.js. The review that prompted these: with a
   fixed homology grid topping out at 16 nt, EVERY insertion or deletion design
   sat below the protocol's ~20 nt minimum downstream homology, and no setting
   let the user raise it. */
const homoFor=edLen => edLen===0 ? [7,12,17] : edLen>=5 ? [20,25,30] : [10,15,20];
/* Read the constants out of the SOURCE, not a copy. The previous version of
   this block hard-coded PBSL here, so when the shipped file carried five PBS
   lengths the tests still passed while the UI rendered a 15-row panel under a
   heading promising 9. A test that restates the value it is checking tests
   nothing. */
const primeSrc=readFileSync(new URL("../js/tabs/prime.js",import.meta.url),"utf8");
const litArr=(name)=>{
  const m=primeSrc.match(new RegExp("const\\s+"+name+"\\s*=\\s*\\[([^\\]]*)\\]"));
  if(!m) throw new Error("constant "+name+" not found in js/tabs/prime.js");
  return m[1].split(",").map(x=>Number(x.trim()));
};
const litNum=(name)=>{
  const m=primeSrc.match(new RegExp("const\\s+"+name+"\\s*=\\s*(\\d+)"));
  if(!m) throw new Error("constant "+name+" not found in js/tabs/prime.js");
  return Number(m[1]);
};
/* Imported, not scraped. litArr/litNum read these out of the source text
   because they were locals inside designPrime; PBS_LENGTHS is exported now,
   and RTT_MAX always was - tools/test.mjs:42 already imports it as
   RTT_MAX_LIVE. Scraping a constant that can be imported is the same mistake
   as mirroring a function that could be called. */
const PBSL=PBS_LENGTHS, RTT_MAX=RTT_MAX_LIVE;
ok("substitution starts at the protocol's 7 nt minimum",homoFor(0)[0]===7);
ok("edits >=5 nt start at the protocol's ~20 nt minimum",homoFor(6)[0]===20);
ok("every indel>=5 option now meets 20 nt",homoFor(9).every(h=>h>=20),JSON.stringify(homoFor(9)));
ok("two longer lengths, 4-10 nt above the minimum (protocol)",
   homoFor(0).slice(1).every((h,i)=>h-homoFor(0)[0]>=4&&h-homoFor(0)[0]<=10+5*i));
/* "PBS lengths of 10, 13, and 15 are promising candidates for most sites" -
   Doman et al., Nat Protoc 2022. Three, not five: 8 and 12 belong to the
   SECOND round, which the same protocol says only follows screen results. */
ok("PBS panel is exactly the protocol's first-pass triple",
   PBSL.length===3&&PBSL.join()==="10,13,15",JSON.stringify(PBSL));
ok("the advertised 3 PBS x 3 RTT panel really is 9 constructs",
   PBSL.length*homoFor(0).length===9);
ok("every indel panel is 9 too",
   PBSL.length*homoFor(6).length===9&&PBSL.length*homoFor(2).length===9);
ok("RTT ceiling allows the protocol's observed optimum range (10-74)",RTT_MAX>=74);
/* A 6 nt deletion with 20 nt homology needs reach+20; the old 40 cap left
   almost no room once reach grew. */
/* `fits` was a mirror of the budget check at js/tabs/prime.js:337, and the one
   assertion left on it could not fail: fits(25,20,RTT_MAX) is 45<=74, true
   whatever fits does - mutating it to ()=>true broke nothing. Replaced by the
   live constraint, read from the module. */
ok("a 6 nt deletion at 20 nt homology, reach 25, fits the live RTT budget",
   25+20<=RTT_MAX_LIVE,`25+20=45 vs RTT_MAX=${RTT_MAX_LIVE}`);
/* No "...and the old 40 nt cap would have rejected it" here: 45>40 is three
   literals and a comparison, which is the same tautology one line up that this
   edit was removing. The live constraint above is the whole test. */
ok("search horizon follows the RTT budget, not a magic 35",
   Math.min(70,RTT_MAX-Math.min(...homoFor(0)))===67);
ok("horizon shrinks for indels, where homology is longer",
   Math.min(70,RTT_MAX-Math.min(...homoFor(6)))===54);

G("MIRROR of prime.js:541,550 - PE3 / PE3b windows");
const pe3ok =d=>!(d<40||d>90);
ok("PE3 accepts the 2022 band",pe3ok(50)&&pe3ok(70)&&pe3ok(90));
ok("PE3 rejects beyond 90",!pe3ok(95));
ok("PE3 keeps 40-50 as a flagged strip",pe3ok(45));
/* There were two assertions here, "PE3b has no lower bound" and "no upper
   bound", both calling a local helper defined as ()=>true. They were the
   literal expression `true`. The real claim - that the distance window is
   applied on the PE3 branch only - is a property of the guard in
   js/tabs/prime.js, and offBand() below is the part of it that is observable.
   Asserting it properly needs that guard exported; it is not. */
const offBand=(d,pe3b)=>!pe3b&&d<50;
ok("a 45 nt PE3 nick is flagged off-band",offBand(45,false)===true);
ok("a 60 nt PE3 nick is not",offBand(60,false)===false);
ok("a PE3b nick is never flagged off-band",offBand(10,true)===false);

/* Poly-U, measured as PRIDICT measured it: over the spacer and over the
   CONCATENATED RTT+PBS extension, graded 3/4/5. The previous version of this
   block tested a per-component regex, which is the bug it was meant to guard. */
G("pegRNA poly-U, graded and measured across the RTT/PBS junction");
ok("tMax counts the longest run",tMax("ATTTTGA")===4&&tMax("TTAGGTTT")===3&&tMax("ACGA")===0);
const jRTT="GGCATT", jPBS="TTACGA";
ok("a run straddling the RTT/PBS junction is caught",polyRank("ACGTACGT",jRTT+jPBS).n===4);
/* A precondition on the fixture, not a claim about polyRank: it proves the
   run above exists ONLY across the junction, so the assertion before it
   cannot pass for the wrong reason. Constant by design, and labelled so. */
ok("fixture precondition: neither component carries the run on its own",
   !/TTTT/.test(jRTT)&&!/TTTT/.test(jPBS));
ok("3 consecutive T is mild (55 % -> 43 %)",polyRank("AAA","ACTTTGA").sev==="mild");
ok("4 is bad (-> 10 %)",polyRank("AAA","ACTTTTGA").sev==="bad");
ok("5 is dead (-> 1 %)",polyRank("AAA","ACTTTTTGA").sev==="dead");
ok("a clean pegRNA is not flagged",polyRank("ACGT","ACGTTGA").sev===null);
ok("the spacer is scanned too",polyRank("ACTTTTGA","ACGT").sev==="bad");

G("Golden Gate Type IIS sites");
ok("BsaI, both orientations",typeIIS("AAGGTCTCAA")[0]==="BsaI"&&typeIIS("AAGAGACCAA")[0]==="BsaI");
ok("Esp3I/BsmBI, both orientations",
   typeIIS("AACGTCTCAA")[0]==="Esp3I/BsmBI"&&typeIIS("AAGAGACGAA")[0]==="Esp3I/BsmBI");
ok("a clean sequence has none",typeIIS("ACGTACGTACGTACGT").length===0);

/* The U6 5' G, and the reason it must be PREPENDED. PRIDICT's library was
   "g + 19bp protospacer"; substituting the first base would move the pairing
   and therefore the nick, which is anchored 3 nt from the PAM. */
G("U6 5' G");
/* Two assertions here used a local `needG=sp=>sp[0]!=="G"`, applied to string
   literals - so they read "A" !== "G" and nothing more, and the copy dropped
   both real conditions (U6 delivery AND the nuclease's u6G flag). The rule is
   already tested through the exported gates() above and below. */
ok("prepending keeps the nick 3 nt from the PAM, substituting would not",
   ("G"+"ATTAAAGAAAATATCATCTT").length===21&&nickFromPam(21)===18&&nickFromPam(20)===17);

/* An independent copy of the standard code, built from the canonical base
   ordering, so this test does not inherit a mistake from the table it checks. */
const BASES="TCAG";
const AAS="FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG";
const GEN={}; { let k=0; for(const a of BASES) for(const b of BASES) for(const c of BASES) GEN[a+b+c]=AAS[k++]; }
const codons=Object.keys(GEN);
const residues=[...new Set(Object.values(GEN))].filter(x=>x!=="*");

/* ------------------------------------------------------------------ *
 * RT-qPCR. 269 lines that had never been reviewed or tested.
 * ------------------------------------------------------------------ */
G("RT-qPCR: junction geometry and 3' end quality");

/* splice() sets junc.at to the index of the FIRST base of the right exon, so
   a primer [st,en] carries (at-st) bases on the left exon and (en-at+1) on the
   right. The guard reads st<=at-6 && en>=at+5, which LOOKS asymmetric and is
   not: both reduce to at least 6 nt on each side. Pinned because the next
   person to read it will suspect an off-by-one, as I did. */
const {gdnaCall,ARM_BLOCK,ARM_PRIMES,ARM_5P_MIN,TA_QPCR,TM_MARGIN,gWords,
       Q_LEN_MIN,Q_LEN_MAX,Q_TM_MIN,Q_TM_MAX,Q_AMP_MIN,Q_AMP_MAX,Q_DTM_MAX,Q_ROOM}=await import("../js/tabs/qpcr.js");
const AT=100;
const J1=[{at:AT,leftExon:1,rightExon:2,intron:3000}];
const call=(fs,fe,rs,re,amp)=>gdnaCall(J1,fs,fe,rs,re,amp);
const leftNt=st=>AT-st, rightNt=en=>en-AT+1;
ok("a primer with 6 nt on each side spans the junction",
   !!(call(94,105,400,480,81)||{}).spanning&&leftNt(94)===6&&rightNt(105)===6);
/* The floor is on the 5' side only. Six or more bases on the upstream exon
   make the primer junction-specific on cDNA; fewer and it is really a primer
   of the downstream exon, which would amplify unspliced pre-mRNA too. There is
   no floor on the 3' side, because a SHORT 3' arm is the whole point: 4 nt
   cannot prime on genomic DNA at all. The old rule demanded 6 on both sides,
   so it threw away the best geometry and then labelled it the worst - and the
   assertion that used to sit here pinned that symmetry, which is how a test
   came to bless a defect. */
ok("5 nt on the upstream side does not, however long the 3' arm",
   [[95,120],[95,105],[96,130]].every(([a,b])=>{
     const g=call(a,b,400,480,81); return !g||!g.spanning;}));
ok("...while a single base on the 3' side DOES span, and reads as blocked",
   [1,2,4,5].every(n=>{const g=call(AT-9,AT+n-1,400,480,81);
     return g&&g.spanning&&g.run3===n&&g.gBlock===true;}),
   [1,2,4,5].map(n=>{const g=call(AT-9,AT+n-1,400,480,81);
     return g&&{arm:n,run3:g.run3,gBlock:g.gBlock};}));
ok("...so the verdict is monotonic in the 3' arm, with no hole at 4-5 nt",
   (()=>{const seen=[...Array(19)].map((_,i)=>{
      const g=call(AT-9,AT+i,400,480,81);
      return g?(g.gBlock?0:g.gPartial?1:2):-1;});
     return seen.every(v=>v>=0)&&seen.every((v,i)=>i===0||v>=seen[i-1]);})(),
   [...Array(19)].map((_,i)=>{const g=call(AT-9,AT+i,400,480,81);
     return g?(g.gBlock?"block":g.gPartial?"partial":"primes"):"NULL";}));
ok("the 5' floor is named, not a magic 6",ARM_5P_MIN===6,ARM_5P_MIN);

/* The genomic claim, measured instead of assumed. Reported on
   2026-10-16 from UCSC In-Silico PCR (hg38) against the three HMMR pairs the
   tool designs for guide TGAAGCTGCAGGTCACCCAA, exon 7:

     pair 1  reverse primer straddles junction 11-12, 3' arm 9 nt
             -> UCSC genome: NO MATCH                     (blocked)
     pair 2  forward primer straddles junction 11-12, 3' arm 16 nt
             -> UCSC genome: chr5:163478675+163478750, 76 bp
                i.e. EXACTLY the cDNA amplicon length     (no discrimination)
     pair 3  amplicon straddles junction 12-13, intron 3841
             -> UCSC genome: 4009 bp                      (safe by size)

   The old rule called all three "primer spans / genomic DNA not amplified" and
   reported amp+intron for the genomic size, so pair 2 was advertised as 3087 bp
   and protected when it is 76 bp and indistinguishable. These are the real
   coordinates, so the numbers below are a measurement, not a fixture. */
const HJ=[{at:1329,leftExon:11,rightExon:12,intron:3011},
          {at:1446,leftExon:12,rightExon:13,intron:3841}];
const H1=gdnaCall(HJ,1236,1260,1320,1344,109);
const H2=gdnaCall(HJ,1320,1344,1372,1395,76);
const H3=gdnaCall(HJ,1361,1383,1507,1528,168);
ok("HMMR pair 1: the reverse primer's 3' arm is 9 nt, so gDNA cannot prime",
   H1.spanning&&H1.arm3===9&&H1.gBlock===true,{arm3:H1.arm3,gBlock:H1.gBlock});
ok("HMMR pair 2: a 16 nt 3' arm primes, and the gDNA product is the cDNA length",
   H2.spanning&&H2.arm3===16&&H2.gBlock===false&&H2.gPartial===false&&H2.gSize===76,
   {arm3:H2.arm3,gSize:H2.gSize,ucsc:76});
ok("HMMR pair 3: amplicon-spanning, gDNA product 4009 bp as UCSC measured",
   H3.spanning===false&&H3.arm3===null&&H3.gSize===4009,{gSize:H3.gSize,ucsc:4009});
ok("HMMR pair 2 is no longer preferred over pair 3",
   (H2.gBlock?0:H2.gPartial?3:H2.gSize>=2000?1:8)>(H3.gBlock?0:H3.gPartial?3:H3.gSize>=2000?1:8));

/* Stability overrides length, never the reverse. Length is a proxy: across
   9-19 nt x 30-70 % GC the same run length spans 22 C of Tm, and a GC-rich
   short run can be as stable as a long one. Swept over those 99 combinations
   this escape changes exactly ONE verdict - a 14 nt run at 70 % GC, Tm 49.1 C -
   and that single cell is what these cases pin. */
{
  const mkArm=(L,g)=>{const n=Math.round(L*g/100);
    const G=[];for(let i=0;i<n;i++)G.push(i%2?"G":"C");
    const A=[];for(let i=0;i<L-n;i++)A.push(i%2?"A":"T");
    const o=[];let a=0,b=0;
    for(let k=0;k<L;k++){ if(k%2===0&&a<G.length)o.push(G[a++]);
      else if(b<A.length)o.push(A[b++]); else o.push(G[a++]); }
    return o.join("");};
  // Junction at 40; the forward primer carries 12 nt of left exon then the arm.
  const armCase=(L,g)=>{
    const arm=mkArm(L,g);
    const MR="T".repeat(40)+arm+"A".repeat(60);
    const J=[{at:40,leftExon:1,rightExon:2,intron:3000,
              contL:"G".repeat(14),contR:"G".repeat(14)}];
    return gdnaCall(J,40-12,40+L-1,400,480,81,MR);
  };
  const hot=armCase(14,70), cold=armCase(14,30);
  ok("a 14 nt run that is GC-rich is too stable to protect, despite the band",
     hot.run3===14&&hot.gTm===true&&hot.gPartial===false&&hot.gBlock===false,
     {run3:hot.run3,tm:hot.tmRun&&+hot.tmRun.toFixed(1)});
  ok("...while the same length at low GC stays merely partial",
     cold.run3===14&&cold.gTm===false&&cold.gPartial===true,
     {run3:cold.run3,tm:cold.tmRun&&+cold.tmRun.toFixed(1)});
  ok("the escape can only make a verdict stricter, never clear a long run",
     [9,10,11,12,13,14,15,16,17,18,19].every(L=>
       [30,40,50,60,70].every(g=>{const r=armCase(L,g);
         return !(r.gTm&&r.run3>=ARM_PRIMES&&r.gBlock);})));
  ok("a blocked short run stays blocked when its Tm is far below the anneal",
     armCase(10,30).gBlock===true&&armCase(10,30).gTm===false,
     {tm:armCase(10,30).tmRun&&+armCase(10,30).tmRun.toFixed(1)});
  /* A long match that is also stable must NOT be described as short. Measured
     on HMMR's dangerous pair in Chrome: a 17 nt match at Tm 48 C was being
     announced as "primes despite a short match", which is false and softer
     than the truth - its genomic product is the cDNA length. */
  const long17=armCase(17,60);
  ok("the verdict's own inputs travel with it, so gWords cannot read undefined",
     typeof armCase(14,70).amp==="number",armCase(14,70).amp);
  ok("a long stable match gets the size verdict, not the short-match wording",
     long17.run3>=15&&/même taille|same length/.test(gWords(long17,true)+gWords(long17,false)),
     {run3:long17.run3,tm:long17.tmRun&&+long17.tmRun.toFixed(1),fr:gWords(long17,true)});
  ok("...while a genuinely short stable match still says so",
     /appariement court|short match/.test(gWords(armCase(14,70),true)),
     gWords(armCase(14,70),true));
  ok("the measured Tm is reported so the Excel column cannot go blank",
     typeof armCase(12,50).tmRun==="number");
  /* Ta is fixed, not a form field: over the same sweep 56 C moves 2 verdicts
     of 99 and anything above 60 C moves none. Pinned so the constant cannot
     drift without someone re-reading that measurement. */
  ok("the annealing temperature and margin are the measured ones",
     TA_QPCR===60&&TM_MARGIN===15,{TA_QPCR,TM_MARGIN});
  ok("HMMR pair 1's real 10 nt run is far below the stability cutoff",
     (()=>{const t=armCase(10,60); return t.tmRun<TA_QPCR-TM_MARGIN;})());
}

/* The two thresholds, pinned so a later edit cannot quietly widen them. */
ok("a 3' arm at the blocking threshold blocks, one base longer does not",
   call(AT-9,AT+ARM_BLOCK-1,400,480,81).gBlock===true
   &&call(AT-9,AT+ARM_BLOCK,400,480,81).gBlock===false,
   {ARM_BLOCK});
ok("arms between the two thresholds are flagged partial, not silently cleared",
   [...Array(ARM_PRIMES-ARM_BLOCK-1)].every((_,i)=>
     call(AT-9,AT+ARM_BLOCK+i,400,480,81).gPartial===true),{ARM_BLOCK,ARM_PRIMES});
/* gPartial used to carry `!gBlock` as a third conjunct. It was dropped because
   run3>ARM_BLOCK already excludes gBlock, and that claim is only worth making
   if it is checked: over every arm length the function can see, the two
   verdicts must never both be true, and they must never both be false while
   the run is inside the partial band. Mutation-checked - putting `!gTm` back
   as `gTm` makes this fail at ARM_BLOCK+1. */
ok("blocked and partial are mutually exclusive at every arm length",
   (()=>{const both=[];
     for(let a=0;a<=ARM_PRIMES+6;a++){
       const r=call(AT-9,AT+a,400,480,81);
       if(r&&r.gBlock&&r.gPartial) both.push(a);
     }
     return both.length===0;})(),{ARM_BLOCK,ARM_PRIMES});
ok("an arm at the priming threshold is neither blocked nor partial",
   call(AT-9,AT+ARM_PRIMES-1,400,480,81).gPartial===false
   &&call(AT-9,AT+ARM_PRIMES-1,400,480,81).gBlock===false,{ARM_PRIMES});
ok("a junction under a priming primer does not lengthen the genomic product",
   call(AT-9,AT+ARM_PRIMES,400,480,81).gSize===81,
   call(AT-9,AT+ARM_PRIMES,400,480,81).gSize);
ok("a junction inside the amplicon does lengthen it by that intron",
   gdnaCall(J1,60,80,120,140,81).gSize===81+3000,gdnaCall(J1,60,80,120,140,81).gSize);
/* The verification itself: the perfect 3' run is READ off the genomic sequence,
   not inferred from the junction position. Built so the two orientations
   cannot be silently swapped - a forward primer's 3' arm lies AFTER the
   junction and reads back into contL, a reverse primer's lies BEFORE it and
   reads forward into contR. Swapping them clears exactly the primers that
   should be flagged, which is why each case below pins one orientation. */
{
  // mRNA: 60 bases of A, then the junction, then 60 of C.
  const MR="A".repeat(60)+"C".repeat(60);
  const AT2=60;
  const jc=(contL,contR)=>[{at:AT2,leftExon:1,rightExon:2,intron:3000,contL,contR}];
  // Forward primer: 48..71 -> 12 nt left arm, 12 nt 3' arm on the right exon.
  const fwd=(contL)=>gdnaCall(jc(contL,"G".repeat(14)),48,71,400,480,81,MR);
  ok("a forward primer's run stops where the intron stops matching the left exon",
     fwd("GGGGGGGGGGGGGG").run3===12,fwd("GGGGGGGGGGGGGG").run3);
  ok("...and grows by each intron base that does match, past the threshold",
     fwd("AAAGGGGGGGGGGG").run3===15&&fwd("AAAGGGGGGGGGGG").gPartial===false
     &&fwd("AAAGGGGGGGGGGG").gBlock===false,
     {run3:fwd("AAAGGGGGGGGGGG").run3,arm3:fwd("AAAGGGGGGGGGGG").arm3});
  ok("...so the arm can read safe while the measured run does not",
     fwd("AAAGGGGGGGGGGG").arm3===12&&fwd("AAAGGGGGGGGGGG").run3===15);
  ok("a forward primer ignores contR, which belongs to the reverse orientation",
     gdnaCall(jc("GGGGGGGGGGGGGG","AAAAAAAAAAAAAA"),48,71,400,480,81,MR).run3===12);
  // Reverse primer: rs..re = 48..71 as well, so its 3' arm is the LEFT exon part.
  const rev=(contR)=>gdnaCall(jc("G".repeat(14),contR),400,423,48,71,81,MR);
  ok("a reverse primer's 3' arm is the part BEFORE the junction",
     rev("GGGGGGGGGGGGGG").arm3===12&&rev("GGGGGGGGGGGGGG").run3===12,
     {arm3:rev("GGGGGGGGGGGGGG").arm3,run3:rev("GGGGGGGGGGGGGG").run3});
  ok("...and it grows into contR, not contL",
     rev("CCCGGGGGGGGGGG").run3===15&&rev("CCCGGGGGGGGGGG").gBlock===false,
     rev("CCCGGGGGGGGGGG").run3);
  ok("an unmatched intron leaves a short run blocked",
     gdnaCall(jc("GGGGGGGGGGGGGG","G".repeat(14)),51,68,400,480,81,MR).gBlock===true);
  ok("the measured run never exceeds the primer",
     fwd("A".repeat(14)).run3<=71-48+1,fwd("A".repeat(14)).run3);
  ok("with no genomic context the run falls back to the arm, unchanged",
     gdnaCall([{at:AT2,leftExon:1,rightExon:2,intron:3000}],48,71,400,480,81).run3===12);
}

ok("a primer covering two junctions is judged on the arm closest to its 3' end",
   gdnaCall([{at:100,leftExon:1,rightExon:2,intron:900},
             {at:112,leftExon:2,rightExon:3,intron:900}],
            94,117,400,480,81).arm3===6);

/* Pair selection must not silently return fewer designs. On RHO, 143 valid
   pairs all start within 8 nt of each other because only one exon-exon
   junction lies downstream of the cut; the 30 nt diversity rule then kept one
   and dropped 142, with nothing on screen to distinguish "only one exists"
   from "many exist, all clustered". */
/* Import the REAL picker. The first version of this block reimplemented it
   here, so reverting the fix in js/tabs/qpcr.js left every assertion passing -
   the test was checking its own copy. */
const {pickPairs,pickDropped,badGdna,locatePair,verifyPair,emptyWhy}=await import("../js/tabs/qpcr.js");
const pick=cands=>{const r=pickPairs(cands);return {picked:r.picked,nInd:r.nIndependent};};
const mkP=(fs,i)=>({fs,F:{seq:"F"+i},R:{seq:"R"+i}});
const clustered=[427,428,429,430,431,432,433,434].map(mkP);
const spread=[427,500,600,700].map(mkP);
const c=pick(clustered), w=pick(spread);
ok("a clustered pool still yields three designs, not one",c.picked.length===3,c.picked.length);
ok("...with only the first marked independent",c.nInd===1&&c.picked.filter(p=>p.independent).length===1,
   JSON.stringify({nInd:c.nInd,flags:c.picked.map(p=>p.independent)}));
ok("...and the rest marked as variants",c.picked.slice(1).every(p=>!p.independent));
ok("a well-spread pool gives three genuinely independent pairs",
   w.picked.length===3&&w.nInd===3&&w.picked.every(p=>p.independent),
   JSON.stringify({n:w.picked.length,nInd:w.nInd}));
ok("a pool of one stays one",pick([mkP(427,0)]).picked.length===1);
/* Two assertions here pinned identifier spellings in js/tabs/qpcr.js - one on
   /nCand:out\.length/, which a single added space broke, and one on the
   distance in characters between "independent" and "variante". Both claims are
   already proven by calling pickPairs above, which returns nIndependent and
   marks each pair's .independent. Checked on the returned value instead. */
{
  const w2=pick([mkP(427,0),mkP(427,1),mkP(900,0)]);
  ok("pickPairs reports how many were independent, so the UI can say so",
     typeof w2.nInd==="number"&&w2.nInd>=1&&w2.nInd<=w2.picked.length,
     JSON.stringify({nInd:w2.nInd,picked:w2.picked.length}));
  ok("...and marks every pair beyond the independent ones as a variant",
     w2.picked.filter(p=>p.independent).length===w2.nInd,
     JSON.stringify(w2.picked.map(p=>!!p.independent)));
}

/* The three 3'-end terms. They were written out in THREE tabs - Sanger,
   RT-qPCR and Excision - and these assertions used to look for the spellings
   ".clamp?", ".run>=4" and ".last5>3" in each file. That worked while the
   code was duplicated and broke the moment it stopped being: the terms now
   live in one exported endPenalty(), which is the fix those assertions were
   written to protect. Tested by CALLING it, and by checking the three tabs
   reach it. */
const qpcrSrc=readFileSync("js/tabs/qpcr.js","utf8");
const sangerSrc=readFileSync("js/tabs/primers.js","utf8");
{
  const {endPenalty,END_RUN_MIN,END_LAST5_MAX}=await import("../js/bio/primers.js");
  const P=(clamp,run,last5)=>({clamp,run,last5});
  const clean=P(true,1,1);
  ok("a clean pair of ends costs nothing",endPenalty(clean,clean)===0,endPenalty(clean,clean));
  ok("a missing GC clamp costs, on either primer",
     endPenalty(P(false,1,1),clean)===1&&endPenalty(clean,P(false,1,1))===1,
     [endPenalty(P(false,1,1),clean),endPenalty(clean,P(false,1,1))].join("/"));
  ok(`a homopolymer run of ${END_RUN_MIN} costs more than a clamp, and ${END_RUN_MIN-1} costs nothing`,
     endPenalty(P(true,END_RUN_MIN,1),clean)===1.5
     &&endPenalty(P(true,END_RUN_MIN-1,1),clean)===0,
     [endPenalty(P(true,END_RUN_MIN,1),clean),endPenalty(P(true,END_RUN_MIN-1,1),clean)].join("/"));
  ok(`a last five above ${END_LAST5_MAX} costs, at ${END_LAST5_MAX} it does not`,
     endPenalty(P(true,1,END_LAST5_MAX+1),clean)===1
     &&endPenalty(P(true,1,END_LAST5_MAX),clean)===0,
     [endPenalty(P(true,1,END_LAST5_MAX+1),clean),endPenalty(P(true,1,END_LAST5_MAX),clean)].join("/"));
  ok("...and the three terms add up on one primer",
     endPenalty(P(false,END_RUN_MIN,END_LAST5_MAX+1),clean)===3.5,
     endPenalty(P(false,END_RUN_MIN,END_LAST5_MAX+1),clean));
  const codeOnly=t=>t.replace(/\/\*[\s\S]*?\*\//g,"").replace(/\/\/[^\n]*/g,"");
  const users=["js/tabs/primers.js","js/tabs/qpcr.js","js/tabs/excision.js"]
    .filter(f=>/endPenalty\s*\(/.test(codeOnly(readFileSync(f,"utf8"))));
  ok("all three tabs score their ends through the same function",
     users.length===3,users.join(", "));
  /* Looks for the PENALTY SHAPE, not the threshold. A tab may legitimately
     compare against END_RUN_MIN again to draw a warning chip - that is a
     display, not a second score - so matching the bare threshold reported
     primers.js for a chip it was right to draw. The thing that must not come
     back is a hand-rolled clamp?0:1 sum. */
  const rogue=["js/tabs/primers.js","js/tabs/qpcr.js","js/tabs/excision.js"]
    .filter(f=>/\.clamp\s*\?\s*0\s*:\s*1/.test(codeOnly(readFileSync(f,"utf8"))));
  ok("...and none of them has kept a hand-rolled copy of the sum",
     rogue.length===0,rogue.join(", "));
  /* And the threshold itself is read, never typed, wherever it is compared. */
  const typed=["js/tabs/primers.js","js/tabs/qpcr.js","js/tabs/excision.js"]
    .filter(f=>/\.run\s*>=\s*4\b/.test(codeOnly(readFileSync(f,"utf8"))));
  ok("...and no tab types the run threshold instead of reading it",
     typed.length===0,typed.join(", "));
}
/* The reverse primer is now chosen on the WHOLE penalty, not on the first
   length that passes - which was always the shortest, hence the coolest in a
   58-63 window, hence the worst dTm - and not on dTm alone either.
   That second cure was the interesting one, found by an outside review: a dTm
   pre-selection had been added above gdnaCall, so a reverse primer a fraction
   worse on dTm but which BLOCKS amplification from genomic DNA was dropped
   before its discrimination was ever measured, and the penalty that exists to
   rank exactly that could not reach it. dTm is a term in that penalty,
   weighted 3; the pre-selection was a blunter copy of the same preference
   that happened to run first. Asserted as the ORDER of the two steps, which
   is the rule - the previous assertion here matched one exact expression and
   so tested the spelling. */
ok("dTm is still what weighs most in the reverse primer's penalty",
   /Math\.abs\(F2\.tm-R2\.tm\)\*3/.test(qpcrSrc));
ok("...but the keeper is chosen on the whole penalty, not on dTm alone",
   /best&&pen>=best\.pen/.test(qpcrSrc)
   &&!/Math\.abs\(F2\.tm-best\.R\.tm\)/.test(qpcrSrc),
   (qpcrSrc.match(/best\.R\.tm/g)||[]).join(" "));
ok("...and that choice is made AFTER the genomic-DNA call, never before it",
   qpcrSrc.indexOf("const G=gdnaCall(")>0
   &&qpcrSrc.indexOf("const G=gdnaCall(")<qpcrSrc.indexOf("if(best&&pen>=best.pen)"),
   [qpcrSrc.indexOf("const G=gdnaCall("),qpcrSrc.indexOf("if(best&&pen>=best.pen)")]);
ok("...and the old break-on-first-hit is gone",
   !/out\.push\(\{F:F2[\s\S]{0,120}\n\s*break;/.test(qpcrSrc));
/* qPCR keeps a tight window for a real reason, unlike Sanger. */
/* Both primers are gated, but the reverse candidates are built up front so its
   gate reads positively. Counting one spelling made this assertion a test of
   the syntax rather than of the rule - and it broke again when the literals
   became named constants, which is the same lesson a third time. It now checks
   the VALUES, and that both gates read them from the constants. */
ok("RT-qPCR keeps its own tight 58-63 window on both primers",
   Q_TM_MIN===58&&Q_TM_MAX===63
   &&(qpcrSrc.match(/tm<Q_TM_MIN\|\|\w+\.tm>Q_TM_MAX/g)||[]).length===1
   &&(qpcrSrc.match(/tm>=Q_TM_MIN&&\w+\.tm<=Q_TM_MAX/g)||[]).length===1,
   {Q_TM_MIN,Q_TM_MAX});
/* The reverse candidates must be built once per end position, not rebuilt in
   the innermost loop: measured at 7.24 million primerStats calls and 23.8 s
   on CFTR in the browser, against 94632 calls hoisted. */
/* Tests the RULE, not the spelling: the candidates are cached and revFor is
   called once per end position. It used to pin the exact for-of header, so
   hoisting the call into a local - needed to count end positions that offer no
   reverse primer at all - failed an assertion while the rule still held. The
   comment above this block warns against exactly that. */
ok("reverse primers are built once per end position, not inside the pairing",
   /revCache/.test(qpcrSrc)
   &&(qpcrSrc.match(/revFor\(re\)/g)||[]).length===1
   &&/for\(const \{P:R2,rs\} of (revFor\(re\)|revs)\)/.test(qpcrSrc));
ok("...and nothing recomputes a reverse primer inside the amp loop",
   !/for\(let amp[\s\S]{0,400}mk\(RC\(/.test(qpcrSrc));
/* Amplicon bounds: 70-200 bp is the standard qPCR range. */
ok("the amplicon search is the standard 70-200 bp",
   Q_AMP_MIN===70&&Q_AMP_MAX===200&&/amp=Q_AMP_MIN;amp<=Q_AMP_MAX/.test(qpcrSrc),
   {Q_AMP_MIN,Q_AMP_MAX});
/* The envelope the no-candidate message quotes must be the envelope searched:
   tools/prose.mjs rejects a typed number, and these pin the values it reads. */
ok("...and the rest of the envelope is named, not typed",
   Q_LEN_MIN===18&&Q_LEN_MAX===25&&Q_DTM_MAX===1.5&&Q_ROOM===90,
   {Q_LEN_MIN,Q_LEN_MAX,Q_DTM_MAX,Q_ROOM});
ok("...and the loop reads every one of them",
   [/fl=Q_LEN_MIN;fl<=Q_LEN_MAX/,/rl=Q_LEN_MIN;rl<=Q_LEN_MAX/,
    /mr\.length-Q_ROOM/,/>Q_DTM_MAX/].every(r=>r.test(qpcrSrc)));

/* ------------------------------------------------------------------ *
 * Base editing. 187 lines that had no tests and had never been reviewed.
 * ------------------------------------------------------------------ */
G("Base editing: windows, iSTOP codons, bystanders");
const BASE=await import("../js/tabs/base.js");

/* Windows are citations, not settings. Richter et al., Nat Biotechnol 2020:
   "positions 4-8 for SpABE8e", "consistent with those of the corresponding
   CBEs". The file shipped abe:[4,9], which is the Gaudelli 2017 window for
   ABE6.3/7.8/7.9 - not the editor this tab offers. */
ok("CBE window is 4-8",BASE.BE_WINDOW.cbe.join()==="4,8",BASE.BE_WINDOW.cbe);
ok("ABE8e window is 4-8, not 4-9",BASE.BE_WINDOW.abe.join()==="4,8",BASE.BE_WINDOW.abe);
ok("both windows are 5 nt wide, as the papers describe",
   BASE.BE_WINDOW.cbe[1]-BASE.BE_WINDOW.cbe[0]===4&&BASE.BE_WINDOW.abe[1]-BASE.BE_WINDOW.abe[0]===4);

/* iSTOP, checked against the genetic code rather than against itself: apply
   the stated edit to the stated base and the codon must become a real stop. */
const comp={A:"T",T:"A",G:"C",C:"G"};
let istopWrong=0, istopMissing=0, istopSpurious=0;
for(const cod of codons){
  const got=BASE.istopFor(cod);
  for(const t of got){
    const b=cod[t.off];
    let out;
    if(t.side==="sense"){
      // the editor converts a C on the sense strand to T
      if(b!=="C"){ istopWrong++; continue; }
      out=cod.slice(0,t.off)+"T"+cod.slice(t.off+1);
    }else{
      // the sense base pairs with a C on the antisense strand; editing that C
      // to T reads as G -> A on the sense strand
      if(comp[b]!=="C"){ istopWrong++; continue; }
      out=cod.slice(0,t.off)+"A"+cod.slice(t.off+1);
    }
    if(out!==t.res||GEN[out]!=="*") istopWrong++;
  }
  /* Completeness: brute-force every single C-to-T the editor could make, on
     either strand, and check the function found exactly the ones reaching a
     stop. */
  /* A codon that is ALREADY a stop is not an iSTOP target: turning TAG into
     TAA changes nothing about the protein. Brute-forcing without this
     exclusion reports TAG and TGA as "missed", which is the test being wrong,
     not the code. */
  const reach=[];
  if(GEN[cod]!=="*") for(let k=0;k<3;k++){
    if(cod[k]==="C"){ const o=cod.slice(0,k)+"T"+cod.slice(k+1); if(GEN[o]==="*") reach.push("sense"+k+o); }
    if(cod[k]==="G"){ const o=cod.slice(0,k)+"A"+cod.slice(k+1); if(GEN[o]==="*") reach.push("anti"+k+o); }
  }
  const found=got.map(t=>t.side+t.off+t.res);
  for(const r of reach) if(!found.includes(r)) istopMissing++;
  for(const f of found) if(!reach.includes(f)) istopSpurious++;
}
ok("every iSTOP edit really produces a stop codon",istopWrong===0,istopWrong);
ok("no reachable stop is missed, across all 64 codons",istopMissing===0,istopMissing);
ok("no codon is offered that cannot reach a stop",istopSpurious===0,istopSpurious);
ok("the classic four are the whole set",
   ["CAA","CAG","CGA","TGG"].every(c=>BASE.istopFor(c).length>0)
   && codons.filter(c=>BASE.istopFor(c).length).length===4,
   codons.filter(c=>BASE.istopFor(c).length).join(","));
ok("TGG gives two options, TGA and TAG",
   BASE.istopFor("TGG").map(t=>t.res).sort().join()==="TAG,TGA");

/* Bystanders: every other editable base inside the window, and nothing
   outside it. Position 9 must NOT count now that the window ends at 8. */
const sp="ACCCCCCCCCCCCCCCCCCA";                 // C everywhere from 2 to 19
ok("bystanders are found across the window",
   BASE.bystandersIn(sp,4,"cbe").join()==="5,6,7,8",BASE.bystandersIn(sp,4,"cbe").join());
ok("the edited position itself is not a bystander",
   !BASE.bystandersIn(sp,6,"cbe").includes(6));
ok("nothing outside the window counts",
   BASE.bystandersIn(sp,4,"cbe").every(p=>p>=4&&p<=8));
ok("position 9 is no longer counted (it was, with the 4-9 window)",
   !BASE.bystandersIn(sp,4,"cbe").includes(9));
ok("an ABE ignores C and counts A",
   BASE.bystandersIn("AAAAAAAAAAAAAAAAAAAA",4,"abe").join()==="5,6,7,8"
   && BASE.bystandersIn(sp,4,"abe").length===0);
ok("a clean window reports none",
   BASE.bystandersIn("ACGTGGGTGGGTGGGTGGGT",4,"cbe").length===0,
   BASE.bystandersIn("ACGTGGGTGGGTGGGTGGGT",4,"cbe"));

/* The TGG twin. A CBE reaches TGG -> TGA or TGG -> TAG through the antisense C
   at either of two adjacent bases; converting BOTH still gives TAA, a stop. So
   when the partner sits inside the window it is not a bystander, it is a second
   hit on the same intention. `spare` is how the caller excludes it. */
ok("a TGG twin inside the window is a bystander when not excluded",
   BASE.bystandersIn(sp,4,"cbe").includes(5));
ok("the excluded twin drops out, and only it",
   BASE.bystandersIn(sp,4,"cbe",5).join()==="6,7,8",
   BASE.bystandersIn(sp,4,"cbe",5).join());
ok("excluding a position outside the window changes nothing",
   BASE.bystandersIn(sp,4,"cbe",12).join()==="5,6,7,8");
ok("TGG offers its two stops at adjacent codon positions",
   BASE.istopFor("TGG").map(t=>t.off).sort().join()==="1,2",
   BASE.istopFor("TGG").map(t=>t.off).join());

/* Delivery is now a choice in this tab, not a hardcoded u6. Under RNP there
   is no Pol III, so neither the T-run nor the 5' G rule applies, and a guide
   eliminated under one delivery must survive the other. */
const tRunSpacer="ACGTTTTTTGCAATTGCAAG";          // contains T6
const u6g={spacer:tRunSpacer,gc:45,fails:[],warns:[]};
const rnpg={spacer:tRunSpacer,gc:45,fails:[],warns:[]};
gates(u6g,{deliv:"u6",nuc:"spcas9"});
gates(rnpg,{deliv:"rnp",nuc:"spcas9"});
ok("a T-run guide is eliminated under U6",u6g.fails.length>0,u6g.fails);
ok("...and survives under RNP, which the hardcoded u6 denied",rnpg.fails.length===0,rnpg.fails);
ok("the 5' G requirement is likewise U6-only",
   u6g.needG===true&&!rnpg.needG,{u6:u6g.needG,rnp:rnpg.needG});
/* The label must be in the list applyLang walks, or it stays French in EN. */
const tipsSrc2=readFileSync("js/core/tips.js","utf8");
const htmlSrc=readFileSync("index.html","utf8");
const i18nTxt=readFileSync("js/core/i18n.js","utf8");
ok("the base-editing delivery selector exists",/id="bDeliv"/.test(htmlSrc));
ok("...with both delivery options",
   /id="bDeliv"[\s\S]{0,260}value="u6"/.test(htmlSrc)&&/id="bDeliv"[\s\S]{0,260}value="rnp"/.test(htmlSrc));
/* applyLang used to walk a hand-maintained array of ids, so a new control
   could carry a perfectly good translation and still display in French. It
   now derives its list from the dictionary itself; this asserts the
   mechanism, and the loop below asserts the dictionary is complete. */
ok("...its label has an entry in both languages",
   /"l-bdeliv":"/.test(i18nTxt)&&(i18nTxt.match(/"l-bdeliv":"/g)||[]).length===2);
ok("applyLang derives its id list from the dictionary, not a hand list",
   /Object\.keys\(d\)\.forEach/.test(tipsSrc2)&&!/\["brandSub","shareBtn"/.test(tipsSrc2));
/* Every labelled control in the page must be translatable. This is the check
   that was missing when four new selectors shipped untranslated. */
const labelIds=[...htmlSrc.matchAll(/<span id="(l-[a-z0-9]+)"/g)].map(m=>m[1]);
const untranslated=labelIds.filter(id=>(i18nTxt.match(new RegExp('"'+id+'":"','g'))||[]).length!==2);
ok(`all ${labelIds.length} field labels are defined in French and English`,
   untranslated.length===0,untranslated.join(", "));
const i18nSrc=readFileSync("js/core/i18n.js","utf8");
ok("...and defined in both languages",
   (i18nSrc.match(/"l-bdeliv":/g)||[]).length===2,
   (i18nSrc.match(/"l-bdeliv":/g)||[]).length);

/* Splice-site offsets against UCSC's half-open exon coordinates, and the
   strand rule: donor and acceptor are defined in TRANSCRIPT orientation, so
   on a minus-strand gene the genomic "before" bases are the DONOR. */
/* Two assertions here read exon.start-2===998 on the literal {start:1000}.
   That is arithmetic on test-local data - a comment wearing a test's clothes -
   so they are gone. The convention they documented is stated above instead.

   MIRROR, NOT A TEST. `label` below is a local copy of the strand rule at
   js/tabs/base.js:134-135, which is inline in designBase and not exported.
   Swapping donor and acceptor there - the exact minus-strand bug recorded in
   the comment at js/tabs/base.js:116 - fails nothing here. Kept, flagged, and
   on the list for extraction; it is not evidence about production today. */
const label=(minus,where)=> where==="before" ? (minus?"donor":"acceptor")
                                             : (minus?"acceptor":"donor");
ok("MIRROR of base.js:134 - plus strand: before = acceptor, after = donor",
   label(false,"before")==="acceptor"&&label(false,"after")==="donor");
ok("MIRROR of base.js:134 - minus strand: the labels swap",
   label(true,"before")==="donor"&&label(true,"after")==="acceptor");

/* ------------------------------------------------------------------ *
 * Synonymous codon choice. A bug here changes the PROTEIN, silently, in an
 * oligo someone orders - so these are exhaustive over the genetic code
 * rather than spot checks.
 * ------------------------------------------------------------------ */
G("Codon options: every codon for the residue, not just the nearest");
const {codonOptions}=await import("../js/tabs/prime.js");

let badAA=0, incomplete=0, unsorted=0, dupes=0, wrongD=0;
for(const from of codons){
  for(const to of residues){
    const opts=codonOptions(from,to);
    // 1. every option really encodes the requested residue
    if(opts.some(o=>GEN[o.c]!==to)) badAA++;
    // 2. the list is COMPLETE - nothing silently dropped
    const expect=codons.filter(c=>GEN[c]===to).length;
    if(opts.length!==expect) incomplete++;
    // 3. no duplicates
    if(new Set(opts.map(o=>o.c)).size!==opts.length) dupes++;
    // 4. the substitution count is the real Hamming distance
    if(opts.some(o=>{let d=0;for(let k=0;k<3;k++)if(o.c[k]!==from[k])d++;return d!==o.d;})) wrongD++;
    // 5. sorted by substitution count, so the default really is the fewest
    for(let i=1;i<opts.length;i++) if(opts[i].d<opts[i-1].d) unsorted++;
  }
}
ok("every option encodes the requested residue (all 64 codons x 20 residues)",badAA===0,badAA);
ok("the option list is complete for every residue",incomplete===0,incomplete);
ok("no duplicate codons",dupes===0,dupes);
ok("the reported substitution count is the real Hamming distance",wrongD===0,wrongD);
ok("options are sorted fewest-substitutions first",unsorted===0,unsorted);
ok("a synonymous request returns the codon itself at distance 0",
   codonOptions("CAT","H")[0].d===0&&codonOptions("CAT","H")[0].c==="CAT");
ok("stop codons are reachable",codonOptions("CAA","*").length===3,
   codonOptions("CAA","*").map(o=>o.c).join(","));
ok("methionine and tryptophan have exactly one codon",
   codonOptions("AAA","M").length===1&&codonOptions("AAA","W").length===1);
/* The case that motivated this: a tie the old rule resolved by iteration
   order, handing the user one oligo and hiding the other. */
const tie=codonOptions("CAT","Q");
ok("H->Q from CAT offers BOTH single-substitution codons, not one",
   tie.filter(o=>o.d===1).length===2&&tie.map(o=>o.c).join()==="CAA,CAG",tie.map(o=>o.c).join());
/* There was an assertion here comparing codonOptions("CAT","Q") with itself -
   the x===x shape, true for any deterministic implementation including one
   that returns []. The order is already pinned exactly, above. */
/* Leucine is the stress case: six codons, reachable at 1, 2 and 3 subs. */
const leu=codonOptions("ATG","L");
ok("leucine returns all six codons",leu.length===6,leu.length);
ok("...spanning more than one substitution count",new Set(leu.map(o=>o.d)).size>1,
   leu.map(o=>o.c+":"+o.d).join(" "));

/* parseEdit is the seam that carries the options from the enumerator to the
   UI. Truncating the list there is invisible to the enumerator tests above,
   so it gets its own. */
const {parseEdit}=await import("../js/tabs/prime.js");
/* A synthetic CDS whose codon 133 is CAT (His) and codon 7 is ATA (Ile). */
const cdsArr=new Array(400).fill("GGA");
cdsArr[132]="CAT"; cdsArr[6]="ATA";
const CDS=cdsArr.join("");
const pH=parseEdit("p.H133Q",CDS);
ok("parseEdit resolves a protein-level request",!!pH&&!pH.err,pH&&pH.err);
ok("...and carries EVERY synonymous codon through to the UI",
   pH.alts&&pH.alts.length===2&&pH.alts.map(a=>a.c).join()==="CAA,CAG",
   pH.alts&&pH.alts.map(a=>a.c).join());
ok("...with the original codon and residues attached for the explanation",
   pH.fromCod==="CAT"&&pH.aaFrom==="H"&&pH.aaTo==="Q"&&pH.aaPos===133,
   JSON.stringify({f:pH.fromCod,a:pH.aaFrom,b:pH.aaTo,p:pH.aaPos}));
ok("...defaulting to the fewest substitutions",pH.alts[0].d<=pH.alts[1].d);
const pM=parseEdit("p.I7M",CDS);
ok("a single-codon residue carries exactly one option",pM.alts&&pM.alts.length===1,
   pM.alts&&pM.alts.length);
ok("a mismatched residue is reported, not silently designed",
   parseEdit("p.W133Q",CDS).err==="aa-mismatch",parseEdit("p.W133Q",CDS).err);
ok("a nucleotide-level edit carries no codon options",
   !parseEdit("c.400G>A",CDS).alts);

/* ------------------------------------------------------------------ *
 * Primer melting temperature. The file used the Breslauer 1986 set, which
 * ran ~8 C hot, while js/tabs/primers.js derives the annealing temperature
 * as min(Tm) + 1 - so an inflated Tm went straight to the thermocycler and
 * the PCR simply produced nothing.
 * ------------------------------------------------------------------ */
G("Primer Tm: SantaLucia 1998 unified parameters");
const PRIM=await import("../js/bio/primers.js");
const primSrc=readFileSync("js/bio/primers.js","utf8");
/* Pin the table to the publication. A nearest-neighbour set is a citation,
   not a tuning knob: if these numbers change, the Tm the user anneals at
   changes with them, so the change must be deliberate. */
const SL={AA:[-7.9,-22.2],AT:[-7.2,-20.4],TA:[-7.2,-21.3],CA:[-8.5,-22.7],GT:[-8.4,-22.4],
          CT:[-7.8,-21.0],GA:[-8.2,-22.2],CG:[-10.6,-27.2],GC:[-9.8,-24.4],GG:[-8.0,-19.9]};
/* Parse the shipped NN object and compare numerically, rather than matching a
   regex built from the numbers - a regex that fails to compile reads exactly
   like a table that is wrong. */
const nnLit=primSrc.match(/const NN=\{([\s\S]*?)\};/);
const shipped={};
if(nnLit) for(const m of nnLit[1].matchAll(/([ACGT]{2}):\[(-?[\d.]+),(-?[\d.]+)\]/g))
  shipped[m[1]]=[parseFloat(m[2]),parseFloat(m[3])];
ok("the NN table was found in the source",Object.keys(shipped).length===10,Object.keys(shipped).length);
const wrong=Object.entries(SL).filter(([k,[h,e]])=>
  !shipped[k]||shipped[k][0]!==h||shipped[k][1]!==e).map(([k])=>k);
ok("the shipped table is SantaLucia 1998 Table 2, all ten dimers",wrong.length===0,wrong.join(", "));
ok("helix initiation is present for both end types (Breslauer had none)",
   /INIT_GC=\[0\.1,-2\.8\]/.test(primSrc)&&/INIT_AT=\[2\.3,4\.1\]/.test(primSrc));
ok("the Breslauer values are gone",!/-9\.1,\s*-24\.0/.test(primSrc));
/* The Sanger tab prints which method produced the Tm it shows. That footnote
   kept citing Breslauer 1986 with a Schildkraut salt correction - Primer3's
   tp=0 / sc=0 defaults - for every run after the table was replaced, so the
   number on screen and the method named under it came from different papers.
   Tied together here so they cannot drift again. */
{
  const tabSrc=readFileSync("js/tabs/primers.js","utf8");
  /* Two sorthint blocks in this renderer: the cycling programme and the Tm
     footnote. Taking the first matched the wrong one. */
  const foot=(tabSrc.match(/class="sorthint">\$\{fr[\s\S]*?\}<\/div>/g)||[])
              .find(b=>/Tm (calculée|computed)/.test(b))||"";
  ok("the Sanger tab states a Tm method at all",/Tm (calculée|computed)/.test(foot));
  ok("...and names the parameter set the code actually uses",
     /SantaLucia 1998/.test(foot)&&/SantaLucia 1998/.test(primSrc));
  ok("...in both languages",(foot.match(/SantaLucia 1998/g)||[]).length>=2);
  ok("...and no longer credits the set that was removed",
     !/Breslauer/.test(foot)&&!/Schildkraut/.test(foot));
  /* Primer3 numbers the tables tp=0 Breslauer, tp=1 SantaLucia, and the salt
     corrections sc=0 Schildkraut-Lifson, sc=1 SantaLucia (oligotm(1)). The
     footnote claimed formula 0, which is the one it is not. */
  ok("...and quotes the Primer3 equivalents that match SantaLucia, not Breslauer",
     /PRIMER_TM_FORMULA=1/.test(foot)&&!/PRIMER_TM_FORMULA=0/.test(foot));
  /* The salt is a control now, not a fixed 50 mM, so the footnote no longer
     hard-codes it: it reads the whole set of conditions from the design, and
     the one place the default still lives is NA_M in the code. The footnote
     must therefore NOT state a bare "50 mM" (that would pin a value the reader
     can change) and must keep NA_M = 0.05 as the single home of the default. */
  ok("the salt default still has exactly one home in the code, and the footnote does not re-state it",
     !/50 mM/.test(foot)&&/NA_M\s*=\s*0\.05/.test(primSrc));
  /* The Mg2+ correction is a different method from the monovalent one, and the
     footnote names it so a reader can check the number against the right
     paper - the same reason it names SantaLucia for the NN set. */
  ok("...and the footnote names the divalent method it now applies",
     /Owczarzy 2008/.test(foot)&&(foot.match(/Owczarzy 2008/g)||[]).length>=2);
  /* The conditions are a control now, not constants, so the footnote reads the
     whole set - oligo nM, Na+, Mg2+, dNTP - from the DESIGN through condWords,
     not from typed numbers: a Tm quoted without the conditions it was computed
     at is not reproducible, one quoted with the WRONG conditions is worse than
     silent, and the caption is rebuilt on every language switch, so a reader
     who changed a condition after designing must not be shown the new one
     beside the old Tm. */
  ok("the conditions are read from the design, not typed",
     (foot.match(/\$\{condWords\(P\.cond,(true|false)\)\}/g)||[]).length===2
     &&!/\b50 nM\b/.test(foot),
     (foot.match(/\$\{[^}]*cond[^}]*\}|\$\{[^}]*nM[^}]*\}/g)||["absent"]).join(" / "));
  ok("...and the default it falls back to is the one in the code",
     /PRIMER_NM\s*=\s*250/.test(primSrc));
}

/* Values computed by an independent implementation of the same published
   parameters, to three significant figures. */
const nearTm=(a,b,tol)=>Math.abs(a-b)<=tol;
/* The three reference values were computed by an independent implementation
   at 50 nM, which is what this file used to assume. They are asserted AT 50 nM
   rather than rewritten for the new default: the published figure is the
   anchor, and moving it to follow a UI default would be moving the ruler. The
   default is checked separately, just below. */
ok("AT-rich 26-mer ~50.6 C at 50 nM",nearTm(PRIM.primerTm("GGCACCATTAAAGAAAATATCATCTT",50),50.6,0.2),
   PRIM.primerTm("GGCACCATTAAAGAAAATATCATCTT",50));
ok("mixed 23-mer ~58.9 C at 50 nM",nearTm(PRIM.primerTm("AGCACATGACGGAGGTTGTGAGG",50),58.9,0.2),
   PRIM.primerTm("AGCACATGACGGAGGTTGTGAGG",50));
ok("M13 -21 primer ~56.5 C at 50 nM",nearTm(PRIM.primerTm("GTAAAACGACGGCCAGTGCC",50),56.5,0.2),
   PRIM.primerTm("GTAAAACGACGGCCAGTGCC",50));
/* The parameter, and the direction it moves Tm. More primer in the tube melts
   the duplex higher - R*ln(C/4) - so a default of 250 nM must read ABOVE the
   50 nM figure, by about 2 C. A control wired to nothing would pass the three
   assertions above and fail these two. */
ok("the default concentration is 250 nM",PRIM.PRIMER_NM===250,PRIM.PRIMER_NM);
ok("...and raising the concentration raises Tm, by about 2 C",
   PRIM.primerTm("AGCACATGACGGAGGTTGTGAGG")>PRIM.primerTm("AGCACATGACGGAGGTTGTGAGG",50)
   && nearTm(PRIM.primerTm("AGCACATGACGGAGGTTGTGAGG")-PRIM.primerTm("AGCACATGACGGAGGTTGTGAGG",50),1.95,0.3),
   PRIM.primerTm("AGCACATGACGGAGGTTGTGAGG")-PRIM.primerTm("AGCACATGACGGAGGTTGTGAGG",50));
ok("...and every offered choice is a positive concentration",
   PRIM.PRIMER_NM_CHOICES.length>=3 && PRIM.PRIMER_NM_CHOICES.every(v=>v>0)
   && PRIM.PRIMER_NM_CHOICES.includes(PRIM.PRIMER_NM),PRIM.PRIMER_NM_CHOICES);

/* ---- adjustable ion conditions: free Mg2+ (von Ahsen 2001), the Owczarzy
   2008 divalent increment, the documented polymerase profiles, and the proof
   that the default path is byte-for-byte the old monovalent one. Reference
   numbers were MEASURED from this implementation and pinned, so a later edit
   that moves one has to own it; the directions and the invariants are what the
   published methods guarantee. The divalent increment itself was cross-checked
   against Biopython's Owczarzy-2008 salt_correction and agrees to ~1e-14 K -
   see VALIDATION.md. ---- */
{
  const s="AGCACATGACGGAGGTTGTGAGG";
  const near=(a,b,t)=>Math.abs(a-b)<=(t||1e-5);
  const mono=PRIM.primerTm(s,{nM:250,na:50,mg:0,dntp:0});
  /* The one guarantee that lets this ship without re-validating every existing
     Tm: with no divalent ion the Owczarzy increment is exactly zero, so the
     object form at Mg2+ 0 and the bare scalar give the identical number the
     file has printed for years - not merely close, equal. */
  ok("Mg2+ = 0 reproduces the monovalent Tm EXACTLY, scalar or object",
     PRIM.primerTm(s,50)===PRIM.primerTm(s,{nM:50})
     && PRIM.primerTm(s)===mono,
     [PRIM.primerTm(s,50),PRIM.primerTm(s,{nM:50}),PRIM.primerTm(s),mono]);
  /* free Mg2+ = total when nothing chelates it; the quadratic with Ka = 3e4
     M^-1 reproduces Biopython's method-7 value to 1e-4 mM. */
  ok("free Mg2+ equals total when no dNTP is present",PRIM.freeMg(0.002,0)===0.002);
  ok("free Mg2+ follows the chelation quadratic once dNTP is present",
     near(PRIM.freeMg(0.002,0.0008)*1000,1.221255,1e-4),PRIM.freeMg(0.002,0.0008)*1000);
  ok("free Mg2+ falls as dNTP rises and never goes negative",
     PRIM.freeMg(0.002,0)>PRIM.freeMg(0.002,0.0008)
     && PRIM.freeMg(0.002,0.0008)>PRIM.freeMg(0.002,0.002)
     && PRIM.freeMg(0.002,0.004)>0,
     [PRIM.freeMg(0.002,0.0008),PRIM.freeMg(0.002,0.002),PRIM.freeMg(0.002,0.004)]);
  /* Owczarzy 2008: Mg2+ stabilises the duplex, so it raises the Tm. */
  ok("Mg2+ raises the Tm above the monovalent baseline",
     PRIM.primerTm(s,{nM:250,na:50,mg:2,dntp:0})>mono);
  /* dNTP chelates Mg2+, so the duplex sees LESS than the total: adding dNTP
     lowers the Mg2+ gain, but free Mg2+ stays positive so the Tm stays above
     the monovalent baseline. This is the total-vs-free distinction the UI warns
     about, proven on the number. */
  ok("dNTP chelation lowers the Mg2+ Tm gain but keeps it above baseline",
     PRIM.primerTm(s,{nM:250,na:50,mg:2,dntp:0.8})<PRIM.primerTm(s,{nM:250,na:50,mg:2,dntp:0})
     && PRIM.primerTm(s,{nM:250,na:50,mg:2,dntp:0.8})>mono);
  /* The documented buffer compositions, and that "custom" is the historical
     default so selecting it changes nothing. */
  ok("the profiles carry the manufacturers' documented values",
     PRIM.PCR_PROFILES.q5.mg===2.0 && PRIM.PCR_PROFILES.phusion.mg===1.5
     && PRIM.PCR_PROFILES.gotaq.mg===1.5
     && PRIM.PCR_PROFILES.q5.dntp===0.8 && PRIM.PCR_PROFILES.phusion.dntp===0.8
     && PRIM.PCR_PROFILES.gotaq.dntp===0.8
     && PRIM.PCR_PROFILES.q5.na===PRIM.NA_DEFAULT,JSON.stringify(PRIM.PCR_PROFILES));
  /* And as a rule, so a profile added later cannot arrive half-documented:
     every buffer but "custom" names a real divalent concentration and the
     200 uM-each dNTP both manufacturers prescribe. "custom" is the one that
     must stay at the bare defaults, since selecting it has to change nothing. */
  for(const k of Object.keys(PRIM.PCR_PROFILES)){
    const p=PRIM.PCR_PROFILES[k];
    ok(`the ${k} profile sets the monovalent to the documented default`,
       p.na===PRIM.NA_DEFAULT,p);
    ok(k==="custom"
       ? "...and custom alone carries no divalent, so picking it moves no Tm"
       : `...and the ${k} buffer names a real Mg2+ and the prescribed dNTP total`,
       k==="custom" ? (p.mg===PRIM.MG_DEFAULT&&p.dntp===PRIM.DNTP_DEFAULT)
                    : (p.mg>0&&p.dntp>0),p);
  }
  ok("...and the custom profile is the documented default, so it changes nothing",
     PRIM.PCR_PROFILES.custom.na===PRIM.NA_DEFAULT
     && PRIM.PCR_PROFILES.custom.mg===PRIM.MG_DEFAULT
     && PRIM.PCR_PROFILES.custom.dntp===PRIM.DNTP_DEFAULT
     && PRIM.primerTm(s,{nM:250,...PRIM.PCR_PROFILES.custom})===PRIM.primerTm(s));
  ok("the documented defaults are 50 mM Na+, 0 mM Mg2+, 0 mM dNTP",
     PRIM.NA_DEFAULT===50 && PRIM.MG_DEFAULT===0 && PRIM.DNTP_DEFAULT===0);
  /* A Q5 run melts about 6 C above the monovalent default, the magnitude the
     Owczarzy-2008 divalent term gives for 2 mM Mg2+ / 0.8 mM dNTP and the
     reference implementation reproduces (VALIDATION.md). */
  ok("the Q5 profile reads about 6 C above the monovalent default, and is finite",
     isFinite(PRIM.primerTm(s,{nM:250,...PRIM.PCR_PROFILES.q5}))
     && near(PRIM.primerTm(s,{nM:250,...PRIM.PCR_PROFILES.q5})-mono,6.0,0.3),
     PRIM.primerTm(s,{nM:250,...PRIM.PCR_PROFILES.q5})-mono);
  /* Null and non-physical inputs fall back to the documented default rather
     than producing NaN: na<=0 would break ln(), mg<0 and dntp<0 are
     meaningless, nM<=0 too. Each must read as the plain default. */
  ok("null, zero and negative conditions fall back to the default, never NaN",
     [null,{nM:0},{nM:250,na:0},{nM:250,na:-10},{nM:250,mg:-1},{nM:250,dntp:-5}]
       .every(c=>PRIM.primerTm(s,c)===PRIM.primerTm(s)));
}
ok("Tm rises with GC at fixed length",
   PRIM.primerTm("GCGCGCGCGCGCGCGCGCGC")>PRIM.primerTm("ACGTACGTACGTACGTACGT")
   && PRIM.primerTm("ACGTACGTACGTACGTACGT")>PRIM.primerTm("ATATATATATATATATATAT"));
ok("Tm rises with length at fixed composition",
   PRIM.primerTm("ACGTACGTACGTACGTACGTACGT")>PRIM.primerTm("ACGTACGTACGTACGT"));
ok("a 2-mer does not crash, a 1-mer is NaN",
   Number.isFinite(PRIM.primerTm("AT"))&&Number.isNaN(PRIM.primerTm("A")));

/* Preferred vs acceptable. Correcting the parameter set lowered every Tm by
   about 8 C; a hard 57 C floor then returned nothing on AT-rich targets. */
ok("the preferred window is the protocol convenience range",
   PRIM.TM_PREF[0]===57&&PRIM.TM_PREF[1]===66,PRIM.TM_PREF);
ok("the acceptable window is wider, so AT-rich targets still yield primers",
   PRIM.TM_OK[0]<PRIM.TM_PREF[0]&&PRIM.TM_OK[1]>PRIM.TM_PREF[1],PRIM.TM_OK);
const atRich=PRIM.primerStats("CAGGAAACAGCTATGACCATGATTAC");   // 54.1 C
ok("an AT-rich primer below 57 C is accepted but NOT marked preferred",atRich.ok&&!atRich.tmPref,
   JSON.stringify({tm:+atRich.tm.toFixed(1),ok:atRich.ok,tmPref:atRich.tmPref}));
const good=PRIM.primerStats("AGCACATGACGGAGGTTGTGAGG");
ok("a primer inside the preferred window is marked preferred",good.ok&&good.tmPref,
   {tm:good.tm,tmPref:good.tmPref});

/* The Sanger forward band, and the fallback the repeat rule opens. These are
 * quoted by the "distant primer" tooltip, by the widened-search note and by
 * the failure message, so they live in bio/primers.js rather than in the tab:
 * a number with two homes is a number that will disagree with itself. */
ok("the forward band is a range, narrow to wide",
   PRIM.TOCUT_BAND[0]<PRIM.TOCUT_BAND[1],JSON.stringify(PRIM.TOCUT_BAND));
ok("...and the fallback band reaches further than it, or it would be no fallback",
   PRIM.FAR_BAND>PRIM.TOCUT_BAND[1],
   JSON.stringify({far:PRIM.FAR_BAND,band:PRIM.TOCUT_BAND}));
/* A Sanger read is reliable to roughly 700-900 bases. A fallback band beyond
   that would offer a primer whose trace never reaches the cut, which is worse
   than offering nothing - the reader would order it. */
ok("...and stays inside what a Sanger read can cross",PRIM.FAR_BAND<=700,PRIM.FAR_BAND);

/* ---------- REPEAT MASKING ----------
 * Reported: on MAPK15, not one of the three Sanger pairs returned a single
 * band, and on CASP3 UCSC In-Silico PCR returned nothing at all. Both pairs
 * passed every criterion the site checked - length, Tm, GC, homopolymer, N -
 * because the one that mattered was not checked: the primers sat in Alu
 * elements. The Alu family runs to about a million copies in the human
 * genome, so such a primer has not one annealing site but hundreds of
 * thousands, and the PCR makes a mixture.
 *
 * The information was already on the wire and was being thrown away. UCSC
 * serves the sequence SOFT-MASKED - lower case where RepeatMasker called a
 * repeat - and every tab did .toUpperCase() on arrival. Measured on a 300 nt
 * CASP3 window from the live API: 131 of 300 bases lower case.
 *
 * So the check costs no extra request, and it covers every repeat class
 * RepeatMasker knows, not just Alu. */
ok("repeatFrac counts the lower-case bases UCSC soft-masks, and only those",
   PRIM.repeatFrac("ACGTacgt")===0.5&&PRIM.repeatFrac("ACGTACGT")===0,
   PRIM.repeatFrac("ACGTacgt"));
ok("...reads an empty stretch as 0 rather than dividing by zero",
   PRIM.repeatFrac("")===0&&PRIM.repeatFrac(null)===0,PRIM.repeatFrac(""));
ok("...and counts a masked ambiguous base too, lower-case n being masked as well",
   PRIM.repeatFrac("nnnn")===1,PRIM.repeatFrac("nnnn"));

const REP_SEQ="AGCACATGACGGAGGTTGTGAGG";
ok("a primer that is wholly inside a repeat is refused",
   !PRIM.primerStats(REP_SEQ,250,REP_SEQ.toLowerCase()).ok,"");
ok("...while the SAME primer with no mask given is accepted, so a caller that "
   +"has no masking changes nothing",
   PRIM.primerStats(REP_SEQ,250).ok,"");
{
  /* Half masked is the boundary, and the boundary is refused: REPEAT_REFUSE is
     applied as rep<REPEAT_REFUSE, not <=. Built from the real threshold so
     moving the constant moves the test with it. */
  const L=REP_SEQ.length, cut=Math.round(L*PRIM.REPEAT_REFUSE);
  const atThreshold=REP_SEQ.slice(0,cut).toLowerCase()+REP_SEQ.slice(cut);
  const under=REP_SEQ.slice(0,cut-3).toLowerCase()+REP_SEQ.slice(cut-3);
  const a=PRIM.primerStats(REP_SEQ,250,atThreshold), u=PRIM.primerStats(REP_SEQ,250,under);
  ok("...half masked or more is refused",!a.ok&&a.rep>=PRIM.REPEAT_REFUSE,
     a.rep.toFixed(3));
  ok("...just under the threshold the primer is kept, because a repeat under "
     +"the 5' end is not the same defect as a primer sitting in one",
     u.ok&&u.rep<PRIM.REPEAT_REFUSE,u.rep.toFixed(3));
  ok("...and a kept primer still SAYS it touches a repeat, so the reader can weigh it",
     u.inRepeat===true&&PRIM.primerStats(REP_SEQ,250,REP_SEQ).inRepeat===false,
     JSON.stringify({kept:u.inRepeat,clean:PRIM.primerStats(REP_SEQ,250,REP_SEQ).inRepeat}));
  ok("...the mask changes nothing else about the primer it measures",
     u.tm===PRIM.primerStats(REP_SEQ,250).tm&&u.gc===PRIM.primerStats(REP_SEQ,250).gc,
     JSON.stringify({tm:u.tm,gc:u.gc}));
}

/* The mask has to survive the trip to the primer, and on a minus-strand gene
 * that trip goes through a reverse complement. RC() maps every character it
 * does not know to "N" - lower-case bases included - so the mask would arrive
 * uppercase, repeatFrac would read 0, and every minus-strand gene would be
 * silently exempt from the check. That is worse than not checking at all. */
{
  const {RC:RCp,RCk:RCpk}=await import("../js/bio/seq.js");
  ok("RC() flattens soft-masking, which is why the mask cannot ride through it",
     RCp("acgt")==="NNNN",RCp("acgt"));
  ok("RCk() complements the same bases and keeps the case",
     RCpk("acgt")==="acgt"&&RCpk("ACGT")==="ACGT",RCpk("acgt"));
  ok("...and still answers N for a character that is not a base",
     RCpk("xACGT")==="ACGTN",RCpk("xACGT"));
  ok("...so a masked stretch keeps the same masked fraction after RCk()",
     PRIM.repeatFrac(RCpk("ACGTacgt"))===PRIM.repeatFrac("ACGTacgt"),"");
}

/* Why the window had to widen, measured rather than asserted. Over the same
   candidate pool, correcting the parameter set WITHOUT widening collapses
   yield on AT-rich flanks - the regime CFTR exon 11 sits in - which in the UI
   reads as "no primer meets the criteria". Deterministic generator, so this
   is a fixed number and not a coin flip. */
let pSeed=20261013;
const prnd=()=>((pSeed=(pSeed*1103515245+12345)&0x7fffffff)/0x7fffffff);
const pMkSeq=(n,gc)=>{let q="";for(let i=0;i<n;i++)q+=prnd()<gc?("GC"[prnd()<0.5?0:1]):("AT"[prnd()<0.5?0:1]);return q;};
const pYieldAt=gc=>{
  let pool=0,narrow=0,wide=0;
  for(let i=0;i<20000;i++){
    const L=18+Math.floor(prnd()*10), q=pMkSeq(L,gc);
    const gcPct=100*(q.match(/[GC]/g)||[]).length/q.length;
    if(gcPct<35||gcPct>65) continue;
    pool++;
    const st=PRIM.primerStats(q);
    if(st.tm>=PRIM.TM_PREF[0]&&st.tm<=PRIM.TM_PREF[1]) narrow++;
    if(st.ok) wide++;
  }
  return {pool,narrow:narrow/pool,wide:wide/pool};
};
const atRichYield=pYieldAt(0.30), balanced=pYieldAt(0.50);
ok("AT-rich pool is large enough to measure",atRichYield.pool>2000,atRichYield.pool);
ok("the preferred window ALONE nearly empties an AT-rich region",
   atRichYield.narrow<0.15,(100*atRichYield.narrow).toFixed(0)+" %");
ok("the acceptable window keeps AT-rich regions designable",
   atRichYield.wide>0.30,(100*atRichYield.wide).toFixed(0)+" %");
ok("...a 3-fold or better recovery, which is why it was widened",
   atRichYield.wide/atRichYield.narrow>3,(atRichYield.wide/atRichYield.narrow).toFixed(1)+"x");
ok("balanced-GC regions are not harmed by the widening",
   balanced.wide>=balanced.narrow,
   [(100*balanced.narrow).toFixed(0),(100*balanced.wide).toFixed(0)].join(" -> "));

/* RT-qPCR keeps a TIGHT 58-63 C window and must: two-step qPCR anneals and
   extends at a fixed 60 C, so unlike Sanger you cannot lower the annealing
   temperature to suit the primers. That makes the Tm correction matter more
   here, not less - the old set was selecting primers whose real Tm was near
   52 C and running them at 60 C. Check the tight window is still reachable. */
let qSeed=7777;
const qrnd=()=>((qSeed=(qSeed*1103515245+12345)&0x7fffffff)/0x7fffffff);
const qMk=(n,gc)=>{let q="";for(let i=0;i<n;i++)q+=qrnd()<gc?("GC"[qrnd()<0.5?0:1]):("AT"[qrnd()<0.5?0:1]);return q;};
let qPool=0,qPass=0; const qTms=[];
for(let i=0;i<40000;i++){
  const L=18+Math.floor(qrnd()*8), q=qMk(L,0.50), st=PRIM.primerStats(q);
  if(!st.ok) continue; qPool++;
  if(st.tm>=58&&st.tm<=63){ qPass++; qTms.push(st.tm); }
}
qTms.sort((x,y)=>x-y);
ok("the RT-qPCR 58-63 C window is still reachable after the Tm correction",
   qPass/qPool>0.15,(100*qPass/qPool).toFixed(0)+" %");
ok("...and its passers sit near the 60 C anneal, not below it",
   Math.abs(qTms[Math.floor(qTms.length/2)]-60)<1.5,qTms[Math.floor(qTms.length/2)].toFixed(1));

/* ------------------------------------------------------------------ *
 * The export layer. It was wrong twice in one day - the prime sheet, then
 * a Design sheet that dropped every backup guide and reduced each exonic
 * paralogue to a bare count - and both were found by a human opening a
 * spreadsheet. It had no tests at all. These run headless because nothing
 * in export.js touches the DOM.
 * ------------------------------------------------------------------ */
G("Export: column shape, backups, paralogue names, both languages");
const EX=await import("../js/io/export.js");
const ST=(await import("../js/core/state.js")).S;

const guide=(rank,score,spacer,exonN,genes,worst)=>({finalRank:rank,S:score,spacer,pam:"TGG",strand:"+",
  cut:100,gc:55,rs2:43,cfd:95,mit:95,oofFinal:65,mm:[0,0,0,4],exonN,exonGenes:genes,
  exonWorst:worst==null?(exonN?0.5:null):worst,needG:false});
function seedDesign(){
  ST.cfg={gene:"RHO",species:"hg38",n:3,deliv:"rnp",nuc:"spcas9",annot:"gencode"};
  ST.exon={n:3,nTx:10,nTot:15,len:200,pos:0.24};
  /* The provenance of the numbering, which the sheet now has to carry. */
  ST.ref={chrom:"chr15",name:"ENST00000296271.5"};
  ST.src="GENCODE"; ST.fetched="2026-10-23";
  ST.final=[guide(1,76,"TGTGGCAATAGTCCGGCCTT",0,[]),
            guide(2,24,"AGCAAGTTACCTTTATAGGT",0,[]),
            guide(3,37.7,"TGCAGCCTGTGGCAATAGTC",1,["STAC"]),
            guide(4,23.9,"GCAAGTTACCTTTATAGGTT",2,["ARHGAP32","TMEM168"]),   // the backup
            {finalRank:null,gateFail:"G1",S:97.6,spacer:"AAAGGCCGGACTATTGCCAC"}];
}
seedDesign(); ST.lang="fr";
let t=EX.tableRows();
const widths=[...new Set(t.map(r=>r.length))];
ok("every row has the same column count as the header",widths.length===1,widths);
ok("all ranked guides are exported, backups included",t.length-1===4,t.length-1);
ok("a gate-failed guide is NOT exported",!t.slice(1).some(r=>r.includes("AAAGGCCGGACTATTGCCAC")));
ok("the Verdict column distinguishes choices from the backup",
   t.slice(1).map(r=>r[1]).join("|")==="choix n° 1|choix n° 2|choix n° 3|réserve",
   t.slice(1).map(r=>r[1]).join("|"));
ok("Rang comes from finalRank, not the row index",t.slice(1).map(r=>r[0]).join()==="1,2,3,4");
/* Found by PREFIX, because the header now also states the CFD floor the
   column was computed at - the value a reader needs months later to know what
   this column counted, and why the rows above are in this order. */
const exonCol=t[0].findIndex(h=>/^Off-targets exoniques/.test(h));
ok("the exonic column names the floor it was computed at",
   t[0][exonCol]==="Off-targets exoniques (CFD ≥ 0,023)",t[0][exonCol]);
{ /* ...and the header follows the reader's choice, or the workbook claims a
     threshold that did not produce it. Restored immediately: every assertion
     after this one is written against the default. */
  const keep=ST.exonMin;
  ST.exonMin=0; const h0=EX.tableRows()[0][exonCol];
  ST.exonMin=0.1; const h1=EX.tableRows()[0][exonCol];
  ST.exonMin=keep;
  ok("...and follows the floor actually in force, zero being the absence of one",
     h0==="Off-targets exoniques (aucun seuil)"
     &&h1==="Off-targets exoniques (CFD ≥ 0,1)",[h0,h1].join(" / "));
}
ok("the paralogue NAMES reach the file, not just the count",
   t[1][exonCol]==="0"&&t[3][exonCol]==="1 (STAC)"&&t[4][exonCol]==="2 (ARHGAP32, TMEM168)",
   [t[3][exonCol],t[4][exonCol]].join(" / "));
/* The worst exonic CFD has a column of its own: it is what the ranking orders
   on inside a score band, and a workbook that ranks on a number it does not
   print cannot be checked. */
{ const wCol=t[0].findIndex(h=>/^Pire CFD exonique/.test(h));
  ok("the workbook prints the worst exonic CFD the ranking orders on",
     wCol>exonCol&&t[1][wCol]===""&&t[3][wCol]===0.5,
     {wCol,clean:t[1][wCol],risky:t[3][wCol]}); }
/* An exon number is meaningless without the catalogue that assigned it. The
   Method says so itself - the catalogue changes the reference transcript, the
   numbering and the constitutivity - and the sheet used to print "Exon 3" and
   stop there. A workbook read in two years, against a newer GENCODE release,
   could not be checked against anything. */
{
  const col=n=>t[0].indexOf(n);
  const iE=col("Exon"), iA=col("Annotation"),
        iT=col("Transcrit de référence"), iD=col("Données UCSC lues le");
  ok("the sheet names the catalogue that numbered the exon",
     iA===iE+1&&t[1][iA]==="GENCODE",{iE,iA,v:t[1]&&t[1][iA]});
  ok("...the reference transcript the numbering is relative to",
     iT===iA+1&&t[1][iT]==="ENST00000296271.5",t[1]&&t[1][iT]);
  ok("...and the day the catalogue was read, since UCSC serves no version",
     iD===iT+1&&/^20\d\d-\d\d-\d\d$/.test(t[1][iD]),t[1]&&t[1][iD]);
  ok("...on every row, not only the first",
     t.slice(1).every(r=>r[iA]==="GENCODE"&&r[iT]&&r[iD]),
     t.slice(1).map(r=>[r[iA],r[iT],r[iD]].join("|")).join(" ; "));
  /* And it must degrade to empty rather than to a guess: a session that never
     recorded the date must not print today's. */
  { const keep=ST.fetched; ST.fetched=null;
    const blank=EX.tableRows();
    ST.fetched=keep;
    ok("...and says nothing rather than inventing a date it does not have",
       blank[1][iD]==="",blank[1][iD]); }
  /* A new gene clears it, or a failure between the click and the fetch would
     leave an export stamped with the previous gene's read date - a date that
     is not wrong in form, only about something else.
     Checked against the CODE rather than against a quoted line: every field
     runGene() goes on to set must be cleared first, which is the rule that
     was broken when S.fetched was cleared and its eight companions were not.
     A guard that quotes one line passes the moment the line is reformatted
     and says nothing about the field added next to it. */
  { const flow=readFileSync("js/flow.js","utf8");
    const clear=(flow.match(/function clearGeneModel\(\)\{([\s\S]*?)\n\}/)||["",""])[1];
    ok("the flow has one place that clears what a gene change invalidates",
       clear.length>40,clear.slice(0,80));
    /* The body of runGene, from its try to the end of the function. */
    const run=flow.slice(flow.indexOf("export async function runGene()"));
    const body=run.slice(0,run.indexOf("\nexport ",10)>0?run.indexOf("\nexport ",10):run.length);
    /* THE SCOPE, asserted before it is used. A review added one space -
       "runGene ()" - and indexOf returned -1, slice(-1) gave the file's last
       character, the field scan found nothing, and the assertion below passed
       while the defect it exists for was present. "Nothing found" and
       "nothing looked at" must not be the same answer. */
    ok("runGene's body was found before it was searched",
       flow.includes("export async function runGene()")&&body.length>400,
       body.length+" chars");
    const set=[...new Set([...body.matchAll(/\bS\.([a-zA-Z]+)\s*=(?!=)/g)].map(m=>m[1]))]
      .filter(k=>k!=="cfg");          // cfg is rebuilt from the form on the line above
    const missed=set.filter(k=>!new RegExp("S\\."+k+"\\s*=").test(clear));
    ok("...and it clears every field the search goes on to set",
       missed.length===0,"not cleared: "+missed.join(", "));
    ok("...the read date among them",/S\.fetched\s*=\s*null/.test(clear),clear);
    /* And EVERY panel is redrawn from the cleared state, from inside the
       function that does the clearing. The first version redrew two of five
       and left the map, the guide table and the CRISPOR box showing the
       previous gene - with its FASTA still copyable. Checked as a set, not
       as a line, so a sixth panel added later has to be added here too. */
    /* Derived from js/ui/render.js and js/ui/map.js rather than typed here:
       the comment used to promise that a sixth panel would have to be added
       to this list, and a typed list promises nothing of the kind. Every
       exported render* function must be called by the clear. */
    const renSrc=readFileSync("js/ui/render.js","utf8")+readFileSync("js/ui/map.js","utf8");
    const PANELS=[...new Set([...renSrc.matchAll(/export function (render[A-Z]\w*)/g)]
      .map(m=>m[1]))]
      /* renderGateTable draws the static criteria table and renderFinal's
         helpers are not panels of the gene; the ones a gene change
         invalidates are those that read S.exons, S.guides, S.seq or S.final. */
      .filter(f=>{ const i=renSrc.indexOf("export function "+f);
        const body=renSrc.slice(i,i+2600);
        return /S\.(?:exons|guides|seq|final|exon)\b/.test(body); });
    ok("the panel list was derived from the renderers",PANELS.length>=5,PANELS.join(", "));
    const absent=PANELS.filter(f=>!new RegExp("\\b"+f+"\\b").test(clear));
    ok("...and every panel is redrawn from inside that same function",
       absent.length===0,"not redrawn: "+absent.join(", "));
    /* And each one in its own try, so a renderer that throws cannot leave the
       others showing the previous gene. */
    ok("...each inside its own try, so one failure cannot stop the rest",
       /try\{\s*fn\(\);\s*\}catch/.test(clear),clear.slice(-260));
    /* The status lines and the step indicator belong to the gene too: say()
       re-runs a remembered message on a language switch, so a stale one comes
       back to life rather than merely sitting there. */
    ok("...and the status lines are cleared with them",
       /\["st2","st3","st4","st5"\]\.forEach\(id=>say\(id,""\)\)/.test(clear),clear.slice(0,200));
    ok("...and the step indicator goes back to step 1",
       /setStep\(1\)/.test(clear),clear.slice(0,200));
    /* Each renderer blanks its OWN element, because only it knows which one
       it owns - flow.js reaching into #guideWell by id would be a second
       place to keep in step. */
    const ren=readFileSync("js/ui/render.js","utf8");
    const guards=[["renderExons","txInfo"],["renderGuides","guideWell"],
                  ["renderCrispor","crisporBox"]];
    /* It must EMPTY the element, not merely mention it: the first version
       checked that $("guideWell") occurred within 1400 characters of the
       function start, which a guard that drew something instead of blanking
       would also satisfy. The guard is the early return, so what is checked
       is that the element is set to "" before it. */
    const unguarded=guards.filter(([fn,el])=>{
      const i=ren.indexOf("export function "+fn+"()");
      if(i<0) return true;
      /* 3000, measured: the element is named at +763 in renderExons, +437 in
         renderGuides and +1473 in renderCrispor, whose guard carries a long
         comment before it, and whose early return is at +2396. A window
         chosen by eye would have cut renderCrispor in half and reported a
         missing guard that is there. */
      const head=ren.slice(i,i+3000);
      const ret=head.indexOf("return;");
      if(ret<0) return true;
      const before=head.slice(0,ret);
      /* REPLACED, not necessarily emptied: renderCrispor deliberately writes
         a sentence saying the sequence never loaded, which is better than a
         blank box. What must not happen is the element being mentioned and
         left holding the previous gene's content. */
      /* The window has to reach past a branch: renderCrispor now picks
         between FOUR sentences before assigning, because "no exon chosen
         yet", "the lookup is still running" and "the UCSC request failed"
         are three different things and one sentence used to cover all of
         them. 1400, measured in this file: the gap from $("crisporBox") to
         its innerHTML is 1110 characters, against 23, 24 and 15 in the three
         other renderers. A window chosen by eye would report a missing guard
         that is there - which is exactly what 900 did. */
      return !new RegExp('\\$\\("'+el+'"\\)[\\s\\S]{0,1400}?innerHTML\\s*=').test(before);
    }).map(([fn])=>fn);
    ok("...and each renderer empties the element it owns when there is nothing to draw",
       unguarded.length===0,"no empty guard: "+unguarded.join(", "));
    const mp=readFileSync("js/ui/map.js","utf8");
    ok("...the map included",/if\(!S\.exons\|\|!S\.exons\.length\)/.test(mp),""); }
}

/* The Design sheet once set column widths by hard-coded index, so inserting
   Verdict silently widened the wrong two columns. Whatever picks the wide
   columns must find them by name. */
ok("Spacer and PAM are findable by header text",
   t[0].filter(h=>/spacer|PAM/i.test(String(h))).length===2,
   t[0].filter(h=>/spacer|PAM/i.test(String(h))));

ST.lang="en"; t=EX.tableRows();
ok("English header has the same width",[...new Set(t.map(r=>r.length))].length===1);
ok("English verdicts",t.slice(1).map(r=>r[1]).join("|")==="choice 1|choice 2|choice 3|backup",
   t.slice(1).map(r=>r[1]).join("|"));
ok("a backup is never silently dropped in either language",t.length-1===4);

/* Every per-tab builder: with no state it must return null, never throw and
   never a half-built sheet. The whole-project export calls all of them. */
ST.lang="fr";
for(const k of ["primers","excision","base","prime","guide"]){
  ST.primers=ST.exc=ST.base=ST.prime=ST.rev=undefined;
  let r,threw=null;
  try{ r=EX.sheetFor(k); }catch(e){ threw=e.message; }
  ok(`sheetFor("${k}") returns null on empty state instead of throwing`,threw===null&&r===null,threw||r);
}
ok('sheetFor("nonsense") is null, not a crash',EX.sheetFor("nonsense")===null);

/* ------------------------------------------------------------------ *
 * Tooltip keys. A data-tipkey that does not exist in tips.js renders an
 * EMPTY tooltip: no error, no console warning, nothing on screen. The
 * reader simply learns that hovering teaches them nothing. Nothing in the
 * codebase could catch that before this block.
 * ------------------------------------------------------------------ */
G("Tooltip keys: every key used resolves, every key defined is used");
const jsFiles=[];
(function walk(d){ for(const e of readdirSync(d,{withFileTypes:true})){
  const q=d+"/"+e.name; e.isDirectory()?walk(q):q.endsWith(".js")&&jsFiles.push(q); }})("js");

const TIPS_SRC="js/core/tips.js";
/* A tip key is a short namespace, a dot, then a name: c.gene, x.polyt, ex.how.
   Verified against the tree when this was written: the shape matches the 69
   real keys and nothing else. */

G("PARTLY MIRROR of prime.js:283,333 - prime editing: the numbers in the prose are the numbers in the code");
/* The "no protospacer" message quoted a 35 nt horizon long after the search
   stopped using one: DMAX is the RTT ceiling minus the shortest homology arm
   the edit needs, which is 67 nt for a substitution and 54 for a >=5 nt indel.
   Telling the user a shorter reach than was searched sends them looking for
   something already looked at. */
{
  const src=readFileSync("js/tabs/prime.js","utf8");
  const code=src.replace(/\/\*[\s\S]*?\*\//g,"").replace(/\/\/[^\n]*/g,"")
                .replace(/<!--[\s\S]*?-->/g,"");
  /* Imported, not parsed: the older assertions above read the literal out of
     the source, so comparing the two also pins them to each other. */
  ok("RTT_MAX is the published 74 nt ceiling",RTT_MAX_LIVE===74);
  ok("...and the exported value matches the literal the source carries",RTT_MAX_LIVE===RTT_MAX);
  const dmax=HOMO=>Math.min(70,RTT_MAX_LIVE-Math.min(...HOMO));
  eq("the horizon the code computes, per edit class",
     [dmax([7,12,17]),dmax([10,15,20]),dmax([20,25,30])],[67,64,54]);
  ok("the no-candidate message no longer quotes a fixed 35 nt",
     !/35 nt/.test(code),(code.match(/.{0,40}35 nt.{0,40}/)||[])[0]);
  ok("...and quotes the horizon it actually searched",
     /\$\{DMAX\} nt/.test(code),"DMAX not interpolated into the message");
  ok("...in both languages",(code.match(/\$\{DMAX\} nt/g)||[]).length===2);
  /* The screening matrix is 3 PBS x 3 arms only while every combination fits
     under the RTT ceiling. A distant nick leaves 6 rows, or 3. */
  const rows=(reach,HOMO)=>3*HOMO.filter(h=>reach+h<=RTT_MAX_LIVE).length;
  eq("rows surviving the RTT ceiling at increasing nick-to-edit distance",
     [rows(5,[7,12,17]),rows(60,[7,12,17]),rows(67,[7,12,17])],[9,6,3]);
  ok("the panel heading counts the rows rather than asserting 9",
     /\$\{p\.matrix\.length\} pegRNA/.test(code),"heading still hard-codes a count");
  ok("...and says why when there are fewer than 9",
     (code.match(/p\.matrix\.length<9/g)||[]).length===2);
}
/* A one-substitution codon swap returns alt as a single base, so the UI could
   not tell which codon produced the design: two identical-looking buttons and
   no way to know which was live. */
{
  const {parseEdit:pe}=await import("../js/tabs/prime.js");
  const cds="ATG"+"CAT"+"GGC"+"TAA";          // codon 2 = CAT (His)
  const one=pe("p.H2Q",cds);           // CAA and CAG both need one sub
  ok("a one-substitution swap still reports kind sub",one.kind==="sub"&&one.alt.length===1);
  ok("...offers every synonymous codon",one.alts.map(a=>a.c).join(",")==="CAA,CAG");
  ok("...and now names the codon in use",one.chosen==="CAA",one.chosen);
  ok("...which is exactly one of the offered codons",
     one.alts.filter(a=>a.c===one.chosen).length===1);
  const two=pe("p.H2W",cds);           // TGG, two substitutions
  ok("a multi-substitution swap also names it",two.chosen==="TGG"&&two.kind==="codon");
  ok("the renderer marks the button by chosen, not by alt",
     /a\.c===ed\.chosen/.test(readFileSync("js/tabs/prime.js","utf8")));
}

G("Base editing: the window is attributed to the editor it belongs to");
/* 4-8 is Richter 2020's window for BE4max and ABE8e. ABE7.10 is narrower
   (4-7), so the figure means nothing without the variant beside it - and
   BE_EDITOR was exported for that and never read by anything. */
{
  const bSrc=readFileSync("js/tabs/base.js","utf8");
  eq("both editors declare a window",[BE_WINDOW.cbe,BE_WINDOW.abe],[[4,8],[4,8]]);
  eq("and a named variant",[BE_EDITOR.cbe,BE_EDITOR.abe],["BE4max","ABE8e"]);
  ok("the results panel names the variant",
     (bSrc.match(/BE_EDITOR\[B\.editor\]/g)||[]).length>=2,"BE_EDITOR still unused in render");
  ok("the exported sheet carries it too",
     /editorName:BE_EDITOR\[editor\]/.test(bSrc)
     &&/B\.editorName/.test(readFileSync("js/io/export.js","utf8")));
  ok("...and the window with it",
     /window:BE_WINDOW\[editor\]/.test(bSrc)
     &&/B\.window/.test(readFileSync("js/io/export.js","utf8")));
}

G("Finding the gene: suggestions from the failed lookup, and nothing stored");
/* Live type-ahead was measured and rejected: UCSC's hgSuggest is not
   reachable cross-origin and its search endpoint takes a median 3.2 s per
   prefix. What is left has to come from the call that already happened and
   from what the user has used before. */
{
  const gsrc=readFileSync("js/ui/genes.js","utf8");

  /* These used to be regexes over the source, which proved only that a line
     was still spelled the way it was the day it was written. They now run the
     function. A /search response is a list of track groups, each with
     matches carrying posName, position and description. */
  const grp=(...ms)=>[{matches:ms}];
  const hit=(posName,description="")=>({posName,position:"chr1:1000-2000",description});

  ok("bare accessions are not offered as gene symbols",
     nearNames(grp(hit("NM_000492.4"),hit("ENSG00000001626"),hit("uc001abc.1"),hit("CFTR")),"CFTRR")
       .join(",")==="CFTR");

  /* GenBank accessions carry no prefix to recognise them by, and the mrna
     track returns them alongside real symbols: these three were offered
     against live hg38 before they were filtered. */
  ok("...nor GenBank accessions, nor the track's own placeholder",
     nearNames(grp(hit("U83139"),hit("D90278"),hit("AB123456"),hit("NA"),hit("MUC5AC")),"MUC5ACC")
       .join(",")==="MUC5AC");

  /* A typo lands next to the gene: one edit beats two. */
  ok("the nearest spelling comes first, not the alphabetically first",
     nearNames(grp(hit("GSDMA"),hit("GSDMB"),hit("GSDMD"),hit("GSDME")),"GSDMDD")[0]==="GSDMD");

  /* An alias lands nowhere near it, and must still win. */
  {
    const near=nearNames(grp(
      hit("MLLT1"),hit("MLLT3"),hit("MLLT6"),hit("MLLT10"),hit("MLLT11"),
      hit("KMT2A","lysine methyltransferase 2A HRX HTRX MLL MLL1 Q03164")
    ),"MLL");
    ok("a renamed symbol is answered by its current name, ahead of lookalikes",
       near[0]==="KMT2A",near.slice(0,3).join(","));
  }
  /* The four genes UCSC really returns for "MLL" that are NOT MLL. Each one
     names it in prose, and each one beat KMT2A until the neighbours were
     looked at. Descriptions here are the live hg38 text, shortened. */
  {
    const near=nearNames(grp(
      hit("MEN1","Q9BUK2 SCG2 uc058dap.1 Essential component of a MLL SET1 histone methyltransferase HMT complex"),
      hit("KNL1","originally identified as a fusion partner with the mixed-lineage leukemia MLL gene in t 11 15"),
      hit("ABI1","chromosomal translocation involving this gene and the MLL gene has been associated with"),
      hit("MAX","EUHMTASE1 RING1 RNF2 MBLR L3MBTL2 and YAF2 Component of some MLL1 MLL complex at least composed of"),
      hit("KMT2A","ENST00000534358.7 HRX HTRX KMT2A_HUMAN MLL MLL1 NM_001197104 Q03164 Q13743")
    ),"MLL");
    ok("a gene that merely mentions the symbol in prose is not its new name",
       near[0]==="KMT2A",near.join(","));
  }

  /* ...and the tightest of those four: MAX has MLL1 on one side of the token,
     so only the lowercase word on the other side keeps it out. */
  ok("one English neighbour is enough to rule out an alias",
     aliasOf("RNF2 MBLR L3MBTL2 and YAF2 Component of some MLL1 MLL complex at least","MLL")===false);
  ok("...while two symbol neighbours admit one",
     aliasOf("ENST00000534358.7 HRX HTRX KMT2A_HUMAN MLL MLL1 NM_001197104","MLL")===true);

  /* ...but only on a whole word, or every MLLT gene claims the alias. The
     rival here is deliberate: MLL1 is one edit from what was typed and must
     win, and it only loses if MLLT1's own name inside its own blurb is
     mistaken for an alias of MLL. A single candidate would pass this test
     either way and so would test nothing. */
  {
    const near=nearNames(grp(
      hit("MLLT1","part of the MLLT1 fusion family"),
      hit("MLL1")
    ),"MLL");
    ok("a substring in a description is not an alias",near[0]==="MLL1",near.join(","));
  }

  /* The retry. UCSC returns nothing at all for a trailing typo, so there is
     no response to rank; measured, "GSDMDD" gives zero matches and "GSDMD"
     gives many. Both calls are stubbed, and the test asserts what was asked
     for as much as what came back. */
  {
    const asked=[], realFetch=globalThis.fetch;
    globalThis.fetch=async u=>{
      const q=new URL(u).searchParams.get("search"); asked.push(q);
      return {ok:true, json:async()=>({positionMatches:
        q==="GSDMD" ? grp(hit("GSDMD"),hit("GSDMA")) : []})};
    };
    try{
      const got=await locateGene("GSDMDD","hg38");
      ok("a trailing typo still fails to resolve",got===null);
      ok("...and the prefix is shortened and asked once more",
         asked.join(" -> ")==="GSDMDD -> GSDMD",asked.join(" -> "));
      ok("...which is what produces the suggestion",
         geneSuggestions()[0]==="GSDMD",JSON.stringify(geneSuggestions()));
      /* And a lookup that succeeds must leave nothing behind, or the next
         failure shows the previous gene's neighbours. */
      asked.length=0;
      globalThis.fetch=async u=>{
        new URL(u); return {ok:true, json:async()=>({positionMatches:grp(hit("CFTR"))})};
      };
      const ok2=await locateGene("CFTR","hg38");
      ok("a successful lookup resolves",!!ok2&&ok2.chrom==="chr1");
      ok("...and offers nothing, so stale names cannot linger",
         geneSuggestions().length===0,JSON.stringify(geneSuggestions()));
    } finally { globalThis.fetch=realFetch; }
  }

  /* A short symbol is not retried: trimming "MLL" to "ML" asks a question
     about two letters and answers with noise. */
  {
    const asked=[], realFetch=globalThis.fetch;
    globalThis.fetch=async u=>{
      asked.push(new URL(u).searchParams.get("search"));
      return {ok:true, json:async()=>({positionMatches:[]})};
    };
    try{ await locateGene("MLL","hg38");
      ok("a short symbol is asked once, never trimmed to noise",
         asked.join(",")==="MLL",asked.join(","));
    } finally { globalThis.fetch=realFetch; }
  }
  /* Counted on the exported map, not on indentation in the source. The old
     assertion matched /^\s+\w+:\s+\["/ line by line, so re-indenting the table,
     putting two entries on one line or switching to single quotes broke it
     with no behavioural change - and an eighth field added on a differently
     indented line would not have been noticed. */
  {
    const {GENE_FIELDS}=await import("../js/ui/genes.js");
    const fields=Object.keys(GENE_FIELDS);
    ok("every gene field is covered, all seven",fields.length===7,fields.join(","));
    ok("...and each one names a species select and a submit button",
       fields.every(k=>Array.isArray(GENE_FIELDS[k])&&GENE_FIELDS[k].length===2
                       &&GENE_FIELDS[k].every(v=>typeof v==="string"&&v.length>0)),
       JSON.stringify(GENE_FIELDS));
  }
  ok("no DOM work at module scope, so node can import the tabs",
     !/^document\.addEventListener/m.test(gsrc));

  /* The footer promises every visitor that nothing is stored. Gene history
     was briefly kept in localStorage and made that sentence false; it is gone
     and must stay gone, so the whole source is searched for a write rather
     than one helper being checked. The only mention allowed is the removal of
     the key the old version wrote. */
  {
    const files=readdirSync("js",{recursive:true}).filter(f=>String(f).endsWith(".js"))
                  .map(f=>"js/"+String(f).replace(/\\/g,"/"));
    /* setItem is not the only way to write. A property assignment
       (localStorage.x = 1), a bracket write, a cookie or IndexedDB all store
       just as persistently, and the first version of this test would have
       missed every one of them. Comments are stripped first, or the honest
       explanation of why the feature was removed trips its own guard. */
    const bare=s=>s.replace(/\/\*[\s\S]*?\*\//g,"").replace(/^\s*\/\/.*$/gm,"");
    const WRITE=/(local|session)Storage\s*(\.\s*setItem|\.\s*\w+\s*=[^=]|\[)|indexedDB|document\s*\.\s*cookie\s*=[^=]/;
    const writers=files.filter(f=>WRITE.test(bare(readFileSync(f,"utf8"))));
    ok("nothing anywhere writes to browser storage, by any route",writers.length===0,writers.join(","));
    ok("...and what the earlier version saved is deleted on start",
       /removeItem\(OLD_KEY\)/.test(gsrc));
    ok("the footer can therefore still say nothing is stored",
       /Aucune donn[ée]e n'est enregistr[ée]e/.test(readFileSync("index.html","utf8")));
  }

  /* Credit and contact. The address must not be a literal anywhere in the
     served HTML or CSS - that is the whole point of assembling it at run
     time - and it must exist in exactly one place in the code, so there is
     one thing to change if it ever moves. */
  {
    const html=readFileSync("index.html","utf8"), app=readFileSync("js/app.js","utf8");
    /* The address is read out of the code, not named here. A literal in the
       test goes stale the day the address changes, and a stale literal makes
       "not in the served HTML" pass by checking a string nothing uses. */
    const parts=app.match(/const user="([^"]+)", host=SITE;/);
    ok("the local part is in app.js and the domain comes from the SITE constant",
       !!parts,parts?parts[1]+"@ SITE":"no `const user=\"...\", host=SITE;` in app.js");
    ok("...and app.js really imports that constant",
       /import \{SITE\} from "\.\/core\/site\.js"/.test(app));
    const domain=(readFileSync("js/core/site.js","utf8")
                  .match(/export const SITE="([^"]+)"/)||[])[1]||"";
    const ADDR=parts&&domain?parts[1]+"@"+domain:"";
    ok("the contact address is not sitting in the served HTML",!!ADDR&&!html.includes(ADDR));
    ok("...nor spelled out whole in the script",!!ADDR&&!app.includes(ADDR));
    ok("...but the link is built from its parts",
       /mailto:\$\{user\}@\$\{host\}/.test(app));
    ok("the credit names the author in both languages",
       ["fr","en"].every(l=>/Olivier Bernard, PhD/.test(T[l]["f-credit"]||"")));
    /* The credit was shortened, so the list it names changed. The assertion
       that matters is not WHICH names are there but that each one is really
       used: a credit is a claim about the code, and an unused name in it is
       the same defect as a missing one. Each is checked against the repo. */
    const USES={UCSC:()=>/ucsc/i.test(readFileSync("js/data/ucsc.js","utf8")),
                SheetJS:()=>/XLSX\./.test(app),
                /* Evidence moved when the fonts were self-hosted: index.html
                   used to carry "IBM+Plex" in a Google Fonts URL. The claim is
                   now backed by the @font-face rules the site serves itself. */
                "IBM Plex":()=>/@font-face/.test(readFileSync("vendor/fonts.css","utf8"))
                             && /IBM Plex Sans/.test(readFileSync("vendor/fonts.css","utf8"))
                             && /vendor\/fonts\.css/.test(html)};
    for(const [name,used] of Object.entries(USES)){
      ok(`the credit names ${name} in both languages`,
         ["fr","en"].every(l=>T[l]["f-credit"].includes(name)),
         ["fr","en"].map(l=>T[l]["f-credit"]).join(" | ").slice(0,160));
      ok(`...and ${name} is really used`,used());
    }
    ok("...and the credit claims nothing the site dropped",
       ["fr","en"].every(l=>!/Playwright|build step|\u00e9tape de build/.test(T[l]["f-credit"])));
    ok("the contact link is translated, so applyLang cannot miss it",
       !!T.fr["f-contact"]&&!!T.en["f-contact"]);
    /* The invitation to write in, and the link it introduces. Checked as a
       pair and in order: a lead-in sentence ending in a colon with nothing
       after it reads as a broken page. */
    /* The citation line is two elements on purpose: a translated lead, and a
       span app.js fills with the version. If the version span ever gets a
       dictionary entry, applyLang will overwrite it and the first language
       switch will erase the number a reader is being asked to cite. */
    ok("the footer asks for the version to be cited, in both languages",
       !!T.fr["f-cite"]&&!!T.en["f-cite"],[T.fr["f-cite"],T.en["f-cite"]].join(" | "));
    ok("...and the version element is NOT translated, so applyLang cannot wipe it",
       !T.fr["f-build"]&&!T.en["f-build"]);
    ok("...and the version is printed once, from one format string",
       (html.match(/id="f-build"/g)||[]).length===1
       &&(app.match(/`crispr-design /g)||[]).length===1);
    /* css/app.css puts the two on one line with `#f-cite+.build`, an adjacent
       sibling selector: slip any element between them and the version drops to
       its own line with nothing to explain it. The markup is pinned here. */
    ok("...and the version element immediately follows the lead",
       /id="f-cite"[^>]*>[^<]*<\/span>\s*<span id="f-build"/.test(html),
       (html.match(/id="f-cite"[\s\S]{0,220}/)||["(absent)"])[0].slice(0,220));
    ok("...which is what the stylesheet selects",
       /#f-cite\+\.build\{[^}]*display:inline/.test(readFileSync("css/app.css","utf8")));
    /* The licence is a claim about what a reader may do with the code, so it
       is checked like every other claim here: the sentence on screen, the
       file it points to, and the metadata must all name the same licence.
       Its own element rather than a longer credit line, so the credit
       assertions above stay about authorship. */
    ok("the footer states the licence, in both languages",
       ["fr","en"].every(l=>/Apache 2\.0/.test(T[l]["f-licence"]||"")
                          &&/MIT/.test(T[l]["f-licence"]||"")),
       [T.fr["f-licence"],T.en["f-licence"]].join(" | "));
    ok("...and f-licence is an element id, so applyLang fills it",
       /id="f-licence"/.test(html));
    ok("the footer invites a remark, in both languages",
       !!T.fr["f-contact-lead"]&&!!T.en["f-contact-lead"],
       [T.fr["f-contact-lead"],T.en["f-contact-lead"]].join(" | "));
    ok("...and the invitation comes before the link it introduces",
       html.indexOf('id="f-contact-lead"')>0
       && html.indexOf('id="f-contact-lead"')<html.indexOf('id="f-contact"'),
       `${html.indexOf('id="f-contact-lead"')} vs ${html.indexOf('id="f-contact"')}`);
  }

  /* Every <select> stayed French in English mode, because applyLang keys on
     element id and an <option> has none. Nothing caught it: the dictionaries
     were balanced, the Méthode ids were complete, and the only way to see it
     was to switch the live page and look. The guard is now static, so it runs
     on every commit rather than when somebody happens to toggle the language. */
  {
    const html=readFileSync("index.html","utf8");
    const FRENCH=/[éèêàçùœïîôû]|\b(le|la|les|des|une|dans|pour|avec|sur|est|sont|cette|conçues|détruit|établie|seul|vers)\b/i;
    const opts=[...html.matchAll(/<option\b([^>]*)>([^<]+)<\/option>/g)]
                 .map(m=>({attrs:m[1],text:m[2].trim()}));
    const untagged=opts.filter(o=>FRENCH.test(o.text)&&!/data-i18n=/.test(o.attrs)).map(o=>o.text);
    ok("every French option label is tagged for translation",untagged.length===0,untagged.join(" | "));

    const keys=[...html.matchAll(/data-i18n="([^"]+)"/g)].map(m=>m[1]);
    ok("...and the page actually uses the hook",keys.length>0,String(keys.length));
    const orphans=[...new Set(keys)].filter(k=>!T.fr[k]||!T.en[k]);
    ok("...with every key present in both dictionaries",orphans.length===0,orphans.join(","));
    const stillFrench=[...new Set(keys)].filter(k=>FRENCH.test(T.en[k]||""));
    ok("...and no English entry left in French",stillFrench.length===0,stillFrench.join(","));

    const tips=readFileSync("js/core/tips.js","utf8");
    ok("applyLang translates the data-i18n hook",/querySelectorAll\("\[data-i18n\]"\)/.test(tips));
  }

  for(const f of ["js/flow.js","js/tabs/guide.js","js/tabs/base.js","js/tabs/excision.js",
                  "js/tabs/prime.js","js/tabs/qpcr.js","js/tabs/primers.js"]){
    const t=readFileSync(f,"utf8");
    ok(`${f.split("/").pop()} reports a missing gene with suggestions`,/noGeneFound\(/.test(t));
    ok(`${f.split("/").pop()} remembers nothing`,!/rememberGene\(/.test(t));
  }
}

G("Every score column says, first, which way it reads");
/* A column of numbers between 0 and 100 is useless until the reader knows
   whether 100 is good, and the answer is not the same for all of them: CFD is
   specificity, RS2 is cutting, out-of-frame and Frame % are repair, S is
   relative to the list rather than absolute, and GC is not a score at all.
   Each tooltip now opens with its own rule, in both languages. */
{
  const tips=readFileSync("js/core/tips.js","utf8");
  const blocks={};
  for(const k of ["f.rs2","f.cfd","f.mit","f.S","g.oof","r.oof","f.fs","r.forecast","g.gc","r.gc"]){
    const i=tips.indexOf('"'+k+'":{');
    ok(`${k} exists`,i>=0);
    /* End the entry at the NEXT top-level key, not at the first "},".
       A tooltip that interpolates a constant before a comma - "Sous
       ${CFD_MIN}, le guide" - contains "}," inside its own text, so the old
       cut landed mid-sentence and the English half of f.cfd disappeared
       entirely. The assertion then failed on correct prose. Keys sit at one
       space of indent and nothing else in this file does. */
    const nx=tips.indexOf('\n "',i+1);
    blocks[k]=tips.slice(i,nx>0?nx:tips.indexOf("},",i));
  }
  /* A tooltip value may be a quoted string, a template literal, or a function
     returning one. Matching only the quoted form made this helper read "" for
     r.gc the moment it started interpolating GC_SEVERE, so the assertion
     failed on a correct edit rather than on the prose it is about. Written as
     three literal patterns, not a built RegExp: the escaping of a built one is
     exactly what broke here first. */
  const opensWith=(k,re)=>{
    const b=blocks[k];
    const grab=(q,t)=>{
      const m=b.match(q);
      return m?m[1]:(t?t(b):"");
    };
    const fr=grab(/\bfr:"([^"]{0,140})/)
          ||grab(/\bfr:`([\s\S]{0,140})/)
          ||grab(/\bfr:\(\)=>`([\s\S]{0,140})/);
    const en=grab(/\ben:"([^"]{0,140})/)
          ||grab(/\ben:`([\s\S]{0,140})/)
          ||grab(/\ben:\(\)=>`([\s\S]{0,140})/);
    return re.test(fr)&&re.test(en);
  };

  for(const k of ["f.rs2","f.cfd","f.mit","f.S","g.oof","r.oof","f.fs","r.forecast"])
    ok(`${k} opens by saying 100 is best`,opensWith(k,/100/),blocks[k].slice(0,60));
  for(const k of ["g.oof","r.oof","f.fs","r.forecast"])
    ok(`${k} says best FOR WHAT, since a frameshift is only good for a knockout`,
       opensWith(k,/knock-?out/i));
  ok("S says its 100 is relative to the list, not absolute",
     opensWith("f.S",/liste|list/));
  for(const k of ["g.gc","r.gc"])
    ok(`${k} says GC is a range, not a score`,opensWith(k,/fourchette|range/));

  /* ---- the two specificity tooltips say how the number is MADE ----
     Until now f.cfd said what the score is for and nothing else: "plus il est
     élevé, moins le guide risque de couper ailleurs", with the rejection
     threshold typed beside it as "50". Two defects in one sentence. The
     threshold is CFD_MIN in js/bio/score.js, so a typed copy drifts the day
     the gate moves, and tools/prose.mjs cannot see it - that guard only
     fires on a number carrying a unit, and a bare threshold carries none
     (verified by mutation: typing 50 back in leaves prose.mjs green).
     And the sentence it replaced was misleading on real data: one real
     CRISPOR run scored CFD 93 on a guide with three off-targets at three
     mismatches, one of them exonic. 93 did NOT mean "little risk of cutting
     elsewhere" - it meant the aggregate 100/(100+sum) is insensitive to a
     handful of sites. A tooltip that hides that is worse than none. */
  const splitLang=k=>{
    const b=blocks[k];
    const j=b.search(/\n\s+en:/);
    ok(`${k} has both halves inside the extracted block`,j>0,
       {len:b.length,enAt:j});
    return {fr:b.slice(0,j>0?j:b.length),en:b.slice(j>0?j:b.length)};
  };
  const cfd=splitLang("f.cfd"), mit=splitLang("f.mit");
  const both=(o,re)=>re.test(o.fr)&&re.test(o.en);

  /* The threshold is read, not typed - in BOTH halves. Checked as the
     interpolation, and separately as the absence of the value, because a
     tooltip could interpolate it once and type it again elsewhere. */
  ok("f.cfd reads the rejection threshold from the gate that applies it",
     both(cfd,/\$\{CFD_MIN\}/),{fr:/\$\{CFD_MIN\}/.test(cfd.fr),en:/\$\{CFD_MIN\}/.test(cfd.en)});
  {
    const v=String(CFD_MIN);
    const typed=o=>new RegExp("(?<![\\d.])"+v+"(?![\\d.])").test(o.replace(/\$\{[^}]*\}/g,""));
    ok(`f.cfd never types ${v} beside the constant that holds it`,
       !typed(cfd.fr)&&!typed(cfd.en),{fr:typed(cfd.fr),en:typed(cfd.en)});
  }

  /* Where the number comes from. Two different papers, and saying so is the
     point: CFD and MIT are not two runs of one method. */
  ok("f.cfd attributes the score to the work that measured it, in both languages",
     both(cfd,/Doench/)&&both(cfd,/2016/),cfd.fr.slice(0,80));
  ok("f.mit attributes its own score to a DIFFERENT work, in both languages",
     both(mit,/Hsu/)&&both(mit,/2013/)&&!/Doench\s+et/.test(mit.fr+mit.en),mit.fr.slice(0,80));

  /* How it is made. The per-site score is positional and substitution-specific
     - that is what separates it from counting mismatches - and the guide score
     is an aggregate of those, not an average. */
  ok("f.cfd says the per-site penalty depends on WHERE the mismatch sits",
     both(cfd,/PAM/)&&both(cfd,/5\u2032/),null);
  ok("f.cfd says the per-site penalty depends on WHICH substitution it is",
     both(cfd,/en face d.un|opposite a/),null);
  ok("f.cfd states the aggregation, not just the direction of the scale",
     both(cfd,/somme|sum/)&&both(cfd,/cent divis|hundred divided/),null);
  ok("f.mit says it shares that aggregation but not the per-site scale",
     both(mit,/m\u00eame formule|same formula/)&&both(mit,/\u00e9chelle|scale/),null);

  /* What the aggregate hides - the part that was missing when a 93 was read
     as "safe". A high score is a statement about the TOTAL, and the gate
     looks at the per-mismatch counts for exactly that reason. */
  ok("f.cfd warns that a high score does not mean no dangerous site",
     both(cfd,/pas .{0,3}aucun site dangereux|not .{0,3}no dangerous site/),null);
  ok("f.cfd points at the per-mismatch counts as the thing the aggregate misses",
     both(cfd,/m\u00e9sappariements|mismatches/)&&both(cfd,/z\u00e9ro, un et deux|zero, one and two/),null);
  ok("f.mit warns that two tools can print different MIT scores for one guide",
     both(mit,/quatre m\u00e9sappariements|four mismatches/)&&both(mit,/r\u00e9p\u00e9t|repeat/),null);
}

G("The out-of-frame column and the score agree on one number");
/* scoreSet() reads the `oof` property; the parser's rows carry `oof` from the
   guide and used to carry a DIFFERENT `oofFinal` taken from the pasted CRISPOR
   table. So the column on screen showed CRISPOR's value while the ranking used
   ours - on a real GSDMD run, 76/69/72 displayed against 76/76/65 ranked. The
   two must stay the same value. */
{
  const c=readFileSync("js/io/crispor.js","utf8");
  ok("oofFinal is our own score, not the pasted one",/const oofFinal=g\.oof;/.test(c));
  ok("...and nothing else assigns it",(c.match(/oofFinal\s*=/g)||[]).length===1);
  /* An assertion here matched the object literal {rs2:g.rs2,cfd:g.cfd,oof:
     g.oofFinal} with exact key order and no whitespace, so a space after a
     comma broke it. The same property is proven behaviourally immediately
     below, by scoring a row built the way the parser builds one. */
  /* Behavioural: a row built the way the parser builds one must score the same
     whether the reader looks at oof or oofFinal. */
  const mk=(rs2,cfd,oof)=>Object.assign({rs2,cfd,oof},{oofFinal:oof});
  const rows=[mk(69,86,76),mk(63,93,76),mk(70,95,65),mk(24,88,57)];
  const viaOof=scoreSet(rows).scores;
  const viaFinal=scoreSet(rows.map(r=>({rs2:r.rs2,cfd:r.cfd,oof:r.oofFinal}))).scores;
  ok("...so both readings give the same scores",viaOof.join()===viaFinal.join());
}

G("the predicted-repair block says how to read the numbers, present only where a number is");
/* A user did not know what to make of the FORECasT table. The page explained
 * the VALUE of the model but never how to read a row. The reading paragraph
 * now does, and the rules it must carry - not the instance - are: a row is one
 * outcome of a distribution, the % is a predicted share of alleles (not a
 * success probability, not a measured frequency), the in-frame complement is
 * stated with the bulk/clone consequence, a flat spectrum is told from a
 * dominant one with the in-frame-top trap named, and FORECasT sits above Bae.
 * And it must stay coherent at a dash: the reason lives at the row, and the
 * paragraph, built from the number, does not appear when there is none. */
{
  const {forecastReading}=await import("../js/tabs/guide.js");
  for(const fr of [true,false]){
    const L=fr?"fr":"en";
    const r=forecastReading(fr,71);
    ok(`a row is one outcome of a distribution, not a step (${L})`,
       (fr?/issue de réparation possible, pas une étape/:/one possible repair outcome, not a step/).test(r),r);
    ok(`...the % is a predicted share of alleles, not a success probability nor a measured frequency (${L})`,
       (fr?/part prédite des allèles/:/predicted share of edited alleles/).test(r)
       &&(fr?/ni une probabilité/:/neither a probability/).test(r)
       &&(fr?/ni une fréquence mesurée/:/nor a frequency measured/).test(r),r);
    ok(`...the in-frame complement is stated, with the bulk-vs-clone consequence (${L})`,
       r.includes("29 %")&&(fr?/restent en phase/:/stay in frame/).test(r)
       &&/bulk/.test(r)&&/clone/.test(r),r);
    ok(`...a flat spectrum is told from a dominant one, and the in-frame-top case flagged (${L})`,
       (fr?/spectre plat/:/flat one/).test(r)
       &&(fr?/issue la plus probable reste pourtant en phase/:/most likely outcome stays in frame/).test(r),r);
    ok(`...and FORECasT is placed above Bae and prevails when they disagree (${L})`,
       /FORECasT/.test(r)&&/Bae/.test(r)&&(fr?/qui prime/:/prevails/).test(r),r);
  }
  /* The complement is COMPUTED from the frameshift, never typed: it tracks the
     value, including in the 70-99 band where the verdict note (threshold 70)
     is silent - which is exactly the "71 %, yet a third keep frame" case. */
  ok("the in-frame complement tracks the frameshift rather than being a fixed number",
     forecastReading(false,60).includes("40 %")
     &&forecastReading(false,90).includes("10 %")
     &&forecastReading(false,71).includes("29 %"));
  const g=readFileSync("js/tabs/guide.js","utf8");
  ok("the reading note is rendered once, from the forecast value, so it shows only where a number does",
     (g.match(/forecastReading/g)||[]).length===2
     &&/\$\{forecastReading\(fr,fc\.frameshift\)\}/.test(g));
  ok("...and where the row shows a dash the reason is at the dash, not only in Method",
     /ne s'applique pas à cette nucléase/.test(g)&&/does not apply to this nuclease/.test(g));
}

G("The Méthode page describes the tool that exists");
/* It had drifted badly: the page printed S = 40*RS2 + 25*CFD + 20*OOF +
   10*EXON + 5*CONC while the code computed 47/29/24 with EXON and CONC
   removed. Anyone following the documentation would have computed a
   different number. It also never mentioned FORECasT, which it now runs. */
{
  const html=readFileSync("index.html","utf8");
  const tips=readFileSync("js/core/tips.js","utf8");

  /* The printed formula must name exactly the terms the code weights, and
     the weights it actually uses. */
  /* Two formulas on the page: the exon one and the score one. Pick by what
     it defines, not by position, or this test silently checks the wrong one -
     which it did on the first attempt. */
  const formulas=[...html.matchAll(/<div class="formula"[^>]*>([^<]*)<\/div>/g)].map(m=>m[1]);
  const formula=formulas.find(f=>/^\s*S\s*=/.test(f))||"";
  const exonFormula=formulas.find(f=>/^\s*EXON\s*=/.test(f))||"";
  ok("both formulas are on the page",!!formula&&!!exonFormula,formulas.join(" // "));
  /* A formula written in words is text like any other. The exon one sat in a
     div with no id, so applyLang never reached it and it stayed French in
     English mode - invisible to a dictionary check, because it was not in the
     dictionary at all. Every .formula carrying words must now be keyed. */
  {
    const divs=[...html.matchAll(/<div class="formula"([^>]*)>([^<]*)<\/div>/g)]
      .map(m=>({attrs:m[1],text:m[2]}));
    const wordy=divs.filter(d=>/[A-Za-zÀ-ÿ]{4,}/.test(d.text.replace(/EXON|RS2|CFD|OOF|mod/g,"")));
    ok("a formula written in words carries an id",wordy.every(d=>/id="/.test(d.attrs)),
       wordy.filter(d=>!/id="/.test(d.attrs)).map(d=>d.text).join(" | "));
    const tipsIds=JSON.parse(tips.match(/export const METHOD_IDS=(\[[^\]]*\])/)[1]);
    ok("...and is registered for translation",
       wordy.every(d=>tipsIds.includes((d.attrs.match(/id="([^"]+)"/)||[])[1])));
  }
  /* The exon formula still matches js/bio/model.js, which weights
     0.5*frac + 0.3*mod3 + 0.2*posTerm. */
  {
    const m=readFileSync("js/bio/model.js","utf8");
    const got=(m.match(/sc\s*=\s*([\d.]+)\*frac\s*\+\s*([\d.]+)\*\(mod3[^)]*\)\s*\+\s*([\d.]+)\*posTerm/)||[]).slice(1);
    ok("the exon formula matches the code",
       got.length===3&&got.every(w=>exonFormula.includes(w.replace(".",","))),
       got.join("/")+" vs "+exonFormula);
  }
  for(const [k,w] of Object.entries(WEIGHTS))
    ok(`the formula states the real weight for ${k} (${w})`,
       new RegExp(String(w)+"\\s*[×x*]\\s*"+k.toUpperCase()).test(formula),formula);
  for(const gone of ["EXON","CONC"])
    ok(`...and no longer multiplies by ${gone}, which the code removed`,
       !new RegExp("[×x*]\\s*"+gone).test(formula),formula);

  ok("the method page names FORECasT",/FORECasT/.test(html)&&/FORECasT/.test(tips));
  ok("...and cites Allen 2019",/Allen et al/.test(html)&&/Allen et al/.test(tips));
  ok("...and warns that CRISPOR's out-of-frame sits at the PAM, not the cut",
     /premier nucl[ée]otide du PAM/.test(html)&&/first base of the PAM/.test(tips));
  ok("...and says which nucleases FORECasT refuses",
     /Cas12a/.test(html)&&/Cas12a/.test(tips));
  ok("...and that it was trained on cell lines",
     /K562/.test(html)&&/K562/.test(tips));

  /* Every documented id must exist on the page AND have an English text, or
     the Méthode silently stays French for half its paragraphs. */
  const ids=JSON.parse(tips.match(/export const METHOD_IDS=(\[[^\]]*\])/)[1]);
  const blk=tips.slice(tips.indexOf("const METHOD_EN={"),tips.indexOf("\n};",tips.indexOf("const METHOD_EN={")));
  /* Same convention: this block feeds an ABSENCE check below, and an
     extraction that misses would scan an empty string and report nothing
     wrong. The count is the number that was true when this was written. */
  ok("the English Method dictionary was extracted",
     tips.includes("const METHOD_EN={")&&blk.length>4000,blk.length+" chars");
  const enKeys=[...blk.matchAll(/"([^"]+)"\s*:/g)].map(m=>m[1]);
  ok("every documented id is on the page",ids.every(i=>html.includes('id="'+i+'"')),
     ids.filter(i=>!html.includes('id="'+i+'"')).join(","));
  ok("...and has an English version",ids.every(i=>enKeys.includes(i)),
     ids.filter(i=>!enKeys.includes(i)).join(","));

  /* NUMBER PARITY between the two languages, which is the only guard that
     works here. The French Method text is static HTML in index.html, captured
     into METHOD_FR at load (js/app.js:66), so it CANNOT interpolate a
     constant. The English lives in METHOD_EN and now can. So: the English
     interpolates the truth, and the French must carry the same numbers as the
     English - which makes the French drift-proof transitively.

     Found by this guard, in both languages: "the total length exceeds 40 nt"
     while RTT_MAX is 74, and a sentence describing a 15 nt double-strand-break
     exclusion that js/tabs/prime.js:533 records as REMOVED. Neither was
     catchable before: tools/prose.mjs scans js/tabs only, so it never looked
     at js/core/tips.js or at index.html. */
  {
    /* Only the constants the Method prose may interpolate. Read from the live
       module where possible; RTT_MAX here is the value tools/test.mjs:265
       already parses out of the source, and :280 pins it against the live
       export, so the two cannot disagree. */
    /* Every constant the Method prose may interpolate. An interpolation this
       map cannot resolve used to leave a blank where a number should be, and
       the parity assertion then reported en[] fr[50] - a confusing way of
       saying "I do not know this name". Unresolved names are now their own
       assertion, below, and parity is only judged on text this map can read. */
    const CONSTS={RTT_MAX, MMR_MAX_NT:litNum("MMR_MAX_NT"),
                  NMD_PENULT_NT, EXON_PAD, TA_QPCR, TM_MARGIN,
                  PE3_MIN, PE3_MAX, PE3_GOOD_MIN,
                  G_TOO_LONG, G_POSSIBLE,
                  EXON_CLEAR, INTRON_KEEP, PAIR_SEP,
                  DEL_MIN, DEL_MAX_BASE, DEL_HEADROOM,
                  BE_W1:BE_WINDOW.cbe[0], BE_W2:BE_WINDOW.cbe[1],
                  /* The measured validation figures. js/core/tips.js
                     destructures VALIDATION into names for exactly this map:
                     a dotted path reaches the scan as the digits inside an
                     identifier, not as a value. */
                  V_GUIDES:VALIDATION.guides, V_SETS:VALIDATION.sets,
                  V_ANCHOR:VALIDATION.anchor,
                  V_U6_SETS:VALIDATION.u6Sets, V_U6_GUIDES:VALIDATION.u6Guides,
                  V_U6_RS2:VALIDATION.u6Rs2, V_U6_S:VALIDATION.u6S,
                  V_T7_SETS:VALIDATION.t7Sets, V_T7_RS2:VALIDATION.t7Rs2,
                  V_T7_S:VALIDATION.t7S,
                  V_OOF_HELPS:VALIDATION.oofHelps, V_OOF_OF:VALIDATION.oofOf,
                  V_OOF_COST:VALIDATION.oofCost,
                  V_GC_SETS:VALIDATION.gcSets, V_GC_WIN:VALIDATION.gcWin,
                  V_PORT_LO:VALIDATION.portLo, V_PORT_HI:VALIDATION.portHi,
                  V_PORT_SAME:VALIDATION.portSame,
                  V_DISTINCT:VALIDATION.distinct, V_EXCLUDED:VALIDATION.excluded,
                  V_U6_SW:VALIDATION.u6SW, V_U6_RS2W:VALIDATION.u6Rs2W,
                  V_T7_SW:VALIDATION.t7SW, V_T7_RS2W:VALIDATION.t7Rs2W,
                  V_GC_OUT_MIN:VALIDATION.gcOutMin, V_GC_OUT_MAX:VALIDATION.gcOutMax,
                  /* The two catalogues, measured through the UCSC API with
                     this tool. Same reason as above: destructured names, not
                     dotted paths. */
                  C_WIDE:CATALOGUE.wideGene, C_WIDE_G:CATALOGUE.wideGencode,
                  C_WIDE_R:CATALOGUE.wideRefseq,
                  C_DEEP:CATALOGUE.deepGene, C_DEEP_R:CATALOGUE.deepRefseq,
                  C_DEEP_G:CATALOGUE.deepGencode, C_ON:CATALOGUE.on,
                  C_GENOME:CATALOGUE.genome,
                  W_CFD:WEIGHTS.cfd,
                  GC_LO:GC_COMFORT[0], GC_HI:GC_COMFORT[1],
                  GC_LO2:GC_COMFORT[0], GC_HI2:GC_COMFORT[1],
                  POS_LO:POS_FLAT[0], POS_HI:POS_FLAT[1]};
    const enText=id=>{
      const m=blk.match(new RegExp('"'+id+'":\\s*([`"])([\\s\\S]*?)\\1\\s*,'));
      return m?m[2]:null;
    };
    /* Walk to the closing tag OF THE SAME ELEMENT. Stopping at the first
       "</" truncated every paragraph at its first <b> or <i>, which made this
       guard report twelve mismatches that were all its own fault. */
    const frText=id=>{
      const i=html.indexOf('id="'+id+'"'); if(i<0) return null;
      const open=html.lastIndexOf("<",i);
      const tag=(html.slice(open+1,i).match(/^([a-zA-Z0-9]+)/)||[])[1];
      if(!tag) return null;
      const gt=html.indexOf(">",i); if(gt<0) return null;
      const close=html.indexOf("</"+tag+">",gt);
      return close<0?null:html.slice(gt+1,close);
    };
    const numsOf=t=>{
      if(t==null) return null;
      /* ...and through a formatter wrapped around one. qty() is how a count
         is printed for the reader - "18,568" in English, "18 568" in French -
         and an interpolation that is only a formatter around a known constant
         still resolves to that constant. Left unhandled, ${qty(V_GUIDES)}
         stayed in the text and the English side simply lost the number. */
      let x=t.replace(/\$\{(?:\w+\()?(\w+)\)?\}/g,
                      (_,k)=>k in CONSTS?String(CONSTS[k]):"?"+k);
      x=x.replace(/<[^>]*>/g,"").replace(/&[a-z]+;/g,"")
         .replace(/\\u[0-9a-f]{4}/gi,"-");
      /* A leading-zero decimal is protected FIRST: the thousands rule below
         sees three digits after the separator and turned the French "0,023"
         into 0023 while English "0.023" stayed 0.023 - two different numbers
         for one value, reported as a translation defect in m-p4b when the two
         texts in fact agreed. No grouped number has a bare 0 as its first
         group, so the two cases are told apart by exactly that. */
      x=x.replace(/(?<!\d)0,(\d+)/g,"0.$1")
         .replace(/(\d)[   ,](\d{3})\b/g,"$1$2");   // 92 423 -> 92423
      return (x.match(/\d+(?:[.,]\d+)?/g)||[]).map(v=>v.replace(",",".")).sort().join("|");
    };
    const reachable=ids.filter(i=>enText(i)!==null&&frText(i)!==null);
    ok("every documented Method id is readable in both languages",
       reachable.length===ids.length,
       ids.filter(i=>!reachable.includes(i)).join(","));
    /* An interpolation naming something CONSTS does not hold is a hole in
       this guard, not a difference between the languages. Reported as itself. */
    const unresolved=[];
    for(const i of reachable) for(const t of [enText(i),frText(i)])
      for(const m of String(t).matchAll(/\$\{(?:\w+\()?(\w+)\)?\}/g))
        if(!(m[1] in CONSTS)) unresolved.push(i+":"+m[1]);
    /* METHOD_EN is built ONCE, at module load, with S.lang still "fr". Any
       helper in it that reads the current language therefore freezes in the
       wrong one: qty() did exactly that, and the English Method page printed
       a French-grouped count. The tooltip entries that call qty() are
       functions, evaluated at render time; these are plain strings. */
    { const blkEn=readFileSync("js/core/tips.js","utf8");
      const bad=[...blkEn.matchAll(/"(m-[\w-]+)":`([^`]*)`/g)]
        .filter(m=>/\bqty\(/.test(m[2])).map(m=>m[1]);
      ok("no Method entry formats a number with the CURRENT language",
         bad.length===0,bad.join(", ")+
         " - METHOD_EN is built once, when the language is still French"); }
    ok("every constant the Method text interpolates is known to this check",
       unresolved.length===0,
       [...new Set(unresolved)].join(", ")+" - add it to CONSTS");
    /* Length, not just digits. The same measurement the tooltips get: the
       Method page sits at an en/fr ratio of 0.93, and a paragraph far off
       that has lost or gained content. Headings are exempt - under 40
       characters the ratio is noise, and "The gates" for "Les criteres
       eliminatoires" is normal English terseness, not a loss. */
    {
      const plain=t=>String(t)
        .replace(/\\u([0-9a-fA-F]{4})/g,(_,h)=>String.fromCharCode(parseInt(h,16)))
        .replace(/\$\{[^}]*\}/g,"N").replace(/<[^>]*>/g,"").trim();
      const body=reachable.map(i=>({i,f:plain(frText(i)).length,e:plain(enText(i)).length}))
                          .filter(x=>x.f>=40);
      const rs=body.map(x=>x.e/x.f).sort((a,b)=>a-b);
      const md=rs[Math.floor(rs.length/2)];
      const bad=body.filter(x=>{const r=x.e/x.f; return r<md*0.75||r>md*1.3;});
      ok("no Method paragraph is far shorter or longer in one language",
         bad.length===0,
         bad.map(x=>`${x.i} fr${x.f}/en${x.e} ratio ${(x.e/x.f).toFixed(2)} vs median ${md.toFixed(2)}`)
            .join(" ;; "));
      const twice=reachable.filter(i=>plain(frText(i))===plain(enText(i))&&plain(frText(i)).length>40);
      ok("...and none is the same text twice, left untranslated",
         twice.length===0,twice.join(", "));
      const hasComb=t=>new RegExp("[\u0300-\u036f]").test(plain(t));
      const comb=reachable.filter(i=>hasComb(frText(i))!==hasComb(enText(i)));
      ok("...and no combining mark appears in one language only",
         comb.length===0,comb.join(", ")+" - the EXON formula carried U+0338 in English only");
    }
    const off=reachable.filter(i=>numsOf(enText(i))!==numsOf(frText(i)));
    ok("...and states the same numbers in both",off.length===0,
       off.map(i=>`${i}: en[${numsOf(enText(i))}] fr[${numsOf(frText(i))}]`).join(" ;; "));
    /* The RTT ceiling in particular, since it is the one that was wrong: the
       English must INTERPOLATE it rather than spell it, or the next change to
       RTT_MAX leaves the sentence behind again. */
    ok("the Method text interpolates the RTT ceiling instead of spelling it",
       /\$\{RTT_MAX\}/.test(enText("m-p12")||""),(enText("m-p12")||"").slice(0,90));
    ok("...and both languages name the real ceiling, not the old 40",
       numsOf(enText("m-p12")).split("|").includes(String(RTT_MAX))
       &&numsOf(frText("m-p12")).split("|").includes(String(RTT_MAX)),
       JSON.stringify({RTT_MAX,en:numsOf(enText("m-p12")),fr:numsOf(frText("m-p12"))}));
    /* The removed rule must stay removed from the prose too. */
    ok("neither language still describes the 15 nt double-strand-break rule",
       !/15 nt.{0,60}(double|cassure)/i.test(enText("m-p12")||"")
       &&!/15 nt.{0,60}(double|cassure)/i.test(frText("m-p12")||""),
       "prime.js:533 records that this rule was removed");
  }
}

G("Every term exists in both languages, whichever way it is bound");
/* The standing rule on this project is that a term changed anywhere is
   changed everywhere. The guard that existed only covered keys posted with
   data-i18n="..." in index.html - and that is the MINORITY mechanism. Most
   keys are bound by element id, which applyLang resolves by walking the
   dictionary, and for those nothing checked that the two languages agreed.
   Proven by deleting the English half of f-licence: the data-i18n guard
   passed, and only the one assertion written for that key by hand caught it.
   These three check every key, however it is bound. */
{
  const keys=[...new Set([...Object.keys(T.fr),...Object.keys(T.en)])];
  const missing=keys.filter(k=>!(k in T.fr)||!(k in T.en));
  ok(`all ${keys.length} dictionary keys exist in both languages`,
     missing.length===0,missing);
  /* A key added to both dictionaries with the French pasted into the English
     slot passes the test above and is exactly the mistake worth catching.
     These entries really are the same word in both languages; they are listed
     so the next one has to be argued for rather than slipped in.
     opt-gencode and opt-refseq joined the list when their qualifiers were
     removed: they read "GENCODE - inclusif" and "RefSeq Curated -
     conservateur", which asserted as a field label the very rule the Method
     page and two tooltips were corrected for stating. A catalogue name is a
     proper noun and the same in both languages. */
  const SAME=new Set(["tabDesign","tabPrimers","tabExc","tabBase","tabPrime","tabQpcr",
                      "l-annot","l-rannot","f-contact","opt-gencode","opt-refseq"]);
  const twins=keys.filter(k=>typeof T.fr[k]==="string"&&T.fr[k]===T.en[k]&&!SAME.has(k));
  ok(`no entry is identical in both languages beyond the ${SAME.size} that really are the same word`,
     twins.length===0,twins);
  /* And the half-translation: an English entry still carrying French. */
  const FRENCH=/[\u00e9\u00e8\u00ea\u00e0\u00e7\u00f9\u0153\u00ef\u00ee\u00f4\u00fb]|\b(le|la|les|des|une|dans|pour|avec|sur|est|sont|cette|aucun|aucune|vers)\b/i;
  const leftFrench=keys.filter(k=>typeof T.en[k]==="string"&&FRENCH.test(T.en[k]));
  ok("no English entry is left in French",leftFrench.length===0,
     leftFrench.map(k=>k+": "+String(T.en[k]).slice(0,60)));
}

G("A CRISPOR file answers for one pasted guide, or says it cannot");
/* The Design flow asks which of a pool survive gate G1. The guide-check tab
   has one guide and ranks nothing, so the reading moved to
   js/bio/crispor-rows.js and each caller phrases the same facts its own way.
   What is specific here is the MATCH - one spacer looked up in a file built
   for a whole exon - and the third state that follows from it. */
{
  const CR=await import("../js/bio/crispor-rows.js");
  const SPACER="CTGGAAGATCGGCTTCCAGC";
  const guides=["# Genome\thg38","# Position\tchr12:6363000-6364000",
    "guideId\ttargetSeq\tmitSpecScore\tcfdSpecScore\tDoench '16-Score\tofftargetCount",
    `g1\t${SPACER}AGG\t76\t88\t61\t0 - 0 - 0 - 9`,
    "g2\tAAAACCCCGGGGTTTTACGT CGG\t12\t31\t40\t0 - 1 - 2 - 30"].join("\n");
  const map=CR.guideRows(guides);
  ok("the Guides file is read into a table keyed by the 20 nt spacer",
     !!map&&map.size===2&&map.has(SPACER),map&&[...map.keys()]);
  ok("...carrying CFD, MIT, Doench and the per-mismatch breakdown",
     (()=>{const r=map.get(SPACER);
       return r.cfd===88&&r.mit===76&&r.rs2===61&&String(r.mm)==="0,0,0,9";})(),
     map.get(SPACER));
  /* A single offtargetCount is a TOTAL, never "n at 0 mismatches". */
  const one=CR.guideRows(["targetSeq\tofftargetCount",`${SPACER}\t42`].join("\n"));
  ok("a single off-target number is read as a total, not as a breakdown",
     one.get(SPACER).mm===null&&one.get(SPACER).offTotal===42,one.get(SPACER));

  const RCS="GCTGGAAGCCGATCTTCCAG";       // reverse complement of SPACER
  ok("the reverse complement really is the other strand of this spacer",
     RC2(SPACER)===RCS,RC2(SPACER));
  /* The match that makes a single-guide lookup possible: CRISPOR reports the
     protospacer on the strand it found, which is the reverse complement of
     what the user pasted about half the time. */
  ok("a guide is found from the strand the user pasted, or from the other one",
     CR.lookupRow(map,SPACER)!==null&&CR.lookupRow(map,RCS)!==null
     &&CR.lookupRow(map,"ACGTACGTACGTACGTACGT")===null);

  const offt=["guideSeq\tmismatchCount\tlocusDesc",
    `${SPACER}\t3\texon:KRT5`,`${SPACER}\t3\texon:KRT5`,
    `${SPACER}\t3\tintron:FOO`,`${SPACER}\t4\tintergenic`].join("\n");
  const agg=CR.offtargetRows(offt);
  const aggView=agg&&CR.exonView(agg[SPACER],null);
  ok("the Off-targets file is aggregated per spacer, with the exonic gene kept",
     !!agg&&agg[SPACER].total===4&&agg[SPACER].counts[3]===3
     &&aggView.exonN===2&&aggView.exonGenes.join()==="KRT5",agg&&agg[SPACER]);

  /* Meta travels as DATA, so two tabs with different expectations can each
     phrase the same mismatch in their own words. */
  const meta=CR.readMeta(guides.split("\n"));
  ok("a file computed on another assembly is reported as such",
     CR.metaMismatch(meta,{species:"mm39"}).kind==="genome");
  ok("a file describing another locus is reported as such",
     CR.metaMismatch(meta,{species:"hg38",chrom:"chr7",from:1,to:2}).kind==="locus");
  ok("...and a file that overlaps the guide is not reported at all",
     CR.metaMismatch(meta,{species:"hg38",chrom:"chr12",from:6363400,to:6363500})===null);
  ok("our own workbook pasted back in is recognised, not called unparsable",
     CR.ownExport("Rang\tVerdict\tScore S\tSpacer 20 nt \u00c0 COMMANDER"));

  /* CRISPOR's OTHER file, in the slot that wants this one.

     Both exports name a column after the guide, so guideRows() read the
     Off-targets file as a table of guides: it found guideSeq, and its loose
     "cfd" and "mit" column search then matched cfdOfftargetScore and
     mitOfftargetScore - the score of ONE predicted site - where it meant
     cfdSpecScore and mitSpecScore, the specificity of the guide. Driven in
     Chrome on a real export, the guide whose specificity is 95 and which the
     ranking puts first came back "unusable as it stands, CFD score
     0.034272532, below the floor", with no message of any kind. The raw
     unrounded float is the tell: no sentence had ever been written for a
     path nobody knew existed.
     Asserted at BOTH levels, because either alone leaves the hole open: the
     file is refused by what it is, and the reader cannot be made to take a
     per-site score for a guide's property even if a refusal is ever missed. */
  const otFile=["# Genome\thg38",
    "guideId\tguideSeq\tofftargetSeq\tmismatchCount\tmitOfftargetScore\tcfdOfftargetScore\tlocusDesc",
    `g1\t${SPACER}AGG\t${SPACER}TGG\t3\t0.12\t0.034272532\texon:KRT5`].join("\n");
  /* Header understood, rows absent. guideRows() answered null for that and
     for "no header at all", which made io/crispor.js's second sentence -
     written for exactly this - unreachable, so a file holding nothing but
     its header was blamed on its columns, the one part of it that was
     right. */
  const hdrOnly="guideId\ttargetSeq\tmitSpecScore\tcfdSpecScore";
  const empty=CR.guideRows(hdrOnly);
  ok("a header with no rows reads as an empty table, not as an unreadable one",
     !!empty&&empty.size===0,empty);
  ok("...while a file with no recognisable header still reads as unreadable",
     CR.guideRows("alpha\tbeta\ngamma\tdelta")===null);

  ok("the Off-targets export is recognised as the wrong file for the Guides slot",
     CR.offtargetExport(otFile));
  ok("...and the Guides export is not mistaken for it",!CR.offtargetExport(guides));
  ok("the Guides export is recognised as the wrong file for the Off-targets slot",
     CR.guidesExport(guides));
  ok("...and the Off-targets export is not mistaken for it",!CR.guidesExport(otFile));
  ok("a per-site off-target score is never read as the guide's specificity",
     (()=>{const m=CR.guideRows(otFile);
       if(!m) return true;                       // refused outright: fine
       const r=CR.lookupRow(m,SPACER);
       return !r||(r.cfd!==0.034272532&&r.mit!==0.12);})(),
     JSON.stringify(CR.guideRows(otFile)&&CR.lookupRow(CR.guideRows(otFile),SPACER)));
  /* The Guides export carries offtargetCount, which contains the word
     "offtarget" and is a property OF THE GUIDE. The lock above is written
     against "offtargetscore" precisely so this keeps being read. */
  ok("...while the Guides file's own off-target COUNT is still read",
     (()=>{const r=CR.guideRows(guides).get(SPACER);
       return String(r.mm)==="0,0,0,9";})());
  /* This assertion used to say the opposite, and said it on purpose: readMeta
     cut a value at the first comma, so "chr12:6,363,000-6,364,000" arrived as
     "chr12:6", the interval regex matched nothing, and metaMismatch skipped
     the locus comparison - which means a file describing another chromosome
     was accepted in silence. The old text called the regex's comma branch
     dead and pinned it, "because the day readMeta stops truncating this
     assertion is what will say so". It did say so. The behaviour is now the
     other one, and the same two cases hold it. */
  const grouped=CR.readMeta(["# Position\tchr1:1,000-2,000"]);
  ok("a position written with grouped digits survives the reader",
     grouped.position==="chr1:1000-2000",grouped.position);
  ok("...and a file from another chromosome is then refused, not skipped",
     (CR.metaMismatch(grouped,{species:"hg38",chrom:"chr9",from:1,to:2})||{}).kind==="locus",
     CR.metaMismatch(grouped,{species:"hg38",chrom:"chr9",from:1,to:2}));
  ok("...while the right chromosome still passes",
     CR.metaMismatch(grouped,{species:"hg38",chrom:"chr1",from:1500,to:1600})===null);
  /* A comma-delimited header still ends the value where its field ends: the
     interval is read from the START of the value, so a trailing CSV field
     cannot disturb it. */
  ok("...and a CSV header's next field does not break the interval",
     (CR.metaMismatch(CR.readMeta(["# Position,chr1:1000-2000,notes"]),
                      {species:"hg38",chrom:"chr9",from:1,to:2})||{}).kind==="locus",
     CR.readMeta(["# Position,chr1:1000-2000,notes"]).position);

  /* The four sentences. */
  const {specWords}=await import("../js/core/i18n.js");
  const base={loaded:true,cfdMin:50,names:["g.tsv"]};
  ok("nothing loaded says nothing",specWords({loaded:false},true)===null);
  const absent=specWords({...base},true), absentEn=specWords({...base},false);
  /* The state this feature exists for: a file WAS loaded and the guide is not
     in it. Silence would read as a clean result. */
  ok("a guide absent from a loaded file is a warning, not silence",
     !!absent&&absent.level==="warn",absent);
  ok("...and says the specificity is unknown rather than acceptable",
     /inconnue/.test(absent.html)&&/unknown/.test(absentEn.html)
     &&!/aucun site proche/i.test(absent.html),[absent.html.slice(0,60),absentEn.html.slice(0,60)]);
  ok("...and points at the assembly, which is the usual cause",
     /assemblage/.test(absent.html)&&/assembly/.test(absentEn.html));
  const near=specWords({...base,row:{cfd:88,mit:76},ot:{counts:[0,1,0,12],exonN:0,exonGenes:[]}},true);
  ok("a site at fewer than three mismatches is called unusable",
     near.level==="fail"&&/[Ii]nutilisable/.test(near.html),near.html.slice(0,70));
  const low=specWords({...base,row:{cfd:31,mit:40},ot:{counts:[0,0,0,30],exonN:0,exonGenes:[]}},true);
  ok(`a CFD under the floor is called insufficient, and the floor is interpolated (${CFD_MIN})`,
     low.level==="fail"&&low.html.includes(String(CFD_MIN)),low.html.slice(0,80));
  const clean=specWords({...base,row:{cfd:88,mit:76},ot:{counts:[0,0,0,9],exonN:0,exonGenes:[]}},true);
  /* Read as the user reads it, tags stripped: the acronym now carries a
     tooltip span and its full name, so "CFD 88" is no longer adjacent in the
     source while still being adjacent on screen. The property is that each
     score is stated beside its own label, not that the markup between them is
     absent. */
  const asRead=h=>String(h).replace(/<[^>]*>/g,"").replace(/\s+/g," ");
  ok("a clean guide is stated as clean, with its numbers",
     clean.level==="pass"
     &&/CFD[^.]{0,40}\b88\b/.test(asRead(clean.html))
     &&/MIT 76/.test(asRead(clean.html)),asRead(clean.html).slice(0,110));
  /* Measured on real ACTB files: three sites at TWO mismatches with
     CFD 93, and one exonic three-mismatch site in ACTG1 - the paralogue. Two
     things the old wording got wrong and this pins: two mismatches is not the
     same as zero or one, and the exonic hit must be named whatever else is
     wrong, because it is the fact that would ruin a ACTB-versus-ACTG1
     comparison. */
  const real=specWords({...base,row:{cfd:93,mit:86},
    ot:{counts:[0,0,3,7,66],total:76,exonN:1,exonGenes:["ACTG1"],exonWorst:0.31}},true);
  ok("three sites at two mismatches with a high CFD is weighed, not condemned",
     real.level==="warn"&&!/Inutilisable/.test(real.html),real.html.slice(0,80));
  ok("...and the exonic hit is named even when something else is wrong",
     /ACTG1/.test(real.html),real.html.slice(-150));
  ok("...and the worst site's CFD is stated, not only the gene",
     /0,31/.test(real.html),real.html.slice(-200));
  ok("...and an exonic hit names the gene it lands in",
     /KRT5/.test(specWords({...base,row:{cfd:88},ot:{counts:[0,0,0,9],exonN:2,exonGenes:["KRT5"],exonWorst:0.2}},true).html));
  /* Three levels now, and each must exist in both languages. The wording
     changed with them: "Aucun site proche" became "Sp\u00e9cificit\u00e9
     satisfaisante", because the clean case is a verdict and not a measurement. */
  ok("every level is written in both languages, and they are three",
     [near,low,real,clean].every(x=>!!x)&&
     [[near,"Inutilisable","Unusable"],[low,"insuffisante","too low"],
      [real,"trancher","settled"],[clean,"satisfaisante","is good"]]
       .every(([o,f,e])=>new RegExp(f).test(o.html)&&new RegExp(e).test(
         specWords(JSON.parse(JSON.stringify({...base,row:o===near?{cfd:88,mit:76}:o===low?{cfd:31,mit:40}:o===real?{cfd:93,mit:86}:{cfd:88,mit:76},
           ot:o===near?{counts:[0,1,0,12],exonN:0,exonGenes:[]}:o===low?{counts:[0,0,0,30],exonN:0,exonGenes:[]}
             :o===real?{counts:[0,0,3,7,66],total:76,exonN:1,exonGenes:["ACTG1"],exonWorst:0.31}:{counts:[0,0,0,9],exonN:0,exonGenes:[]}})),false).html))
     &&new Set([near.level,low.level,real.level,clean.level]).size===3,
     [near.level,low.level,real.level,clean.level]);

  /* ---- the CRISPOR answer reaches the CONCLUSION, not only the panel ----
     js/tabs/guide.js pushed "Spécificité non évaluée" into the verdict
     unconditionally, so it went on saying so after the files had been read and
     answered. Reproduced in Chrome on a real ACTB guide: fed two sites
     at zero mismatches and a CFD of 31, the panel read "Inutilisable tel quel"
     while the chip above still read "Utilisable avec réserves". Every branch
     now carries a one-line `lead` for that list, and guide.js routes it by
     level: fail blocks, warn is a reservation, pass is a note. */
  {
    const cases=[
      ["no row at all",      {...base}],
      ["sites at 0-1 MM",    {...base,row:{cfd:88,mit:76},ot:{counts:[0,1,0,12],exonN:0,exonGenes:[]}}],
      ["CFD under the floor",{...base,row:{cfd:31,mit:40},ot:{counts:[0,0,0,30],exonN:0,exonGenes:[]}}],
      ["sites at 2 MM",      {...base,row:{cfd:93,mit:86},ot:{counts:[0,0,3,7,66],total:76,exonN:1,exonGenes:["ACTG1"],exonWorst:0.31}}],
      ["an exonic hit",      {...base,row:{cfd:88,mit:76},ot:{counts:[0,0,0,9],exonN:2,exonGenes:["KRT5"],exonWorst:0.2}}],
      ["no specificity column",{...base,row:{rs2:60}}],
      ["nothing near at all",{...base,row:{cfd:88,mit:76},ot:{counts:[0,0,0,9],exonN:0,exonGenes:[]}}]];
    /* Every fixture named after the exonic branch must actually reach it.
       Four of them stopped doing so when the field was renamed - they went on
       passing, about a guide with no exonic site at all. A fixture that no
       longer reaches the branch it is named after is worse than no fixture:
       it reports coverage that does not exist. */
    const exonic=cases.filter(([n])=>/exonic/.test(n));
    ok("...and every fixture named exonic really carries an exonic site",
       exonic.length>0&&exonic.every(([,sp])=>sp.ot&&sp.ot.exonN>0
         &&/KRT5|ACTG1/.test(specWords(JSON.parse(JSON.stringify(sp)),true).html)),
       exonic.map(([n,sp])=>n+":"+(sp.ot&&sp.ot.exonN)).join(", "));
    const miss=[], same=[], markup=[];
    for(const [name,spec] of cases){
      const f=specWords(JSON.parse(JSON.stringify(spec)),true);
      const e=specWords(JSON.parse(JSON.stringify(spec)),false);
      if(!f||!e||!f.lead||!e.lead) { miss.push(name); continue; }
      /* Not merely "the two strings differ": a mutation that left half the
         English lead in French still produced two different strings and
         sailed through. An English lead carries no accented letter and no
         French colon spacing; a French one does carry accents. Both
         directions, or the check only guards one language. */
      if(f.lead===e.lead
         ||/[\u00e0-\u00ff]/.test(e.lead)||/\u00a0[:;?!]/.test(e.lead)
         ||!/[\u00e0-\u00ff]/.test(f.lead)) same.push(name);
      /* It is dropped into a <li>, which this file does not escape, and it
         sits beside plain sentences written by the gates - so it must read
         like one, not like a fragment of the paragraph below it. */
      if(/<[a-z/]/i.test(f.lead)||/<[a-z/]/i.test(e.lead)) markup.push(name);
    }
    ok("every specificity verdict carries a one-line lead for the Conclusion",
       miss.length===0,miss);
    ok("...written in both languages",same.length===0,same);
    ok("...as a plain sentence, since it lands in a list beside the gates",
       markup.length===0,markup);
    /* The lead must say WHICH way it went. A lead identical across levels
       would satisfy everything above and tell the reader nothing. */
    const byLevel={};
    for(const [,spec] of cases){
      const w=specWords(JSON.parse(JSON.stringify(spec)),true);
      (byLevel[w.level]=byLevel[w.level]||[]).push(w.lead);
    }
    ok("...and a failing guide does not get the wording of a clean one",
       (byLevel.fail||[]).every(l=>!(byLevel.pass||[]).includes(l)),byLevel);

    /* And guide.js actually routes by level instead of pushing one bucket. */
    const g=readFileSync("js/tabs/guide.js","utf8");
    ok("the Conclusion only says 'not assessed' when nothing has been loaded",
       /if\(!spec\)\s*\n?\s*nt\.push\(fr\?"Sp/.test(g),
       (g.match(/.{0,60}Sp\u00e9cificit\u00e9 non \u00e9valu/)||[])[0]);
    for(const [lvl,bucket] of [["fail","bl"],["warn","iss"],["pass","nt"]])
      ok(`...and a ${lvl} specificity result goes to ${bucket}`,
         new RegExp(`spec\\.level==="${lvl}"\\) ${bucket}\\.push\\(spec\\.lead\\)|else ${bucket}\\.push\\(spec\\.lead\\)`).test(g),
         null);
    /* One call, one answer: asking specWords twice in one draw is how the
       chip and the panel drift apart again. */
    ok("the panel reuses the verdict's object instead of asking again",
       (g.match(/specWords\(/g)||[]).length===1,
       (g.match(/specWords\(/g)||[]).length);
  }

  /* ---- a score that was never read is not a score that passed ----
     `loaded` is set by EITHER file, and the second zone explicitly invites
     dropping the Off-targets one on its own. cfd comes from the Guides file,
     so that path used to print "CFD de undefined" in the Conclusion and, in
     the note, that a score nobody had read "passes the floor". */
  for(const [name,spec] of [
      ["clean, off-targets file only",{...base,row:null,ot:{counts:[0,0,0,1],exonN:0,exonGenes:[]}}],
      ["one exonic hit, off-targets file only",{...base,row:null,ot:{counts:[0,0,0,2],exonN:1,exonGenes:["KRT5"],exonWorst:0.2}}]]){
    for(const fr of [true,false]){
      const w=specWords(JSON.parse(JSON.stringify(spec)),fr);
      const text=(w.html+" "+w.lead).replace(/<[^>]*>/g,"");
      ok(`${name} (${fr?"fr":"en"}): never prints an absent score`,
         !/undefined|NaN|null/.test(text),text.slice(0,120));
      ok(`${name} (${fr?"fr":"en"}): does not claim an unread CFD cleared the floor`,
         !/passe le seuil|clears the .* floor/.test(text),text.slice(0,120));
      ok(`${name} (${fr?"fr":"en"}): says the Guides file is what is missing`,
         /pas \u00e9t\u00e9 lu|was not read/.test(text),text.slice(0,120));
    }
  }
  /* ---- a count that was never read is not a count that passed ----
     The mismatch counts come from the Off-targets file. A real CRISPOR Guides
     TSV carries offtargetCount as one total, so r.mm stays null, and this
     function used to fall through to "pass" - stating "aucun site à moins de
     trois désappariements" about data it had never seen, while the drop zone
     on the same screen said the verdict could not count those sites without
     the other file. The gate added today made that the FIRST verdict a reader
     sees on this tab. Same defect as the CFD one, on a different field. */
  for(const fr of [true,false]){
    const w=specWords({...base,row:{cfd:91,mit:84,mm:null},ot:null},fr);
    const t=(w.html+" "+w.lead).replace(/<[^>]*>/g,"");
    ok(`a Guides file alone does not claim the near sites were counted (${fr?"fr":"en"})`,
       w.level==="warn"&&!/aucun site \u00e0 moins de trois|no site below three/.test(t),
       {level:w.level,t:t.slice(0,110)});
    ok(`...and says which file is missing (${fr?"fr":"en"})`,
       /Off-targets/.test(t),t.slice(0,110));
  }
  /* ...and when the breakdown is missing, the TOTAL that the Guides file does
     carry is stated. Measured on a real CRISPOR 5.2 export for an HMMR guide:
     offtargetCount was 161, and the page said "the breakdown is missing"
     while holding the 161 and never showing it. A number a reader can weigh
     is a reason to fetch the second file; "the counts were not read" is a
     fact about the software. */
  for(const fr of [true,false]){
    const w=specWords({...base,row:{cfd:83,mit:74,mm:null,offTotal:161},ot:null},fr);
    const t=(w.html+" "+w.lead).replace(/<[^>]*>/g,"");
    ok(`the total is stated when the breakdown is missing (${fr?"fr":"en"})`,
       /\b161\b/.test(w.lead)&&/\b161\b/.test(w.html),
       {lead:w.lead.slice(0,90)});
    /* ...once per block, not twice in the same paragraph. */
    ok(`...once in the paragraph, not twice (${fr?"fr":"en"})`,
       (w.html.replace(/<[^>]*>/g,"").match(/\b161\b/g)||[]).length===1,
       w.html.replace(/<[^>]*>/g,"").slice(-90));
    ok(`...and nothing breaks when even the total is absent (${fr?"fr":"en"})`,
       !/undefined|NaN|null/.test(
         (x=>x.html+" "+x.lead)(specWords({...base,row:{cfd:70,mit:60},ot:null},fr))
         .replace(/<[^>]*>/g,"")),null);
  }
  /* ...and once the breakdown IS there, the readout carries it rather than
     the total, so the two never crowd each other. */
  {
    const w=specWords({...base,row:{cfd:83,mit:74,offTotal:161},
                       ot:{counts:[0,0,0,15,146],total:161,exonN:0,exonGenes:[]}},true);
    const t=w.html.replace(/<[^>]*>/g,"");
    ok("with both files the readout shows the breakdown, not the bare total",
       /0 \/ 0 \/ 0 \/ 15/.test(t)&&!/161/.test(t),t.slice(-90));
  }

  /* ...but an eliminating CFD still eliminates, with or without that file.
     The first version of this fix put the new branch above the gates and
     turned a below-floor CFD into a mere reservation. */
  ok("...while a CFD below the floor still fails without the Off-targets file",
     specWords({...base,row:{cfd:31,mit:20,mm:null},ot:null},true).level==="fail");
  ok("...and both files together still reach a clean pass",
     specWords({...base,row:{cfd:91,mit:84},ot:{counts:[0,0,0,2],exonN:0,exonGenes:[]}},true).level==="pass");

  /* ...while a CFD that WAS read is still reported. The guard above must not
     have been bought by silencing the clause everywhere. */
  {
    const w=specWords({...base,row:{cfd:91,mit:84},ot:{counts:[0,0,0,1],exonN:0,exonGenes:[]}},true);
    ok("...and a CFD that was read is still stated",
       /passe le seuil/.test(w.html)&&/CFD de 91/.test(w.lead),w.lead);
  }

  /* The panel has to offer the two files, and a new run must forget the old
     ones - otherwise a verdict from the previous guide survives into the next. */
  const g=readFileSync("js/tabs/guide.js","utf8");
  /* The ids now reach the markup through ui/dropzone.js rather than being
     typed here, so the check follows them to the call instead of pinning the
     spelling of a <label> that no longer exists. */
  ok("the panel offers both files, Guides and Off-targets",
     /inputId:"revCrisporFile"/.test(g)&&/inputId:"revOtFile"/.test(g));
  /* ---- the table waits for CRISPOR ----
     Asked for directly, and it reverses what this tab used to do: the ten
     rows and the Conclusion rest on the locus alone, so a verdict given
     before the genome-wide search covers the gene and not the genome. The
     page used to show that half-verdict first and let CRISPOR amend it,
     which is how a guide with two off-targets at zero mismatches could be
     headed "Utilisable avec réserves" until the files arrived.
     Everything is still COMPUTED - S.rev feeds the Excel export and the
     Sanger and qPCR hand-offs, and the CRISPOR block needs the located guide
     to say what to paste and on which assembly. Only the rendering waits. */
  ok("the guide-check tab asks whether a CRISPOR file has been read",
     /const loaded=!!\(S\.revSpec&&S\.revSpec\.loaded\);/.test(g));
  /* The PROPERTY, not the spelling: the ungated branch carries the CRISPOR
     block and the explanation and no table. Written as the exact template
     first, which then failed the moment the export row was added back to that
     branch - a correct change reported as a defect, for the third time in this
     file. */
  {
    const m=/\$\("revOut"\)\.innerHTML\s*=\s*!loaded\s*\?\s*`([^`]*)`/.exec(g);
    ok("...and renders the CRISPOR block alone until one has",
       !!m&&/\$\{crisporBlock\}/.test(m[1])&&/\$\{waiting\}/.test(m[1])
       &&!/<table/.test(m[1])&&!/\$\{verdict\}/.test(m[1]),
       m?m[1].slice(0,90):null);
    /* ...but the export row is NOT part of what waits. Gating the table took
       the two export buttons with it, because xlRow() IS those buttons and it
       sat inside the gated branch: S.rev was built and unreachable, with
       nothing on screen to say an export existed. Both branches now carry it. */
    ok("...while the export buttons stay reachable with no file loaded",
       !!m&&/\$\{xlRow\("guide",fr\)\}/.test(m[1]),m?m[1].slice(-60):null);
    /* ...and neither is the predicted repair. The gate exists because a
       verdict rendered before the genome-wide search would rest on half the
       data. FORECasT reads the guide and nothing else: it is computed beside
       S.rev and owes CRISPOR nothing, so holding it back added no caution,
       it only hid an answer already known - and with it the note that
       explains how to read it. The table and the verdict stay gated, which
       the assertion above still proves. */
    ok("...and so does the predicted repair, which owes the CRISPOR file nothing",
       !!m&&/\$\{forecastBlock\}/.test(m[1]),m?m[1].slice(0,140):null);
    /* ORDER, not merely presence: the warning has to reach the reader before
       the first number does, or a page showing a repair spectrum and no
       verdict reads as a verdict. */
    ok("...after the warning, so specificity is called unassessed before any number appears",
       !!m&&m[1].indexOf("${waiting}")>=0
       &&m[1].indexOf("${waiting}")<m[1].indexOf("${forecastBlock}"),
       m?{waiting:m[1].indexOf("${waiting}"),forecast:m[1].indexOf("${forecastBlock}")}:null);
  }
  ok("...saying so in both languages, rather than leaving a blank page",
     /Le tableau et la conclusion s/.test(g)&&/The table and the conclusion appear/.test(g));
  /* The computation must NOT be gated with the rendering: a reader who loads
     nothing can still hand this guide to the Sanger or qPCR tab. */
  /* ONE assignment, and it precedes the gate. Checking only that the first
     one precedes it let a second assignment after the gate through, which is
     exactly the shape the mistake would take: a well-meant "rebuild S.rev now
     that we know what was loaded" that leaves the hand-offs reading a
     half-built object whenever nothing was. */
  {
    const n=(g.match(/S\.rev=\{/g)||[]).length;
    ok("...while S.rev is still built, so the hand-offs and the export survive",
       n===1&&g.indexOf("S.rev={")>0
       &&g.indexOf("S.rev={")<g.indexOf("const loaded=!!(S.revSpec"),
       {assignments:n,rev:g.indexOf("S.rev={"),gate:g.indexOf("const loaded=!!(S.revSpec")});
  }

  /* A new check forgets the loaded files only when they no longer describe
     what is on screen. Clearing unconditionally was harmless while the table
     was drawn regardless; with the table waiting on a file it blanked the
     page, so changing Délivrance or Nucléase - the two selectors that exist
     on this tab so a reader can watch the T-run and first-base rows move -
     cost both files. Identity is gene, spacer and species: what the file is
     matched on. */
  ok("...and a new check forgets what the previous one loaded, if it no longer applies",
     /const specId=\[gene,raw,species\]\.join\("\|"\);/.test(g)
     &&/if\(!\(S\.revSpec&&S\.revSpec\.forGuide===specId\)\) S\.revSpec=null;/.test(g));
  ok("...and keeps them when the same guide is checked again",
     /sp\.forGuide=specId;/.test(g)&&/bindSpecFiles\(target,specId\)/.test(g));
  /* Written as the PROPERTY, not as the old spelling of the line. This used
     to pin the exact text `const sp=S.revSpec, w=sp?specWords(sp,fr):null;`
     and so failed the moment that call moved up beside the verdict - a
     correct change, reported as a defect. What has to hold is that the panel
     is rebuilt from state rather than from the file inputs, which is why a
     language switch does not lose what was loaded. */
  ok("...and the verdict is rendered from state, so a language switch keeps it",
     /const spec=S\.revSpec\?specWords\((?:\w+\()?S\.revSpec\)?,fr\):null;/.test(g)
     &&/\bw=spec\b/.test(g)
     &&!/specWords\([^)]*\b(files?|input|value)\b/.test(g));
}

G("An acronym is spelled out where the reader first meets it");
/* "CFD" appeared in the gate table, the Method page, the CRISPOR instructions
   and a column header without ever being expanded anywhere a reader could see
   it - the full name lived only in a hover tooltip, which is not text. It is
   now written out once per PATH: the gate table for the Design workflow, the
   Method page for someone reading how the score is built, and the CRISPOR
   instructions for the guide-check tab, which never passes through the Design
   tab. After that first use the acronym stands alone, because expanding it at
   every occurrence would be noise. */
{
  const FULL=/Cutting Frequency Determination/;
  const sites=[
    ["the gate table (Design workflow)","js/ui/render.js",
     /\["G1",[\s\S]{0,400}?\],/],
    ["the Method page, French","index.html", /<p id="m-p5">[\s\S]{0,900}?<\/p>/],
    ["the Method page, English","js/core/tips.js", /"m-p5":"[\s\S]{0,900}?",/],
    /* No length cap. It was {0,1400}, a window measured against the block as
       it stood, and widening the block by one conditional put the closing tag
       out of reach - the match failed, the block "was not found", and two
       assertions vanished rather than failing. A lazy match to the first
       </ol> is bounded by the markup itself and cannot go stale. */
    ["the CRISPOR instructions","js/tabs/guide.js", /<ol style="padding-left:19px[\s\S]*?<\/ol>/]];
  for(const [name,file,re] of sites){
    const src=readFileSync(file,"utf8");
    const m=re.exec(src);
    ok(`${name}: the block was found`,!!m,file);
    if(!m) continue;
    ok(`${name}: CFD is spelled out`,FULL.test(m[0]),m[0].slice(0,110));
    /* Both halves, not just whichever one the regex happened to reach first.
       The two bilingual blocks carry fr and en in the same span. */
    if(/render\.js|guide\.js/.test(file))
      ok(`${name}: ...in both languages`,
         (m[0].match(FULL)||[]).length>0&&(m[0].match(/Cutting Frequency Determination/g)||[]).length>=2,
         (m[0].match(/Cutting Frequency Determination/g)||[]).length);
  }

  /* And the threshold beside it is read, never typed. js/ui/render.js carried
     FOUR copies of the value - "≥ 50", "sous le seuil de 50", "(seuil 50)"
     twice - none of which tools/prose.mjs can see, because that guard only
     fires on a number carrying a unit and a bare threshold carries none.
     Checked by stripping every ${…} span, as prose.mjs does, and looking for
     the value in what is left. */
  {
    const strip=t=>{ let out="",i=0;
      while(i<t.length){ if(t[i]==="$"&&t[i+1]==="{"){ let d=1; i+=2;
          while(i<t.length&&d){ if(t[i]==="{")d++; else if(t[i]==="}")d--; i++; }
          out+="\u0000"; continue; }
        out+=t[i++]; }
      return out; };
    /* A number CARRYING A UNIT is not this threshold and never was: the CFD
       floor is a bare score. The lookahead therefore excludes one, which it
       did not - and the day a tooltip described UCSC's own Tm conditions,
       "50 nM d'amorce, 50 mM de sel", this check reported the CFD threshold
       typed out twice in a sentence that has nothing to do with it. Numbers
       with units are tools/prose.mjs's job, and it does hold them to the
       constants they come from. */
    const UNIT="(?:\\s*(?:nM|\u00b5M|uM|mM|M|nt|pb|bp|%|\u00b0C|C\\b|kb|s\\b|ms))";
    const v=String(CFD_MIN),
          bare=new RegExp("(?<![\\d.,])"+v+"(?![\\d.,%])(?!"+UNIT+")");
    for(const f of ["js/ui/render.js","js/core/tips.js","js/tabs/guide.js","js/core/i18n.js"]){
      const text=strip(readFileSync(f,"utf8").replace(/\/\*[\s\S]*?\*\//g,""));
      const hit=bare.exec(text);
      ok(`${f} reads the CFD floor instead of typing it`,!hit,
         hit?text.slice(Math.max(0,hit.index-70),hit.index+40).replace(/\s+/g," "):null);
    }
  }
}

G("A FORECasT label is readable without opening indel.cpp");
/* The panel printed SelfTarget's internal identifiers raw - D8_L-4C2R7 and
   nothing else. The author of the page could not read his own output, which
   settles whether a user could. The identifier stays, because it is what
   makes a result comparable with published FORECasT output; a tooltip says
   it in words beside it. */
{
  const {explainIndel}=await import("../js/bio/forecast.js");
  const {generateIndels}=await import("../js/bio/forecast-gen.js");
  /* Every label the generator can emit must be explainable. A sentence that
     only covers the shapes somebody happened to look at is the defect this
     is meant to prevent. */
  const mk=a0=>()=>{a0|=0;a0=a0+0x6D2B79F5|0;let t=Math.imul(a0^a0>>>15,1|a0);
    t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
  const R2=mk(424242), rnd=n=>Array.from({length:n},()=>"ACGT"[Math.floor(R2()*4)]).join("");
  const seq=rnd(30)+"GGCTGGAGCTGTGCCCTGGCGG"+rnd(28);
  const {indels}=generateIndels(seq,seq.indexOf("GGCTGGAGCTGTGCCCTGG")+20);
  const labels=indels.map(i=>i.label).filter(l=>l&&l!=="-");
  const mute=labels.filter(l=>!explainIndel(l,true)||!explainIndel(l,false));
  ok(`every label the generator emits is explained, in both languages (${labels.length})`,
     labels.length>100&&mute.length===0,mute.slice(0,5));
  /* The notation's own arithmetic, which is also what the sentence asserts
     when it names the two bracketing bases: R - L is the destroyed stretch
     plus its slide, plus one for the fencepost. */
  let rel=0,relTot=0;
  for(const l of labels){
    const m=/^D(\d+)_L(-?\d+)C?(\d*)R(-?\d+)$/.exec(l);
    if(!m) continue;
    relTot++;
    if(+m[4]-(+m[2])===+m[1]+(m[3]?+m[3]:0)+1) rel++;
  }
  ok(`R - L is the deletion plus its slide plus one, on every plain deletion (${rel}/${relTot})`,
     relTot>50&&rel===relTot,{rel,relTot});
  /* The four fields, each read back out of the sentence. */
  const fr1=explainIndel("D8_L-4C2R7",true), en1=explainIndel("D8_L-4C2R7",false);
  ok("a deletion label names its size, its two bracketing bases and its slide",
     /8 nt/.test(fr1)&&/-4/.test(fr1)&&/\+7/.test(fr1)&&/2 nt/.test(fr1)&&/microhomologie/.test(fr1),fr1);
  ok("...and says the same thing in English",
     /8 nt/.test(en1)&&/-4/.test(en1)&&/\+7/.test(en1)&&/microhomology/.test(en1),en1);
  /* The symmetric check was missing: swapping the deletion wording for the
     insertion wording left every assertion green, because they all tested
     sizes and positions and never the WORD. A label that calls a deletion an
     insertion is the one mistake this sentence exists to avoid. */
  ok("a deletion is called a deletion, never an insertion",
     /d\u00e9l\u00e9tion/i.test(fr1)&&!/insertion/i.test(fr1)
     &&/deleted/.test(en1)&&!/inserted/.test(en1),[fr1,en1]);
  ok("an insertion is called an insertion, not a deletion",
     /[Ii]nsertion de 1 nt/.test(explainIndel("I1_L-2C3R2",true))
     &&!/d\u00e9l\u00e9tion/i.test(explainIndel("I1_L-2C3R2",true))
     &&/1 nt inserted/.test(explainIndel("I1_L-2C3R2",false))
     &&!/deleted/.test(explainIndel("I1_L-2C3R2",false)),
     explainIndel("I1_L-2C3R2",true));
  ok("a label carrying both letters names both",
     /5 nt.*2 nt/.test(explainIndel("D5_L-3I2C1R3",false)),explainIndel("D5_L-3I2C1R3",false));
  /* C absent is not C zero dressed up: it must read as a single placement,
     never as "slide by 0 nt". */
  ok("no slide is stated as a single placement, in both languages",
     /Placement unique/.test(explainIndel("D2_L-1R1",true))
     &&/Single placement/.test(explainIndel("D2_L-1R1",false)));
  ok("a string that is not a label explains nothing rather than inventing",
     explainIndel("-",true)===""&&explainIndel("",true)===""&&explainIndel("D8",true)==="");
  /* The panel has to carry them, or the sentence helps nobody. */
  const g=readFileSync("js/tabs/guide.js","utf8");
  ok("the panel puts the explanation on each row, computed from that row's label",
     /data-tip="\$\{esc\(explainIndel\(t\.label,fr\)\)\}"/.test(g));
  /* Written first as `... && !!T.fr["f.notation"]===false || true`, which is
     true whatever the code does. A tautology in a suite is worse than a gap,
     because it is read as cover. */
  ok("...and the heading carries the key that explains the notation itself",
     /data-tipkey="f\.notation"/.test(g));
  /* TIP is not exported, so the entry is read from the source the way the
     other tooltip assertions in this suite read it. */
  const tips=readFileSync("js/core/tips.js","utf8");
  const entry=/"f\.notation":\{fr:"([^"]*)",\s*\n?\s*en:"([^"]*)"\}/.exec(tips);
  ok("...which is defined in both languages",!!entry,entry?"found":"absent");
  ok("...and names all four fields, in both",
     !!entry&&[entry[1],entry[2]].every(t=>
       /<b>D<\/b>/.test(t)&&/<b>I<\/b>/.test(t)&&/<b>L<\/b>/.test(t)&&/<b>C<\/b>/.test(t)&&t.length>150),
     entry?[entry[1].length,entry[2].length]:null);
}

G("UCSC is asked once per question, not once per click");
/* Measured in Chrome before this cache existed, on one gene and three exon
   clicks with a revisit: 16 requests for 10 distinct URLs, six of them
   byte-identical repeats - the locus sequence and the two variant tracks
   each fetched three times. UCSC's own guidance is about one request per
   second, and a user comparing exons blew past that for nothing. */
{
  const {jget}=await import("../js/data/ucsc.js");
  const {fetchDomains}=await import("../js/data/uniprot.js");
  const {resetFetchCache:resetJget}=await import("../js/data/cache.js");
  const real=globalThis.fetch;
  const stub=(body,fail)=>{ const log=[];
    globalThis.fetch=async u=>{ log.push(String(u));
      if(fail&&log.length<=fail) return {ok:false,status:500};
      return {ok:true,json:async()=>JSON.parse(JSON.stringify(body))}; };
    return log; };
  try{
    /* The repeat that was measured. */
    resetJget();
    let log=stub({dna:"ACGT"});
    const a=await jget("/getData/sequence",{genome:"hg38",chrom:"chr12",start:1,end:5});
    const b=await jget("/getData/sequence",{genome:"hg38",chrom:"chr12",start:1,end:5}); // hit
    ok("the same question is asked of UCSC once, not twice",log.length===1,log.length);
    ok("...and the second caller gets the same answer",JSON.stringify(a)===JSON.stringify(b));
    /* Two callers must not share one object: js/tabs/* keep what they get.
       The object to corrupt is a CACHE HIT's, not the first call's - the miss
       path parses fresh whatever the cache stores, so mutating `a` proves
       nothing and this assertion passed under a planted shared-object cache
       until it was pointed at `b`. */
    b.dna="MUTATED";
    const c=await jget("/getData/sequence",{genome:"hg38",chrom:"chr12",start:1,end:5});
    ok("...on its own object, so one caller cannot corrupt the next",c.dna==="ACGT",c.dna);
    /* Parameter order is a spelling, not a different question. */
    resetJget(); log=stub({x:1});
    await jget("/getData/track",{genome:"hg38",track:"rmsk",chrom:"chr1"});
    await jget("/getData/track",{chrom:"chr1",track:"rmsk",genome:"hg38"});
    ok("the same question spelled in another order is still one request",log.length===1,log.length);
    /* A different question still costs a request. */
    await jget("/getData/track",{genome:"hg38",track:"rmsk",chrom:"chr2"});
    ok("...and a different one still costs a request",log.length===2,log.length);
    /* Two simultaneous callers - which js/data/variants.js now creates. */
    resetJget(); log=stub({y:2});
    const [p,q]=await Promise.all([jget("/list/ucscGenomes",{}),jget("/list/ucscGenomes",{})]);
    ok("two callers asking at the same moment share one request",log.length===1,log.length);
    ok("...and both are answered",!!p&&!!q);
    /* A transient failure must not be remembered as an answer. */
    resetJget(); log=stub({ok:1},1);
    let threw=false;
    try{ await jget("/getData/sequence",{genome:"hg38",chrom:"chrX",start:1,end:2}); }
    catch(e){ threw=true; }
    const after=await jget("/getData/sequence",{genome:"hg38",chrom:"chrX",start:1,end:2});
    ok("a failed request is not cached, so a retry really retries",
       threw&&log.length===2&&after.ok===1,{threw,calls:log.length});
    /* Bounded: a long session must not grow without limit. */
    resetJget(); log=stub({z:3});
    for(let i=0;i<70;i++) await jget("/getData/track",{genome:"hg38",track:"t"+i,chrom:"chr1"});
    await jget("/getData/track",{genome:"hg38",track:"t0",chrom:"chr1"});
    ok("the cache is bounded, so the oldest entry is dropped rather than kept forever",
       log.length===71,log.length);
    /* UniProt goes through the same memo. Measured across three gene
       analyses before this: 17 requests, and the one avoidable repeat was
       SCNN1A's domain query, asked again on the second pass. Checked here
       because one module serving two callers is only worth it if BOTH are
       actually served by it. */
    resetJget(); log=stub({results:[{primaryAccession:"P37088",
      sequence:{length:669},features:[]}]});
    await fetchDomains("SCNN1A","hg38");
    const firstRound=log.length;
    await fetchDomains("SCNN1A","hg38");
    ok("the UniProt domain query goes through the same memo, so a second pass is free",
       log.length===firstRound&&firstRound>0,{premier:firstRound,apres:log.length});
    ok("...and a different gene still costs its own request",
       (await fetchDomains("CFTR","hg38"),log.length===firstRound+1),log.length);
  } finally { globalThis.fetch=real; resetJget(); }
}

G("The repository names its author once, and does not narrate him");
/* This repo is meant to go public. Every bug in it was reported by one
   person, and for months the comments said so by name - "<author> hit exactly
   this", "Measured on <author>'s own files". That is a byline in 46 places
   where one was never intended, and it dragged unpublished targets along with
   it: a reader of the public repo learned which genes were being edited, and
   what was found, before any of it was published.
   The name belongs in exactly four places, all deliberate: the copyright
   line in LICENSE terms, the module header, and the credit shown in the
   footer in both languages. Everywhere else a bug is reported, not reported
   BY someone. */
{
  const AUTHOR="Olivier";
  const ALLOWED=[
    ["README.md",      "the licence line names the copyright holder"],
    ["index.html",     "the footer credit, which is the point of a credit"],
    ["js/app.js",      "the Apache copyright header on the entry point"],
    ["js/core/i18n.js","the same credit, as the dictionary entry f-credit"],
    ["tools/test.mjs", "this check, and the one that asserts the credit"],
    /* Found the moment the scan was widened to the whole repository, and both
       are bylines by definition: a citation file exists to name the author,
       and an Apache NOTICE exists to carry the attribution. */
    ["CITATION.cff",   "the citation file, whose purpose is to name the author"],
    ["NOTICE",         "the Apache 2.0 attribution notice"],
  ];
  const walk=d=>readdirSync(d,{withFileTypes:true}).flatMap(e=>
    e.isDirectory()&&!["node_modules",".git","vendor"].includes(e.name)
      ? walk(d+"/"+e.name)
      : (/\.(js|mjs|html|md)$/.test(e.name)?[d+"/"+e.name]:[]));
  /* THE WHOLE TRACKED REPOSITORY, not js/ and tools/ and two files.
     A review put the author's name, with a sentence naming a patient sample,
     at the top of verify.js and in a VALIDATION.md comment: 1094 assertions
     passed. The sibling check two blocks down - the one that scrubs gene
     symbols - already walks verify.js, so the two disagreed about what the
     repository is, and the privacy-sensitive one had the smaller scope.
     Built from the directory rather than from a list, so a file added later
     is covered without anyone remembering to add it. */
  const ROOT_FILES=readdirSync(".",{withFileTypes:true})
    .filter(e=>e.isFile()&&/\.(js|mjs|html|md|cff|ps1|json|txt)$/.test(e.name))
    .map(e=>e.name)
    .concat(existsSync("NOTICE")?["NOTICE"]:[])
    .filter(f=>f!=="package-lock.json");
  const files=ROOT_FILES.concat(walk("js")).concat(walk("tools"))
    .concat(existsSync("css")?walk("css"):[]);
  /* The scope, asserted with the number that was true when it was written:
     "nothing found" and "nothing looked at" are otherwise the same answer. */
  ok("the byline scan covers the repository",files.length>45,files.length+" files");
  for(const must of ["verify.js","VALIDATION.md","ARCHITECTURE.md","NOTICE","CITATION.cff"])
    ok(`...including ${must}`,files.includes(must)||files.includes("./"+must),
       files.slice(0,8).join(", "));
  const found=files.filter(f=>{
    try{ return readFileSync(f,"utf8").includes(AUTHOR); }catch(e){ return false; }
  });
  const stray=found.filter(f=>!ALLOWED.some(([a])=>a===f));
  ok("the author is named only where a byline is intended",
     stray.length===0,
     stray.join(", ")+" - a bug is reported, not reported BY someone");
  /* An allowlist nobody prunes becomes a list of files that used to matter. */
  const gone=ALLOWED.filter(([a])=>!found.includes(a));
  ok("...and every allowed place still carries it",gone.length===0,
     gone.map(([a,why])=>a+" ("+why+")").join(", "));
  ok("...the credit itself is intact, in both languages",
     ["fr","en"].every(l=>/Olivier Bernard, PhD/.test(T[l]["f-credit"]||"")));
}

G("The address is written once");
/* Same shape as the byline check above, same reason. The domain was typed
   out eleven times, and it is about to be BOUGHT: until it is, every copy is
   a guess, and a workbook exported today outlives the session that made it -
   its reader cannot tell a typo from a site that moved.
   js/core/site.js holds it. CITATION.cff is GitHub's to parse as YAML and
   can import nothing, the README is prose, and this file is the check. */
{
  const DOMAIN="crispr-design.fr";
  const ALLOWED=[
    ["js/core/site.js","the constant itself"],
    ["CITATION.cff",   "YAML read by GitHub's citation widget, which imports nothing"],
    ["README.md",      "prose, which cannot import either"],
    ["tools/test.mjs", "this check"],
    /* Served as-is at the root and read by crawlers, which follow absolute
       URLs only: a sitemap with a relative <loc> is invalid by its schema. */
    ["robots.txt",     "a crawler file, which must name the sitemap absolutely"],
    ["sitemap.xml",    "a crawler file, whose <loc> must be absolute"],
    /* The canonical URL and og:url, for the same reason one layer up: both
       must be absolute, and both must be in the HTML as served. Injecting
       them from js/core/site.js would put the one statement that tells a
       search engine which address is the real one behind the execution of a
       module - and a canonical a crawler has to run JavaScript to find is a
       canonical that may never be read. The literal is pinned to the host
       robots.txt names, below, so the two cannot drift apart. */
    ["index.html",     "rel=canonical and og:url, which must be absolute and present without JavaScript"],
  ];
  const EXT=/\.(js|mjs|html|md|cff|txt|json|yml|xml)$/;
  const walk=d=>readdirSync(d,{withFileTypes:true}).flatMap(e=>
    e.isDirectory()&&!["node_modules",".git","vendor","crisporPaper"].includes(e.name)
      ? walk(d+"/"+e.name)
      : (EXT.test(e.name)?[d+"/"+e.name]:[]));
  const roots=readdirSync(".",{withFileTypes:true})
    .filter(e=>e.isFile()&&EXT.test(e.name))
    .map(e=>e.name).filter(f=>f!=="package-lock.json");
  const files=roots.concat(walk("js")).concat(walk("tools"))
    .concat(existsSync(".github")?walk(".github"):[]);
  ok("the address scan covers the repository",files.length>45,files.length+" files");
  const found=files.filter(f=>{
    try{ return readFileSync(f,"utf8").includes(DOMAIN); }catch(e){ return false; }
  });
  const stray=found.filter(f=>!ALLOWED.some(([a])=>a===f));
  ok("the address appears only where it cannot be imported",stray.length===0,
     stray.join(", ")+" - import SITE from js/core/site.js instead");
  const gone=ALLOWED.filter(([a])=>!found.includes(a));
  ok("...and every allowed place still carries it",gone.length===0,
     gone.map(([a,why])=>a+" ("+why+")").join(", "));
  /* The constant has to be the one the exports actually print, or this whole
     check guards a string nobody uses. */
  ok("...and the exports print that constant, not a literal",
     /import \{SITE\} from "\.\.\/core\/site\.js"/.test(readFileSync("js/io/export.js","utf8"))
     && /SITE/.test(readFileSync("js/io/project.js","utf8")));
}

G("A workbook that prints a Tm says what it was computed at, and a qPCR sheet names its chemistry");
/* Two rules, both about a number that cannot be checked without the condition
   beside it.
   Tm moves about 2 C between 50 and 250 nM of primer - that is why the
   concentration became a control - so a sheet carrying a Tm column and not
   the concentration cannot be reproduced against anyone else's calculator.
   The line was added to one workbook of four the day the control landed; this
   assertion is what stops the other three being forgotten again.
   And the RT-qPCR primers are for an intercalating dye. "SYBR Green" was in
   the per-tab export only, as the menu setting; the project workbook said
   nothing at all, so a reader six months later could not tell whether the
   pair was meant to be read with a probe. */
{
  const SRC={ "js/io/export.js":readFileSync("js/io/export.js","utf8"),
              "js/io/project.js":readFileSync("js/io/project.js","utf8"),
              "js/tabs/qpcr.js":readFileSync("js/tabs/qpcr.js","utf8") };
  for(const [f,t] of Object.entries(SRC)){
    /* Only files that actually print a Tm are held to it. */
    if(!/\btm\.toFixed|"Tm/.test(t)) continue;
    ok(`${f} states the primer concentration beside its Tm`,
       /nmWords\(/.test(t),
       (t.match(/Concentration d'amorce[^\]]*/)||["absent"])[0].slice(0,80));
    /* And states the one the Tm was COMPUTED at. The control takes effect at
       the next design, not at the next render, so a sheet that reads the live
       value labels old numbers with new conditions - about 2 C across the
       offered range, carried straight into the annealing temperature. Found
       by an outside review. */
    ok(`...read from the design, not from the control as it stands now`,
       /nmWords\([^)]*\.nM/.test(t),
       (t.match(/nmWords\([^)]*\)/)||["absent"])[0]);
  }
  const qp=SRC["js/tabs/qpcr.js"], pj=SRC["js/io/project.js"];
  /* The conditions line has the same trap as the concentration line, one
     level deeper. condWords(undefined) falls back to the LIVE form, so a
     result that stored no cond - excision computes its screening Tm on the
     monovalent default and keeps none, and a project saved before this
     control carries none - must get NO conditions line rather than one
     labelled with whatever the shared Na/Mg control happens to read at export
     time. So the row is gated on a stored cond, and condWords is never handed
     the `R&&R.cond` form that resolves to undefined. Matches io/export.js,
     whose excision sheet prints the concentration and no conditions row.
     Found while checking the excision tab had not regressed under this
     control. */
  ok("the project workbook prints a conditions row only from a stored cond, never the live form",
     /R&&R\.cond\?\[\[/.test(pj) && /condWords\(R\.cond,/.test(pj)
     && !/condWords\(R&&R\.cond/.test(pj),
     (pj.match(/condWords\([^)]*\)/g)||["absent"]).join(" | "));
  for(const [f,t] of [["js/tabs/qpcr.js",qp],["js/io/project.js",pj]]){
    ok(`${f} names SYBR Green in the workbook, in both languages`,
       /SYBR Green — amorces conçues pour cette chimie/.test(t)
       &&/SYBR Green — primers designed for this chemistry/.test(t),"");
  }
  /* And it must not claim it for a run the tab refused to design: under the
     probe setting no primer is drawn here at all. */
  ok("the project workbook skips the qPCR sheet entirely under a probe assay",
     /chem!=="probe"/.test(pj));
  ok("...and the per-tab export says TaqMan instead of SYBR when it is one",
     /Q\.chem==="probe"\?"TaqMan"/.test(qp));
}

G("The pair count has one ceiling, and the specificity gate names the alt trap");
/* Two rules, both of the kind this suite exists for: a number written in
   several places, and a sentence that sends the reader to a wrong verdict.
   The cap on how many pairs a tab returns was the literal 5 in pickPairs, in
   the Sanger designer and in the last <option> of two selects. And "expect a
   single product on the genome" disqualified three perfectly good pairs,
   because hg38 carries alternative haplotypes: the second product was the
   same amplicon on an _alt contig. */
{
  const htmlSrc=readFileSync("index.html","utf8");
  const primSrc2=readFileSync("js/bio/primers.js","utf8");
  ok("the pair ceiling is a constant, not a literal",
     /PAIRS_MAX\s*=\s*\d+/.test(primSrc2));
  for(const f of ["js/tabs/primers.js","js/tabs/qpcr.js"]){
    const t=readFileSync(f,"utf8");
    ok(`${f} clamps the count with PAIRS_MAX, not a number`,
       /Math\.min\(PAIRS_MAX/.test(t)&&!/Math\.min\(\d+,\s*\+(want|\$)/.test(t));
  }
  /* The selects are static markup, so the only thing keeping them in step is
     this assertion: an <option> list that stops below the ceiling hides pairs
     the designer would have returned. */
  for(const id of ["pCount","qCount"]){
    const sel=(htmlSrc.match(new RegExp(`<select id="${id}">([\\s\\S]*?)</select>`))||[])[1]||"";
    const vals=[...sel.matchAll(/value="(\d+)"/g)].map(m=>+m[1]);
    ok(`#${id} offers every count up to the ceiling`,
       vals.length>0&&Math.max(...vals)===PRIM.PAIRS_MAX
       &&vals.join(",")===Array.from({length:PRIM.PAIRS_MAX},(_,i)=>i+1).join(","),vals.join(","));
    ok(`#${id} preselects the default`,
       new RegExp(`value="${PRIM.PAIRS_DEFAULT}" selected`).test(sel));
  }
  /* The alt-contig sentence, in both languages, wherever the site tells a
     reader what a single product means. Stated as a rule: whichever file
     carries that instruction has to carry the exception with it. */
  for(const f of ["js/ui/gate.js","js/tabs/primers.js"]){
    const t=readFileSync(f,"utf8").replace(/\/\*[\s\S]*?\*\//g,"");
    ok(`${f} warns that an _alt contig is the same locus`,
       (t.match(/_alt/g)||[]).length>=2&&/_fix/.test(t),
       (t.match(/_alt/g)||[]).length);
  }
}

G("The repository does not publish a target list by accident");
/* Companion to the byline check above, and the harder half. Every bug here
   was found on a real gene, and the comments named it: MAPK15, IFT88, CASP4,
   SAXO2. Separately each is a public gene and a reproducible CRISPOR output;
   together they are a lab's target list, readable before any of it is
   published.
   Eight symbols were replaced by neutral ones, numbers untouched. Two are
   NOT, and the reason is evidence, not oversight: their measurements carry
   the spacer and the genomic coordinate that produced them, so hiding the
   symbol while leaving the locus beside it would be a pretence, and
   deleting the coordinate would turn a measurement into a fixture - which
   this suite exists to prevent. They are listed, with where and why. */
{
  const GONE=["MAPK15","MAPK13","CDKL3","IFT88","CASP4","CASP5","SAXO2","SPACA9"];
  const STAY={
    /* Written WITHOUT the sequences and coordinates themselves: the two
       checks below look for those literals, and a reason that quoted them
       would satisfy the check it exists to explain. Found that way - the
       first version passed with the measurement deleted. */
    HMMR:"tools/test.mjs carries its guide spacer and the genomic coordinate "+
         "from a UCSC In-Silico PCR run; js/bio/gdna.js and js/tabs/qpcr.js "+
         "reason about those same measured numbers",
    GSDMD:"tools/test.mjs carries 60 nt of its sequence for the Bae worked "+
          "example, verify.js its transcript accessions, and the Method "+
          "cites its RefSeq-vs-GENCODE transcript counts"
  };
  const walk=d=>readdirSync(d,{withFileTypes:true}).flatMap(e=>
    e.isDirectory()&&!["node_modules",".git","vendor"].includes(e.name)
      ? walk(d+"/"+e.name)
      : (/\.(js|mjs|html)$/.test(e.name)?[d+"/"+e.name]:[]));
  const files=["index.html","verify.js"].concat(walk("js")).concat(walk("tools"));
  const text=Object.fromEntries(files.map(f=>{
    try{ return [f,readFileSync(f,"utf8")]; }catch(e){ return [f,""]; } }));
  const back=GONE.filter(g=>files.some(f=>
    f!=="tools/test.mjs"&&new RegExp("\\b"+g+"\\b").test(text[f])));
  ok("no scrubbed gene symbol has come back",back.length===0,
     back.join(", ")+" - use a neutral symbol, the numbers do not depend on it");
  /* A declared exception that nothing uses any more is a stale excuse. */
  const unused=Object.keys(STAY).filter(g=>!files.some(f=>
    new RegExp("\\b"+g+"\\b").test(text[f])));
  ok("...and every symbol still declared is still present, or the excuse is stale",
     unused.length===0,unused.join(", "));
  /* The reason they stay has to remain true: remove the data and the symbol
     should go with it. */
  /* The needles are built at run time. Spelled out, each would also appear
     on the line that looks for it, and the check would find itself: the
     first version passed with the measurement deleted. */
  const needle=(a,b)=>text["tools/test.mjs"].includes(a+b);
  ok("...HMMR is still attached to the measurement that justifies keeping it",
     needle("TGAAGCTGCAGG","TCACCCAA")&&needle("chr5:","163478675"),STAY.HMMR);
  ok("...and so is GSDMD",
     needle("ACGCGCACCCAC","AAGCGGGA"),STAY.GSDMD);
}

G("The boot-failure notice, now that the report button is gone");
/* The footer control that copied a problem report was removed at the
   owner's request, and js/ui/report.js kept only the error ring buffer the
   boot notice feeds on. What has to survive is the dead-page path: a page
   whose modules never ran must still show what failed, and it can no
   longer do it behind a button that does not exist. index.html therefore
   prints the diagnostic into a textarea instead of copying it on click. */
{
  const html=readFileSync("index.html","utf8");
  ok("no control claims to copy a problem report any more",
     !/f-report/.test(html)&&!/rapport de probl/.test(html));
  /* Scoped to the inline head script: "bouton" also appears in the Dons tab,
     about GitHub Sponsors, which has nothing to do with this. */
  ok("...and the boot notice no longer points at a button",
     !/bouton/.test(html.slice(0,html.indexOf("</head>")))
     &&!/button above/.test(html));
  ok("...while the dead-page diagnostic is still built and shown",
     /the page did not finish loading/.test(html)
     &&/bootDump/.test(html)&&/ta\.value=t/.test(html));
  ok("...and js/app.js still removes it if the page recovers",
     /bootDump/.test(readFileSync("js/app.js","utf8")));
  /* The capture itself stays: the notice has nothing to print without it. */
  const rep=readFileSync("js/ui/report.js","utf8");
  ok("the error capture survives the removal",
     /export function installErrorCapture/.test(rep)
     &&!/export function buildReport/.test(rep));
}

G("Something to cite, and nothing pretending to be a DOI");
/* The footer has asked to be cited for a long time under a build hash alone.
   A hash pins a RESULT to code; it names no author, no title and no year, and
   it resolves to nothing once a domain lapses - which a methods section
   outlives. */
{
  const C=await import("../js/ui/cite.js");
  const v=storedVersion();
  const line=C.buildCitation();
  ok("the citation names the author, the title and the year",
     line.startsWith(C.AUTHOR)&&line.includes(C.TITLE)&&line.includes(v.date),line);
  ok("...and carries BOTH the version and the build",
     line.includes(v.version)&&line.includes(v.build),line);
  /* This read "with no DOI, points at the site rather than nowhere" and was
     pinned to C.DOI===null, so it failed the day the archive existed and the
     DOI was finally set - on a change that was entirely correct. The rule it
     was reaching for has nothing to do with which state the module is in:
     the citation must end at something that RESOLVES, and that is the DOI
     when there is one and the site when there is not. Both branches are now
     stated, and the live one is picked from C.DOI rather than assumed. */
  ok("the citation ends at something that resolves, whichever state the module is in",
     C.DOI ? line.trim().endsWith("https://doi.org/"+C.DOI)
           : line.trim().endsWith(C.HOME),
     {doi:C.DOI,line});
  /* And the DOI, now that there is one, is the CONCEPT DOI. Zenodo mints two
     on a first release and they differ by one digit; the version one freezes
     every future citation on today's code, and nothing on screen distinguishes
     them once they are pasted into a file. Shape is all a test can check -
     that it is a Zenodo DOI and not a placeholder - so the comment in
     js/ui/cite.js carries which of the two it is and why. */
  if(C.DOI){
    ok("...and the DOI is a well-formed Zenodo identifier",
       /^10\.5281\/zenodo\.\d{4,}$/.test(C.DOI),C.DOI);
    ok("...and CITATION.cff carries the very same one, not merely some DOI",
       new RegExp("^doi:\\s*[\"']?"+C.DOI.replace(/[.\/]/g,"\\$&")+"[\"']?\\s*$","m")
         .test(readFileSync("CITATION.cff","utf8")),
       {code:C.DOI,cff:(readFileSync("CITATION.cff","utf8").match(/^doi:.*$/m)||[])[0]});
  }
  /* The branch nobody could exercise while DOI was null is exactly the one
     that was going to be wrong on the day it was set. */
  const withDoi=C.citationLine({version:"1.2.0",build:"abc123",date:"2027-01-01",
                                doi:"10.5281/zenodo.1234567"});
  ok("...and a DOI, once set, replaces the bare URL",
     withDoi.endsWith("https://doi.org/10.5281/zenodo.1234567")
     &&!withDoi.includes(C.HOME),withDoi);
  ok("...while an unreleased tree says so instead of claiming a version",
     /Unreleased/.test(C.citationLine({version:"0.0.0",build:"x",date:"d"})));
  /* The line a METHODS SECTION wants is not the bibliography entry. Nobody
     writes four clauses inline about a web tool. Reported: "use shorter
     version for the credit line ... make it like: (guides were designed with
     the help of ... Version 1.0.0)". The build stays in it: ten characters,
     and the only thing in the line that pins a result to the code that made
     it - this tool's rules have already changed more than once. */
  {
    const en=C.buildMethods(false), fr=C.buildMethods(true);
    ok("the methods line is one parenthesis, not a reference",
       en.startsWith("(")&&en.endsWith(")")&&!en.includes(C.TITLE)
       &&!en.includes(C.AUTHOR),en);
    ok("...and still carries the version AND the build",
       en.includes(v.version)&&en.includes(v.build)
       &&fr.includes(v.version)&&fr.includes(v.build),{en,fr});
    /* Was "includes C.HOME", which was true only while there was no DOI.
       methodsWords picks `doi ? doi-url : HOME` deliberately - the branch was
       written in advance for the day an archive existed - so pinning the line
       to HOME made a correct change fail. What the line actually has to carry
       is ONE durable pointer, and which one depends on whether the work has
       been archived: the DOI outlives the domain, and the domain is all there
       is until it has. Both branches stated, the live one read from C.DOI. */
    const pointer=C.DOI?"https://doi.org/"+C.DOI:C.HOME;
    ok("...and one durable pointer, the DOI once archived and the site before",
       en.includes(pointer)&&fr.includes(pointer),{pointer,en,fr});
    ok("...and not both at once, which would make a one-line parenthesis two",
       C.DOI ? (!en.includes(C.HOME)&&!fr.includes(C.HOME)) : true,{en,fr});
    ok("...in both languages, because it is a sentence",
       /guides were designed/.test(en)&&/guides con/.test(fr)&&en!==fr,{en,fr});
    ok("...shorter than the reference it replaces, which is the whole point",
       en.length<C.buildCitation().length,
       {methods:en.length,reference:C.buildCitation().length});
    const d=C.methodsWords({version:"1.2.0",build:"abc123",
                            doi:"10.5281/zenodo.1234567"},false);
    ok("...and points at the DOI once there is one, not at the bare site",
       d.includes("https://doi.org/10.5281/zenodo.1234567")&&!d.includes(C.HOME),d);
    ok("...while an unreleased tree says so rather than naming a version",
       /unreleased version/.test(C.methodsWords({version:"0.0.0",build:"x"},false))
       &&/non publi/.test(C.methodsWords({version:"0.0.0",build:"x"},true)));
    /* Which of the two each place hands over. The button is pressed to paste
       a credit inline; the workbook is read months later by someone who needs
       an author and a year. */
    ok("the footer button hands over the short line",
       /copy\(buildMethods\(S\.lang==="fr"\)/.test(readFileSync("js/app.js","utf8")));
  }

  /* A citation file that drifts from the code is worse than none: it is the
     one a reader trusts without checking. */
  const cff=readFileSync("CITATION.cff","utf8");
  const field=k=>{const m=cff.match(new RegExp("^"+k+':\\s*"?([^"\\n]+)"?',"m"));
                  return m?m[1].trim():null;};
  ok("CITATION.cff names the same version as package.json",
     field("version")===pkgVersion(),{cff:field("version"),pkg:pkgVersion()});
  /* NOT tied to the build stamp. That date moves every time a source file
     changes, and a release date does not: tying them made this assertion
     demand an edit to CITATION.cff on every single build, which is a check
     that trains you to silence it. What can be said is that the date is well
     formed and does not claim the release happened after the code that
     implements it was built. */
  { const rel=field("date-released")||"";
    ok("CITATION.cff carries a well-formed release date",
       /^20\d\d-\d\d-\d\d$/.test(rel),rel);
    ok("...that does not postdate the build it describes",rel<=v.date,
       {released:rel,built:v.date}); }
  ok("...and the same licence as LICENSE and package.json",
     field("license")==="Apache-2.0",field("license"));
  /* THE ORCID, which is optional and has exactly one way to go wrong. The
     CFF 1.2.0 schema's pattern rejects an empty string, and GitHub then
     refuses the WHOLE file - so the "Cite this repository" button this file
     exists for silently disappears, and nothing says why. Absent is valid;
     blank is not, and neither is a bare 0000-0000-0000-0000 without the
     https://orcid.org/ prefix the pattern demands.
       The last character is a checksum (ISNI/MOD 11-2), so a mistyped digit
     is detectable here rather than six months later in a reference list. */
  {
    const m=cff.match(/^\s*orcid:\s*(.*)$/m);
    ok("CITATION.cff carries no blank ORCID, which would void the whole file",
       !m||m[1].trim().replace(/^["']|["']$/g,"").length>0,m&&m[1]);
    if(m&&m[1].trim().replace(/^["']|["']$/g,"")){
      const id=m[1].trim().replace(/^["']|["']$/g,"");
      ok("...and the ORCID is the full https URL form the CFF schema accepts",
         /^https:\/\/orcid\.org\/\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(id),id);
      const d=id.split("/").pop().replace(/-/g,"");
      let t=0; for(const c of d.slice(0,-1)) t=(t+ +c)*2;
      const r=(12-t%11)%11;
      ok("...and its checksum digit matches, so it is not a mistyped identifier",
         (r===10?"X":String(r))===d.slice(-1),{id,expected:r===10?"X":String(r)});
    }
  }
  /* The two places a DOI has to be set must never disagree - one of them
     saying a DOI exists while the other does not is how a wrong reference
     gets copied into a paper. */
  const cffHasDoi=/^doi:/mi.test(cff);
  ok("...and neither file claims a DOI the other does not have",
     cffHasDoi===(C.DOI!==null),{cff:cffHasDoi,code:C.DOI});
  ok("...with no placeholder DOI sitting in the file",
     !/10\.5281\/zenodo\.(x|0|1234567|NNNN)/i.test(cff),cff.slice(0,0));
}

G("The order inside a tier is noise, and the page now says so where it matters");
/* tools/sensitivity.mjs measures it: varying the weights by a quarter changes
   WHICH guide ranks first in 52 % of draws, while the set of kept guides never
   moves. The tier chip has carried that for a while; the sentence the reader
   acts on - "Commandez les choix n° 1 à 3" - still read like a podium. */
{
  const r=readFileSync("js/ui/render.js","utf8");
  ok("the resolution of the predictors has ONE home",TIER_NOISE===4,TIER_NOISE);
  /* Four copies of a number is three chances to drift from the one doing the
     work. The band that BUILDS the ranking is the one that matters. */
  const io=readFileSync("js/io/crispor.js","utf8");
  ok("...and the ranking's own band reads it instead of restating it",
     /TIER_NOISE/.test(io)&&!/spread<4\b/.test(io),
     (io.match(/[^\n]*spread<[^\n]*/)||[])[0]);
  for(const [file,src] of [["js/ui/render.js",r],
                           ["js/core/tips.js",readFileSync("js/core/tips.js","utf8")]])
    ok(`...and ${file} interpolates it rather than typing it`,
       !new RegExp(String(TIER_NOISE)+"\\s*points").test(src),
       (src.match(new RegExp("[^\\n]{0,60}"+TIER_NOISE+"\\s*points[^\\n]{0,40}"))||[])[0]);
  /* The sentence itself, and the two conditions under which it must NOT
     appear: with one guide to order there is no order to describe, and when
     the whole list is flat the note above already says it about everything. */
  /* This used to search the whole of render.js for the sentence, which stays
     in the source even when the branch that prints it is dead: making
     sayLevel permanently false left this passing while the sentence never
     rendered. It now checks that the sentence is the value of the branch,
     and tools/e2e-counts.mjs checks that the branch fires. */
  const levelLine=(r.match(/const level=sayLevel[\s\S]{0,900}?;\n/)||[""])[0];
  ok("the order line is what the rule's own branch produces",
     levelLine.length>200&&/partag|share one tier|m\u00eame niveau/.test(levelLine),
     levelLine.slice(0,120));
  /* Both of these used to pin the SOURCE LINE that made the decision. The
     decision now lives in js/bio/score.js as tierTie(), tested directly a
     few sections below on hand-built rankings, so what is left to check here
     is that this file asks for it and hands it the ranking rather than the
     sorted rows. */
  ok("...and it is skipped when the whole ranking is already called flat",
     tierTie([{finalRank:1,tier:1},{finalRank:2,tier:1}],2,true).say===false
       &&tierTie([{finalRank:1,tier:1},{finalRank:2,tier:1}],2,false).say===true,"");
  ok("...and counts by RANK, not by whatever column the table is sorted on",
     /tierTie\(S\.final,nOrder,S\.flat\)/.test(r),
     (r.match(/const \{tied[^\n]*/)||[])[0]);
}

G("The statistics behind the published validation figures");
/* They used to live inside tools/validate-eff.mjs, which `npm run check`
   never runs: that harness needs a dataset deliberately not vendored here.
   So the arithmetic behind every figure on the Method page sat outside every
   test in the repository, and an edit to the tie handling would have moved a
   published number with nothing to catch it.
   Pinned to values that can be worked out by hand. The harness keeps its own
   and stronger check - it reproduces nine published correlations first. */
{
  const {ranks,spearman,auc}=await import("./stats.mjs");

  eq("ranks are 1-based and follow the values, not the order given",
     ranks([30,10,20]),[3,1,2]);
  /* The half of this that every naive implementation gets wrong. Without
     averaged ties the result is not Spearman, and it disagrees with every
     published correlation on any dataset holding a repeated value - which is
     all of them, since a dropout screen reports plenty of equal scores. */
  eq("...and tied values share their average rank",ranks([5,5,9]),[1.5,1.5,3]);
  eq("...including a tie that spans the middle",ranks([1,7,7,7,9]),[1,3,3,3,5]);

  const rho=(a,b)=>{const r=spearman(a,b);return r?+r.rho.toFixed(6):null;};
  const asc=[1,2,3,4,5,6,7,8,9,10];
  ok("a perfectly ordered pair scores 1",rho(asc,asc)===1,rho(asc,asc));
  ok("...and a perfectly reversed one scores -1",
     rho(asc,asc.slice().reverse())===-1,rho(asc,asc.slice().reverse()));
  ok("...rank, not value: squaring one side changes nothing",
     rho(asc,asc.map(x=>x*x))===1,rho(asc,asc.map(x=>x*x)));
  /* Below eight pairs the figure is noise with a decimal point on it. */
  ok("too few pairs yields no number rather than a confident one",
     spearman([1,2,3],[3,2,1])===null);
  /* A missing value drops the PAIR. Imputing zero would not be neutral: it
     would place that guide at the bottom of one ranking and leave it where
     it was in the other. */
  { const r=spearman([1,2,3,4,5,6,7,8,9,null],[1,2,3,4,5,6,7,8,9,99]);
    ok("a missing value drops its pair instead of becoming a zero",
       r.n===9&&+r.rho.toFixed(6)===1,r); }
  ok("...and a constant column has no ranking to correlate with",
     spearman([1,1,1,1,1,1,1,1,1],[1,2,3,4,5,6,7,8,9])===null);

  /* P(a beats b), by hand. */
  ok("every value of a above every value of b gives 1",auc([3,4],[1,2])===1);
  ok("...and entirely below gives 0",auc([1,2],[3,4])===0);
  ok("...two identical values give 0.5, not 1 or 0",auc([1],[1])===0.5);
  ok("...and a half-overlap lands at 0.5",auc([1,4],[2,3])===0.5);
  ok("...an empty side has no answer",auc([],[1,2])===null&&auc([1,2],[])===null);
  /* The direction the Method states: "a guide inside the band beats one
     outside it with probability 0.62" must mean INSIDE is the first argument. */
  ok("...and the first argument is the one being asked about",
     auc([10,10,10],[1,2,3])===1,auc([10,10,10],[1,2,3]));
}

G("A protein-domain boundary this code cannot read is one it must not guess");
/* UniProt states an unknown boundary as {"value":null,"modifier":"UNKNOWN"},
   and the object is truthy. The filter behind it used isFinite, which is true
   for null because null coerces to 0 - so such a feature arrived with
   start:0 and applyDomains() attached it to every exon from the first one
   onward, which flips e.afterAll and therefore the exon SCORE, not just a
   chip. Unknown positions turn up mainly in unreviewed entries, which
   fetchDomains deliberately falls back to. */
{
  const {fetchDomains,applyDomains}=await import("../js/data/uniprot.js");
  const realFetch=globalThis.fetch;
  const loc=(a,b)=>({start:{value:a},end:{value:b}});
  const entry=feats=>({results:[{primaryAccession:"P00000",
    sequence:{length:300},features:feats}]});
  const run=async feats=>{
    globalThis.fetch=async()=>({ok:true,json:async()=>JSON.parse(JSON.stringify(entry(feats)))});
    try{ return await fetchDomains("TESTGENE","hg38"); }
    finally{ globalThis.fetch=realFetch; }
  };
  const good={type:"Domain",description:"real",location:loc(10,40)};
  const d1=await run([good,{type:"Domain",description:"unknown start",
                            location:loc(null,120)}]);
  ok("a feature whose start UniProt does not know is dropped",
     d1&&d1.feats.length===1&&d1.feats[0].desc==="real",d1&&d1.feats);
  const d2=await run([good,{type:"Domain",description:"unknown end",
                            location:loc(60,null)}]);
  ok("...and so is one whose end it does not know",
     d2&&d2.feats.length===1,d2&&d2.feats);
  const d3=await run([good,{type:"Domain",description:"inverted",
                            location:loc(90,20)}]);
  ok("...and a boundary pair that runs backwards",
     d3&&d3.feats.length===1,d3&&d3.feats);
  ok("...while a readable feature is kept, with both numbers",
     d1.feats[0].start===10&&d1.feats[0].end===40,d1.feats[0]);

  /* The consequence, measured rather than argued: with the bad feature in,
     an exon downstream of every REAL domain stops being "after all of them",
     and applyDomains lowers its score for exactly that reason. */
  const rows=()=>[{n:1,cl:150,cdsBefore:0,score:1,base:1},
                  {n:2,cl:150,cdsBefore:150,score:1,base:1},
                  {n:3,cl:600,cdsBefore:300,score:1,base:1}];
  const good3=applyDomains(rows(),903,{len:300,acc:"P0",reviewed:true,
    feats:[{type:"Domain",start:10,end:40,desc:"real"}]});
  const r3=rows(); applyDomains(r3,903,{len:300,acc:"P0",reviewed:true,
    feats:[{type:"Domain",start:10,end:40,desc:"real"},
           {type:"Domain",start:0,end:120,desc:"what null used to become"}]});
  const clean=rows(); applyDomains(clean,903,{len:300,acc:"P0",reviewed:true,
    feats:[{type:"Domain",start:10,end:40,desc:"real"}]});
  ok("a null start, had it survived, would have moved an exon's score",
     clean[2].score!==r3[2].score||clean[1].dom.length!==r3[1].dom.length,
     {cleanScore:clean[2].score,withNull:r3[2].score,
      cleanDom:clean[1].dom.length,withNullDom:r3[1].dom.length});
  ok("...and the readable case still reports the domain it did read",
     good3.ok===true&&good3.n===1,good3);
}

G("The documents describe the project that exists");
/* ARCHITECTURE.md listed data/literature.js - a module deleted along with the
   literature panel - and io/share, deleted with the share link. A map that
   names files which are not there is worse than no map: it is the one a
   newcomer trusts. */
{
  const arch=readFileSync("ARCHITECTURE.md","utf8");
  const named=[...arch.matchAll(/`((?:js\/)?(?:io|ui|bio|core|data|tabs)\/[\w.-]+\.js)`/g)]
    .map(m=>m[1].replace(/^js\//,""));
  ok("ARCHITECTURE.md names modules at all",named.length>10,named.length);
  const missing=[...new Set(named)].filter(f=>!existsSync("js/"+f));
  ok("...and every one of them exists",missing.length===0,missing.join(", "));

  /* The privacy claim a VISITOR reads. It named one host while the code
     contacts two: js/data/uniprot.js sends the gene symbol to UniProt on
     every run. README.md and NOTICE had it right; the page did not.
     js/data/ is the only layer that makes a request - everything else that
     holds an https string holds an href - so the hosts it names ARE the
     outbound set, and a new one appearing there must reach the sentence. */
  /* The premise FIRST, then the hosts. This guard used to read js/data/ and
     assert the hosts found there, on the strength of a comment saying
     "js/data/ is the only layer that makes a request". Nothing tested that
     comment - and a mutation proved it: a live fetch to a third host, wired
     into the body of an existing function in js/io/export.js, passed the
     whole suite. The scope was the hole.
     So: find every request primitive in js/, assert they all live in
     js/data/, and derive the host list from the files that actually contain
     one. A new outbound call now has to be argued for in both places. */
  const jsFiles=[];
  (function walk(d){ for(const e of readdirSync(d,{withFileTypes:true}))
    e.isDirectory()?walk(d+"/"+e.name):(/\.js$/.test(e.name)&&jsFiles.push(d+"/"+e.name)); })("js");
  ok("the module scan found the application",jsFiles.length>30,jsFiles.length+" files");
  const REQ=/\bfetch\s*\(|XMLHttpRequest|sendBeacon|new\s+WebSocket|new\s+EventSource|navigator\.connection/;
  const strip=t=>t.replace(/\/\*[\s\S]*?\*\//g,"").replace(/(?<!:)\/\/[^\n]*/g,"");
  const callers=jsFiles.filter(f=>REQ.test(strip(readFileSync(f,"utf8"))));
  ok("something in the application does make a request",callers.length>0,callers.join(", "));
  /* A request to a RELATIVE path is not an outbound request: js/bio/forecast.js
     fetches data/forecast-theta.json, 162 KB of weights shipped in this
     repository, from the site's own origin. The rule is about leaving the
     origin, so it is written that way - a file outside js/data/ may make a
     request, but not to an absolute URL. (The first version of this check
     flagged forecast.js, which is how the distinction got made rather than
     assumed.) */
  const absolute=t=>/(?:https?:)?\/\/[a-z0-9.-]+/i.test(t);
  const strays=callers.filter(f=>!f.startsWith("js/data/")
                                 &&absolute(strip(readFileSync(f,"utf8"))));
  ok("no request outside js/data/ leaves this origin, which is what the privacy claim rests on",
     strays.length===0,strays.join(", ")+" - an absolute URL here is outside the layer the page describes");
  /* The hosts are in js/data/ but NOT in the file that calls fetch: every
     request goes through cachedJson() in js/data/cache.js, which holds no URL
     of its own. So the primitive is located by caller (above) and the hosts
     by layer (here) - two different questions that the first version of this
     guard answered with one scan, and got an empty list for its trouble. */
  const dataFiles=jsFiles.filter(f=>f.startsWith("js/data/"));
  ok("the request layer was found",dataFiles.length>2,dataFiles.join(", "));
  ok("...and the fetch itself lives in it",
     callers.every(f=>f.startsWith("js/data/")||!absolute(strip(readFileSync(f,"utf8"))))
       &&callers.some(f=>f.startsWith("js/data/")),callers.join(", "));
  const dataHosts=[...new Set(dataFiles
    .flatMap(f=>[...strip(readFileSync(f,"utf8"))
      .matchAll(/https:\/\/([a-z0-9.-]+)/g)].map(m=>m[1])))].sort();
  ok("the request layer contacts exactly the two hosts the page names",
     dataHosts.join()==="api.genome.ucsc.edu,rest.uniprot.org",dataHosts);

  /* And every sentence that ENUMERATES the sources names both of them. Three
     places still said "UCSC Genome Browser" alone after the donations page
     was corrected: the footer line on every screen, the credit, and the
     sources list on the Method page. */
  const faces=[];
  for(const f of ["js/core/i18n.js","js/core/tips.js"])
    for(const m of strip(readFileSync(f,"utf8")).matchAll(/(["`])((?:[^\\\n]|\\.){10,}?)\1/g))
      faces.push([f,m[2]]);
  for(const m of readFileSync("index.html","utf8")
      .replace(/<!--[\s\S]*?-->/g,"").replace(/<script[\s\S]*?<\/script>/g,"")
      .matchAll(/>([^<>]{10,})</g)) faces.push(["index.html",m[1]]);
  ok("the user-facing text was found for the source check",faces.length>400,faces.length);
  const LISTS=/Donn\u00e9es g\u00e9nomiques|Genomic data|Cr\u00e9dit|Credit|Mod\u00e8les de transcrits|Transcript models/;
  const lists=faces.filter(([,t])=>LISTS.test(t)&&/UCSC/.test(t));
  ok("...and some of it enumerates where the data comes from",lists.length>=3,lists.length);
  const halfTruth=lists.filter(([,t])=>!/UniProt/i.test(t))
                       .map(([f,t])=>f+": "+t.replace(/\s+/g," ").slice(0,70));
  ok("...every one of those naming UCSC names UniProt too",
     halfTruth.length===0,halfTruth.join("  ||  "));
  /* d-p1 is a Method-style id: the French lives in index.html as static
     markup, the English in METHOD_EN. Neither is in the T dictionary. */
  { const html=readFileSync("index.html","utf8");
    const tips=readFileSync("js/core/tips.js","utf8");
    const frTxt=(html.match(/id="d-p1"[^>]*>([\s\S]*?)<\/p>/)||[])[1]||"";
    const enTxt=(tips.match(/"d-p1":"((?:[^"\\]|\\.)*)"/)||[])[1]||"";
    for(const [lang,txt] of [["fr",frTxt],["en",enTxt]]){
      ok(`...and the donations page says so in ${lang}`,
         /UCSC/.test(txt)&&/UniProt/i.test(txt),txt.slice(0,200)||"(not found)");
    } }

  /* An empty string does not validate against the CFF 1.2.0 schema: the
     pattern rejects it and GitHub refuses the WHOLE file, so the button the
     file exists for never appears. Absent is valid; blank is not. */
  const cff=readFileSync("CITATION.cff","utf8");
  const blank=[...cff.matchAll(/^\s*([\w-]+):\s*""\s*$/gm)].map(m=>m[1]);
  ok("CITATION.cff has no field left blank",blank.length===0,
     blank.join(", ")+" - absent validates, empty does not");
}

G("The licence is one answer, given the same way everywhere");
/* Three places say what a reader may do with this code - LICENSE, the
   package metadata, and the footer - and a project that disagrees with itself
   about its own terms has no terms. NOTICE is held to the rule the credit
   line already follows: a name in it is a claim about the repository, so
   every file it points at must exist. */
{
  const lic=readFileSync("LICENSE","utf8");
  const notice=readFileSync("NOTICE","utf8");
  const fore=readFileSync("LICENSE-FORECasT.txt","utf8");
  const pkg=JSON.parse(readFileSync("package.json","utf8"));
  ok("LICENSE is the Apache License, Version 2.0, not a summary of it",
     /^\s*Apache License\s*$/m.test(lic)
     &&/Version 2\.0, January 2004/.test(lic)
     &&/3\. Grant of Patent License/.test(lic)
     &&/END OF TERMS AND CONDITIONS/.test(lic),lic.length);
  /* The patent grant is the reason Apache-2.0 was chosen over MIT, and it is
     the one clause a well-meaning edit might shorten away. */
  /* The file is hard-wrapped, so every clause test runs on whitespace-
     collapsed text; matching the raw file would silently pass on any clause
     that happens to span a line break. */
  const flat=lic.replace(/\s+/g," ");
  ok("...including the patent-litigation termination clause, which is the point of choosing it",
     /patent licenses granted to You under this License for that Work shall terminate as of the date such litigation is filed/.test(flat));
  ok("the package metadata names the same licence as the file",
     pkg.license==="Apache-2.0",pkg.license);
  ok("the FORECasT port keeps its own MIT licence, unmodified",
     /Copyright 2018 Felicity Allen/.test(fore)
     &&/without restriction/.test(fore)
     &&/MIT/.test(notice),fore.length);
  /* Apache-2.0 section 4(d) requires NOTICE to be carried with the work, so
     what it says has to be true of the work it travels with. */
  const named=[...notice.matchAll(/\b((?:js|data|css|tools)\/[A-Za-z0-9._\/-]+)/g)].map(m=>m[1]);
  const missing=named.filter(f=>!existsSync(f));
  ok(`NOTICE names ${named.length} files in this repository, and every one exists`,
     named.length>=3&&missing.length===0,missing);
  ok("...and every bundled third-party file it claims is really a FORECasT port",
     named.filter(f=>/forecast/i.test(f)).length>=3
     &&named.filter(f=>/forecast/i.test(f)).every(f=>/forecast/i.test(readFileSync(f,"utf8").slice(0,400))||f.endsWith(".json")),
     named.filter(f=>/forecast/i.test(f)));
  /* The page is served as source, so the first file a browser fetches should
     carry the terms rather than leaving them only in a file nobody opens. */
  ok("the entry point carries the licence header",
     /Apache License/.test(readFileSync("js/app.js","utf8").slice(0,700)));
  ok("the README states the licence, and the same one",
     /Apache License, Version 2\.0/.test(readFileSync("README.md","utf8")));
}

G("step 4's description says why it exists, not what to do");
/* The instructions for this step are BUILT, in js/ui/render.js, and they
 * differ: with a usable deep link the first one reads "nothing to copy or
 * choose", and without one it is three steps beginning "copy the sequence".
 * The panel's description is static, and it still said "paste the sequence
 * into CRISPOR" long after the deep link landed - so the site told the reader
 * to paste a sequence directly above a line telling them there was nothing to
 * copy. A description that repeats an instruction is a second copy of it, and
 * the two drift the day the instruction becomes conditional.
 * The rule: the description carries the reason, and gives no copy-or-paste
 * instruction in either language. */
{
  const {T:T4}=await import("../js/core/i18n.js");
  for(const lang of ["fr","en"]){
    const t=T4[lang].t4p;
    ok(`the step 4 description gives no paste instruction (${lang})`,
       !/\bCollez\b|\bPaste\b|\bcoller\b/i.test(t),t);
    ok(`...and still says why the step leaves the browser (${lang})`,
       /(g\u00e9nome entier|whole genome)/.test(t)&&/(navigateur|browser)/.test(t),t);
    ok(`...and names where it goes (${lang})`,/CRISPOR/.test(t),t);
    /* A user asked whether the two CRISPOR passes are the same search. Step 4
       is the REGION pass: it must say it submits the whole exon window in one
       go, and why - one score per candidate, not just one guide. */
    ok(`...and says it submits the whole exon window for every candidate (${lang})`,
       /(fen\u00eatre exonique|exon window)/.test(t)
       &&/(chaque candidat|every candidate)/.test(t),t);
  }
}

G("the guide-check block says its CRISPOR search is step 4's, one guide at a time, in both contexts");
/* A user asked why the site sends them to CRISPOR twice and whether it is the
 * same off-target search. It is; the interface never said so. The guide-check
 * block (step 6 and the standalone tab are ONE rendered block) now says it is
 * the same measurement as the Design off-target step, a single protospacer at
 * a time. The rule, not the instance: the relationship holds whether or not a
 * step-4 Guides file is in hand, and neither context claims the other's state -
 * with a file it offers reuse, without one it names no step 4 but still states
 * the coverage refusal, worded like the drop handler's own message. */
{
  const {crisporSamePass}=await import("../js/tabs/guide.js");
  for(const fr of [true,false]){
    const L=fr?"fr":"en";
    const withS4=crisporSamePass(fr,true), without=crisporSamePass(fr,false);
    /* Reworded for a lay reader: "measurement" became "recherche/search",
       "protospacer" became "guide", "interval overlaps" became "covers". The
       RULES below are unchanged - what is said, not how it is spelled. */
    const same=fr?/m\u00eame recherche/:/same search/;
    const oneAtATime=fr?/un guide \u00e0 la fois/:/one guide at a time/;
    const step4=fr?/\u00e9tape 4/:/step 4/;
    const covers=fr?/couvre ce guide/:/covers this guide/;
    const refuses=fr?/ne couvre pas ce guide|refus/:/does not cover this guide|refused/;
    ok(`the relationship to the Design off-target step is stated either way (${L})`,
       same.test(withS4)&&same.test(without)&&oneAtATime.test(withS4)&&oneAtATime.test(without),
       withS4+" || "+without);
    ok(`...with a step-4 file it offers reuse when the interval covers the guide (${L})`,
       step4.test(withS4)&&covers.test(withS4),withS4);
    ok(`...without one it claims no step 4, yet still states the refusal (${L})`,
       !step4.test(without)&&refuses.test(without),without);
  }
  const g=readFileSync("js/tabs/guide.js","utf8");
  ok("the reuse offer is gated on the step-4 Guides file actually being in hand",
     /crisporSamePass\(fr,!!S\.fileGuides\)/.test(g));
  /* The coverage wording is the drop handler's own, so the explanation and the
     error a reader then meets use the same verb in each language. */
  ok("the coverage wording matches the drop handler's own mismatch message",
     /ne recouvre pas ce guide/.test(g)&&/does not overlap this guide/.test(g));
}

G("The CRISPOR step waits to be told, and says what it was given");
/* Three things that used to be implicit. The candidate table printed every
   guide, pushing the CRISPOR step off a long exon's screen. Dropping a file
   computed a ranking immediately - so the FIRST ranking shown was the one
   without the off-target counts, silently replaced moments later by a
   different one. And the only trace of which file you had dropped was a
   status line the next message overwrote. */
{
  const r=readFileSync("js/ui/render.js","utf8"), c=readFileSync("js/io/crispor.js","utf8");

  ok("the candidate table shows a few rows, not all of them",
     /GUIDE_PREVIEW\s*=\s*5/.test(r)&&/slice\(0,GUIDE_PREVIEW\)/.test(r));
  ok("...with a control to see the rest",/id="guideMore"/.test(r));
  ok("...and the cap is on display only, never on what is scanned",
     !/S\.guides=\s*S\.guides\.slice/.test(r)&&!/slice\(0,\s*5\)/.test(readFileSync("js/flow.js","utf8")));

  ok("loading the Guides file no longer ranks on its own",
     !/parseCrispor\(txt\)/.test(c));
  ok("...nor does loading the off-targets file",
     !/if\(S\.guidesRaw\)\{\s*parseCrispor/.test(c));
  ok("...so the button is the only thing that computes",
     /\$\("goParse"\)\.onclick/.test(r)&&/crispor:parse/.test(r));

  ok("both uploads have somewhere to show their file name",
     /nameId:"guidesFileName"/.test(r)&&/nameId:"otFileName"/.test(r));
  /* One drop zone, built in one place. The two tabs offered the same errand
     with two different faces, and only the Design one accepted a dragged file
     - the guide-check tab had bare inputs, which do not look droppable, so
     nobody tried. Both now call ui/dropzone.js, and neither types the accept
     list: they had already drifted into two spellings of the same five
     extensions, which is how a sixth gets added to one and not the other. */
  {
    const dz=readFileSync("js/ui/dropzone.js","utf8");
    const gg=readFileSync("js/tabs/guide.js","utf8");
    for(const [name,src] of [["the Design tab",r],["the guide-check tab",gg]]){
      /* EVERY zone, not exactly two. Pinning the count made a correct third
         drop zone fail three assertions at once; the property is that no zone
         is hand-written beside the shared ones. */
      const built=(src.match(/dropZone\(\{/g)||[]).length;
      const handWritten=(src.match(/<label class="drop"/g)||[]).length;
      ok(`${name} builds its zones from the shared module`,
         /from "\.\.?\/?(?:\.\.\/)?ui\/dropzone\.js"|from "\.\/dropzone\.js"/.test(src)
         &&built>=2&&handWritten===0,{built,handWritten});
      ok(`${name} does not type the accept list`,
         !/accept="\.tsv/.test(src)&&!/accept=\\?"\.[a-z]/.test(src),null);
      ok(`${name} accepts a dragged file, not only a clicked one`,
         (src.match(/wireDrop\(/g)||[]).length>=built,
         {wired:(src.match(/wireDrop\(/g)||[]).length,built});
    }
    ok("the shared zone names its accept list once",
       (dz.match(/export const ACCEPT=/g)||[]).length===1&&/accept="\$\{ACCEPT\}"/.test(dz));
  }
  /* Both guide sheets of the project workbook, not only the fallback one.
     The spacer length was interpolated into the "Guides candidats" header -
     reached only when there is no ranked list - while gHead, which feeds
     "Guides classés" and "Guides écartés", still said 20 nt over 21- and
     23-nt sequences. */
  {
    const pj=readFileSync("js/io/project.js","utf8");
    const readLen=pj.match(/Spacer \$\{(?:nz|NUC\([^)]*\))\.spacer\}/g)||[];
    ok("every project-workbook guide header reads the spacer length from the nuclease",
       !/Spacer \d+ nt/.test(pj)&&readLen.length===2,
       {typed:(pj.match(/Spacer \d+ nt/g)||[]),read:readLen.length});
    ok("...and the record it reads them from is the nuclease record",
       /const nz=NUC\(/.test(pj),(pj.match(/const nz=[^;]*/)||["absent"])[0]);
  }
  ok("...the loaders record it",/S\.fileGuides=file\.name/.test(c)&&/S\.fileOfft=file\.name/.test(c));
  ok("...and it is redrawn from state, so a language switch keeps it",
     /nm\("guidesFileName",S\.fileGuides\)/.test(r));
  /* This used to be a three-way disjunction of which TWO branches could never
     be true: T.fr[k] is undefined (these live at T.fr.f[k], and they are
     FUNCTIONS, not strings), and /\b${k}\b/ was a regex LITERAL, so ${k} was
     never interpolated and the pattern could not match "". Only the third
     branch - counting "fileReady:" in the i18n source - ever ran, so the
     assertion never consulted the dictionary it claimed to check.
     Now it calls the real entries and compares what comes back. */
  for(const k of ["fileReady","offtReady"]){
    const fn={fr:T.fr.f&&T.fr.f[k], en:T.en.f&&T.en.f[k]};
    ok(`"${k}" exists in both dictionaries`,
       typeof fn.fr==="function"&&typeof fn.en==="function",
       JSON.stringify({fr:typeof fn.fr,en:typeof fn.en}));
    const out={fr:String(fn.fr("demo.tsv")), en:String(fn.en("demo.tsv"))};
    ok(`"${k}" says something in both languages`,
       out.fr.trim().length>3&&out.en.trim().length>3,JSON.stringify(out));
    ok(`"${k}" is really translated, not the same string twice`,
       out.fr!==out.en,JSON.stringify(out));
    ok(`"${k}" uses the file name it is given`,
       out.fr.includes("demo.tsv")&&out.en.includes("demo.tsv"),JSON.stringify(out));
  }
}

G("Step 4 refuses our own export, because its name invited the mistake");
/* Reported with HMMR_guides_hg38.xlsx loaded and the ranking answering "no
   column recognised". That file was crispr-design's OWN export: app.js named
   it <GENE>_guides_<genome>.xlsx while the drop zone asks for "the Guides
   file" from CRISPOR, so the two sat side by side in the Downloads folder
   under near-identical names. The export is renamed, and the old ones already
   on disk are recognised by content.
   The detector is checked against the header io/export.js actually writes,
   pulled out of the source here: renaming a column must break this test
   rather than silently stop the file being recognised months later. */
{
  const ex=readFileSync("js/io/export.js","utf8"), ap=readFileSync("js/app.js","utf8");
  /* The header is now BUILT, not scraped. Reading it out of the source could
     only see double-quoted cells, so the moment the spacer column became a
     template - which it had to, since the length belongs to the nuclease - that
     cell vanished from the fixture and the detector stopped matching its own
     export. Calling tableRows() keeps the original intent, that renaming a
     column must break this test rather than silently stop the file being
     recognised months later, and it exercises every spacer length. */
  const {tableRows}=await import("../js/io/export.js");
  const {S:ST2}=await import("../js/core/state.js");
  const keep={cfg:ST2.cfg,lang:ST2.lang,final:ST2.final,exon:ST2.exon,loc:ST2.loc,tx:ST2.tx};
  const hdrFor=(nuc,lang)=>{
    ST2.cfg={nuc,gene:"X",species:"hg38",deliv:"rnp",n:3};
    ST2.final=[]; ST2.exon={n:1,len:100,cl:99,pos:.5}; ST2.loc={chrom:"chr1"}; ST2.tx=[];
    ST2.lang=lang; return tableRows()[0];
  };
  ok("both export headers are built, in both languages",
     hdrFor("wt","fr").length>10&&hdrFor("wt","en").length>10);
  [["fr","French"],["en","English"]].forEach(([lang,name])=>{
    const cells=hdrFor("wt",lang).join("\t");
    ok(`the ${name} export header is recognised as ours`,ownExport(cells),cells.slice(0,80));
  });
  /* And the spacer length really follows the nuclease, which is the number that
     was hardcoded at 20 on four of the seven. */
  [["wt",20],["sa",21],["cas12a",23]].forEach(([nuc,len])=>{
    const cell=hdrFor(nuc,"fr").find(c=>/Spacer/.test(c));
    ok(`the ${nuc} header states its own ${len} nt spacer`,
       cell===`Spacer ${len} nt À COMMANDER`,cell);
    ok(`...and the detector still recognises it`,
       ownExport(hdrFor(nuc,"fr").join("\t")));
  });
  /* The PAM motif beside it did NOT follow the nuclease: the column was
     headed "PAM NGG" on all seven, which names the wrong motif on six of
     them, and on Cas12a puts it on the wrong side of the spacer as well. */
  [["wt","NGG","3'"],["sa","NNGRRT","3'"],["cas12a","TTTV","5'"]].forEach(([nuc,pam,side])=>{
    const cell=hdrFor(nuc,"en").find(c=>/^PAM /.test(c));
    ok(`the ${nuc} header states its own ${pam} PAM, on the right side`,
       cell===`PAM ${pam} ${side} of the spacer — DO NOT ORDER`,String(cell));
  });
  Object.assign(ST2,keep);
  /* The provenance stamp, whatever the header says. The address is passed
     in rather than written into js/bio/: the escaped dot in the old regex
     made that copy invisible to the "written once" scan, so the day the
     domain changed this guard would have failed silently. */
  {
    const {SITE}=await import("../js/core/site.js");
    ok("so is the provenance stamp, whatever the header says",
       ownExport("anything at all\nCRISPOR + "+SITE));
    const bio=readFileSync("js/bio/crispor-rows.js","utf8");
    ok("...and the address is not written into the bio layer, which cannot import it",
       !/crispr-design/.test(bio),(bio.match(/crispr-design[^\s"']*/g)||[]).join(", "));
    ok("...it is handed in by the io layer, which can",
       /ownExportRaw\(t,SITE\)/.test(readFileSync("js/io/crispor.js","utf8")));
  }
  /* The expensive half of a detector is what it must NOT catch. */
  ok("a real CRISPOR Guides header is not mistaken for ours",
     !ownExport("guideId\ttargetSeq\tmitSpecScore\tcfdSpecScore\tofftargetCount\tDoench '16 Score\tOut-of-Frame"));
  ok("...nor is a CRISPOR off-targets header",
     !ownExport("guideId\tguideSeq\tofftargetSeq\tmismatchCount\tlocusDesc"));
  ok("...nor an empty box",!ownExport("")&&!ownExport(null));

  ok("the export no longer shares CRISPOR's file name",!/_guides_\$\{S\.cfg\.species\}/.test(ap),
     (ap.match(/XLSX\.writeFile\(wb,[^)]*\)/)||["(absent)"])[0]);
  ok("...and says what it is instead",/_crispr-design_\$\{S\.cfg\.species\}/.test(ap));
  ok("the refusal is translated both ways",
     (readFileSync("js/core/i18n.js","utf8").match(/ownExport:/g)||[]).length===2);
  ok("...and both halves name the file that was refused",
     /ownExport:n=>/.test(readFileSync("js/core/i18n.js","utf8")));
}

G("The tier tooltip quotes a measurement, and the measurement is reproducible");
/* The tooltip tells the reader how often the ranking flips. Those percentages
   came from tools/sensitivity.mjs, which drew from an unseeded generator: two
   runs of the SAME code gave 6.8 % and 6.4 % for the 2-4 point bin, on either
   side of the "more than one in fifteen" the sentence claimed. The harness is
   seeded now, and the sentence is checked against it here rather than copied
   by hand, so the two cannot drift apart again. */
{
  const bins=pairFlips(), again=pairFlips();
  ok("the sensitivity harness is reproducible",
     JSON.stringify(bins)===JSON.stringify(again));
  const at=(lo,hi)=>bins.find(b=>b.lo===lo&&b.hi===hi);
  const sweep=weightSweep(0.25);
  const meas=[Math.round(at(1,2).pct),Math.round(at(2,4).pct),Math.round(at(4,6).pct),
              Math.round(sweep.oneChanged),Math.round(sweep.setChanged)];
  const r=readFileSync("js/ui/render.js","utf8");
  const cut=t=>{const i=r.indexOf(t); return i<0?"":r.slice(i,i+700);};
  const pct=t=>[...cut(t).matchAll(/(\d+)\u00a0%/g)].map(m=>+m[1]);
  for(const [lang,marker] of [["French","graine fixe"],["English","fixed seed"]]){
    const got=pct(marker);
    ok(`the ${lang} tooltip quotes five percentages`,got.length===5,JSON.stringify(got));
    ok(`...and every one matches the harness`,JSON.stringify(got)===JSON.stringify(meas),
       `tooltip ${JSON.stringify(got)} vs measured ${JSON.stringify(meas)}`);
  }
  ok("...and nothing flips beyond eight points, as the tooltip says",
     bins.filter(b=>b.lo>=8).every(b=>b.pct===0),
     JSON.stringify(bins.filter(b=>b.lo>=8).map(b=>b.pct)));
  /* The claim the tooltip rests on: the SET the user acts on does not move. */
  ok("...and the kept set really does not move at this jitter",sweep.setChanged===0,sweep.setChanged);
}

G("Export asks what to export, and both routes write the same project");
/* Two buttons meant two different things: the one under a tab wrote that tab,
   the one in the header wrote the whole session, and nothing on screen said
   the second existed. The download now asks. The structural half is checked
   here - the behaviour is driven in a browser by tools/e2e-export.mjs. */
{
  const prj=readFileSync("js/io/project.js","utf8"), ap=readFileSync("js/app.js","utf8");
  const sc=readFileSync("js/io/scope.js","utf8"), qp=readFileSync("js/tabs/qpcr.js","utf8");
  ok("the project's sheets can be listed without writing a file",
     /export function projectSheets\(/.test(prj));
  ok("...and the writer consumes that list rather than building its own",
     /let sheets=projectSheets\(\)/.test(prj)
     &&(prj.match(/book_append_sheet/g)||[]).length===1);
  ok("...so the question and the workbook can never disagree",
     /projectSheets/.test(sc));
  /* THREE buttons raise it, and the third was missed: the RT-qPCR tab writes
     its own workbook - only the ticked pairs - so it never touched the shared
     data-xl path and offered no choice at all. The question lives in one module
     and every route is pinned here. */
  ok("every download goes through the question",
     /askScope\(b,\(\)=>writeOneSheet\(b,sh\)\)/.test(ap)
     &&/askScope\(e\.currentTarget,writeDesignSheet\)/.test(ap)
     &&/askScope\(btn,\(\)=>writePairs\(idx\)\)/.test(qp));
  ok("...and it is defined once, not copied into each caller",
     /export function askScope\(/.test(sc)
     &&!/function askScope\(/.test(ap)&&!/function askScope\(/.test(qp));
  /* A question with one possible answer is noise: a session holding a single
     table must still download it in one click, as it always did. */
  ok("...but it is skipped when there is nothing else to include",
     /if\(sheets\.length<2&&!todo\.length\)\{ writeOne\(\); return; \}/.test(sc));
  /* An analysis the session has not run is not a sheet yet, so it cannot be a
     tick in the list - it is offered as one more line that runs it first. */
  ok("...and an analysis not yet run is offered, unticked",
     /class="xlrun"/.test(sc)&&!/class="xlrun"[^>]*checked/.test(sc));
  /* This asked whether the string "find(x=>x.finalRank===1)" appears in
     js/io/scope.js. It still does - inside the check for whether ANY guide
     exists - so the assertion went on passing after the guide became a choice,
     while no longer testing anything about which guide is used. The real
     property is a value on the page: tools/e2e-crispor.mjs reads the picker's
     selected option and compares it with the top-ranked spacer. What belongs
     here is the weaker structural fact that the choice is offered at all. */
  ok("...from a guide the reader can choose",
     /id="xlFrom"/.test(sc)&&/function candidates\(/.test(sc));
  /* Pinned the exact signature `setPreparer(async kinds=>`, so adding the
     chosen guide as a second argument failed it on a correct change - the
     third time this file has pinned a spelling instead of a property. The
     property: scope.js hands the work to a preparer app.js registers, and
     never reaches into the tabs itself. */
  ok("...through app.js, so io never calls into the tabs",
     /setPreparer/.test(sc)&&/setPreparer\(\s*async/.test(ap)
     &&/preparer\(toRun/.test(sc)&&!/designPrimers|designQpcr/.test(sc));
  ok("...and what it adds is read from the project, not from a list of names",
     /projectSheets\(\)\.map\(x=>x\.name\)\.filter/.test(sc));
  ok("...and the reader is put back on the tab they came from",
     /back\.click\(\)/.test(ap));
  ok("the three answers exist, and only those three",
     ["sel","one","cancel"].every(k=>sc.includes(`data-xlpick="${k}"`))
     &&(sc.match(/data-xlpick="/g)||[]).length===3);
  /* The ticks ARE the options: one per sheet the session holds, all on by
     default, and only the ticked ones reach the workbook. */
  /* Not every sheet starts ticked any more: the rejected guides are kept in the
     workbook but are not what it is for, so they are offered unticked. The
     knowledge sits with the sheet in io/project.js, not in the panel. */
  /* Asserted on the sheets projectSheets() actually returns, not on call
     spellings in its source. The two old assertions matched an add(...) call
     shape and a filter(g=>g.finalRank).map(gRow) spelling, so hoisting the
     filter into a variable or reflowing the add() broke them with the
     workbook unchanged. Sheets are found here by their off flag and their row
     content, never by a name typed out with accents. */
  {
    const {projectSheets:PS}=await import("../js/io/project.js");
    const sheets=PS();
    const guideSheets=sheets.filter(x=>/[Gg]uides/.test(x.name));
    ok("both guide sheets are in the workbook",guideSheets.length===2,
       sheets.map(x=>x.name).join(", "));
    const dropped=guideSheets.filter(x=>x.off===true);
    const ranked=guideSheets.filter(x=>x.off===false);
    ok("...a sheet can be offered unticked, and exactly one guide sheet is",
       dropped.length===1&&ranked.length===1,
       JSON.stringify(guideSheets.map(x=>({n:x.name,off:x.off}))));
    /* Content, not call shape: column 0 is the rank. Every data row of the
       ranked sheet must carry one, and no row of the rejected sheet may. */
    /* The header row is found, not assumed to be row 0: these sheets now
       carry a lead block naming the gene, the assembly and the exon, because
       any of them can leave the workbook without the Summary. */
    const col0=sh=>{
      const a=sh.aoa||[], h=a.findIndex(r=>Array.isArray(r)&&r.indexOf("CFD")>=0);
      return h<0?[]:a.slice(h+1).map(r=>r[0]);
    };
    ok("...and the ranked sheet carries only ranked guides",
       ranked.length===1&&col0(ranked[0]).length>0
       &&col0(ranked[0]).every(v=>typeof v==="number"&&v>=1),
       JSON.stringify(ranked.length?col0(ranked[0]):null));
    ok("...while the rejected sheet carries only unranked ones",
       dropped.length===1&&col0(dropped[0]).length>0
       &&col0(dropped[0]).every(v=>v===""||v==null),
       JSON.stringify(dropped.length?col0(dropped[0]):null));
    ok("...and the ticks read each sheet's own answer, not a list of names",
       /\$\{x\.off\?"":" checked"\}/.test(sc),"scope.js reads x.off");
  }
     /filter\(g=>g\.finalRank\)\.map\(gRow\)/.test(prj)
  ok("...from one row builder, so the two sheets cannot drift apart",
     (prj.match(/const gRow=/g)||[]).length===1&&(prj.match(/const gHead=/g)||[]).length===1);
  /* Three source regexes here claimed "both primer sheets name the guide they
     validate, on the first line". They pinned call spellings, and the label was
     WRONG besides: there are TWO sheets called "Primers Sanger", built by two
     different functions, and only the project one puts the guide on row 0.
     Both paths are now asserted on the written workbook, per path, in
     tools/e2e-export.mjs - which is where S.primers actually exists. */
  /* Content, not source text: seed the exon list, ask for the sheets, and read
     the first column of the row for the targeted exon. */
  {
    const {projectSheets:PS}=await import("../js/io/project.js");
    const {S:SE}=await import("../js/core/state.js");
    const keep={exons:SE.exons,exon:SE.exon,reco:SE.reco};
    SE.exons=[{n:1,nTx:2,nTot:3,len:120,cl:120,pos:.1,mod3:true,nmdRisk:false,dom:[],score:.4},
              {n:2,nTx:3,nTot:3,len:300,cl:300,pos:.4,mod3:true,nmdRisk:false,dom:[],score:.9},
              {n:3,nTx:1,nTot:3,len:90,cl:90,pos:.9,mod3:false,nmdRisk:true,dom:[],score:0}];
    SE.exon={n:2}; SE.reco=3;
    const ex=PS().find(x=>/^Exons$/.test(x.name));
    ok("the exon sheet is in the workbook",!!ex,PS().map(x=>x.name).join(", "));
    const mark=n=>{ const r=((ex&&ex.aoa)||[]).slice(1).find(r=>r[1]===n);
                    return r?String(r[0]):"(none)"; };
    ok("...and it says which exon the guides came from",
       !!ex&&/guides/.test(mark(2)),mark(2));
    ok("...and marks the recommended one differently",
       !!ex&&/recommand|recommend/.test(mark(3))&&mark(3)!==mark(2),
       JSON.stringify({targeted:mark(2),reco:mark(3),other:mark(1)}));
    ok("...and leaves the other exons unmarked",!!ex&&mark(1)==="",JSON.stringify(mark(1)));
    SE.exons=keep.exons; SE.exon=keep.exon; SE.reco=keep.reco;
  }
  ok("...one tick per sheet, ticked unless the sheet says otherwise",
     /class="xlsheet"/.test(sc)&&/sheets\.map\(/.test(sc));
  ok("...and only the ticked sheets are written",
     /filter\(c=>c\.checked\)/.test(sc)&&/exportProject\(picked/.test(sc)
     &&/if\(Array\.isArray\(pick\)\) sheets=sheets\.filter/.test(prj));
  /* An ABSENT selection means everything; an EMPTY one is the reader having
     unticked every line, which is a different request. The guard used to be
     `pick && pick.length`, so unticking everything and clicking Download
     wrote the whole workbook - sheets offered unticked included. Found by an
     outside review. The behaviour is driven in tools/e2e-export.mjs, where a
     DOM and a real XLSX exist; what is asserted here is that the two states
     are told apart at all, and that the old guard has not come back. */
  ok("...and an empty selection is told apart from an absent one",
     /if\(Array\.isArray\(pick\)\)/.test(prj)
     &&!/if\(pick&&pick\.length\)/.test(prj),
     (prj.match(/if\(pick[^)]*\)/g)||[]).join(" // "));
  ok("...and the reader is told why nothing came out, in both languages",
     /Aucune feuille coch/.test(prj)&&/No sheet ticked/.test(prj));
  ok("...and the question is written in both languages",
     /Que voulez-vous exporter/.test(sc)&&/What do you want to export/.test(sc));
  /* Being asked what to export and then told you ticked nothing is the wrong
     order, so the empty check has to come first in the qPCR handler. */
  ok("...and RT-qPCR checks the selection before asking",
     qp.indexOf("Cochez au moins une paire")<qp.indexOf("askScope(btn"));
}

G("A coordinate in a workbook is a coordinate, not an index");
/* The Sanger sheet names the chromosome, then gives "Coupure (1-based)" two
   rows below it - the same label the Design sheet uses for a real genomic
   position. It exported P.cut, which is an index inside the fetched window,
   so the number was short by winA = locus start - SANGER_PAD. On SCNN1A that
   is 3 447 written where 6 363 447 belongs: not a rounding error, a different
   kind of number under a label that promised a coordinate. The screen had
   always printed winA+cut+1; nothing compared the two, which is why this sat
   unnoticed through every previous pass. */
{
  const {sheetFor}=await import("../js/io/export.js");
  const {S:SE}=await import("../js/core/state.js");
  const keep=SE.primers;
  const WIN=6360000, CUT=3447;
  SE.primers={gene:"SCNN1A",species:"hg38",chrom:"chr12",winA:WIN,cut:CUT,plus:true,
    spacer:"CTGGAAGATCGGCTTCCAGC",pol:"q5",sep:40,independent:true,
    site:{len:20,pam:"TGG",side:3,fromPam:3,stagger:false,
          nucs:["wt"],labels:["SpCas9 WT"]},
    picked:[{amp:600,toCut:200,F:{seq:"ACGTACGTACGTACGTACGT",tm:60,gc:50},
                                R:{seq:"TGCATGCATGCATGCATGCA",tm:60,gc:50}}]};
  const sh=sheetFor("primers");
  const row=(sh&&sh.aoa||[]).find(r=>/^(Coupure|Cut) \(1-based\)$/.test(String(r[0])));
  ok("the Sanger sheet carries a cut row",!!row,row);
  ok("...and it is the genomic coordinate the screen shows, not the window index",
     !!row&&row[1]===WIN+CUT+1,{sheet:row&&row[1],screen:WIN+CUT+1,index:CUT+1});
  ok("...and the inferred nuclease travels with it",
     (sh&&sh.aoa||[]).some(r=>/Nucl|nuclease/i.test(String(r[0]))&&/20 nt/.test(String(r[1]))),
     (sh&&sh.aoa||[]).filter(r=>/Nucl|nuclease/i.test(String(r[0]))).map(r=>r.join("=")));
  /* The class, not the one instance. A sheet that names a chromosome and
     then gives a position has promised a coordinate; a window-local index
     passed there is small, and small is the signature.

     Written once without being mutation-checked, this guard caught NEITHER
     planted defect: S.primers had already been restored above, so the Sanger
     sheet came back null and was skipped, and the label regex was anchored on
     "Coupure", which never matches the guide sheet's "Site de coupure". A
     guard that passes under the bug it names is worse than no guard, because
     it is read as cover. Two rules now, each mutation-checked below:
       A - any cell written as chrX:N, wherever it appears;
       B - in a sheet that names a chromosome, any ROW whose label begins with
           Coupure/Cut and whose value is a bare number. Column headers never
           reach rule B: their row's first cell is "Paire"/"Pair", so
           "Coupure depuis F (pb)", which is legitimately small, is untouched. */
  const keepRev=SE.rev;
  SE.rev={gene:"SCNN1A",species:"hg38",spacer:"CTGGAAGATCGGCTTCCAGC",chrom:"chr12",
    gStart:6363444,gEnd:6363463,cut:6363446,nuc:"wt",nucLabel:"SpCas9 WT",deliv:"rnp",
    annot:"gencode",hits:1,strand:"-",sense:"antisens",pam:"TGG",validPam:true,pamSpec:"NGG",
    exon:3,exonTx:"19/20",cdsPct:27,nmd:false,gc:60,tRun:2};
  const MIN=100000, bad=[], seen=[];
  for(const kind of ["primers","guide"]){
    const sheet=sheetFor(kind);
    if(!sheet){ bad.push(kind+": no sheet built, the fixture did not take"); continue; }
    const aoa=sheet.aoa||[];
    const named=aoa.some(r=>/^(Chrom|Chromosome)$/i.test(String(r[0])))
             || aoa.some(r=>r.some(c=>/^chr[\w]+:/.test(String(c))));
    for(const r of aoa){
      for(const c of r){
        const m=/^chr[\w]+:([\d,]+)/.exec(String(c));          // rule A
        if(m){ seen.push(kind+":A"); if(Number(m[1].replace(/,/g,""))<MIN) bad.push(`${kind} A: ${c}`); }
      }
      if(!named) continue;                                        // rule B
      if(!/^(Coupure|Cut)\b/i.test(String(r[0]))) continue;
      const n=Number(String(r[1]).replace(/[ ,]/g,""));
      if(!isFinite(n)||n<=0) continue;
      seen.push(kind+":B");
      if(n<MIN) bad.push(`${kind} B: ${r[0]} = ${r[1]}`);
    }
  }
  /* Both rules must actually have fired on something, or "no offender" only
     means "nothing was looked at" - which is exactly how the first version
     passed. */
  ok("the coordinate guard inspected both sheets, by both rules — "+[...new Set(seen)].sort().join(" "),
     ["primers:B","guide:A"].every(k=>seen.includes(k)),seen);
  ok("no sheet that names a chromosome gives a position small enough to be a window index",
     bad.length===0,bad);
  SE.rev=keepRev;
  SE.primers=keep;
}

G("Every workbook sets its column widths, from the longest cell");
/* Measured on a real HMMR project file opened with openpyxl: not one of its
   twelve sheets carried a width, so Excel fell back to 8.43 characters and cut
   the spacer column - 20 to 27 characters - in half. The per-tab exports did
   set widths; the project workbook never did, because it was the one writer
   that had no such line. There is one rule now, and every writer calls it. */
{
  const aoa=[["Rang","Spacer 20 nt","PAM"],
             [1,"TGAAGCTGCAGCTGAGGGAA","AGG"],
             [2,"AGACTCTTCGAGACTCCTTT","GGG"]];
  const w=fitCols(aoa);
  ok("a column is wider than its longest cell, not sized on its header",
     w[1].wch===24,JSON.stringify(w));
  /* Measured in a real Excel at Calibri 12: a column asked for 22 showed about
     20.2 characters and clipped the last base of four 20 nt spacers. The unit
     counts characters of the READER's default font, which the file cannot
     declare, so the margin absorbs the spread rather than guessing it. */
  ok("...with four characters of slack, not two",
     w[1].wch-"TGAAGCTGCAGCTGAGGGAA".length===4,JSON.stringify(w));
  ok("...a narrow column still shows its title",w[0].wch===10,JSON.stringify(w));
  ok("...and nothing is wider than 60, so one column cannot push out the rest",
     fitCols([["x".repeat(400)]])[0].wch===60);
  ok("...empty input does not crash",fitCols().length===0&&fitCols([[]]).length===0);
  ok("...and a null cell counts as empty, not as \"null\"",
     fitCols([[null,"abc"]])[0].wch===10);
  for(const [f,src] of [["js/app.js",readFileSync("js/app.js","utf8")],
                        ["js/io/project.js",readFileSync("js/io/project.js","utf8")],
                        ["js/tabs/qpcr.js",readFileSync("js/tabs/qpcr.js","utf8")]])
    ok(`${f} sets its widths through the shared rule`,
       /fitCols\(/.test(src)&&!/wch:\s*(?!\})/.test(src.replace(/fitCols[^\n]*/g,"")),src.match(/!cols[^\n]*/g)||"(none)");
  ok("...and the rule lives in exactly one place",
     (readFileSync("js/io/export.js","utf8").match(/export function fitCols/g)||[]).length===1);
}

G("The literature panel is gone, and nothing still reaches for it");
/* Removed on request. A half-removal is the dangerous kind: a dead import, a
   sheet nobody can fill, a Méthode bullet describing a feature that no longer
   exists. Each of those is checked here rather than remembered. */
{
  const files=["js/app.js","js/flow.js","js/io/crispor.js","js/io/project.js",
               "js/ui/render.js","js/core/tips.js","index.html"];
  for(const f of files)
    ok(`${f} no longer mentions the literature search`,
       !/literature|litBox|S\.lit\b|Litt\u00e9rature/i.test(readFileSync(f,"utf8")),f);
  ok("...and its module is deleted, not left orphaned",
     !readdirSync("js/data").includes("literature.js"),readdirSync("js/data").join(", "));
  ok("...and the Méthode page no longer documents it",
     !/m-m2/.test(readFileSync("index.html","utf8"))
     &&!/m-m2/.test(readFileSync("js/core/tips.js","utf8")));
}

G("The share link is gone, in both directions");
/* Removed on request. The button that produced a URL went first; the reader
   that consumed one stayed behind, which left a module nothing could reach and
   a feature only half present. Both halves are gone now. */
{
  const a=readFileSync("js/app.js","utf8");
  ok("the module is deleted",!readdirSync("js/io").includes("share.js"),readdirSync("js/io").join(", "));
  ok("...nothing imports it",!/share\.js/.test(a));
  ok("...and nothing restores a session from the address bar",
     !/restoreFromHash/.test(a));
  for(const f of readdirSync("js").filter(x=>x.endsWith(".js")))
    ok(`js/${f} does not reach for it either`,!/share\.js|stateToHash|restoreFromHash/.test(readFileSync("js/"+f,"utf8")));
}

G("The header no longer carries a Link or an Export button");
/* Removed on request. exportProject is still reachable - every download asks
   the scope question - the share link is gone entirely, and a wiring left
   behind would throw on a null element at boot, which is the one failure that
   takes the whole page down. */
{
  const h=readFileSync("index.html","utf8"), a=readFileSync("js/app.js","utf8");
  ok("the buttons are gone from the page",!/id="shareBtn"/.test(h)&&!/id="exportBtn"/.test(h));
  ok("...and nothing is wired to them",!/\$\("shareBtn"\)/.test(a)&&!/\$\("exportBtn"\)/.test(a));
  ok("...nor are they left in the dictionaries",
     !T.fr.shareBtn&&!T.en.shareBtn&&!T.fr.exportBtn&&!T.en.exportBtn);
  ok("...and the whole-project export is still reachable",
     /exportProject/.test(readFileSync("js/io/scope.js","utf8")));
}

G("The S score: weights nobody measured, and what that costs");
/* Every term inside S is verified against an external reference; the 47/29/24
   that mixes them is not, and cannot be with the data available. What CAN be
   measured is whether the answer survives the weights being wrong, and
   tools/sensitivity.mjs measures it on a real exon. These assertions pin the
   two facts the interface now states, so neither can drift away from the
   harness that produced them. */
{
  const rows="69,86,76;63,93,76;70,95,65;62,94,65;68,92,58;65,88,64;56,95,64;56,94,63;42,97,74;67,77,64;47,94,66;52,91,63;59,89,57;61,82,61;49,84,72;53,90,62;47,91,66;54,84,65;49,83,70;52,89,60;51,94,53;49,85,64;48,76,74;39,86,66;48,87,50;40,73,72;35,87,62;41,75,67;39,77,66;37,86,56;45,74,59;49,66,56;24,88,57"
    .split(";").map(t=>{const[rs2,cfd,oof]=t.split(",").map(Number);return{rs2,cfd,oof};});
  const order=w=>scoreSet(rows,w).scores.map((s,i)=>[s,i]).sort((a,b)=>b[0]-a[0]).map(x=>x[1]);

  ok("passing the shipped weights explicitly changes nothing",
     scoreSet(rows).scores.join()===scoreSet(rows,WEIGHTS).scores.join());

  /* Deterministic corners rather than a random sweep: a test that rolls dice
     reports a different number every run and cannot fail honestly. */
  const base3=order().slice(0,3);
  const same=w=>{const o=order(w).slice(0,3); return o.length===3&&o.every(x=>base3.includes(x));};
  ok("the kept set survives equal weighting",same({rs2:1,cfd:1,oof:1}));
  ok("...and survives doubling the out-of-frame term",same({rs2:47,cfd:29,oof:48}));
  ok("...and survives a quarter off each weight",
     same({rs2:47*0.75,cfd:29*1.25,oof:24*0.75})&&same({rs2:47*1.25,cfd:29*0.75,oof:24*1.25}));

  /* The honest other half: the identity of the top guide is NOT stable, which
     is why the interface tells the reader to order the whole kept set. */
  /* Two corners, both well inside a quarter of the shipped weights, each
     naming a different guide as the best while keeping the same three. Of the
     26 corners at ±25%, 14 move the top guide. */
  ok("but which guide ranks first is not stable",
     order({rs2:47,cfd:29*0.75,oof:24})[0]!==order()[0]
     && order({rs2:47,cfd:29,oof:24*0.75})[0]!==order()[0]);
  ok("...and the two corners disagree with each other as well",
     order({rs2:47,cfd:29*0.75,oof:24})[0]!==order({rs2:47,cfd:29,oof:24*0.75})[0]);

  /* Dropping a term entirely is outside any defensible range and does move
     the set - the guard is that this remains visibly different, so nobody
     mistakes the score for robust against removing a whole predictor. */
  ok("dropping a whole term does change the kept set",!same({rs2:47,cfd:29,oof:0}));

  ok("the harness that measured this is in the repo",
     readFileSync("tools/sensitivity.mjs","utf8").includes("scoreSet"));
  ok("...and the interface cites it",
     /sensitivity\.mjs/.test(readFileSync("js/ui/render.js","utf8")));
}

G("Final table: the columns stay in step with each other");
/* Adding the Frame % column meant touching five places that are indexed by
   column number - the header labels in each language, the tooltip keys, the
   width classes, the sort accessors and the cells themselves. Miss one and
   the table silently sorts by the wrong column, or a header sits above the
   wrong data, with nothing to show for it on screen. */
{
  const r=readFileSync("js/ui/render.js","utf8"), so=readFileSync("js/ui/sort.js","utf8");
  const seg=r.slice(r.indexOf("function renderFinal"));
  ok("renderFinal was found in js/ui/render.js",
     r.includes("function renderFinal")&&seg.length>800,seg.length+" chars");
  /* Counts ENTRIES, not quote characters. Splitting on '","' meant a header
     cell written as a template - which it must be, now that the spacer length
     comes from the nuclease - silently vanished from the count. Still a source
     regex, and still the wrong shape for the same reason as the others in this
     file; it belongs in the batch that makes these arrays callable. */
  const n=(re)=>{ const m=seg.match(re); return m?m[0].split(/,(?=[`"])/).length:0; };
  const headFr=n(/\["Rang","S",[^\]]*\]/);
  const headEn=n(/\["Rank","S",[^\]]*\]/);
  const hk=n(/const hk=\[[^\]]*\]/,'","');
  const hcls=(seg.match(/const hcls=\[[^\]]*\]/)||[""])[0].split(",").length;
  const row=seg.slice(seg.indexOf("return `<tr class="),seg.indexOf('}).join("")'));
  const tds=(row.match(/<td/g)||[]).length;
  /* Counted from the array itself, not from arrows in the source: an
     unsortable column is a `null` slot and has no arrow, so the old regex
     read 12 slots where there were 13 and would have gone on passing while a
     real column lost its sorter. */
  const {COLS}=await import("../js/ui/sort.js");
  const sorters=COLS.final;
  const all=[headFr,headEn,hk,hcls,tds,sorters];
  ok("every column array has the same length",new Set(all).size===1,
     `fr ${headFr} / en ${headEn} / keys ${hk} / cls ${hcls} / cells ${tds} / sorters ${sorters}`);
  ok("...and the frame-shift column is among them",/Cadre %/.test(seg)&&/Frame %/.test(seg)&&/"f\.fs"/.test(seg));
}

G("FORECasT: a bug-compatible port, anchored to the reference pipeline");
/* Ported from Allen et al. 2019 (SelfTarget, MIT). The port is bug-compatible
   on purpose: four deletion-location features are permanently false in the
   reference because features.py:29-30 writes range() with descending bounds,
   and 304 of the 3633 weights reach them through pairwise terms. Writing the
   comparison the labels imply reorders the top ten on 57 of 132 targets and
   moves probabilities by up to 23.6 per 1000 - measured, by building the
   "fixed" variant and running it. So the defects are reproduced, and these
   anchors come from the real Python pipeline, not from our own output. */
{
  const theta=JSON.parse(readFileSync("data/forecast-theta.json","utf8"));
  ok("the weight table is complete",Object.keys(theta).length===3633,Object.keys(theta).length);
  ok("...and every name the port builds is in it",
     featureNames().every(n=>n in theta));
  ok("...including the duplicated pairwise block pandas renames",
     featureNames().some(n=>n.endsWith(".1")));

  /* Three targets, three compositions, values from the reference pipeline. */
  const CASES=[
    ["ATTATTACTCATCGTTAGTTAGGCTTTGCAGCTGGGTAGTTATTCCTATTTTTGTAAATTCTTAATTTACAAATGTCCC",20,309,"D4_L-5C5R5",92.7337],
    ["GGCGAACAGCGGAGCTAGCACATATCCTTAGGTCGAAATGGCAGTTAATTCGCTGAAGCCTAAAACAATT",38,389,"I1_L-2C1R0",68.1961],
    ["TTCATTTTTTACTTGGTGTGGGGGAGATACTTGGGGCATACCCCCCCCAGAATCCTCAAC",21,323,"D2_L-4C3R2",76.8656]
  ];
  for(const [seq,pam,n,topLabel,fs] of CASES){
    const gen=generateIndels(seq,pam);
    const pr=predictProfile(seq,pam,gen,theta);
    const rows=Object.entries(pr).sort((a,b)=>b[1]-a[1]);
    ok(`${seq.slice(0,12)}… generates ${n} outcomes`,rows.length===n,rows.length);
    ok(`…most likely outcome is ${topLabel}`,rows[0][0]===topLabel,rows[0][0]);
    const got=frameshiftFraction(pr);
    ok(`…frameshift is ${fs} %`,Math.abs(got-fs)<1e-3,got.toFixed(4));
  }

  /* The four dead features must stay dead: this is the single change most
     likely to look like a fix and silently alter every published number. */
  {
    const dead=["DL-4--6","DL-7--10","DL-11--15","DL-16--30"];
    ok("the four permanently-false deletion-location features still exist",
       dead.every(d=>featureNames().includes(d)));
    const gen=generateIndels(CASES[0][0],CASES[0][1]);
    const pr=predictProfile(CASES[0][0],CASES[0][1],gen,theta);
    ok("...and the profile is unchanged by them",Object.keys(pr).length===309);
  }

  /* The model must refuse what it was never trained on rather than invent. */
  ok("a staggered cut is refused",appliesTo({stagger:true,spacer:23,side:5})==="stagger");
  ok("a non-20 nt spacer is refused",appliesTo({stagger:false,spacer:21,side:3})==="spacer");
  ok("SpCas9 is accepted",appliesTo({stagger:false,spacer:20,side:3})===null);
  ok("a target with no GG at the PAM is refused",
     validateTarget("ATTATTACTCATCGTTAGTTAATCTTTGCAGCTGGGTAGTTATTCCTATTTTTGTAAATTCTTAATTTACAAATGTCCC",20)!==null);
  ok("...and one containing N is refused, since the model never saw one",
     validateTarget("ATTATTACTCATCGTTAGTTAGGCTTTGCAGCTGGGTAGTTATTCCTATTTTTGTNAATTCTTAATTTACAAATGTCCC",20)!==null);
}

G("Bae 2014 out-of-frame: the published numbers, not an approximation of them");
/* Our first implementation was wrong twice and shipped looking plausible. It
   required microhomology of 3 bases where the paper says 2, and it kept only
   the maximal match per start pair instead of the set the algorithm defines.
   Both were found by comparing one GSDMD guide against CRISPOR, not by
   reading the code, so the guard is now published worked examples: these two
   are the doctests inside CRISPOR's own copy of the algorithm, and a rewrite
   that cannot reproduce them does not ship. */
{
  const A="AGCAGGATAGTCCTTCCGAGTGGAGGGAGGAGCAGGATAGTCCTTCCGAGTGGAGGGAGGAGCAGGATAGTCCTTCCGAGTGGAGGGAGG";
  const B="AGCAGGATAGTCCTTCCGAGTGGANNNAGGAGCAGGATAGTCCTTCCGAGTGGAGGGAGGAGCAGGATAGTCCTTCCGAGTGGAGGGAGG";
  for(const [seq,mh,oof,what] of [[A,7829,46,"worked example 1"],[B,6646,45,"worked example 2, with Ns"]]){
    const r=baeSplit(seq,seq.length/2);
    ok(`${what}: microhomology score is ${mh}`,Math.trunc(r.mh)===mh,Math.trunc(r.mh));
    ok(`${what}: out-of-frame score is ${oof}`,Math.trunc(r.oof)===oof,Math.trunc(r.oof));
  }

  /* Microhomology of exactly two bases must count. Requiring three was the
     first bug: TT spans the break here and nothing longer does. */
  {
    const s="GGGGGGGGGGGGGGGGGGGGGGGGGGGGTT"+"TTGGGGGGGGGGGGGGGGGGGGGGGGGGGG";
    ok("a two-base microhomology is counted",baeSplit(s,30)!==null);
  }

  /* A real guide, measured against CRISPOR. GSDMD exon 4, hg38
     chr8:143,560,709-143,560,728, spacer ACGCGCACCCACAAGCGGGA, PAM GGG.
     60 nt centred on the cut, which is 3 nt 5' of the PAM. */
  {
    const atCut="GGAGGTGGAAGTCACGCGCACCCACAAGCG"+"GGAGGGCTCGGGCCGGTTTTCCCTGCCCGG";
    const r=baeSplit(atCut,30);
    ok("the GSDMD guide scores 56 at the cut site",Math.trunc(r.oof)===56,Math.trunc(r.oof));
  }
}

G("Repair prediction: the score is attributed, and not dressed as a verdict");
/* A guide IDT recommends can score 26 here, because the two answer different
   questions - one predicts cutting, the other repair. Bae 2014 is a
   microhomology heuristic that inDelphi and FORECasT both beat, so it may
   inform and must not condemn. */
{
  const g=readFileSync("js/tabs/guide.js","utf8");
  const code=g.replace(/\/\*[\s\S]*?\*\//g,"").replace(/(?<!:)\/\/[^\n]*/g,"");
  /* Which model raises the flag changed: FORECasT speaks when it applies and
     Bae only when it is the only one that can. What must NOT change is that
     neither ever becomes a reservation or a blocker - a repair prediction
     informs the choice, it does not condemn the guide. */
  ok("the flag follows the better-grounded model",
     /fc\s*&&\s*fc\.frameshift<70\)\s*nt\.push/.test(code),
     (code.match(/fc[^\n]*frameshift<\d+\)\s*\w+\.push/)||["(absent)"])[0]);
  ok("...and Bae still speaks when FORECasT cannot",
     /!fc\s*&&\s*oof!=null\s*&&\s*oof<60\)\s*nt\.push/.test(code));
  ok("...and neither is ever a reservation or a blocker",
     !/oof[^\n]*iss\.push/.test(code)&&!/oof[^\n]*bl\.push/.test(code)
     &&!/frameshift[^\n]*iss\.push/.test(code)&&!/frameshift[^\n]*bl\.push/.test(code));
  ok("...and never renders as a blocking chip",!/oof<40\?chip\("c-fail"/.test(code));
  ok("...and names the model it comes from",/Bae 2014/.test(g));
  for(const [tool,url] of [["inDelphi","indelphi.giffordlab.mit.edu"],["FORECasT","partslab.sanger.ac.uk"]]){
    ok(`...and points at ${tool}, which predicts repair better`,g.includes(url));
    ok(`the Design tab points at ${tool} too`,readFileSync("js/ui/render.js","utf8").includes(url));
  }
  const tips=readFileSync("js/core/tips.js","utf8");
  ok("the tooltip calls it a heuristic rather than a measurement",
     /heuristique|heuristic/.test(tips)&&/r\.oof/.test(tips));
}

G("RT-qPCR: the pairs set aside for genomic DNA are shown, not hidden");

/* The honest form of "let the user decide": the pairs the ranking dropped for
   poor gDNA discrimination are listed, collapsed, with their verdict in words -
   rather than offering a checkbox that would let whoever forgets the DNase
   switch the warning off. These pin the selection, not the markup. */
{
  const mk=(fs,o)=>Object.assign({fs,amp:100,gSize:5000,gBlock:false,gPartial:false,gTm:false,
    F:{seq:"F"+fs},R:{seq:"R"+fs},J:{leftExon:1,rightExon:2}},o||{});
  ok("a pair whose genomic product is too long to amplify is not set aside",
     badGdna(mk(0,{gSize:5000}))===false);
  ok("a blocked pair is not set aside either, whatever its nominal size",
     badGdna(mk(0,{gBlock:true,gSize:300}))===false);
  ok("a short unblocked genomic product is set aside",
     badGdna(mk(0,{gSize:120}))===true);
  /* A 9 kb genomic product does not amplify under qPCR cycling, whether or not
     the primer can prime - so it is NOT set aside. This assertion used to demand
     the opposite, because badGdna keyed on gTm with no size test while the screen
     fell through to the size branches: the same pair was filed under "genomic DNA
     would amplify" and shown, in green, as unable to. The assertion encoded the
     contradiction; the decision is now one key and the contradiction is
     unreachable. */
  ok("a pair that primes but whose genomic product is 9 kb is not set aside",
     badGdna(mk(0,{gTm:true,run3:12,gSize:9000}))===false);
  ok("...while the same pair with a short genomic product is",
     badGdna(mk(0,{gTm:true,run3:12,gSize:150}))===true);
  ok("a partial pair with a long genomic product is not set aside",
     badGdna(mk(0,{gPartial:true,gSize:4000}))===false);

  const cands=[mk(0,{gSize:5000}),            // good, and picked
               mk(10,{gSize:120}),            // bad, but within 30 nt of the next
               mk(100,{gSize:120}),           // bad, kept
               mk(110,{gSize:130}),           // bad, too close to 100
               mk(200,{gSize:140}),           // bad, kept
               mk(300,{gBlock:true,gSize:200})];// good
  const chosen=[cands[0]];
  const dr=pickDropped(cands,chosen);
  ok("only pairs with a real genomic risk are listed",
     dr.every(badGdna)&&dr.indexOf(cands[0])<0&&dr.indexOf(cands[5])<0);
  ok("...kept apart by the same separation rule as the chosen pairs",
     dr.every((a,i)=>dr.every((b,j)=>i===j||Math.abs(a.fs-b.fs)>=30)),dr.map(x=>x.fs));
  ok("...and kept clear of the pairs already offered, so no oligo appears twice",
     dr.every(x=>chosen.every(q=>Math.abs(q.fs-x.fs)>=30)),
     {dropped:dr.map(x=>x.fs),offered:chosen.map(x=>x.fs)});
  ok("...best first, since the candidate list is already ranked",
     dr[0].fs===100,dr.map(x=>x.fs));
  ok("a pair already offered is never repeated in the list",
     pickDropped([mk(0,{gSize:120})],[],1).length===1
     &&pickDropped([cands[1]],[cands[1]]).length===0);
  ok("the list is capped, or HMMR would unfold hundreds of rows",
     pickDropped([...Array(400)].map((_,i)=>mk(i*30,{gSize:120})),[]).length===5);
  ok("no candidates means no list at all, not an empty table",
     pickDropped([],[]).length===0&&pickDropped(undefined,[]).length===0);
}

G("The gDNA verdict is one decision, read by four consumers");

/* It used to exist in four places: HTML in the chip, text in the per-tab sheet,
   four hand-written branches in the project workbook, and a fifth rule in
   badGdna. They had drifted. js/bio/gdna.js now makes the decision once, as a
   key, and sits at the bio layer because js/io/project.js cannot import from
   js/tabs/ without closing the cycle tools/audit.js watches for. */
{
  const {gVerdict,gWords,gShort,gClass,badGdna:bad}=await import("../js/bio/gdna.js");
  const KEYS=["blocked","too-long","primes-short","partial","same-size","possible","amplifiable"];
  const cases={
    blocked:{gBlock:true,run3:8,gSize:3100,amp:100},
    "too-long":{gBlock:false,gSize:4000,amp:100},
    "primes-short":{gTm:true,run3:12,tmRun:50,gBlock:false,gPartial:false,gSize:150,amp:100},
    partial:{gPartial:true,run3:13,gBlock:false,gSize:150,amp:100},
    "same-size":{gBlock:false,gPartial:false,gSize:105,amp:100},
    possible:{gBlock:false,gPartial:false,gSize:800,amp:100},
    amplifiable:{gBlock:false,gPartial:false,gSize:400,amp:300}};
  ok("every key is reachable, and each fixture lands on its own",
     KEYS.every(k=>gVerdict(cases[k])===k),
     KEYS.map(k=>k+"->"+gVerdict(cases[k])));
  ok("every key has words in both languages, a colour and a short label",
     KEYS.every(k=>{const p=cases[k];
       return gWords(p,true)&&gWords(p,false)&&gWords(p,true)!==gWords(p,false)
         ||k==="possible";}),
     KEYS.filter(k=>!gWords(cases[k],true)));
  ok("...and a short label in both languages for the workbook",
     KEYS.every(k=>!!gShort(cases[k],true)&&!!gShort(cases[k],false)));
  ok("...and a chip class",KEYS.every(k=>/^c-(pass|warn|fail)$/.test(gClass(cases[k]))));
  /* The contradiction that existed: a pair filed as "genomic DNA would amplify"
     while the chip was green. Now impossible by construction - only the two
     reassuring keys are green, and only they are safe. */
  ok("a green verdict is never set aside, and a set-aside pair is never green",
     KEYS.every(k=>{const p=cases[k];
       return (gClass(p)==="c-pass")===!bad(p);}),
     KEYS.map(k=>({k,cls:gClass(cases[k]),bad:bad(cases[k])})));
  ok("the workbook label and the screen name the same outcome",
     KEYS.every(k=>{const p=cases[k], w=gWords(p,true), sh=gShort(p,true);
       return k==="blocked"||k==="too-long"||k==="possible"||k==="amplifiable"
         ? true : w.indexOf(sh.split(" —")[0])>=0;}),
     KEYS.map(k=>({k,short:gShort(cases[k],true)})));
  ok("js/io/project.js reads the shared label instead of deriving its own",
     /gShort\(p,fr\)/.test(readFileSync("js/io/project.js","utf8"))
     &&!/gBlock\?\(fr\?"bloqu/.test(readFileSync("js/io/project.js","utf8")));
  ok("...and reaches it through bio/, which io/ may import",
     /from "\.\.\/bio\/gdna\.js"/.test(readFileSync("js/io/project.js","utf8")));
}

G("RT-qPCR: checking a pair the user already holds");

/* There was no way to ask the site about a primer pair you already own - nine
   tabs, and every sequence field took an sgRNA spacer. That is exactly where
   the HMMR trap lives: nudge a primer three bases and the geometry changes
   with nothing to tell you. Each branch below is a mistake a real person
   makes, and each must be distinguishable, because "not found" would send
   someone hunting through the wrong thing. */
{
  const rc=x=>x.split("").reverse().map(c=>({A:"T",T:"A",G:"C",C:"G"}[c])).join("");
  // A transcript with two exons and no repeats, so every match is unique.
  const EX1="ACGTTGCAAGGTCCATTGACGGTACCATGCAAGTTCCGGATTACGCATGCA";
  const EX2="TTCGGAACCTTGCAGATCCGTAAGCTTGACCATGGTTCAAGGCCTTAACGG";
  const MR=EX1+EX2;
  const T={mrna:MR,junc:[{at:EX1.length,leftExon:1,rightExon:2,intron:4000,
                          contL:"GGGGGGGGGGGGGG",contR:"GGGGGGGGGGGGGG"}],
           blocks:[{},{}]};
  const F=MR.slice(10,32), R=rc(MR.slice(70,92));

  const good=locatePair(MR,F,R);
  ok("a correct pair is located, with the amplicon the two ends imply",
     good.fs===10&&good.re===91&&good.amp===82,good);
  ok("a forward primer under 12 nt is refused with its length",
     locatePair(MR,MR.slice(10,19),R).error==="fwdShort");
  ok("...and so is a short reverse primer, named as the reverse one",
     locatePair(MR,F,rc(MR.slice(70,78))).error==="revShort");
  ok("both fields swapped is reported as swapped, not as two separate faults",
     locatePair(MR,R,F).error==="swapped",locatePair(MR,R,F));
  ok("a forward field holding a reverse-strand sequence is named as such",
     locatePair(MR,rc(MR.slice(10,32)),R).error==="fwdIsReverse");
  ok("a reverse field holding an mRNA excerpt is named as such",
     locatePair(MR,F,MR.slice(70,92)).error==="revIsForward");
  ok("a primer absent from the transcript is reported missing",
     locatePair(MR,"TTTTTTTTTTTTTTTTTTTT",R).error==="fwdMissing");
  /* A repeated primer, with the OTHER one findable - the code reports a
     missing primer before a repeated one, which is the right priority, so a
     fixture where both are wrong tests the wrong branch. */
  ok("a primer matching several times is refused, with the count",
     (()=>{const rep="AAAACCCCGGGGTTTT".repeat(6);
       const tail="GACTGACTTGCAAGGTCCATTGACGG";
       const r=locatePair(rep+tail,"AAAACCCCGGGGTTTT",rc(tail.slice(0,22)));
       return r.error==="fwdMultiple"&&r.n===6;})());
  ok("primers facing away from each other cannot make an amplicon",
     locatePair(MR,MR.slice(70,92),rc(MR.slice(10,32))).error==="order",
     locatePair(MR,MR.slice(70,92),rc(MR.slice(10,32))));
  ok("overlapping primers are refused, with the overlap",
     (()=>{const r=locatePair(MR,MR.slice(10,32),rc(MR.slice(25,47)));
       return r.error==="overlap"&&r.by>0;})());

  /* The measurement itself, and the case the design path never produces:
     both primers inside one exon, where genomic DNA gives the SAME length. */
  const spanning=verifyPair(T,F,R);
  ok("a located pair carries the same measurements as a designed one",
     spanning.amp===82&&spanning.J!==null&&typeof spanning.gSize==="number"
     &&typeof spanning.F.tm==="number",{amp:spanning.amp,gSize:spanning.gSize});
  const inOneExon=verifyPair(T,EX1.slice(5,27),rc(EX1.slice(28,50)));
  ok("a pair inside a single exon is flagged, and its gDNA product equals the cDNA one",
     inOneExon.noJunction===true&&inOneExon.gSize===inOneExon.amp,
     {noJunction:inOneExon.noJunction,gSize:inOneExon.gSize,amp:inOneExon.amp});
  ok("...which is the worst case, so the verdict says indistinguishable",
     /indiscernable|indistinguishable/.test(gWords(inOneExon,true)+gWords(inOneExon,false)),
     gWords(inOneExon,true));
  /* An intronic primer is a different problem from a wrong gene, and only the
     genomic sequence can tell them apart. */
  const intronic="CCCCAAAATTTTGGGGCCCCAA";
  ok("a primer found in the gene's DNA but not the mRNA is called intronic",
     verifyPair(T,intronic,R,"ZZZ"+intronic+"ZZZ").error==="fwdIntronic");
  ok("...while one found nowhere stays a plain missing primer",
     verifyPair(T,intronic,R,"ZZZZZZ").error==="fwdMissing");
}

G("RT-qPCR: an empty pool names the constraint that emptied it");

/* The tab used to answer "the gene may be single-exon, or the 3' region too
   short" - a guess, with no measurement behind it, while the Sanger tab 200
   lines away counted its rejections and named the binding constraint. These
   pin the four branches, and that only the pair-level counters feed the
   percentage: fwdTried, fwdOk and revNone live at outer loop levels, so
   folding them in would divide by the wrong denominator. */
{
  const z={fwdTried:0,fwdOk:0,revNone:0,order:0,dTm:0,dimer:0,junction:0};
  const txt=(g,mlen,cut,fr)=>emptyWhy(g,mlen,cut,fr).replace(/<[^>]*>/g,"");
  const both=(g,mlen,cut)=>txt(g,mlen,cut,true)+" || "+txt(g,mlen,cut,false);

  ok("a window too short to hold an amplicon says so, with the nt that remain",
     /50 nt/.test(txt(z,1000,950,true))&&/50 nt/.test(txt(z,1000,950,false)),
     txt(z,1000,950,true).slice(0,70));
  ok("...and it is reported before any constraint, since no pair was formed",
     /trop courte/.test(txt(z,1000,950,true))&&/too short/.test(txt(z,1000,950,false)));

  const fwd={...z,fwdTried:4200};
  /* French grouping uses a narrow no-break space, not a plain one, so the
     count is compared with the separators stripped. */
  const bare=t=>t.replace(/[\s\u00a0\u202f]/g,"");
  ok("no usable forward primer names the Tm window and the count tried",
     /4200/.test(bare(txt(fwd,3000,100,true)))
     &&/4,200/.test(txt(fwd,3000,100,false))
     &&/58-63/.test(txt(fwd,3000,100,false)),
     txt(fwd,3000,100,false).slice(0,80));

  const rev={...z,fwdTried:4200,fwdOk:310,revNone:9000};
  ok("forwards passing but no reverse is a different sentence",
     /inverse/.test(txt(rev,3000,100,true))&&/reverse primer/.test(txt(rev,3000,100,false))
     &&/310/.test(bare(txt(rev,3000,100,true))));

  /* The worst gate wins, and the percentage is over the pair-level total. */
  const g4={...z,fwdTried:4200,fwdOk:310,order:10,dTm:200,dimer:30,junction:1800};
  ok("the gate that killed the most pairs is the one named",
     /jonction/.test(txt(g4,3000,100,true))&&/junction/.test(txt(g4,3000,100,false)));
  ok("...with a share computed over the pairs formed, not over outer counters",
     /88%/.test(bare(txt(g4,3000,100,true))),txt(g4,3000,100,true).match(/\d+\s*%/));
  ok("...and dTm wins when dTm dominates",
     /Tm/.test(txt({...g4,junction:5},3000,100,true))
     &&!/jonction/.test(txt({...g4,junction:5},3000,100,true)));
  ok("...and the 3' dimer test can win too",
     /dimère/.test(txt({...z,fwdTried:9,fwdOk:9,dimer:99,dTm:1},3000,100,true)));
  ok("every branch says what to do next, in both languages",
     [[z,1000,950],[fwd,3000,100],[rev,3000,100],[g4,3000,100]]
       .every(([g,m,c])=>{const t=both(g,m,c);
         return /exon|coupure|cut/.test(t)&&t.length>200;}));
  /* Two facts about the transcript are absolute and are stated as such, with
     no share attached: a share would understate them, because pairs killed by
     an earlier gate never reach the junction test. Measured at 56 % on the
     synthetic one-exon gene, where the answer is "there is no junction". */
  const one=(g,fr)=>emptyWhy(g,3000,100,fr,0,0).replace(/<[^>]*>/g,"");
  ok("a single-exon transcript is stated as a fact, without a percentage",
     !/%/.test(one(g4,true))&&!/%/.test(one(g4,false))
     &&/un seul exon/.test(one(g4,true))&&/a single exon/.test(one(g4,false)),
     one(g4,true).slice(0,90));
  ok("...and says plainly that no pair can discriminate gDNA on that gene",
     /aucune paire/.test(one(g4,true))&&/no primer pair/.test(one(g4,false)));
  ok("...and still prescribes the DNase and the no-RT control",
     /DNase/.test(one(g4,true))&&/transcriptase/.test(one(g4,true))
     &&/DNase/.test(one(g4,false))&&/reverse-transcriptase/.test(one(g4,false)));
  const up=(fr)=>emptyWhy(g4,3000,100,fr,6,0).replace(/<[^>]*>/g,"");
  ok("junctions all upstream of the cut is its own statement, with their count",
     /6/.test(bare(up(true)))&&/amont/.test(up(true))
     &&/upstream/.test(up(false))&&!/%/.test(up(true)),up(true).slice(0,90));
  ok("with junctions downstream, the share is reported again",
     /%/.test(emptyWhy(g4,3000,100,true,6,3)));

  /* The denominator must hold ONLY the pair-level counters. fwdTried, fwdOk and
     revNone are incremented at outer loop levels, so folding one in divides by
     the wrong population: with revNone at a million the junction gate's real
     90 % would be reported as 0 %. A mutation that added revNone to `killed`
     passed every other assertion in this file, which is why this one exists. */
  const lop={fwdTried:100,fwdOk:50,revNone:1000000,
             order:0,dTm:10,dimer:0,junction:90};
  ok("the share divides by the pairs formed, never by an outer-loop counter",
     /90\s*%/.test(emptyWhy(lop,3000,100,true,6,3))
     &&/90\s*%/.test(emptyWhy(lop,3000,100,false,6,3)),
     (emptyWhy(lop,3000,100,true,6,3).match(/\d+\s*%[^<]*/)||[""])[0]);
  ok("...and it reports the 100 pairs formed, not the million end positions",
     /100/.test(bare(emptyWhy(lop,3000,100,true,6,3)))
     &&!/1000000|1 000 000/.test(bare(emptyWhy(lop,3000,100,true,6,3))));
}

G("Units follow the language, like the labels beside them");

/* Thirteen readouts wrote the base-pair unit as a literal "pb" - right in
   French, wrong in English, and invisible because the label next to it WAS
   translated while the unit was not: "cDNA amplicon 76 pb". One helper now
   owns the unit. Dictionary strings keep their own "pb" and "bp", since those
   already exist once per language; what this guards against is a unit baked
   into a template that serves both.

   The check is on the source, because that is where the defect lives: a unit
   literal sitting inside a `${...}` template that no fr?: ternary guards. */
{
  const {bp}=await import("../js/core/i18n.js");
  const {S:ST}=await import("../js/core/state.js");
  const was=ST.lang;
  ST.lang="fr"; const f=bp();
  ST.lang="en"; const e=bp();
  ST.lang=was;
  ok("the unit is pb in French and bp in English",f==="pb"&&e==="bp",{fr:f,en:e});

  /* Two shapes are language-blind by construction, and a blunt search for the
     literal is not: a French branch of a multi-line ternary legitimately
     contains "pb", with its English twin on the next line. What cannot be
     legitimate is a unit CONCATENATED onto a number, or a line that
     translates one word with fr?: while baking the unit beside it - which is
     how excision.js read "${t.len} pb · ${t.cl} pb ${fr?"codantes":"coding"}",
     the word translated and both units not, two lines above a readout that
     did it correctly. */
  const scan=["js/tabs/qpcr.js","js/tabs/primers.js","js/tabs/excision.js",
              "js/io/export.js","js/ui/render.js","js/ui/map.js","js/io/project.js"];
  const bad=[];
  for(const f2 of scan){
    readFileSync(f2,"utf8").split("\n").forEach((line,i)=>{
      const concat=/\+\s*" pb"/.test(line);
      /* A COMPLETE inline ternary, both branches quoted on this line - not an
         `fr?` that merely opens a multi-line one, whose French branch may
         legitimately carry "pb" with its English twin below. */
      const mixed=/fr\s*\?\s*"[^"]*"\s*:\s*"[^"]*"/.test(line)
                 &&/\$\{[^}]*\}\s*pb\b/.test(line);
      if(concat||mixed) bad.push(`${f2}:${i+1}`);
    });
  }
  ok("no readout concatenates the unit, or translates a word while baking it",
     bad.length===0,bad);
}

G("\"PAM destroyed\" depends on the nuclease, not on a hardcoded G");
/* The chip used to read `(d===5||d===6) && pam[d-4]==="G"`, with no reference
   to the PAM the user chose, and judged the G->A caveat from ed.alt, which is
   in cDNA orientation. Both are pinned here against the real patterns:
   NGG /^.GG$/, NG /^.G./, NRN /^.[AG]./.
   The edit OFFSET then went too, found by an outside review: it gated on
   d===5||d===6 and judged the single base at that offset, which is wrong for
   any edit longer than one base - and multi-base edits are most of what this
   tab is for. The edited PAM is read back off the edited strand by the caller
   and is the whole evidence, so the comparison needs no offset at all. */
ok("SpCas9: a G->A at PAM position 2 is hit, not cleanly destroyed",
   pamDestroyed("AGG","AAG","NGG")==="weak",pamDestroyed("AGG","AAG","NGG"));
ok("SpCas9: a G->C at the same place destroys it outright",
   pamDestroyed("AGG","ACG","NGG")==="gone",pamDestroyed("AGG","ACG","NGG"));
ok("SpCas9: position 3 counts too, and NGA is the tolerated form",
   pamDestroyed("AGG","AGA","NGG")==="weak",pamDestroyed("AGG","AGA","NGG"));
ok("an unchanged PAM is never reported as destroyed",
   pamDestroyed("AGG","AGG","NGG")===null);
ok("SpG only needs the G at position 2, so editing position 3 destroys nothing",
   pamDestroyed("AGG","AGA","NG")===null,pamDestroyed("AGG","AGA","NG"));
ok("...but SpG does lose the PAM when that position-2 G goes",
   pamDestroyed("AGG","AAG","NG")==="weak",pamDestroyed("AGG","AAG","NG"));
ok("SpRY accepts A or G at position 2, so a G->A leaves the PAM working",
   pamDestroyed("AGG","AAG","NRN")===null,pamDestroyed("AGG","AAG","NRN"));
ok("...while a G->C does break SpRY",
   pamDestroyed("AGG","ACG","NRN")==="gone",pamDestroyed("AGG","ACG","NRN"));
ok("SpRY leaves position 3 free, so an edit there is never a PAM kill",
   pamDestroyed("AGG","AGA","NRN")===null);
ok("a PAM that was never a substrate has nothing to destroy",
   pamDestroyed("AAG","AAA","NGG")===null);
/* A codon swap spanning the PAM. The first changed base is the N, which the
   motif never required, so the old offset gate returned null - and the chip
   that says "PAM destroyed", the green one, is one of the reasons to prefer
   such a design. Under-reporting an advantage is still being wrong. */
ok("a multi-base edit whose first change lands on the N is still judged",
   pamDestroyed("AGG","TTT","NGG")==="gone",pamDestroyed("AGG","TTT","NGG"));
/* ...and the other half: the old code saw the first G->A, called it weak, and
   never looked at the second base. The chip then read "PAM hit (to A)" over a
   PAM whose third base is a T. */
ok("...and every changed base counts, not only the first",
   pamDestroyed("AGG","AAT","NGG")==="gone",pamDestroyed("AGG","AAT","NGG"));
/* "weak" is a claim about a measured tolerance - SpCas9 still uses NAG and
   NGA - so it is a property of the EDITED PAM, not of which bases moved. */
ok("NAA is not NAG, so two Gs gone to A is gone, not weak",
   pamDestroyed("AGG","AAA","NGG")==="gone",pamDestroyed("AGG","AAA","NGG"));
ok("...while a change at the N alongside one G->A is still NAG, so still weak",
   pamDestroyed("AGG","CAG","NGG")==="weak",pamDestroyed("AGG","CAG","NGG"));
ok("...and a change at the N alone leaves a working PAM",
   pamDestroyed("AGG","CGG","NGG")===null,pamDestroyed("AGG","CGG","NGG"));
/* The nuclease answers for itself: SpG reads NGN, so the same edited PAM that
   is weak for SpCas9 is a working PAM for SpG. */
ok("the weak test is the nuclease's own pattern, not a hardcoded NAG",
   pamDestroyed("AGG","AGA","NG")===null&&pamDestroyed("AGG","AGA","NGG")==="weak");

G("An exonic off-target is a name AND a number");
/* Measured on a real TUBB run: guide 2's TUBB4A hit scores CFD 0.000 and
   guide 3's TUBB6 scores 0.550, and the chip showed both as a bare gene name.
   One is predicted inactive, the other is a likely cut, and they read alike -
   which nearly cost the cleaner guide its place. */
{
  const {offtargetRows,lookupRow,exonView,EXON_CFD_MIN,EXON_FLOORS}=await import("../js/bio/crispor-rows.js");
  const H="guideId\tguideSeq\tmismatchCount\tcfdOfftargetScore\tlocusDesc";
  /* The first four rows are the measured TUBB run named above. The fifth is
     SYNTHETIC - a four-mismatch exonic site, which that run did not have and
     which is exactly the case the change was about, since the old code
     counted only three. It was called NOTCOUNTED, and it IS counted: it is
     the worst site here and it drives the headline assertion below. The name
     said the opposite of what the fixture does, and a future reader "fixing"
     the apparent contradiction would have been fighting the test. */
  const R=[
    ["g1","AAAACCCCGGGGTTTTACGT\tTGG",3,"0.000","exon:TUBB4A"],
    ["g1","AAAACCCCGGGGTTTTACGT\tTGG",3,"0.550","exon:TUBB6"],
    ["g1","AAAACCCCGGGGTTTTACGT\tTGG",3,"0.228","exon:MAPK1"],
    ["g1","AAAACCCCGGGGTTTTACGT\tTGG",3,"0.900","intron:SOMETHING"],
    ["g1","AAAACCCCGGGGTTTTACGT\tTGG",4,"0.700","exon:FOURMM"]
  ].map(r=>[r[0],r[1].split("\t")[0],r[2],r[3],r[4]].join("\t"));
  const map=offtargetRows([H].concat(R).join("\n"));
  const raw=lookupRow(map,"AAAACCCCGGGGTTTTACGT");
  /* The parse keeps every exonic site; the floor is applied by exonView, so
     the same file can be re-read at another threshold without being reloaded.
     That is the property the control in the interface rests on, so it is
     asserted before anything else here. */
  ok("the parse keeps every exonic site, floor not yet applied",
     !!raw&&raw.exonAll.length===4
     &&raw.exonAll.filter(x=>x.mm===3).map(x=>x.g).join(",")==="TUBB4A,TUBB6,MAPK1"
     &&raw.exonN===undefined,
     raw&&raw.exonAll);
  const row=Object.assign({},raw,exonView(raw,null));
  ok("the exonic hits carry their CFD, not only a gene name",
     !!(row&&row.exonHits&&row.exonHits.length===3
        &&row.exonHits.every(h=>typeof h.cfd==="number")),
     row&&row.exonHits);
  ok("...ordered worst first, so the chip shows what matters",
     row.exonHits.map(h=>h.g).join(",")==="FOURMM,TUBB6,MAPK1",
     row.exonHits.map(h=>h.g+":"+h.cfd).join(" "));
  /* The floor is the whole point: a site the model scores at 0.000 is
     predicted not to cut, and counting it demoted a guide exactly as hard as
     a site scored at 0.550. Haeussler 2016 measured 0.023 as the cutoff that
     drops 57 % of false positives for 2 % of true ones. */
  ok("...a site below the CFD floor is not reported at all",
     row.exonHits.every(h=>h.g!=="TUBB4A")&&row.exonN===3,
     {hits:row.exonHits,exonN:row.exonN});
  ok("...and the floor is the published one, not a round number",
     EXON_CFD_MIN===0.023,EXON_CFD_MIN);
  ok("...the worst exonic site is reported, since one at 0.55 is not eight at 0.05",
     row.exonWorst===0.7,row.exonWorst);
  ok("...exonGenes follows the same order, so chip and tooltip agree",
     row.exonGenes.join(",")===row.exonHits.map(h=>h.g).join(","));

  /* The floor is the READER's, and the three offered values are the whole
     point of the control: the same file has to give three different answers
     and no fourth. Asserted against the published numbers, not against
     whatever EXON_FLOORS happens to contain, so reordering the list cannot
     quietly change which thresholds the site offers. */
  ok("three floors are offered, and 0.023 is the default one",
     EXON_FLOORS.join(",")==="0.023,0.1,0"&&EXON_FLOORS[0]===EXON_CFD_MIN,
     EXON_FLOORS);
  const at=v=>exonView(raw,v);
  ok("floor 0 reports every exonic site, including the one predicted inactive",
     at(0).exonN===4&&at(0).exonGenes.join(",")==="FOURMM,TUBB6,MAPK1,TUBB4A",
     at(0));
  /* 0.1 is the strict end, and it has to bite on something a fixture carries
     or the assertion proves nothing. Nothing here falls between 0.023 and
     0.1, so the default and 0.1 agree on these rows; the value that separates
     them gets a fixture of its own below rather than a claim about this one. */
  ok("...floor 0.1 keeps MAPK1 at 0.228 and still drops TUBB4A at 0.000",
     at(0.1).exonN===3&&at(0.1).exonGenes.join(",")==="FOURMM,TUBB6,MAPK1",
     at(0.1));
  const between=offtargetRows(["guideSeq\tmismatchCount\tcfdOfftargetScore\tlocusDesc",
    "AAAACCCCGGGGTTTTACGT\t3\t0.050\texon:MIDDLING"].join("\n"));
  const bt=lookupRow(between,"AAAACCCCGGGGTTTTACGT");
  ok("...and a site at 0.050 separates the three floors: kept, kept, dropped",
     exonView(bt,0).exonN===1&&exonView(bt,null).exonN===1&&exonView(bt,0.1).exonN===0,
     [exonView(bt,0).exonN,exonView(bt,null).exonN,exonView(bt,0.1).exonN]);
  /* A site whose locusDesc names no gene is counted but never named: the
     count is the fact, the name is the actionable part, and inventing one
     would be worse than the gap. */
  const anon=offtargetRows(["guideSeq\tmismatchCount\tcfdOfftargetScore\tlocusDesc",
    "AAAACCCCGGGGTTTTACGT\t3\t0.500\texon:12345"].join("\n"));
  const an=exonView(lookupRow(anon,"AAAACCCCGGGGTTTTACGT"),null);
  ok("...and a site with no gene name is counted but not named",
     an.exonN===1&&an.exonHits.length===0,an);
  /* exonWorst is the worst of every site the floor RETAINED, not the worst of
     the ones that could be named. The two differ exactly when the file scores
     a coding site it does not name, and the old code read hits[0].cfd - so a
     0.500 hit with no gene name reported no worst site at all, while exonN
     counted it. An unreadable gene name is not evidence of a harmless site,
     and the number is the part that decides the ordering. */
  ok("...and its CFD still counts as the worst, name or no name",
     an.exonWorst===0.5,an);
  /* A site the file scored at nothing is kept at every floor. A threshold may
     discard what it judged; it must not discard what it could not judge. */
  const noCfd=offtargetRows(["guideSeq\tmismatchCount\tlocusDesc",
    "AAAACCCCGGGGTTTTACGT\t3\texon:UNSCORED"].join("\n"));
  const nc=lookupRow(noCfd,"AAAACCCCGGGGTTTTACGT");
  ok("...a site with no CFD in the file survives the strictest floor",
     exonView(nc,0.1).exonN===1&&exonView(nc,0.1).exonGenes.join()==="UNSCORED",
     exonView(nc,0.1));
  /* null means "the default", so no caller has to know the number and the
     constant keeps exactly one home. */
  ok("...and a null floor is the default, not the absence of one",
     exonView(raw,null).exonN===exonView(raw,EXON_CFD_MIN).exonN
     &&exonView(raw,null).exonN!==exonView(raw,0).exonN);

  /* A decimal comma is read the same way wherever a CFD is parsed. guideRows
     already normalised it; parseOfftargets did not, so a file exported under
     a French locale gave parseFloat("0,55") === 0, the default floor then
     dropped the site, and a real exonic off-target left NO trace - neither a
     chip nor a count. The failure is silent and it points the safe way, which
     is the worst combination available. The rule is stated on both ends of
     the floor so the direction of the mistake is pinned down too. */
  const loc=v=>lookupRow(offtargetRows(["guideSeq\tmismatchCount\tcfdOfftargetScore\tlocusDesc",
    "AAAACCCCGGGGTTTTACGT\t3\t"+v+"\texon:LOCALE"].join("\n")),"AAAACCCCGGGGTTTTACGT");
  ok("a CFD written with a decimal comma reads as the same number as a point",
     exonView(loc("0,55"),null).exonWorst===exonView(loc("0.55"),null).exonWorst
     &&exonView(loc("0,55"),null).exonWorst===0.55,
     [exonView(loc("0,55"),null).exonWorst,exonView(loc("0.55"),null).exonWorst]);
  ok("...so a comma-scored site is not silently dropped by the default floor",
     exonView(loc("0,55"),null).exonN===1&&exonView(loc("0,001"),null).exonN===0,
     [exonView(loc("0,55"),null).exonN,exonView(loc("0,001"),null).exonN]);
}

G("The pair is judged on the primer that fails first, measured not guessed");
/* Found by an outside review. gdnaCall chose the governing primer by run
 * LENGTH and then measured the Tm of that one alone. Two rules stated in the
 * same function say otherwise: the pair is judged on whichever primer fails
 * first, and the threshold applies to the measured run because the run is
 * what a polymerase sees. Length is a proxy for stability, and the Tm
 * override exists precisely because the proxy fails.
 *
 * The reported case: a 10 nt forward run at 53.4 C beside an 11 nt reverse
 * run at 2.8 C. The shorter run won the selection, its Tm cleared the
 * override, and the pair was announced as priming on genomic DNA - taking the
 * STRONGER verdict from the weaker-looking primer, while the reverse primer,
 * which cannot prime at all, was never measured.
 *
 * Each primer is now classified from its own run and its own Tm, and the pair
 * takes the less permissive of the two. The governing record carries its own
 * junction, arm, run and Tm together, so the screen cannot name one junction
 * beside another primer's measurement. */
{
  const {gdnaCall,gVerdict}=await import("../js/bio/gdna.js");
  /* AT everywhere, with ten GC bases placed so the FORWARD primer's run is
     short and stable and the REVERSE primer's is longer and unstable. */
  let mr="AT".repeat(60);
  mr=mr.slice(0,10)+"GCGCGCGCGC"+mr.slice(20);
  const J=[{at:10,intron:100},{at:81,intron:100}];
  const r=gdnaCall(J,0,19,70,89,90,mr);
  ok("both primers span a junction in the fixture",r&&r.spanning===true,JSON.stringify(r));
  ok("the weaker primer governs, not the one with the shorter run",
     r&&r.run3===11,JSON.stringify({run3:r&&r.run3,tm:r&&r.tmRun}));
  ok("...so the pair is partial rather than priming",
     r&&r.gPartial===true&&r.gTm===false,
     JSON.stringify({gPartial:r&&r.gPartial,gTm:r&&r.gTm}));
  ok("...and the verdict follows it",gVerdict(r)==="partial",gVerdict(r));
  /* The measurements must describe ONE oligo: the junction reported is the
     governing primer's own, not the other one's. */
  ok("the junction named belongs to the primer measured",
     r&&r.J&&r.J.at===81,JSON.stringify({at:r&&r.J&&r.J.at,run3:r&&r.run3}));
  ok("...and its Tm is the Tm of that primer's run",
     r&&r.tmRun!==null&&r.tmRun<10,r&&r.tmRun);
  /* The other direction: when the longer run is the stable one, the pair must
     not be rescued by the weaker short run either. The rule is symmetric. */
  let mr2="AT".repeat(60);
  mr2=mr2.slice(0,70)+"GCGCGCGCGCG"+mr2.slice(81);
  const r2=gdnaCall(J,0,19,70,89,90,mr2);
  ok("with the stability on the other primer the weaker one still governs",
     r2&&r2.gTm===false,JSON.stringify({run3:r2&&r2.run3,tm:r2&&r2.tmRun,gTm:r2&&r2.gTm}));
  /* A pair where neither primer spans anything is unchanged by all of this. */
  ok("a pair spanning no junction still returns nothing to judge",
     gdnaCall([],0,19,70,89,90,mr)===null,"");
}

G("NMD escape is a distance to the junction, not a length of coding sequence");
/* Found by an outside review, and argued through before changing. The flag
 * means the exon ESCAPES decay: a frameshift there is not degraded, the
 * knockout may not be null, so the exon is scored to zero to steer the user
 * off it. The rule is that a premature stop within about NMD_PENULT_NT of the
 * LAST exon-exon junction escapes, because the junction complex is already
 * gone by the time the ribosome arrives.
 *
 * The test used the exon's CODING length. That equals the distance to the
 * junction only when the exon codes all the way to it. Whenever the normal
 * stop sits in the penultimate exon - which is where 3' UTR comes from - the
 * coding part is short while the real span to the junction is long, and the
 * exon was excluded on a number that described something else.
 *
 * Direction of the error: it discarded a usable exon rather than recommending
 * a bad one, which is why no user ever reported it.
 *
 * The span is measured in transcript orientation from the exon's first coding
 * base to its downstream junction, 3' UTR included, 5' UTR excluded - the
 * latter cannot enlarge what is targetable. 50 nt is kept deliberately:
 * 50-55 describes an approximate biological boundary, not a correction of 50,
 * and widening the window would broaden an exclusion that zeroes a score. */
{
  const {buildExonModel,NMD_PENULT_NT}=await import("../js/bio/model.js");
  const row=(tx,n)=>buildExonModel(tx).rows[n-1];
  /* Penultimate exon: 30 nt coding, then 200 nt of 3' UTR before its junction. */
  const utr=[{strand:"+",exonStarts:"0,200,500",exonEnds:"100,430,600",
              cdsStart:0,cdsEnd:230}];
  const p2=row(utr,2);
  ok("the penultimate exon's span reaches its junction, UTR included",
     p2.escSpan===230,JSON.stringify({escSpan:p2.escSpan,cl:p2.cl}));
  ok("...so a short CDS behind a long UTR is no longer excluded",
     p2.nmdRisk===false,JSON.stringify({nmdRisk:p2.nmdRisk,cl:p2.cl}));
  ok("...and it keeps a score instead of being zeroed",p2.score>0,p2.score);
  /* A fully coding penultimate exon must behave exactly as before: span is
     its own length, and under the window it is still excluded. */
  const tight=[{strand:"+",exonStarts:"0,200,500",exonEnds:"100,230,600",
                cdsStart:0,cdsEnd:600}];
  const t2=row(tight,2);
  ok("a fully coding penultimate exon spans its own length",
     t2.escSpan===t2.cl&&t2.escSpan===30,JSON.stringify({escSpan:t2.escSpan,cl:t2.cl}));
  ok("...and under the window it is still set aside, as before",
     t2.nmdRisk===true&&t2.score===0,JSON.stringify({nmdRisk:t2.nmdRisk,score:t2.score}));
  /* Long and fully coding: untouched either way. */
  const longx=[{strand:"+",exonStarts:"0,200,500",exonEnds:"100,400,600",
                cdsStart:0,cdsEnd:600}];
  ok("a long fully coding penultimate exon is not set aside",
     row(longx,2).nmdRisk===false,JSON.stringify(row(longx,2).escSpan));
  /* The minus strand measures from the other end, and must give the same
     answer for the mirrored geometry. */
  const minus=[{strand:"-",exonStarts:"0,200,500",exonEnds:"100,430,600",
                cdsStart:370,cdsEnd:600}];
  const m2=row(minus,2);
  ok("the minus strand measures its span from the other end",
     m2.escSpan===230,JSON.stringify({escSpan:m2.escSpan,cl:m2.cl}));
  ok("...and reaches the same verdict as the mirrored plus-strand gene",
     m2.nmdRisk===false,JSON.stringify(m2.nmdRisk));
  /* The last exon escapes whatever its geometry, which is not in question. */
  ok("the last exon is still set aside on every transcript",
     row(utr,3).nmdRisk&&row(tight,3).nmdRisk&&row(minus,3).nmdRisk,"");
  ok("the window is the one constant, unchanged at 50",NMD_PENULT_NT===50,NMD_PENULT_NT);
}

G("A pasted spacer: formatting may be stripped, letters may not");
/* Found by an outside review. identifySite began with
 *   .replace(/[^ACGT]/g,"")
 * which deleted every unrecognised character BEFORE the length checks that
 * follow it - and those checks exist precisely so that "21 nt is not a
 * spacer length" is said rather than guessed. A 21 nt paste ending in N was
 * silently shortened to 20 and accepted as SpCas9; an internal N was deleted
 * and its flanks spliced together into a guide nobody pasted. The reviewer's
 * input was identifySite(spacer+"AGG", spacer+"N") -> ok:true.
 * The rule: a character that cannot be a base is removed only when it cannot
 * be a base ANYWHERE - whitespace, digits, 5'/3' decoration. A letter is
 * refused by name. U is the RNA spelling of the same spacer, so it is read
 * as T rather than refused. */
{
  const {identifySite}=await import("../js/bio/nucleases.js");
  const SP="ACGTACGTACGTACGTACGA", DNA=SP+"AGG";
  ok("a clean spacer is still placed",identifySite(DNA,SP).ok,"");
  const trailing=identifySite(DNA,SP+"N");
  ok("a 21-mer ending in N is refused, not shortened into a 20-mer",
     !trailing.ok,JSON.stringify(trailing));
  ok("...and refused for its letters rather than its length",
     trailing.why==="letters"&&/N/.test(trailing.bad||""),JSON.stringify(trailing));
  const inner=identifySite(DNA,SP.slice(0,10)+"N"+SP.slice(10));
  ok("an internal N is refused rather than spliced out",!inner.ok,JSON.stringify(inner));
  ok("an IUPAC code is refused too, and named",
     (()=>{const r=identifySite(DNA,SP.slice(0,10)+"R"+SP.slice(10));
       return !r.ok&&r.why==="letters"&&/R/.test(r.bad||"");})(),"");
  /* The convenience that must survive: these characters cannot be bases. */
  ok("whitespace and 5'/3' decoration are still stripped",
     identifySite(DNA,"5'- "+SP.slice(0,10)+" "+SP.slice(10)+" -3'").ok,"");
  ok("...and an RNA spacer is read as its DNA spelling",
     (()=>{const r=identifySite(DNA,SP.replace(/T/g,"U"));
       return r.ok&&r.cut===identifySite(DNA,SP).cut;})(),"");
  /* Every refusal reaches a sentence, in both languages. */
  const {siteWhy}=await import("../js/core/i18n.js");
  for(const fr of [true,false]){
    const t=siteWhy(trailing,"SYNTH",fr);
    ok(`the letters refusal has a ${fr?"French":"English"} sentence naming the letter`,
       /N/.test(t)&&t.length>80,t.slice(0,70));
  }
}

G("An ambiguous window has no repair prediction");
/* Found by the same review: baeOOF("N".repeat(60),30) returned 64.91. The
 * enumeration compares substrings, so N matches N and the scoring step gives
 * those positions the weight of a real A/T pair - a confident number built
 * out of assembly gap. scanPAM refuses a spacer containing N, but says
 * nothing about the 60 nt of flank baeOOF reads, which is where a reference
 * gap actually appears. */
{
  const {baeOOF}=await import("../js/bio/seq.js");
  ok("a window that is all N scores nothing instead of 64.91",
     baeOOF("N".repeat(60),30)===null,baeOOF("N".repeat(60),30));
  const clean="ACGTTGCATGCAATGCCATGGACTTGCAAG"+"TTGCAATGCATGCATGGCATTGCAAGTTCA";
  ok("...while a clean window of the same size still scores",
     typeof baeOOF(clean,30)==="number",baeOOF(clean,30));
  ok("...and a single N anywhere in that window is enough to withhold it",
     baeOOF(clean.slice(0,5)+"N"+clean.slice(6),30)===null,"");
}

G("One bond, two strands: the cut coordinate cannot depend on which side found it");
/* Found by an outside review of js/bio/, and it had been wrong since the
 * scanner was written. scanPAM mapped the reverse-strand cut with n-1-k, the
 * reflection a BASE index needs. cutLocal is not a base: it is the boundary
 * BEFORE base cutLocal - for SpCas9 the gap between protospacer bases 16 and
 * 17, three from the PAM - and reflecting a boundary takes n-k.
 *
 * Every minus-strand cut the site published was therefore one base to the
 * left of the bond the nuclease actually breaks. identifySite carried the
 * same formula, and verify.js - the independent harness - reproduced it from
 * its own derivation, so all three agreed and a round trip through any of
 * them proved nothing. That is the shape of defect this file's MIRROR DEBT
 * header is about.
 *
 * What settles it needs no external authority and no convention argument:
 * build a sequence holding ONE phosphodiester bond reachable from both
 * strands, and the two guides must name the same cut. They named 17 and 16.
 *
 *   plus : spacer [0..19], PAM AGG at [20..22] -> cuts between 16 and 17
 *   minus: spacer [14..33], PAM CCA at [11..13] -> the same gap, from the
 *          other side (RC("CCA") is TGG, so its PAM reads NGG on the minus
 *          strand, and 14+20-17 = 17)
 */
{
  const {scanPAM, identifySite}=await import("../js/bio/nucleases.js");
  const seq="ATATATATATA"+"CCA"+"TATTAT"+"AGG"+"TATATATATAT"+"TTT";
  const hits=scanPAM(seq,0,0,seq.length,"wt");
  const plus=hits.find(h=>h.strand==="+"), minus=hits.find(h=>h.strand==="-");
  ok("the fixture offers the same bond from both strands",!!plus&&!!minus,
     JSON.stringify(hits.map(h=>[h.strand,h.cut])));
  ok("...and the scanner names one cut for it, not two",
     plus&&minus&&plus.cut===minus.cut,
     JSON.stringify({plus:plus&&plus.cut,minus:minus&&minus.cut}));
  ok("...at the gap three bases from the PAM, which is where SpCas9 cuts",
     plus&&plus.cut===17,plus&&plus.cut);
  /* identifySite is the inverse and carried the same formula, so it is asked
     the same question rather than trusted to agree. */
  ok("...and identifySite agrees with the scanner on both strands",
     plus&&minus
     &&identifySite(seq,plus.spacer).cut===plus.cut
     &&identifySite(seq,minus.spacer).cut===minus.cut,
     JSON.stringify({p:plus&&identifySite(seq,plus.spacer).cut,
                     m:minus&&identifySite(seq,minus.spacer).cut}));
  /* The independent harness must not reproduce the bug either. */
  const vsrc=readFileSync("verify.js","utf8");
  ok("...and verify.js reflects a boundary, not a base",
     /psFwd - z\.cut \+ 1/.test(vsrc),"verify.js checkGuide still uses psFwd - z.cut");
}

G("Build stamp: a result can be attributed to the code that produced it");
/* The whole point of a build id is that it is never stale. Checked by
   recomputing it here, so a source change that ships unstamped fails rather
   than publishing a workbook that names the wrong version. */
{
  /* HOW a tool decides it was run directly, which is not a detail: the
     obvious spelling, `file://` concatenated onto process.argv[1], is true on
     Linux and false on Windows, where argv[1] is C:\Users\...\x.mjs and
     import.meta.url is file:///C:/Users/.../x.mjs. The guard then fails, the
     script's whole body is skipped, and it exits 0 having done nothing.
     stamp.mjs carried exactly that for the life of this repository: every
     build id here was written on Linux, and on the Windows checkout
     `node tools/stamp.mjs` had never once written the file. It surfaced as
     "...and matches the current source" failing with no way to re-stamp.
     A build step that silently no-ops and exits 0 is worse than one that
     crashes, so the rule is stated rather than the instance: no tool in this
     repository builds a file:// URL by hand. pathToFileURL exists for it. */
  {
    const strip=t=>t.replace(/\/\*[\s\S]*?\*\//g,"").replace(/(?<!:)\/\/[^\n]*/g,"");
    const scan=d=>readdirSync(d,{withFileTypes:true}).flatMap(e=>
      e.isDirectory()?scan(d+"/"+e.name):(/\.(mjs|js)$/.test(e.name)?[d+"/"+e.name]:[]));
    const files=scan("tools").concat(scan("js"));
    ok("the tool scan found files to look at",files.length>20,files.length);
    const hand=files.filter(f=>/file:\/\/\$\{|"file:\/\/"\s*\+|'file:\/\/'\s*\+/
      .test(strip(readFileSync(f,"utf8"))));
    ok("no tool builds a file:// URL by hand, which is wrong on Windows",
       hand.length===0,
       hand.join(", ")+" - use pathToFileURL(p).href, or fileURLToPath to go the other way");
    const stamp=readFileSync("tools/stamp.mjs","utf8");
    ok("...and stamp.mjs asks pathToFileURL whether it was run directly",
       /pathToFileURL\(process\.argv\[1\]\)\.href/.test(stamp)
       &&/import\s*\{[^}]*pathToFileURL[^}]*\}\s*from\s*"url"/.test(stamp),"");
  }
  const want=buildHash(), have=storedVersion();
  ok("js/version.js exists and parses",!!have,have);
  ok("...and matches the current source",have&&have.build===want,{stored:have&&have.build,source:want});
  ok("...with a plausible date",!!have&&/^20\d\d-\d\d-\d\d$/.test(have.date),have&&have.date);
  /* The human version is what someone cites in a methods section; the build
     is what pins the exact code. Both are needed, and the human one must have
     exactly one home - package.json - or it becomes the next number that
     drifts away from what it describes. */
  ok("the released version is semver",!!have&&/^\d+\.\d+\.\d+$/.test(have.version),have&&have.version);
  ok("...and matches package.json, its only home",have&&have.version===pkgVersion(),
     {stored:have&&have.version,pkg:pkgVersion()});
  /* The point is that no DISPLAYED version is typed out; the one literal
     allowed is the "0.0.0" sentinel that means no release has been declared,
     and comments are not code. */
  {
    const appCode=readFileSync("js/app.js","utf8")
      .replace(/\/\*[\s\S]*?\*\//g,"").replace(/(?<!:)\/\/[^\n]*/g,"");
    const vers=(appCode.match(/\d+\.\d+\.\d+/g)||[]).filter(v=>v!=="0.0.0");
    ok("no version number is written out in app.js",vers.length===0,vers);
    ok("...and the only literal is the unreleased sentinel",
       (appCode.match(/"0\.0\.0"/g)||[]).length<=1);
  }
  /* Every sheet has to carry it, or the one the user actually keeps is the
     one without provenance. */
  const exp=readFileSync("js/io/export.js","utf8");
  const builders=(exp.match(/fr\?"Outil":"Tool"/g)||[]).length;
  const stamped=(exp.match(/fr\?"Version du site":"Site version"/g)||[]).length;
  ok(`all ${builders} export sheets carry the version`,builders>0&&stamped===builders,{builders,stamped});
  ok("...and the export date",(exp.match(/"Exported on"/g)||[]).length===builders);
  /* The one file a colleague actually receives is the project workbook, and it
     was the one with no version at all. The wording is shared, so the per-tab
     sheets and the project summary can never say it differently. */
  ok("...and the project workbook says it too",
     /versionLabel\(\)/.test(readFileSync("js/io/project.js","utf8"))
     &&/fr\?"Version du site":"Site version"/.test(readFileSync("js/io/project.js","utf8")));
  ok("...from one shared expression, not a copy per sheet",
     (exp.match(/export function versionLabel/g)||[]).length===1
     &&(exp.match(/VERSION\.build/g)||[]).length===1);
  ok("...and a released version shows as v1.0.0, not as a bare build",
     /^v1\.0\.0 build [0-9a-f]{10} \(\d{4}-\d{2}-\d{2}\)$/.test(versionLabel()),versionLabel());
  ok("the footer has somewhere to show it",/id="f-build"/.test(readFileSync("index.html","utf8")));
  /* ...and the two documents that DESCRIBE the footer have to move with it.
     Both said "the footer shows only the version" for as long as that was
     true, and stayed behind the moment the build was put back on screen -
     the same defect class tools/prose.mjs exists for, in the one place it
     cannot see, because it scans JS and these are Markdown and YAML.
     The assertion is two-way: it compares what the code does with what the
     documents claim, so dropping the build from the footer without rewriting
     them fails exactly as loudly as adding it did. */
  {
    const src=readFileSync("js/app.js","utf8");
    const blk=src.slice(src.indexOf("const rel=VERSION.version"),
                        src.indexOf("if(e) e.textContent=label;"));
    const onScreen=/VERSION\.build/.test(blk)&&/rel\?/.test(blk)&&/\$\{stamp\}/.test(blk);
    const claims=f=>{
      const t=readFileSync(f,"utf8").replace(/\s+/g," ");
      return /footer[^.]{0,200}build/i.test(t)&&!/footer[^.]{0,60}only the version/i.test(t);
    };
    ok("the footer shows the build, and both documents that describe it say so",
       onScreen===(claims("README.md")&&claims("CITATION.cff")),
       {onScreen,readme:claims("README.md"),cff:claims("CITATION.cff")});
  }

G("what a contributor is told, and where");
/* A rule about money is only worth writing down before there is anyone to
 * argue with about it. The site takes donations and the repository takes
 * contributions, and the two meet the first time someone who has written part
 * of the tool looks at the Dons tab. Saying it in the repository alone is not
 * enough: a contributor reads the site long before they read CONTRIBUTING.md.
 * So it is said in both places, in both languages, and the assertion is that
 * the two places agree - drop it from either and this fails. */
{
  const contrib=readFileSync("CONTRIBUTING.md","utf8");
  const sharedEN=/not shared between contributors/i.test(contrib);
  const sharedFR=/ne sont pas partagés entre les contributeurs/i.test(contrib);
  ok("CONTRIBUTING.md says where donations go, in both languages",
     sharedEN&&sharedFR,{sharedEN,sharedFR});
  const site=[T.fr["d-p3"]||"",T.en["d-p3"]||""];
  ok("...and the Dons tab says the same, in both languages",
     /ne sont pas partagés entre les contributeurs/i.test(site[0])
     &&/not shared between contributors/i.test(site[1]),site);
  ok("...and the French the page paints matches the dictionary",
     readFileSync("index.html","utf8").includes(T.fr["d-p3"]),
     (T.fr["d-p3"]||"").slice(0,60));
  /* And the licence a contributor is asked to agree to has to BE the project's
     licence. tools/test.mjs:3706 and :3719 already pin LICENSE and
     package.json to Apache-2.0, and :3429 pins CITATION.cff, so nothing here
     repeats that - an assertion that cannot fail on its own is noise. What
     nothing covered is CONTRIBUTING.md, which is the one of the four a
     contributor actually reads before agreeing to anything, and which would
     have gone on naming Apache-2.0 for as long as nobody noticed.
     The table is the forcing function: an SPDX id it does not know fails on
     purpose, so changing the licence means saying here what the new one is
     called in prose, rather than discovering later that the contribution
     terms still name the old one. */
  /* Patterns are SOURCE STRINGS, not literals, and a fresh RegExp is built
     for each use. The first cut of this block kept /g literals and called
     .test() on one after .match() had already walked it: with /g, test()
     resumes from lastIndex, so the same pattern that had just matched
     returned false. It failed on its first run, which is the only reason it
     was not shipped as a check that silently passes.
     The spelling is loose on purpose. README says "Apache License, Version
     2.0" and CONTRIBUTING.md says "Apache License 2.0" - both name the
     licence, and a rule that insists on one house spelling is a rule about
     punctuation, not about the licence. */
  const SPDX={
    "Apache-2.0":       "Apache License,? (?:Version )?2\\.0",
    "GPL-3.0-only":     "GNU General Public License,? (?:Version )?v?3",
    "GPL-3.0-or-later": "GNU General Public License,? (?:Version )?v?3",
    "MIT":              "MIT License"};
  const pkg=JSON.parse(readFileSync("package.json","utf8")).license;
  const named=(text)=>(text.match(new RegExp(SPDX[pkg],"g"))||[]).length;
  ok("the licence the project declares is one this check can verify",
     !!SPDX[pkg],pkg+" - add its prose spelling to the SPDX table in this block");
  if(SPDX[pkg]){
    ok("...and it is named in both language sections of CONTRIBUTING.md",
       named(contrib)>=2,{licence:pkg,times:named(contrib)});
    /* The README's Licence section is the place a reader reaches first, and
       it ARGUES for the choice - so on the day the choice changes it is the
       paragraph most likely to be left arguing for the old one. */
    const readme=readFileSync("README.md","utf8");
    const sec=readme.slice(readme.indexOf("## Licence"),readme.indexOf("## Status"));
    ok("...and in the README's Licence section",
       sec.length>0&&named(sec)>=1,
       {licence:pkg,times:named(sec),section:sec.slice(0,70).replace(/\n/g," ")});
  }
}
  ok("...and app.js fills it in",/VERSION\.build/.test(readFileSync("js/app.js","utf8")));
  /* WHAT the hash covers, which is the part that was wrong. stamp.mjs walked
     js/, css/ and index.html; tools/deploy.mjs uploaded those AND data/ and
     vendor/. So data/forecast-theta.json - 162 kB of FORECasT weights, which
     decide every repair-outcome prediction - and vendor/xlsx.bundle.js, which
     decides what the workbook contains, sat outside the identifier printed in
     that workbook as the provenance of its numbers. Replace the weights and
     two contradicting workbooks carry the same build id.
     Stated as a rule rather than as "data/ is in the list": the two sides now
     read ONE whitelist, tools/shipping.mjs, so the next data file is covered
     the day it is added rather than the day someone remembers. */
  {
    const want=hashed().filter(f=>f!=="js/version.js").sort();
    ok("the hash covers exactly what the deploy ships and can change a result",
       JSON.stringify(sourceFiles())===JSON.stringify(want),
       {missing:want.filter(f=>!sourceFiles().includes(f)),
        extra:sourceFiles().filter(f=>!want.includes(f))});
    /* One whitelist. A second copy in deploy.mjs is how they drifted apart in
       the first place, so the absence of one is the assertion. */
    const dep=readFileSync("tools/deploy.mjs","utf8");
    ok("...and the deploy reads that same list rather than keeping its own",
       /from "\.\/shipping\.mjs"/.test(dep)
       &&!/const\s+(ROOT_FILES|TREES|SERVED)\s*=/.test(dep),"");
    /* Every tree the deploy uploads that holds result-bearing files is
       represented, computed from the tree list rather than named here. */
    const absent=TREES.filter(d=>{
      const mine=shippedFiles().filter(f=>f.startsWith(d+"/")&&HASHED.has(ext(f)));
      return mine.length>0 && !mine.some(f=>sourceFiles().includes(f));
    });
    ok("...so no uploaded tree is missing from it",absent.length===0,absent.join(", "));
    ok("...including the two that were",
       sourceFiles().includes("data/forecast-theta.json")
       &&sourceFiles().includes("vendor/xlsx.bundle.js"),"");
    /* And the other way: a build id that moves when a licence gains a comma
       is one nobody trusts, so the kinds that ship but cannot change a number
       stay out. */
    const inert=sourceFiles().filter(f=>!HASHED.has(ext(f)));
    ok("...and nothing that ships without being able to change a result",
       inert.length===0,inert.join(", "));
    ok("the two sets are different sizes, or the split asserts nothing",
       hashed().length<shippedFiles().length,{hashed:hashed().length,shipped:shippedFiles().length});
    /* SERVED must stay a superset of HASHED, or hashed() silently returns
       files the deploy refuses to upload. */
    ok("every hashable kind is a kind the site serves",
       [...HASHED].every(e=>SERVED.has(e)),[...HASHED].filter(e=>!SERVED.has(e)).join(", "));
    ok("index.html is in the hash and is a root file, not a walked one",
       sourceFiles().includes("index.html")&&ROOT_FILES.includes("index.html"));
    /* The generated file explains itself to whoever opens it in a folder two
       years from now, and that sentence said "every js, css and html source
       file" for as long as the hash was wrong - it stayed wrong for a while
       after the hash was fixed, because nothing checked it. If the header
       names kinds of file at all, it must name the ones actually hashed. */
    {
      const head=(readFileSync("js/version.js","utf8").match(/\/\*[\s\S]*?\*\//)||[""])[0];
      /* Not \bjson\b: a dot is a word boundary, so "package.json" in the line
         above would match and the check could never fail. The kinds are being
         NAMED here, not referred to as part of a filename. */
      const named=[...SERVED].filter(e=>new RegExp("(^|[^.\\w])"+e+"\\b").test(head));
      ok("the generated header names the kinds it hashes, or names none",
         named.length===0||[...HASHED].every(e=>named.includes(e)),
         {named,hashed:[...HASHED]});
      ok("...and claims no kind it leaves out",
         named.every(e=>HASHED.has(e)),named.filter(e=>!HASHED.has(e)).join(", "));
    }
  }
  /* version.js must not hash itself, or stamping would never settle. */
  ok("version.js is excluded from its own hash",
     !readFileSync("tools/stamp.mjs","utf8").includes("out.push(VERSION_FILE)"));
}

G("scanPAM: the window is half-open, like every coordinate fed to it");
/* flow.js passes min(exon.end, cdsEnd) - an exclusive end - and excision.js
   passes an inclusive one and now adds 1. With cut<=exEnd, exactly one guide
   per exon per strand (the one cutting on the first base after the exon) was
   returned as exonic and scored with the exonic out-of-frame model. */
{
  /* A random fixture is not enough: it only catches the boundary guide if one
     happens to exist. This plants exactly one, and nothing else. An all-A
     sequence carries no GG, so the single AGG at 1503 is the only PAM; with
     cut = spacerStart+17 that guide cuts precisely on 1500. */
  const seq="A".repeat(1503)+"AGG"+"A".repeat(1494);
  ok("the fixture holds exactly one PAM",scanPAM(seq,0,0,seq.length,"wt").length===1);
  const onCut=scanPAM(seq,0,0,seq.length,"wt")[0];
  ok("...and it cuts exactly on 1500",onCut.cut===1500,onCut.cut);
  ok("a half-open window ending at 1500 excludes it",
     scanPAM(seq,0,1000,1500,"wt").length===0,scanPAM(seq,0,1000,1500,"wt").map(g=>g.cut));
  ok("a window ending at 1501 includes it",
     scanPAM(seq,0,1000,1501,"wt").length===1);
  ok("the window's first coordinate is included",
     scanPAM(seq,0,1500,1501,"wt").length===1);
}

G("Guide check: the nuclease decides the geometry, not SpCas9 forever");
/* Round trip: scanPAM derives spacer, PAM and cut independently. Every guide
   it finds must be rediscovered by guideGeom from the spacer alone, with the
   same PAM and the same cut coordinate, on both strands and for all seven
   nucleases. Hard-coded dna.slice(pos+20,pos+23) / pos+17 passes this for
   SpCas9 only. */
let gRng=123456789;
const gRnd=()=>((gRng=(gRng*1103515245+12345)&0x7fffffff)/0x7fffffff);
const DNA=Array.from({length:4000},()=>"ACGT"[Math.floor(gRnd()*4)]).join("");
for(const key of Object.keys(NUCLEASES)){
  const hits=scanPAM(DNA,0,0,DNA.length);
  const found=scanPAM(DNA,0,0,DNA.length,key);
  let checked=0, bad=[];
  for(const h of found){
    // Only round-trip spacers that occur once, else "first occurrence" wins.
    if(allIdx(DNA,h.spacer).length+allIdx(DNA,RC2(h.spacer)).length!==1) continue;
    const g=guideGeom(DNA,h.spacer,key);
    checked++;
    if(!g) { bad.push(h.spacer+": not found"); continue; }
    if(g.pam!==h.pam) bad.push(`${h.spacer}: pam ${g.pam} vs ${h.pam}`);
    else if(g.cutLocal!==h.cut) bad.push(`${h.spacer}: cut ${g.cutLocal} vs ${h.cut}`);
    else if(!g.validPam) bad.push(h.spacer+": its own PAM rejected");
    else if((g.plus?"+":"-")!==h.strand) bad.push(h.spacer+": strand");
    if(bad.length>3) break;
  }
  ok(`${NUCLEASES[key].label}: ${checked} guides round-trip through guideGeom`,
     checked>5&&bad.length===0, bad.join(" | "));
  void hits;
}
ok("a spacer absent from the sequence returns null",guideGeom(DNA,"GGGGGGGGGGGGGGGGGGGG","wt")===null
   ||allIdx(DNA,"GGGGGGGGGGGGGGGGGGGG").length>0);
eq("allIdx finds every occurrence, overlaps included",
   [allIdx("AAAA","AA").length,allIdx("ACGT","ACGT").length,allIdx("ACGT","TTT").length],[3,1,0]);

G("Guide check: T runs follow delivery, as gates() already does");
const cellChip=(cls,txt)=>cls+":"+txt;
ok("T3 is clean whatever the delivery",/c-pass/.test(tRunCell(3,true,false,cellChip)));
ok("T4 under U6 warns, never fails",/c-warn/.test(tRunCell(4,true,false,cellChip)));
ok("T5 under U6 warns, never fails",/c-warn/.test(tRunCell(5,true,false,cellChip)));
ok("T6 under U6 fails",/c-fail/.test(tRunCell(6,true,false,cellChip)));
ok("T8 in RNP never fails",!/c-fail/.test(tRunCell(8,false,false,cellChip)));
/* The whole point: the thresholds here must be the ones gates() applies, or
   the Design tab and this tab disagree about the same spacer. */
for(const t of [3,4,5,6,7]){
  const sp="A".repeat(20-t)+"T".repeat(t);
  const g={spacer:sp,pam:"TGG"}; gates(g,{deliv:"u6",nuc:"wt"});
  const cell=tRunCell(tRun(sp),true,false,cellChip);
  ok(`T${t}: gates and the guide-check table agree`,
     (g.fails.length>0)===/c-fail/.test(cell),`gates ${JSON.stringify(g.fails)} vs ${cell}`);
}

G("Excision: the deletion window cannot exclude the only possible deletion");
let impossible=[];
for(let len=30;len<=3000;len+=1){
  const w=delWindow(len);
  if(minPossibleDel(len)>w.max) impossible.push(len);
}
ok("no exon length is made impossible by the upper bound",impossible.length===0,
   `${impossible.length} lengths impossible, first ${impossible[0]}`);
/* And the fixed 900 ceiling it replaced did exclude them - the regression this
   guards against, stated as a number rather than an opinion. */
const flatFail=[];
for(let len=30;len<=3000;len+=1) if(minPossibleDel(len)>900) flatFail.push(len);
ok("a flat 900 bp ceiling would exclude every exon above 840 bp",
   flatFail.length>0&&flatFail[0]===841,`first excluded ${flatFail[0]}`);
eq("small exons keep exactly the old window",
   [delWindow(200).min,delWindow(200).max,delWindow(640).max],[150,900,900]);
ok("the window only ever widens, never narrows",
   [100,500,840,841,2000].every(l=>delWindow(l).max>=900));

G("Every CSS variable the stylesheet uses is one the tokens define");
/* A var() naming a token that does not exist falls back to nothing and the
   rule silently does not apply - no error, no warning, just a control with no
   background. Written after styling a remove button with --bg-soft, which
   looks exactly like the --surface-2 that exists and is not it. */
{
  const tokens=readFileSync("css/tokens.css","utf8");
  const app=readFileSync("css/app.css","utf8");
  const defined=new Set([...tokens.matchAll(/(--[a-z0-9-]+)\s*:/g)].map(m=>m[1]));
  ok("the token file defines a palette",defined.size>10,defined.size);
  const used=[...new Set([...app.matchAll(/var\((--[a-z0-9-]+)/g)].map(m=>m[1]))];
  const missing=used.filter(v=>!defined.has(v));
  ok("...and app.css names no variable the tokens do not define",
     missing.length===0,missing);
  ok("...checked against a real list, not an empty one",used.length>10,used.length);
}

G("The exon is judged where the ordering decision is made");
/* The Design tab chose an exon, ranked the guides inside it, and said nothing
   about the exon. Reported on HMMR exon 18: the exon table flagged it risky at
   step 2, the conclusion at step 5 read "Commandez les choix n° 1 à 3", and
   the SAME guide pasted into the guide-check tab came back "Inutilisable tel
   quel" - the two tabs contradicting each other on whether the experiment can
   work at all. These judgements apply identically to every guide inside one
   exon, which is why they never entered the ranking, and is exactly why the
   ranking could not be the only thing on screen. */
{
  const {exonWords}=await import("../js/core/i18n.js");
  const ok3=(name,exon,nb,nr)=>{
    for(const fr of [true,false]){
      const w=exonWords(exon,fr);
      ok(`${name} (${fr?"fr":"en"}): ${nb} blocking, ${nr} reservation(s)`,
         w.blocking.length===nb&&w.reservations.length===nr,
         {b:w.blocking.length,r:w.reservations.length,first:(w.blocking[0]||w.reservations[0]||"").slice(0,60)});
    }
    const f=exonWords(exon,true), e=exonWords(exon,false);
    ok(`${name}: both languages, and not the same text twice`,
       f.blocking.every((t,i)=>t!==e.blocking[i])&&f.reservations.every((t,i)=>t!==e.reservations[i]));
  };
  ok3("a cut outside any exon",null,1,0);
  ok3("an untranslated exon",{cl:0,frac:1,pos:.5,mod3:true,nmdRisk:false},1,0);
  /* HMMR exon 18, the case reported: the last exon, 99 % of the CDS. */
  ok3("the NMD-escape zone at the end of the CDS",
      {cl:300,frac:0.82,pos:0.99,mod3:true,nmdRisk:true,nTx:9,nTot:11},1,1);
  ok3("a clean mid-CDS exon",{cl:300,frac:1,pos:0.4,mod3:false,nmdRisk:false,nTx:11,nTot:11},0,1);
  ok3("an exon with nothing to say",{cl:300,frac:1,pos:0.4,mod3:true,nmdRisk:false,nTx:11,nTot:11},0,0);

  /* One function, two callers: the tabs cannot word it differently or
     disagree about which judgement blocks. */
  const gg=readFileSync("js/tabs/guide.js","utf8"), rr=readFileSync("js/ui/render.js","utf8");
  ok("the guide-check tab reads those judgements from the shared function",
     /exonWords\(exon,fr\)/.test(gg)&&!/if\(exon\.nmdRisk\) bl\.push/.test(gg));
  ok("...and so does the Design tab's conclusion",/exonWords\(S\.exon,fr\)/.test(rr));
  /* ...and it is said BEFORE the order is given. A blocker read after
     "Commandez les choix n° 1 à 3" is a blocker read too late. */
  /* The order line counts what EXISTS, not what was asked for. It read
     "Commandez les choix n° 1 à ${S.cfg.n}" whatever survived, so an exon
     yielding two guides out of three requested told the reader to order a
     choice n° 3 that is not in the table - with the note just below correctly
     saying "Seulement 2 guides exploitables sur les 3 demandés". Two
     sentences on one screen disagreeing about what exists. */
  {
    const code=rr.replace(/\/\*[\s\S]*?\*\//g,"");
    ok("the order line counts the guides that are there, not the ones requested",
       /const nOrder=Math\.min\(S\.cfg\.n,nOk\);/.test(code)
       &&!/Commandez les choix n\u00b0 1 \u00e0 \$\{S\.cfg\.n\}/.test(code),
       (code.match(/Commandez les choix[^`]{0,30}/)||[])[0]);
    ok("...and says nothing to order when nothing survived",
       /if\(!nOrder\) return "";/.test(code));
    /* A list of one has no spare, and a remark about rejected guides is for a
       reader who can see some. */
    for(const [what,re] of [
        ["the singular form",/Commandez le choix n\u00b0 1\.|Order choice 1\./],
        ["the no-spare sentence",/seul guide retenu ici|only guide kept here/],
        ["the rejected-guide remark, gated",/outRows\.length\s*\n?\s*\?/]])
      ok(`...${what} is there`,re.test(code)||re.test(rr),null);
  }

  /* An exon in the NMD-escape zone is not the same kind of wrong as a cut in
     an untranslated region. The last exon is a deliberate target when the aim
     is a truncated protein rather than a silenced gene, so the note states
     that trade-off and leaves the decision to the reader; a UTR cut has no
     such case - nothing is gained, the protein is untouched - and the
     sentence stays directive. Gated on cl>0 so the two cannot be confused.
     Measured in Chrome: exon 18 of HMMR shows it, the same exon forced to
     cl=0 does not, and the directive survives both. */
  {
    const code=rr.replace(/\/\*[\s\S]*?\*\//g,"");
    ok("a deliberate C-terminal truncation is offered only where it is possible",
       /if\(!bad\|\|!\(S\.exon\.cl>0&&S\.exon\.nmdRisk\)\) return "";/.test(code),
       (code.match(/if\(!bad[^\n]*/)||[])[0]);
    for(const [lang,re] of [["fr",/choix d\u00e9fendable/],["en",/defensible choice/]])
      ok(`...and that sentence exists in ${lang}`,re.test(rr));
    /* ...while the instruction to pick another exon is not softened away: a
       knockout on this exon still does not work. */
    for(const [lang,re] of [["fr",/Pour une extinction, choisissez-en un autre/],
                            ["en",/For a knockout, pick another one/]])
      ok(`...without dropping the knockout instruction in ${lang}`,re.test(rr));
  }

  {
    /* Compared on the CODE, comments stripped: the comment explaining this
       very change quotes "Commandez les choix" above the call, so the naive
       indexOf found the explanation instead of the note and failed on correct
       placement. */
    const code=rr.replace(/\/\*[\s\S]*?\*\//g,"");
    ok("...above the line that tells the reader what to order",
       code.indexOf("exonWords(S.exon,fr)")>=0
       &&code.indexOf("exonWords(S.exon,fr)")<code.indexOf("Commandez les choix"),
       {exon:code.indexOf("exonWords(S.exon,fr)"),order:code.indexOf("Commandez les choix")});
  }
}

G("Sanger pairs are exported by choice, like the RT-qPCR ones");
/* The RT-qPCR tab let the reader tick which pairs leave in the file; this one
   exported all of them with no say in the matter - the same errand with two
   different answers. The ticks are kept in S.primers.chosen rather than read
   out of the DOM by the exporter, because js/io/export.js builds this sheet
   and a builder that reaches into one tab's markup cannot be tested without a
   browser. */
{
  const {sheetFor}=await import("../js/io/export.js");
  const {S:ST}=await import("../js/core/state.js");
  const mk=n=>({F:{seq:"A".repeat(20+n),tm:54+n,gc:40+n},R:{seq:"T".repeat(20+n),tm:54+n,gc:42+n},
                amp:600+n*50,toCut:180+n});
  const base={gene:"HMMR",species:"hg38",chrom:"chr5",winA:1000,cut:50,plus:true,
              spacer:"TGAAGCTGCAGGTCACCCAA",pol:"q5",picked:[mk(0),mk(1),mk(2)],
              sep:91,independent:true,site:null};
  const lang=ST.lang; ST.lang="fr";
  const pairsIn=sh=>[...new Set(sh.aoa.filter(r=>typeof r[0]==="number").map(r=>r[0]))];
  const ctxOf=sh=>(sh.aoa.find(r=>/Paires export/.test(String(r[0])))||[])[1];

  ST.primers={...base};
  ok("with no selection recorded, every pair is exported",
     pairsIn(sheetFor("primers")).join()==="1,2,3");
  ST.primers={...base,chosen:[1]};
  {
    const sh=sheetFor("primers");
    /* The numbering follows the SCREEN. Filtering with the loop index would
       renumber pair 2 as pair 1 in the file, and the workbook would disagree
       with the page about which oligo is which - the one thing a primer sheet
       must not do. */
    ok("...ticking one pair exports that pair, under its own number",
       pairsIn(sh).join()==="2",pairsIn(sh));
    ok("...and the context block says which pairs went in",ctxOf(sh)==="2",ctxOf(sh));
  }
  ST.primers={...base,chosen:[0,2]};
  ok("...a gap in the selection does not renumber what is left",
     pairsIn(sheetFor("primers")).join()==="1,3");
  ST.primers={...base,chosen:[]};
  {
    const sh=sheetFor("primers");
    /* Refused, and the refusal carries where to say so. The shared export
       path used to return silently on a null sheet, so the button would have
       looked broken. */
    ok("...and an empty selection is refused rather than exported empty",
       !!sh&&sh.error==="pick"&&sh.status==="stP",sh);
  }
  ok("the shared export path answers that refusal instead of doing nothing",
     /sh\.error==="pick"/.test(readFileSync("js/app.js","utf8")));
  /* The ticks are rendered FROM state: renderPrimers runs again on a language
     switch, and a hard-coded `checked` would silently re-tick every pair and
     export what the reader had just excluded. */
  {
    const t=readFileSync("js/tabs/primers.js","utf8");
    ok("the ticks are drawn from state, so a language switch keeps them",
       /* The hard-coded form is `data-pair="${i}" checked`; the conditional
          one writes " checked" from P.chosen. Looking for the word alone
          found the conditional's own string and failed on correct code. */
       /class="ppick"/.test(t)
       &&!/data-pair="\$\{i\}"\s+checked/.test(t)
       &&/P\.chosen\.indexOf\(i\)>=0\?" checked":""/.test(t));
    ok("...and the tab records them where the exporter looks",
       /S\.primers\.chosen=idx/.test(t));
  }
  ST.lang=lang; ST.primers=null;
}

G("the project workbook's primer sheets honour the per-pair selection");
/* Confirmed from a user's exported workbook. The project builders did
 * X.picked.forEach and emitted every computed pair, while the Resume order
 * block (leadPair, which reads .chosen) named only the pair the reader kept -
 * so one file said "order pair 1 only" on its Resume and listed all three on
 * the detail sheets. Same defect class as the 24 November fix, which taught
 * the summary about .chosen and left the sheet builders emitting everything.
 * The contract: .chosen absent -> every pair (back-compat); [] -> omit the
 * sheet; [i,...] -> only those, under their ORIGINAL numbers, with the
 * colouring following the surviving rows. Stated as the rule, not one case. */
{
  const {S:ST}=await import("../js/core/state.js");
  const {projectSheets:PS}=await import("../js/io/project.js");
  const keep={cfg:ST.cfg,primers:ST.primers,qpcr:ST.qpcr,exc:ST.exc,final:ST.final,
              guides:ST.guides,lang:ST.lang};
  const P=s0=>({seq:s0,tm:60,gc:50,run:2,clamp:true,ok:true});
  const mk=n=>({F:P("ACGTGGCATTACCGAGTT"+["CA","GA","TA"][n]),
                R:P("TCAGGTTACCAGCATTGC"+["AC","GC","TC"][n]),
                amp:500+n,toCut:150+n,independent:true});
  const qpair=n=>({F:P("CCATGGTACCGATTACGG"+["TA","CA","GA"][n]),
                   R:P("GGTACCATGGCTTAACCG"+["TA","CA","GA"][n]),amp:120+n,
                   J:{leftExon:4,rightExon:5},spanning:true,gBlock:true,run3:0,
                   dCut:30,independent:true});
  const sangerSheet=()=>PS().find(x=>/Sanger primers/.test(x.name));
  const qpcrSheet=()=>PS().find(x=>/qPCR primers/.test(x.name));
  const pairsIn=sh=>sh?[...new Set(sh.aoa.filter(r=>typeof r[0]==="number").map(r=>r[0]))].join():null;
  /* paint r is a 0-based aoa row index (paintSheet feeds it to encode_cell),
     so the painted row is aoa[r], and this reads the pair number it carries. */
  const paintedRows=sh=>[...new Set(sh.paint.filter(x=>x.c===1).map(x=>sh.aoa[x.r][0]))].join();
  const sBase={gene:"TP53",species:"hg38",spacer:"ACGTACGTACGTACGTACGT",pol:"q5"};
  const qBase={gene:"TP53",species:"hg38",spacer:"ACGTACGTACGTACGTACGT",chem:"sybr"};
  try{
    ST.lang="en"; ST.cfg={gene:"TP53",species:"hg38"}; ST.final=[]; ST.guides=[]; ST.exc=null;

    /* ---- Sanger sheet ---- */
    ST.qpcr=null;
    ST.primers={...sBase,picked:[mk(0),mk(1),mk(2)]};
    ok("with no selection recorded, the Sanger sheet carries every pair",
       pairsIn(sangerSheet())==="1,2,3",pairsIn(sangerSheet()));
    ST.primers={...sBase,picked:[mk(0),mk(1),mk(2)],chosen:[]};
    ok("an empty selection omits the Sanger sheet rather than exporting all",
       !sangerSheet(),sangerSheet()&&pairsIn(sangerSheet()));
    ST.primers={...sBase,picked:[mk(0),mk(1),mk(2)],chosen:[1]};
    ok("a partial selection keeps only the ticked pair, under its ORIGINAL number",
       pairsIn(sangerSheet())==="2",pairsIn(sangerSheet()));
    ok("...and the colouring lands on the surviving row, not the unticked positions",
       paintedRows(sangerSheet())==="2",paintedRows(sangerSheet()));
    ST.primers={...sBase,picked:[mk(0),mk(1),mk(2)],chosen:[0,2]};
    ok("...a gap in the selection does not renumber the survivors",
       pairsIn(sangerSheet())==="1,3",pairsIn(sangerSheet()));

    /* ---- qPCR sheet, same rule from the same leadIdx contract ---- */
    ST.primers=null;
    ST.qpcr={...qBase,picked:[qpair(0),qpair(1),qpair(2)]};
    ok("with no selection recorded, the qPCR sheet carries every pair",
       pairsIn(qpcrSheet())==="1,2,3",pairsIn(qpcrSheet()));
    ST.qpcr={...qBase,picked:[qpair(0),qpair(1),qpair(2)],chosen:[]};
    ok("an empty qPCR selection omits the qPCR sheet",
       !qpcrSheet(),qpcrSheet()&&pairsIn(qpcrSheet()));
    ST.qpcr={...qBase,picked:[qpair(0),qpair(1),qpair(2)],chosen:[2]};
    ok("a partial qPCR selection keeps only the ticked pair, under its ORIGINAL number",
       pairsIn(qpcrSheet())==="3",pairsIn(qpcrSheet()));
    ok("...and the qPCR colouring follows the surviving row",
       paintedRows(qpcrSheet())==="3",paintedRows(qpcrSheet()));
  } finally { Object.assign(ST,keep); }
}

G("the buffer preset is named as a buffer, and the Tm caution keys on its values");
/* Live-browser review, Finding A. "Polymerase" (the enzyme, driving cycling
 * and the Ta boost) and this block's preset shared the keys q5/phusion and
 * were wired apart, so picking the Q5 enzyme and leaving the preset on Custom
 * gave a Tm at 0 mM Mg2+ - not Q5's buffer - unwarned. MG_DEFAULT=0 is kept;
 * the fix is the label and the caution, not the default. */
{
  const {bufMismatch}=await import("../js/ui/primer-conc.js");
  const {PCR_PROFILES,MG_DEFAULT,DNTP_DEFAULT}=await import("../js/bio/primers.js");
  const i18n=readFileSync("js/core/i18n.js","utf8");
  /* The preset no longer reads as the enzyme, in either language. */
  for(const k of ["l-pprofile","l-qprofile"]){
    const vals=[...i18n.matchAll(new RegExp('"'+k+'":"([^"]*)"',"g"))].map(m=>m[1]);
    ok(`${k} is defined in both languages`,vals.length===2,vals.join(" | "));
    ok(`...and ${k} names a buffer, not the polymerase`,
       vals.every(v=>/tampon|buffer/i.test(v)&&!/polym/i.test(v)),vals.join(" | "));
  }
  /* The caution is silent exactly when the Tm values ARE the enzyme's buffer,
     and fires naming the enzyme when they are not - keyed on the values, so
     the profile label is irrelevant. */
  ok("an enzyme's own buffer values raise no caution",
     bufMismatch("q5",PCR_PROFILES.q5.mg,PCR_PROFILES.q5.dntp)===""
     &&bufMismatch("phusion",PCR_PROFILES.phusion.mg,PCR_PROFILES.phusion.dntp)==="");
  ok("...a Tm at other values names the enzyme whose buffer it is not",
     bufMismatch("q5",MG_DEFAULT,DNTP_DEFAULT)==="q5");
  ok("...which is exactly the default (0 mM Mg2+) under the Q5 enzyme the review found",
     PCR_PROFILES.q5.mg!==MG_DEFAULT&&bufMismatch("q5",MG_DEFAULT,DNTP_DEFAULT)!=="");
  ok("...and an enzyme with no documented buffer raises nothing, rather than a false alarm",
     bufMismatch("taq",MG_DEFAULT,DNTP_DEFAULT)==="");
  /* Drawn where it belongs: the caution only where pPol exists (Sanger), the
     shared-scope line in both tabs, both redrawn on a language switch. */
  const pc=readFileSync("js/ui/primer-conc.js","utf8");
  ok("the enzyme/buffer caution reads the enzyme control, so it is Sanger-only",
     /\$\("pPol"\)/.test(pc)&&/prefix\+"CondBuf"/.test(pc));
  ok("...and is hidden when there is nothing to warn about",
     /buf\.style\.display=t\?"":"none"/.test(pc));
  const html=readFileSync("index.html","utf8");
  ok("the Sanger block carries the caution element; the qPCR block does not",
     /id="pCondBuf"/.test(html)&&!/id="qCondBuf"/.test(html));
}

G("the conditions box says it is shared by the Sanger and qPCR tabs");
/* Live-browser review, Finding B. Both tabs read the same S.pcrNa/pcrMg/
 * pcrDntp/pcrProfile, so editing Na+ on one silently re-runs the other's
 * design. The sharing is correct and kept; it was only never said. The line
 * must hold in BOTH contexts and name both tabs, in both languages. */
{
  const pc=readFileSync("js/ui/primer-conc.js","utf8");
  const html=readFileSync("index.html","utf8");
  ok("the shared-scope line names both tabs in both languages",
     /onglets Sanger et RT-qPCR/.test(pc)&&/Sanger and RT-qPCR tabs/.test(pc));
  ok("...and is drawn into each tab's conditions block",
     /prefix\+"CondShared"/.test(pc)&&/id="pCondShared"/.test(html)&&/id="qCondShared"/.test(html));
  ok("...and redraws on a language switch, with the caution",
     /redrawConditions=fillAll/.test(pc)&&/sharedNote\(fr\)/.test(pc)&&/bufNote\(fr\)/.test(pc));
}

G("Excision: the fast primer pairing returns exactly what brute force does");
/* Hoisting primerStats out of the inner loop cut a 16.4 s search to 40 ms,
   but it also moved the dimer3 test after the score comparison. That is the
   one step that could change the answer, so it is checked against a
   reference that tests dimer3 first and scores everything, on real primer
   statistics over random sequence. */
{
  const ref=(F,R,{wtMin,wtMax,wtAim})=>{
    let best=null;
    for(const {P:P1,st} of F) for(const {P:P2,e2} of R){
      if(Math.abs(P1.tm-P2.tm)>2) continue;
      if(dimer3(P1.seq,P2.seq)) continue;
      const wt=e2-st+1; if(wt<wtMin||wt>wtMax) continue;
      const ends=(P1.clamp?0:1)+(P2.clamp?0:1)+(P1.run>=4?1.5:0)+(P2.run>=4?1.5:0)
                +(P1.last5>3?1:0)+(P2.last5>3?1:0);
      const sc=Math.abs(P1.tm-P2.tm)*3+Math.abs(wt-wtAim)/100+ends;
      if(!best||sc<best.sc) best={F:P1,R:P2,wt,sc};
    }
    return best;
  };
  let seed=5150, agree=0, found=0;
  const nx=()=>((seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff);
  for(let trial=0;trial<6;trial++){
    const dna=Array.from({length:2600},()=>"ACGT"[Math.floor(nx()*4)]).join("");
    const F=[],R=[];
    for(let e=600;e>420;e--) for(let L=18;L<=26;L++){
      const st=e-L+1; if(st<0) continue;
      const P=primerStats(dna.slice(st,e+1)); if(P.ok) F.push({P,st});
    }
    for(let s2=1300;s2<1480;s2++) for(let L=18;L<=26;L++){
      const e2=s2+L-1; if(e2>=dna.length) continue;
      const P=primerStats(RC2(dna.slice(s2,e2+1))); if(P.ok) R.push({P,e2});
    }
    const opt={wtMin:500,wtMax:1400,wtAim:900};
    const a=bestPair(F,R,opt), b=ref(F,R,opt);
    if(a) found++;
    const same=(!a&&!b)||(a&&b&&a.F.seq===b.F.seq&&a.R.seq===b.R.seq&&a.wt===b.wt);
    if(same) agree++; else ok(`trial ${trial}: fast and brute force disagree`,false,
       {fast:a&&[a.F.seq,a.R.seq,a.wt],ref:b&&[b.F.seq,b.R.seq,b.wt]});
  }
  ok("6 random loci: the hoisted search agrees with brute force every time",agree===6,agree);
  ok("...and the loci were not all empty",found>=4,found);
  /* Measured: dimer3 rejects 1.4 % of candidate pairs and, over 1.58 million
     of them in those six loci, never once rejected the winner. So the random
     loci above cannot tell the two orderings apart - deleting the dimer3 test
     altogether leaves them all green. The case is therefore built: the
     best-scoring pair has complementary 3' ends and MUST be passed over. */
  const cand=(seq,tm)=>({P:{seq,tm,clamp:true,run:1,last5:2},st:0,e2:899});
  const dimerF=cand("AAAAAAAAAAAAAAAAGGGGG",60.0);     // 3' GGGGG
  const dimerR=cand("AAAAAAAAAAAAAAAACCCCC",60.0);     // 3' CCCCC -> anneal
  /* Tm chosen so BOTH straight pairs score 0 and both cross pairs score
     worse, leaving dimer3 as the only thing that can decide the winner. */
  const cleanF=cand("AAAAAAAAAAAAAAAAGATCA",61.0);
  const cleanR=cand("AAAAAAAAAAAAAAAATGCAT",61.0);
  ok("the planted pair really does dimerise",dimer3(dimerF.P.seq,dimerR.P.seq)===true);
  ok("...and the alternative really does not",dimer3(cleanF.P.seq,cleanR.P.seq)===false);
  const F2=[{...dimerF,st:0},{...cleanF,st:0}];
  const R2=[{...dimerR,e2:899},{...cleanR,e2:899}];
  const w=bestPair(F2,R2,{wtMin:500,wtMax:1400,wtAim:900});
  ok("the better-scoring pair is rejected for a 3' dimer, not returned",
     w&&w.F.seq===cleanF.P.seq&&w.R.seq===cleanR.P.seq,w&&[w.F.seq,w.R.seq]);
  /* The next two are PRECONDITIONS ON THE FIXTURE, constant by construction
     over the Tm literals above, and that is the point: they are what rules out
     the conclusion being reached for the wrong reason. Without them, a dTm
     difference could be what rejected the planted pair, and the assertion
     above would pass while dimer3 did nothing. Labelled so nobody reads them
     as evidence about bestPair. */
  ok("fixture precondition: the rejected pair scores at least as well on dTm",
     Math.abs(dimerF.P.tm-dimerR.P.tm)<=Math.abs(cleanF.P.tm-cleanR.P.tm));
  ok("fixture precondition: both cross pairs score strictly worse on dTm",
     Math.abs(dimerF.P.tm-cleanR.P.tm)>0&&Math.abs(cleanF.P.tm-dimerR.P.tm)>0);
}

G("Excision: one screening PCR is shown only when there really is one");
/* Collapsing the three identical primer tables into one is right when the
   search windows overlapped and the same pair won everywhere - and wrong the
   moment two pairs get different primers, because a single table would then
   be valid for only one of them. */
const pcrOf=(f,r)=>({pcr:{F:{seq:f},R:{seq:r},wt:900}});
ok("three identical primer pairs collapse to one",
   sharedPcr([pcrOf("AAA","TTT"),pcrOf("AAA","TTT"),pcrOf("AAA","TTT")])!==null);
ok("one differing forward primer keeps them separate",
   sharedPcr([pcrOf("AAA","TTT"),pcrOf("AAC","TTT"),pcrOf("AAA","TTT")])===null);
ok("one differing reverse primer keeps them separate",
   sharedPcr([pcrOf("AAA","TTT"),pcrOf("AAA","TTG"),pcrOf("AAA","TTT")])===null);
ok("a pair with no primers at all blocks the collapse",
   sharedPcr([pcrOf("AAA","TTT"),{pcr:null},pcrOf("AAA","TTT")])===null);
ok("a single pair is trivially shared",sharedPcr([pcrOf("AAA","TTT")])!==null);
ok("no pairs is not shared",sharedPcr([])===null);
ok("the shared table carries the WT band, which is common by construction",
   sharedPcr([pcrOf("AAA","TTT"),pcrOf("AAA","TTT")]).wt===900);
/* And the renderer must actually branch on it, in both directions. */
{
  const src=readFileSync("js/tabs/excision.js","utf8")
    .replace(/\/\*[\s\S]*?\*\//g,"").replace(/\/\/[^\n]*/g,"");
  ok("the per-pair table is suppressed when the primers are shared",
     /\(p\.pcr&&!shared\)\?pcrTable\(p\.pcr\)/.test(src));
  ok("...and one shared table is rendered instead",/\$\{shared\?/.test(src)&&/pcrTable\(shared\)/.test(src));
  ok("the export records which case applied",
     /pcrShared:!!sharedPcr\(picked\)/.test(src));
}

G("Excision and guide check: no control is inherited from a hidden tab");
/* Comments here explain what the old code did, so they must be stripped or
   the assertion matches my own description of the bug it guards against. */
const strip=t=>t.replace(/\/\*[\s\S]*?\*\//g,"").replace(/\/\/[^\n]*/g,"");
const excSrc=strip(readFileSync("js/tabs/excision.js","utf8"));
const guideSrc=strip(readFileSync("js/tabs/guide.js","utf8"));
const idxSrc=readFileSync("index.html","utf8");
ok("the Excision tab has its own nuclease selector",/id="eNuc"/.test(idxSrc));
ok("the guide-check tab has its own nuclease selector",/id="revNuc"/.test(idxSrc));
ok("the guide-check tab has its own delivery selector",/id="revDeliv"/.test(idxSrc));
ok("the guide-check tab has its own annotation selector",/id="revAnnot"/.test(idxSrc));
ok("excision.js no longer reads S.cfg.nuc",!/S\.cfg\s*&&\s*S\.cfg\.nuc/.test(excSrc));
ok("guide.js no longer reads the Design tab's annot field",!/\$\("annot"\)/.test(guideSrc));
ok("excision passes the nuclease to gates, not just the delivery",
   /cfg=\{deliv,\s*nuc:nucKey\}/.test(excSrc));
ok("guide.js has no hard-coded NGG test",!/\[ACGT\]GG/.test(guideSrc));
/* UCSC exon ends are half-open: <=e.end attributed the first intronic base
   to the exon. */
ok("the exon lookup treats exon ends as half-open",
   /cut>=e\.start&&cut<e\.end/.test(guideSrc)&&!/cut<=e\.end/.test(guideSrc));
/* Same first-match-wins bug that was just fixed in the RT-qPCR picker: the
   screening-PCR search must score every forward position, not stop at the
   first that works. */
ok("the screening-PCR search no longer stops at the first working primer",
   !/if\(best\)\s*break;/.test(excSrc));
/* Was three regexes for the three terms spelled out in excision.js. They
   are shared now; what matters is that the screening-PCR score still weighs
   them, which means reaching endPenalty. */
ok("the screening-PCR score weighs 3'-end quality",
   /endPenalty\s*\(/.test(excSrc.replace(/\/\*[\s\S]*?\*\//g,"")));
ok("GC is not a blocking verdict in the guide check",
   !/bl\.push\([^)]*GC/.test(guideSrc));


const KEY=/^[a-z][a-z0-9]{0,3}\.[A-Za-z][A-Za-z0-9]*$/;
const used=new Set();
/* index.html carries about a third of the tipkeys as plain attributes, so a
   js-only scan reported twenty perfectly good keys as dead. */
for(const f of jsFiles.concat(["index.html"])){
  if(f===TIPS_SRC) continue;            // definitions are not uses
  const src=readFileSync(f,"utf8");
  /* `*` not `+`: an EMPTY string literal ("") does not match [^"]+, so the
     scanner skipped its opening quote and paired every later quote on that
     line one position off, hiding real keys behind the shift. That is how
     x.offband and ex.reco first looked dead. */
  for(const m of src.matchAll(/"([^"\\\n]*)"|'([^'\\\n]*)'/g)){
    const v=m[1]||m[2]; if(KEY.test(v)) used.add(v);
  }
}
const tipsSrc=readFileSync(TIPS_SRC,"utf8");
const defined=new Map();                 // key -> {fr,en} presence
for(const m of tipsSrc.matchAll(/\n\s*"([^"]+)":\{\s*fr:\s*"((?:[^"\\]|\\.)*)"[\s\S]*?en:\s*"((?:[^"\\]|\\.)*)"/g)){
  if(KEY.test(m[1])) defined.set(m[1],{fr:m[2],en:m[3]});
}
/* A tooltip whose text depends on the nuclease is a FUNCTION returning a
   template literal, not a string: "the 20 nucleotides to order" was wrong for
   SaCas9 (21) and Cas12a (23), and "the three extra bases" of PAM was wrong
   for NNGRRT (6) and TTTV (4). The parser above only sees quoted strings, so
   without this second pass those two keys read as UNDEFINED and the
   every-key-used assertion failed on them. */
const fnTips=new Set();
for(const m of tipsSrc.matchAll(/\n\s*"([^"]+)":\{\s*fr:\(\)=>`([\s\S]*?)`,[\s\S]*?en:\(\)=>`([\s\S]*?)`\}/g)){
  if(KEY.test(m[1])){ defined.set(m[1],{fr:m[2],en:m[3]}); fnTips.add(m[1]); }
}
/* The RULE, not the count: a tooltip is written as a function so it can read
   something at display time, so every function tooltip must interpolate at
   least once. Pinning the number at 2 was the spelling-bound shape this suite
   has been shedding all day - adding a third correct one broke it. */
ok("tooltips written as functions are parsed",fnTips.size>=1,[...fnTips].join(", "));
ok("...and every one of them interpolates something, which is why it is a function",
   [...fnTips].every(k=>{const v=defined.get(k)||{};
     return /\$\{/.test(v.fr||"")&&/\$\{/.test(v.en||"");}),
   [...fnTips].filter(k=>{const v=defined.get(k)||{};
     return !(/\$\{/.test(v.fr||"")&&/\$\{/.test(v.en||""));}).join(", "));
/* A third shape: a plain TEMPLATE LITERAL, no function. Used where the value
   interpolates a module constant that is fixed at load time - the GC bands, as
   opposed to the nuclease, which changes while the page is open. Without this
   pass r.gc read as undefined and two assertions failed on a correct edit. */
const tplTips=new Set();
for(const m of tipsSrc.matchAll(/\n\s*"([^"]+)":\{\s*fr:`([\s\S]*?)`,[\s\S]*?en:`([\s\S]*?)`\}/g)){
  if(KEY.test(m[1])&&!defined.has(m[1])){ defined.set(m[1],{fr:m[2],en:m[3]}); tplTips.add(m[1]); }
}
ok("tooltips written as plain template literals are parsed too",tplTips.size>=1,
   [...tplTips].join(", "));
/* And they must really interpolate, not spell the band out again. */
/* The whole band, everywhere. The threshold lives once, at
   js/bio/nucleases.js, and was restated as prose SIX times - four in
   js/ui/render.js, two here. tools/prose.mjs cannot see either file (it scans
   js/tabs only), so this is the guard. Any file that spells the band out
   again, in either language, fails. */
{
  const band=`${GC_SEVERE[0]}\u2013${GC_SEVERE[1]}`;      // 25-85 with an en dash
  const lit=new RegExp(GC_SEVERE[0]+"[\u2013-]"+GC_SEVERE[1]+"\\s?%");
  const walkJs=d=>readdirSync(d,{withFileTypes:true}).flatMap(e=>
    e.isDirectory()?walkJs(d+"/"+e.name):(/\.js$/.test(e.name)?[d+"/"+e.name]:[]));
  const offenders=walkJs("js").filter(f=>f!=="js/bio/nucleases.js")
    .filter(f=>lit.test(readFileSync(f,"utf8")));
  ok("no file restates the severe GC band as a literal",offenders.length===0,
     "band "+band+" spelled out in: "+offenders.join(", "));
  ok("the GC tooltip reads the band from the code instead of restating it",
     /\$\{GC_SEVERE\[0\]\}/.test((defined.get("r.gc")||{}).fr||""),
     JSON.stringify(((defined.get("r.gc")||{}).fr||"").slice(0,80)));
}
ok("tips.js parsed (keys found)",defined.size>20,defined.size);
ok("every data-tipkey used in the app is defined",
   [...used].every(k=>defined.has(k)),[...used].filter(k=>!defined.has(k)).join(", "));
ok("every key defined in tips.js is actually used",
   [...defined.keys()].every(k=>used.has(k)),[...defined.keys()].filter(k=>!used.has(k)).join(", "));
/* Several tooltips use <b>/<i>/<br> in long explanations. If showTip renders
   the keyed entries with textContent, those print as literal angle brackets -
   which is exactly what four of them were doing. Either no tooltip carries
   markup, or showTip must render the keyed path as HTML. */
const withTags=[...defined].filter(([,v])=>/<[a-z\/]/i.test(v.fr)||/<[a-z\/]/i.test(v.en)).map(([k])=>k);
/* The keyed path renders as HTML. Matched on the assignment itself rather
   than on "else tipEl.innerHTML=", which stopped matching the moment the
   branch grew a block to evaluate function tooltips. */
const keyedAsHtml=/tipEl\.innerHTML=\(typeof v==="function"\)\?v\(\):v/.test(tipsSrc)
                ||/else\s+tipEl\.innerHTML\s*=/.test(tipsSrc);
ok("tooltip markup is rendered, not printed as literal tags",
   withTags.length===0||keyedAsHtml,
   withTags.length+" tooltip(s) carry markup: "+withTags.join(", "));
ok("the per-row computed tooltip stays plain text, so it cannot inject",
   /if\(lit\)\s*tipEl\.textContent=lit;/.test(tipsSrc));
ok("no tooltip has an empty French string",
   [...defined].every(([,v])=>v.fr.trim().length>20),
   [...defined].filter(([,v])=>v.fr.trim().length<=20).map(([k])=>k).join(", "));
ok("no tooltip has an empty English string",
   [...defined].every(([,v])=>v.en.trim().length>20),
   [...defined].filter(([,v])=>v.en.trim().length<=20).map(([k])=>k).join(", "));

/* One guard for the whole file, so an unseeded fixture cannot come back under
   another name. Every generator here must be reproducible from a seed: the
   suite's method is to compare two versions of the code, and a number that
   moves on its own compares nothing. The needle is assembled at run time -
   written out, it would match itself. */
{
  const needle="Math"+".random";
  const dirty=readdirSync("tools").filter(f=>/\.(mjs|js)$/.test(f))
    .filter(f=>readFileSync("tools/"+f,"utf8").includes(needle));
  ok("no harness in tools/ draws unseeded randomness",dirty.length===0,dirty.join(", "));
}


/* ---------------- numbers: coordinate, quantity, spreadsheet cell -------
 * Three kinds that must NOT format the same way, and eighteen call sites had
 * been written as a bare toLocaleString("en-US") with nothing to tell them
 * apart - which is how a French interface printed "ARNm 3,149 nt" one line
 * below a message that already said "3 149". These assertions pin the rule,
 * not the spelling: they call the helpers and read what comes back. */
{
  const {coord,qty,cell,toTsv}=await import("../js/core/i18n.js");
  const {S:SN}=await import("../js/core/state.js");

  SN.lang="fr";
  ok("a genomic coordinate keeps the English comma in French",
     coord(6123456)==="6,123,456",coord(6123456));
  ok("a quantity follows the language in French",
     /^3\D149$/.test(qty(3149))&&qty(3149)!=="3,149",qty(3149));
  SN.lang="en";
  ok("a genomic coordinate keeps the English comma in English",
     coord(6123456)==="6,123,456",coord(6123456));
  ok("a quantity follows the language in English",
     qty(3149)==="3,149",qty(3149));

  /* The clipboard. Excel parses pasted text with ITS OWN decimal separator,
     so 59.8 landed in a French sheet as text. Grouping must never appear
     here either - "3 149" in a cell is text too, which would break the very
     paste this fixes. */
  SN.lang="fr";
  ok("a decimal pasted from the clipboard uses the French comma",
     cell(59.8)==="59,8",cell(59.8));
  ok("the clipboard never groups thousands, even in French",
     cell(3149)==="3149",cell(3149));
  SN.lang="en";
  ok("a decimal pasted from the clipboard uses the dot in English",
     cell(59.8)==="59.8",cell(59.8));
  ok("the clipboard never groups thousands in English either",
     cell(3149)==="3149",cell(3149));
  ok("a string cell passes through the clipboard untouched",
     cell("60 C")==="60 C",cell("60 C"));
  ok("an empty cell stays empty rather than printing null",
     cell(null)===""&&cell(undefined)==="",JSON.stringify([cell(null),cell(undefined)]));
  ok("toTsv joins with tabs and newlines",
     toTsv([[1,"a"],[2,"b"]])==="1\ta\n2\tb",JSON.stringify(toTsv([[1,"a"],[2,"b"]])));

  /* The .xlsx path must NOT be localised: it writes real numbers and lets
     Excel render them in the reader's own locale. If a Tm ever arrives there
     as a pre-formatted string, that stops working silently. */
  const {projectSheets}=await import("../js/io/project.js");
  const sheets=projectSheets?projectSheets():null;
  if(sheets){
    const nums=[];
    for(const sh of sheets) for(const row of (sh.aoa||[]))
      for(const v of row) if(typeof v==="number") nums.push(v);
    ok("the workbook still carries real numbers, for Excel to localise itself",
       nums.length>0,"numeric cells: "+nums.length);
    const strDec=[];
    for(const sh of sheets) for(const row of (sh.aoa||[]))
      for(const v of row) if(typeof v==="string"&&/^-?\d+[.,]\d+$/.test(v)) strDec.push(v);
    ok("no decimal reaches the workbook pre-formatted as a string",
       strDec.length===0,strDec.slice(0,6).join(" "));
  }

  /* The rule that stops the drift coming back. A bare en-US call site is now
     always a mistake: coord() says "deliberately English", qty() says
     "follows the language". core/i18n.js is where both are defined. */
  const walk=d=>readdirSync(d,{withFileTypes:true}).flatMap(e=>
    e.isDirectory()?walk(d+"/"+e.name):(/\.js$/.test(e.name)?[d+"/"+e.name]:[]));
  /* Comments stripped first. The raw text matched a COMMENT that warns
     against the very pattern - js/core/tips.js explaining why its English
     dictionary formats through i18n rather than naming a locale itself - and
     a rule that forbids its own documentation teaches you to write a worse
     comment instead of better code. The check is about call sites. */
  const codeOf=t=>t.replace(/\/\*[\s\S]*?\*\//g,"").replace(/(?<!:)\/\/[^\n]*/g,"");
  const bare=walk("js").filter(f=>f!=="js/core/i18n.js")
    .filter(f=>codeOf(readFileSync(f,"utf8")).includes('toLocaleString("en-US")'));
  ok("no file outside core/i18n.js formats a number with a bare en-US locale",
     bare.length===0,bare.join(", "));
  SN.lang="fr";
}


/* ---------------- the smallest possible deletion, computed once ----------
 * minPossibleDel was exported, called by NOTHING in js/, and the sentence that
 * states the figure wrote it out as `${t.len+60}` - in both languages. 60 is
 * 2*EXON_CLEAR, a DERIVED number, so tools/prose.mjs could not see it: that
 * guard looks for a constant's own value as a literal, and 30 is interpolated
 * correctly two clauses earlier in the same sentence. Changing EXON_CLEAR
 * would have left both sentences wrong with everything green.
 *
 * Not verified on screen: the note only fires for an INTERNAL exon longer than
 * 840 bp, and SCNN1A - the gene used for the browser checks - has none. So it
 * is pinned here instead, by the arithmetic and by a guard on the literal. */
{
  ok("the smallest possible deletion is the exon plus both clearances",
     minPossibleDel(300)===300+2*EXON_CLEAR,
     `minPossibleDel(300)=${minPossibleDel(300)}, EXON_CLEAR=${EXON_CLEAR}`);
  ok("...and it scales with EXON_CLEAR rather than with a fixed 60",
     minPossibleDel(0)===2*EXON_CLEAR&&minPossibleDel(1000)-minPossibleDel(0)===1000,
     `${minPossibleDel(0)} / ${minPossibleDel(1000)}`);
  const walkJs=d=>readdirSync(d,{withFileTypes:true}).flatMap(e=>
    e.isDirectory()?walkJs(d+"/"+e.name):(/\.js$/.test(e.name)?[d+"/"+e.name]:[]));
  const hand=walkJs("js").filter(f=>
    new RegExp("len\\s*\\+\\s*"+(2*EXON_CLEAR)+"\\b").test(readFileSync(f,"utf8")));
  ok("no file derives that figure by hand instead of calling minPossibleDel",
     hand.length===0,"len+"+(2*EXON_CLEAR)+" written out in: "+hand.join(", "));
}

/* ---------------- the genomic window, named once ------------------------
 * The fetch window around a locus was written out as 8000 in seven files and
 * as 3000 in an eighth, with nothing saying whether the eighth was a decision
 * or a typo. It was a decision - the Sanger tab places two primers around one
 * cut and never needs the far ends of the gene - so both are named, and the
 * difference is now readable instead of suspicious. */
{
  const {LOCUS_PAD,SANGER_PAD}=await import("../js/bio/model.js");
  ok("both window sizes are named and distinct",
     LOCUS_PAD>0&&SANGER_PAD>0&&SANGER_PAD<LOCUS_PAD,
     JSON.stringify({LOCUS_PAD,SANGER_PAD}));
  const walkJs=d=>readdirSync(d,{withFileTypes:true}).flatMap(e=>
    e.isDirectory()?walkJs(d+"/"+e.name):(/\.js$/.test(e.name)?[d+"/"+e.name]:[]));
  const hand=[];
  for(const f of walkJs("js")){
    if(f==="js/bio/model.js") continue;
    const t=readFileSync(f,"utf8");
    for(const v of [LOCUS_PAD,SANGER_PAD])
      if(new RegExp("(?:start|end)\\\\s*[-+]\\\\s*"+v+"\\\\b").test(t)) hand.push(f+" -> "+v);
  }
  ok("no file opens a locus window with the number written out",
     hand.length===0,[...new Set(hand)].join(", "));
}

/* ---------------- the nearest-neighbour table, expanded once ------------
 * primerTm is the hottest function in the app: the RT-qPCR tab calls
 * primerStats eight times per mRNA position, ~49k calls on a 6 kb transcript
 * and ~800k on a 100 kb one. It used to reach the six missing dinucleotides
 * through RC() INSIDE its per-base loop - four allocations per dinucleotide,
 * per primer. The table is now expanded at module load.
 * Measured here: 2302 ms -> 1136 ms for 800k calls on 21-mers, and the sum
 * over those calls is identical to the last digit. These assertions pin the
 * EQUIVALENCE, which is the part that must never drift. */
{
  const {primerTm}=await import("../js/bio/primers.js");
  const {RC}=await import("../js/bio/seq.js");
  /* Every one of the sixteen dinucleotides must score, and a dinucleotide
     must score exactly as its reverse complement does - that identity is the
     whole reason ten parameters can cover sixteen pairs. */
  const B="ACGT", miss=[], asym=[];
  for(const a of B) for(const b of B){
    const d=a+b, t=primerTm(d+d+d+d+d+d+d+d+d+d);   // 20-mer of one dinucleotide
    if(!isFinite(t)) miss.push(d);
  }
  ok("every dinucleotide scores, so the expanded table is complete",
     miss.length===0,miss.join(" "));
  for(const a of B) for(const b of B){
    const d=a+b, r=RC(d);
    const t1=primerTm(d.repeat(10)), t2=primerTm(r.repeat(10));
    /* A homo-dinucleotide run and its reverse complement are the same duplex
       read from the other end, so their Tm must agree. */
    if(Math.abs(t1-t2)>1e-9) asym.push(`${d}/${r}: ${t1} vs ${t2}`);
  }
  ok("...and a dinucleotide scores as its reverse complement, both directions",
     asym.length===0,asym.slice(0,4).join(" ;; "));
  /* Two witnesses, recorded from the implementation BEFORE the expansion. A
     change that moves either of these is a change to the thermodynamics, not
     a speed-up. */
  /* At 50 nM, the concentration both witnesses were recorded at. The default
     moved to 250 nM when the concentration became a control; the witnesses
     did not, because they witness the nearest-neighbour expansion, not the
     default. */
  ok("the reference Tm values are unchanged by the expansion",
     Math.abs(primerTm("GACCTGAGCCTGGACCTGAG",50)-55.744096386)<1e-9
     &&Math.abs(primerTm("TTTTTTTTTTTTTTTTTTTT",50)-35.961020918)<1e-9,
     JSON.stringify([primerTm("GACCTGAGCCTGGACCTGAG",50),primerTm("TTTTTTTTTTTTTTTTTTTT",50)]));
  /* And the loop must not be reaching for RC() again. */
  ok("primerTm does not call RC inside its per-base loop",
     !/for\(let i=0;i<s\.length-1;i\+\+\)\{[\s\S]{0,120}RC\(/
       .test(readFileSync("js/bio/primers.js","utf8")),
     "RC() back inside the hot loop");
}

/* ---------------- a sortable header that cannot sort ---------------------
 * Reported as "ranking arrows are not working", with a screenshot of the
 * final table: two rows, both "ecarte G1", showing 15.2 above 80.1 under a
 * descending arrow. Three distinct faults behind one symptom, all measured in
 * the browser before being fixed:
 *
 *   1. A HEADER WITH NO ACCESSOR. js/ui/sort.js listed eight accessors for the
 *      guide table's NINE columns, and th() rendered every header as sortable
 *      whatever the list held: the donor-sequence header carried an arrow, a
 *      pointer cursor and aria-sort, and clicking it did nothing. The final
 *      table's "Validate" column did the same through an accessor returning a
 *      constant 0.
 *   2. A CONSTANT INSIDE A GROUP. `setAside(g)?-1:g.S` gave every set-aside
 *      guide the same key, so a stable sort left them in their incoming
 *      order whichever way the arrow pointed - and after the off-target gate
 *      most rows ARE set aside, which is the screenshot.
 *   3. The same thing on the rank column: `finalRank||1e6` tied every
 *      unranked guide.
 *
 * The rules below outlive the three columns that were wrong that day. */
{
  const {COLS,sortable,SORT,sortRows,th}=await import("../js/ui/sort.js");
  const src=readFileSync("js/ui/render.js","utf8");
  /* The header arrays live in the renderer. Counting them here is what stops
     an accessor list from silently falling short of its header row again. */
  const heads={};
  for(const m of src.matchAll(/th\("(exon|guide|final)",i,/g)) heads[m[1]]=true;
  ok("every table that renders headers has a sorter list",
     Object.keys(heads).every(k=>COLS[k]!=null),
     JSON.stringify({rendered:Object.keys(heads),declared:Object.keys(COLS)}));
  /* hk[] is the tooltip-key array beside each header array, one entry per
     column, so its length IS the column count without re-parsing the headers
     out of a template literal. */
  const hks=[...src.matchAll(/const hk=\[([^\]]*)\]/g)].map(m=>m[1].split(",").length);
  ok("a tooltip-key row was found for each table",hks.length>=3,hks.join(","));
  ok("every column of every table has a sorter slot, even an empty one",
     hks.every(n=>Object.values(COLS).includes(n)),
     JSON.stringify({hk:hks,cols:COLS}));

  ok("a column with no accessor is not offered as sortable",
     !sortable("guide",COLS.guide-1)&&!sortable("final",COLS.final-1),"");
  ok("...and its header carries no arrow, no click target and no sort state",
     (()=>{const h=th("guide",COLS.guide-1,"Donor","","g.ctx");
       return !/data-sort/.test(h)&&!/aria-sort/.test(h)&&!/class="arrow"/.test(h);})(),
     th("guide",COLS.guide-1,"Donor","","g.ctx"));
  ok("...while a column that CAN sort still offers all three",
     (()=>{const h=th("final",1,"S","","");
       return /data-sort="final:1"/.test(h)&&/aria-sort/.test(h);})(),
     th("final",1,"S","",""));
  ok("...and a plain header keeps the tabindex its tooltip needs",
     /tabindex="0"/.test(th("guide",COLS.guide-1,"Donor","","g.ctx"))
       &&!/tabindex/.test(th("guide",COLS.guide-1,"Donor","","")),
     th("guide",COLS.guide-1,"Donor","",""));

  /* The group rules, stated on the two columns that broke them. */
  const mk=(S,o)=>Object.assign({S,spacer:"A",pam:"AGG",strand:"+"},o||{});
  const rows=[mk(90,{finalRank:1}),mk(70,{finalRank:2}),
              mk(15.2,{gateFail:"G1"}),mk(80.1,{gateFail:"G1"}),
              mk(0,{notScored:true})];
  const by=(col,dir)=>{ SORT.final={col,dir};
    const r=sortRows("final",rows).map(g=>g.S); SORT.final=null; return r; };
  ok("the score column orders set-aside guides by the score it prints",
     by(1,-1).join()==="90,70,80.1,15.2,0",by(1,-1).join());
  ok("...and keeps them grouped after the ranked ones, as before",
     by(1,-1).slice(0,2).join()==="90,70",by(1,-1).join());
  ok("...the other way round too, lowest first inside the group",
     by(1,1).join()==="0,15.2,80.1,70,90",by(1,1).join());
  ok("a guide with no score at all sorts beyond both groups",
     by(1,1)[0]===0&&by(1,-1)[4]===0,JSON.stringify([by(1,1)[0],by(1,-1)[4]]));
  ok("the rank column orders the unranked by score instead of tying them",
     by(0,1).join()==="90,70,80.1,15.2,0",by(0,1).join());
}

/* ---------------- the junction model, at a chromosome terminus ----------
 * splice() captures 14 genomic bases either side of each junction, in
 * transcript orientation, and those bases decide the measured 3-prime run -
 * which decides whether an RT-qPCR pair is called blocked on genomic DNA.
 *
 * Out of range was meant to read as "N". On the PLUS strand it did, via
 * ||"N". On the MINUS strand it went through RC(), and RC("") is "" - not
 * "N" - so the string came back SHORTER than 14 and every index after the
 * clipped one slid by a base. Reachable only within ~8 kb of a chromosome
 * terminus, where the fetched window is clipped, so it had never been seen.
 *
 * Measured on the real splice(), newly exported for this: tools/synth-gene.mjs
 * carries a spliceMine() copy, and testing that would have proved the copy. */
{
  const {splice}=await import("../js/tabs/qpcr.js");
  const mk=minus=>{
    /* A window that starts AT the first exon, so reading before it is out of
       range - exactly what a clipped fetch at a chromosome start gives. */
    /* The FIRST exon ends at 5 and the second starts at 10, so reading 14
       bases back from the junction runs off the start of the window - which
       is what a fetch clipped at a chromosome terminus gives. A fixture whose
       junctions all sit comfortably inside the window tests nothing here, and
       my first one did exactly that.

       WHAT IS AND IS NOT PROVEN, measured by mutating each of the four reads
       in turn and counting the failures:
         plus  contL  clips at the window start   -> 2 failures, proven
         minus contR  clips at the window start   -> 2 failures, proven
         plus  contR  reads forward from an exon end, and the window always
                      extends past the last exon  -> unreachable
         minus contL  reads forward from ee[nx], and in minus order nx is
                      always a LOWER exon than k  -> unreachable
       The two unreachable reads keep the placeholder anyway, because the
       asymmetry is what caused the bug and a reader should not have to
       re-derive which half is safe. They are defensive, not tested, and
       saying otherwise here would be the kind of claim this suite exists to
       stop. */
    const dna="ACGT".repeat(80);                    // 320 nt, index 0..319
    const ref={strand:minus?"-":"+",
               exonStarts:[0,10,200,310],exonEnds:[5,40,240,315],
               cdsStart:0,cdsEnd:315};
    return splice(ref,dna,0);
  };
  for(const minus of [false,true]){
    const T=mk(minus);
    const js=T&&T.junc||[];
    ok(`splice returns junctions on the ${minus?"minus":"plus"} strand`,
       js.length>=1,js.length+" junctions");
    const short=js.filter(j=>(j.contL||"").length!==14||(j.contR||"").length!==14);
    ok(`...and every genomic continuation is 14 nt, clipped or not (${minus?"minus":"plus"})`,
       short.length===0,
       JSON.stringify(js.map(j=>[(j.contL||"").length,(j.contR||"").length])));
    const pad=js.some(j=>/N/.test(j.contL)||/N/.test(j.contR));
    ok(`...and the out-of-range bases read as N rather than vanishing (${minus?"minus":"plus"})`,
       pad,JSON.stringify(js.map(j=>({L:j.contL,R:j.contR}))).slice(0,160));
  }
}

/* ---------------- the repeat mask, through the same splice ---------------
 * The RT-qPCR tabs splice a SECOND copy of the window with UCSC's lower case
 * kept, so each candidate primer can be measured against the mask it sits on.
 * That copy goes through the same exon flip, and the flip is where it can be
 * lost: RC() maps every character it does not know to "N", lower-case bases
 * included, so on a MINUS-strand gene the mask would arrive uppercase, the
 * masked fraction would read 0, and every minus-strand gene would be silently
 * exempt from the check - which is worse than not checking, because the chip's
 * absence would be read as a clean primer. splice() therefore takes the flip
 * as an argument and the mask travels through RCk(). */
{
  const {splice}=await import("../js/tabs/qpcr.js");
  const {RC:RCp,RCk:RCpk}=await import("../js/bio/seq.js");
  /* Lower case over the whole second exon, upper everywhere else, so the
     spliced mask has a known masked fraction whichever strand it is read on:
     exon lengths 5 + 30 + 40 + 5, the masked one being the 30. */
  const up="ACGT".repeat(80);
  const soft=up.slice(0,10)+up.slice(10,40).toLowerCase()+up.slice(40);
  const ref={strand:"-",exonStarts:[0,10,200,310],exonEnds:[5,40,240,315],
             cdsStart:0,cdsEnd:315};
  const plain=splice({...ref,strand:"+"},up,0).mrna;
  const want=30/plain.length;
  for(const strand of ["+","-"]){
    const r={...ref,strand};
    const seq=splice(r,up,0).mrna, msk=splice(r,soft,0,RCpk).mrna;
    ok(`the mask is spliced to the same length as the mRNA (${strand})`,
       msk.length===seq.length,JSON.stringify({msk:msk.length,seq:seq.length}));
    ok(`...and carries the masked exon through the flip (${strand})`,
       Math.abs(PRIM.repeatFrac(msk)-want)<1e-9,
       JSON.stringify({got:PRIM.repeatFrac(msk),want}));
    ok(`...while the mRNA itself is untouched by the second splice (${strand})`,
       seq===splice(r,up,0).mrna&&!/[acgtn]/.test(seq),seq.slice(0,20));
  }
  ok("...and the same mask through RC() would have been lost entirely",
     PRIM.repeatFrac(splice(ref,soft,0,RCp).mrna)===0,"");
  ok("splice still defaults to RC(), so every existing caller is unchanged",
     splice(ref,up,0).mrna===splice(ref,up,0,RCp).mrna,"");
}

/* ---------------- a status line must be able to change language ---------
 * say() writes textContent and used to forget, so none of the 103 call sites
 * could be redrawn: the line telling you WHY a run produced nothing stayed in
 * the language it was written in while the page changed around it. say() now
 * remembers a FUNCTION and re-runs it, and the function takes fr so its
 * parameter shadows the const the call site captured.
 *
 * A message passed as a plain expression is therefore frozen again. This
 * refuses one. Clearing a line - say(id,"") - keeps nothing and is fine. */
{
  const walkJs=d=>readdirSync(d,{withFileTypes:true}).flatMap(e=>
    e.isDirectory()?walkJs(d+"/"+e.name):(/\.js$/.test(e.name)?[d+"/"+e.name]:[]));
  const frozen=[];
  let calls=0;
  for(const f of walkJs("js")){
    if(f==="js/core/dom.js") continue;                 // where say() is defined
    const t=readFileSync(f,"utf8").replace(/\/\*[\s\S]*?\*\//g,"");
    for(const m of t.matchAll(/\bsay\(\s*("[^"]+"|[\w.$]+)\s*,\s*([\s\S]{0,24})/g)){
      calls++;
      const msg=m[2].trimStart();
      if(/^(""|''|``)\s*[),]/.test(msg)) continue;      // clearing the line
      if(/^\(fr\)\s*=>/.test(msg)) continue;            // the right shape
      frozen.push(f+" "+m[1]+" -> "+msg.slice(0,28).replace(/\s+/g," "));
    }
  }
  ok("every say() call was found",calls>80,calls+" calls");
  ok("no status message is frozen in the language it was written in",
     frozen.length===0,
     frozen.slice(0,5).join(" ;; ")+" - pass (fr)=>... so applyLang can redraw it");
}

/* ---------------- a ${token} written into a plain string -----------------
 * The English m-r4 contained ${NMD_PENULT_NT} inside a DOUBLE-QUOTED string,
 * so the Method page printed the token itself to the reader. I introduced it,
 * and then made it worse: the number-parity assertion reported it as
 * "en[] fr[50]", and I answered by teaching the CHECK to resolve the name
 * instead of fixing the PAGE. The guard went green and the defect shipped.
 *
 * This is the assertion that catches it at the source: a value that contains
 * ${ must be a template literal or a function, in every dictionary. It cannot
 * be fooled by making the checker smarter. */
{
  const offenders=[];
  const scan=(text,label)=>{
    for(const m of text.matchAll(/\n\s*"([\w.\-]+)":\s*"((?:[^"\\]|\\.)*)"/g))
      if(m[2].includes("${")) offenders.push(label+" "+m[1]);
    /* the fr:/en: halves of a TIP entry, same rule */
    for(const m of text.matchAll(/\b(fr|en):\s*"((?:[^"\\]|\\.)*)"/g))
      if(m[2].includes("${")) offenders.push(label+" "+m[1]+" half");
  };
  scan(tipsSrc,"tips.js");
  ok("no dictionary value hides a ${token} inside a plain string",
     offenders.length===0,
     [...new Set(offenders)].join(", ")+" - make it a template literal or a function");
  /* index.html ONLY. It is static markup and interpolates nothing, so a ${}
     there reaches the reader verbatim. js/core/tips.js is deliberately NOT
     scanned this way: its ${} sit inside template literals and are evaluated,
     and scanning it as if it were HTML flagged three correct interpolations -
     my own first version of this assertion did exactly that. The plain-string
     case in tips.js is covered by the assertion above, at its source. */
  const rawHtml=[];
  {
    const t=readFileSync("index.html","utf8");
    for(const m of t.matchAll(/>([^<]{0,400}?\$\{[^}<]{0,80}\}[^<]{0,400}?)</g))
      rawHtml.push(m[1].trim().slice(0,70));
  }
  ok("index.html ships no raw ${token} to the reader",rawHtml.length===0,
     rawHtml.slice(0,4).join(" ;; "));
}

/* ---------------- a translation that loses content ----------------------
 * Number parity (further down) compares DIGITS. Two texts can carry the same
 * numbers and not say the same thing, and one did: the ex.pct tooltip was 655
 * characters in French and 170 in English. The English had dropped the
 * "too close to 100 %" case, both citations, AND the whole caveat that the
 * thresholds are hand-chosen and set by no publication - which is exactly the
 * honesty this project is built on, missing for an English reader.
 *
 * Length is a crude proxy, but across 73 tooltips the en/fr ratio sits at
 * 0.91 with a standard deviation of 0.095, so it is a tight one. A pair far
 * outside that band is either a lost paragraph or a padded one; either way it
 * wants a human look. Headings are exempt by length: under 40 characters the
 * ratio is noise. */
{
  const starts=[...tipsSrc.matchAll(/\n ?"([a-z][\w.\-]*)":\{/g)];
  const pairs=[];
  for(let i=0;i<starts.length;i++){
    const a=starts[i].index, b=i+1<starts.length?starts[i+1].index:tipsSrc.length;
    const blk=tipsSrc.slice(a,b), key=starts[i][1];
    const grab=t=>{
      for(const re of [new RegExp("\\b"+t+':"((?:[^"\\\\]|\\\\.)*)"'),
                       new RegExp("\\b"+t+":`([\\s\\S]*?)`\\s*[,}]"),
                       new RegExp("\\b"+t+":\\(\\)=>`([\\s\\S]*?)`\\s*[,}]")]){
        const m=blk.match(re); if(m) return m[1];
      }
      return null;
    };
    const fr=grab("fr"), en=grab("en");
    if(fr!=null&&en!=null) pairs.push({key,fr,en});
  }
  ok("both languages were found for every tooltip",pairs.length>=60,pairs.length+" pairs");
  /* \uXXXX escapes count as ONE character, not six. The English side writes
     them out - \u00d7 for a multiplication sign - so measuring the raw source
     made the EXON formula look 22 % longer in English when it is not. */
  const plain=t=>t.replace(/\\u([0-9a-fA-F]{4})/g,(_,h)=>String.fromCharCode(parseInt(h,16)))
                  .replace(/\$\{[^}]*\}/g,"N").replace(/<[^>]*>/g,"").trim();
  const long=pairs.map(p=>({...p,f:plain(p.fr).length,e:plain(p.en).length}))
                  .filter(p=>p.f>=40);
  const ratios=long.map(p=>p.e/p.f).sort((a,b)=>a-b);
  const med=ratios[Math.floor(ratios.length/2)];
  const off=long.filter(p=>{const r=p.e/p.f; return r<med*0.75||r>med*1.3;});
  ok("no tooltip is far shorter or longer in one language than the other",
     off.length===0,
     off.map(p=>`${p.key} fr${p.f}/en${p.e} ratio ${(p.e/p.f).toFixed(2)} vs median ${med.toFixed(2)}`)
       .join(" ;; "));
  const same=pairs.filter(p=>plain(p.fr)===plain(p.en)&&plain(p.fr).length>40);
  ok("...and none is simply the same text twice, left untranslated",
     same.length===0,same.map(p=>p.key).join(", "));
  /* Links and bold carry meaning: a citation that is a link in one language
     and plain in the other is a reader sent somewhere in French only. */
  const struct=pairs.filter(p=>
    (p.fr.match(/<a /g)||[]).length!==(p.en.match(/<a /g)||[]).length);
  ok("...and every link exists in both languages",struct.length===0,
     struct.map(p=>p.key).join(", "));
  /* Combining marks: the EXON formula carried U+0338 on top of an already
     negated U+2262 in English only, rendering a double negation. Nothing in
     the suite could see it, and nobody would spot it by reading. */
  /* DECODED, or this finds nothing: the source writes the mark as the eight
     ASCII characters backslash-u-0-3-3-8, so a regex for the real character
     never matched and the assertion passed on the very defect it was written
     for - caught by mutation, not by reading it. */
  const hasComb=t=>new RegExp("[\u0300-\u036f]").test(plain(t));
  const combining=pairs.filter(p=>hasComb(p.fr)!==hasComb(p.en));
  ok("...and no combining mark appears in one language only",combining.length===0,
     combining.map(p=>p.key).join(", "));
}

/* ---------------- setAside: one predicate, six call sites ----------------
 * The rule "this guide is set aside" was spelled out eight times across five
 * files. Six now call setAside. Those six all sit inside DOM-bound functions
 * the unit suite never runs, so inverting setAside broke NOTHING here when it
 * was first centralised - tools/e2e-crispor.mjs caught it (3 failures), but
 * only end to end. A shared decision deserves its own truth table, so the
 * failure lands on the decision and not three screens away. */
{
  const g=(gateFail,notScored)=>({gateFail,notScored,S:50});
  ok("a clean guide is not set aside",setAside(g(null,false))===false);
  ok("a gated guide is set aside",setAside(g("G1",false))===true);
  ok("an unscored guide is set aside",setAside(g(null,true))===true);
  ok("both at once is still set aside",setAside(g("G1",true))===true);
  ok("...and it returns a real boolean, not the reason string",
     typeof setAside(g("G1",false))==="boolean",typeof setAside(g("G1",false)));
  /* The two sites that deliberately do NOT use it: the comparator orders
     notScored after gateFail, and the workbook prints a different label for
     each, so both must keep reading the fields. Checked so a later tidy-up
     does not collapse a three-way order into a boolean. */
  const cs=readFileSync("js/io/crispor.js","utf8"), ss=readFileSync("js/ui/sort.js","utf8");
  ok("the comparator still separates the two flags, it is an order not a test",
     /\(a\.notScored\?1:0\)-\(b\.notScored\?1:0\)/.test(cs)
     &&/\(a\.gateFail\?1:0\)-\(b\.gateFail\?1:0\)/.test(cs));
  ok("...and so does the sort key, which is three-way",
     /g\.notScored\?2:\(g\.gateFail\?1:0\)/.test(ss));
}

/* ---------------- no export is dead while carrying live tests ------------
 * js/bio/score.js shipped an exported tiers() that nothing in js/ called,
 * with two live assertions on it - so the repo had a tier function that looked
 * tested and was never used, and it was the SCORE-ONLY rule whose bug
 * js/io/crispor.js documents. Two more were the same shape: bystandersIn had
 * eight assertions beside an untested inline copy in designBase, and
 * minPossibleDel was exported while its formula was written out as t.len+60.
 * A test seam is legitimate; a forgotten export is not. The difference has to
 * be DECLARED, so it is declared here. */
{
  const SEAMS={
    featureNames:"js/bio/forecast-score.js - the theta-file feature order, "+
      "exported so the suite can check the vector it scores against",
    resetThanks:"js/ui/thanks.js - re-arms the once-per-load guard so "+
      "tools/smoke.mjs can exercise the thanks panel twice",
    resetFetchCache:"js/data/cache.js - empties the response memo so each "+
      "case in the suite starts from a known-cold state",
    capturedErrors:"js/ui/report.js - reads the error ring buffer, so the "+
      "suite can check that a thrown error reaches the problem report "+
      "instead of asserting on a string the report happened to build",
    resetErrorCapture:"js/ui/report.js - empties that buffer between cases, "+
      "or one case's deliberate error shows up in the next one's report",
    COLS:"js/ui/sort.js - how many sorter slots each table declares, so the "+
      "column-count assertions can compare the real array against the header "+
      "rows instead of counting arrows in the source text. A column whose "+
      "slot was simply missing is what left a header sortable and inert.",
  };
  const walkJs=d=>readdirSync(d,{withFileTypes:true}).flatMap(e=>
    e.isDirectory()?walkJs(d+"/"+e.name):(/\.js$/.test(e.name)?[d+"/"+e.name]:[]));
  const files=walkJs("js");
  const text=Object.fromEntries(files.map(f=>[f,readFileSync(f,"utf8")
    .replace(/\/\*[\s\S]*?\*\//g,"").replace(/(?<!:)\/\/[^\n]*/g,"")]));
  const exps=[];
  for(const f of files){
    const t=text[f];
    for(const m of t.matchAll(/export\s+(?:async\s+)?function\s+(\w+)/g)) exps.push([f,m[1]]);
    for(const m of t.matchAll(/export\s+(?:const|let)\s+(\w+)/g)) exps.push([f,m[1]]);
    for(const m of t.matchAll(/^export\s*\{([^}]*)\}\s*;/gm))
      for(const nm of m[1].split(",").map(x=>x.trim().split(/\s+as\s+/).pop()).filter(Boolean))
        exps.push([f,nm]);
  }
  ok("the export scan found the module surface",exps.length>120,exps.length+" exports");
  /* A dot before the name still counts as a use: calls through a namespace
     import read as BASE.bystandersIn(...), and excluding those is what made
     my first scan call bystandersIn untested when it has eight assertions. */
  const usedElsewhere=(f,nm)=>files.some(g=>g!==f
    &&new RegExp("(?<![\\w$])"+nm+"(?![\\w$])").test(text[g]));
  const usedAtHome=(f,nm)=>
    (text[f].match(new RegExp("(?<![\\w$])"+nm+"(?![\\w$])","g"))||[]).length>1;
  const dead=exps.filter(([f,nm])=>!usedElsewhere(f,nm)&&!usedAtHome(f,nm))
                 .filter(([,nm])=>!(nm in SEAMS));
  ok("no export is called by nothing in js/ unless it is a declared test seam",
     dead.length===0,
     dead.map(([f,nm])=>f+":"+nm).join(", ")+
     " - wire it up, delete it, or add it to SEAMS with a reason");
  const stale=Object.keys(SEAMS).filter(nm=>!exps.some(([,x])=>x===nm));
  ok("...and every declared seam still exists",stale.length===0,stale.join(", "));
}

/* ===================== THE CHIP GLOSSARY ==========================
 * The FR/EN parity checks above parse js/core/tips.js and see only what is
 * written there, so the glossary entries merged in at runtime escaped every
 * one of them: a term could have shipped French-only and no assertion would
 * have noticed. These apply the same rules to js/core/glossary.js, and add
 * the ones that are specific to it - a level that has no colour, a colour
 * that is not 8-digit ARGB, a chip with no tooltip to open. */
{
  const keys=Object.keys(GTERMS);
  ok("the glossary has terms at all",keys.length>=6,keys.length);
  const miss=keys.filter(k=>{const t=GTERMS[k];
    return !(t.label&&t.label.fr&&t.label.en&&t.short&&t.short.fr&&t.short.en
             &&t.long&&t.long.fr&&t.long.en);});
  ok("every term is written in both languages, label, legend line and tooltip",
     miss.length===0,miss.join(", "));
  const O={runMin:4,last5Max:3,repRefuse:50,toCutMin:170,toCutMax:320,farMax:600};
  const same=keys.filter(k=>{const t=GTERMS[k];
    return t.short.fr===t.short.en||String(t.long.fr(O))===String(t.long.en(O));});
  ok("...and none is simply the same text twice, left untranslated",
     same.length===0,same.join(", "));
  /* Same rule the tooltips are held to: a translation far shorter than its
     original is a summary, not a translation. */
  const lop=keys.filter(k=>{const a=String(GTERMS[k].long.fr(O)).length,
                                  b=String(GTERMS[k].long.en(O)).length;
    return a/b>1.8||b/a>1.8;});
  ok("...and neither language is far shorter than the other",lop.length===0,lop.join(", "));
  const badLv=keys.filter(k=>!XL_LEVEL[GTERMS[k].level]);
  ok("every term's level has a colour defined for the workbook",badLv.length===0,badLv.join(", "));
  const badRgb=Object.keys(XL_LEVEL).filter(k=>
    !/^[0-9A-F]{8}$/.test(XL_LEVEL[k].bg)||!/^[0-9A-F]{8}$/.test(XL_LEVEL[k].fg));
  ok("...written as 8-digit ARGB, which is what Excel reads",badRgb.length===0,badRgb.join(", "));
  const dup=new Set(Object.keys(XL_LEVEL).map(k=>XL_LEVEL[k].bg));
  ok("...and the four levels are four different fills, not one repeated",
     dup.size===Object.keys(XL_LEVEL).length,[...dup].join(", "));
  /* The chip must carry the key its own tooltip is filed under, or the word is
     on screen with nothing behind it - which is the defect being fixed. */
  const tips=gtips(O);
  const orphan=keys.filter(k=>{const h=gchip(k,true);
    return h.indexOf('data-tipkey="g.'+k+'"')<0||!tips["g."+k];});
  ok("every chip points at a tooltip that exists",orphan.length===0,orphan.join(", "));
  ok("...and is reachable without a mouse",
     keys.every(k=>gchip(k,true).indexOf('tabindex="0"')>=0),"");
  /* The run label is asked for with no measurement when the legend is built. */
  ok("the run term degrades to a generic label when no length is given",
     /répétition N/.test(glegend(["run"],true)[0].term)
       &&/run of N/.test(glegend(["run"],false)[0].term),
     glegend(["run"],true)[0].term);
  ok("...and names the measured length when there is one",
     glegend(["run"],true,{run:7})[0].term==="répétition 7",
     glegend(["run"],true,{run:7})[0].term);
  ok("an unknown key yields no chip rather than an empty coloured box",
     gchip("nope",true)==="",gchip("nope",true));
  /* The repeat term carries a threshold into its tooltip, like the run term.
     A threshold the caller forgot to pass prints "undefined" on screen, in
     both languages, and no parity rule would catch it - they compare the two
     texts against each other. */
  const undef=keys.filter(k=>/undefined/.test(String(GTERMS[k].long.fr(O)))
                           ||/undefined/.test(String(GTERMS[k].long.en(O))));
  ok("no tooltip prints an undefined threshold",undef.length===0,undef.join(", "));
  ok("the repeat term degrades to a generic label when no measurement is given",
     /séquence répétée/.test(glegend(["repeat"],true)[0].term)
       &&/repeat sequence/.test(glegend(["repeat"],false)[0].term),
     glegend(["repeat"],true)[0].term);
  ok("...and names the measured percentage when there is one",
     glegend(["repeat"],true,{repeat:23})[0].term==="répétée 23 %"
       &&glegend(["repeat"],false,{repeat:23})[0].term==="repeat 23%",
     glegend(["repeat"],true,{repeat:23})[0].term);
  ok("the far term degrades to a generic label when no distance is given",
     /amorce éloignée/.test(glegend(["far"],true)[0].term)
       &&/distant primer/.test(glegend(["far"],false)[0].term),
     glegend(["far"],true)[0].term);
  ok("...and names the measured distance when there is one",
     glegend(["far"],true,{far:480})[0].term==="amorce à 480 pb"
       &&glegend(["far"],false,{far:480})[0].term==="primer 480 bp away",
     glegend(["far"],true,{far:480})[0].term);
  ok("...and its tooltip quotes the refusal threshold the code applies",
     String(GTERMS.repeat.long.fr({repRefuse:Math.round(PRIM.REPEAT_REFUSE*100)}))
       .indexOf(String(Math.round(PRIM.REPEAT_REFUSE*100)))>=0,"");
}


G("the problem report, and the status it writes into");
{
  const R=await import("../js/ui/report.js");
  const dom=readFileSync("js/core/dom.js","utf8");
  const app=readFileSync("js/app.js","utf8");
  const html=readFileSync("index.html","utf8");
  const rep=readFileSync("js/ui/report.js","utf8");
  const tipsSrc=readFileSync("js/core/tips.js","utf8");
  const dict=readFileSync("js/core/i18n.js","utf8");

  /* copy() is the one say() call site the "no frozen message" guard could not
     see, because it passes a variable id. It froze every "copied" line in the
     language of the click. */
  ok("copy() hands say() a thunk, not a finished sentence",
     !/say\(statusId,\s*F\(\)/.test(dom)&&/say\(statusId,\s*\(fr\)=>/.test(dom),
     (dom.match(/say\(statusId,[^;]*/g)||[]).join(" | "));

  /* The footer button wrote into the step-1 status, erasing the very error
     the reader was looking at. One button left since the problem-report
     control was removed; the rule is the same and is stated per button, not
     per count, so removing another one cannot quietly empty this check. */
  const foot=(app.match(/\$\("f-cite-copy"\)[\s\S]{0,200}?copy\([^;]*/g)||[]);
  ok("the footer button has a status of its own",
     foot.length===1&&foot.every(x=>/"stFoot"/.test(x)),foot.join(" | "));
  ok("...which exists in the markup",/id="stFoot"/.test(html),"");
  /* The applyLang trap: a dictionary key named after an element id overwrites
     that element's content, so a status id must never be one. */
  ok("...and is not a dictionary key, which would overwrite it",
     !/["']stFoot["']\s*:/.test(dict),"");

  /* flash() stores the label it finds the first time and restores it when the
     flash ends, so a button kept the first language it was ever used in. */
  ok("the label flash() will restore follows the dictionary",
     /dataset\.orig!=null\)\s*e\.dataset\.orig=d\[k\]/.test(tipsSrc),"");

  /* The tabs carry aria-selected, and the switch has to keep it current:
     every reader of "which tab is open" - the exports, the status lines -
     reads that attribute. The report that used to read it is gone; the rule
     it depended on is not, so it is asserted on its own terms. */
  ok("the tab switch keeps aria-selected up to date",
     /setAttribute\("aria-selected"/.test(app)
     &&/role="tab"[^>]*aria-selected="true"/.test(html),"");

  /* The location was capped nowhere: for a data: URI, split("/").pop() keeps
     the whole payload, and it lands in text the reader is invited to paste. */
  const bus2={fns:{},addEventListener(k,f){(this.fns[k]=this.fns[k]||[]).push(f);},
              fire(k,e){(this.fns[k]||[]).forEach(f=>f(e));},
              __preErr:[["error","module 404","app.js:1"]]};
  R.resetErrorCapture(); R.installErrorCapture(bus2);
  ok("the capture drains what the inline head script caught before it existed",
     R.capturedErrors().length===1&&/module 404/.test(R.capturedErrors()[0]),
     R.capturedErrors());
  ok("...then switches those listeners off, so nothing is counted twice",
     bus2.__preErr===null,String(bus2.__preErr));
  bus2.fire("error",{message:"x".repeat(900),
    filename:"data:text/javascript;base64,"+"Q".repeat(4000),lineno:3});
  const payload=R.capturedErrors().pop();
  ok("a report line cannot carry a 4 kB data: payload",
     payload.length<460,String(payload.length));
  bus2.fire("error",{message:"q",filename:"http://h/js/app.js?v=9&token=secret",lineno:9});
  const qs=R.capturedErrors().pop();
  ok("...nor a query string, which is not a file name",!/secret|\?/.test(qs),qs);

  /* A file that fails to LOAD is a different event shape: no message, no
     filename, and e.target is the element rather than the window. Measured in
     a browser (tools/e2e-boot.mjs): with a bubble-phase listener a 404'd
     module produced "none captured" on a page that was dead because of it. */
  bus2.fire("error",{target:{src:"http://h/js/ui/render.js?v=3"}});
  const res=R.capturedErrors().pop();
  ok("a file that fails to load is recorded, not silently dropped",
     /load failed/.test(res)&&/render\.js/.test(res),res);
  ok("...with its query string stripped, like any other location",
     !/\?/.test(res),res);
  /* And a thrown exception must not be mistaken for one: e.target is the
     window itself there, which is how the two are told apart. */
  bus2.fire("error",{target:bus2,message:"real throw",filename:"a.js",lineno:2});
  const thrown=R.capturedErrors().pop();
  ok("...while a thrown exception is still recorded as an error",
     /error: real throw/.test(thrown),thrown);
  /* The listener must be registered in the CAPTURE phase, or none of the
     above reaches it from a real page. */
  ok("the capture is registered in the capture phase",
     /addEventListener\("error",[\s\S]{0,420}?\},true\)/.test(rep),
     (rep.match(/host\.addEventListener\("error"[\s\S]{0,60}/)||[])[0]);
  const headSrc=html.slice(0,html.indexOf("</head>"));
  ok("the document head was extracted",
     html.includes("</head>")&&headSrc.length>1500,headSrc.length+" chars");
  ok("...and so is the one in <head>, which is the only one that sees a dead boot",
     /addEventListener\("error",function\(e\)\{[\s\S]*?\},true\)/.test(headSrc),"");
  R.resetErrorCapture();

  /* The inline script is the only code here that can survive a boot failure,
     so the dead-page fallback has to live in index.html, not in a module. */
  const head=html.slice(0,html.indexOf("</head>"));
  ok("the pre-boot capture is inline in <head>, before any module",
     /__preErr=\[\]/.test(head)&&/addEventListener\("error"/.test(head),"");
  /* __booted, set as the LAST statement of js/app.js, not __crisprDesign,
     which is a debug seam published 38 lines before the page is wired: a
     throw in between gave a dead page, a dead button and no notice, because
     the sentinel believed the application was up. */
  ok("...and shows the diagnostic itself when the modules never run",
     /__booted\) return/.test(head)&&/bootDump/.test(head)&&!/f-report/.test(head),"");
  const appSrc=readFileSync("js/app.js","utf8").trimEnd();
  ok("...keyed on a flag set after everything else in js/app.js",
     /window\.__booted=1;$/.test(appSrc),appSrc.slice(-120));
  ok("...and not on the debug seam, which is published far earlier",
     appSrc.indexOf("window.__crisprDesign")<appSrc.indexOf("window.__booted=1"),
     "seam at "+appSrc.indexOf("window.__crisprDesign")
       +", flag at "+appSrc.indexOf("window.__booted=1"));
  const inline=head.slice(head.lastIndexOf("<script>")+8,head.lastIndexOf("</script>"));
  ok("...without an import, which is the thing it exists to survive",
     !/\bimport\b/.test(inline),"");
  /* And in plain ES5. This is the one piece of code on the page that has to
     run when everything else has failed, including in a browser too old for
     modules - and a parse error HERE is silent, taking the fallback with it.
     Arrow functions, let/const and template literals are the three that would
     be written without thinking. */
  const es6=[["arrow function",/=>/],["let or const",/\b(?:let|const)\b/],
             ["template literal",/`/],["optional chaining",/\?\./],
             ["class",/\bclass\b/],["async or await",/\b(?:async|await)\b/]]
    .filter(([,re_])=>re_.test(inline)).map(([n])=>n);
  ok("...and in plain ES5, since a parse error here is silent",
     es6.length===0,es6.join(", "));
  /* navigator.clipboard does not exist on an insecure origin or in an old
     browser, and this script must not throw while reporting that the page
     is broken. */
  /* The clipboard is gone from this script, and that is the point: it used to
     copy the diagnostic on a click, which needed a guard for the insecure
     origin, a success branch and a failure branch - three ways to be wrong
     while reporting that the page is broken. The text is now simply put on
     screen, so none of them exists. */
  ok("the inline script no longer touches the clipboard",
     !/navigator\.clipboard/.test(inline)&&!/writeText/.test(inline),
     (inline.match(/[^\n]*clipboard[^\n]*/g)||[]).join(" | "));
  ok("...and shows the diagnostic in a textarea instead",
     /bootDump/.test(inline)&&/ta\.value=t/.test(inline),"");
  ok("...and js/app.js no longer claims to be installed first",
     !/FIRST, before anything else can throw/.test(app),"");
}

G("dates: the local day, not the UTC one");
{
  /* toISOString() is UTC. A run at 00:30 in Paris was stamped with the
     PREVIOUS day, under headers that read "day UCSC was read" and "exported
     on" - a date a reader is told they can go back to. Nine call sites each
     wrote the expression out again, so each carried the same defect.
     This container runs in UTC, where the two agree, so the difference is
     shown in a child process with TZ set: that is the only way to make the
     assertion mean anything rather than pass by coincidence. */
  const probe=
    'import {today} from "./js/core/dom.js";'
   +'const d=new Date(Date.UTC(2026,0,4,13,30));'
   +'process.stdout.write(JSON.stringify({local:today(d),utc:d.toISOString().slice(0,10),'
   +'tz:Intl.DateTimeFormat().resolvedOptions().timeZone}));';
  let got={};
  try{
    got=JSON.parse(execFileSync(process.execPath,["--input-type=module","-e",probe],
      {cwd:process.cwd(),env:{...process.env,TZ:"Pacific/Auckland"},encoding:"utf8"}));
  }catch(e){ got={err:String(e.message).slice(0,200)}; }
  ok("the date helper can be read in a zone of its own",
     got.tz==="Pacific/Auckland",JSON.stringify(got));
  ok("...where UTC and the local day really do differ, or this proves nothing",
     got.utc==="2026-01-04",JSON.stringify(got));
  ok("...and today() gives the LOCAL day",got.local==="2026-01-05",JSON.stringify(got));

  /* And no call site writes the UTC expression out again. The defect was nine
     copies of one line, so the guard is over the whole layer, not over the
     nine places it happened to be. */
  const files=[];
  (function walk(d){ for(const e of readdirSync(d,{withFileTypes:true}))
    e.isDirectory()?walk(d+"/"+e.name):(/\.js$/.test(e.name)&&files.push(d+"/"+e.name)); })("js");
  const utc=files.filter(f=>/toISOString/.test(
    readFileSync(f,"utf8").replace(/\/\*[\s\S]*?\*\//g,"").replace(/(?<!:)\/\/[^\n]*/g,"")));
  ok("no module stamps a date in UTC any more",utc.length===0,utc.join(", "));
  const dom=readFileSync("js/core/dom.js","utf8");
  ok("...and the one helper reads the local parts of the date",
     /getFullYear\(\)/.test(dom)&&/getMonth\(\)/.test(dom)&&/getDate\(\)/.test(dom),"");
  /* nowStamp must not call new Date() twice: a run at 23:59:59.999 would take
     the day from one call and the minute from the next. */
  /* The PROPERTY, not the spelling. This pinned "const d=new Date();" and
     failed on a rename that changed nothing - a check that cries wolf on a
     rename is one that gets silenced rather than fixed. What matters is that
     the function reads the clock ONCE: twice, and a run at 23:59:59.999 takes
     the day from one call and the minute from the next. */
  const stampBody=(dom.match(/export const nowStamp=\(\)=>\{[\s\S]*?\n?\};/)||[""])[0];
  ok("nowStamp was extracted",stampBody.length>30,stampBody.slice(0,60));
  ok("...and reads the clock exactly once",
     (stampBody.match(/new Date\(/g)||[]).length===1,stampBody);
  ok("...and hands that same instant to today()",
     /today\(\s*\w+\s*\)/.test(stampBody),stampBody);
}

G("the tier-tie sentence: the rule, on hand-built rankings");
{
  const g=(rank,tier)=>({finalRank:rank,tier});
  /* Two guides inside one tier, both about to be ordered: say it. */
  let r=tierTie([g(1,1),g(2,1),g(3,2)],2,false);
  ok("two guides to order inside one tier is worth saying",
     r.tied===2&&r.say===true,JSON.stringify(r));
  /* The same ranking, but only the first is being ordered: there is nothing
     to choose between, so there is nothing to say. */
  r=tierTie([g(1,1),g(2,1),g(3,2)],1,false);
  ok("...but not when only one of them is being ordered",
     r.tied===1&&r.say===false,JSON.stringify(r));
  /* Ordering across a tier boundary: the count is of the TOP tier only. */
  r=tierTie([g(1,1),g(2,2),g(3,2)],3,false);
  ok("...and a tier boundary inside the order stops the count",
     r.tied===1&&r.say===false,JSON.stringify(r));
  r=tierTie([g(1,1),g(2,1),g(3,1)],3,false);
  ok("...while three in one tier counts three",r.tied===3&&r.say===true,JSON.stringify(r));
  /* S.flat says the same thing about the whole list. Two notes saying the
     order is noise are worse than one. */
  r=tierTie([g(1,1),g(2,1)],2,true);
  ok("...and it stays quiet when the whole-list note has already said it",
     r.tied===2&&r.say===false,JSON.stringify(r));
  /* Set-aside guides carry no finalRank and must not be counted, nor may
     their absence make the function throw. */
  r=tierTie([{tier:1},{finalRank:null,tier:1},g(1,1),g(2,1)],2,false);
  ok("...counting only guides that have a rank",r.tied===2&&r.say===true,JSON.stringify(r));
  r=tierTie([],2,false);
  ok("...and an empty ranking says nothing rather than throwing",
     r.tied===0&&r.say===false,JSON.stringify(r));
  r=tierTie(null,2,false);
  ok("...as does no ranking at all",r.tied===0&&r.say===false,JSON.stringify(r));
  /* A ranking where nothing is rank 1 - which is what a list whose first
     guide was set aside after the fact looks like. */
  r=tierTie([g(2,1),g(3,1)],3,false);
  ok("...and a ranking with no first choice has no top tier to share",
     r.tied===0&&r.say===false,JSON.stringify(r));
  /* The sentence and the rule must not be two rules: nobody may re-derive
     this condition. */
  const ren=readFileSync("js/ui/render.js","utf8");
  ok("js/ui/render.js asks for the decision rather than repeating it",
     /tierTie\(S\.final,nOrder,S\.flat\)/.test(ren)
       &&!/!S\.flat&&tied>1/.test(ren),
     (ren.match(/const level=[^\n]*/)||[])[0]);
  const har=readFileSync("tools/e2e-counts.mjs","utf8");
  ok("...and so does the harness that checks the sentence",
     /tierTie\(S\.final,n,S\.flat\)/.test(har)&&!/!t\.flat&&t\.tied>1/.test(har),
     (har.match(/const should=[^\n]*/)||[])[0]);
}

G("the two transcript catalogues: a measurement, not a rule");
{
  /* The Method page, a field tooltip and a column tooltip all said the same
     thing - RefSeq Curated is the conservative one, GENCODE the inclusive one
     - as a RULE, each illustrated from a single gene. Measuring a second gene
     with this tool through the UCSC API reverses it. These assertions hold
     the figures to being a measurement and the sentences to being about two
     genes rather than one. */
  const html=readFileSync("index.html","utf8");
  const tips=readFileSync("js/core/tips.js","utf8");
  const qp=readFileSync("js/tabs/qpcr.js","utf8");

  /* The illustration has to illustrate: the two genes must disagree in
     OPPOSITE directions, or the sentence built on them is false. */
  ok("the wider-in-GENCODE example really is wider in GENCODE",
     CATALOGUE.wideGencode>CATALOGUE.wideRefseq,
     `${CATALOGUE.wideGene}: ${CATALOGUE.wideGencode} vs ${CATALOGUE.wideRefseq}`);
  ok("...and the other example really runs the other way",
     CATALOGUE.deepRefseq>CATALOGUE.deepGencode,
     `${CATALOGUE.deepGene}: ${CATALOGUE.deepRefseq} vs ${CATALOGUE.deepGencode}`);
  ok("...so neither catalogue is the fuller one in both",
     CATALOGUE.wideGene!==CATALOGUE.deepGene,"");
  ok("...and the day the counts were read is recorded with them",
     /^20\d\d-\d\d-\d\d$/.test(CATALOGUE.on),CATALOGUE.on);
  ok("...against a named genome, since a count is per assembly",
     /^[a-z]{2,4}\d{1,3}$/.test(CATALOGUE.genome||""),CATALOGUE.genome);

  /* Both genes have to appear wherever the comparison is made, in both
     languages, or the reader is back to a rule from one example. */
  const enP=(tips.match(/"m-p2b":`([\s\S]*?)`,/)||["",""])[1];
  const frP=(html.match(/id="m-p2b"[^>]*>([\s\S]*?)<\/p>/)||["",""])[1];
  for(const [lang,txt] of [["English",enP],["French",frP]]){
    ok(`the Method paragraph names both genes in ${lang}`,
       (lang==="English"
         ? /\$\{C_WIDE\}/.test(txt)&&/\$\{C_DEEP\}/.test(txt)
         : txt.includes(CATALOGUE.wideGene)&&txt.includes(CATALOGUE.deepGene)),
       txt.slice(0,120));
    ok(`...and no longer calls one of them the conservative one in ${lang}`,
       !/sous-estime|surestime|understates|overstates/.test(txt),txt.slice(0,160));
  }
  /* Sliced to the NEXT tip key, not to the first "}": the first closing
     brace inside one of these entries belongs to a ${...} interpolation, so a
     non-greedy match stopped two words in and the assertion below read a
     fragment. */
  const entry=k=>{ const i=tips.indexOf('"'+k+'":{'); if(i<0) return "";
    const j=tips.indexOf('\n "',i+1);
    return tips.slice(i,j<0?tips.length:j); };
  const src=entry("ex.src");
  ok("the catalogue tooltip states both figures from the measurement",
     /\$\{C_WIDE_G\}/.test(src)&&/\$\{C_DEEP_R\}/.test(src),src.slice(0,120));
  ok("...in both languages",
     (src.match(/\$\{C_WIDE_G\}/g)||[]).length===2
       &&(src.match(/\$\{C_DEEP_R\}/g)||[]).length===2,src.slice(0,80));
  const ann=entry("c.annot");
  ok("...and the field tooltip no longer states it as a rule either",
     !/sous-estime|surestime|understates|overstates/.test(ann),ann.slice(0,160));

  /* The exon-numbering example: the junction must be the SAME junction on
     both transcripts, which is the entire point, and numbered differently. */
  ok("the junction example is numbered differently on the two transcripts",
     CATALOGUE.jCanonLo!==CATALOGUE.jOtherLo,
     `${CATALOGUE.jCanonLo} vs ${CATALOGUE.jOtherLo}`);
  ok("...and each number names the exon pair it joins",
     CATALOGUE.jCanonHi===CATALOGUE.jCanonLo+1
       &&CATALOGUE.jOtherHi===CATALOGUE.jOtherLo+1,"");
  ok("...on transcripts of different exon counts, which is why it shifts",
     CATALOGUE.jCanonExons!==CATALOGUE.jOtherExons,
     `${CATALOGUE.jCanonExons} vs ${CATALOGUE.jOtherExons}`);
  /* ARITHMETIC, not just shape. A review mutated these constants to
     jOtherLo:5, jOtherHi:6 on a transcript of jOtherExons:2 - exon 5-6 of a
     two-exon transcript, which cannot exist - and the suite accepted it,
     because every assertion here compared the numbers to each other and none
     of them to the thing being described. A junction index has to fit inside
     its own transcript. */
  for(const [who,lo,hi,nx] of [["the canonical transcript",
        CATALOGUE.jCanonLo,CATALOGUE.jCanonHi,CATALOGUE.jCanonExons],
      ["the other transcript",
        CATALOGUE.jOtherLo,CATALOGUE.jOtherHi,CATALOGUE.jOtherExons]]){
    ok(`...the junction fits inside ${who}`,
       lo>=1&&hi<=nx&&nx>=2,`exon ${lo}-${hi} of ${nx}`);
  }
  /* And a gene has at least one transcript in a catalogue that lists it: a
     count of zero would mean the gene is absent, which is a different
     statement from "fewer". */
  for(const [who,n] of [["CFTR in GENCODE",CATALOGUE.wideGencode],
                        ["CFTR in RefSeq",CATALOGUE.wideRefseq],
                        ["BRCA1 in RefSeq",CATALOGUE.deepRefseq],
                        ["BRCA1 in GENCODE",CATALOGUE.deepGencode]])
    ok(`...and ${who} is counted, not absent`,Number.isInteger(n)&&n>=1,String(n));
  /* The offset between the two numberings cannot exceed what the difference
     in exon counts allows at one end plus the other: a shift of k means the
     second transcript is missing k exons upstream of the junction, so k must
     be less than its own exon count. */
  ok("...and the shift is smaller than the transcript it shifts within",
     Math.abs(CATALOGUE.jCanonLo-CATALOGUE.jOtherLo)<CATALOGUE.jOtherExons,
     `shift ${CATALOGUE.jCanonLo-CATALOGUE.jOtherLo} in ${CATALOGUE.jOtherExons} exons`);
  /* The assembly belongs in the sentence, not only in the constant: the site
     serves mm39 and rn7, and a mouse reader meeting a human figure beside
     their own transcript count has nothing to tell them apart. */
  ok("...and the assembly reaches the sentence, not just the constant",
     /\$\{C_GENOME\}/.test(tips)&&html.includes(CATALOGUE.genome),
     CATALOGUE.genome);
  ok("...both of them RefSeq accessions a reader can look up",
     /^NM_\d+\.\d+$/.test(CATALOGUE.jCanon)&&/^NM_\d+\.\d+$/.test(CATALOGUE.jOther),
     CATALOGUE.jCanon+" / "+CATALOGUE.jOther);
  /* And the sentence reads them rather than restating them, in BOTH
     languages - this one is a single template with a fr/en branch, so a
     figure typed into one side would not show up in the other. */
  const jn=(qp.match(/Les fournisseurs annoncent[\s\S]*?pas au numéro d'exon\.`[\s\S]*?not the exon number\.`/)||[""])[0];
  ok("the junction note interpolates the measurement on both sides",
     (jn.match(/\$\{CATALOGUE\.jCanon\}/g)||[]).length===2
       &&(jn.match(/\$\{CATALOGUE\.jOther\}/g)||[]).length===2,jn.slice(0,100));
  ok("...and names no transcript or exon number of its own",
     !/NM_\d/.test(jn)&&!/\b\d+–\d+\b/.test(jn),
     (jn.match(/NM_\d[^\s]*|\b\d+–\d+\b/g)||[]).join(" "));

  /* The constants are destructured above const TIP, not beside VALIDATION
     further down: TIP is a top-level object literal, so a const declared
     after it is in the temporal dead zone and the page dies on import. */
  const iC=tips.indexOf("const C_WIDE=CATALOGUE"), iT=tips.indexOf("const TIP={");
  ok("the catalogue names are declared before the object that interpolates them",
     iC>0&&iT>0&&iC<iT,`C_WIDE at ${iC}, TIP at ${iT}`);
}

G("the catalogue claim, wherever a reader can meet it");
{
  /* The Method page, two tooltips and - missed the first time - the <select>
     options all stated the same one-directional rule about the two
     catalogues. Fixing them one by one is how the fourth was left behind, so
     this is written over the PROPERTY rather than over the places: no
     sentence that names a catalogue may call either of them the inclusive or
     the conservative one.
     A mutation proved the need: restoring "GENCODE - inclusif" in the French
     dictionary alone passed the whole suite, because the FR/EN twin check
     only fires when both languages match. */
  const texts=[];
  const push=(where,t)=>{ if(typeof t==="string"&&t.length>3) texts.push([where,t]); };
  for(const f of ["js/core/i18n.js","js/core/tips.js"]){
    const src=readFileSync(f,"utf8")
      .replace(/\/\*[\s\S]*?\*\//g,"").replace(/(?<!:)\/\/[^\n]*/g,"");
    for(const m of src.matchAll(/(["`])((?:[^\\\n]|\\.){8,}?)\1/g)) push(f,m[2]);
  }
  const html=readFileSync("index.html","utf8")
    .replace(/<!--[\s\S]*?-->/g,"").replace(/<script[\s\S]*?<\/script>/g,"");
  for(const m of html.matchAll(/>([^<>]{8,})</g)) push("index.html",m[1]);
  /* The scope must be non-trivial, or "nothing bad found" and "nothing looked
     at" are the same answer. This is the shape of check that passes silently
     when an extraction misses, so the count is asserted with the number that
     was true when it was written. */
  ok("the user-facing text was found at all",texts.length>400,texts.length+" strings");
  const named=texts.filter(([,t])=>/GENCODE|RefSeq/.test(t));
  ok("...and some of it names a catalogue",named.length>8,named.length+" sentences");
  const RULE=/inclusif|inclusive|conservateur|conservatrice|conservative|sous-estime|surestime|understates|overstates/i;
  const guilty=named.filter(([,t])=>RULE.test(t))
                    .map(([w,t])=>w+": "+t.replace(/\s+/g," ").slice(0,90));
  ok("no sentence naming a catalogue calls either one the inclusive or the conservative one",
     guilty.length===0,guilty.join("  ||  "));
}

G("VALIDATION.md states the figures the harness measures");
{
  /* Nothing checked this file's PROSE. tools/validate-eff.mjs compares the
     VALIDATION constants in js/bio/score.js against its own run and never
     looks here - so when the wang2015 orientation was corrected and the U6
     Rule Set 2 figure moved from 0.34 to 0.41, this file went on comparing
     the T7 result against 0.345, a number that exists in no run, in the one
     document the Method page sends the reader to for "the full detail".
     Checked by pulling every decimal out of the prose and requiring it to be
     a figure the constants actually publish. */
  const md=readFileSync("VALIDATION.md","utf8")
    .replace(/```[\s\S]*?```/g,"");          // code blocks are commands, not claims
  const nums=[...md.matchAll(/(?<![\w.])(0\.\d{2,3})(?![\w])/g)].map(m=>m[1]);
  ok("VALIDATION.md states decimal figures at all",nums.length>8,nums.length+" found");
  /* Every value the constants hold, at the precision they hold it and at one
     more digit, plus the per-dataset correlations the file quotes verbatim
     from the harness table. */
  const pub=new Set();
  Object.values(VALIDATION).forEach(v=>{
    if(typeof v!=="number"||Number.isInteger(v)) return;
    pub.add(v.toFixed(2)); pub.add(v.toFixed(3));
  });
  /* The harness prints these per dataset; the file quotes them when it
     explains a single comparison. They are measurements, not constants, so
     they are listed here with the run that produced them. */
  ["0.269","0.246","0.657","0.618","0.168","0.172","0.369","0.346","0.485",
   "0.438","0.512","0.466","0.381","0.330","0.120","0.110","0.219","0.186",
   "0.104","0.541","0.538","0.412","0.362","0.337","0.142","0.133","0.623",
   "0.756","0.825","0.787","0.776","0.775","0.769","0.762","0.791","0.795",
   /* The per-dataset GC concordances, and the three oof figures the file
      quotes unrounded. Each was checked against the captured run before being
      listed here, not copied from the prose it is meant to police. */
   "0.634","0.709","0.651","0.666","0.545","0.567","0.664","0.549",
   "0.003","0.011","0.022","0.236",
   "0.001","0.002","0.005"].forEach(x=>{pub.add(x); pub.add(x.slice(0,4));});
  const orphan=[...new Set(nums)].filter(x=>!pub.has(x));
  ok("...and every one of them is a figure some run produced",
     orphan.length===0,orphan.join(", ")+" - not in VALIDATION nor in the measured table");
}

G("tools/prose.mjs can actually see what it claims to check");
{
  /* A guard that matches nothing passes forever. This one did: the percent
     sign sat inside a group closed by \b, and % is not a word character, so
     no boundary could ever match after it. Every percentage on the site was
     exempt from the rule the project leans on - and the first run after the
     fix found a two-point drift between the prose and the code (the CDS flat
     optimum, stated as 15 % and computed from 0.17).
     So the expression is taken out of the file and FIRED at examples, rather
     than being read and believed. */
  const src=readFileSync("tools/prose.mjs","utf8");
  const m=src.match(/const UNIT=(\/[\s\S]*?\/[gimsuy]*);/);
  ok("the unit expression was found in tools/prose.mjs",!!m,src.slice(0,80));
  const UNIT=m?eval(m[1]):/$^/;
  const hits=t=>[...String(t).matchAll(new RegExp(UNIT.source,UNIT.flags))].length;
  for(const [what,text] of [
      ["a bare percentage","the CFD term, 29% of the score"],
      ["a French percentage","GC entre 35 % et 75 %"],
      ["a decimal percentage","7.4% of values"],
      ["a length in nt","a 20 nt spacer"],
      ["a count of guides","the 9 pegRNA below"],
      ["a count of transcripts","21 transcrits dans GENCODE"]])
    ok(`...it matches ${what}`,hits(text)>0,JSON.stringify(text));
  /* And does not fire on text that carries no unit at all, or the file would
     be unusable and would be switched off rather than fixed. */
  for(const [what,text] of [
      ["a bare year","Haeussler et al. 2016 assembled them"],
      ["a citation","Nat Biotechnol 2016, 34:184"],
      ["an interpolation","${GC_LO} % and ${GC_HI} %".replace(/\$\{[^}]*\}/g,"\u0000")]])
    ok(`...and not on ${what}`,hits(text)===0,JSON.stringify(text)+" -> "+hits(text));
}

G("the observation count is never called a guide count");
{
  /* 18 568 is a count of guide x dataset OBSERVATIONS: two of the eleven sets
     are the same guides read in a second cell line. VALIDATION.md always said
     so; the Method page, its English twin and README.md all said "guides",
     overstating the count by the difference. Checked wherever the figure
     appears, because it appeared in four places and was corrected in three. */
  const G=String(VALIDATION.guides);                 // 18568
  const withSep=[G,G.replace(/(\d)(\d{3})$/,"$1 $2"),
                   G.replace(/(\d)(\d{3})$/,"$1,$2"),
                   G.replace(/(\d)(\d{3})$/,"$1 $2")];
  const files=["index.html","README.md","VALIDATION.md","js/core/tips.js"];
  const guilty=[];
  for(const f of files){
    const t=readFileSync(f,"utf8");
    for(const form of withSep){
      let i=-1;
      while((i=t.indexOf(form,i+1))>=0){
        const after=t.slice(i+form.length,i+form.length+40).replace(/\s+/g," ");
        if(/^\s*(?:<\/b>)?\s*(guides?|guide\b)(?!\s*[x×])/i.test(after))
          guilty.push(f+": …"+form+after.slice(0,32));
      }
    }
  }
  ok("the figure is found in the documents at all",
     files.some(f=>withSep.some(x=>readFileSync(f,"utf8").includes(x))),
     withSep.join(" / "));
  ok("...and nowhere is it called a count of guides",
     guilty.length===0,guilty.join("  ||  "));
}

G("nothing on screen calls a warning a disqualification");
{
  /* The gate table was corrected to say GC is flagged and not disqualifying,
     and three tooltips on the SAME screen went on saying the opposite - one
     of them hovered from the very column the table describes. Fixing them one
     at a time is how the third was left behind, so this is written over the
     property: no user-facing sentence may say a guide is dropped, eliminated
     or rejected in the same breath as GC.
     What actually disqualifies is read from gates(), not from a list here. */
  const nuc=readFileSync("js/bio/nucleases.js","utf8");
  const body=(nuc.match(/export function gates\([\s\S]*?\n\}/)||[""])[0];
  ok("gates() was extracted",body.length>300,body.slice(0,60));
  /* Everything pushed into the FAILURE list, as opposed to the warning one. */
  const fails=[...body.matchAll(/\bf\.push\(([^)]*)\)/g)].map(m=>m[1]);
  ok("...and something in it can disqualify",fails.length>0,body.slice(0,200));
  ok("...and GC is not among the things that do",
     !fails.some(x=>/GC/i.test(x)),fails.join(" | "));

  const strip=t=>t.replace(/\/\*[\s\S]*?\*\//g,"").replace(/(?<!:)\/\/[^\n]*/g,"");
  const faces=[];
  for(const f of ["js/core/i18n.js","js/core/tips.js"])
    for(const m of strip(readFileSync(f,"utf8")).matchAll(/(["`])((?:[^\\\n]|\\.){12,}?)\1/g))
      faces.push([f,m[2]]);
  for(const m of readFileSync("index.html","utf8")
      .replace(/<!--[\s\S]*?-->/g,"").replace(/<script[\s\S]*?<\/script>/g,"")
      .matchAll(/>([^<>]{12,})</g)) faces.push(["index.html",m[1]]);
  ok("the user-facing text was found for the GC check",faces.length>400,faces.length);
  /* GC_LO2 and GC_SEVERE name GC too. The first version asked for a bare
     "GC" with a word boundary after it, and "_" is a word character - so the
     moment the band was interpolated, the sentence stopped being about GC as
     far as this check could tell, and the mutation that put "le guide est
     écarté" back passed. Found by running that mutation rather than by
     reading the regex. */
  const GCRE=/\bGC(?:\b|_)/;
  const aboutGC=faces.filter(([,t])=>GCRE.test(t));
  ok("...and some of it is about GC",aboutGC.length>=4,aboutGC.length);
  /* "flagged, not dropped" and "signalé, pas écarté" are the correct form, so
     the test looks for the claim WITHOUT its negation. */
  /* Scoped to the SENTENCE that names GC, not to the paragraph around it.
     The first version judged whole entries and flagged m-p4, which says
     "a guide failing a disqualifying criterion is eliminated" in one sentence
     and "GC outside the band is flagged" in the next - both true. A guard
     that cannot tell those apart would be switched off rather than fixed. */
  const sentences=t=>String(t).split(/(?<=[.!?:;])\s+/);
  const DROP=/(?:est|sont)\s+(?:écarté|éliminé|rejeté)|\b(?:is|are)\s+(?:dropped|eliminated|rejected|disqualified)/i;
  const NEG=/pas\s+(?:écarté|éliminé|éliminatoire)|not\s+(?:dropped|disqualif|eliminated|a rejection)|signalé, pas|flagged, not/i;
  const guilty=[];
  for(const [f,t] of aboutGC)
    for(const sen of sentences(t))
      if(GCRE.test(sen)&&DROP.test(sen)&&!NEG.test(sen))
        guilty.push(f+": "+sen.replace(/\s+/g," ").slice(0,90));
  ok("...and no sentence naming GC says the guide is dropped for it",
     guilty.length===0,guilty.join("  ||  "));
  /* The gate table and the tooltips must also agree on what DOES disqualify:
     only a T-run, only under U6. A sentence naming TTTT as a flat rule is the
     old wording. */
  /* Same scoping. A sentence may name TTTT as a criterion as long as the
     condition travels with it: U6, or the run length that actually fails. */
  const tttt=[];
  for(const [f,t] of faces)
    for(const sen of sentences(t))
      if(/TTTT/.test(sen)&&/(?:crit|gate|élimin|disqualif|rejet)/i.test(sen)
         &&!/U6|RNP|\b[4-9]\s*T\b|run of|de suite/i.test(sen))
        tttt.push(f+": "+sen.replace(/\s+/g," ").slice(0,90));
  ok("...nor names TTTT as a criterion without saying when it applies",
     tttt.length===0,tttt.join("  ||  "));

  /* HOW MANY rows disqualify, counted from the table rather than typed into
     the paragraph above it. m-p4 said "two of the rows below do not
     disqualify" when five do not - it had been corrected for exactly this
     and corrected by two. The table's own rows now carry the qualifier, so
     the count is derivable. */
  const ren=readFileSync("js/ui/render.js","utf8");
  const tbl=ren.slice(ren.indexOf("const rows=["),ren.indexOf('$("gateTable")'));
  ok("the gate table was extracted",tbl.length>600,tbl.slice(0,60));
  const rowIds=[...tbl.matchAll(/\["(G\d[a-z]?)",/g)].map(m=>m[1]);
  ok("...with every row",rowIds.length>=7,rowIds.join(","));
  const soft=rowIds.filter(id=>{
    const i=tbl.indexOf('["'+id+'",'); const j=tbl.indexOf('\n',i);
    const line=tbl.slice(i,j<0?tbl.length:j);
    return /pas \u00e9liminatoire|not disqualifying|pas un rejet|not a rejection|crit\u00e8re de l'exon|criterion on the exon|signal\u00e9, pas/.test(line);
  });
  ok("...and five of the seven say they do not disqualify",
     soft.length===5,soft.join(",")+" of "+rowIds.join(","));
  /* And the paragraph above agrees with that count, in both languages. */
  const nums={2:/\bdeux\b|\btwo\b/i,5:/\bcinq\b|\bfive\b/i};
  const p4en=(readFileSync("js/core/tips.js","utf8").match(/"m-p4":"([^"]*)"/)||["",""])[1];
  const p4fr=(readFileSync("index.html","utf8").match(/id="m-p4">([\s\S]*?)<\/p>/)||["",""])[1];
  for(const [lang,txt] of [["English",p4en],["French",p4fr]]){
    ok(`the gate paragraph exists in ${lang}`,txt.length>120,txt.slice(0,60));
    /* The exclusion names the OLD claim, not the word "two": the corrected
       sentence says two rows CAN remove a guide, which is right, and five
       flag. Excluding the word itself made the check fail on the fix. */
    const OLD=/deux des lignes[^.]*pas \u00e9liminatoires|two of the rows below do not disqualify/i;
    ok(`...and counts ${soft.length} flagging rows, not two`,
       nums[soft.length].test(txt)&&!OLD.test(txt),txt.slice(0,160));
  }
}

G("the named windows match the code that uses them");
{
  /* PRIMER_GC could be changed to anything and the suite stayed green: the
     interpolation claim was checked, the VALUE was not. Same for the other
     two windows named during the prose work. Pinned against the behaviour,
     not against a number typed twice: the primer filter is called with
     spacers either side of each bound. */
  const P=readFileSync("js/bio/primers.js","utf8");
  ok("the primer GC window is read from the constant, not typed",
     /gc>=PRIMER_GC\[0\]\s*&&\s*gc<=PRIMER_GC\[1\]/.test(P),
     (P.match(/[^\n]*PRIMER_GC\[0\][^\n]*/)||[])[0]);
  ok("...and is a two-ended window inside 0-100",
     Array.isArray(PRIMER_GC)&&PRIMER_GC.length===2
       &&PRIMER_GC[0]>0&&PRIMER_GC[0]<PRIMER_GC[1]&&PRIMER_GC[1]<100,
     JSON.stringify(PRIMER_GC));
  /* A primer window WIDER than the guide comfort band would be odd enough to
     be worth stopping on: the two describe the same chemistry. */
  ok("...no wider than the guide comfort band it sits inside",
     PRIMER_GC[0]>=GC_COMFORT[0]&&PRIMER_GC[1]<=GC_COMFORT[1],
     JSON.stringify({PRIMER_GC,GC_COMFORT}));
  /* POS_FLAT is the plateau of posTerm, checked by calling it rather than by
     reading the line: the value 1 inside, below 1 just outside. */
  const lo=POS_FLAT[0]/100, hi=POS_FLAT[1]/100;
  near("the flat optimum really is flat at its low end",pt(lo),1);
  near("...and at its high end",pt(hi),1);
  ok("...and falls away below it",pt(lo-0.03)<0.999,pt(lo-0.03));
  ok("...and above it",pt(hi+0.03)<0.999,pt(hi+0.03));
  /* T_RUN_WARN must be below T_RUN_FAIL, or the warning band is empty and the
     gate table's "4 or 5 are flagged" names a range that cannot occur. */
  ok("the T-run warning band is not empty",
     T_RUN_WARN<T_RUN_FAIL&&T_RUN_WARN>=2,
     `warn ${T_RUN_WARN}, fail ${T_RUN_FAIL}`);
}

G("plural agreement: a count of one must not read as a count of many");
{
  /* "1 transcrits proteine-codants analyses" was on screen for every rat
     gene, because RefSeq Curated holds exactly one coding transcript for
     Tp53 - and "1 protein-coding transcripts analysed" in English. The two
     languages break differently, so both are asserted: French pluralises
     from 2, English from anything but 1. */
  const fr=T.fr.f, en=T.en.f;
  const sing=t=>!/\b1 \w+s\b/.test(t);
  ok("French: one transcript is singular",
     /^1 transcrit protéine-codant analysé /.test(fr.found(1,"RefSeq Curated")),fr.found(1,"RefSeq Curated"));
  ok("...and two are plural",
     /^2 transcrits protéine-codants analysés /.test(fr.found(2,"GENCODE")),fr.found(2,"GENCODE"));
  ok("...and zero stays singular, as French requires",
     /^0 transcrit protéine-codant analysé /.test(fr.found(0,"GENCODE")),fr.found(0,"GENCODE"));
  ok("English: one transcript is singular",
     /^1 protein-coding transcript analysed /.test(en.found(1,"RefSeq Curated")),en.found(1,"RefSeq Curated"));
  ok("...and zero is plural, as English requires",
     /^0 protein-coding transcripts analysed /.test(en.found(0,"GENCODE")),en.found(0,"GENCODE"));
  /* Every other status line that interpolates a count, in both languages:
     none of them may print "1 <word>s". The guides line takes two counts, so
     it is called with 1 for both. */
  const one=[["found",[1,"GENCODE"]],["parsed",[1]],["parsedOk",[1,"hg38"]],
             ["guides",[1,1]],["offtReady",[1]],["offtOk",[1]],["offtWait",[1]],
             ["offtLoaded",[1]]];
  for(const [k,args] of one){
    ok(`French ${k}() reads as one, not many`,sing(fr[k](...args)),fr[k](...args));
    ok(`English ${k}() reads as one, not many`,sing(en[k](...args)),en[k](...args));
  }
}

G("every target base editing found reaches the file, whatever the table shows");
{
  /* S.base.hits was sliced to twelve where it is built, and everything
     downstream reads hits - the table, and io/export.js, which builds the
     workbook from the same array. So a target ranked thirteenth was not
     hidden, it was absent from the export as well, under a heading reading
     "27 convertible bases" and two clicks from the Design tab, which
     promises in writing that all are exported whatever is displayed.
     The rule, not the number: the slice belongs to the renderer, and the
     renderer has to say it is slicing. */
  const b=readFileSync("js/tabs/base.js","utf8");
  ok("the stored hits are not capped where they are built",
     /nCand:cands\.length,\s*hits:clean\}/.test(b.replace(/\/\*[\s\S]*?\*\//g,"")),
     (b.match(/hits:clean[^}]*/)||[""])[0].slice(0,60));
  ok("the cap is a named rendering constant",/export const BASE_PREVIEW=\d+/.test(b));
  ok("...applied to the rows, not to the data",
     /const shown=S\.baseShowAll\?B\.hits:B\.hits\.slice\(0,BASE_PREVIEW\)/.test(b));
  ok("...with a control to see the rest",/id="baseMore"/.test(b)&&/S\.baseShowAll=!S\.baseShowAll/.test(b));
  ok("...and a sentence saying how many of how many",
     /affich\u00e9es sur \$\{B\.hits\.length\}/.test(b)&&/of \$\{B\.hits\.length\} shown/.test(b),
     (b.match(/\$\{shown\.length\}[^`]{0,60}/)||[""])[0]);
  /* The toggle is per search: left on from the previous gene it opened a
     table nobody had asked to expand. */
  ok("a new search returns to the preview",/S\.base=null; S\.baseShowAll=false/.test(b));
  /* And the export reads the uncapped array. */
  const x=readFileSync("js/io/export.js","utf8");
  ok("the workbook is built from every hit",/B\.hits\.map/.test(x)&&!/B\.hits\.slice/.test(x));
}

G("a CRISPOR file is read for the enzyme it was computed with, not for SpCas9");
{
  /* Every CRISPOR assertion in this suite, and every manual test before it,
     used one export: a human gene, SpCas9, NGG, 20 nt. Seven nucleases are
     offered and one had ever made the round trip.

     The reader took the first 20 characters of the column CRISPOR writes the
     guide into. CRISPOR's own writer says which side the PAM is on:

       def concatGuideAndPam(guideSeq, pamSeq, pamPlusSeq=""):
           " return guide+pam or pam+guide, depending on pamIsFirst "

     with `elif pamIsCpf1(pam): GUIDELEN = 23; pamIsFirst = True`. So SaCas9
     survived by luck - 21 nt, PAM in 3', first 20 characters are the first 20
     of the spacer on both sides and they match each other - and Cas12a did
     not: TTTV + 23 nt gives the PAM plus 16 nt of spacer, which equals no
     guide the site can generate. Driven in Chrome against a file written each
     way, PAM-first matched 0 of 1 while the other two matched 1 of 1.

     Asserted per nuclease, built the way CRISPOR builds it, so the next
     enzyme added cannot quietly inherit 20. */
  const CR2=await import("../js/bio/crispor-rows.js");
  const N=await import("../js/bio/nucleases.js");
  const BASES="ACGT";
  const pamFor=p=>p.split("").map(c=>c==="N"?"A":c==="R"?"G":c==="V"?"G":c).join("");
  for(const key of Object.keys(N.NUCLEASES)){
    const z=N.NUC(key);
    /* A spacer of the enzyme's own length, distinct per position so a
       truncation shows up as a different string rather than a near miss. */
    const spacer=Array.from({length:z.spacer},(_,i)=>BASES[i%4]).join("");
    const pam=pamFor(z.pam);
    const target=z.side===5 ? pam+spacer : spacer+pam;
    ok(`${key}: the spacer is recovered from CRISPOR's ${z.side===5?"PAM-first":"guide-first"} column`,
       CR2.spacerFromTarget(target,key)===spacer,
       `${target} -> ${CR2.spacerFromTarget(target,key)} , want ${spacer}`);
    const file=["# Genome\thg38","# Position\tchr1:1000-2000",
      "guideId\ttargetSeq\tmitSpecScore\tcfdSpecScore\tofftargetCount",
      `g1\t${target}\t80\t90\t0 - 0 - 0 - 5`].join("\n");
    const m=CR2.guideRows(file,key);
    ok(`${key}: ...so the Guides file yields a row`,!!m&&m.size===1,m&&[...m.keys()]);
    ok(`${key}: ...and the site's own spacer finds it`,
       CR2.lookupRow(m,spacer,key)!==null,[...(m||[]).keys()]);
    const ot=["guideSeq\tmismatchCount\tlocusDesc",
      `${target}\t3\texon:FOO`,`${target}\t4\tintergenic`].join("\n");
    const agg=CR2.offtargetRows(ot,key);
    ok(`${key}: ...and the Off-targets file aggregates under the same key`,
       !!agg&&!!agg[spacer]&&agg[spacer].total===2,agg&&Object.keys(agg));
  }
  /* The defect itself, named: read as SpCas9, the Cas12a file matches
     nothing. If this ever passes, the length is hard-coded again. */
  const c12=N.NUC("cas12a");
  const sp12=Array.from({length:c12.spacer},(_,i)=>BASES[i%4]).join("");
  ok("a Cas12a file read as SpCas9 recovers the wrong sequence",
     CR2.spacerFromTarget("TTTG"+sp12,"wt")!==sp12);
}

G("the wrong CRISPOR file is refused by the slot, in both tabs");
{
  /* Found by dropping the Off-targets export on the Guides zone: the
     guide-check tab said nothing at all and silently re-decided the verdict,
     and the Design tab reported "22 guides matched" over a ranking in which
     every guide had failed G1. Each tab has to refuse it, and each has to
     say something when a file of the RIGHT kind yields no rows - both
     readers answer null for "header only" exactly as for "unreadable", and
     both answers were being dropped on the floor. */
  for(const [f,st] of [["js/tabs/guide.js","stRev"],["js/io/crispor.js","st4"]]){
    const t=readFileSync(f,"utf8");
    ok(`${f} refuses an Off-targets export in the Guides slot`,
       /offtargetExport\(/.test(t)&&/slotOt/.test(t),
       (t.match(/.{0,40}offtargetExport.{0,40}/)||[""])[0]);
    ok(`${f} says so through ${st}, in both languages`,
       new RegExp('say\\("'+st+'",\\(fr\\)=>F\\(\\)\\.slotOt').test(t));
  }
  const g=readFileSync("js/tabs/guide.js","utf8");
  ok("the guide-check tab also refuses a Guides export in the Off-targets slot",
     /guidesExport\(/.test(g)&&/slotGuides/.test(g));
  ok("...and no longer accepts a file that yielded no rows in silence",
     (g.match(/F\(\)\.noRows/g)||[]).length>=2,
     (g.match(/F\(\)\.noRows/g)||[]).length);
  const fr=T.fr.f, en=T.en.f;
  for(const k of ["slotOt","slotGuides"]){
    ok(`${k} is written in both languages`,
       typeof fr[k]==="string"&&typeof en[k]==="string"&&fr[k]!==en[k]);
    ok(`...and ${k} names the slot the file belongs in`,
       /dessous|dessus/.test(fr[k])&&/below|above/.test(en[k]),fr[k].slice(0,70));
  }
}

G("the ranking panel agrees with its own counts, and re-reads how many are wanted");
{
  /* Two defects found by driving the real site against a real CRISPOR
     export, neither of which any harness had reached.

     1. The note that follows the ranking read "1 guides non evalues", and
        "1 guides not assessed" in English. The plural fix that went in with
        the status lines corrected eight of them and left this one, because
        it is written inline in render.js rather than in i18n.js, where the
        helpers and the tests both live. The button just above it, counting
        the same guides, agreed correctly - so the panel contradicted itself
        two lines apart.

     2. "Only N usable guide out of the M requested" used the FRENCH rule in
        English. N is zero whenever no guide survives G1 - the case the
        sentence exists for - so the one count it was written to print was
        the one it got wrong.

     The rule, rather than the two strings: render.js may not roll its own
     plural. sF and sE are exported from i18n.js precisely so that the two
     languages keep their own rule, and a hand-written `n>1?"s":""` in a
     message is how the English half goes wrong unnoticed. */
  const r=readFileSync("js/ui/render.js","utf8");
  ok("render.js imports the two plural helpers",
     /import \{[^}]*\bsE\b[^}]*\bsF\b[^}]*\} from "\.\.\/core\/i18n\.js"/.test(r)
     ||/import \{[^}]*\bsF\b[^}]*\bsE\b[^}]*\} from "\.\.\/core\/i18n\.js"/.test(r),
     r.split("\n").find(l=>/core\/i18n\.js/.test(l)));
  const rolled=r.split("\n")
    .map((l,i)=>[i+1,l])
    .filter(([,l])=>/>1\?"s":""|===1\?"":"s"/.test(l));
  ok("...and rolls no plural rule of its own",rolled.length===0,
     rolled.map(([i,l])=>i+": "+l.trim().slice(0,90)).join(" | "));
  /* The two messages the defects were in, named so a rewrite cannot quietly
     drop the agreement again. */
  const note=(r.match(/\$\{nNot\?`<div class="note warn">[\s\S]*?<\/div>`:""\}/)||[""])[0];
  ok("the \"not assessed\" note was found",note.length>0);
  ok("...and agrees in French",/\$\{nNot\}\s+guide\$\{sF\(nNot\)\}/.test(note),note.slice(0,120));
  ok("...and in English",/\$\{nNot\}\s+guide\$\{sE\(nNot\)\}/.test(note),note.slice(-200));
  ok("the \"usable guides\" shortfall agrees in French",
     /\$\{nOk\}\s+guide\$\{sF\(nOk\)\}\s+exploitable\$\{sF\(nOk\)\}/.test(r));
  ok("...and in English, where zero is plural",
     /\$\{nOk\}\s+usable\s+guide\$\{sE\(nOk\)\}/.test(r));
  /* The helpers must stay exported, or the import above is a syntax error at
     load time and every panel goes with it. */
  const i=readFileSync("js/core/i18n.js","utf8");
  ok("i18n.js exports sF and sE",/export const sF=[\s\S]{0,40}sE=/.test(i),
     (i.match(/^.*sF=.*$/m)||[""])[0].slice(0,90));

  /* Defect 2: how many guides to propose was snapshotted into S.cfg by
     runGene() and never read again, so changing "Guides a retenir" and
     pressing "Compute ranking" - the button whose whole job is to rebuild
     that ranking - changed nothing. Every OTHER field of S.cfg decides which
     guides exist and rightly waits for a new gene analysis; this one only
     decides which rows read "choice n".
     It is read on the BUTTON, not inside parseCrispor. Reading a form field
     belongs to this layer, and crispor:parse is also emitted
     programmatically - by the exonic-floor control, and by e2e-counts.mjs,
     which widens the offer to check that two different chips light up.
     Reading the menu inside the parse overrode the caller every time, which
     is how that harness caught it. */
  const c=readFileSync("js/io/crispor.js","utf8");
  ok("the parse does NOT reach for the menu itself",!/nGuides/.test(c),
     "parseCrispor overrides a caller that set S.cfg.n on purpose");
  ok("the button reads how many guides are wanted",
     /goParse"\)\.onclick=\(\)=>\{[\s\S]{0,400}?\$\("nGuides"\)/.test(r),
     (r.match(/goParse"\)\.onclick[\s\S]{0,120}/)||[""])[0]);
  ok("...and assigns it to the config the ranking reads, before emitting",
     /S\.cfg\.n=wanted;[\s\S]{0,60}emit\("crispor:parse"\)/.test(r));
}

G("the CRISPOR assembly warning names an assembly the reader could pick");
{
  /* The warning said "for example hg19 instead of hg38" whatever the species
     was, so a mouse or rat design was warned against a human assembly it
     could not have produced. Every genome the species menu offers must carry
     its own previous release. */
  const opts=[...readFileSync("index.html","utf8")
    .matchAll(/<select id="species">([\s\S]*?)<\/select>/g)][0][1]
    .matchAll(/value="([^"]+)"/g);
  const species=[...opts].map(m=>m[1]);
  ok("the species menu was found",species.length>=3,species.join(","));
  for(const sp of species)
    ok(`${sp} has a previous assembly named for it`,
       typeof PRIOR_ASM[sp]==="string"&&PRIOR_ASM[sp].length>0,PRIOR_ASM[sp]);
  for(const sp of species)
    ok(`...and ${PRIOR_ASM[sp]} is not ${sp} itself`,PRIOR_ASM[sp]!==sp,PRIOR_ASM[sp]);
  ok("...and no two genomes share one previous assembly",
     new Set(species.map(s=>PRIOR_ASM[s])).size===species.length,
     JSON.stringify(PRIOR_ASM));
  /* And the sentence must no longer carry hg19 or hg38 as literals: if it
     did, the constant above would be decoration. */
  const r=readFileSync("js/ui/render.js","utf8");
  const warn=r.slice(r.indexOf("Vérifiez le génome sur la page CRISPOR"),
                     r.indexOf("Vérifiez le génome sur la page CRISPOR")+1400);
  ok("the warning was found in the source",warn.length>900,String(warn.length));
  ok("...and no longer hard-codes an assembly name",
     !/hg19|hg38|mm10|mm39|rn6|rn7/.test(warn),warn.slice(0,200));
}

G("the gene map prints the number of every exon it has room for");
{
  /* TP53 exon 3 is 22 bp. On the gene model it drew a 7 px box, and the old
     rule - "label it only if the box is wider than 16 px" - erased its
     number, on a diagram whose only job is to say which exon is which. He
     reported it on human TP53 and on rat Tp53; the rule was never about
     width, it was about two numbers landing on the same pixels.
     The geometry here is the real one: renderMap lays boxes out left to
     right with an 11 px gap, so a short exon between two long ones has a
     clear 11 px either side of it. */
  const mk=(spec)=>{let x=12;return spec.map(([n,w])=>{const b={e:{n},x,w};x+=w+11;return b;});};
  const lone=mk([[1,120],[2,120],[3,7],[4,120],[5,120]]);
  const L=exonLabels(lone,null,null);
  ok("a 7 px exon between two wide ones keeps its number",L.has(3),[...L].join(","));
  ok("...and so does every other exon in that gene",L.size===5,[...L].join(","));
  /* The case where dropping was always right: a run of boxes so narrow that
     the numbers would sit on top of each other. Some must go - but not all,
     and not the selected one. */
  const run=Array.from({length:12},(_,i)=>({e:{n:i+1},x:12+i*7,w:6}));
  const R=exonLabels(run,9,null);
  ok("a run of 6 px exons drops the numbers that would overlap",R.size<12,R.size);
  ok("...but still prints some of them",R.size>=2,R.size);
  ok("...and never drops the exon the reader selected",R.has(9),[...R].join(","));
  /* Priority, proved rather than assumed: with the selected exon sandwiched
     between two it would collide with, it wins and they lose. */
  const tight=[{e:{n:1},x:100,w:6},{e:{n:2},x:106,w:6},{e:{n:3},x:112,w:6}];
  const Tsel=exonLabels(tight,2,null);
  ok("the selected exon beats its neighbours for the space",
     Tsel.has(2)&&Tsel.size===1,[...Tsel].join(","));
  const Treco=exonLabels(tight,null,2);
  ok("...and so does the recommended one when nothing is selected",
     Treco.has(2)&&Treco.size===1,[...Treco].join(","));
  /* Two-digit numbers take twice the room, so the rule has to measure the
     number and not just count exons: at a spacing that fits single digits,
     double digits must drop more. */
  const sp=(start)=>Array.from({length:6},(_,i)=>({e:{n:start+i},x:12+i*9,w:8}));
  ok("a two-digit number is given twice the room of a one-digit number",
     exonLabels(sp(100),null,null).size < exonLabels(sp(1),null,null).size,
     `single ${exonLabels(sp(1),null,null).size}, triple ${exonLabels(sp(100),null,null).size}`);
  /* And the old rule must be gone from the source: if "b.w>16" survived
     anywhere, the function above would be decoration. */
  ok("the width rule is gone from renderMap",
     !/b\.w\s*>\s*16/.test(readFileSync("js/ui/map.js","utf8")),"b.w>16 still present");
}

G("excision: the shortest intron that can carry a cut, stated rather than guessed");
{
  /* TP53 intron 5 is 81 nt - measured through the live UCSC API, with the
     site's own model: exons sorted by genomic position give exon 6 at
     7,674,858-7,674,971 and exon 5 at 7,675,052-7,675,236, so 81 nt between
     them. The tab refused exon 5 and explained it with "the introns may be
     too short or too repetitive", a guess printed over a measurement. */
  const TP53_INTRON5=81;
  const need=minFlankIntron();
  ok("the minimum is the two clearances, and nothing else",
     need===INTRON_KEEP+EXON_CLEAR,`${need} vs ${INTRON_KEEP}+${EXON_CLEAR}`);
  ok("an 81 nt intron is below it, as TP53 intron 5 is",
     TP53_INTRON5<need,`${TP53_INTRON5} vs ${need}`);
  /* It used to add the protospacer and its PAM on top. That was wrong, found
     by an outside review: the clearances constrain the CUT, which is what
     scanPAM filters on, and the protospacer binds across whatever sits
     beside it - intact sequence included - without consuming any clearance.
     So the answer does not depend on the nuclease, and the test that the
     answer is RIGHT is the scanner itself rather than a second copy of the
     arithmetic: an intron of exactly this length must accept a cut, and one
     a base shorter must not. Run for every nuclease, because "it no longer
     depends on the nuclease" is the claim being made. */
  const window=(prevEnd,tgtStart)=>
    [Math.max(prevEnd+INTRON_KEEP,tgtStart-280), tgtStart-EXON_CLEAR];
  const canCut=(intron,k)=>{
    const prevEnd=100, tgtStart=prevEnd+intron;
    const [lo,hi]=window(prevEnd,tgtStart);
    if(hi<lo) return false;
    /* A chromosome carrying one site of this nuclease whose cut lands in the
       middle of the window, built from the catalogue rather than typed. */
    const N=NUCLEASES[k], L=tgtStart+400, w=new Array(L).fill("A");
    const mid=Math.floor((lo+hi)/2);
    const pam=N.pam.replace(/N/g,"A").replace(/R/g,"A").replace(/V/g,"A").replace(/[^ACGT]/g,"A");
    const sp="ACGT".repeat(20).slice(0,N.spacer);
    const unit = N.side===3 ? sp+pam : pam+sp;
    /* Place the unit so its cut falls on `mid`: scan a few offsets and keep
       the one the scanner agrees with, rather than deriving it here - that
       derivation is the thing this file must not own a second copy of. */
    for(let off=mid-N.spacer-N.pam.length-2; off<=mid+2; off++){
      if(off<0||off+unit.length>L) continue;
      const w2=w.slice(); for(let i=0;i<unit.length;i++) w2[off+i]=unit[i];
      const dna=w2.join("");
      const s0=Math.max(0,lo-CUT_MARGIN), e0=Math.min(dna.length,hi+CUT_MARGIN);
      const hits=scanPAM(dna.slice(s0,e0),s0,lo,hi+1,k);
      if(hits.length) return true;
    }
    return false;
  };
  for(const k of Object.keys(NUCLEASES)){
    ok(`${k}: an intron of exactly the stated minimum can carry a cut`,
       canCut(need,k),`${k} at ${need}`);
    ok(`${k}: ...and one a base shorter cannot`,
       !canCut(need-1,k),`${k} at ${need-1}`);
  }
  /* And the figure the page prints is not larger than the truth. The old one
     was: with these constants a 120 nt intron accepts a cut while the page
     called 133 nt the minimum, so it refused an exon it could have excised
     and named the wrong other exons as alternatives. */
  ok("the stated minimum does not exceed what the scanner will accept",
     !canCut(need-1,"wt")&&canCut(need,"wt")&&need<=120&&canCut(120,"wt"),
     {need,at120:canCut(120,"wt")});
  /* The clearances themselves still have to be in it, or the page would
     promise a cut that destroys the splice site it is trying to keep. */
  ok("the minimum clears the splice site",need>INTRON_KEEP,need);
  ok("...and the exon edge as well",need===INTRON_KEEP+EXON_CLEAR&&need>EXON_CLEAR,need);
  /* The protospacer has to LIE somewhere, even though it does not consume
     clearance: collect() slices the cut window widened by CUT_MARGIN, so
     that margin has to cover the furthest a unit can reach from its own cut,
     for every nuclease in the catalogue. */
  for(const k of Object.keys(NUCLEASES)){
    const N=NUCLEASES[k], reach=Math.max(N.spacer+N.pam.length-1,N.spacer);
    ok(`${k}: CUT_MARGIN covers how far its protospacer reaches from the cut`,
       CUT_MARGIN>=reach,`${CUT_MARGIN} vs ${reach}`);
  }
  /* And the explanation must no longer hedge where it has the number.
     Comments are stripped first: they quote the old wording on purpose, to
     say what was wrong with it, and a check that cannot tell a quotation
     from the thing itself would force the explanation out of the file. */
  const src=readFileSync("js/tabs/excision.js","utf8");
  const code=src.replace(/\/\*[\s\S]*?\*\//g,"").replace(/^\s*\/\/.*$/gm,"");
  ok("the hedged sentence is gone from the code",
     !/trop courts ou trop répétitifs|too short or too repetitive/.test(code),
     "the guess is still there");
  /* "en amont"/"upstream" named the GENOMIC side while claiming a transcript
     direction, so on every minus-strand gene - TP53 among them - the two
     labels were swapped. A side of an exon is named by its neighbour now. */
  ok("...and so is every 'en amont' / 'upstream' label",
     !/en amont|upstream/i.test(code),
     (code.match(/.{0,60}(en amont|upstream).{0,30}/gi)||[]).slice(0,2).join(" // "));
  /* "en aval" survives in one place and must stay there: a frameshift puts a
     premature stop downstream in the READING FRAME, which has nothing to do
     with which side of the exon a cut sits on. */
  const avals=code.match(/.{0,90}(en aval|downstream).{0,50}/gi)||[];
  ok("...while 'en aval' is left only where it means the reading frame",
     avals.every(x=>/stop|cadre|frame/i.test(x)),
     avals.filter(x=>!/stop|cadre|frame/i.test(x)).slice(0,2).join(" // "));
  /* The column exists in THREE places - the screen, the one-sheet export and
     the sheet inside the project workbook - and only two of them were fixed
     at first. The third was caught by reading the bytes the page writes, not
     the diff. Nothing that builds a row or a cell may label a side with a
     bare direction word again. */
  for(const f of ["js/io/export.js","js/io/project.js","js/tabs/excision.js"]){
    const c=readFileSync(f,"utf8").replace(/\/\*[\s\S]*?\*\//g,"").replace(/^\s*\/\/.*$/gm,"");
    const bad=c.match(/(["'`])(amont|aval|upstream|downstream|AMONT|AVAL|UPSTREAM|DOWNSTREAM)\1/g)||[];
    ok(`${f} labels no side with a bare direction word`,bad.length===0,bad.join(", "));
  }
}

G("the efficiency column is the model the weights were fitted to, not the first one that matches");
/* Found by an outside review. The rs2 weight in js/bio/score.js was fitted
 * against Doench 2016 / Rule Set 2. The column was picked with
 * find("doench","rule set","azimuth","deephf") - the FIRST header containing
 * any of those - and CRISPOR can export several efficiency columns in one
 * file. A file listing Doench '14 before Doench '16 handed a 2014 score to a
 * weight meant for 2016; reversing the two columns reversed the ranking. The
 * defect is invisible by construction: both numbers are in range, both look
 * like scores, and nothing on screen says which model produced the one shown.
 * So the rule is stated as a rule - which model, and what happens when the
 * file does not carry it - and not as one fixture. */
{
  const {guideRows}=await import("../js/bio/crispor-rows.js");
  const SP="AAAACCCCGGGGTTTTACGT";
  /* Two efficiency columns with DIFFERENT values, so the assertion can say
     which one was read rather than only that something was. */
  const file=(...cols)=>guideRows(["targetSeq\t"+cols.map(c=>c[0]).join("\t"),
                                   SP+"CGG\t"+cols.map(c=>c[1]).join("\t")].join("\n"));
  const rs2=m=>m&&m.get(SP)&&m.get(SP).rs2;
  const D14=["Doench '14 score","10"], D16=["Doench '16 score","90"];
  ok("the 2016 column is read whichever order the file lists them in",
     rs2(file(D14,D16))===90&&rs2(file(D16,D14))===90,
     [rs2(file(D14,D16)),rs2(file(D16,D14))]);
  ok("...and the same holds for the Rule Set spelling",
     rs2(file(["Rule Set 3","10"],["Rule Set 2","90"]))===90
     &&rs2(file(["Rule Set 2","90"],["Rule Set 3","10"]))===90,
     [rs2(file(["Rule Set 3","10"],["Rule Set 2","90"])),
      rs2(file(["Rule Set 2","90"],["Rule Set 3","10"]))]);
  /* A single unqualified "Doench" column is what the ordinary CRISPOR TSV
     carries, and it IS the 2016 model: refusing it would break every real
     file to guard against a rare one. */
  ok("a single unqualified Doench column is still accepted",
     rs2(file(["Doench score","75"]))===75,rs2(file(["Doench score","75"])));
  ok("...and so is Azimuth, which is the same model under its own name",
     rs2(file(["Azimuth","75"]))===75,rs2(file(["Azimuth","75"])));
  /* The important half. When the file carries ONLY another model, the honest
     answer is that rs2 is unknown - scoreSet drops a missing term, which
     costs a little discrimination, where reading DeepHF as rs2 costs
     correctness and says nothing about it. */
  for(const h of ["Doench '14 score","Rule Set 3","DeepHF","Azimuth in-vitro",
                  "lindel frameshift","WU-CRISPR"])
    ok(`...while "${h}" alone leaves rs2 unknown rather than wrong`,
       rs2(file([h,"42"]))===null,rs2(file([h,"42"])));
  /* The off-target lock that was already there must survive the new
     selection: cfdOfftargetScore is a property of one predicted site, never
     of the guide. */
  ok("an off-target score column is still never read as the guide's",
     rs2(file(["cfdOfftargetScore","99"]))===null,rs2(file(["cfdOfftargetScore","99"])));
}

G("a spacer that occurs more than once in its window is placed by its cut");
/* Found by an outside review. spacerPos searched a window around the cut for
 * the spacer and then CHECKED the match against the sequence - which cannot
 * separate two occurrences of the same string. A x22 holds three overlapping
 * copies of A x20, all inside one window, and the function took the first. A
 * repeat-tract guide was therefore placed one or two bases off its own cut,
 * and forecastScanned returned null for a guide the scanner had just
 * accepted: no repair prediction, for the guides whose repair outcome is
 * least predictable to begin with. The cut is the discriminator the sequence
 * cannot give, so the rule is asserted on both strands. */
{
  const {spacerPos}=await import("../js/bio/forecast.js");
  const nz=NUCLEASES.wt, SL=nz.spacer;
  /* A x24 so the spacer occurs five times, then a PAM. The guide is the LAST
     copy, which is the one the old code could not reach. */
  const seq="CGTACGTACG"+"A".repeat(24)+"CGGTACGTACGTACG";
  const first=10, last=10+24-SL;                       // 10 and 14
  ok("the fixture really is ambiguous, or the assertion proves nothing",
     seq.indexOf("A".repeat(SL))===first&&last>first
     &&seq.slice(last,last+SL)==="A".repeat(SL),[seq.indexOf("A".repeat(SL)),last]);
  const at=(pos,strand)=>spacerPos(seq,0,
    {spacer:strand==="+"?seq.slice(pos,pos+SL):RC2(seq.slice(pos,pos+SL)),
     cut:strand==="+"?pos+nz.cut:pos+SL-nz.cut, strand},nz);
  ok("the occurrence whose own cut is the guide's cut is the one returned (+)",
     at(last,"+")===last&&at(first,"+")===first,[at(last,"+"),at(first,"+")]);
  ok("...and on the minus strand, where the offset is mirrored",
     at(last,"-")===last&&at(first,"-")===first,[at(last,"-"),at(first,"-")]);
  /* Every copy in the tract, not just the ends: an off-by-one that happened
     to land on a neighbour would pass the two assertions above. */
  ok("...for every copy in the tract, not only its ends",
     [10,11,12,13,14].every(i=>at(i,"+")===i&&at(i,"-")===i),
     [10,11,12,13,14].map(i=>i+":"+at(i,"+")+"/"+at(i,"-")).join(" "));
  /* The contract is unchanged where there is genuinely no answer: a wrong
     number is worse than none, and forecastScanned already handles null. */
  ok("a cut no occurrence accounts for still returns null",
     at(last,"+")!==null&&spacerPos(seq,0,
       {spacer:"A".repeat(SL),cut:3,strand:"+"},nz)===null);
}

G("a variant in the PAM is judged on the motif, not on the overlap");
/* Found by an outside review. The chip said "in a donor carrying the
 * alternative allele the PAM does not exist and the nuclease does not cut
 * that allele at all" from positional overlap alone. SpCas9 reads NGG: a
 * variant at the N changes nothing, and AGG -> CGG was being reported as the
 * worst case there is. Overstating the risk costs a usable guide, which is
 * the same kind of error as missing one, so the allele is substituted into
 * the PAM and tested against the nuclease's own pattern. */
{
  const {annotate,spans}=await import("../js/data/variants.js");
  const PAM0=120;                                      // 120=N 121=G 122=G
  const guide=(strand,pam)=>({spacer:"AAAACCCCGGGGTTTTACGT",pam,strand,
    start:strand==="+"?100:PAM0,
    s:strand==="+"?100:PAM0,e:strand==="+"?123:123,
    gStart:100,cut:117});
  /* spans() derives the PAM window from the guide, so the fixture is checked
     against it rather than against my arithmetic. */
  const snp=(pos,ref,alts)=>({id:"rs"+pos+ref+alts,s:pos,e:pos+1,ref,alts});
  const run=(strand,pam,v)=>{const g=guide(strand,pam);
    annotate(g,{snpOk:true,snps:[v],reps:[]},"wt");return g;};
  const g0=run("+","AGG",snp(121,"G","C"));
  ok("the fixture lands inside the PAM at all",g0.snpPam.length===1,g0.snpPam);
  ok("an allele that leaves the motif satisfied is not called a broken PAM",
     run("+","AGG",snp(120,"A","C")).pamBreaks.length===0
     &&run("+","AGG",snp(120,"A","C")).pamSafe.length===1,
     run("+","AGG",snp(120,"A","C")));
  ok("...and one that removes a required G is",
     g0.pamBreaks.length===1&&g0.pamSafe.length===0,g0);
  ok("...on the second G as well as the first",
     run("+","AGG",snp(122,"G","T")).pamBreaks.length===1);
  /* A multi-allelic site is broken if ANY alternative allele breaks it, and
     safe only if they all leave a working motif: the donor carries one of
     them and nobody knows which. */
  ok("a multi-allelic site needs every allele to keep the motif",
     run("+","AGG",snp(121,"G","A,T")).pamBreaks.length===1
     &&run("+","AGG",snp(120,"A","C,T,G")).pamSafe.length===1,
     [run("+","AGG",snp(121,"G","A,T")).pamBreaks.length,
      run("+","AGG",snp(120,"A","C,T,G")).pamSafe.length]);
  /* An indel may well destroy the PAM. Judging it either way would be the
     same mistake in the other direction, so it is named as unjudged and the
     tooltip says to check it by hand. */
  ok("an indel is left unjudged, not guessed",
     run("+","AGG",{id:"rsDel",s:121,e:123,ref:"GG",alts:"-"}).pamUnsure.length===1,
     run("+","AGG",{id:"rsDel",s:121,e:123,ref:"GG",alts:"-"}));
  /* Found by a second outside review. The unjudged alleles were DROPPED, not
     remembered: alts "C,CTT" at the degenerate N kept the C, found it
     harmless, and the site landed in pamSafe - whose chip states that the
     nuclease cuts both alleles. The insertion had vanished from the record.
     "Unsure" fired only when EVERY allele was dropped, so the one shape where
     a site is part-judged was the one that produced a positive claim from a
     partial reading. The rule, not the instance: a verdict may only be given
     when every allele was read. */
  {
    const mixed=pos=>({id:"rsMix",s:pos,e:pos+1,ref:"A",alts:"C,CTT"});
    const r=run("+","AGG",mixed(120));           // 120 = the N: C is harmless
    ok("a site with one judged and one unjudged allele is not called safe",
       r.pamSafe.length===0,r.pamSafe);
    ok("...it is called unsure, which is what sends the reader to the allele",
       r.pamUnsure.length===1,r.pamUnsure);
    ok("...and the allele nobody could read is kept, not dropped",
       r.snpPam[0].pamSkipped.join(",")==="CTT",r.snpPam[0].pamSkipped);
    ok("...while the one that could be read is still judged",
       (r.snpPam[0].pamKept||[]).length===1&&(r.snpPam[0].pamLost||[]).length===0,
       {kept:r.snpPam[0].pamKept,lost:r.snpPam[0].pamLost});
    /* The chip is the thing the user actually sees, and the claim it must not
       make is the reassuring one. Both languages, because a mutation that
       removes only the French clause would otherwise pass. */
    const cell=fr=>chips(Object.assign({},r,{snpSpacer:[],rep:null}),fr);
    ok("...so the cell does not say the nuclease cuts both alleles",
       !/tolerated/.test(cell(false))&&!/toléré/.test(cell(true)),
       [cell(false),cell(true)].join(" | "));
    ok("...and it raises the warning instead, in both languages",
       /PAM SNP/.test(cell(false))&&/SNP PAM/.test(cell(true)));
    ok("...and says that one unread allele is enough, in both languages",
       /one unjudged allele is enough/.test(cell(false))
       &&/un seul allèle non évalué suffit/.test(cell(true)),
       [cell(false),cell(true)].join(" | "));
    /* And the other half of the rule: a site whose alleles were ALL read
       still gets its verdict, or the fix would have bought honesty by
       refusing to answer anything. */
    ok("a site whose every allele was read still gets a verdict",
       run("+","AGG",snp(120,"A","C,T,G")).pamSafe.length===1
       &&run("+","AGG",snp(121,"G","A,T")).pamBreaks.length===1,"");
    /* A breaking allele outranks an unread one: the reader is already being
       told to drop the guide, and listing it twice says less, not more. */
    const both=run("+","AGG",{id:"rsBoth",s:121,e:122,ref:"G",alts:"A,ATT"});
    ok("a site that breaks on one allele is reported as broken, not as unsure",
       both.pamBreaks.length===1&&both.pamUnsure.length===0,
       {breaks:both.pamBreaks.length,unsure:both.pamUnsure.length});
    ok("...and the three outcomes stay mutually exclusive",
       [r,both,run("+","AGG",snp(120,"A","C"))].every(g=>
         g.pamBreaks.length+g.pamSafe.length+g.pamUnsure.length===g.snpPam.length),"");
  }
  /* The minus strand is the half that was wrong in the cut, five times over.
     It is asserted, not reasoned about: the PAM is written 5'->3' on the
     guide strand, so the genomic offset mirrors AND the base complements. */
  /* On the minus strand the PAM sits at the LOWER coordinate, so the window
     is taken from spans() rather than written out: a fixture that agreed
     with my arithmetic and not with the code would prove nothing. */
  const mw=spans(guide("-","AGG"),"wt");
  ok("the minus-strand PAM window is the low one, as spans() says",
     mw.pam0===100&&mw.pam1===103,mw);
  /* PAM index 0 is the HIGH coordinate and the base is complemented: index 1
     is a required G, whose reference base reads C in forward coordinates. */
  const m=run("-","AGG",snp(mw.pam1-2,"C","G"));
  ok("the minus strand mirrors the offset and complements the base",
     m.snpPam.length===1&&m.pamBreaks.length===1,m);
  ok("...and a minus-strand variant at the N is still tolerated",
     run("-","AGG",snp(mw.pam1-1,"T","G")).pamSafe.length===1,
     run("-","AGG",snp(mw.pam1-1,"T","G")));
  /* The reflection, stated as the property it is: the base that matters is
     the one the GUIDE reads, so the two strands disagree about which
     coordinate is harmless. Swapping the two ends must flip the verdict. */
  ok("...and the two ends of the window do not read alike",
     run("-","AGG",snp(mw.pam0,"C","A")).pamBreaks.length===1
     &&run("-","AGG",snp(mw.pam1-1,"T","G")).pamBreaks.length===0,
     [run("-","AGG",snp(mw.pam0,"C","A")).pamBreaks.length,
      run("-","AGG",snp(mw.pam1-1,"T","G")).pamBreaks.length]);
  /* The chip must speak whatever the annotator left behind: a record that
     carries snpPam without the classification is UNJUDGED, not clean. Losing
     the warning silently is the one failure this feature exists to prevent. */
  ok("an unclassified PAM variant still raises the chip, in both languages",
     /PAM SNP/.test(chips({snpPam:[{id:"rs1"}],snpSpacer:[],rep:null},false))
     &&/SNP PAM/.test(chips({snpPam:[{id:"rs1"}],snpSpacer:[],rep:null},true)));
  ok("...and a tolerated one says so rather than saying nothing",
     /tolerated/.test(chips(Object.assign({},run("+","AGG",snp(120,"A","C")),
       {snpSpacer:[],rep:null}),false)),
     chips(Object.assign({},run("+","AGG",snp(120,"A","C")),{snpSpacer:[],rep:null}),false));
}

G("a weights file that does not fit this model is refused, not averaged to nothing");
/* Found by an outside review. thetaVector turned any unresolved weight into
 * 0, documented as "a feature with no theta entry contributes nothing" -
 * true of ONE missing weight, false of a mismatched FILE. Regenerate the
 * weights from a newer SelfTarget release, rename a feature, truncate the
 * JSON, and every lookup misses: the score vector is all zeros, a softmax
 * over equal values is uniform, and predictProfile returns a smooth profile
 * over several hundred outcomes with a stable frameshift fraction. Nothing is
 * out of range and nothing throws. The reference refuses the mirror case
 * outright (predict.py:62-63), so refusing is upstream behaviour too. */
{
  const theta=JSON.parse(readFileSync("data/forecast-theta.json","utf8"));
  const [seq,pam]=["ATTATTACTCATCGTTAGTTAGGCTTTGCAGCTGGGTAGTTATTCCTATTTTTGTAAATTCTTAATTTACAAATGTCCC",20];
  const gen=generateIndels(seq,pam);
  const names=featureNames();
  const threw=t=>{try{predictProfile(seq,pam,gen,t);return null;}catch(e){return e.message;}};
  ok("the shipped weights are accepted, which is the baseline for the rest",
     threw(theta)===null,threw(theta));
  /* The case that motivated it: nothing matches at all. */
  const alien={}; for(const nm of names) alien["x_"+nm]=0.5;
  ok("a file naming no feature of this model is refused",
     /does not match this model/.test(threw(alien)||""),threw(alien));
  /* And the quieter half: a file that is almost right. One renamed feature
     out of 3633 moves the prediction by an amount nobody can eyeball, which
     is precisely why it may not pass silently. */
  const off=Object.assign({},theta); delete off[names[1000]]; off[names[1000]+"_v2"]=1;
  ok("...and so is one with a single feature renamed",
     /does not match this model/.test(threw(off)||""),threw(off));
  const short=Object.assign({},theta); delete short[names[0]];
  ok("...and one short by a single weight",
     /does not match this model/.test(threw(short)||""),threw(short));
  const extra=Object.assign({},theta); extra.somethingElse=0;
  ok("...and one carrying a weight this model has no feature for",
     /does not match this model/.test(threw(extra)||""),threw(extra));
  /* The message has to say WHICH way it is wrong, or the next person reads a
     truncated file as a renamed one and looks in the wrong place. */
  ok("the refusal counts both sides, so the reader knows which file he has",
     /3632 of 3633/.test(threw(short)||"")&&/3634 entries/.test(threw(extra)||""),
     [threw(short),threw(extra)]);
  /* A Map is the documented second form and must be held to the same rule. */
  ok("a Map of the right weights is accepted and a short one is not",
     threw(new Map(Object.entries(theta)))===null
     &&/does not match this model/.test(threw(new Map(Object.entries(short)))||""),
     threw(new Map(Object.entries(short))));
  /* Refusing has to be survivable: both callers already degrade to "no
     prediction", so the throw must not be swallowed INSIDE the port and
     turned into a number. */
  ok("...and the refusal is thrown, not returned as a profile",
     threw(alien)!==null&&typeof threw(alien)==="string");
}

G("a UCSC track that failed is not reported as a clean one");
/* Found by an outside review. fetchContext never throws - the annotation is a
 * bonus and must not take the design down - so a refused request came back as
 * zero variants, annotate() set snpPam and snpSpacer to empty arrays, and
 * chips() printed nothing: the cell read "checked, clean" for a check that
 * never happened. The module's own docblock says that false reassurance is
 * what it exists to prevent; the one route nobody had closed was its own
 * error path. A `failed` flag was being set already and read by nobody. */
{
  const {chips:vchips}=await import("../js/data/variants.js");
  const txt=g=>vchips(g,false), txtFr=g=>vchips(g,true);
  /* The cell is never empty when something was not looked at. Stated on the
     outcome, not on the flag, because that is what a reader sees. */
  ok("a failed variant query leaves a chip, in both languages",
     txt({snpFailed:true})!==""&&txtFr({snpFailed:true})!=="",
     [txt({snpFailed:true}),txtFr({snpFailed:true})]);
  ok("...and it says UCSC failed, not that the species has no track",
     /UCSC unavailable/.test(txt({snpFailed:true}))
     &&!/not checked/.test(txt({snpFailed:true})),txt({snpFailed:true}));
  ok("...and the repeat track gets the same treatment, having no species gate",
     /UCSC unavailable/.test(txt({snpPam:[],snpSpacer:[],rep:null,repFailed:true})),
     txt({snpPam:[],snpSpacer:[],rep:null,repFailed:true}));
  ok("...naming which of the two it was",
     /variants/.test(txt({snpFailed:true}))
     &&/repeats/.test(txt({repFailed:true,snpPam:[],snpSpacer:[]}))
     &&/variants and repeats/.test(txt({snpFailed:true,repFailed:true})),
     [txt({snpFailed:true}),txt({repFailed:true,snpPam:[],snpSpacer:[]})]);
  /* A species with no variant track AND a failed rmsk has two things to say.
     The early return that used to end this function hid the second. */
  ok("a species badge and a failure chip can both appear",
     /not checked/.test(txt({repFailed:true}))&&/UCSC unavailable/.test(txt({repFailed:true})),
     txt({repFailed:true}));
  /* And the quiet case stays quiet: a real check that found nothing prints
     nothing, which is the whole value of the empty cell. */
  ok("a check that ran and found nothing still prints nothing",
     txt({snpPam:[],snpSpacer:[],rep:null})==="",
     txt({snpPam:[],snpSpacer:[],rep:null}));
  /* annotate() must not claim the check happened. Asserted through the real
     function with a context shaped like a failed fetch, rather than by
     setting the flag by hand. */
  const {annotate:ann}=await import("../js/data/variants.js");
  const g=(o)=>{const x={spacer:"AAAACCCCGGGGTTTTACGT",pam:"AGG",strand:"+",gStart:100,cut:117};
    ann(x,o,"wt");return x;};
  const failed=g({snpOk:true,snpFailed:true,repFailed:true,snps:[],reps:[]});
  ok("a failed context does not produce the arrays that mean 'checked'",
     failed.snpPam===undefined&&failed.snpSpacer===undefined
     &&failed.snpFailed===true&&failed.repFailed===true,failed);
  ok("...so the cell warns instead of reading clean",
     /UCSC unavailable/.test(txt(failed)),txt(failed));
  const fine=g({snpOk:true,snpFailed:false,repFailed:false,snps:[],reps:[]});
  ok("...while a context that succeeded empty is reported as checked",
     Array.isArray(fine.snpPam)&&fine.snpFailed===false&&txt(fine)==="",
     [fine.snpPam,txt(fine)]);
}

G("a dropped connection does not mark every transcript non-canonical for the session");
/* Found by an outside review. refseqSelect cached its result per window, and
 * cached the EMPTY set on any failure, for the life of the page. One dropped
 * request therefore removed the MANE / RefSeq Select flag from every
 * transcript of that window - and a re-run gave the same wrong answer,
 * because the cache answered before the network did. The two failures are not
 * alike: a 4xx is the server saying this assembly has no such track, which
 * will not change within a session; anything else is the request not getting
 * through. Only the first is cacheable, and it is cached per ASSEMBLY, which
 * is what it is a fact about. */
{
  const {refseqTx}=await import("../js/data/ucsc.js");
  const {resetFetchCache}=await import("../js/data/cache.js");
  const TX={ncbiRefSeqCurated:[{name:"NM_1",name2:"GENEX",cdsStart:10,cdsEnd:90,
    chrom:"chr1",chromStart:0,chromEnd:100,strand:"+",exonStarts:"0,",exonEnds:"100,"}]};
  const SEL={ncbiRefSeqSelect:[{name:"NM_1"}]};
  let calls=0, mode="down";
  const real=globalThis.fetch;
  globalThis.fetch=async u=>{
    const url=String(u);
    const json=o=>({ok:true,status:200,json:async()=>o});
    if(/ncbiRefSeqSelect/.test(url)){
      calls++;
      if(mode==="down") return {ok:false,status:503,json:async()=>({})};
      if(mode==="absent") return {ok:false,status:400,json:async()=>({})};
      if(typeof mode==="number") return {ok:false,status:mode,json:async()=>({})};
      return json(SEL);
    }
    if(/ncbiRefSeqCurated/.test(url)) return json(TX);
    return json({});
  };
  try{
    /* A 503, then the network comes back. The second call must ask again and
       must get the right answer - this is the whole finding. */
    const a=await refseqTx("GENEX","hg38","chr1",0,100);
    ok("a transient failure leaves the transcript unflagged, as it must",
       a.length===1&&a[0].canon===false,a);
    mode="up"; resetFetchCache();
    const b=await refseqTx("GENEX","hg38","chr1",0,100);
    ok("...and the next call asks again rather than answering from the failure",
       b.length===1&&b[0].canon===true,[b,calls]);
    /* A 4xx is a stable fact about the assembly, so it is remembered - and
       remembered for the assembly, not for one window, since asking again for
       the next exon of the same gene buys nothing. */
    mode="absent"; resetFetchCache();
    const before=calls;
    await refseqTx("GENEX","mm39","chr1",0,100);
    await refseqTx("GENEX","mm39","chr1",200,300);
    ok("an assembly without the track is asked once, not once per window",
       calls-before===1,calls-before);
    /* ...and remembering it must not leak to another assembly. */
    mode="up"; resetFetchCache();
    const c=await refseqTx("GENEX","hg38","chr1",400,500);
    ok("...and that memory does not spread to an assembly that has the track",
       c.length===1&&c[0].canon===true,c);
    /* Not every 4xx says the track is absent. 429 is rate limiting and 403
       can be a refusal that lifts: remembering either would freeze the same
       wrong answer the per-window cache used to, only for longer. Asserted
       per status, because the distinction is the whole point and "4xx" is
       exactly the shortcut that was wrong. */
    for(const [st,label] of [[429,"rate limiting"],[403,"a refusal"],[500,"a server error"]]){
      mode=st; resetFetchCache();
      const was=calls;
      await refseqTx("GENEX","rn7","chr1",0,100);
      await refseqTx("GENEX","rn7","chr1",0,100);
      ok(`...and ${st} (${label}) is retried, not remembered as an absent track`,
         calls-was===2,calls-was);
    }
    mode="absent"; resetFetchCache();
    const was400=calls;
    await refseqTx("GENEX","danRer11","chr1",0,100);
    await refseqTx("GENEX","danRer11","chr1",0,100);
    ok("...while 400, which names a track that is not there, is remembered",
       calls-was400===1,calls-was400);
  } finally { globalThis.fetch=real; resetFetchCache(); }
}

G("a pasted sequence is stripped of formatting, never of letters");
/* Found by an outside review, and it is the second half of a fix that could
 * not bite. identifySite was taught to refuse a letter it cannot place - a
 * 21 nt paste ending in N used to become a 20 nt spacer and be accepted as
 * SpCas9 - but four handlers in three tabs ran
 * .toUpperCase().replace(/[^ACGT]/g,"") on the textarea first. By the time
 * identifySite saw the value the N was gone, so the refusal it had just
 * grown had nothing to refuse, and an internal N had its flanks spliced
 * together into a sequence nobody pasted. One sanitiser now, in js/bio. */
{
  const {cleanSeq}=await import("../js/bio/seq.js");
  eq("formatting goes: whitespace, digits, quotes, dashes, punctuation",
     cleanSeq(" 5'-ACGT acgt\n12:34 A.C,G-T-").seq,"ACGTACGTACGT");
  eq("...and U is the RNA spelling of T, not an unplaceable letter",
     [cleanSeq("ACGU").seq,cleanSeq("ACGU").bad],["ACGT",[]]);
  /* The whole point: the letter is REPORTED, and the string keeps its length
     so a length check downstream still says "21 nt is not a spacer length". */
  const n21=cleanSeq("ACGTACGTACGTACGTACGTN");
  eq("an N is kept and named, so the length check still sees 21 nt",
     [n21.seq.length,n21.bad],[21,["N"]]);
  const mid=cleanSeq("ACGTACGTACNGTACGTACGT");
  ok("...and an internal one is not deleted with its flanks spliced together",
     mid.seq==="ACGTACGTACNGTACGTACGT"&&mid.bad.join()==="N",mid);
  eq("every unplaceable letter is named once, in the order met",
     cleanSeq("ACGTRYKMN").bad,["R","Y","K","M","N"]);
  eq("a clean sequence reports nothing",cleanSeq("acgtACGT").bad,[]);
  /* The rule, not the four instances: a handler may not reach into a form
     field and delete letters from it. Written against the source because
     that is where the next copy would appear. */
  for(const f of readdirSync("js/tabs")){
    if(!f.endsWith(".js")) continue;
    const c=readFileSync("js/tabs/"+f,"utf8")
      .replace(/\/\*[\s\S]*?\*\//g,"").replace(/^\s*\/\/.*$/gm,"");
    const bad=c.match(/\$\([^)]*\)\.value[^;]{0,80}\[\^ACGT\]/g)||[];
    ok(`js/tabs/${f} does not delete letters out of a form field`,
       bad.length===0,bad.join(" // "));
  }
  /* And the message says which letters, in both languages, naming the field
     it came from - a spacer and a primer send the reader to different boxes. */
  const {badLetters}=await import("../js/core/i18n.js");
  for(const [fr,what,word] of [[true,"spacer","Séquence"],[false,"spacer","Sequence"],
                               [true,"primer","Amorce"],[false,"primer","Primer"]])
    ok(`the refusal names the letters and the field (${what}, ${fr?"fr":"en"})`,
       badLetters(fr,["N","R"],what).startsWith(word)&&/N R/.test(badLetters(fr,["N","R"],what)),
       badLetters(fr,["N","R"],what).slice(0,60));
}

G("an edit written with contradictory coordinates is refused, not reinterpreted");
/* Found by an outside review. HGVS writes an insertion between the two
 * FLANKING nucleotides, so the second coordinate is the first plus one.
 * c.400_900insATG parsed, the 900 was captured and thrown away, and the
 * design came back as an ordinary insertion after c.400 - a contradictory
 * request silently turned into a normal-looking answer, which is the worst
 * way to be wrong in a tab whose output someone orders. A reversed deletion
 * range parsed too, and its negative length travelled downstream. */
{
  const {parseEdit}=await import("../js/tabs/prime.js");
  const cds="ATG"+"AAA".repeat(400);
  const e=t=>parseEdit(t,cds);
  ok("a well-formed insertion between two consecutive bases is accepted",
     e("c.400_401insATG").kind==="ins"&&e("c.400_401insATG").cdsPos===400,e("c.400_401insATG"));
  ok("...and so is the short form with no second coordinate",
     e("c.400insATG").kind==="ins"&&e("c.400insATG").cdsPos===400,e("c.400insATG"));
  ok("a span that is not two consecutive bases is refused by name",
     e("c.400_900insATG").err==="ins-span"&&e("c.400_900insATG").to===900,e("c.400_900insATG"));
  ok("...including a span that goes backwards, and one of zero length",
     e("c.900_400insATG").err==="ins-span"&&e("c.400_400insATG").err==="ins-span",
     [e("c.900_400insATG"),e("c.400_400insATG")]);
  ok("a deletion range is accepted in order and refused reversed",
     e("c.400_405del").cdsEnd===405&&e("c.405_400del").err==="del-reversed",
     [e("c.400_405del"),e("c.405_400del")]);
  ok("...and a single-base deletion still names both ends as itself",
     e("c.400del").cdsPos===400&&e("c.400del").cdsEnd===400,e("c.400del"));
  /* The refusal has to reach the reader in both languages, or it is the same
     silence under another name. Asserted on the source, because the message
     is built inline in designPrime and there is no function to call. */
  const src=readFileSync("js/tabs/prime.js","utf8");
  for(const code of ["ins-span","del-reversed"])
    ok(`the ${code} refusal is written in both languages`,
       (src.match(new RegExp('err==="'+code+'"',"g"))||[]).length===2,
       (src.match(new RegExp('err==="'+code+'"',"g"))||[]).length);
}

G("a splice site is a knockout target only where coding sequence flanks it");
/* Found by an outside review. The loop had grown a guard - skip exons that
 * code nowhere - after a junction lying wholly in the 3' UTR was offered as a
 * knockout target and could rank first. The guard asks whether the EXON
 * codes; the question is whether the JUNCTION does. A penultimate exon
 * holding the natural stop and then 200 nt of 3' UTR passes the guard and
 * still has a donor site 70 nt past the stop, where destroying the splice
 * cannot abolish a protein that has already finished. Read the other way the
 * same test drops a junction upstream of the ATG. */
{
  const {codingJunction}=await import("../js/tabs/base.js");
  /* ChatGPT's fixture, as a transcript record: exons [0,100) and [200,300),
     CDS 0..30, so exon 1 codes - cl is 30 - and its donor at 100 is 70 nt
     downstream of the stop. */
  const utr={cdsStart:0,cdsEnd:30};
  ok("a donor downstream of the natural stop is not a knockout target",
     codingJunction(utr,100)===false,codingJunction(utr,100));
  const whole={cdsStart:0,cdsEnd:300};
  ok("...while the same donor inside the CDS is",
     codingJunction(whole,100)===true);
  /* The 5' UTR is the mirror: an intron upstream of the ATG splices out of a
     region that carries no reading frame. */
  const late={cdsStart:210,cdsEnd:290};
  ok("a junction upstream of the ATG is not one either",
     codingJunction(late,200)===false&&codingJunction(late,250)===true,
     [codingJunction(late,200),codingJunction(late,250)]);
  /* Both ends strict, and said as the reason rather than as an off-by-one: a
     junction exactly at cdsEnd has the stop codon finishing on it, so there
     is nothing downstream left to lose; one exactly at cdsStart has the ATG
     beginning after it. */
  ok("the boundaries themselves are excluded, both of them",
     codingJunction(whole,0)===false&&codingJunction(whole,300)===false,
     [codingJunction(whole,0),codingJunction(whole,300)]);
  /* And the rule is applied, not merely available: nothing in the tab may
     call addSite without passing the junction through it. */
  const bsrc=readFileSync("js/tabs/base.js","utf8")
    .replace(/\/\*[\s\S]*?\*\//g,"").replace(/^\s*\/\/.*$/gm,"");
  const calls=bsrc.match(/^\s*if\(.*addSite\(/gm)||[];
  ok("every splice candidate in the tab is gated on it",
     calls.length===2&&calls.every(c=>/codingJunction\(/.test(c)),calls.join(" // "));
}

G("the two nicks of a PE3 pair are measured on one scale");
/* Found by an outside review. A plus-strand protospacer is stored here by the
 * LAST BASE 5' of its nick; a minus-strand one by the BOUNDARY itself. The
 * secondary guide is always on the opposite strand to the pegRNA, so the
 * subtraction always crossed the two conventions: every PE3 distance the tool
 * computed was one out, which silently costs the guides sitting exactly on
 * either edge of the accepted band. */
{
  const {scanNick2,PE3_MIN:MN,PE3_MAX:MX}=await import("../js/tabs/prime.js");
  /* A window of A, so the only PAM is the one placed deliberately and the
     scan cannot answer with something else. */
  const put=(arr,p,str)=>{ for(let k=0;k<str.length;k++) arr[p+k]=str[k]; };
  const minusWin=(at)=>{ const w=new Array(300).fill("A");
    put(w,at-3,"CCA");                      // reverse complement TGG: a valid NGG
    put(w,at,"ACGTACGTACGTACGTACGT"); return w.join(""); };
  const WANT=RC2("ACGTACGTACGTACGTACGT");
  /* A minus-strand secondary guide whose protospacer begins at `at` nicks at
     the boundary at-3+6. Placed so the physical separation from a plus-strand
     primary nick is exactly MX, then exactly MN - the two values the band
     accepts and the old arithmetic reported as MX+1 and MN-1. */
  const run=(sep)=>{
    const nickIdx=99;                        // plus-strand primary: boundary 100
    /* minusWin(at) puts the reverse PAM at at-3, so the scan reads it at
       i=at-3 and nicks at i+6 = at+3. The primary boundary is nickIdx+1. */
    const at=(nickIdx+1)+sep-3;
    const win=minusWin(at);
    return scanNick2({win,nickIdx,nickStrand:"+",edit:{at:5,len:1},
                      opp:"-",pamKind:"NGG",refWin:"",fromEdited:false})
             .find(o=>o.spacer===WANT);
  };
  ok(`a secondary nick exactly ${MX} nt away measures ${MX}, and is kept`,
     run(MX)&&run(MX).dist===MX,run(MX));
  ok(`...and one exactly ${MN} nt away measures ${MN}`,
     run(MN)&&run(MN).dist===MN,run(MN));
  ok("...and the band is still closed on both sides",
     !run(MX+1)&&!run(MN-1),[run(MX+1),run(MN-1)]);
  /* The mirror: a plus-strand secondary guide under a minus-strand pegRNA,
     which is where the other half of the asymmetry lived. */
  const plusWin=(at)=>{ const w=new Array(300).fill("A");
    put(w,at,"ACGTACGTACGTACGTACGT"); put(w,at+20,"TGG"); return w.join(""); };
  const runP=(sep)=>{
    const nickIdx=100;                       // minus-strand primary: boundary IS 100
    const at=nickIdx+sep-17;                 // plus secondary nicks at at+17
    return scanNick2({win:plusWin(at),nickIdx,nickStrand:"-",edit:{at:5,len:1},
                      opp:"+",pamKind:"NGG",refWin:"",fromEdited:false})
             .find(o=>o.spacer==="ACGTACGTACGTACGTACGT");
  };
  ok(`the mirror case measures ${MX} and ${MN} too`,
     runP(MX)&&runP(MX).dist===MX&&runP(MN)&&runP(MN).dist===MN,
     [runP(MX),runP(MN)]);
  ok("...and is closed on both sides as well",!runP(MX+1)&&!runP(MN-1));
}

G("the edit is looked for where applyEdit actually put it");
/* Found by an outside review. The anchor gEdit is the first edited base in
 * the GENE'S direction, so on a minus-strand gene it is the highest forward
 * coordinate of the edit - and applyEdit knows that: it writes a codon from
 * at-2 and splices an insertion in before at, where the plus strand splices
 * it in after. The PE3b scan re-derived the interval from the anchor instead,
 * landing past the insert on a minus-strand gene, before it on a plus-strand
 * one, and on the wrong end of a minus-strand codon. A PE3b guide that really
 * does cover the inserted bases was then tested against an interval that
 * misses them and disappeared - the quiet direction, because what vanishes is
 * the better design. */
{
  const {editSpans}=await import("../js/tabs/prime.js");
  const S3=o=>editSpans(Object.assign({atRef:100,spliceAt:100,delta:0,gone:0,geneMinus:false},o));
  /* An insertion occupies the splice point itself in the edited window, on
     both strands, because spliceAt is already the strand-aware value. */
  eq("a minus-strand insertion starts at the splice point, not after it",
     S3({kind:"ins",spliceAt:100,delta:3,geneMinus:true}).editEd,{at:100,len:3});
  eq("...and a plus-strand one starts there too",
     S3({kind:"ins",spliceAt:101,delta:3}).editEd,{at:101,len:3});
  /* In the REFERENCE the inserted bases do not exist, so what a PE3 guide
     must stay clear of is the junction they will be spliced into. */
  eq("...while in the reference the span is the junction, not the insert",
     S3({kind:"ins",spliceAt:101,delta:3}).editRef,{at:100,len:2});
  /* The codon, which is the case the anchor got backwards. */
  eq("a minus-strand codon runs back from the anchor",
     S3({kind:"codon",atRef:102,geneMinus:true}).editEd,{at:100,len:3});
  eq("...and a plus-strand codon runs forward from it",
     S3({kind:"codon",atRef:100}).editEd,{at:100,len:3});
  /* A deletion is the insertion mirrored: n bases in the reference, a
     junction in the edited window. */
  eq("a deletion spans its bases in the reference",
     S3({kind:"del",spliceAt:100,delta:-4,gone:4}).editRef,{at:100,len:4});
  eq("...and its junction in the edited window",
     S3({kind:"del",spliceAt:100,delta:-4,gone:4}).editEd,{at:99,len:2});
  eq("a substitution is one base, the same in both",
     [S3({kind:"sub"}).editEd,S3({kind:"sub"}).editRef],[{at:100,len:1},{at:100,len:1}]);
  /* The span is what decides whether a guide is PE3b, so the geometry is
     carried through the real scanner rather than left as arithmetic. */
  const {scanNick2}=await import("../js/tabs/prime.js");
  const w=new Array(300).fill("A");
  for(let k=0;k<20;k++) w[100+k]="ACGT"[k%4];
  w[120]="T"; w[121]="G"; w[122]="G";          // plus-strand PAM after [100,120)
  const win=w.join("");
  const sp="ACGTACGTACGTACGTACGT";
  const cov=at=>!!scanNick2({win,nickIdx:300,nickStrand:"-",edit:{at,len:3},
      opp:"+",pamKind:"NGG",refWin:"GGGG",fromEdited:true}).find(o=>o.spacer===sp);
  ok("a span inside the protospacer makes the guide PE3b",cov(110));
  ok("...and one just past its 3' end does not",!cov(120));
  ok("...nor one ending just before its 5' end",!cov(97));
  ok("...while one overlapping that 5' end by a base does",cov(98));
}

G("a cut is a boundary on the transcript as well as on the genome");
/* Found by an outside review. designQpcr hands genomicToMrna an interbase cut
 * coordinate, and junc.at is interbase too - a cumulative length - so the two
 * are only comparable if the mapping treats the cut as a boundary. It treated
 * it as a base. On the plus strand that is harmless, both counting the bases
 * before the point; on the minus strand it shifted every cut one base, and a
 * cut on an exon's own last boundary fell outside the half-open range and
 * came back -1. The caller reads -1 as "intronic position": the downstream
 * search then started at 0 and every junction filter passed, so a cut at the
 * end of an exon was designed around as though it were not on the mRNA. */
{
  const {genomicToMrna,splice}=await import("../js/tabs/qpcr.js");
  /* Built through splice() from a transcript record, so the blocks are the
     ones production makes rather than ones written here to suit the answer. */
  const rec=(strand)=>({exonStarts:"100,300,",exonEnds:"200,400,",strand});
  const dna="N".repeat(500);
  for(const strand of ["+","-"]){
    const T=splice(rec(strand),dna,0);
    const J=T.junc[0].at;
    ok(`${strand} strand: the junction has one value, from either exon`,
       genomicToMrna(T,strand==="+"?200:300)===J
       &&genomicToMrna(T,strand==="+"?300:200)===J,
       [genomicToMrna(T,200),genomicToMrna(T,300),J]);
    ok(`${strand} strand: the transcript's own ends map, they are not -1`,
       genomicToMrna(T,strand==="+"?100:400)===0
       &&genomicToMrna(T,strand==="+"?400:100)===T.mrna.length,
       [genomicToMrna(T,100),genomicToMrna(T,400),T.mrna.length]);
    ok(`${strand} strand: a boundary inside the intron is still -1`,
       genomicToMrna(T,250)===-1);
    /* The direction of the old error, pinned: one step along the genome is
       one step along the transcript, forwards on the plus strand and
       backwards on the minus one. */
    const mid=genomicToMrna(T,150);
    ok(`${strand} strand: one base along the genome is one along the mRNA`,
       genomicToMrna(T,151)===mid+(strand==="+"?1:-1),
       [mid,genomicToMrna(T,151)]);
  }
  /* And the comparison the caller actually makes: a cut exactly on a junction
     is not downstream of it, on either strand. */
  for(const strand of ["+","-"]){
    const T=splice(rec(strand),dna,0);
    const cutM=genomicToMrna(T,strand==="+"?200:300);
    ok(`${strand} strand: a cut on the junction is not counted downstream of it`,
       T.junc.filter(J=>cutM<0||J.at>cutM).length===0,[cutM,T.junc.map(J=>J.at)]);
  }
}

G("a dimer is judged where the polymerase extends, not only end to end");
/* Found by an outside review. dimer3 compared the two primers' LAST FIVE
 * bases, so it could only see two 3' ends meeting. A 3' end pairing with the
 * INTERIOR of the other primer was invisible - and that is the dimer that
 * matters, because the polymerase extends from the 3' end and what sits
 * opposite it is whatever the geometry puts there. */
{
  const {dimer3,dimer3Run,dimerRisk,structTmMax,primerTm,TM_PREF}=await import("../js/bio/primers.js");
  /* The reviewer's pair, both written 5'->3'. Nineteen of F's 3'-terminal
     bases pair with an internal stretch of R; primer3 2.4.0 puts the
     heterodimer at 66.26 C at 50 mM Na+, 250 nM oligo. */
  const F="AGTACCTGGCCGCTTGCGCACA", R="ATAGTGTGCGCAAGCGGCCAGGTTTC";
  ok("the fixture is the one the review supplied, and the old rule misses it",
     dimer3(F,R)===false&&dimer3(R,F)===false);
  ok("...while the 3'-anchored run finds 19 paired bases",
     dimer3Run(F,R).length===19,dimer3Run(F,R));
  ok("...whose Tm, by this file's own table, is well over the threshold",
     dimerRisk(F,R).hot===true&&dimerRisk(F,R).tm>60,dimerRisk(F,R));
  /* Symmetric: which primer is passed first must not change the verdict. */
  ok("...and the verdict does not depend on the order of the two primers",
     dimerRisk(F,R).hot===dimerRisk(R,F).hot
     &&dimerRisk(F,R).run===dimerRisk(R,F).run,[dimerRisk(F,R),dimerRisk(R,F)]);
  /* A pair with nothing wrong with it stays accepted: a screen that rejects
     everything is not a screen. */
  const c1="ACGTGGCATTACCGAGTTCA", c2="TCAGGTTACCAGCATTGCAC";
  ok("an ordinary pair is still accepted",
     dimerRisk(c1,c2).hot===false&&dimerRisk(c1,c2).end===false,dimerRisk(c1,c2));
  /* The 3' base has to be IN the duplex - that is what "anchored" means, and
     a run that stops one base short of it cannot be extended. */
  const a="AAAAAAAAAAAAAAAAAAAG";
  ok("a run that does not reach the 3' base is not a 3' dimer",
     dimer3Run(a,"TTTTTTTTTTTTTTTTTTTT")==="",dimer3Run(a,"TTTTTTTTTTTTTTTTTTTT"));
  ok("...and the same run with the 3' base paired is one",
     dimer3Run(a,"CTTTTTTTTTTTTTTTTTTT").length===20,
     dimer3Run(a,"CTTTTTTTTTTTTTTTTTTT"));
  /* The threshold is derived, not typed: Primer3's thermodynamic defaults -
     PRIMER_MAX_SELF_END_TH, PRIMER_PAIR_MAX_COMPL_END_TH - are 47 C, which
     its manual states is "10 degrees lower than the default value of
     PRIMER_MIN_TM" (57). TM_PREF[0] here is 57, so the same subtraction
     gives the same number from this file's own window. */
  ok("the structure threshold is the preferred window's floor, less 10",
     structTmMax()===TM_PREF[0]-10&&structTmMax()===47,structTmMax());
  /* And the old four-base terminal rule is kept, not replaced: it catches a
     weaker class - a short 3' overlap primes measurably even below the Tm
     threshold, because extension stabilises it as it goes. */
  ok("the four-base terminal rule still fires on its own class",
     dimerRisk("AAAAAAAAAAAAAAAAGCTA","AAAAAAAAAAAAAAAATAGC").end===true);
  /* Found by a second outside review. The two directions were ranked by RUN
     LENGTH and the winner's Tm was then reported - a thermodynamic question
     answered with a ruler. Composition decides the Tm, so the longer run is
     routinely the colder one, and the hotter direction was discarded before
     its Tm was ever computed. Stated as the property rather than as the
     fixture: the Tm a pair is judged on must be the highest of the two
     directions, whichever run is longer. */
  {
    const hot="TCGCCGCGGCCTTATATATATATAT", cold="AATATATATATATTTGGCCGCGGCG";
    const runs=[dimer3Run(hot,cold),dimer3Run(cold,hot)];
    ok("the fixture has a long cold run and a short hot one, which is the trap",
       runs[0].length>runs[1].length
       &&primerTm(runs[0])<structTmMax()&&primerTm(runs[1])>=structTmMax(),
       runs.map(r=>r+" "+primerTm(r).toFixed(1)).join(" | "));
    ok("...and the old rule would have let it through",
       dimer3(hot,cold)===false&&dimer3(cold,hot)===false);
    ok("...so the pair is judged on the hotter duplex, not the longer one",
       dimerRisk(hot,cold).hot===true&&dimerRisk(hot,cold).run===runs[1],
       dimerRisk(hot,cold));
    ok("...and the order of the two primers still does not change it",
       dimerRisk(hot,cold).tm===dimerRisk(cold,hot).tm,
       [dimerRisk(hot,cold),dimerRisk(cold,hot)]);
    /* The rule, over pairs rather than over one fixture: reported Tm is the
       max of the two directions, always. A length-ranked implementation
       fails this wherever composition and length disagree. */
    /* Math.imul, not seed*1103515245: the plain multiply leaves 2^53 behind
       on the first step, the bits below it are lost, and the generator
       collapses to a handful of distinct oligos. Measured while writing this
       - the degenerate version produced ZERO pairs with a run at both ends in
       200 000 draws, where a sound one produces about 300, so the loop
       claimed to be a survey and was a constant. */
    const rnd=(seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;})(7);
    const B="ACGT", oligo=n=>Array.from({length:n},()=>B[(rnd()*4)|0]).join("");
    let checked=0, wrong=0;
    for(let i=0;i<12000;i++){
      const x=oligo(18+((rnd()*9)|0)), y=oligo(18+((rnd()*9)|0));
      const rs=[dimer3Run(x,y),dimer3Run(y,x)].filter(r=>r.length>=5);
      if(!rs.length) continue;
      checked++;
      const best=Math.max(...rs.map(r=>primerTm(r)));
      if(Math.abs(dimerRisk(x,y).tm-best)>1e-9) wrong++;
    }
    ok("over 12000 pairs, the Tm reported is the hotter direction's, every time",
       checked>400&&wrong===0,{checked,wrong});
  }
}

G("what this file does not screen is said, not left blank");
/* Found by an outside review: ACATCTCCGGTTTAAACCGGAGATGT passes primerStats
 * with ok:true, and primer3 puts its hairpin at 72.27 C - an 11 bp stem
 * round a 4 nt loop, so the primer spends the anneal folded on itself.
 * The obvious patch is a longest-perfect-stem scan. Measured against
 * primer3's own hairpin model on 6000 random 18-26mers: 18.5 % of ordinary
 * primers already exceed its 47 C threshold, and a stem>=4 rule flags 23 %
 * of everything while catching 54 % of them - because primer3 folds with
 * bulges, internal mismatches and dangling ends, which is most of what it
 * finds. That scan would LOOK like a hairpin check and not be one.
 * So the module says so instead, and the assertion is that it says so where
 * a reader can see it. An empty warning column reads as "checked, clean",
 * which is the same false reassurance js/data/variants.js exists to stop. */
{
  const {hairpinUnchecked,primerStats}=await import("../js/bio/primers.js");
  const H="ACATCTCCGGTTTAAACCGGAGATGT";
  ok("the primer the review supplied still passes the checks there ARE",
     primerStats(H).ok===true,primerStats(H));
  for(const fr of [true,false]){
    const t=hairpinUnchecked(fr);
    ok(`the sentence names hairpins and names a tool to use (${fr?"fr":"en"})`,
       /épingle|hairpin/i.test(t)&&/Primer3/.test(t)&&/OligoAnalyzer/.test(t),t.slice(0,80));
    ok(`...and refuses the "empty means clean" reading (${fr?"fr":"en"})`,
       /propre|clean/.test(t),t.slice(-90));
  }
  /* Every tab that hands the reader primers to order has to carry it. The
     list is the tabs, not a count, so a new one is not quietly exempt. */
  for(const f of ["js/tabs/primers.js","js/tabs/qpcr.js","js/tabs/excision.js"])
    ok(`${f} prints it`,/hairpinUnchecked\(fr\)/.test(readFileSync(f,"utf8")),f);
  /* WHY it is absent, stated at the right strength. The sentence used to say
     the check "needs a second published table this file does not carry",
     which describes a gap someone could close in an afternoon by fetching a
     paper - and that reading is wrong. There is no paper to fetch: Zuker 2003
     (Nucleic Acids Res 31:3406) records that the loop parameters in mfold,
     and so in UNAFold, and so in primer3's thal.c, were estimated by
     SantaLucia, entered the package by personal communication, and remain
     unpublished. SantaLucia 1998 (PNAS 95:1460), which IS the source of the
     NN table this file computes Tm with, is duplex-only and carries none.
     A sentence that says "not carried here" invites the next person to go and
     port a table that does not exist; one that says "never published" tells
     them the truth. Pinned in both languages, and pinned negatively too, so
     a well-meaning rewrite cannot quietly restore the weaker claim. */
  for(const fr of [true,false]){
    const t=hairpinUnchecked(fr);
    ok(`...and the reason given is "never published", not "absent here" (${fr?"fr":"en"})`,
       /jamais .{0,14}publi|never been published/i.test(t)
       &&!/seconde table publi|second published table|ne porte pas|does not carry/i.test(t),
       t.slice(0,240));
    ok(`...with the source for that claim (${fr?"fr":"en"})`,
       /Zuker 2003/.test(t)&&/31:3406/.test(t),t.slice(-150));
  }
  /* ...and the engineering reason behind the sentence has to live in the
     source too, with the same citation. This file's history is the argument:
     the NN table sat under a Breslauer attribution while holding SantaLucia
     numbers, because the comment and the thing it described were free to
     drift. A reason that exists in only one of the two places is a reason
     that can be edited away without anyone noticing. */
  {
    const src=readFileSync("js/bio/primers.js","utf8");
    const head=src.slice(0,src.indexOf("export const hairpinUnchecked"));
    ok("the comment behind the sentence names the unpublished parameters, thal.c and the source",
       /unpublished/.test(head)&&/Zuker 2003/.test(head)&&/thal\.c/.test(head),
       head.slice(-240));
  }
}

G("a CRISPOR file is read for the PAM it was searched under");
/* Found by an outside review. readMeta has always collected the "# PAM"
 * header and nothing read it, so a file computed for NGG was accepted as the
 * specificity of an SpG design, whose PAM is NGN. The on-target matches
 * either way - an NGG site is also an NGN site - so no sequence check can
 * catch it, and the guide was presented as assessed against a search that
 * never looked at most of its off-target space. */
{
  const {pamCovers}=await import("../js/bio/nucleases.js");
  const {metaMismatch,readMeta}=await import("../js/bio/crispor-rows.js");
  ok("a PAM covers itself",pamCovers("NGG","NGG")&&pamCovers("TTTV","TTTV"));
  ok("...a wider one covers a narrower one",
     pamCovers("NGN","NGG")&&pamCovers("NRN","NGG"));
  ok("...and a narrower one does not cover a wider one",
     !pamCovers("NGG","NGN")&&!pamCovers("NGG","NRN"));
  ok("...nor a different one of the same length",!pamCovers("NGA","NGG"));
  ok("...nor one of another length",!pamCovers("NNGRRT","NGG")&&!pamCovers("NGG","NNGRRT"));
  /* Both separators. The class was [\t ,;], so a colon - "# Genome: hg38" -
     matched nothing, and an unparsed header is not an error downstream: a
     missing field makes metaMismatch return null, which reads as "nothing to
     object to". Every genome, locus and PAM guard would have been silently
     off for a file written that way, and the suite would have been green
     throughout. */
  for(const sep of ["\t"," ",": "]){
    const m=readMeta([`# Genome${sep}hg38`,`# Position${sep}chr1:101-300`,`# PAM${sep}NGG`]);
    ok(`a header separated by ${JSON.stringify(sep)} is read`,
       m.genome==="hg38"&&m.pam==="NGG"&&/^chr1:/.test(m.position||""),m);
  }
  const meta=p=>readMeta(["# Genome hg38","# Position chr1:101-300","# PAM "+p]);
  const want={species:"hg38",chrom:"chr1",from:100,to:300};
  ok("the header is read at all",meta("NGG").pam==="NGG",meta("NGG"));
  ok("a file searched under the configured PAM is accepted",
     metaMismatch(meta("NGG"),Object.assign({pam:"NGG"},want))===null);
  /* The case that motivated it: the file is narrower than the nuclease. */
  const r=metaMismatch(meta("NGG"),Object.assign({pam:"NGN"},want));
  ok("...one searched under a NARROWER PAM is refused, by name",
     !!r&&r.kind==="pam"&&r.got==="NGG"&&r.want==="NGN",r);
  /* ...and the other direction is sound: a wider search covered everything
     the configured one would have, so refusing it would cost a re-run for
     nothing. */
  ok("...and one searched under a WIDER PAM is accepted",
     metaMismatch(meta("NGN"),Object.assign({pam:"NGG"},want))===null);
  /* A file with no PAM header is old, not wrong: the other checks still
     apply and this one cannot. */
  ok("a file that states no PAM is not refused for it",
     metaMismatch(readMeta(["# Genome hg38"]),Object.assign({pam:"NGG"},want))===null);
  /* The refusal has to reach the reader in both languages and say which PAM
     to re-run under, or it is a dead end. */
  const {F:FI}=await import("../js/core/i18n.js");
  const L=globalThis.__lang;
  for(const lang of ["fr","en"]){
    const {S:ST}=await import("../js/core/state.js"); const keep=ST.lang; ST.lang=lang;
    const msg=FI().wrongPam("NGG","NGN","SpG");
    ok(`the refusal names both PAMs and the nuclease (${lang})`,
       /NGG/.test(msg)&&/NGN/.test(msg)&&/SpG/.test(msg),msg.slice(0,70));
    ST.lang=keep;
  }
  void FI; void L;
}

G("a ranking that rejected everything is not a ranking that has not run");
/* Found by an outside review, and it is the one that reaches the order form.
 * Both the Summary sheet and the export question fell back to "the first
 * guide that passes the gates computable without a genome" whenever nothing
 * was ranked. That covers two opposite states: CRISPOR has not been run, and
 * CRISPOR ran and rejected every candidate. In the second, the workbook
 * printed under "TO ORDER" a guide the off-target assessment had just thrown
 * out, with no mark on it, in the one sheet a reader opens to find what to
 * buy. */
{
  const {S:ST,assessed}=await import("../js/core/state.js");
  const {projectSheets:PS}=await import("../js/io/project.js");
  const keep={final:ST.final,guides:ST.guides,cfg:ST.cfg,primers:ST.primers,qpcr:ST.qpcr,exc:ST.exc,lang:ST.lang};
  const SPACER="ACGTACGTACGTACGTACGT";
  const guide={spacer:SPACER,pam:"AGG",fails:[],needG:true};
  const sum=()=>{ const sh=PS().find(x=>/Résumé|Summary/.test(x.name));
    return sh?sh.aoa.map(r=>r.join(" | ")).join("\n"):""; };
  try{
    ST.lang="en"; ST.cfg={gene:"TP53",species:"hg38"}; ST.primers=null; ST.qpcr=null; ST.exc=null;
    /* Before any file: the fallback is right, and stays. */
    ST.guides=[guide]; ST.final=[];
    /* The fallback still offers the spacer - it is the only one there is -
       but it used to be printed under the very same words as a ranked guide,
       "sgRNA #1", so a reader ordered it believing an off-target assessment
       stood behind the number. Passing the sequence gates is not an
       off-target assessment. Found by an outside review. */
    ok("before a CRISPOR file, assessed() is false and the fallback still offers the spacer",
       assessed()===false&&sum().includes(SPACER),sum().slice(-200));
    ok("...but it is not dressed as a ranked choice",
       !/sgRNA #\d/.test(sum()),sum().slice(-260));
    ok("...and the sheet says the specificity has not been assessed",
       /specificity is not assessed/.test(sum()),sum().slice(-260));
    /* After a file that rejected everything: assessed() is true, and the
       spacer must not appear as something to order. */
    ST.final=[{spacer:SPACER,pam:"AGG",gateFail:"G1",cfd:10,S:0,strand:"+",gc:50,cut:100,fails:[],warns:[]}];
    const after=sum();
    ok("after one that rejected everything, assessed() is true",assessed()===true);
    ok("...and no spacer is offered under TO ORDER",
       !after.includes("sgRNA #1 | "+SPACER)&&!/sgRNA #1/.test(after),after.slice(-200));
    ok("...and the sheet says why, rather than leaving the line out",
       /rejected every candidate/.test(after),after.slice(-240));
    /* And a ranking that DID rank something is unaffected. */
    ST.final=[{spacer:SPACER,pam:"AGG",finalRank:1,needG:true,S:72,strand:"+",gc:50,cut:100,fails:[],warns:[]}];
    ok("...while a ranked guide is still offered",
       /sgRNA #1/.test(sum())&&sum().includes(SPACER),sum().slice(-200));
  } finally { Object.assign(ST,keep); }
  /* The export question reads from the same fact, in the same module, so the
     two cannot answer differently. */
  const sc=readFileSync("js/io/scope.js","utf8");
  ok("the export question asks the same question, from the same place",
     /assessed\(\)/.test(sc)&&/from "\.\.\/core\/state\.js"/.test(sc),
     (sc.match(/assessed\(\)/g)||[]).length);
  ok("...in both of its fallbacks, the candidate list and the run list",
     (sc.match(/assessed\(\)/g)||[]).length>=2);
}

G("a guide table can be read without the sheet next to it");
/* Found by an outside review. The export question lets the Summary be
 * unticked, so a guide table can be the whole file a colleague receives -
 * and it named neither gene nor assembly nor transcript nor exon. It also
 * said less about the ranking than the per-tab export did: the exonic
 * off-target columns, which are what the ranking orders on, existed only
 * there, and an absent mismatch count was an empty cell, which reads as a
 * guide with no off-targets. And neither sequence column was marked at the
 * one moment it matters - the Spacer is what you order, the PAM is what you
 * must not, and the spacer cell can be one base longer than its own heading
 * because of the g the U6 promoter needs. */
{
  const {S:ST}=await import("../js/core/state.js");
  const {projectSheets:PS}=await import("../js/io/project.js");
  const keep={cfg:ST.cfg,ref:ST.ref,exon:ST.exon,src:ST.src,fetched:ST.fetched,
              final:ST.final,guides:ST.guides,primers:ST.primers,qpcr:ST.qpcr,
              exc:ST.exc,lang:ST.lang};
  const g=(sp,r,extra)=>Object.assign({spacer:sp,pam:"TTTV",finalRank:r,needG:false,
    S:70,strand:"+",gc:50,cut:100,fails:[],warns:[],rs2:60,cfd:80,mit:75,oofFinal:66},extra||{});
  try{
    ST.lang="en"; ST.cfg={gene:"TP53",species:"hg38",nuc:"cas12a",n:3};
    ST.ref={name:"NM_000546",chrom:"chr17"}; ST.exon={n:4}; ST.src="GENCODE";
    ST.fetched="2026-11-04"; ST.guides=[]; ST.primers=null; ST.qpcr=null; ST.exc=null;
    ST.final=[g("AAAACCCCGGGGTTTTACGTAAA",1,{mm:[0,0,1,4],exonN:2,exonGenes:["TP53BP1"],exonWorst:0.55}),
              g("TTTTGGGGCCCCAAAATGCAGGG",2,{offTotal:7}),
              g("GGGGTTTTAAAACCCCTGCACCC",3,{})];
    const sh=PS().find(x=>/Ranked|class/.test(x.name));
    ok("the ranked sheet is in the workbook",!!sh,PS().map(x=>x.name).join(", "));
    const rows=sh.aoa, head=rows.find(r=>Array.isArray(r)&&r.indexOf("CFD")>=0);
    const txt=rows.map(r=>r.join(" | ")).join("\n");
    const body=rows.slice(rows.indexOf(head)+1);
    ok("...and it names the gene, the assembly and the exon it is about",
       /\| TP53/.test(txt)&&/hg38/.test(txt)&&/Target exon \| 4/.test(txt),
       rows.slice(0,9).map(r=>r.join("=")).join(" / "));
    ok("...and the catalogue the exon was numbered in, with the day it was read",
       /GENCODE/.test(txt)&&/NM_000546/.test(txt)&&/2026-11-04/.test(txt));
    const spCol=head.findIndex(c=>/^Spacer /.test(c));
    const pamCol=head.findIndex(c=>/^PAM /.test(c));
    ok("...marks the spacer column as the thing to order",
       /TO ORDER/.test(head[spCol]),String(head[spCol]));
    ok("...and the PAM column as the thing NOT to order, with this nuclease's own motif",
       head[pamCol]==="PAM TTTV 5' of the spacer — DO NOT ORDER",String(head[pamCol]));
    ok("...and explains the extra base the spacer column can carry",
       /Leading lowercase g/.test(txt)&&/U6/.test(txt));
    ok("...and carries the exonic off-target columns the ranking orders on",
       head.some(c=>/Exonic off-targets/.test(c))&&head.indexOf("Worst exonic CFD")>0,
       head.join(" | "));
    const exCol=head.findIndex(c=>/Exonic off-targets/.test(c));
    ok("...with the paralogue named, which is what makes the count actionable",
       /TP53BP1/.test(String(body[0][exCol])),String(body[0][exCol]));
    const mmCol=head.indexOf("0/1/2/3 MM");
    ok("a guide whose bins were read prints them",body[0][mmCol]==="0/0/1/4",String(body[0][mmCol]));
    ok("...one with only CRISPOR's total prints the total, rather than nothing",
       body[1][mmCol]==="total 7",String(body[1][mmCol]));
    ok("...and one with neither says so, instead of looking like a clean guide",
       body[2][mmCol]==="not read",String(body[2][mmCol]));
  } finally { Object.assign(ST,keep); }
}

G("a Tm is labelled with the concentration it was computed at");
/* Found by an outside review. The primer-concentration control takes effect
 * at the next DESIGN, not at the next render - that is the rule this
 * codebase states for every form field. The workbooks read the live control
 * at export time, so designing at one concentration, changing the control
 * and exporting without re-running printed the new concentration beside the
 * old Tm. About 2 C across the offered range, and the annealing temperature
 * the sheet recommends is derived from that Tm. */
{
  const {S:ST}=await import("../js/core/state.js");
  const {projectSheets:PS}=await import("../js/io/project.js");
  const {sheetFor}=await import("../js/io/export.js");
  const keep={cfg:ST.cfg,primers:ST.primers,qpcr:ST.qpcr,exc:ST.exc,final:ST.final,
              guides:ST.guides,lang:ST.lang,primerNM:ST.primerNM};
  const P=s0=>({seq:s0,tm:60,gc:50,run:2,clamp:true,ok:true});
  try{
    ST.lang="en"; ST.cfg={gene:"TP53",species:"hg38"}; ST.final=[]; ST.guides=[];
    ST.qpcr=null; ST.exc=null;
    ST.primers={gene:"TP53",species:"hg38",spacer:"ACGTACGTACGTACGTACGT",pol:"q5",
      nM:250, picked:[{F:P("ACGTGGCATTACCGAGTTCA"),R:P("TCAGGTTACCAGCATTGCAC"),
                       amp:500,toCut:200,independent:true}]};
    /* The reader moves the control AFTER designing and exports without
       re-running. The design is unchanged; so must its stated conditions be. */
    ST.primerNM=1000;
    const line=t=>(t.split("\n").find(r=>/Primer concentration/.test(r))||"");
    const proj=line(PS().find(x=>/Sanger/.test(x.name)).aoa.map(r=>r.join(" | ")).join("\n"));
    ok("the project Sanger sheet states the concentration the Tm was computed at",
       /250 nM/.test(proj)&&!/1000/.test(proj),proj);
    const one=line(sheetFor("primers").aoa.map(r=>r.join(" | ")).join("\n"));
    ok("...and so does the single-sheet export",
       /250 nM/.test(one)&&!/1000/.test(one),one);
    /* A design that predates the field, or one that never ran, has nothing
       stored: the value in force is then the honest answer. */
    delete ST.primers.nM;
    const fb=line(PS().find(x=>/Sanger/.test(x.name)).aoa.map(r=>r.join(" | ")).join("\n"));
    ok("...and falls back to the control when the design recorded nothing",
       /1000 nM/.test(fb),fb);
  } finally { Object.assign(ST,keep); }
}

G("an NMD assessment that did not run is not exported as a clean result");
/* Found by an outside review. The base-editing sheet printed "ok" both when
 * the exon carries no NMD risk AND when no exon row could be found for the
 * hit at all - `(h.exonRow && h.exonRow.nmdRisk) ? "risk" : "ok"`. The two
 * are opposite states: one is a prediction, the other is the absence of one,
 * and the reader cannot tell them apart in the file. */
{
  const {S:ST}=await import("../js/core/state.js");
  const {sheetFor}=await import("../js/io/export.js");
  const keep={base:ST.base,lang:ST.lang};
  const hit=row=>({spacer:"ACGTACGTACGTACGTACGT",pam:"AGG",strand:"+",pos:5,
                   bystanders:[],label:"stop",aa:"Q61*",exon:4,gc:50,needG:false,exonRow:row});
  try{
    ST.lang="en";
    ST.base={gene:"TP53",species:"hg38",chrom:"chr17",ref:"NM_000546",strat:"stop",
             editor:"cbe",editorName:"BE4max",window:[4,8],pamKind:"NGG",nCand:12,
             hits:[hit({n:4,nmdRisk:false}),hit({n:4,nmdRisk:true}),hit(undefined)]};
    const rows=sheetFor("base").aoa;
    const head=rows.find(r=>r[0]==="#");
    const col=head.indexOf("NMD risk");
    const body=rows.slice(rows.indexOf(head)+1);
    ok("the base-editing sheet has an NMD column",col>0,head.join(" | "));
    ok("an exon carrying no NMD risk reads ok",body[0][col]==="ok",String(body[0][col]));
    ok("...one in the escape zone reads risk",body[1][col]==="risk",String(body[1][col]));
    ok("...and one whose exon was never found says so, instead of ok",
       body[2][col]==="not assessed",String(body[2][col]));
  } finally { Object.assign(ST,keep); }
}

G("the order block names the guide the designs actually rest on");
/* Reported: "the sgRNA chosen by the user if not the first one should be
 * listed in the first sheet in the to order section." The block printed
 * whichever guide was ranked first and appended, to the forward primer, a
 * note that the pair had come from somewhere else - so the one sheet headed
 * A COMMANDER listed a guide and two primer pairs belonging to two different
 * experiments, and a reader who ordered the block as printed could run
 * neither. Confirmed by an outside review, which added the cases below. */
{
  const {S:ST}=await import("../js/core/state.js");
  const {projectSheets:PS}=await import("../js/io/project.js");
  const keep={cfg:ST.cfg,primers:ST.primers,qpcr:ST.qpcr,exc:ST.exc,final:ST.final,guides:ST.guides,lang:ST.lang};
  const P=s0=>({seq:s0,tm:60,gc:50,run:2,clamp:true,ok:true});
  const A="AAAACCCCGGGGTTTTACGT", B="TTTTGGGGCCCCAAAATGCA", X="GGGGTTTTAAAACCCCTGCA";
  const rank=(sp,r)=>({spacer:sp,pam:"AGG",finalRank:r,needG:false,S:70,strand:"+",
                       gc:50,cut:100,fails:[],warns:[]});
  const sang=sp=>({gene:"TP53",species:"hg38",spacer:sp,pol:"q5",
    picked:[{F:P("ACGTGGCATTACCGAGTTCA"),R:P("TCAGGTTACCAGCATTGCAC"),
             amp:500,toCut:200,independent:true}]});
  const qp=sp=>({gene:"TP53",species:"hg38",spacer:sp,chem:"sybr",
    picked:[{F:P("CCATGGTACCGATTACGGTA"),R:P("GGTACCATGGCTTAACCGTA"),amp:120,
             J:{leftExon:4,rightExon:5},spanning:true,gBlock:true,run3:0,dCut:30,
             independent:true}]});
  const sum=()=>{ const sh=PS().find(x=>/Résumé|Summary/.test(x.name));
    const t=sh?sh.aoa.map(r=>r.join(" | ")).join("\n"):"";
    return t.slice(t.indexOf("TO ORDER")); };
  try{
    ST.lang="en"; ST.cfg={gene:"TP53",species:"hg38"}; ST.guides=[]; ST.exc=null;
    ST.final=[rank(A,1),rank(B,2),rank(X,3)];

    /* Both designs built from the third-ranked guide. */
    ST.primers=sang(X); ST.qpcr=qp(X);
    let t=sum();
    ok("the guide the designs rest on is the one offered",
       /sgRNA #3 —[^|]*\| GGGGTTTTAAAACCCCTGCA/.test(t),t);
    ok("...and the top-ranked guide is not offered in its place",
       !/sgRNA #1/.test(t),t);
    ok("...and the apology that used to ride on the primer row is gone",
       !/not from sgRNA/.test(t),t);

    /* Two designs on two guides. Ordering both buys half of each. */
    ST.qpcr=qp(A); t=sum();
    ok("two designs on two guides are not printed as one order",
       /WARNING/.test(t)&&/two separate designs/.test(t),t);
    ok("...and each guide is printed beside its own assay",
       t.indexOf("sgRNA #3")>=0&&t.indexOf("sgRNA #1")>t.indexOf("sgRNA #3"),t);

    /* A spacer typed into the tab by hand belongs to no ranking at all. */
    ST.qpcr=null; ST.primers=sang("CACACACACACACACATTTT"); t=sum();
    ok("a hand-entered spacer is not quietly swapped for the top-ranked guide",
       /absent from this project's ranking/.test(t)&&!/sgRNA #1/.test(t),t);
    /* It says there is nothing to order, rather than vanishing - and it no
       longer claims the analysis was never run, which the Summary cannot
       know: io/scope.js tracks an analysis that ran and kept nothing, and a
       reader told "not designed" may repeat it. */
    ok("...and the assay with nothing to order says so, rather than vanishing",
       /RT-qPCR pair \| no primer pair available/.test(t),t);
    ok("...without claiming the analysis was never run",!/not designed/.test(t),t);

    /* Primers designed before the CRISPOR file threw their guide out. */
    ST.final=[{spacer:X,pam:"AGG",gateFail:"G1",cfd:10,S:0,strand:"+",gc:50,
               cut:100,fails:[],warns:[]}];
    ST.primers=sang(X); t=sum();
    ok("a guide the CRISPOR file rejected is marked as rejected where it is offered",
       /REJECTED by the CRISPOR file/.test(t)&&/G1/.test(t),t);

    /* The gene warning the per-analysis sheets carry now reaches the one
       block an order is copied from. */
    ST.final=[rank(X,3)]; ST.primers=sang(X); ST.primers.gene="CFTR"; ST.qpcr=null;
    t=sum();
    ok("a design built on another gene says so in the order block itself",
       /WARNING/.test(t)&&/CFTR/.test(t),t);

    /* Round two of the same review. Four states that the first rewrite still
       got wrong, each reproduced here. */

    /* A guide the file carried but could not score is NOT a rejected guide.
       Calling it one makes a reader throw away something that may be good. */
    ST.final=[{spacer:X,pam:"AGG",notScored:true,needG:false,S:0,strand:"+",
               gc:50,cut:100,fails:[],warns:[]}];
    ST.primers=sang(X); ST.qpcr=null; t=sum();
    ok("a guide the file could not score is not called rejected",
       !/REJECTED/.test(t)&&/not assessed/i.test(t),t);
    ok("...and the line says so is not a rejection, in those words",
       /not a rejection/i.test(t),t);

    /* A spacer that is only a local candidate, and already fails a gate
       computable here: the off-target silence must not hide the failure. */
    ST.final=[]; ST.guides=[{spacer:X,pam:"AGG",needG:false,fails:["GC"],warns:[]}];
    ST.primers=sang(X); t=sum();
    ok("a candidate that already fails a local gate says which one",
       /GC/.test(t)&&/fails gates computable here/.test(t),t);

    /* A file WAS read, and this spacer is not in it. Saying "no CRISPOR file
       has been read" there is a false account of the session. */
    ST.final=[{spacer:A,pam:"AGG",finalRank:1,needG:false,S:70,strand:"+",
               gc:50,cut:100,fails:[],warns:[]}];
    ST.guides=[{spacer:X,pam:"AGG",needG:false,fails:[],warns:[]}];
    ST.primers=sang(X); t=sum();
    ok("a spacer missing from a file that WAS read is not called unread",
       !/no CRISPOR file has been read/.test(t)
       &&/absent from the CRISPOR file read in this session/.test(t),t);

    /* The same spacer STRING on two assemblies is not the same guide, and
       this project's rank, PAM and added G do not belong to the other one. */
    ST.guides=[]; ST.final=[rank(X,3)];
    ST.primers=sang(X); ST.qpcr=qp(X); ST.qpcr.species="mm39";
    t=sum();
    ok("one spacer on two assemblies is not one order",
       /WARNING/.test(t)&&/two separate designs/.test(t),t);
    ok("...and the ranking of this project is not attached to the other one",
       (t.match(/sgRNA #3/g)||[]).length===1,t);

    /* And two designs that recorded no spacer at all are not thereby the
       same guide: "" === "" must not merge two experiments. */
    ST.primers=sang(X); delete ST.primers.spacer;
    ST.qpcr=qp(A); delete ST.qpcr.spacer;
    t=sum();
    /* And the warning claims only what is established: a design that did
       not record its guide makes the source UNCERTAIN, it does not prove a
       second experiment. */
    ok("two designs with no recorded guide are not merged into one",
       /WARNING/.test(t)&&(t.match(/source not recorded/g)||[]).length===2,t);
    ok("...and the reason given is uncertainty, not a second experiment",
       /shared design source could not be established/.test(t)
       &&!/two separate designs/.test(t),t);

    /* The order cell is the sequence and nothing else. It used to read
       "gACGT... (PAM AGG)" plus prose, which is a cell pasted whole into a
       vendor form. */
    ST.primers=sang(X); ST.qpcr=null;
    ST.final=[Object.assign(rank(X,3),{needG:true})];
    t=sum();
    const line=(re)=>(t.split("\n").find(r=>re.test(r))||"");
    ok("the order cell carries the sequence and nothing else",
       /\| [ACGTg]+$/.test(line(/to order 5'->3'/)),line(/to order 5'->3'/));
    ok("...the PAM has a line of its own, marked do not order",
       /PAM — do not order \| AGG/.test(t),t);
    ok("...and the added U6 base is explained where it is read",
       /Added G \(U6 promoter\)/.test(t)&&/absent from the genome/.test(t),t);
    /* Round three. Splitting the cell into lines dropped the g from the
       sequence while the line below went on saying it was included, and the
       ranked-guides sheet still printed it: two sheets, two sequences, one
       order. */
    ok("...and the sequence to order really carries that base",
       /to order 5'->3' \| gGGGGTTTTAAAACCCCTGCA/.test(t),
       (t.split("\n").find(r=>/to order/.test(r))||""));
    ok("...the same sequence the guide table prints for that row",
       (()=>{const gs=PS().find(x=>/Ranked|class/.test(x.name));
         const txt=gs?gs.aoa.map(r=>r.join(" | ")).join("\n"):"";
         return txt.includes("gGGGGTTTTAAAACCCCTGCA");})(),"ranked sheet");

    /* A guide the file could not score AND which already fails a local gate:
       the second fact was disappearing behind the first, because the local
       list was only consulted when the imported one had nothing. */
    ST.final=[{spacer:X,pam:"AGG",notScored:true,needG:false,S:0,strand:"+",
               gc:50,cut:100,fails:[],warns:[]}];
    ST.guides=[{spacer:X,pam:"AGG",needG:false,fails:["GC"],warns:[]}];
    ST.primers=sang(X); ST.qpcr=null; t=sum();
    ok("an unscored guide that already fails a local gate still says which",
       /not a rejection/i.test(t)&&/fails gates computable here/.test(t)&&/GC/.test(t),t);

    /* An empty ranking has two opposite causes and the line said one of them
       whatever had happened. */
    ST.guides=[]; ST.primers=null; ST.qpcr=null;
    ST.final=[{spacer:X,pam:"AGG",notScored:true,S:0,strand:"+",gc:50,cut:100,fails:[],warns:[]},
              {spacer:A,pam:"AGG",notScored:true,S:0,strand:"+",gc:50,cut:100,fails:[],warns:[]}];
    t=sum();
    ok("an exon where nothing could be scored is not reported as rejected",
       /no candidate could be assessed/.test(t)&&/Nothing was rejected/.test(t)
       &&!/rejected every candidate/.test(t),t);
    ST.final=[{spacer:X,pam:"AGG",gateFail:"G1",S:0,strand:"+",gc:50,cut:100,fails:[],warns:[]},
              {spacer:A,pam:"AGG",notScored:true,S:0,strand:"+",gc:50,cut:100,fails:[],warns:[]}];
    t=sum();
    ok("...and a mixed outcome counts each kind rather than choosing one",
       /1 were rejected/.test(t)&&/1 could not be assessed/.test(t),t);
    ST.final=[{spacer:X,pam:"AGG",gateFail:"G1",S:0,strand:"+",gc:50,cut:100,fails:[],warns:[]}];
    t=sum();
    ok("...while a ranking that really rejected everything still says so",
       /rejected every candidate/.test(t)&&/G1/.test(t),t);
  } finally { Object.assign(ST,keep); }
}

G("the candidate sheet tells a failed criterion from a caution");
/* Found by an outside review. The Gates cell poured g.fails and g.warns
 * into one list, and the sheet's own explanation said anything other than
 * "ok" names a criterion in default. A candidate with no failure and one
 * caution therefore read, by the sheet's instructions, as one that had
 * failed a gate - and the reader discards an eligible guide. */
{
  const {S:ST}=await import("../js/core/state.js");
  const {projectSheets:PS}=await import("../js/io/project.js");
  const keep={cfg:ST.cfg,ref:ST.ref,exon:ST.exon,final:ST.final,guides:ST.guides,
              primers:ST.primers,qpcr:ST.qpcr,exc:ST.exc,lang:ST.lang};
  const g=(sp,fails,warns)=>({spacer:sp,pam:"AGG",strand:"+",gc:50,oof:60,cut:100,
                              rank:1,needG:false,fails:fails,warns:warns});
  try{
    ST.lang="en"; ST.cfg={gene:"TP53",species:"hg38",n:3}; ST.final=[];
    ST.primers=null; ST.qpcr=null; ST.exc=null;
    ST.ref={name:"NM_000546",chrom:"chr17"}; ST.exon={n:4};
    ST.guides=[g("AAAACCCCGGGGTTTTACGT",[],[]),
               g("TTTTGGGGCCCCAAAATGCA",[],["T3"]),
               g("GGGGTTTTAAAACCCCTGCA",["GC"],["T3"])];
    const sh=PS().find(x=>/Candidate|candidats/.test(x.name));
    ok("the candidate sheet is in the workbook",!!sh,PS().map(x=>x.name).join(", "));
    const head=sh.aoa.find(r=>Array.isArray(r)&&r.indexOf("Gates")>=0);
    const col=head.indexOf("Gates");
    const body=sh.aoa.slice(sh.aoa.indexOf(head)+1);
    ok("a candidate with nothing against it reads ok",body[0][col]==="ok",String(body[0][col]));
    ok("...one carrying only a caution is not called a failure",
       body[1][col]==="warn: T3",String(body[1][col]));
    ok("...and one with both says which is which",
       body[2][col]==="fail: GC — warn: T3",String(body[2][col]));
    const txt=sh.aoa.map(r=>r.join(" | ")).join("\n");
    ok("...and the sheet explains the three, including that a caution does not disqualify",
       /does not disqualify/.test(txt)&&/disqualifies the row/.test(txt),
       (txt.split("\n").find(r=>/Reading the Gates/.test(r))||"absent"));
    ok("...and nothing on that sheet is headed as ready to order",
       !/TO ORDER/.test(head.join(" | "))&&/DO NOT ORDER/.test(head.join(" | ")),
       head.join(" | "));
  } finally { Object.assign(ST,keep); }
}

G("under a hydrolysis probe there is no primer pair to order");
/* Seen on a real export. The qPCR SHEET has always asked whether the
 * chemistry is a probe before building itself - and under a probe it is not
 * built, because the site designs no primers for one. The À COMMANDER block
 * asked no such question: it read S.qpcr.picked. So a workbook containing no
 * qPCR sheet at all still listed "Paire RT-qPCR n° 1 — FORWARD/REVERSE", and
 * the reader - who had chosen a catalogue assay and was at that moment asking
 * which TaqMan to buy - was being offered SYBR primers to order.
 * Two fixes, because either alone leaves a hole: the run no longer KEEPS a
 * pair under a probe (keepPairs, below), and the Summary no longer OFFERS one
 * even if some older state carries it. */
{
  const {S:ST}=await import("../js/core/state.js");
  const {projectSheets:PS}=await import("../js/io/project.js");
  const {keepPairs}=await import("../js/tabs/qpcr.js");
  const keep={cfg:ST.cfg,ref:ST.ref,exon:ST.exon,final:ST.final,guides:ST.guides,
              primers:ST.primers,qpcr:ST.qpcr,exc:ST.exc,lang:ST.lang,pick:ST.pick};
  const P=s0=>({seq:s0,tm:60,gc:50,run:2,clamp:true,ok:true});
  const pair={F:P("CCATGGTACCGATTACGGTA"),R:P("GGTACCATGGCTTAACCGTA"),amp:120,
              J:{leftExon:4,rightExon:5},spanning:true,gBlock:true,run3:0,dCut:30,
              independent:true};
  const sum=()=>{ const sh=PS().find(x=>/Résumé|Summary/.test(x.name));
    const t=sh?sh.aoa.map(r=>r.join(" | ")).join("\n"):"";
    return t.slice(t.indexOf("TO ORDER")); };

  /* The rule the run uses, asserted on the exported function rather than on
     a copy of it. */
  ok("a run under a probe keeps no pair",keepPairs("probe",[pair]).length===0);
  ok("...and a run under SYBR keeps what it designed",
     keepPairs("sybr",[pair]).length===1);
  ok("...and the designer really uses that rule",
     /picked:keepPairs\(\$\("qChem"\)\.value,picked\)/
       .test(readFileSync("js/tabs/qpcr.js","utf8")));

  try{
    ST.lang="en"; ST.cfg={gene:"KLK14",species:"hg38",n:3}; ST.guides=[]; ST.exc=null;
    ST.ref={name:"ENST00000650543.2",chrom:"chr19"}; ST.exon={n:4}; ST.pick=null;
    ST.final=[{spacer:"GCAGCCCGCACGGATCGGGA",pam:"GGG",finalRank:1,needG:false,
               S:81,strand:"-",gc:75,cut:100,fails:[],warns:[]}];
    ST.primers=null;

    /* SYBR: the pair is what you order, and it is listed. */
    ST.qpcr={gene:"KLK14",species:"hg38",chem:"sybr",spacer:"GCAGCCCGCACGGATCGGGA",
             nM:250,picked:[pair]};
    let t=sum();
    ok("under SYBR the designed pair is offered",
       /RT-qPCR pair #1 — FORWARD/.test(t)&&t.includes("CCATGGTACCGATTACGGTA"),t);

    /* Probe: the same state, one field different, and nothing may be offered. */
    ST.qpcr={gene:"KLK14",species:"hg38",chem:"probe",spacer:"GCAGCCCGCACGGATCGGGA",
             nM:250,picked:[pair],okJunc:[{left:4,right:5,mPos:698,dCut:96,gPos:51078951,intron:498}]};
    t=sum();
    ok("under a probe no primer pair is offered",
       !/RT-qPCR pair #1/.test(t)&&!t.includes("CCATGGTACCGATTACGGTA"),t);
    /* The RT-qPCR line specifically: "no primer pair available" is the right
       words for the Sanger line beside it, and the wrong ones here - under a
       probe no pair was ever meant to exist, and reading it as a design that
       failed sends the reader back to re-run something. */
    const qline=t.split("\n").find(r=>/^RT-qPCR pair/.test(r))||"";
    ok("...and the line says what the route is, not that a design failed",
       /catalogue assay/.test(qline)&&!/no primer pair available/.test(qline),qline);
    ok("...and sends the reader to the junctions, and to the vendor's own numbering",
       /junctions sheet/.test(qline)&&/Exon Boundary/.test(qline),qline);
  } finally { Object.assign(ST,keep); }
}

G("the catalogue panel: what it sends the reader to, and what it claims");
/* An outside review of the probe route, every finding below reproduced in the
 * code or in a browser before it was fixed. */
{
  const {catalogueVendor:CV,junctionsAfterCut:JAC}=await import("../js/tabs/qpcr.js");
  const q=readFileSync("js/tabs/qpcr.js","utf8");

  /* --- the vendor links ------------------------------------------------ */
  /* The GeneGlobe link was not merely species-blind, it was broken:
     geneglobe.qiagen.com/us/search?searchTerm=KLK14 answers with a generic
     "Discover Products" page and an EMPTY search box. Their own search puts
     the term in BOTH searchTerm and q, under /us/search/products. Opened in a
     browser to find this out, and again to confirm the replacement. */
  const qg=CV("qiagen").url("KLK14","hg38");
  ok("the GeneGlobe link uses the path their own search uses",
     qg.includes("geneglobe.qiagen.com/us/search/products"),qg);
  ok("...and carries the gene in both fields their search fills",
     /[?&]searchTerm=KLK14(&|$)/.test(qg)&&/[?&]q=KLK14(&|$)/.test(qg),qg);
  /* A gene symbol is not unique across species: KLK14 answers with human,
     mouse and rat products at once. */
  const qgm=decodeURIComponent(CV("qiagen").url("Gsdmd","mm39"));
  ok("...and the species of the design, not whatever the catalogue defaults to",
     /"species":\["Mouse"\]/.test(qgm)&&!/Human/.test(qgm),qgm);
  /* Qiagen answers one gene with siRNA, dPCR copy-number and FOUR qPCR
     families, of which exactly one is a hydrolysis probe. Sending a reader
     who has just chosen a probe to the SYBR families is the other chemistry. */
  ok("...and only the one Qiagen family that is a hydrolysis probe",
     /"productFamily":\["QuantiNova LNA Probe PCR Assays"\]/.test(qgm),qgm);
  const th=decodeURIComponent(CV("thermo").url("Tp53","rn7"));
  ok("the TaqMan link carries the species too, in the vendor's own spelling",
     th.includes("species/Rat [Rn]")&&th.includes("keyword=Tp53"),th);
  ok("...and an unknown supplier falls back rather than building no link",
     CV("").name===CV("thermo").name&&CV("nope").url("A","hg38").includes("thermofisher"));

  /* --- the advice belongs to the vendor it describes -------------------- */
  /* Thermo's suffixes were printed under Qiagen, where no such identifier
     exists: advice that cannot be followed. */
  for(const fr of [true,false]){
    const qa=CV("qiagen").advice(fr), ta=CV("thermo").advice(fr);
    ok(`the Thermo suffix glossary is shown under Thermo (${fr?"fr":"en"})`,
       /_m1/.test(ta)&&/_s1/.test(ta),ta.slice(0,80));
    ok(`...and not under Qiagen, which publishes no such suffix (${fr?"fr":"en"})`,
       !/_m1|_g1|_s1/.test(qa),qa.slice(0,120));
    ok(`...which names the Qiagen probe family instead (${fr?"fr":"en"})`,
       /QuantiNova LNA Probe PCR Assays/.test(qa)
       &&/QuantiTect|RT/.test(qa),qa.slice(0,120));
    /* Thermo's own definition, read off their single-tube assay page: a _g1
       carries its primers AND probe inside one exon, exactly like a _s1. The
       panel said "_g1 spans a junction but may amplify genomic DNA", so a
       reader who accepted a _g1 believing the probe crossed a junction had no
       genomic-DNA discrimination at all. */
    const g1=ta.slice(ta.indexOf("_g1"),ta.indexOf("_s1"));
    ok(`_g1 is not described as spanning a junction (${fr?"fr":"en"})`,
       !/jonction|junction/.test(g1)&&/exon/.test(g1),g1);
  }

  /* --- what the junction list claims ----------------------------------- */
  /* The panel said the listed junctions read "downstream of the premature
     stop". The filter applied is the CUT; where the stop falls depends on the
     indel the cell makes, which this tool does not know. */
  ok("the junction prose says downstream of the cut, which is what was filtered",
     /en aval de la coupure/.test(q)&&/downstream of the cut/.test(q));
  ok("...and does not claim to know where the premature stop fell",
     !/en aval du codon stop prématuré/.test(q)
     &&!/downstream of the premature stop/.test(q));
  ok("...and says what depends on the indel instead",
     /dépend de l'indel/.test(q)&&/depends on the indel/.test(q));
  /* With the cut off this transcript nothing is filtered and every junction
     is listed - while the prose went on saying upstream ones were excluded. */
  ok("...and when nothing was excluded, it says so rather than the opposite",
     /aucune jonction n'a été écartée/.test(q)
     &&/no junction has been set aside/.test(q));

  /* --- a junction needs both of its ends ------------------------------- */
  /* Two junctions can share a donor and differ at the acceptor, so a donor
     coordinate alone does not name the junction the panel tells the reader to
     match on. */
  const T={minus:false,junc:[{leftExon:1,rightExon:2,intron:500,at:100},
                             {leftExon:1,rightExon:3,intron:900,at:100}],
           blocks:[{gStart:1000,gEnd:1100},{gStart:1600,gEnd:1700},
                   {gStart:2000,gEnd:2100}]};
  const J=JAC(T,50);
  ok("two junctions sharing a donor are told apart by the acceptor",
     J.length===2&&J[0].gPos===J[1].gPos&&J[0].gAcc!==J[1].gAcc,J);
  const M={minus:true,junc:[{leftExon:1,rightExon:2,intron:500,at:100}],
           blocks:[{gStart:1000,gEnd:1100},{gStart:1600,gEnd:1700}]};
  ok("...and on the minus strand both ends are exonic bases, in transcript order",
     JAC(M,50)[0].gPos===1001&&JAC(M,50)[0].gAcc===1700,JAC(M,50)[0]);
  ok("the panel prints the acceptor beside the donor",
     /accepteur/.test(q)&&/acceptor/.test(q)&&/J\.gAcc/.test(q));
  /* A coordinate a reader is told to match a vendor's against is unusable
     without the assembly, the strand and the base convention. */
  /* Tested on the PANEL, not on the constant. Written as a `conv` const that
     the template interpolates, it can go on existing in the file while the
     panel stops printing it - which is what a mutation of this very line
     proved: deleting ${conv} from the table broke nothing. */
  const cat=q.slice(q.indexOf("function renderQpcrCatalogue"));
  ok("...under the assembly, the strand and the base convention",
     /1-based/.test(q)&&/Q\.minus\?/.test(q)&&/Q\.species/.test(q)
     &&/\$\{conv\}/.test(cat.slice(0,cat.indexOf("catalogueTrap"))),cat.slice(0,60));
  /* And before a design has run there is no table, so "the coordinate above"
     pointed at nothing. */
  ok("the exon-numbering warning points at coordinates that are on the page",
     /coordonnées génomiques que la conception vous donnera/.test(q)
     &&/the genomic coordinates the design will give you/.test(q));

  /* --- what RT-qPCR does not show -------------------------------------- */
  /* A reader could run this, order the recommended assay, measure a clean
     drop and write "knockout" having demonstrated no such thing. */
  ok("both catalogue panels carry the caveat, because one function writes it",
     (q.match(/\$\{catalogueCaveat\(fr\)\}/g)||[]).length===2);
  ok("...which says a drop in transcript is not a demonstration of knockout",
     /pas une démonstration de knock-out/.test(q)
     &&/not a demonstration of knockout/.test(q));
  ok("...nor an unchanged signal a demonstration of the opposite",
     /n'exclut pas le knock-out/.test(q)&&/does not rule a knockout out/.test(q));
  /* The CRISPR-specific one: the cut itself can remove the junction the assay
     reads, so the number moves for a reason unrelated to protein. */
  ok("...and names exon skipping caused by the cut, which drops the assay",
     /saut de l'exon ciblé/.test(q)&&/the targeted exon skip/.test(q));

  /* --- the criteria lead with the experiment, not the catalogue -------- */
  const cri=q.slice(q.indexOf("function catalogueCriteria"),
                    q.indexOf("function catalogueLink"));
  const iDown=cri.indexOf("downstream of the cut"),
        iProbe=cri.indexOf("The <b>probe itself</b>"),
        iAmp=cri.indexOf("Amplicon between"),
        iCov=cri.indexOf("transcript coverage");
  ok("the first criterion is the one that decides whether the assay measures anything",
     iDown>0&&iDown<iProbe&&iProbe<iAmp&&iAmp<iCov,{iDown,iProbe,iAmp,iCov});
  ok("...and it gives the reason, instead of a number to match",
     /n'est une dégradation du transcrit|est une dégradation du transcrit/.test(cri)
     &&/no longer anneals on the edited allele/.test(cri));
}

G("a failed run does not outlive the chemistry it failed under");
/* A run that keeps no pair leaves S.qpcr null and S.qpcrRun set, and
 * S.qpcrRun is what tells the export the tab ran at all. The guard tested
 * S.qpcr only, so a failed SYBR run followed by a switch to a probe left that
 * marker standing and the workbook went on offering an RT-qPCR sheet whose
 * one fact was a SYBR failure the reader had just moved away from. */
{
  const app=readFileSync("js/app.js","utf8");
  const sv=app.slice(app.indexOf("function syncVendor"),
                     app.indexOf("addEventListener(\"change\",syncVendor)"));
  ok("the chemistry guard reads the failure marker as well as the result",
     /S\.qpcrRun&&S\.qpcrRun\.chem!==chem\.value/.test(sv),sv.slice(0,200));
  ok("...and clears both when either is answering the other chemistry",
     /if\(stale\)\{ S\.qpcr=null; S\.qpcrRun=null;/.test(sv));
  ok("...and the marker carries the chemistry, or there is nothing to compare",
     /S\.qpcrRun=\{gene,species,empty:true,chem:\$\("qChem"\)\.value\}/
       .test(readFileSync("js/tabs/qpcr.js","utf8")));
}

G("the full reference has an action of its own");
/* Shortening the footer credit to a parenthesis was asked for and is right -
 * a methods section wants "(guides were designed with the help of ...)", not
 * an author-title-year entry. But the full reference was then reachable only
 * through the Summary sheet of a workbook, which carries a tick box and can
 * be unticked, so a reader who wanted to cite the site properly had to export
 * a file to find out how. */
{
  const app=readFileSync("js/app.js","utf8");
  const html=readFileSync("index.html","utf8");
  const {T:DICT}=await import("../js/core/i18n.js");
  ok("the footer offers the full reference as well as the credit line",
     /id="f-ref-copy"/.test(html)&&/id="f-cite-copy"/.test(html));
  ok("...and the two buttons copy two different things",
     /\$\("f-cite-copy"\)[\s\S]{0,400}?copy\(buildMethods\(/.test(app)
     &&/\$\("f-ref-copy"\)[\s\S]{0,400}?copy\(buildCitation\(\)/.test(app));
  ok("...and the new one is unhidden with the rest of the footer",
     /"f-cite-copy","f-ref-copy"/.test(app));
  /* A label added in one language is a label missing in the other. */
  for(const k of ["f-cite-copy","f-ref-copy"])
    ok(`${k} has words in both languages`,
       !!DICT.fr[k]&&!!DICT.en[k]&&DICT.fr[k]!==DICT.en[k],[DICT.fr[k],DICT.en[k]]);
  ok("the credit button no longer calls itself the citation",
     !/citation/i.test(DICT.en["f-cite-copy"]),DICT.en["f-cite-copy"]);
}

G("the preview server takes its port as an argument, not as an edit");
/* The port was a constant, and the failure message told the reader to go and
 * change the line. That is a poor answer for a runtime choice: it leaves the
 * repository dirty, and the right number differs per machine and per moment -
 * 5500 was held by something else on one of these machines in the morning and
 * free the same afternoon, so a preview there began by editing a tracked file
 * and remembering to put it back.
 * serve.cmd has forwarded %* since it was written, so an argument was always
 * the intended route; only the script never accepted one. */
{
  const ps=readFileSync("serve.ps1","utf8");
  const cmd=readFileSync("serve.cmd","utf8");

  ok("serve.ps1 declares the port as a parameter, with the old default",
     /param\(\[int\]\$Port\s*=\s*5500\)/.test(ps),
     (ps.match(/param\([^)]*\)/)||["(none)"])[0]);
  /* PowerShell requires param() before any other statement; comments may
     precede it. Asserted, because a line added above it in good faith is a
     syntax error at the moment someone needs the server. */
  const firstStatement=ps.split("\n")
    .map(l=>l.trim())
    .filter(l=>l.length&&!l.startsWith("#"))[0];
  ok("...as the first statement, which is where PowerShell requires it",
     /^param\(/.test(firstStatement||""),firstStatement);
  ok("...and uses it rather than a second hard-coded number",
     /\$chosen\s*=\s*\$Port/.test(ps)&&!/\$chosen\s*=\s*\d/.test(ps),
     (ps.match(/\$chosen\s*=\s*[^\n]*/g)||[]).join(" | "));
  /* POWERSHELL VARIABLE NAMES ARE CASE-INSENSITIVE, and nothing in a diff
     looks wrong when that bites. The first version of the fallback kept the
     requested port in $Port and the opened one in $port - one variable, not
     two. The loop's `$port = $try` overwrote the parameter, so `$port -ne
     $Port` was false by construction and the line telling the reader the
     server had moved could never print. Found by running it: 5500, 5501 and
     5502 were all held, the server came up on 5503 and said nothing.
     The rule, not the instance: no two variables in this script may differ
     only by case. A future $Root beside $root, or $Span beside $span, is the
     same bug wearing another name. */
  {
    const names=[...new Set((ps.replace(/^\s*#[^\n]*$/gm,"")
      .match(/\$[A-Za-z_][A-Za-z0-9_]*/g)||[]))];
    const byLower={};
    for(const n of names) (byLower[n.toLowerCase()]=byLower[n.toLowerCase()]||[]).push(n);
    const clashes=Object.values(byLower).filter(v=>v.length>1);
    ok("the variable scan found the script's variables",names.length>5,names.length);
    ok("...and no two of them differ only by case, which PowerShell cannot tell apart",
       clashes.length===0,clashes.map(c=>c.join(" vs ")).join(", "));
  }

  ok("the failure no longer asks the reader to edit the source",
     !/change the number/i.test(ps)&&!/'port' line/i.test(ps),
     (ps.match(/[^\n]*change the number[^\n]*/g)||[]).join(" | "));

  /* ASKED FOR versus MERELY DEFAULTED, which is the whole of the behaviour
     below. Whether the default answers depends on what else is open - it is
     the default of several editor preview extensions too - so refusing and
     explaining the flag was a correct sentence and the wrong one: `npm run
     serve` should bring the site up. But a port the reader NAMED must not be quietly swapped -
     being handed 5503 after asking for 5502 points them at an address their
     other window is not serving. $Port alone cannot tell the two apart,
     since it reads 5500 either way; PSBoundParameters can. */
  ok("the script knows whether the port was named or defaulted",
     /\$explicit\s*=\s*\$PSBoundParameters\.ContainsKey\("Port"\)/.test(ps),
     (ps.match(/[^\n]*PSBoundParameters[^\n]*/g)||["(none)"])[0]);
  ok("...and only walks to another port when it was not named",
     /\$span\s*=\s*if \(\$explicit\) \{ 0 \} else \{ \d+ \}/.test(ps),
     (ps.match(/[^\n]*\$span[^\n]*/g)||["(none)"])[0]);
  ok("...trying each candidate in turn rather than the first one only",
     /foreach \(\$try in \$Port\.\.\(\$Port \+ \$span\)\)/.test(ps),
     (ps.match(/[^\n]*foreach[^\n]*/g)||["(none)"])[0]);
  /* A listener that failed to start is closed before the next one is made.
     Leaking them would hold the very ports the loop is walking through. */
  ok("...and closes the listener it could not start",
     /catch \{[\s\S]{0,120}\$candidate\.Close\(\)/.test(ps),"");
  /* The address is no longer predictable, so it has to be SAID. A banner
     naming 5500 above a server on 5501 is worse than no number at all. */
  ok("the banner prints the port it actually got, not the one asked for",
     /Open:\s+http:\/\/localhost:\$chosen\//.test(ps)
     &&/\$chosen -ne \$Port/.test(ps),
     (ps.match(/[^\n]*Open:[^\n]*/g)||["(none)"])[0]);
  ok("...and says so when it moved",
     /Port \$Port was taken, so this is on \$chosen/.test(ps),"");
  /* Both refusals still exist, and they say different things: one for a port
     the reader named, one for a whole range that is full. */
  ok("a named port that is busy still stops rather than moving",
     /You asked for that port, so this stops rather than moving/.test(ps),"");
  ok("...and names the argument that actually fixes it",
     /-Port \$\(\$Port \+ 1\)/.test(ps),
     (ps.match(/[^\n]*-Port \$\([^\n]*/g)||[]).slice(0,3).join(" | "));
  ok("...while a full range says that instead, and does not pretend to know"
     +" a free one",
     /No free port between \$Port and \$\(\$Port \+ \$span\)/.test(ps),"");

  /* The wrapper is how the argument reaches the script. */
  ok("serve.cmd still forwards its arguments",/%~dp0serve\.ps1" %\*/.test(cmd));
  /* A window titled "port 5500" above a server listening on 5501 is worse
     than no number at all. */
  ok("...and its title does not name a port it may not be using",
     /^title CRISPR Design - preview server\s*$/m.test(cmd),
     (cmd.match(/^title[^\n]*/m)||["(none)"])[0]);
}

G("the screen and the workbook agree about which strand a guide is on");
/* UCSC stores a strand as the ASCII "-". The guide tab's "Gene and strand"
 * row compared it against the typographic minus U+2212 that it also uses to
 * PRINT the strand, so the comparison was false for every minus-strand gene
 * and a gene-sense guide was labelled antisense on screen. The S.rev line
 * forty lines below used ASCII and was right, so the exported sheet said the
 * opposite of the page. Found by an outside review. */
{
  const g=readFileSync("js/tabs/guide.js","utf8");
  ok("the sense is decided once, not once per place that shows it",
     (g.match(/const geneSense=/g)||[]).length===1
     &&(g.match(/geneSense\?/g)||[]).length===2,
     {decl:(g.match(/const geneSense=[^\n;]*/g)||[]),
      uses:(g.match(/geneSense\?/g)||[]).length});
  /* The glyph belongs in the printed value, never in a comparison against
     data. U+2212 is written out by code point so this assertion cannot be
     defeated by the file's own encoding. */
  const MINUS="−";
  const compares=g.split("\n").filter(l=>
     new RegExp("strand\\s*===\\s*\\(?[^\\n]*"+MINUS).test(l));
  ok("...and no comparison is made against the typographic minus",
     compares.length===0,compares.map(l=>l.trim().slice(0,110)));
  ok("...while the strand is still PRINTED with it",
     g.includes('<b>${plus?"+":"'+MINUS+'"}</b>'));
  /* The two readers of that fact: the row on screen and the record the
     workbook is built from. If one stops using the shared value the count
     above moves. */
  ok("the exported record takes the same answer as the screen",
     /sense:geneSense\?/.test(g));
}

G("the guide handed to CRISPOR is the site the reader designed");
/* js/tabs/guide.js built the protospacer to paste as `spacer+pam` for every
 * nuclease. Right for six of seven; wrong for Cas12a, whose PAM is in 5'.
 * The same file honours nz.side when it EXTRACTS that PAM, and
 * bio/crispor-rows.js honours it when it reads one back - so the tab read the
 * genome correctly and then told a Cas12a reader to paste a 27-mer with the
 * motif on the wrong end. That is not the site they designed, and CRISPOR
 * would have answered about a different one.
 * tools/e2e-nucleases.mjs had the rule RIGHT all along, for writing fixture
 * files, and no assertion compared the two. Found by an outside review. */
{
  const {targetWithPam:TWP, spacerFromTarget:SFT}
    = await import("../js/bio/crispor-rows.js");
  const {NUCLEASES:NZ, NUC:N} = await import("../js/bio/nucleases.js");

  ok("Cas12a's PAM goes in front of its spacer",
     TWP("AAAGGTGTCCAGTGCTCTATTGA","TTTA","cas12a")
       ==="TTTAAAAGGTGTCCAGTGCTCTATTGA",
     TWP("AAAGGTGTCCAGTGCTCTATTGA","TTTA","cas12a"));
  ok("...and SpCas9's behind it",
     TWP("GCAGCCCGCACGGATCGGGA","TGG","wt")==="GCAGCCCGCACGGATCGGGATGG");

  /* Stated as the inverse of the reader rather than as two spellings, so the
     pair cannot drift: whatever this writes, spacerFromTarget must give the
     spacer back, for every nuclease the menu offers. */
  for(const k of Object.keys(NZ)){
    const z=N(k);
    const sp="ACGT".repeat(10).slice(0,z.spacer);
    const pam=z.pam.replace(/N/g,"A").replace(/R/g,"G").replace(/V/g,"C")
                   .replace(/Y/g,"C");
    const t=TWP(sp,pam,k);
    ok(`${k}: the written target carries the whole site`,
       t.length===z.spacer+z.pam.length,{t,want:z.spacer+z.pam.length});
    ok(`${k}: ...with the PAM on the end nucleases.js declares`,
       z.side===5 ? t.startsWith(pam) : t.endsWith(pam),{k,side:z.side,t});
    ok(`${k}: ...and reading it back returns the spacer unchanged`,
       SFT(t,k)===sp,{k,back:SFT(t,k),sp});
  }

  const g=readFileSync("js/tabs/guide.js","utf8");
  ok("the guide tab builds its target through that one rule",
     /const target=targetWithPam\(spacer,pam,nucKey\)/.test(g)
     &&!/const target=spacer\+pam/.test(g),
     (g.match(/const target=[^\n;]*/g)||[]).join(" | "));
  /* And the harness writes its fixtures with the production rule, so a file
     written CRISPOR-style and a target shown to the reader cannot disagree
     again without an assertion moving. */
  const h=readFileSync("tools/e2e-nucleases.mjs","utf8");
  ok("...and the harness writes its fixtures with the same one",
     /const asCrispor=\(spacer,pam,key\)=>targetWithPam\(spacer,pam,key\)/.test(h));
}

G("CRISPOR opens prefilled, and starts no run nobody asked for");
/* The page used to say: copy the sequence below, open CRISPOR, paste it into
 * step 1, set the genome in step 2, set the PAM in step 3. Several hundred
 * bases through the clipboard, and two dropdowns asking again for facts this
 * page already knows - with a warning underneath that exists because readers
 * answered the genome one wrongly.
 *
 * That was replaced by a link carrying org + pos + pam, which CRISPOR RUNS on
 * the GET: clicking it started a job on a public server the reader had not
 * asked to use. Measured against the live site on 2026-12-11, pam is the
 * trigger and the genome and sequence are not: ?org&seq renders the form with
 * both filled and starts nothing, while adding pam starts the run.
 *
 * So the link now hands over what can be handed over, and the PAM is named in
 * the step text for the reader to pick before submitting. The genome stays
 * prefilled, which is the half the warning below this step was written for. */
{
  const {crisporUrl:CU, NUCLEASES:NZ, NUC:N, crisporMaxSeq:MAXFOR}
    = await import("../js/bio/nucleases.js");
  const at=(u,k)=>new URL(u).searchParams.get(k);
  const SEQ="GTGCTGTGACTGCTTGTAGATGGCCATGGCGCGGACGCGG";
  const base={species:"hg38",seq:SEQ,nuc:"wt"};
  const u=CU(base);

  ok("the link goes to CRISPOR's own entry point",
     !!u&&new URL(u).origin+new URL(u).pathname
        ==="https://crispor.gi.ucsc.edu/crispor.py",u);
  ok("...carrying the assembly this design was built on",at(u,"org")==="hg38",u);
  ok("...and the sequence, so nothing goes through the clipboard",
     at(u,"seq")===SEQ,at(u,"seq"));

  /* THE RULE THIS GROUP EXISTS FOR. pam is what CRISPOR executes on. A link
     that carries it starts a job the reader never asked for, on somebody
     else's server, and the reader finds out by watching it queue. Neither pam
     nor pos may appear, and asserting their absence is the only thing that
     keeps a later "let us prefill the PAM too" from silently restoring it. */
  ok("...and NO pam, which is the parameter that would start the run",
     at(u,"pam")===null,u);
  ok("...and no pos either, which starts it just the same",
     at(u,"pos")===null,u);

  /* Every ceiling below was read off the running CRISPOR, not off its source,
     which defines two limits it does not appear to apply. They are limits on
     the SEQUENCE CRISPOR accepts, which is exactly what seq= now carries, so
     they bind the link as directly as they ever did. */
  for(const k of Object.keys(NZ)){
    const lim=MAXFOR(N(k).pam);
    ok(`${k}: a sequence at this PAM's measured ceiling still gets a link`,
       !!CU({...base,nuc:k,seq:"A".repeat(lim)}),[k,lim]);
    ok(`${k}: ...and one base past it gets none, instead of a link that errors`,
       CU({...base,nuc:k,seq:"A".repeat(lim+1)})===null,[k,lim]);
  }
  /* The three ceilings CRISPOR actually enforces, named so a change to one
     cannot pass as a change to all. */
  ok("SpG is held to the 600 bp CRISPOR allows it",MAXFOR("NGN")===600);
  ok("SpRY is held to 150, which is why a whole exon rarely fits",
     MAXFOR("NRN")===150);
  ok("...and everything else to the general 2300",
     MAXFOR("NGG")===2300&&MAXFOR("TTTV")===2300&&MAXFOR("NNGRRT")===2300);

  for(const bad of [{species:""},{seq:""}])
    ok(`nothing is built from an incomplete input (${Object.keys(bad)[0]})`,
       CU({...base,...bad})===null,bad);

  const r=readFileSync("js/ui/render.js","utf8");
  /* The RELATIONSHIP, not the spelling of the call. A first version pinned the
     argument list character for character and failed the moment a name was
     added - a correct change reported as a defect, which is the third time
     this file has done that. What has to hold is that the link carries the
     sequence the box displays, under the SAME name the box heads it with, so
     the two routes cannot label one design two ways. */
  {
    const call=(r.match(/crisporUrl\(\{[\s\S]*?\}\)/)||[""])[0];
    ok("the Design tab hands over the sequence it displays",
       /\bseq:S\.seq\b/.test(call),call);
    ok("...under the same name the sequence box heads it with",
       /\bname:fastaName\b/.test(call)
       &&/const fasta=`>\$\{fastaName\}/.test(r),call);
  }
  ok("...and keeps the copy-and-paste steps as the fallback",
     /deepSteps\|\|`<li>/.test(r)&&/collez-la dans l/.test(r)&&/paste it into step 1/.test(r));
  ok("...and offers the link in both languages",
     /Ouvrez CRISPOR<\/b>/.test(r)&&/Open CRISPOR<\/b>/.test(r));
  /* The reader is told, where the link is, that opening it starts nothing.
     Without that sentence the change is invisible and they still hesitate. */
  ok("...saying in both languages that opening it starts nothing",
     /Rien ne se lance/.test(r)&&/Nothing runs when it opens/.test(r));

  /* The guide-check tab had the same four manual steps and the same bare
     link, so the two paths treated the reader differently for no reason: one
     was handed its sequence, the other copied a protospacer by hand. It goes
     through the SAME builder rather than assembling a URL of its own - one
     place to hold the measured ceilings, one place that can forget the pam.
     Asserted on the call, so a hand-rolled "https://crispor…?org=" elsewhere
     in that file would not satisfy it. */
  const gsrc=readFileSync("js/tabs/guide.js","utf8");
  {
    const gcall=(gsrc.match(/crisporUrl\(\{[\s\S]*?\}\)/)||[""])[0];
    ok("guide-check builds its link through the same builder, not by hand",
       /\bseq:target\b/.test(gcall)
       &&!/"https:\/\/crispor\.gi\.ucsc\.edu\/crispor\.py\?/.test(gsrc),gcall);
    ok("...and names it too, so a reader with several runs open can tell them apart",
       /\bname:/.test(gcall),gcall);
  }
  /* POSITION, not presence. The first version of this assertion only looked
     for the sentence anywhere in the file, and passed with revDeep forced to
     null - the sentence sitting in a branch no reader ever reaches. It has to
     be INSIDE the prefilled branch, which runs from `revDeep?` to where the
     manual fallback begins. */
  {
    const i=gsrc.indexOf("revDeep?"), j=gsrc.indexOf("Copiez le protospacer");
    const branch=(i>0&&j>i)?gsrc.slice(i,j):"";
    ok("...and says there too, in both languages, that opening it starts nothing",
       /Rien ne se lance/.test(branch)&&/Nothing runs when it opens/.test(branch),
       {found:i>0,order:j>i,len:branch.length});
  }
  ok("...while keeping the copy-and-paste steps as its fallback",
     /Copiez le protospacer avec son PAM/.test(gsrc)
     &&/Copy the protospacer with its PAM/.test(gsrc));
}

G("the workbook says whether anybody checked the oligos it lists");
/* The gate has always had three answers and "skip" is a real one - it carries
 * on, by design. But js/app.js read the answer only to decide whether to keep
 * asking, and then dropped it. So two workbooks could be identical while one
 * reader had run In-Silico PCR and confirmed a single product and the other
 * had pressed skip: the file carried the sequences to order and not whether
 * anyone had checked them, and the file is what outlives the session.
 * Raised by an outside review of the architecture. */
{
  const {S:ST, noteCheck:NC, checkStatus:CS}=await import("../js/core/state.js");
  const {projectSheets:PS}=await import("../js/io/project.js");
  const keep={cfg:ST.cfg,ref:ST.ref,exon:ST.exon,final:ST.final,guides:ST.guides,
              primers:ST.primers,qpcr:ST.qpcr,exc:ST.exc,lang:ST.lang,pick:ST.pick,
              checked:ST.checked};
  const P=s0=>({seq:s0,tm:60,gc:50,run:2,clamp:true,ok:true});
  const pair=(f,r)=>({F:P(f),R:P(r),amp:120,J:{leftExon:4,rightExon:5},
                      spanning:true,gBlock:true,run3:0,dCut:30,independent:true});
  const A=pair("CCATGGTACCGATTACGGTA","GGTACCATGGCTTAACCGTA");
  const B=pair("TTCAGGTACCGATTACGGTA","AAGTCCATGGCTTAACCGTA");
  const sum=()=>{ const sh=PS().find(x=>/Résumé|Summary/.test(x.name));
                  return sh?sh.aoa.map(r=>r.join(" | ")).join("\n"):""; };
  try{
    ST.lang="en"; ST.cfg={gene:"KLK14",species:"hg38",n:3}; ST.guides=[]; ST.exc=null;
    ST.ref={name:"NM_022046.4",chrom:"chr19"}; ST.exon={n:4}; ST.pick=null;
    ST.final=[]; ST.qpcr=null; ST.checked=null;
    ST.primers={gene:"KLK14",species:"hg38",spacer:"GCAGCCCGCACGGATCGGGA",picked:[A]};

    /* Never asked is NOT the same as answered, and must not read as one. */
    ok("with no answer recorded, the check reports nothing was answered",
       CS("sanger")===null,CS("sanger"));
    let t=sum();
    ok("...and the Summary says so rather than staying silent about it",
       /Sanger specificity/.test(t)&&/NOT verified/.test(t),
       (t.split("\n").find(r=>/Sanger specificity/.test(r))||t.slice(0,120)));

    NC("sanger","ok");
    ok("a confirmation is readable afterwards",CS("sanger")==="ok");
    t=sum();
    const line=t.split("\n").find(r=>/Sanger specificity/.test(r))||"";
    ok("...and the Summary records it as the READER's answer",
       /confirmed by the user/.test(line),line);
    /* A reader's judgement and a computed verdict are different claims. The
       site computes no specificity at all, and the row says so in the same
       breath, so the line cannot be read as the tool having checked. */
    ok("...saying in the same line that the site did not compute it",
       /does not compute it/.test(line),line);

    /* The confirmation is about SEQUENCES, not about a tab. Redesign the pair
       and the old answer must lapse by itself, or an "ok" given for one pair
       is inherited by oligos nobody ever looked at. */
    ST.primers={gene:"KLK14",species:"hg38",spacer:"GCAGCCCGCACGGATCGGGA",picked:[B]};
    ok("a confirmation does not survive a redesign of the oligos it was about",
       CS("sanger")===null,CS("sanger"));
    ok("...and the Summary falls back to unverified rather than keeping the tick",
       /NOT verified/.test((sum().split("\n")
          .find(r=>/Sanger specificity/.test(r))||"")));

    NC("sanger","skip");
    ok("a skip is recorded as a skip, not as an absence",CS("sanger")==="skip");
    ok("...and the Summary names it as a check that was skipped",
       /check skipped at export/.test(sum()));

    /* Under a hydrolysis probe the site designs no oligos, so there is nothing
       of ours for a specificity check to be about. Reporting that as an
       unanswered check would be an accusation with no object. */
    ST.qpcr={gene:"KLK14",species:"hg38",chem:"probe",picked:[],
             okJunc:[{left:4,right:5,mPos:698,dCut:96,gPos:51078951,gAcc:51078454,intron:498}]};
    ok("a catalogue assay has no oligos of ours, so the check does not apply",
       CS("qpcr")==="probe",CS("qpcr"));
    ok("...and the Summary says so instead of reporting it unverified",
       /not applicable — catalogue assay/.test(sum()));

    /* The same workbook in French. Asserting only the English row let the
       French clause be deleted without a single assertion moving - which a
       mutation of this very line proved. A sentence that exists in one
       language is a sentence missing in the other. */
    ST.lang="fr"; ST.qpcr=null;
    ST.primers={gene:"KLK14",species:"hg38",spacer:"GCAGCCCGCACGGATCGGGA",picked:[B]};
    NC("sanger","ok");
    const lf=sum().split("\n").find(r=>/Spécificité Sanger/.test(r))||"";
    ok("the French Summary carries the same row",
       /vérifiée par l'utilisateur/.test(lf),lf);
    ok("...and the same clause saying the site does not compute it",
       /le site ne la calcule pas/.test(lf),lf);
    NC("sanger","skip");
    ok("...and names a skipped check in French too",
       /contrôle ignoré à l'export/.test(sum()));
    ST.lang="en";

    /* And an analysis that is not in the workbook gets no line: a row saying
       "not verified" about primers nobody designed is noise around the rows
       that matter. */
    ST.qpcr=null; ST.primers=null;
    ok("no row is written for an analysis this workbook does not carry",
       !/Sanger specificity|RT-qPCR specificity/.test(sum()));
  } finally { Object.assign(ST,keep); }
}

G("the gate does not answer on the reader's behalf");
{
  const g=readFileSync("js/ui/gate.js","utf8");
  const app=readFileSync("js/app.js","utf8");
  /* askCheck resolves without asking in two cases - nothing of ours to check,
     and no panel to attach to. Those used to resolve "ok", which was harmless
     while the answer only decided whether to keep asking, and is not harmless
     now that it is written into a file: it would record "checked by the
     reader" on the strength of a missing DOM node. */
  ok("a question that was never put on screen resolves as not asked",
     (g.match(/return Promise\.resolve\("none"\)/g)||[]).length===2
     &&!/return Promise\.resolve\("ok"\)/.test(g));
  ok("...and the caller records an answer only when there was one",
     /if\(a!=="none"\) noteCheck\(k,a\)/.test(app),
     (app.match(/noteCheck[^\n]*/g)||[]).join(" | "));
  /* A skip answers for the REST of the export, by design. The kinds that
     follow it are therefore declined, not unasked, and recording them as
     "never asked" would let a pair that was waved through read as one that
     merely never came up. */
  ok("...and a skip is recorded for every kind it answers for",
     /if\(!ask\)\{ noteCheck\(k,"skip"\); continue; \}/.test(app),
     (app.match(/if\(!ask\)[^\n]*/g)||[]).join(" | "));
}

G("the guide chosen at export is the guide the workbook is about");
/* Reported from a real export: "I choose candidate n2 but still sgRNA n1 is
 * in the à commander section." He had ticked no analysis to run, so the
 * chosen guide drove nothing and was recorded nowhere - the question he had
 * just answered turned out to be about something else, and the Summary fell
 * back to the top-ranked guide. The choice is now kept in S.pick by
 * io/scope.js whether or not anything runs, and it is the guide the order
 * block names. */
{
  const {S:ST}=await import("../js/core/state.js");
  const {projectSheets:PS}=await import("../js/io/project.js");
  const keep={cfg:ST.cfg,ref:ST.ref,exon:ST.exon,final:ST.final,guides:ST.guides,
              primers:ST.primers,qpcr:ST.qpcr,exc:ST.exc,lang:ST.lang,pick:ST.pick};
  const P=s0=>({seq:s0,tm:60,gc:50,run:2,clamp:true,ok:true});
  const A="AAAACCCCGGGGTTTTACGT", B="TTTTGGGGCCCCAAAATGCA";
  const rank=(sp,r)=>({spacer:sp,pam:"AGG",finalRank:r,needG:false,S:70,strand:"+",
                       gc:50,cut:100,fails:[],warns:[]});
  const sum=()=>{ const sh=PS().find(x=>/Résumé|Summary/.test(x.name));
    const t=sh?sh.aoa.map(r=>r.join(" | ")).join("\n"):"";
    return t.slice(t.indexOf("TO ORDER")); };
  try{
    ST.lang="en"; ST.cfg={gene:"GSDMD",species:"hg38",nuc:"wt",deliv:"rnp",n:3};
    ST.ref={name:"ENST00000262580.9",chrom:"chr8"}; ST.exon={n:3};
    ST.guides=[]; ST.primers=null; ST.qpcr=null; ST.exc=null; ST.pick=null;
    ST.final=[rank(A,1),rank(B,2)];
    ok("with no choice made, the top-ranked guide is the default",
       /sgRNA #1/.test(sum())&&sum().includes(A),sum());
    ST.pick=B;
    const t=sum();
    ok("a guide chosen at export is the one the order block names",
       /sgRNA #2/.test(t)&&t.includes(B),t);
    ok("...and the top-ranked guide is not named in its place",
       !/sgRNA #1/.test(t)&&!t.includes(A),t);
    /* And when designs DO exist, on another guide, the choice is not
       silently dropped: both facts are stated. */
    ST.primers={gene:"GSDMD",species:"hg38",spacer:A,pol:"q5",nM:250,
      picked:[{F:P("ACGTGGCATTACCGAGTTCA"),R:P("TCAGGTTACCAGCATTGCAC"),
               amp:500,toCut:200,independent:true}]};
    const t2=sum();
    ok("a choice no design rests on is said, not dropped",
       /WARNING/.test(t2)&&/not the one any design above rests on/.test(t2)
       &&t2.includes(B),t2);
    ST.pick=A;
    ok("...and nothing is said when the design rests on the chosen guide",
       !/not the one any design above rests on/.test(sum()),sum());
  } finally { Object.assign(ST,keep); }
}

G("the summary prints words, not the keys the menus use");
/* The workbook said "Nucléase | wt" and "Délivrance | rnp" while the guide
 * sheet beside it said "SpCas9 WT". A workbook is read by someone who never
 * saw the menu. Seen in a real export. */
{
  const {S:ST}=await import("../js/core/state.js");
  const {projectSheets:PS}=await import("../js/io/project.js");
  const keep={cfg:ST.cfg,final:ST.final,guides:ST.guides,primers:ST.primers,
              qpcr:ST.qpcr,exc:ST.exc,lang:ST.lang,pick:ST.pick};
  try{
    ST.lang="en"; ST.cfg={gene:"GSDMD",species:"hg38",nuc:"cas12a",deliv:"rnp",n:3};
    ST.final=[]; ST.guides=[]; ST.primers=null; ST.qpcr=null; ST.exc=null; ST.pick=null;
    const t=PS().find(x=>/Résumé|Summary/.test(x.name)).aoa.map(r=>r.join(" | ")).join("\n");
    ok("the nuclease is named, not keyed",/Nuclease \| AsCas12a/.test(t),
       (t.split("\n").find(r=>/Nuclease/.test(r))||""));
    ok("...and so is the delivery",/Delivery \| RNP \(nucleofection/.test(t),
       (t.split("\n").find(r=>/Delivery/.test(r))||""));
    /* And the workbook keeps the FULL reference, which the footer button no
       longer hands over: a file outlives the session that made it, and the
       reader who opens it months later is the one who needs an author, a
       title and a year. */
    const C2=await import("../js/ui/cite.js");
    ok("...and the Summary carries the full reference, author and all",
       t.includes(C2.AUTHOR)&&t.includes(C2.TITLE),
       (t.split("\n").find(r=>/^Citation/.test(r))||"absent"));
  } finally { Object.assign(ST,keep); }
}

G("the green mark asserts a provenance, so it must not assert the wrong one");
/* Found by an outside review. The fill in the Spacer column says "the
 * primers in this workbook were built from this row". It was matched on the
 * spacer string alone, so a design belonging to another gene or assembly
 * coloured a row of THIS project's table - the colour asserting a
 * provenance that is not true. The order block already refused that
 * association; the highlighting did not. */
{
  const {S:ST}=await import("../js/core/state.js");
  const {projectSheets:PS}=await import("../js/io/project.js");
  const keep={cfg:ST.cfg,ref:ST.ref,exon:ST.exon,final:ST.final,guides:ST.guides,
              primers:ST.primers,qpcr:ST.qpcr,exc:ST.exc,lang:ST.lang};
  const P=s0=>({seq:s0,tm:60,gc:50,run:2,clamp:true,ok:true});
  const X="GGGGTTTTAAAACCCCTGCA";
  try{
    ST.lang="en"; ST.cfg={gene:"TP53",species:"hg38",n:3}; ST.guides=[];
    ST.qpcr=null; ST.exc=null; ST.ref={name:"NM_000546",chrom:"chr17"}; ST.exon={n:4};
    ST.final=[{spacer:X,pam:"AGG",finalRank:1,needG:false,S:70,strand:"+",
               gc:50,cut:100,fails:[],warns:[]}];
    ST.primers={gene:"TP53",species:"hg38",spacer:X,pol:"q5",nM:250,
      picked:[{F:P("ACGTGGCATTACCGAGTTCA"),R:P("TCAGGTTACCAGCATTGCAC"),
               amp:500,toCut:200,independent:true}]};
    const marks=()=>{const sh=PS().find(x=>/Ranked|class/.test(x.name));
      return (sh&&sh.paint)?sh.paint.length:0;};
    ok("a design in this project's own context marks its row",marks()===1,marks());
    ST.primers.species="mm39";
    ok("...and the same spacer on another assembly marks nothing",marks()===0,marks());
    ST.primers.species="hg38"; ST.primers.gene="CFTR";
    ok("...nor the same spacer on another gene",marks()===0,marks());
  } finally { Object.assign(ST,keep); }
}

G("every sheet of the project workbook names the gene it is about");
/* Found by an outside review. The Summary takes its gene and assembly from
 * S.cfg; the Sanger, qPCR and Excision sheets were built with neither, and
 * the tabs keep their own results - so a reader who designs primers on one
 * gene and then changes gene gets one workbook naming the second while
 * carrying the first's oligos, with the first gene's name appearing nowhere
 * in the file. */
{
  const {S:ST}=await import("../js/core/state.js");
  const {projectSheets:PS}=await import("../js/io/project.js");
  const keep={cfg:ST.cfg,primers:ST.primers,qpcr:ST.qpcr,exc:ST.exc,final:ST.final,guides:ST.guides,lang:ST.lang};
  const P=s0=>({seq:s0,tm:60,gc:50,run:2,clamp:true,ok:true});
  try{
    ST.lang="en"; ST.cfg={gene:"TP53",species:"hg38"}; ST.final=[]; ST.guides=[];
    ST.qpcr=null; ST.exc=null;
    ST.primers={gene:"CFTR",species:"hg38",spacer:"ACGTACGTACGTACGTACGT",
      picked:[{F:P("ACGTGGCATTACCGAGTTCA"),R:P("TCAGGTTACCAGCATTGCAC"),
               amp:500,cutF:200,ta:60,independent:true}]};
    const sh=PS().find(x=>/Sanger/.test(x.name));
    const txt=sh?sh.aoa.map(r=>r.join(" | ")).join("\n"):"";
    ok("the Sanger sheet exists in the fixture",!!sh,PS().map(x=>x.name).join(", "));
    ok("...and it names its OWN gene, not the project's",
       /CFTR/.test(txt),txt.split("\n").slice(0,6).join(" / "));
    ok("...and says plainly that it is not the project's gene",
       /not the project gene/.test(txt)&&/TP53/.test(txt),
       txt.split("\n").slice(0,4).join(" / "));
    ok("...and names the assembly it was designed on",
       /Assembly for this sheet/.test(txt)&&/hg38/.test(txt));
    /* No warning when they agree: a file that shouts on every sheet teaches
       the reader to skip the shouting. */
    ST.primers.gene="TP53";
    const same=PS().find(x=>/Sanger/.test(x.name)).aoa.map(r=>r.join(" | ")).join("\n");
    ok("...and says nothing of the sort when the genes agree",
       !/not the project gene/.test(same)&&/TP53/.test(same),same.split("\n")[0]);
  } finally { Object.assign(ST,keep); }
}

G("the polymerase tables cover the control, and the anneal keeps its sign");
/* Found 2026-12-11, while adding a third enzyme. taBoost was
 * `TA_BOOST[pol==="q5"?"q5":"taq"]`, so Phusion - which NEB groups WITH Q5
 * under one annealing rule ("0-3 C higher than the lowest Tm when using Q5
 * and Phusion") - fell through to the Taq-family branch and was quietly told
 * +1 instead of +3. Nothing on screen could show it: +1 is a plausible
 * number. The cycling line compounded it by hardcoding 98 C in four places
 * and picking its label with a second ternary, so putting a Taq-family enzyme
 * on the control would have printed a 98 C programme, a Tm+1 anneal and a
 * 30 s/kb extension for an enzyme whose own protocol says 95 C, Tm-5 and
 * 60 s/kb - every number wrong, none of them flagged.
 *   So these assertions are about the RULES and are derived from index.html's
 * own option list rather than from today's three enzymes: a fourth enzyme
 * added without its rows fails here, and so does any later edit that puts two
 * chemistries under one annealing figure. */
{
  const PRIM=await import("../js/bio/primers.js");
  const {POL_NAME,polLabel}=await import("../js/io/export.js");
  const sel=(readFileSync("index.html","utf8")
             .match(/<select id="pPol">[\s\S]*?<\/select>/)||[""])[0];
  const offered=[...sel.matchAll(/<option value="([^"]+)"/g)].map(m=>m[1]);
  ok("the polymerase control offers more than one enzyme",offered.length>=2,offered);
  for(const k of offered){
    ok(`${k}: the annealing table has a row for it`,
       Object.prototype.hasOwnProperty.call(PRIM.TA_BOOST,k),PRIM.TA_BOOST);
    ok(`${k}: the cycling table has a row for it`,
       !!PRIM.POL_CYCLE[k],Object.keys(PRIM.POL_CYCLE));
    ok(`${k}: a documented buffer, so the Tm is computed at its own ions`,
       !!PRIM.PCR_PROFILES[k],Object.keys(PRIM.PCR_PROFILES));
    ok(`${k}: the short label on screen is the first word of the exported name`,
       polLabel(k).length>0&&String(POL_NAME(k,false)).startsWith(polLabel(k)),
       {long:POL_NAME(k,false),short:polLabel(k)});
  }
  /* THE RULE the old code broke. The annealing offset is a property of the
     enzyme chemistry, and the denaturation temperature reports that same
     chemistry. So two offered enzymes that denature alike must anneal alike,
     and two that denature differently must not. This fails on the old
     q5:+3 / phusion:+1 pairing without naming either figure. */
  /* Read through a helper that yields undefined rather than throwing: a row
     missing from POL_CYCLE must make these assertions FAIL, not abort the
     file and take every later assertion out of the count with it. This suite
     has lost assertions that way once already. */
  const den=k=>(PRIM.POL_CYCLE[k]||{}).den;
  for(const a of offered) for(const b of offered){
    if(!(a<b)) continue;
    ok(`${a} vs ${b}: one chemistry, one annealing rule`,
       den(a)!=null&&den(b)!=null
       &&(den(a)===den(b))===(PRIM.taBoost(a)===PRIM.taBoost(b)),
       {[a]:[den(a),PRIM.taBoost(a)],[b]:[den(b),PRIM.taBoost(b)]});
  }
  /* The hotter denaturation marks the Pyrococcus-like enzymes, which anneal
     ABOVE the lower primer Tm; the cooler one is Taq-family and anneals
     BELOW it. The SIGN, not the magnitude - a single unsigned "boost" could
     not hold the negative at all, which is why the table replaced it. */
  const dens=[...new Set(offered.map(den))].filter(v=>v!=null).sort((x,y)=>x-y);
  const hottest=dens[dens.length-1];
  ok("the control offers more than one denaturation temperature",dens.length>=2,dens);
  for(const k of offered)
    ok(`${k}: anneals ${den(k)===hottest?"above":"below"} the lower Tm, as its chemistry requires`,
       den(k)!=null&&(den(k)===hottest?PRIM.taBoost(k)>0:PRIM.taBoost(k)<0),
       {den:den(k),ta:PRIM.taBoost(k)});
  ok("an enzyme the table does not know anneals at the lower Tm itself, attributing no rule to it",
     PRIM.taBoost("no-such-enzyme")===0);
  /* Extension time: the published floor holds, the rate is linear in the
     amplicon, and the slower chemistry is strictly slower on the same
     amplicon. Stated against the rate, so swapping the two rates fails. */
  for(const k of offered){
    const floor=(PRIM.POL_CYCLE[k]||{}).extMin;
    ok(`${k}: a tiny amplicon still gets the published minimum extension`,
       floor!=null&&PRIM.extSeconds(k,1)===floor,
       {got:PRIM.extSeconds(k,1),floor});
    ok(`${k}: twice the amplicon is twice the extension, once clear of the floor`,
       floor!=null&&PRIM.extSeconds(k,4000)===2*PRIM.extSeconds(k,2000)
       &&PRIM.extSeconds(k,2000)>floor,
       {kb2:PRIM.extSeconds(k,2000),kb4:PRIM.extSeconds(k,4000)});
  }
  for(const c of offered.filter(k=>den(k)!==hottest))
    for(const h of offered.filter(k=>den(k)===hottest))
      ok(`${c} extends strictly slower than ${h} on the same amplicon`,
         PRIM.extSeconds(c,2000)>PRIM.extSeconds(h,2000),
         {[c]:PRIM.extSeconds(c,2000),[h]:PRIM.extSeconds(h,2000)});
  /* The final hold. It was briefly made a single shared constant of 5 min, on
     the strength of NEB's GENERIC Phusion worked example - and Q5's own
     protocol (M0491) says 2 minutes, which is what the screen had said all
     along. So it is a per-enzyme figure like the rest of the programme, and
     the two high-fidelity enzymes are the proof that sharing a chemistry does
     not mean sharing every number: same denaturation, same anneal, same
     extension rate, different final hold. */
  for(const k of offered)
    ok(`${k}: a final hold of its own, in whole minutes`,
       (PRIM.POL_CYCLE[k]||{}).final>=60&&PRIM.POL_CYCLE[k].final%60===0,
       (PRIM.POL_CYCLE[k]||{}).final);
  ok("...pinned to each maker's own figure: Q5 2 min, Phusion and GoTaq 5 min",
     PRIM.POL_CYCLE.q5.final===120&&PRIM.POL_CYCLE.phusion.final===300
     &&PRIM.POL_CYCLE.gotaq.final===300,
     Object.fromEntries(offered.map(k=>[k,PRIM.POL_CYCLE[k].final])));
  ok("...so the two enzymes that share an annealing rule still differ here",
     PRIM.POL_CYCLE.q5.final!==PRIM.POL_CYCLE.phusion.final
     &&PRIM.taBoost("q5")===PRIM.taBoost("phusion"),
     {q5:PRIM.POL_CYCLE.q5.final,phusion:PRIM.POL_CYCLE.phusion.final});

  /* THE LENGTH CLAUSE. NEB M0530 note 8 sets the anneal 3 C above the lower
     primer's Tm for "primers greater than 20 nucleotides in length", and at
     that Tm itself below. A flat +3 therefore runs a 20 nt primer 3 C too
     hot - and this tab proposes 20 nt primers routinely. Promega states no
     such clause for GoTaq, so the Taq-family offset must NOT acquire one. */
  for(const k of offered){
    const plain=PRIM.TA_BOOST[k];
    ok(`${k}: omitting the length leaves the enzyme's plain offset`,
       PRIM.taBoost(k)===plain&&PRIM.taBoost(k,null)===plain,
       {plain,got:PRIM.taBoost(k)});
    ok(plain>0
       ? `${k}: a primer at the threshold anneals at the lower Tm itself`
       : `${k}: its maker states no length clause, so the offset does not move`,
       plain>0 ? PRIM.taBoost(k,PRIM.TA_SHORT_NT)===0
               : PRIM.taBoost(k,PRIM.TA_SHORT_NT)===plain,
       {at:PRIM.taBoost(k,PRIM.TA_SHORT_NT),plain});
    ok(`${k}: one base longer than the threshold takes the full offset`,
       PRIM.taBoost(k,PRIM.TA_SHORT_NT+1)===plain,
       {above:PRIM.taBoost(k,PRIM.TA_SHORT_NT+1),plain});
  }
  /* pairTa reads the length of the primer the anneal is SET FROM - the lower
     Tm one - which the old Math.min(F.tm,R.tm) could not do at all, because
     it returns the number and drops the primer it came from. A pair whose
     lower-Tm primer is short and whose other primer is long is the case that
     separates the two readings. */
  {
    const mk=(seq,tm)=>({seq,tm});
    const shortLow=mk("A".repeat(PRIM.TA_SHORT_NT),58), longHigh=mk("A".repeat(30),64);
    const longLow=mk("A".repeat(30),58), shortHigh=mk("A".repeat(PRIM.TA_SHORT_NT),64);
    ok("the anneal follows the LOWER-Tm primer's length, not the pair's longest",
       PRIM.pairTa("q5",shortLow,longHigh)===58,
       PRIM.pairTa("q5",shortLow,longHigh));
    ok("...and a long lower-Tm primer still takes the full offset, whatever the other is",
       PRIM.pairTa("q5",longLow,shortHigh)===61,
       PRIM.pairTa("q5",longLow,shortHigh));
    ok("...and the order the pair is given in cannot change the answer",
       PRIM.pairTa("q5",shortLow,longHigh)===PRIM.pairTa("q5",longHigh,shortLow)
       &&PRIM.pairTa("gotaq",longLow,shortHigh)===PRIM.pairTa("gotaq",shortHigh,longLow),
       [PRIM.pairTa("q5",longHigh,shortLow),PRIM.pairTa("gotaq",shortHigh,longLow)]);
  }

  /* THE REACTION MIX. A cycling programme with no mix beside it is not a
     protocol: the reader still cannot set a tube up. Every offered enzyme
     needs a published table, and an enzyme without one must get NOTHING
     rather than a plausible-looking default - a made-up mix is worse than
     none, because it reads like a protocol. */
  for(const k of offered){
    const m=PRIM.pcrMix(k,250);
    ok(`${k}: a published reaction table, so a protocol can be printed`,!!m,k);
    if(!m) continue;
    ok(`${k}: ...naming its own buffer, not another enzyme's`,
       typeof m.buf==="string"&&m.buf.length>0
       &&offered.filter(o=>o!==k).every(o=>m.buf!==(PRIM.pcrMix(o,250)||{}).buf),
       m.buf);
    ok(`${k}: ...with the dNTP concentration derived from stock and volume`,
       m.dntpEachUM===Math.round(m.dntpUl*m.dntpStock*1000/m.rxn)&&m.dntpEachUM>0,
       {each:m.dntpEachUM,ul:m.dntpUl,stock:m.dntpStock,rxn:m.rxn});
    ok(`${k}: ...and a genomic template amount its maker actually states`,
       Array.isArray(m.gdna)&&m.gdna[1]>0&&(m.gdna[0]===null||m.gdna[0]<m.gdna[1]),
       m.gdna);
  }
  /* The primer volume is computed from the concentration the READER set, not
     from the maker's table, because that is the concentration the Tm on
     screen was computed at. So it must track that setting, and doubling the
     concentration must double the volume. */
  {
    const a=PRIM.pcrMix("q5",250), b=PRIM.pcrMix("q5",500);
    ok("the primer volume follows the concentration the Tm was computed at",
       a.primerNM===250&&b.primerNM===500&&Math.abs(b.primerUl-2*a.primerUl)<1e-9,
       {at250:a.primerUl,at500:b.primerUl});
    ok("...and it is a volume a pipette can deliver, not a full-precision figure",
       Math.abs(a.primerUl*100-Math.round(a.primerUl*100))<1e-9,a.primerUl);
    ok("...while the maker's own figure is carried separately, never substituted",
       Array.isArray(a.makerUM)&&a.makerUM[0]>0&&a.primerNM/1000!==a.makerUM[0],
       {reader:a.primerNM,maker:a.makerUM});
    ok("an enzyme with no published table gets no mix at all",
       PRIM.pcrMix("no-such-enzyme",250)===null);
  }
  ok("...and the extension temperature and cycle count are read, not typed",
     PRIM.EXT_C>0&&PRIM.PCR_CYCLES>0,{ext:PRIM.EXT_C,cycles:PRIM.PCR_CYCLES});
}

G("the buffer caution survives the export, where the workbook outlives the session");
/* Found in a real export, 2026-12-11. A GSDMD workbook recorded
 *   Polymerase | GoTaq / Taq, sans relecture
 *   Thermodynamic conditions | 250 nM, 50 mM Na+, 0 mM Mg2+, 0 mM dNTP
 * on consecutive rows, with nothing saying those two cannot both describe one
 * tube: a GoTaq buffer carries 1.5 mM Mg2+. The Tm was 5 C low and so was the
 * annealing temperature printed under it - the number that goes into a
 * thermocycler. The caution existed on screen and died at the export, which is
 * the same defect class an earlier review found on this very sheet: the
 * numbers survived, the reasons to distrust them did not.
 *   Asserted on BOTH export routes, because the per-tab file and the project
 * workbook build their Sanger sheets separately and have disagreed before. */
{
  const {bufMismatchWords}=await import("../js/ui/primer-conc.js");
  const {PCR_PROFILES}=await import("../js/bio/primers.js");
  const {S:ST}=await import("../js/core/state.js");
  const {projectSheets:PS}=await import("../js/io/project.js");
  const PR=(s0,tm)=>({seq:s0,tm,gc:50,run:2,clamp:true,ok:true,rep:0,last5:2});
  const BAD={nM:250,na:50,mg:0,dntp:0};                       // the real export's
  const GOOD={nM:250,...PCR_PROFILES.gotaq};                  // GoTaq's own buffer
  const HOT={nM:250,na:50,mg:4,dntp:0};                       // more Mg than any buffer

  /* The sentence itself: silent on agreement, and when it fires it names the
     buffer and says WHICH WAY the anneal will be wrong. Direction matters:
     the reader can sit either side of the buffer's Mg2+, and "they disagree"
     alone leaves them unable to tell how their PCR will fail. */
  ok("matching conditions raise no caution, in either language",
     bufMismatchWords("gotaq",GOOD,true)===""&&bufMismatchWords("gotaq",GOOD,false)==="");
  for(const fr of [true,false]){
    const lo=bufMismatchWords("gotaq",BAD,fr), hi=bufMismatchWords("gotaq",HOT,fr);
    ok(`${fr?"fr":"en"}: too little Mg2+ warns that the anneal will be too LOW`,
       /TROP BASSE|TOO LOW/.test(lo)&&!/TROP HAUTE|TOO HIGH/.test(lo),lo);
    ok(`${fr?"fr":"en"}: too much Mg2+ warns that it will be too HIGH`,
       /TROP HAUTE|TOO HIGH/.test(hi)&&!/TROP BASSE|TOO LOW/.test(hi),hi);
    ok(`${fr?"fr":"en"}: ...and the caution names the buffer it is not`,
       /GoTaq/.test(lo),lo);
  }
  ok("an enzyme with no documented buffer is not warned about",
     bufMismatchWords("no-such-enzyme",BAD,false)==="");

  /* And it reaches the workbook. Only the PROJECT route is reachable from
     here: the per-tab builder is module-private and reads the live tab's
     markup, so it is asserted in tools/e2e-export.mjs against the file the
     browser actually writes. Both routes matter, because they build their
     Sanger sheets separately and have disagreed before. */
  const keep={cfg:ST.cfg,primers:ST.primers,qpcr:ST.qpcr,exc:ST.exc,final:ST.final,
              guides:ST.guides,lang:ST.lang};
  try{
    ST.lang="en"; ST.cfg={gene:"GSDMD",species:"hg38"}; ST.final=[]; ST.guides=[];
    ST.qpcr=null; ST.exc=null;
    const run=cond=>{
      ST.primers={gene:"GSDMD",species:"hg38",chrom:"chr8",spacer:"CTTGCTTTAGACGTGCAGCG",
        pol:"gotaq", winA:143559000, cut:300, nM:cond.nM, cond,
        site:{len:20,pam:"NGG",side:3,fromPam:3,stagger:0,labels:["SpCas9 WT"]},
        picked:[{F:PR("AGGTGCCTGATGTGGTGCTGAG",60.9),R:PR("AAGGTTGTGACCTTCCCAAGAGCAAG",60.9),
                 amp:654,toCut:233,after:421,dTm:0,sepClass:"independent",independent:true}]};
      const proj=PS().find(x=>/Sanger/.test(x.name));
      return {proj:proj.aoa.map(r=>r.join(" | ")).join("\n")};
    };
    const bad=run(BAD), good=run(GOOD);
    for(const route of ["proj"]){
      const label="the project workbook";
      ok(`${label}'s Sanger sheet carries the caution when the buffer disagrees`,
         /WARNING . buffer|WARNING — buffer/.test(bad[route]),
         (bad[route].split("\n").find(r=>/WARNING/.test(r))||"(absent)").slice(0,150));
      ok(`...${label} says which way the annealing temperature is wrong`,
         /TOO LOW/.test(bad[route]),
         (bad[route].split("\n").find(r=>/WARNING/.test(r))||"").slice(0,150));
      ok(`...and ${label} stays silent once the conditions ARE the enzyme's buffer`,
         !/WARNING/.test(good[route]),
         (good[route].split("\n").find(r=>/WARNING/.test(r))||"(silent)").slice(0,120));
      ok(`...while ${label} still records the enzyme and the conditions either way`,
         /Polymerase \| GoTaq/.test(bad[route])&&/Mg/.test(bad[route]),
         (bad[route].split("\n").find(r=>/Polymerase/.test(r))||"").slice(0,80));
    }
  } finally { Object.assign(ST,keep); }
}

G("the project Sanger sheet carries the warnings, not only the measurements");
/* Found by an outside review. The project workbook builds its own, shorter
 * Sanger sheet - it honours no pair ticks, where the per-tab builder does -
 * and that shorter copy had dropped every operational judgement: the
 * RepeatMasker percentage, the long-read warning on a forward primer out
 * past the normal band, which polymerase the exported annealing temperature
 * assumes, the inferred cut geometry and the genomic cut coordinate. The
 * numbers survived; the reasons to distrust them did not. One function now
 * writes that context for both sheets. */
{
  const {S:ST}=await import("../js/core/state.js");
  const {projectSheets:PS}=await import("../js/io/project.js");
  const keep={cfg:ST.cfg,primers:ST.primers,qpcr:ST.qpcr,exc:ST.exc,final:ST.final,
              guides:ST.guides,lang:ST.lang};
  const P=(s0,rep)=>({seq:s0,tm:60,gc:50,run:2,clamp:true,ok:true,rep:rep||0});
  try{
    ST.lang="en"; ST.cfg={gene:"TP53",species:"hg38"}; ST.final=[]; ST.guides=[];
    ST.qpcr=null; ST.exc=null;
    ST.primers={gene:"TP53",species:"hg38",chrom:"chr17",spacer:"ACGTACGTACGTACGTACGT",
      pol:"q5", winA:7570000, cut:432, nM:250,
      site:{len:20,pam:"NGG",side:3,fromPam:3,stagger:0,labels:["SpCas9 WT","SpG"]},
      widened:{F:true}, toCutMax:320, farMax:800, farRev:600,
      picked:[{F:P("ACGTGGCATTACCGAGTTCA",0.42),R:P("TCAGGTTACCAGCATTGCAC"),
               amp:900,toCut:640,independent:true}]};
    const sh=PS().find(x=>/Sanger/.test(x.name));
    const rows=sh.aoa, txt=rows.map(r=>r.join(" | ")).join("\n");
    const head=rows.find(r=>Array.isArray(r)&&r.indexOf("Direction")>=0);
    const body=rows.slice(rows.indexOf(head)+1);
    ok("the project Sanger sheet says which polymerase the annealing temperature assumes",
       /Polymerase \| Q5/.test(txt),txt.split("\n").slice(0,12).join(" / "));
    ok("...and where the cut is, as a genomic coordinate",
       /Cut \(1-based\) \| 7570433/.test(txt),txt.split("\n").slice(0,12).join(" / "));
    ok("...and the nuclease the spacer implies",
       /Nuclease inferred \| 20 nt/.test(txt)&&/SpCas9 WT/.test(txt));
    ok("...and that the search had to leave its normal band",
       /Search widened \| upstream/.test(txt),
       (txt.split("\n").find(r=>/Search widened/.test(r))||"absent"));
    const repCol=head.indexOf("Repeat sequence (%)");
    ok("...and carries the repeat percentage as a column of its own",
       repCol>0,head.join(" | "));
    ok("...with the forward primer's 42 % marked, not silently dropped",
       /42/.test(String(body[0][repCol])),String(body[0][repCol]));
    const cutCol=head.indexOf("Cut from F");
    ok("...and a forward primer past the band is marked as needing a long read",
       /640/.test(String(body[0][cutCol]))&&String(body[0][cutCol])!=="640",
       String(body[0][cutCol]));
  } finally { Object.assign(ST,keep); }
}

G("the screening PCR is exported with the oligos that produce it");
/* Found by an outside review. The project's Excision sheet printed the
 * wild-type and deleted product sizes and neither primer, nor either Tm -
 * and they appear nowhere else in that workbook, so the whole-project route
 * delivered the predicted result of the screening experiment with no way to
 * order it. */
{
  const {S:ST}=await import("../js/core/state.js");
  const {projectSheets:PS}=await import("../js/io/project.js");
  const {sharedPcr,repeatedPcrSite}=await import("../js/tabs/excision.js");
  const keep={cfg:ST.cfg,exc:ST.exc,primers:ST.primers,qpcr:ST.qpcr,final:ST.final,guides:ST.guides,lang:ST.lang};
  const pr=(s0,tm)=>({seq:s0,tm,gc:50,run:2,clamp:true,ok:true});
  const g=(sp,cut)=>({spacer:sp,pam:"AGG",strand:"+",gc:50,cut,needG:false});
  const FSEQ="ACGTGGCATTACCGAGTTCA", RSEQ="TCAGGTTACCAGCATTGCAC";
  try{
    ST.lang="en"; ST.cfg={gene:"TP53",species:"hg38"};
    ST.primers=null; ST.qpcr=null; ST.final=[]; ST.guides=[];
    ST.exc={gene:"TP53",species:"hg38",chrom:"chr17",prev:{n:4},next:{n:6},
      picked:[{g1:g("AAAACCCCGGGGTTTTACGT",100),g2:g("TTTTGGGGCCCCAAAATGCA",800),del:700,
               pcr:{F:pr(FSEQ,61.2),R:pr(RSEQ,60.4),wt:900,mut:200}}]};
    const sh=PS().find(x=>/Excision/.test(x.name));
    const txt=sh?sh.aoa.map(r=>r.join(" | ")).join("\n"):"";
    ok("the Excision sheet exists in the fixture",!!sh,PS().map(x=>x.name).join(", "));
    ok("...and it carries both screening oligos",
       txt.includes(FSEQ)&&txt.includes(RSEQ),txt.slice(-260));
    ok("...with the Tm each was judged on",
       /61\.2/.test(txt)&&/60\.4/.test(txt),txt.slice(-260));
    ok("...and the concentration those Tm were computed at",
       /Primer concentration/.test(txt),txt.split("\n").slice(0,8).join(" / "));
    ok("...and still carries the two product sizes",
       /900/.test(txt)&&/200/.test(txt));
  } finally { Object.assign(ST,keep); }

  /* Equal oligos do not establish equal products. sharedPcr compared the two
     sequences and handed back the FIRST pair's pcr, while the panel states
     its wt as "the wild-type band is common to all" - so two pairs whose
     search windows select different occurrences of the same primer sequence
     were announced as one band. */
  const mk=(wt,mut)=>({pcr:{F:pr(FSEQ,60),R:pr(RSEQ,60),wt,mut}});
  ok("the same oligos with the same product are still shared",
     !!sharedPcr([mk(800,350),mk(800,450)]),sharedPcr([mk(800,350),mk(800,450)]));
  ok("...and the same oligos with DIFFERENT products are not",
     sharedPcr([mk(800,350),mk(700,450)])===null);
  ok("...and that case is named rather than left silent",
     repeatedPcrSite([mk(800,350),mk(700,450)])===true
     &&repeatedPcrSite([mk(800,350),mk(800,450)])===false,
     [repeatedPcrSite([mk(800,350),mk(700,450)]),repeatedPcrSite([mk(800,350),mk(800,450)])]);
  ok("...in both languages, where the reader is looking",
     /deux produits sauvages/.test(readFileSync("js/tabs/excision.js","utf8"))
     &&/two different wild-type products/.test(readFileSync("js/tabs/excision.js","utf8")));
}

G("an answer that arrives late belongs to the exon that asked for it");
/* Found by an outside review. Clearing the state before the await stops the
 * previous RESULT being left on screen and does nothing about the previous
 * REQUEST, which is still in flight and still holds a reference to S. Click
 * exon 1, click exon 2, and if exon 1's sequence comes back last it is
 * written over exon 2's: S.exon.n is 2 while S.seq, S.seqStart and S.guides
 * are exon 1's, and every panel then labels exon 1's bases as exon 2. UCSC
 * answers in a few hundred milliseconds and the exons are a row of buttons,
 * so two clicks inside one response is an ordinary thing to do. */
{
  /* A DOM small enough to be honest about what it stubs: chooseExon redraws
     five panels, and the point of this block is the STATE they are redrawn
     from, not the markup. The real page is driven by tools/e2e-*.mjs. */
  const el=()=>{const e={style:{},dataset:{},children:[],parentNode:null,
    classList:{add(){},remove(){},toggle(){},contains:()=>false},
    setAttribute(){},getAttribute:()=>null,appendChild(){},removeChild(){},
    remove(){},addEventListener(){},removeEventListener(){},
    querySelector:()=>null,querySelectorAll:()=>[],closest:()=>null,
    insertAdjacentHTML(){},focus(){},click(){},scrollIntoView(){},
    innerHTML:"",textContent:"",value:"",checked:false,hidden:false};
    return e;};
  const realDoc=globalThis.document, realWin=globalThis.window;
  globalThis.document={getElementById:()=>el(),querySelector:()=>el(),
    querySelectorAll:()=>[],createElement:()=>el(),addEventListener(){},
    dispatchEvent(){return true;},body:el(),documentElement:el()};
  globalThis.window={addEventListener(){},dispatchEvent(){return true;}};
  globalThis.CustomEvent=globalThis.CustomEvent||function(t,o){return {type:t,detail:o&&o.detail};};
  const {S:ST}=await import("../js/core/state.js");
  const {chooseExon}=await import("../js/flow.js");
  const {resetFetchCache}=await import("../js/data/cache.js");
  const keep={cfg:ST.cfg,ref:ST.ref,exons:ST.exons,exon:ST.exon,seq:ST.seq,
              seqStart:ST.seqStart,guides:ST.guides,final:ST.final};
  const ex=(n,a,b,score)=>({n,start:a,end:b,cl:b-a,len:b-a,nTx:1,nTot:1,pos:0.3,
                            mod3:false,nmdRisk:false,dom:[],score,frac:1,base:score});
  const real=globalThis.fetch;
  const held={};
  globalThis.fetch=async u=>{
    const url=String(u);
    const m=/start=(\d+)/.exec(url);
    if(/getData%2Fsequence|getData\/sequence/.test(url)&&m){
      const st=+m[1];
      return new Promise(res=>{ held[st]=()=>res({ok:true,status:200,
        json:async()=>({dna:(st<1500?"A":"C").repeat(260)})}); });
    }
    return {ok:true,status:200,json:async()=>({})};
  };
  try{
    resetFetchCache();
    ST.cfg={species:"hg38",nuc:"wt",deliv:"rnp",annot:"gencode",n:3};
    ST.ref={chrom:"chr1",cdsStart:0,cdsEnd:1e9,strand:"+",name:"NM_X"};
    ST.exons=[ex(1,1000,1100,0.5),ex(2,2000,2100,0.9)];
    const p1=chooseExon(1);
    await new Promise(r=>setTimeout(r,10));
    const p2=chooseExon(2);
    await new Promise(r=>setTimeout(r,10));
    const starts=Object.keys(held).map(Number).sort((a,b)=>a-b);
    ok("both requests really are in flight, or the race cannot happen",
       starts.length===2,starts);
    /* Exon 2 answers first, then exon 1 - the order that used to lose. */
    held[starts[1]]();
    await new Promise(r=>setTimeout(r,40));
    const mid={n:ST.exon.n,start:ST.seqStart,base:ST.seq&&ST.seq[0]};
    held[starts[0]]();
    await Promise.allSettled([p1,p2]);
    await new Promise(r=>setTimeout(r,40));
    ok("the exon the reader chose last is the one on screen",ST.exon.n===2,ST.exon.n);
    ok("...and the late answer from the earlier exon is dropped, not stored",
       ST.seqStart===mid.start&&ST.seq[0]==="C",
       {seqStart:ST.seqStart,first:ST.seq&&ST.seq[0],expected:mid});
    ok("...so the sequence on screen belongs to the exon named above it",
       ST.seqStart===ST.exon.start-50,[ST.seqStart,ST.exon.start]);
  } finally {
    globalThis.fetch=real; resetFetchCache(); Object.assign(ST,keep);
    globalThis.document=realDoc; globalThis.window=realWin;
  }
  /* The guard is a request identity, not a coordinate. The context callback
     compared `S.seqStart!==start`, which a change of ASSEMBLY defeats: an
     hg38 and an hg19 window can share a numeric start, and the hg38
     annotation was then applied to hg19 guides. Asserted on the source,
     because the two callbacks have to use the same test and that is the
     property that survives a rewrite of either. */
  const fsrc=readFileSync("js/flow.js","utf8");
  ok("the exon run is identified by a counter, not by its start coordinate",
     /const run=\+\+exonRun/.test(fsrc)&&/const mine=\(\)=>run===exonRun/.test(fsrc)
     &&!/if\(S\.seqStart!==start\) return/.test(fsrc),
     (fsrc.match(/S\.seqStart!==start/g)||[]).join(" "));
  ok("...and every await in chooseExon is followed by that check",
     (fsrc.match(/if\(!mine\(\)\) return/g)||[]).length>=3,
     (fsrc.match(/if\(!mine\(\)\) return/g)||[]).length);
  ok("...and clearing the gene invalidates a request still in flight",
     /function clearGeneModel\(\)\{\s*\n?\s*exonRun\+\+;/.test(fsrc),
     fsrc.slice(fsrc.indexOf("function clearGeneModel"),fsrc.indexOf("function clearGeneModel")+90));
  /* Five panels, five owners - the rule clearGeneModel already follows. Only
     renderExons ran at the top of chooseExon, so renderMap was never called
     with the new selection and the old sequence: the map drew exon 2 as
     chosen above exon 1's guide rows and exon 1's FASTA, copy button and all.
     And the CRISPOR file names were cleared on the success path only, so a
     failed exon switch kept them. */
  for(const fn of ["renderExons","renderFinal","renderGuides","renderMap","renderCrispor"])
    ok(`chooseExon redraws ${fn} before it fetches anything`,
       new RegExp("\\[renderExons,renderFinal,renderGuides,renderMap,renderCrispor\\]").test(fsrc)
       &&fsrc.indexOf("[renderExons,renderFinal")<fsrc.indexOf("await jget"),fn);
  ok("...and clears the loaded CRISPOR files there too, not on success only",
     fsrc.indexOf("S.offt=null;S.guidesRaw=null;S.fileGuides=null;S.fileOfft=null;")
       <fsrc.indexOf("await jget"),
     [fsrc.indexOf("S.offt=null;S.guidesRaw=null;S.fileGuides=null;S.fileOfft=null;"),
      fsrc.indexOf("await jget")]);
}

G("the verdict claims only the half of G1 the file actually carried");
/* Found by an outside review. `unverified` was one slot for two independent
 * gaps - a missing CFD score and a missing per-mismatch breakdown - and the
 * first gap won it. A table missing BOTH was therefore filed as "CFD", and
 * the tooltip opened with "No off-target at 0, 1 or 2 mismatches" over a row
 * carrying no mismatch evidence at all: a false reassurance about the half
 * of G1 that decides whether the guide cuts anywhere else in the genome. */
{
  const {verdictWhy}=await import("../js/ui/render.js");
  const {S:ST2}=await import("../js/core/state.js");
  const keepCfg=ST2.cfg; ST2.cfg=Object.assign({},ST2.cfg||{},{n:3});
  const g=o=>Object.assign({finalRank:1,S:50,rs2:60,oofFinal:60,cfd:80,
                            mm:[0,0,0,2],gateFail:null,unverified:null,why:[]},o);
  const en=x=>verdictWhy(x,false), fr=x=>verdictWhy(x,true);
  ok("with both halves present it says both were checked",
     /Passes both G1 conditions/.test(en(g({}))),en(g({})).slice(0,70));
  ok("with no CFD it claims the mismatch half only",
     /No off-target at 0, 1 or 2 mismatches/.test(en(g({cfd:null,unverified:"CFD"})))
     &&/CFD score, however, is missing/.test(en(g({cfd:null,unverified:"CFD"}))));
  ok("with no breakdown it claims the CFD half only",
     /only half of G1|only the only half|only half/.test(en(g({mm:null,unverified:"MM"})))
     ||/Passes the only half of G1/.test(en(g({mm:null,unverified:"MM"}))),
     en(g({mm:null,unverified:"MM"})).slice(0,90));
  /* The case that motivated it, in both languages: nothing was checked, and
     the sentence must not open by asserting one of the two. */
  for(const [lang,rx,bad] of [["en",/NEITHER of G1's two conditions/,/No off-target at 0, 1 or 2 mismatches/],
                              ["fr",/AUCUNE des deux conditions/,/Aucun off-target à 0, 1 ou 2 mismatches/]]){
    const t=(lang==="en"?en:fr)(g({cfd:null,mm:null,unverified:"CFD"}));
    ok(`neither half present: it says so rather than asserting one (${lang})`,
       rx.test(t)&&!bad.test(t),t.slice(0,130));
  }
  /* And the one-word summary carries the case now, so a consumer that reads
     it instead of the data is not misled either. */
  const csrc=readFileSync("js/io/crispor.js","utf8");
  ok("the summary has a value for 'neither', instead of letting the first win",
     /unverified = unverified==="CFD" \? "BOTH" : "MM"/.test(csrc));
  /* The claim is read off the DATA, not off that summary: the evidence for
     each half is the field that half is about. */
  ok("...and the sentence is built from g.cfd and g.mm, not from the summary",
     /const noCfd=g\.cfd==null, noMm=!g\.mm/.test(readFileSync("js/ui/render.js","utf8")));
  ST2.cfg=keepCfg;
}

G("a warning chip explains the criterion it is about");
/* Found by an outside review. The chip renderer told "GC!" from everything
 * else and gave everything else the ordinary GC explanation - so a T4 chip,
 * the Pol III terminator warning raised only under U6, was explained as "GC
 * of 55 %, outside the comfortable band": the wrong criterion, and a false
 * statement about the number it quotes, at the exact moment the reader
 * clicked the chip to find out what it meant. */
{
  const rsrc=readFileSync("js/ui/render.js","utf8");
  const tip=(html,label)=>{
    const rx=new RegExp('data-tip="([^"]*)"[^>]*>'+label+'</span>');
    const m=rx.exec(html); return m?m[1]:null;
  };
  /* Rendered through the real guide table, with gates() raising the warnings
     rather than a hand-written warns array. */
  const {gates:gt}=await import("../js/bio/nucleases.js");
  const mk=sp=>{const x={spacer:sp,pam:"TGG"};gt(x,{deliv:"u6",nuc:"wt"});return x;};
  const tRun=mk("GCGCTTTTACGCGTACGTAC"), gcOnly=mk("GGGGGGGGGGGGGGGGGGAA");
  ok("the fixtures raise the warnings this is about",
     tRun.warns.join()==="T4"&&/^GC!?$/.test(gcOnly.warns.join()),
     [tRun.warns,gcOnly.warns,tRun.gc]);
  /* The source carries one branch per criterion, and the T branch names the
     thing a T run actually is. */
  ok("there is a branch for a T run, before the GC one",
     /if\(\/\^T\\d\+\$\/\.test\(f\)\)\{/.test(rsrc),
     rsrc.slice(rsrc.indexOf("const wc="),rsrc.indexOf("const wc=")+700).slice(0,200));
  const tBlock=rsrc.slice(rsrc.indexOf('if(/^T\\d+$/.test(f)){'),
                          rsrc.indexOf('const sev=f==="GC!";'));
  ok("...and it talks about Pol III termination, in both languages",
     /polym[eé]rase III/i.test(tBlock)&&/RNA polymerase III/.test(tBlock),tBlock.slice(0,120));
  ok("...and about the delivery that makes it matter, and the one that does not",
     /U6/.test(tBlock)&&/RNP/.test(tBlock));
  ok("...and says nothing about GC, which is the other chip's business",
     !/\bGC\b/.test(tBlock),tBlock.match(/.{0,40}GC.{0,40}/)||"");
  ok("...and reads the two thresholds rather than typing them",
     /T_RUN_WARN/.test(tBlock)&&/T_RUN_FAIL/.test(tBlock));
  void tip;
}

G("a map numbered by exon is drawn in the order its numbers run");
/* Found by an outside review. Track 1 sorts by exon number, so exon 1 is
 * leftmost whatever the strand - and the arrows pointed LEFT on a
 * minus-strand gene, which is the genomic convention. The two conventions in
 * one picture say transcription runs from the last exon to the first. */
{
  const msrc=readFileSync("js/ui/map.js","utf8");
  ok("track 1 still orders its boxes by exon number",
     /S\.exons\.slice\(\)\.sort\(\(a,b\)=>a\.n-b\.n\)/.test(msrc));
  const arrowBlock=msrc.slice(msrc.indexOf("const arrows=[];"),
                              msrc.indexOf("const track1="));
  ok("...and its arrows no longer flip with the strand",
     !/minus\?/.test(arrowBlock),arrowBlock.match(/.{0,60}minus.{0,60}/)||"");
  ok("...they point the way the numbers run, left to right",
     /L\$\{ax\+2\}/.test(arrowBlock)&&!/L\$\{ax-2\}/.test(arrowBlock),arrowBlock.slice(0,200));
  /* A reader who knows the gene is on the minus strand has to be told this
     track is not in genomic order, because the one below it is. */
  ok("...and a minus-strand gene is told so, in both languages",
     /sens du transcrit/.test(msrc)&&/transcript order/.test(msrc)
     &&/PLUS HAUTE/.test(msrc)&&/HIGHEST genomic coordinate/.test(msrc));
}

G("a check box that is replaced releases whoever was waiting on it");
/* Found by an outside review. askCheck removed any existing [data-gate] node
 * before drawing its own - with n.remove(), which takes the node out of the
 * document and leaves the promise its caller is awaiting pending for ever:
 * an export suspended with no control on screen able to release it, and no
 * error either. This function's own opening comment says closing the box
 * counts as cancelling. */
{
  /* Comments stripped first: the one above the fix quotes the old line on
     purpose, to say what was wrong with it, and a check that cannot tell a
     quotation from the thing itself would force the explanation out of the
     file - the same lesson excision.js taught earlier in this suite. */
  const gsrcRaw=readFileSync("js/ui/gate.js","utf8");
  const gsrc=gsrcRaw.replace(/\/\*[\s\S]*?\*\//g,"").replace(/^\s*\/\/.*$/gm,"");
  ok("an existing box is answered rather than deleted",
     /n\.__gateAnswer\("cancel"\)/.test(gsrc)&&!/forEach\(n=>n\.remove\(\)\)/.test(gsrc),
     gsrc.match(/querySelectorAll\("\[data-gate\]"\)[\s\S]{0,160}/)||"");
  ok("...and each box carries the resolver that makes that possible",
     /box\.__gateAnswer=answer;/.test(gsrc));
  /* Behaviour, with a DOM small enough to be honest about what it stubs. */
  const node=()=>{const n={children:[],dataset:{},className:"",style:{},
    innerHTML:"",parentNode:null,
    setAttribute(k,v){n.dataset[k.replace("data-","")]=v;n["attr_"+k]=v;},
    getAttribute(k){return n["attr_"+k];},
    appendChild(c){n.children.push(c);c.parentNode=n;return c;},
    insertBefore(c){n.children.push(c);c.parentNode=n;return c;},
    remove(){ if(n.parentNode) n.parentNode.children=n.parentNode.children.filter(x=>x!==n); },
    querySelectorAll(sel){
      if(sel==="[data-gate]") return n.children.filter(c=>c.attr_||c["attr_data-gate"]);
      return [];
    },
    scrollIntoView(){}};
    return n;};
  const parent=node(), host=node(); parent.appendChild(host);
  host.nextSibling=null;
  parent.querySelectorAll=sel=>sel==="[data-gate]"
    ? parent.children.filter(c=>c["attr_data-gate"]) : [];
  const docStub={createElement:()=>{const e=node();
      e.querySelectorAll=sel=>sel==="[data-gateans]"?[]:[]; return e;}};
  const realDoc=globalThis.document, realS=(await import("../js/core/state.js")).S;
  const keepQ=realS.qpcr;
  globalThis.document=docStub;
  const {askCheck}=await import("../js/ui/gate.js");
  /* $ resolves through document.getElementById; point it at our host. */
  docStub.getElementById=id=>id==="pOut"?host:null;
  try{
    realS.qpcr=null;
    let first="pending", second="pending";
    const p1=askCheck("sanger",false).then(v=>{first=v;});
    await new Promise(r=>setTimeout(r,0));
    const p2=askCheck("sanger",false).then(v=>{second=v;});
    await new Promise(r=>setTimeout(r,0));
    ok("the first caller is released when its box is replaced, not left hanging",
       first==="cancel",{first,second});
    /* The second is still waiting for a real answer, which is correct. */
    ok("...and the box that replaced it is still waiting for an answer",
       second==="pending",second);
    void p1; void p2;
  } finally { globalThis.document=realDoc; realS.qpcr=keepQ; }
}

G("base editing is not promised to be clean, because it is not");
/* Found by an outside review, and it is the only scientific claim in this
 * repository that was simply false. The Base editing tab opened with "No
 * indels, no translocations, a deterministic outcome" in both languages -
 * three guarantees, offered before the reader has chosen a target.
 * A base editor avoids a PROGRAMMED double-strand break; it does not
 * guarantee a single clean outcome. The nickase cuts one strand, base-excision
 * repair of the uracil intermediate leaves indels at the target site, and
 * under multiplex editing translocations have been measured: Glaser et al.
 * 2023 (Genome Biol 24:89) report 1.4 % of cells with translocations when a
 * base editor runs alongside a nuclease, and small insertions and deletions
 * at the base-editing target sites themselves.
 * The assertion is about the CLAIM, not about the wording, so it is written
 * as what the paragraph may not say. */
{
  const {T:TT}=await import("../js/core/i18n.js");
  const {S:ST}=await import("../js/core/state.js");
  const keep=ST.lang;
  for(const lang of ["fr","en"]){
    /* What the READER sees, not one dictionary key. The intro was split into
       a short paragraph and a collapsible block beneath it, and assertions
       pinned to tbp alone went green while the sentence they guard moved out
       from under them. The panel is the unit a claim is made in. */
    ST.lang=lang; const t=TT[lang].tbp+" "+TT[lang]["tb-more"];
    ok(`the base-editing intro no longer promises no indels (${lang})`,
       !/Pas d'indels|No indels/.test(t),t.slice(0,120));
    ok(`...nor no translocations (${lang})`,
       !/pas de translocations|no translocations/.test(t),t.slice(0,120));
    ok(`...nor a deterministic outcome (${lang})`,
       !/r[ée]sultat d[ée]terministe|a deterministic outcome/.test(t),t.slice(0,160));
    /* And it says the true thing in its place, with the measurement that
       withdraws the old claim. A paragraph that merely dropped the promise
       would leave the reader with no reason to sequence. */
    ok(`...and names the published counterexample instead (${lang})`,
       /Glaser/.test(t)&&/1[.,]4 ?%/.test(t),t.slice(-200));
    /* AND the condition it was measured under. Glaser combined a Cas9
       nuclease knock-in with a Cas9 base editor, and reports 1.4 % as what
       that approach REDUCED translocations to. Quoted without the nuclease,
       the number charges base editing for the nuclease's double-strand
       breaks - the opposite of what the paper found. The figure is only
       honest with its condition attached. */
    ok(`...with the nuclease that was in the reaction (${lang})`,
       /(nucl\u00e9ase Cas9|Cas9 nuclease)/.test(t),t.slice(-260));
    ok(`...and the fix the paper reports (${lang})`,/Cas12a/.test(t),t.slice(-200));
    ok(`...and tells the reader to sequence the amplicon (${lang})`,
       /S[ée]quencez l'amplicon|Sequence the amplicon/.test(t),t.slice(-120));
  }
  ST.lang=keep;
  /* The figure is a quotation, so it is typed - and tools/prose.mjs has to
     know that on purpose rather than by accident. */
  ok("the quoted figure is allowed by name in the prose guard, with its reason",
     /Glaser 2023's measured translocation frequency/.test(readFileSync("tools/prose.mjs","utf8")));
  /* Each tab says when the OTHER one is the right tool. A reader who needs a
     transversion should not have to find prime editing by accident. */
  for(const lang of ["fr","en"]){
    ST.lang=lang;
    ok(`base editing points at prime editing (${lang})`,
       /(\u00c9dition prime|Prime editing)/.test(TT[lang].tbp),TT[lang].tbp.slice(-90));
    ok(`...and prime editing points back (${lang})`,
       /(\u00c9dition de base|Base editing)/.test(TT[lang].tpp2),TT[lang].tpp2.slice(-90));
  }
  ST.lang=keep;
}

G("the first paint says what the dictionary says");
/* index.html carries the French statically so the page reads correctly before
 * any module runs, and applyLang() then rewrites those same elements from
 * js/core/i18n.js. Two copies of every sentence, and nothing compared them.
 * They drifted: three paragraphs disagreed, and the worst was #tbp, whose
 * static copy still ended "Pas d'indels, pas de translocations, resultat
 * deterministe" - the exact promise the block above exists to forbid. The
 * block above read the dictionary, so it passed while every page load showed
 * the withdrawn claim for as long as the modules took to boot, and for ever
 * if they failed to.
 * The rule covers every keyed element rather than those three: a key named
 * after an element is a sentence that exists twice, and the two copies have
 * to be the same sentence. */
{
  const {T:TD}=await import("../js/core/i18n.js");
  const html=readFileSync("index.html","utf8");
  const norm=x=>x.replace(/\s+/g," ").trim();
  let compared=0; const drift=[];
  for(const [k,v] of Object.entries(TD.fr)){
    if(typeof v!=="string") continue;
    const re=new RegExp("<(h\\d|p|span|button|label|div)[^>]*\\bid=\""
      +k.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"\"[^>]*>([\\s\\S]*?)</\\1>");
    const m=html.match(re);
    if(!m) continue;
    compared++;
    if(norm(m[2])!==norm(v)) drift.push(k);
  }
  ok("the sweep found the keyed elements in index.html",compared>80,compared);
  ok("...and every one carries the dictionary's French",
     drift.length===0,drift.join(", ")+" differ between index.html and i18n.js");
}

G("a verdict that has no model score does not quote one");
/* Found by an outside review. The two-mismatch branch of specWords
 * interpolated the CFD and concluded "off-target activity is low" without
 * checking that a CFD had been read - and `loaded` is set by EITHER CRISPOR
 * file, so a reader who drops only the Off-targets one, which the second
 * drop zone explicitly invites, was told "a CFD of undefined" and handed the
 * conclusion anyway. The two branches below it had already been fixed for
 * exactly this, on the same field. */
{
  const {specWords,assemblyWords}=await import("../js/core/i18n.js");
  const spec=o=>Object.assign({loaded:true,cfdMin:50,row:null,
    ot:{counts:[0,0,1,0],total:1,exonN:0,exonHits:[],exonGenes:[]}},o);
  for(const fr of [true,false]){
    const w=specWords(spec({}),fr);
    ok(`no CFD read: the word undefined never reaches the reader (${fr?"fr":"en"})`,
       !/undefined/.test(w.html+w.lead),(w.html+w.lead).match(/.{0,40}undefined.{0,40}/)||"");
    ok(`...and no conclusion is drawn from a score that was not read (${fr?"fr":"en"})`,
       !/activit[ée] hors cible faible|off-target activity is low/.test(w.html),w.html.slice(0,140));
    ok(`...while the sites that WERE counted are still reported (${fr?"fr":"en"})`,
       /1 site/.test(w.lead)&&w.level==="warn",w.lead.slice(0,120));
    ok(`...and the reader is sent for the file that carries the score (${fr?"fr":"en"})`,
       /fichier Guides|Guides file/.test(w.html),w.html.slice(-140));
  }
  /* The same fixture WITH a score keeps the sentence it was written for. */
  const withCfd=specWords(spec({row:{cfd:88}}),false);
  ok("with a CFD present the count-versus-model sentence is unchanged",
     /a CFD of 88/.test(withCfd.lead)&&/off-target activity is low/.test(withCfd.html),
     withCfd.lead.slice(0,120));
  /* A null CFD is the same absence as a missing row: it was substituted and
     the conclusion survived. */
  ok("...and an explicit null reads as absent, not as a value",
     !/undefined|null/.test(specWords(spec({row:{cfd:null}}),false).html),
     specWords(spec({row:{cfd:null}}),false).html.slice(0,120));

  /* An overlapping coordinate string cannot establish its assembly: the same
     chr1:100-200 exists in hg19 and hg38 and names different bases. The
     branch fired on EITHER check and then printed "the right genome"
     whatever the genome check said. */
  const asm=(gen,loc,fr)=>assemblyWords({loaded:true,checked:{genome:gen,locus:loc}},
                                        {species:"hg38",locus:"chr1:100-200"},fr);
  for(const fr of [true,false]){
    const lo=asm(false,true,fr);
    ok(`a checked locus is not reported as a checked assembly (${fr?"fr":"en"})`,
       !/Assemblage v[ée]rifi[ée]\.|Assembly checked\./.test(lo.html)
       &&!/le bon g[ée]nome|the right genome/.test(lo.html),lo.html.slice(0,110));
    ok(`...and it is a warning, because the thing that matters was not checked (${fr?"fr":"en"})`,
       lo.warn===true,lo.warn);
    ok(`...and it says to check the assembly on the CRISPOR page (${fr?"fr":"en"})`,
       /CRISPOR/.test(lo.html)&&/hg38/.test(lo.html),lo.html.slice(-120));
    const both=asm(true,true,fr), gen=asm(true,false,fr);
    ok(`both checked is still reported as checked, and is no warning (${fr?"fr":"en"})`,
       both.warn===false&&/hg38/.test(both.html));
    ok(`...and a genome checked without a locus is too (${fr?"fr":"en"})`,
       gen.warn===false&&/hg38/.test(gen.html)&&/Position/.test(gen.html),gen.html.slice(0,110));
  }
}

G("a design that failed keeps the message that says why");
/* Found by an outside review. The hand-off from the final table ran the
 * design and then overwrote the status line unconditionally with a count.
 * S.primers is null both when the run kept no pair AND when it never got
 * that far, so a UCSC failure - which the tab reports with its own message
 * and its own error state - was replaced a moment later by "No pair kept on
 * this guide": a retrieval failure dressed as a design limitation, with the
 * reason to retry removed. */
{
  const asrc=readFileSync("js/app.js","utf8");
  ok("the Sanger hand-off only reports a count when the design produced one",
     /if\(S\.primers\) say\("stP"/.test(asrc),
     (asrc.match(/say\("stP"[^\n]{0,40}/g)||[]).join(" // "));
  ok("...and the RT-qPCR hand-off follows the same rule",
     /if\(q\) say\("stQ"/.test(asrc),
     (asrc.match(/say\("stQ"[^\n]{0,40}/g)||[]).join(" // "));
  /* The thing that makes the guard sound: the designers set their result
     object only once they have one, and null it at the start. */
  ok("...and both designers really do clear their result before running",
     /^\s*S\.primers=null;/m.test(readFileSync("js/tabs/primers.js","utf8"))
     &&/S\.qpcr=null; S\.qpcrRun=null;/.test(readFileSync("js/tabs/qpcr.js","utf8")));
  /* This counted ONE assignment, which was a count of a shape rather than
     the rule. There are two now: the hydrolysis-probe route answers before a
     primer is searched for - it does not depend on one and must not fail
     with one - and the SYBR route answers after. The rule is that each
     assignment is a FINISHED answer, which here means the render of that
     answer follows it. */
  ok("...and set it only on a path that has finished its own work",
     (readFileSync("js/tabs/primers.js","utf8").match(/S\.primers=\{/g)||[]).length===1
     &&(()=>{const q=readFileSync("js/tabs/qpcr.js","utf8");
             const after=q.split(/S\.qpcr=\{/).slice(1);
             return after.length>=1
               &&after.every(p=>/renderQpcr\(\)/.test(p.slice(0,900)));})());
}

G("the copy button comes back in the language it is wearing now");
/* Found by an outside review. flash() stored the button's label in
 * dataset.orig the first time only, so the first language a button was
 * copied in became its label for the life of the page: copy in French,
 * switch to English, copy again, and the button comes back reading "Copier
 * le tableau". An outstanding timer could also restore a label the
 * translator had just replaced. say() solved this for status lines by
 * remembering a thunk; the button was the path nobody had looked at. */
{
  const dsrc=readFileSync("js/core/dom.js","utf8");
  const body=dsrc.slice(dsrc.indexOf("function flash(btn,msg){"),
                        dsrc.indexOf("export function copy("));
  ok("the label is captured on every flash, not only the first",
     !/dataset\.orig==null/.test(body)&&/!btn\.classList\.contains\("ok"\)/.test(body),
     body.slice(0,200));
  ok("...and is forgotten once it has been put back",
     /delete btn\.dataset\.orig;/.test(body),body.slice(-200));
  /* Behaviour, on a button-shaped object: copy, let the timer run, relabel,
     copy again, and the second restore must give the NEW label. */
  const cls=new Set();
  const btn={textContent:"Copier le tableau",dataset:{},
    classList:{add:c=>cls.add(c),remove:c=>cls.delete(c),contains:c=>cls.has(c)}};
  const run=new Function("btn","msg","clearTimeout","setTimeout",
    body.replace(/^function flash\(btn,msg\)\{/,"").replace(/\}\s*$/,""));
  const timers=[];
  const fakeSet=(fn)=>{timers.push(fn);return timers.length;};
  run(btn,"Copié",()=>{},fakeSet);
  ok("the button shows the confirmation while it flashes",btn.textContent==="Copié",btn.textContent);
  timers.pop()();
  ok("...and comes back to the label it had",btn.textContent==="Copier le tableau",btn.textContent);
  btn.textContent="Copy table";                       // the language switch
  run(btn,"Copied",()=>{},fakeSet);
  timers.pop()();
  ok("...and after a language switch, to the NEW label, not the first one",
     btn.textContent==="Copy table",btn.textContent);
}

G("the library that reads a stranger's file is not the one with the CVEs");
/* Raised by an outside review. vendor/xlsx.bundle.js is xlsx-js-style 1.2.0,
 * which is SheetJS 0.18.5, and 0.18.5 carries CVE-2023-30533 - prototype
 * pollution that SheetJS's own advisory says is reached by "reading specially
 * crafted files", and that it says exporting is unaffected by - and
 * CVE-2024-22363, a ReDoS. The site writes four workbooks out of its own
 * numbers and reads exactly one file that somebody else made. Those are
 * different jobs and now use different copies: the fork writes, because its
 * cell styling is the only reason it is here, and SheetJS CE 0.20.3 reads,
 * because it is past both fixes. The rule, not the file list: no untrusted
 * input is parsed by the old copy. */
{
  const vendorRead=readFileSync("vendor/xlsx-read.js","utf8").slice(0,4000);
  const bundle=readFileSync("vendor/xlsx.bundle.js","utf8").slice(0,300);
  ok("the writing copy is still the styled fork, which is why it is here",
     /xlsx-js-style/.test(bundle)&&/a\.version="0\.18\.5"/.test(bundle),bundle.slice(0,80));
  ok("...and the reading copy is past both fixes",
     /xlsx-0\.20\.3/.test(vendorRead),vendorRead.slice(0,200));
  /* 0.19.3 and 0.20.2 are the fixed versions; the reader has to be at least
     the later of the two, and that is computed rather than eyeballed. */
  {
    const v=(vendorRead.match(/xlsx-(\d+)\.(\d+)\.(\d+)/)||[]).slice(1).map(Number);
    const atLeast=(a,b)=>a[0]!==b[0]?a[0]>b[0]:a[1]!==b[1]?a[1]>b[1]:a[2]>=b[2];
    ok("...which is to say at or past 0.19.3 and 0.20.2",
       v.length===3&&atLeast(v,[0,19,3])&&atLeast(v,[0,20,2]),v.join("."));
  }
  ok("...and says which published file it is, by hash",
     /sha256 [0-9a-f]{64}/.test(vendorRead),"");
  /* The one place a file nobody here made is parsed. If a second one appears,
     this fails until it is routed through the reader too. */
  const walkJs=d=>readdirSync(d,{withFileTypes:true}).flatMap(e=>
    e.isDirectory()?walkJs(d+"/"+e.name):(/\.js$/.test(e.name)?[d+"/"+e.name]:[]));
  const jsFiles=walkJs("js");
  const readers=jsFiles.filter(f=>/\bXLSX\.read\b/.test(readFileSync(f,"utf8")));
  ok("nothing in the site calls the styled fork's reader any more",
     readers.length===0,readers.join(", "));
  const io=readFileSync("js/io/crispor.js","utf8");
  ok("...and the one place that parses a dropped workbook uses the patched copy",
     /const X=await xlsxReader\(\);/.test(io)&&/X\.read\(buf/.test(io)
     &&/X\.utils\.sheet_to_csv/.test(io),"");
  ok("...which is fetched only when the bytes say it really is a workbook",
     io.indexOf("const isZip")<io.indexOf("const X=await xlsxReader()")
     &&/if\(isZip\|\|isOle\)\{\s*\n\s*const X=await xlsxReader\(\);/.test(io),"");
  {
    const writes=jsFiles.flatMap(f=>
      (readFileSync(f,"utf8").match(/XLSX\.writeFile\(/g)||[]).map(()=>f));
    ok("...and the writers still use the styled global, or the colours go",
       writes.length===4,writes.join(", "));
  }
  /* 954 kB is not something to load on every visit for a path most readers
     never take, so it is not a script tag in the markup. */
  const html=readFileSync("index.html","utf8");
  ok("the reader is not loaded by the page itself",
     !/src="vendor\/xlsx-read\.js"/.test(html),"");
  ok("...and the deploy ships it anyway, since the page fetches it by name",
     shippedFiles().includes("vendor/xlsx-read.js"),"");
  ok("...and the build id covers it, like every other file that can change a"
     +" result",sourceFiles().includes("vendor/xlsx-read.js"),"");
  /* Apache-2.0 asks for the licence to travel with the code. */
  ok("its licence travels with it",
     readFileSync("vendor/LICENSE-sheetjs.txt","utf8").includes("Apache License"));
  ok("...and NOTICE says which copy does what",
     /SheetJS Community Edition 0\.20\.3/.test(readFileSync("NOTICE","utf8")),"");
}

G("the live check exists, is reachable, and never prints the password");
/* The one thing no pre-deploy test can answer is what the HOST does, and the
 * cache rules are the case that matters: they sit inside <IfModule
 * mod_headers.c> and are skipped in silence when the module is absent, so a
 * deploy can be perfect and serve no Cache-Control at all. tools/verify-live
 * asks the host instead of the configuration.
 * It reads the gate password out of deploy.secrets to get past Basic auth,
 * which makes one rule non-negotiable: that value must never reach stdout.
 * A check that prints a password into a terminal - or into a CI log - is a
 * worse leak than the thing it was checking for. */
{
  const f="tools/verify-live.mjs";
  ok("the live check is in the repository",existsSync(f));
  const src=readFileSync(f,"utf8");
  /* Every line that writes to the console, against every name the secret
     travels under. Not a grep for one spelling: the rule is the value, so
     the assertion reads each output line and refuses any that mentions it. */
  const out=src.split("\n").filter(l=>/console\.(log|error|warn)|process\.stdout/.test(l));
  const leaky=out.filter(l=>/GATE_PASSWORD|\bpass\b|\.pass|SFTP_PASSWORD|Authorization/.test(l));
  ok("...and no line it prints mentions the password or the header built from it",
     leaky.length===0,leaky.map(l=>l.trim().slice(0,60)));
  /* And it is findable: a verification step nobody knows about is one nobody
     runs. Both the README's deploy section and package.json name it. */
  ok("...and the README's deploy section names it",
     /tools\/verify-live\.mjs/.test(readFileSync("README.md","utf8")));
  ok("...and npm has a script for it",
     /verify-live\.mjs/.test(readFileSync("package.json","utf8")));
  /* The public-run flag exists, because the check that matters most - that
     nothing private is served - is meaningless while every path answers 401. */
  ok("...and it distinguishes the gated run from the public one",
     /--public/.test(src)&&/401/.test(src),"");
}

G("what the README says about the deploy is what the deploy does");
/* Two numbers in the README describe the upload, and both had gone stale
 * without anyone editing them: the cross-engine table named 14 harnesses when
 * there were 21, and the whitelist paragraph named 78 files when the deploy
 * sends 81. Nothing could see it - tools/prose.mjs reads JS and this is
 * Markdown. The file count is the one a reader checks against the dry run, so
 * it is the one worth pinning to its source. */
{
  const {shipped}=await import("./shipping.mjs");
  const n=shipped().length;
  const readme=readFileSync("README.md","utf8");
  const m=readme.match(/- (\d+) files\./);
  ok("the README states the size of the upload",!!m,m&&m[1]);
  ok("...and it is the number the deploy would actually send",
     !!m&&+m[1]===n,{readme:m&&+m[1],shipped:n});
  /* The canonical URL, which exists so that a search engine has one address
     for this page rather than four - apex, www, / and /index.html. It can
     only be wrong in one direction worth checking: naming a different host
     from the one the sitemap and robots.txt point at. */
  const html=readFileSync("index.html","utf8");
  const can=(html.match(/<link rel="canonical" href="([^"]+)"/)||[])[1];
  const og=(html.match(/<meta property="og:url" content="([^"]+)"/)||[])[1];
  const site=(readFileSync("robots.txt","utf8").match(/Sitemap: (https:\/\/[^\/]+)\//)||[])[1];
  ok("the page names a canonical URL, and the same one for a shared link",
     !!can&&can===og,{can,og});
  ok("...on the host robots.txt sends a crawler to",
     !!site&&!!can&&can.startsWith(site),{can,site});
}

G("every species the form offers is known to every map that must know it");
/* The rat has been in the form and in the code all along - prior assembly,
 * UniProt organism id, the workbook's species column, the In-Silico PCR
 * organism - and nothing checked that the list in the form and those maps
 * agree. A species added to the dropdown and missing from one of them fails
 * late and quietly: the workbook's species column goes blank, or UniProt is
 * asked for organism "undefined" and the domain weighting disappears without
 * a word. That is the same failure as a form answer nothing reads, one layer
 * down.
 * The option pattern also pins the label to the value - "Rattus norvegicus —
 * rn7" - so a row that offers one assembly and names another cannot pass. */
{
  const html=readFileSync("index.html","utf8");
  /* Every ROW of every species select, not every species: the first cut of
     this check collected the species that appear in a well-formed row, so
     breaking ONE row out of the eight selects left the species in the list
     through the other seven and the check passed. Proven by mutating a single
     row's label to name rn6. Now a select is identified by carrying hg38, and
     then every option inside it has to match. */
  const selects=[...html.matchAll(/<select[^>]*>([\s\S]*?)<\/select>/g)]
                  .map(m=>m[1]).filter(b=>/value="hg38"/.test(b));
  ok("the form has the species selects this check expects",selects.length>=4,selects.length);
  const ROW=/^<option value="([a-z]+\d+)">[A-Z][a-z]+ [a-z]+ \u2014 \1<\/option>$/;
  const malformed=[], offeredSet=new Set();
  for(const b of selects)
    for(const line of b.split("\n").map(x=>x.trim()).filter(x=>x.startsWith("<option"))){
      const m=line.match(ROW);
      if(!m) malformed.push(line.slice(0,70)); else offeredSet.add(m[1]);
    }
  ok("every species row names the assembly it carries",malformed.length===0,malformed.join(" ;; "));
  /* ...and the same species in all of them. A row missing from one select
     only is a tab that quietly cannot do that species while the rest of the
     site can - which reads to the user as the species being unsupported
     there, with nothing saying why. */
  const sets=selects.map(b=>[...b.matchAll(/value="([a-z]+[0-9]+)"/g)].map(m=>m[1]).sort().join(","));
  /* Empty sets are a failure, not agreement. The first version of this line
     reached the file with a doubled backslash - \\d instead of \d - so the
     pattern matched nothing, every set was the empty string, they all agreed,
     and the assertion passed on a form with a row deliberately deleted. A
     character class with no backslash cannot be mangled that way, and the
     non-empty test makes a vacuous pass impossible whatever the pattern. */
  ok("...and every species select offers the same species",
     sets.length>0&&sets.every(x=>x.length>0)&&new Set(sets).size===1,
     [...new Set(sets)]);
  const offered=[...offeredSet].sort();
  ok("...and the form offers the species this check expects",offered.length>=3,offered);
  const mapOf=(file,decl)=>{
    const src=readFileSync(file,"utf8");
    const m=src.match(new RegExp(decl+"\\s*=\\s*\\{([^}]*)\\}"));
    return m?[...m[1].matchAll(/([a-z]+\d+)\s*:/g)].map(x=>x[1]):[];
  };
  const maps={
    "the prior assembly (js/bio/model.js PRIOR_ASM)":mapOf("js/bio/model.js","PRIOR_ASM"),
    "the UniProt organism (js/data/uniprot.js ORGID)":mapOf("js/data/uniprot.js","ORGID"),
    "the workbook species column (js/io/export.js SPECIES)":mapOf("js/io/export.js","SPECIES"),
    "the In-Silico PCR organism (js/tabs/qpcr.js PCR_ORG)":mapOf("js/tabs/qpcr.js","PCR_ORG")};
  const missing=[];
  for(const [what,keys] of Object.entries(maps)){
    if(!keys.length) missing.push("could not read "+what);
    for(const sp of offered) if(keys.length&&!keys.includes(sp))
      missing.push(sp+" is missing from "+what);
  }
  ok("...and every species offered is in every map a design needs",
     missing.length===0,missing.join(" ;; "));
  /* The one map that is deliberately human-only, asserted as deliberate: a
     frequency-filtered dbSNP track exists for hg38 and not for the others,
     and the page says so instead of reporting a check it never ran. */
  const v=readFileSync("js/data/variants.js","utf8");
  ok("...while the variant track is human-only on purpose, and says so",
     /SNP_TRACK=\{hg38:/.test(v)&&/not checked for this species/i.test(v));
}

G("findings from the 23 November outside review");
/* Five of them are one line each in the code and none could be seen from
   inside: a default that was never the reader's choice, a name that shadowed
   a function, a map with one branch too few, a parser that accepted a
   prefix, and a format advertised in the file picker that nothing could
   read. Each is pinned here as a rule. */
{
  const {dimerRisk}=await import("../js/bio/primers.js");
  /* THE CONCENTRATION. Every individual Tm on those tabs already used the
     chosen value; the PAIR check took the default, so a pair screened at
     250 nM passed a threshold it exceeds at 1000 nM - the concentration the
     reader had selected and that the page displayed beside the result. The
     rule is not a number: it is that the answer MOVES with the argument. */
  const F="ATACATGAATCCTGGAACTGCCGTG", R="TCATCACGGCAGTTCCAACTTCTCA";
  const lo=dimerRisk(F,R,250), hi=dimerRisk(F,R,1000);
  ok("a duplex is hotter at a higher primer concentration",
     hi.tm>lo.tm,{lo:lo.tm,hi:hi.tm});
  ok("...and this pair crosses the threshold between the two",
     !lo.hot&&hi.hot,{lo,hi});
  /* ...and every caller passes it. A grep, because the callers live in three
     tabs and the next one added would otherwise inherit the default in
     silence. */
  for(const f of ["js/tabs/primers.js","js/tabs/qpcr.js","js/tabs/excision.js"]){
    const src=readFileSync(f,"utf8");
    /* Not /dimerRisk\([^)]*\)/ - that stops at the ")" inside
       primerNmNow() and reports a correct call as missing its argument.
       The window to the end of the statement is what has to carry it. */
    const calls=[...src.matchAll(/dimerRisk\(/g)]
      .map(m=>src.slice(m.index,m.index+140).split(/[;\n]/)[0]);
    /* The third argument is the PCR conditions. It used to be only the primer
       concentration, passed as `nM` or `primerNmNow()`; it is now the full
       conditions object (primer nM plus Na+/Mg2+/dNTP), passed as `cond` or
       `primerCond()`, so the dimer Tm is read at the same ions as the primer
       Tm. Either shape is a concentration carried, not omitted - which is what
       this guard exists to enforce. */
    const carries=/,\s*(nM|cond|primerNmNow\(\)|primerCond\(\))/;
    ok(`${f} passes a concentration to every dimerRisk call`,
       calls.length>0&&calls.every(c=>carries.test(c)),
       calls.filter(c=>!carries.test(c)));
  }
  /* THE SHADOWED NAME. The two error paths of verifyPrimers called F(), and
     F was a primer sequence for the whole function, so each threw instead of
     reporting. The rule: no local in that file may be named like the
     imported translation function. */
  {
    const src=readFileSync("js/tabs/qpcr.js","utf8");
    ok("nothing in the qPCR tab rebinds the translation function's name",
       !/\b(?:const|let|var)\s*\{[^}]*\bseq:\s*F\b/.test(src)
       &&!/\b(?:const|let|var)\s+F\s*=/.test(src),
       (src.match(/\b(?:const|let|var)[^\n]*\bF\b[^\n]*=/g)||[]).slice(0,3));
  }
  /* THE POLYMERASE. The control offers q5 and phusion; the exporter mapped
     everything that was not q5 to Taq, so a Phusion run was recorded as Taq
     in the one artefact that outlives the session. */
  {
    const {sangerOps}=await import("../js/io/export.js");
    const nameOf=(pol,fr)=>{
      const row=sangerOps({pol,cut:1,amp:500,fs:1,re:2,tm:60},fr)
                 .find(r=>/Polym/i.test(r[0]));
      return row&&row[1];
    };
    const opts=[...readFileSync("index.html","utf8")
      .matchAll(/<option value="(q5|phusion|gotaq|taq)"/g)].map(m=>m[1]);
    ok("the polymerase control offers more than one value",opts.length>=2,opts);
    for(const o of opts)
      ok(`...and the export names ${o} as itself`,
         new RegExp(o==="q5"?"Q5":o,"i").test(String(nameOf(o,false))),
         {offered:o,exported:nameOf(o,false)});
    ok("...with no two of them exported under the same name",
       new Set(opts.map(o=>nameOf(o,false))).size===opts.length,
       opts.map(o=>[o,nameOf(o,false)]));
  }
  /* THE DELIMITER. .csv is advertised in the file picker; the parsers split
     on tabs only, so a comma file loaded, announced itself, and yielded no
     rows. Sniffed from the header, because position cells carry commas. */
  {
    const {sniffDelim,cellsOf,guideRows}=await import("../js/bio/crispor-rows.js");
    ok("a header with tabs is read as tab-delimited",sniffDelim("a\tb\tc")==="\t");
    ok("...one with commas as comma-delimited",sniffDelim("a,b,c")===",");
    ok("...and a position cell's commas do not make a TSV look like a CSV",
       sniffDelim("guideId\ttargetSeq\tchr1:1,001-4,400")==="\t");
    ok("a quoted comma stays inside its cell",
       cellsOf('a,"b,c",d',",").join("|")==="a|b,c|d",cellsOf('a,"b,c",d',","));
    ok("...and a doubled quote is one quote",
       cellsOf('a,"b""c"',",")[1]==='b"c',cellsOf('a,"b""c"',","));
    /* Two columns, which is the smallest table this parser ever sees and the
       one shape the sniff could not see: it wanted two commas in the header
       and a two-column header has one. */
    const two=(sp,sc)=>`guideId,targetSeq\n${sc},${sp}AGG\n`;
    ok("a two-column CSV header is read as comma-delimited",
       sniffDelim("guideId,targetSeq")===",");
    ok("...and its row arrives, as the same table in TSV does",
       (()=>{const sp="GACCGGAACGATCTCGCGTA";
         const c=guideRows(two(sp,"1"),"wt"), t=guideRows(two(sp,"1").replace(/,/g,"\t"),"wt");
         return !!c&&!!t&&c.size===t.size&&c.size===1;})());
    /* A newline inside a quoted field. RFC 4180 section 2 allows it, and
       splitting on newlines before reading quotes ended the record early:
       the identifier survived and the columns after it came back empty. */
    const {recordsOf}=await import("../js/bio/crispor-rows.js");
    ok("a quoted newline does not end the record",
       recordsOf('a,"b\nc",d\nsecond,row,here',",").length===2,
       recordsOf('a,"b\nc",d\nsecond,row,here',","));
    ok("...while an unquoted newline still does",
       recordsOf("a,b\nc,d",",").length===2);
    ok("...and a tab file is split the way it always was",
       recordsOf("a\tb\nc\td","\t").length===2);
    ok("a score after a quoted newline still arrives",
       (()=>{const sp="GACCGGAACGATCTCGCGTA";
         const m=guideRows(`guideId,targetSeq,mitSpecScore\n1,${sp}AGG,57\n`,"wt");
         const q=guideRows(`guideId,annotation,targetSeq,mitSpecScore\n1,"two\nlines",${sp}AGG,57\n`,"wt");
         const a=m&&[...m.values()][0], b=q&&[...q.values()][0];
         return !!a&&!!b&&String(a.mit)===String(b.mit);})());
    /* The same table, both ways round, read by the real parser. */
    const rows=sp=>`guideId,targetSeq,mitSpecScore,cfdSpecScore\n1,${sp}AGG,77,81\n`;
    const sp="GACCGGAACGATCTCGCGTA";
    const csv=guideRows(rows(sp),"wt"), tsv=guideRows(rows(sp).replace(/,/g,"\t"),"wt");
    ok("the advertised CSV format produces the same rows as the TSV",
       !!csv&&!!tsv&&csv.size===tsv.size&&csv.size>0,{csv:csv&&csv.size,tsv:tsv&&tsv.size});
  }
}

G("the second half of the 23 November review");
/* Four more, all of the same family: a result that no longer matches the
   choice beside it. The ordering block ignored which pair was ticked, the
   Cas12a reading ignored which of two readings had a valid PAM, the exonic
   floor was global while each control showed its own, and the qPCR ticks
   lived only in the DOM. */
{
  /* THE ORDERING BLOCK. picked[0], whatever was ticked - so a pair the
     reader had unticked, including one marked as giving several bands,
     still appeared under TO ORDER while the per-tab export left it out. */
  {
    const {leadIdx}=await import("../js/io/export.js");
    /* Behaviour, not location. The first version of this block searched
       js/io/project.js for the helper's source, and a refactor that moved it
       into js/io/export.js - where all three callers could share it - made a
       correct change fail. What matters is the rule. */
    ok("no selection recorded means the first pair",leadIdx({})===0);
    ok("...a selection means ITS first pair",leadIdx({chosen:[2,1]})===2);
    ok("...and an empty selection recommends nothing",leadIdx({chosen:[]})===-1);
    /* ...and nothing names the recommendation by position any more. It was
       i===0 in three places - the per-tab Sanger export and both project
       tables - so an unticked pair, including one marked as giving several
       bands, was still labelled the recommendation. */
    for(const f of ["js/io/export.js","js/io/project.js"]){
      const src=readFileSync(f,"utf8");
      ok(`${f} does not call index 0 the recommendation`,
         !/i===0\?"reco"/.test(src),
         (src.match(/i===[^?]*\?"reco"/g)||[]));
    }
    const proj=readFileSync("js/io/project.js","utf8");
    ok("the ordering block no longer reaches for picked[0]",
       !/pair\((?:SANGER|QPCR),\s*[PQ]\.picked\[0\]\)/.test(proj),
       (proj.match(/pair\((?:SANGER|QPCR),[^)]*\)/g)||[]).slice(0,4));
  }
  /* THE EXONIC FLOOR. One value for the site, two controls; each redrew its
     own view only, so one tab displayed 0.023 next to a ranking computed at
     the 0.1 just chosen on the other. */
  {
    const src=readFileSync("js/ui/exon-floor.js","utf8");
    ok("changing the floor syncs every control that shows it",
       /querySelectorAll\('select\[id\^="exonMin"\]'\)/.test(src),src.slice(0,0));
    ok("...and redraws every view that holds a result computed against it",
       /REDRAW/.test(src)&&/for\(const fn of \[\.\.\.REDRAW\.values\(\)\]\)/.test(src));
    /* The registry is keyed and the dispatch is snapshotted and latched.
       It was a Set of closures, added to on every draw, iterated live - so
       one change event grew its own iteration and froze the page. A rule
       per guard, because any one of them alone would stop this loop and the
       next loop will not look like this one. */
    ok("...from a registry keyed by control, so a redraw replaces rather than adds",
       /const REDRAW=new Map\(\)/.test(src)&&/REDRAW\.set\(id,after\)/.test(src),
       (src.match(/const REDRAW=new \w+\(\)/)||[])[0]);
    ok("...over a snapshot, so registering during dispatch cannot extend it",
       /\[\.\.\.REDRAW\.values\(\)\]/.test(src));
    ok("...and latched, so a redraw cannot start a second dispatch",
       /let dispatching=false/.test(src)&&/if\(dispatching\) return/.test(src));
    const ids=[...readFileSync("js/tabs/guide.js","utf8").matchAll(/exonFloorField\("(\w+)"/g)]
      .concat([...readFileSync("js/ui/render.js","utf8").matchAll(/exonFloorField\("(\w+)"/g)])
      .map(m=>m[1]);
    ok("...and every control's id is one that selector reaches",
       ids.length>=2&&ids.every(i=>i.startsWith("exonMin")),ids);
  }
  /* THE qPCR TICKS. Rendered always-checked and stored nowhere, so a
     language switch re-ticked what the reader had excluded. */
  {
    const src=readFileSync("js/tabs/qpcr.js","utf8");
    ok("a qPCR pair's tick is drawn from the recorded selection",
       /class="qpick"[^>]*\$\{\s*!Q\.chosen\|\|Q\.chosen\.indexOf\(i\)>=0/.test(src.replace(/\s+/g," ").replace(/\$\{ /g,"${")),
       (src.match(/class="qpick"[\s\S]{0,120}/)||[""])[0].slice(0,120));
    ok("...and a change writes it back to the result state",
       /S\.qpcr\.chosen=picked\(\)/.test(src));
  }
  /* THE CAS12A READING. Both readings of a full footprint locate, because
     the bare-spacer one is a substring of the same stretch; the first was
     taken, so the real spacer was never considered and the cut came out
     4 nt off. */
  {
    const src=readFileSync("js/tabs/guide.js","utf8");
    ok("a reading with a valid PAM wins over one that merely locates",
       /if\(g\.validPam\)\{/.test(src)&&/if\(!fb\) fb=/.test(src));
    ok("...and a reading that only locates is still the fallback",
       /if\(!geom&&fb\)/.test(src));
  }
}

G("a format the picker accepts is a format the page explains");
/* The file input has advertised .csv all along. Nothing could read it, and
   nothing told the reader it was there either: the hint under both drop
   zones and the failure message listed four extensions and not that one. So
   the only way to discover the format was to try it, and trying it produced
   a file that loaded and ranked nothing.
   Now that it parses, the opposite drift is possible - a format that works
   and is never offered. One rule covers both directions: what ACCEPT allows
   is what the reader is told about, in both languages. */
{
  const {ACCEPT}=await import("../js/ui/dropzone.js");
  const exts=ACCEPT.split(",").map(x=>x.trim()).filter(Boolean);
  ok("the file input accepts the formats this check expects",exts.length>=4,exts);
  const texts=[];
  for(const f of ["js/tabs/guide.js","js/ui/render.js"]){
    const src=readFileSync(f,"utf8");
    for(const m of src.matchAll(/hint:fr\?"([^"]*)":"([^"]*)"/g)) texts.push([f+" fr",m[1]],[f+" en",m[2]]);
  }
  texts.push(["dictionary fr",T.fr.f.fileFail],["dictionary en",T.en.f.fileFail]);
  /* Only the places that LIST formats. The second drop zone's hint explains
     what the off-targets file adds and names no extension at all - sweeping
     it in made this fail for a sentence that was never making the promise. */
  const listing=texts.filter(([,txt])=>/\.[a-z]{2,5}\b/.test(String(txt)));
  ok("the formats are listed in more than one place",listing.length>=3,listing.map(x=>x[0]));
  const missing=[];
  for(const [where,txt] of listing)
    for(const e of exts)
      if(!String(txt).includes(e)) missing.push(`${where} omits ${e}`);
  ok("every accepted format is named wherever the formats are listed",
     missing.length===0,missing.slice(0,6));
  /* ...and nothing is named that would not be accepted, which is the same
     promise read the other way. */
  const stray=[];
  for(const [where,txt] of listing)
    for(const m of String(txt).matchAll(/\.[a-z]{2,5}\b/g))
      if(!exts.includes(m[0])&&m[0]!==".")  stray.push(`${where} names ${m[0]}`);
  ok("...and nothing is named that the picker would refuse",
     stray.length===0,stray.slice(0,6));
}

G("no question is asked whose answer nothing reads");
/* "Système cellulaire" was a select on step 1 - primary cells or an
 * established line - written into S.cfg by js/flow.js and read by NOTHING.
 * Not a gate, not the score, not the workbook, which records the delivery and
 * the nuclease and not this. It was not untested through oversight: there was
 * nothing to test. Worse, the paragraph above that form says these answers
 * change the rules applied and not only the display, which for that field was
 * false. Asking a question and discarding the answer is worse than not asking
 * it, because it tells the reader a rule exists.
 * Found by an outside question - "have you tested all the nucleases, delivery,
 * species?" - which is the kind of coverage question no assertion was posed to
 * answer. The rule now is: every key the form writes into S.cfg is read
 * somewhere else in js/. */
{
  const flow=readFileSync("js/flow.js","utf8");
  const m=flow.match(/S\.cfg=\{([^}]*)\}/);
  ok("S.cfg is assembled in one place this check can find",!!m);
  const keys=(m?m[1]:"").split(",").map(x=>x.split(":")[0].trim()).filter(Boolean);
  ok("...carrying what the form collects",keys.length>=5,keys);
  const files=[];
  for(const d of ["js","js/bio","js/core","js/data","js/io","js/tabs","js/ui"])
    for(const f of readdirSync(d)) if(f.endsWith(".js")) files.push(d+"/"+f);
  /* flow.js counts, minus the assignment itself - writing a key is not
     reading it, and that is the whole point of this check. */
  const body=files.filter(f=>f!=="js/flow.js")
                  .map(f=>readFileSync(f,"utf8")).join("\n")
             +flow.replace(m?m[0]:"","");
  const unread=keys.filter(k=>!new RegExp("cfg\\."+k+"\\b").test(body));
  ok("every answer the form collects is read by something",
     unread.length===0,
     unread.length?unread.join(", ")+" - written into S.cfg and read nowhere":keys.join(", "));
}

G("the deploy puts the gate up before it puts the site up");
/* Raised by an outside review. tools/deploy.mjs uploaded all 78 files and
 * THEN the .htaccess that was supposed to be covering them, over a domain
 * that already resolves - so on a first deploy the whole site was public for
 * the length of the upload. The file's own docblock says "the first file
 * written into www/ is live to the whole internet" and the code did it
 * anyway, which is why the order is asserted here rather than described
 * there. plan() is pure and exported for exactly this. */
{
  const {plan,ROOT,OVH_PLACEHOLDERS,FILE_MODE}=await import("./deploy.mjs");
  const files=["index.html","js/app.js","data/forecast-theta.json"];
  const dirs=["data","js"];
  const g={htaccess:"/tmp/g/htaccess",htpasswd:"/tmp/g/htpasswd"};
  const first=L=>L.findIndex(l=>/\.htaccess$/.test(l));
  const firstPut=L=>L.findIndex(l=>/^put /.test(l)&&!/\.ht(access|passwd)$/.test(l));

  /* OVH leaves a placeholder at www/index.html on a new hosting, and it is a
     SYMLINK owned by ovh pointing at its "Site en construction" page, not a
     file. put follows the link and fails on the far side, so the first real
     deploy died on the first real file with
       dest open "/homez.1019/crisprc/www/index.html": No such file or directory
     after the gate had already gone up. Measured on the live host. The plan
     removes a placeholder immediately before writing over it. */
  for(const go of [false,true]){
    const L=plan({files,dirs,go,lock:false,...g});
    for(const f of OVH_PLACEHOLDERS){
      const rm=L.indexOf(`-rm ${ROOT}/${f}`), put=L.indexOf(`put ${f} ${ROOT}/${f}`);
      ok(`${go?"--go":"gated"}: the ${f} placeholder is removed before it is written over`,
         rm>=0&&put>=0&&rm<put,{rm,put});
      ok(`${go?"--go":"gated"}: ...immediately before, with nothing in between`,
         put-rm===1,L.slice(Math.max(0,rm),put+1));
      ok(`${go?"--go":"gated"}: ...and it passes when there is nothing there`,
         L[rm].startsWith("-rm "),L[rm]);
    }
    /* THE MODE. sftp's put carries the LOCAL file's mode to the server, and
       this repository is read through a Windows mount that presents every
       file as 0700. A deploy that otherwise succeeded completely therefore
       left all 81 files owner-only, Apache could not read them, and the site
       answered 403 - not 401, which is what made it legible: the gate worked,
       the files behind it were unreadable. Asserted over EVERY put, the
       gate's own two included, because a umask change on whatever machine
       runs the deploy must not be able to take the site down again. */
    const puts=L.map((l,i)=>[l,i]).filter(([l])=>/^put /.test(l));
    ok(`${go?"--go":"gated"}: every uploaded file has its mode set, the gate's own included`,
       puts.length>0&&puts.every(([l,i])=>{
         const dest=l.replace(/^put \S+ /,"");
         return L[i+1]===`chmod ${FILE_MODE} ${dest}`;
       }),
       puts.filter(([l,i])=>!/^chmod /.test(L[i+1]||"")).map(([l])=>l));
    ok(`${go?"--go":"gated"}: ...to a mode a web server can actually read`,
       /^6[0-7][0-7]$/.test(FILE_MODE)&&FILE_MODE[1]>="4",FILE_MODE);
    ok(`${go?"--go":"gated"}: ...and no chmod is left pointing at a path nothing was written to`,
       L.filter(l=>/^chmod /.test(l)).every((c,n)=>{
         const dest=c.replace(/^chmod \S+ /,"");
         return L.some(l=>/^put /.test(l)&&l.endsWith(" "+dest));
       }),L.filter(l=>/^chmod /.test(l)).slice(0,3));

    /* Targeted on purpose: a delete-then-write for every path would turn one
       interrupted transfer into a hole in a live site. */
    const rms=L.filter(l=>/^-rm /.test(l)&&!/\.ht(access|passwd)$/.test(l));
    ok(`${go?"--go":"gated"}: no file outside the placeholder list is deleted before being written`,
       rms.length===OVH_PLACEHOLDERS.length
       &&rms.every(l=>OVH_PLACEHOLDERS.some(f=>l===`-rm ${ROOT}/${f}`)),rms);
    ok(`${go?"--go":"gated"}: every placeholder is a file this deploy actually ships`,
       OVH_PLACEHOLDERS.every(f=>files.indexOf(f)>=0),
       {placeholders:OVH_PLACEHOLDERS,files});
  }
  {
    const L=plan({files,dirs,go:false,lock:false,...g});
    ok("gating: nothing of the site is written before the gate is",
       first(L)<firstPut(L)&&first(L)>=0&&firstPut(L)>=0,L.slice(0,4));
    ok("...and the password file lands before the .htaccess that names it",
       L.findIndex(l=>/\.htpasswd$/.test(l))<first(L),L.slice(0,3));
    ok("...and every shipped file is still in the batch",
       files.every(f=>L.includes(`put ${f} ${ROOT}/${f}`)),L.length);
    ok("...with its directory made first",
       L.indexOf(`-mkdir ${ROOT}/js`)<L.indexOf(`put js/app.js ${ROOT}/js/app.js`));
  }
  {
    const L=plan({files,dirs,go:true,lock:false,...g});
    const site=l=>/^put /.test(l)&&!/\.ht(access|passwd)$/.test(l);
    /* Keyed on the GATE's own removal, not on "the first -rm in the batch".
       It used to be the latter, which read the same while the gate was the
       only thing ever deleted - and silently stopped testing anything the day
       a placeholder removal was added ahead of the uploads. What this
       assertion means is that .htpasswd outlives every file, so that is what
       it now says. */
    ok("going public: the files are all in place before the gate comes down",
       L.filter(site).length===files.length
       &&L.findIndex(l=>/^-rm .*\.htpasswd$/.test(l))>L.map(site).lastIndexOf(true),
       L.slice(-3));
    /* The gate is now REPLACED rather than deleted, because the same file
       carries the cache rules and a public site without an .htaccess gets no
       Cache-Control at all. The ordering rule is untouched: the password file
       goes first, so the instant between the two is a 500 and not a readable
       hash at a known path. */
    ok("...and the password file goes before the gate comes down, not after",
       L.indexOf(`-rm ${ROOT}/.htpasswd`)
         <L.findIndex(l=>/^put .*\.htaccess$/.test(l)),L.slice(-2));
    ok("...and the site is never left with no .htaccess at all",
       !L.includes(`-rm ${ROOT}/.htaccess`)
       &&L.some(l=>/^put .*\.htaccess$/.test(l)),L.filter(l=>/\.ht/.test(l)));
    ok("...and no password file is uploaded on the run that takes the gate down",
       !L.some(l=>/^put .*\.htpasswd$/.test(l)),L.filter(l=>/\.ht/.test(l)));
  }
  /* WHAT the two bodies carry. The gate was the only thing this file ever
     wrote, so a public deploy sent no Cache-Control at all and left browsers
     to heuristic caching - the mixed-build case: 48 ES modules, each cached
     under its own URL, one revalidated and another served stale, and the
     build stamp on the page then describes only part of the code that
     produced a result. */
  {
    const {htaccessBody,ROOT:ROOT_D}=await import("./deploy.mjs");
    const {HASHED}=await import("./shipping.mjs");
    const pub=htaccessBody(null), gate=htaccessBody("someone");
    const auth=/AuthType Basic|Require valid-user/;
    /* The gate names a password FILE, and Apache resolves that against the
       filesystem - not against the SFTP session the deploy ran in. So it has
       to be absolute, and it has to be the real home directory on the host.
       This script carried /home/crisprc/www from the day it was written, a
       guess that was never run: the console reports /homez.1019/crisprc, and
       every put would have failed with "No such file". A relative path here
       would fail differently and worse - Apache would read AuthUserFile
       against its own working directory, the gate would 500, and an
       unfinished site would sit behind a broken lock rather than a locked
       one. */
    const aufu=(gate.match(/^AuthUserFile (.+)$/m)||[])[1]||"";
    ok("the gate names the password file by an absolute path",
       aufu.startsWith("/"),aufu);
    ok("...under the deploy root itself",aufu===ROOT_D+"/.htpasswd",{aufu,root:ROOT_D});
    /* What this cannot check, said out loud: a path that is WRONG but
       consistent is invisible here. Every assertion in this block derives
       from ROOT, so putting /home/crisprc back passes - proven by mutation.
       Nothing on this machine knows the host's directory layout. Two things
       answer it instead: an sftp `put` to a path that does not exist aborts
       the batch rather than continuing, and tools/verify-live.mjs asks the
       host whether the files are actually there afterwards. */
    ok("the public .htaccess asks for no password",!auth.test(pub),pub.slice(0,60));
    ok("...and the gated one does",auth.test(gate));
    for(const [who,body] of [["public",pub],["gated",gate]])
      ok(`the ${who} .htaccess makes the browser revalidate`,
         /Cache-Control "no-cache, must-revalidate"/.test(body),body.slice(0,160));
    /* The set that must revalidate is not a list typed here: it is the set
       the build stamp covers, read from tools/shipping.mjs. If a new kind of
       file starts changing results, it enters the stamp and this rule at the
       same moment, instead of being remembered in one place and forgotten in
       the other. */
    /* Read by walking back from the directive to the pattern above it,
       rather than with one regex over escaped Apache syntax: the escaping is
       where the first attempt at this assertion went wrong, and an assertion
       that fails for its own reasons teaches nothing. */
    const extsOf=(body,directive)=>{
      const rows=body.split("\n");
      const i=rows.findIndex(l=>l.includes(directive));
      if(i<1) return [];
      const fm=rows.slice(0,i).reverse().find(l=>/<FilesMatch/.test(l))||"";
      return ((fm.match(/\(([^)]+)\)/)||[,""])[1]).split("|").filter(Boolean).sort();
    };
    const exts=extsOf(pub,"no-cache, must-revalidate");
    ok("...and what it revalidates is exactly what the build stamp covers",
       exts.length>0&&exts.join(",")===[...HASHED].sort().join(","),
       [exts,[...HASHED].sort()]);
    /* A year of immutable caching is right for a file whose content cannot
       change without its name changing, and wrong for everything else. */
    const imm=extsOf(pub,"max-age=31536000, immutable");
    ok("...and the only thing cached for a year is the fonts",
       imm.join(",")==="woff2",imm);
    ok("...with the preview held to the same cache rules as the public site",
       gate.includes(pub.split("# If mod_headers")[0].trim()),gate.slice(0,120));
  }
  {
    const L=plan({files,dirs,go:false,lock:true,...g});
    /* Stated as "nothing but the gate is touched" rather than "the batch is
       two lines long", which is what it used to say. The count was a proxy
       for the rule and stopped being true the day each put gained a chmod,
       failing on a change that did not weaken --lock at all. */
    ok("--lock writes the gate and nothing else",
       L.length>0&&L.every(l=>/\.ht(access|passwd)$/.test(l))
       &&!L.some(l=>/^-mkdir /.test(l)||files.some(f=>l.endsWith(" "+ROOT+"/"+f))),L);
    ok("...both gate files, each written and each made readable",
       L.filter(l=>/^put /.test(l)).length===2
       &&L.filter(l=>new RegExp("^chmod "+FILE_MODE+" ").test(l)).length===2,L);
  }
  /* And the authentication, which could never have worked. sftp -b appends
     -obatchmode yes at the position -b sits in, BatchMode=yes turns off every
     password prompt including SSH_ASKPASS, and the FIRST -o wins. Measured on
     OpenSSH 9.6p1 with a stub ssh:
       sftp -S <echo> -b f -o BatchMode=no u@h -> -obatchmode yes -o BatchMode=no
       sftp -S <echo> -o BatchMode=no -b f u@h -> -o BatchMode=no -obatchmode yes
     So the override has to be argued BEFORE -b, and the assertion is about
     that order rather than about the flag being present somewhere. */
  const dep=readFileSync("tools/deploy.mjs","utf8");
  const argv=(dep.match(/spawnSync\("sftp",\s*\[([\s\S]*?)\]/)||["",""])[1];
  ok("the sftp call argues BatchMode=no",/"BatchMode=no"/.test(argv),argv);
  ok("...before -b, because the first -o is the one that wins",
     argv.indexOf('"BatchMode=no"')<argv.indexOf('"-b"'),argv);
  ok("...and keeps -b, which is what stops the upload at the first failure",
     /"-b"/.test(argv),argv);
  /* Importing the deploy must not deploy. */
  ok("the deploy only runs when it is run",
     /import\.meta\.url === pathToFileURL\(process\.argv\[1\]\)\.href/.test(dep),"");
}

G("a file read that has been superseded does not get to land");
/* Found by an outside review. loadCrisporFile awaited the file and then wrote
 * what it read into S, with nothing between the two moments to say the slot
 * had moved on. Three outcomes, all silent: two drops in a row commit
 * whichever read finished last - a large file followed by a small one commits
 * the one the reader replaced; pressing the slot's remove control is undone a
 * moment later; and a file read against one exon lands against another.
 * The mechanism is asserted here; tools/e2e-crispor.mjs drives the race in a
 * real browser, which is the only place the ordering is real. */
{
  const {S,ioEpoch,ioInvalidate}=await import("../js/core/state.js");
  const before={guides:ioEpoch("guides"),offt:ioEpoch("offt")};
  ioInvalidate("guides");
  ok("invalidating one slot moves that slot",ioEpoch("guides")===before.guides+1);
  ok("...and leaves the other alone, because loading both is the normal path",
     ioEpoch("offt")===before.offt,{offt:ioEpoch("offt"),was:before.offt});
  const mid={guides:ioEpoch("guides"),offt:ioEpoch("offt")};
  ioInvalidate();
  ok("...while invalidating nothing in particular moves both, which is what a"
     +" change of gene or exon means",
     ioEpoch("guides")===mid.guides+1&&ioEpoch("offt")===mid.offt+1,
     {guides:ioEpoch("guides"),offt:ioEpoch("offt")});
  ok("the counters live in S, so the reset paths can reach them",
     !!S.ioEpoch&&typeof S.ioEpoch.guides==="number"&&typeof S.ioEpoch.offt==="number",
     S.ioEpoch);
  /* The shape, stated rather than the instance: a loader that awaits a file
     must take its epoch before the await and refuse to write if it moved.
     Checked on the source because the defect is an ORDER of statements. */
  const io=readFileSync("js/io/crispor.js","utf8");
  for(const [fn,slot] of [["loadCrisporFile","guides"],["loadOfftargetFile","offt"]]){
    const body=(io.split("export async function "+fn)[1]||"").split("\nexport ")[0];
    ok(`${fn} takes its epoch before it awaits the file`,
       body.indexOf(`const epoch=ioEpoch("${slot}")`)>=0
       &&body.indexOf(`const epoch=ioEpoch("${slot}")`)<body.indexOf("await fileToText"),"");
    ok(`...and refuses to write when it moved`,
       body.indexOf(`if(epoch!==ioEpoch("${slot}"))`)>body.indexOf("await fileToText"),"");
    /* Every write into S has to be on the far side of that check, or the
       guard is decoration. */
    const guard=body.indexOf(`if(epoch!==ioEpoch("${slot}"))`);
    const writes=[...body.matchAll(/\bS\.(fileGuides|guidesRaw|fileOfft|offt)\s*=/g)]
      .map(m=>m.index).filter(i=>i<guard);
    ok(`...before any state the read would overwrite`,writes.length===0,writes);
    /* And the invalidate that makes a second drop supersede the first rather
       than race it. */
    ok(`...and a new read supersedes the one before it`,
       body.indexOf(`ioInvalidate("${slot}")`)>=0
       &&body.indexOf(`ioInvalidate("${slot}")`)<body.indexOf(`const epoch=ioEpoch("${slot}")`),"");
  }
  /* The three callers that empty a slot must say so, or a read in flight
     refills what they just cleared. */
  const flow=readFileSync("js/flow.js","utf8"), render=readFileSync("js/ui/render.js","utf8");
  ok("both reset paths in flow.js invalidate the slots they empty",
     (flow.match(/ioInvalidate\(\)/g)||[]).length===2,
     (flow.match(/ioInvalidate\(\)/g)||[]).length);
  ok("...and the remove control invalidates the one slot it empties",
     /ioInvalidate\(kind==="guides"\?"guides":"offt"\)/.test(render),"");
}

G("every chip is a well-formed span, whatever sentence it carries");
/* Found in Chrome, on SMN1 exon 7, by looking at the one chip this whole
 * feature exists to draw. It rendered as data-tip="UCSC: " and nothing more,
 * because the English sentence quotes UCSC with straight double quotes - and
 * a double quote inside data-tip="..." CLOSES the attribute. The remainder of
 * the sentence was then parsed as fifty junk attributes on the span
 * (this="" guide="" sequence="" ...), and the text the reader needed was the
 * part that got eaten.
 * js/core/dom.js has had esc() all along, and js/ui/render.js and
 * js/tabs/guide.js already used it; js/data/variants.js never did. So this is
 * not only the new chip: the English variant tooltips say "clean" and "not
 * looked at" in straight quotes too, and were breaking the same way.
 * The assertion is the shape, not the sentence: whatever a chip says, the tag
 * that carries it has exactly three attributes. A test that looked for a
 * phrase would have passed on the broken markup, because the phrase was still
 * in the file - it just never reached the DOM. */
{
  const {chips}=await import("../js/data/variants.js");
  const rep={name:"AluSx1",cls:"SINE"};
  const states=[
    {snpFailed:true,repFailed:true},
    {},
    {snpPam:[{id:"rs1"}],snpSpacer:[],rep:null},
    {snpPam:[],snpSpacer:[{id:"rs2",off:3,seed:true}],rep:null},
    {snpPam:[],snpSpacer:[],rep,repDispersed:true},
    {snpPam:[],snpSpacer:[],rep:{name:"(CA)n",cls:"Simple_repeat"}},
    {snpPam:[],snpSpacer:[],rep:null,trkOk:true,trkFailed:true},
    {snpPam:[],snpSpacer:[],rep:null,trkOk:true,trkFound:false},
    {snpPam:[],snpSpacer:[],rep:null,trkOk:true,trkFound:true,trkDisagrees:true},
    {snpPam:[],snpSpacer:[],rep:null,trkOk:true,trkFound:true,trkScored:false,
     trkWhy:'This guide sequence is not unique in the genome. The specificity scores were not determined.'}
  ];
  const tags=[], bad=[];
  for(const st of states) for(const fr of [true,false]){
    const html=chips(st,fr);
    for(const tag of html.match(/<span[^>]*>/g)||[]){
      tags.push(tag);
      if(!/^<span class="chip [a-z0-9 -]+" data-tip="[^"]*" tabindex="0">$/.test(tag)) bad.push(tag);
    }
  }
  ok("the sweep drew chips from every state, in both languages",tags.length>=20,tags.length);
  ok("...and each one is a span with exactly class, data-tip and tabindex",
     bad.length===0,bad.slice(0,2));
  /* The other half: escaping must not eat the sentence. A quote survives as
     an entity, and the words around it survive with it. */
  {
    const why='This guide sequence is not unique in the genome. The specificity scores were not determined.';
    const en=chips({snpPam:[],snpSpacer:[],rep:null,trkOk:true,trkFound:true,
                    trkScored:false,trkWhy:why},false);
    const tip=(en.match(/data-tip="([^"]*)"/)||[])[1]||"";
    ok("the English refusal still carries UCSC's whole sentence",
       tip.includes(why)&&/step 4/.test(tip),tip.slice(0,80));
    ok("...with its quotation marks escaped rather than dropped",
       /&quot;/.test(tip),tip.slice(0,60));
    const fr=chips({snpPam:[],snpSpacer:[],rep:null,trkOk:true,trkFound:true,
                    trkScored:false,trkWhy:why},true);
    ok("...and the French one too",
       ((fr.match(/data-tip="([^"]*)"/)||[])[1]||"").includes(why),"");
  }
  /* And the rule that stops it coming back anywhere in this file: every
     data-tip in it is built through esc(). */
  {
    const src=readFileSync("js/data/variants.js","utf8");
    const raw=(src.match(/data-tip="\$\{(?!esc\()/g)||[]).length;
    ok("every tooltip in variants.js is escaped at the point it is built",
       raw===0&&/import \{esc\} from "\.\.\/core\/dom\.js"/.test(src),raw);
  }
}

G("UCSC's CRISPR track: its geometry is checked against ours, not assumed");
/* Triage before CRISPOR, not instead of it. UCSC scanned every -NGG site in
 * hg38 once, in 2019, and stored an MIT specificity score for each. The rows
 * below are REAL ones from
 *   api.genome.ucsc.edu/getData/track?genome=hg38;track=crisprAllTargets
 *     ;chrom=chr19;start=51078000;end=51078050
 * kept verbatim, because the whole risk in this feature is reading a row that
 * belongs to a different guide: the rows carry no id - `name` is "" - so a
 * guide is matched on its coordinate, and the match is only trusted when the
 * sequence and the layout agree too. A neighbour's score presented as this
 * guide's would be indistinguishable from a real answer. */
{
  const {trackCovers,rowSpan,matchRow}=await import("../js/data/crispr-track.js");
  const {spans,annotate}=await import("../js/data/variants.js");
  const {NUCLEASES:NUCS,NUC}=await import("../js/bio/nucleases.js");
  const ROWS=[
    {chrom:"chr19",chromStart:51077986,chromEnd:51078009,name:"",score:81,strand:"-",
     thickStart:51077989,thickEnd:51078009,guideSeq:"TGATGGTCTTCACGGTGGGA",pam:"TGG",
     scoreDesc:"81",reserved:"0,200,0"},
    {chrom:"chr19",chromStart:51078032,chromEnd:51078055,name:"",score:78,strand:"+",
     thickStart:51078032,thickEnd:51078052,guideSeq:"TCCAGCTTCTGTACTTGCAC",pam:"AGG",
     scoreDesc:"78",reserved:"255,255,0"},
    {chrom:"chr19",chromStart:51078036,chromEnd:51078059,name:"",score:75,strand:"+",
     thickStart:51078036,thickEnd:51078056,guideSeq:"GCTTCTGTACTTGCACAGGT",pam:"TGG",
     scoreDesc:"75",reserved:"0,200,0"},
    {chrom:"chr19",chromStart:51078049,chromEnd:51078072,name:"",score:42,strand:"+",
     thickStart:51078049,thickEnd:51078069,guideSeq:"CACAGGTTGGTGTAGACACC",pam:"GGG",
     scoreDesc:"42",reserved:"80,80,80"}];
  /* The shape this module assumes, stated against the fixture rather than
     left in a comment: 23 bases of which 20 are the guide. */
  ok("every fixture row spans a 20mer and its 3-base PAM",
     ROWS.every(r=>r.chromEnd-r.chromStart===23&&r.thickEnd-r.thickStart===20
                 &&r.guideSeq.length===20&&r.pam.length===3),
     ROWS.map(r=>(r.chromEnd-r.chromStart)+"/"+(r.thickEnd-r.thickStart)).join(" "));
  ok("...and the fixture carries both strands, or it proves half the rule",
     ROWS.some(r=>r.strand==="+")&&ROWS.some(r=>r.strand==="-"),
     ROWS.map(r=>r.strand).join(""));
  /* THE cross-check. A guide is rebuilt from each row and handed to our own
     spans(), which derives the layout from the nuclease and knows nothing
     about UCSC. If the two disagree on either strand, one of us has the
     convention backwards - which is the error this repository has made in
     this exact place before, five times over, on the minus strand. */
  const asGuide=r=>({spacer:r.guideSeq,pam:r.pam,strand:r.strand,gStart:r.chromStart,
                     gEnd:r.chromEnd,cut:r.chromStart+17});
  for(const r of ROWS){
    const mine=spans(asGuide(r),"wt"), theirs=rowSpan(r);
    ok(`UCSC's layout and ours agree on the ${r.strand} strand at ${r.chromStart}`,
       mine.sp0===theirs.sp0&&mine.sp1===theirs.sp1
       &&mine.pam0===theirs.pam0&&mine.pam1===theirs.pam1
       &&mine.pamFirst===theirs.pamFirst,{mine,theirs});
  }
  /* And that the check can fail: a row read with the wrong strand convention
     must NOT agree, or the assertion above is passing on a coincidence. */
  {
    const r=ROWS[0], flipped=Object.assign({},r,{strand:"+"});
    const mine=spans(asGuide(flipped),"wt"), theirs=rowSpan(r);
    ok("...and disagree when the strand is read the other way round",
       !(mine.sp0===theirs.sp0&&mine.pam0===theirs.pam0),{mine,theirs});
  }
  /* Matching: the coordinate picks the row, the sequence confirms it is the
     right one. */
  {
    const g=asGuide(ROWS[2]);
    const m=matchRow(g,ROWS);
    ok("a guide finds its own row by coordinate and strand",
       m.found&&m.row.guideSeq===ROWS[2].guideSeq&&!m.disagrees,m);
    const wrong=matchRow(Object.assign({},g,{spacer:"AAAAAAAAAAAAAAAAAAAA"}),ROWS);
    ok("...and a row whose sequence is not ours is reported, not used",
       wrong.found&&wrong.disagrees===true,wrong);
    const other=matchRow(Object.assign({},g,{strand:"-"}),ROWS);
    ok("...and the same coordinate on the other strand is a different guide",
       other.found===false,other);
    /* The state the refusal will key on: UCSC's methods say non-unique guide
       sequences were skipped when the track was built, so a candidate with no
       row is the case this feature exists for. It must be distinguishable
       from every other state, including from a row that disagrees. */
    const absent=matchRow(Object.assign({},g,{gStart:g.gStart+1}),ROWS);
    ok("...and a guide the track does not list is 'not found', not 'clean'",
       absent.found===false&&absent.row===null&&absent.disagrees===false,absent);
  }
  /* The nuclease gate, as a rule over the catalogue rather than a list of
     names: the track is -NGG only, so a nuclease added later is excluded
     until somebody looks at it. */
  {
    const keys=Object.keys(NUCS);
    ok("the track scan found the nuclease catalogue",keys.length>=7,keys.length);
    const covered=keys.filter(k=>trackCovers(k));
    ok("exactly the NGG nucleases are covered, computed from their PAM",
       covered.length===keys.filter(k=>NUC(k).pam==="NGG").length
       &&covered.every(k=>NUC(k).pam==="NGG"),covered.join(", "));
    ok("...which is more than one, and not all of them",
       covered.length>1&&covered.length<keys.length,
       covered.length+" of "+keys.length);
  }
  /* SCORED OR NOT, which is the whole refusal - and the obvious test is wrong.
     Two real windows of hg38 chr19, both returning score 0:
       the MSR1 satellite at 51,077,700 - scoreDesc "0", genuinely scored, MIT
         specificity really is nil;
       the AluSc8 at 51,071,700 - scoreDesc carrying UCSC's sentence saying
         the sequence is not unique and the scores were not determined.
     A refusal keyed on score===0 cannot tell them apart, and would call every
     low-specificity guide "not unique". The rows below are verbatim. */
  {
    const {readScore}=await import("../js/data/crispr-track.js");
    const SCORED_ZERO={chrom:"chr19",chromStart:51077678,chromEnd:51077701,name:"",score:0,
      strand:"+",thickStart:51077678,thickEnd:51077698,reserved:"80,80,80",
      guideSeq:"TGGATTCCTGGGTCTGAGGG",pam:"AGG",scoreDesc:"0"};
    const NOT_UNIQUE={chrom:"chr19",chromStart:51071680,chromEnd:51071703,name:"",score:0,
      strand:"-",thickStart:51071683,thickEnd:51071703,reserved:"150,150,150",
      guideSeq:"GAGAATTGCTTGAACCCGGG",pam:"AGG",
      scoreDesc:"This guide sequence is not unique in the genome. The specificity scores were not determined."};
    ok("the two fixtures are the trap: both read score 0",
       SCORED_ZERO.score===0&&NOT_UNIQUE.score===0,
       [SCORED_ZERO.score,NOT_UNIQUE.score]);
    ok("...so the number cannot be what the refusal reads",
       readScore(SCORED_ZERO).scored!==readScore(NOT_UNIQUE).scored,
       [readScore(SCORED_ZERO),readScore(NOT_UNIQUE)]);
    ok("a numeric scoreDesc means UCSC scored the guide, zero included",
       readScore(SCORED_ZERO).scored===true&&readScore(SCORED_ZERO).why===null,
       readScore(SCORED_ZERO));
    ok("...and anything else means it did not",
       readScore(NOT_UNIQUE).scored===false,readScore(NOT_UNIQUE));
    ok("...carrying UCSC's own words, not our paraphrase of them",
       readScore(NOT_UNIQUE).why===NOT_UNIQUE.scoreDesc,readScore(NOT_UNIQUE).why);
    ok("a scored guide at the top of the range reads the same way",
       readScore({scoreDesc:"86"}).scored===true,readScore({scoreDesc:"86"}));
    /* The rule is "is it a number", not "does it say not unique": a reason
       UCSC adds later must still be caught as unscored rather than silently
       treated as a score. */
    ok("a reason nobody has seen before is still 'not scored'",
       readScore({scoreDesc:"Some future reason we have never met."}).scored===false,"");
    ok("...and so is a row with no scoreDesc at all",
       readScore({}).scored===false&&readScore({}).why===null,readScore({}));
    /* End to end through annotate and the cell the reader actually sees. */
    const g=asGuide(NOT_UNIQUE);
    annotate(g,{snpOk:false,snps:[],reps:[],crisprOk:true,crispr:[NOT_UNIQUE]},"wt");
    ok("a not-unique guide is marked found, agreeing, and unscored",
       g.trkFound===true&&g.trkDisagrees===false&&g.trkScored===false,
       {found:g.trkFound,dis:g.trkDisagrees,scored:g.trkScored});
    const cell=fr=>chips(Object.assign({},g,{snpSpacer:[],rep:null}),fr);
    ok("...and the cell refuses it, in both languages",
       /sequence not unique/.test(cell(false))&&/séquence non unique/.test(cell(true)),
       [cell(false).slice(0,80),cell(true).slice(0,80)]);
    ok("...quoting UCSC rather than paraphrasing, in both",
       cell(false).includes("not unique in the genome")
       &&cell(true).includes("not unique in the genome"),"");
    ok("...and says it is a pre-check and not the assessment, in both",
       /step 4/.test(cell(false))&&/étape 4/.test(cell(true)),"");
    /* And the guide UCSC DID score gets no chip, because the panel above
       already states that specificity has not been assessed. A chip here
       would be a second, quieter claim that it has. */
    const h=asGuide(SCORED_ZERO);
    annotate(h,{snpOk:false,snps:[],reps:[],crisprOk:true,crispr:[SCORED_ZERO]},"wt");
    const hCell=fr=>chips(Object.assign({},h,{snpSpacer:[],rep:null}),fr);
    ok("a guide UCSC scored raises nothing, even at score 0",
       h.trkScored===true&&!/not unique|non unique/.test(hCell(false)+hCell(true)),
       {scored:h.trkScored,cell:hCell(false)});
    /* The panel is where the claim is made once, so it has to make it. */
    {
      const i18n=readFileSync("js/core/i18n.js","utf8");
      ok("the step 3 panel says the pre-check is about uniqueness, in both",
         /pré-contrôle UCSC signale seulement, ici, les guides dont le protospacer n'est pas unique/.test(i18n)
         &&/UCSC pre-check flags only, here, the guides whose protospacer is not unique/.test(i18n),"");
      ok("...and that it covers NGG nucleases only, in both",
         /il ne couvre que les nucléases NGG/.test(i18n)
         &&/it covers NGG nucleases only/.test(i18n),"");
      ok("...and index.html carries the same French, or the first paint lies",
         readFileSync("index.html","utf8")
           .includes("il ne couvre que les nucléases NGG"),"");
    }
    /* The date the reader is shown is the track's, taken from the code. */
    {
      const {TRACK_BUILT}=await import("../js/data/crispr-track.js");
      ok("the snapshot date shown is the one the module states",
         cell(false).includes(TRACK_BUILT)&&cell(true).includes(TRACK_BUILT),TRACK_BUILT);
      ok("...and no module writes that date out a second time",
         (readFileSync("js/data/variants.js","utf8").match(/2019-\d\d-\d\d/g)||[]).length===0,"");
    }
  }

  /* annotate() must say WHICH of the states a guide is in, and must not
     quietly leave an unchecked guide looking like a checked one. */
  {
    const g=asGuide(ROWS[2]);
    annotate(g,{snpOk:false,snps:[],reps:[],crisprOk:true,crispr:ROWS},"wt");
    ok("a covered guide with a row is marked found, and agreeing",
       g.trkOk===true&&g.trkFound===true&&g.trkDisagrees===false,
       {ok:g.trkOk,found:g.trkFound,dis:g.trkDisagrees});
    const h=asGuide(ROWS[2]);
    annotate(h,{snpOk:false,snps:[],reps:[],crisprOk:false,crispr:[]},"spg");
    ok("...while an uncovered nuclease is not 'found nothing', it is 'not asked'",
       h.trkOk===false&&h.trkFound===null,{ok:h.trkOk,found:h.trkFound});
    const k=asGuide(ROWS[2]);
    annotate(k,{snpOk:false,snps:[],reps:[],crisprOk:true,crisprFailed:true,crispr:[]},"wt");
    ok("...and a request that did not come back is neither of those",
       k.trkFailed===true&&k.trkFound===null,{failed:k.trkFailed,found:k.trkFound});
    /* Two quiet states, both of which used to shout. An assembly that does
       not carry the track at all, and a window the track returns nothing for,
       are facts about COVERAGE, not about any guide - and a chip on every row
       announcing that UCSC is unavailable would be a false alarm about a
       check nobody was promised. Both are therefore folded into "does not
       apply here", exactly like a nuclease that is not NGG. */
    const src=readFileSync("js/data/variants.js","utf8");
    ok("an assembly with no such track is not reported as an outage",
       /NO_SUCH_TRACK\.has\(e\.status\)/.test(src)&&/out\.crisprOk=false; return \[\];/.test(src),"");
    ok("...and neither is a window the track returns nothing for",
       /if\(out\.crisprOk&&!out\.crisprFailed&&!crispr\.length\) out\.crisprOk=false;/.test(src),"");
    const q=asGuide(ROWS[2]);
    annotate(q,{snpOk:false,snps:[],reps:[],crisprOk:false,crispr:[]},"wt");
    const qCell=fr=>chips(Object.assign({},q,{snpSpacer:[],rep:null}),fr);
    ok("...so a guide in an uncovered window raises no pre-check chip at all",
       !/pre-check|pré-contrôle/.test(qCell(false)+qCell(true)),
       [qCell(false),qCell(true)].join(" | "));
  }
}

G("what the fix pass of 24 November left standing");
/* Two defects, both introduced by the fixes written the day before, both
   found by an outside review that was asked to read only that diff. The
   lesson is the diff, not either bug: a fix pass is new code and carries the
   defect rate of new code. */
{
  /* ---- THE SNIFF -----------------------------------------------------
     Metadata lines are not the header. The sniff took line 0, which is
     "# Genome: hg38" whenever CRISPOR writes one: a line carrying neither
     tab nor comma, so the sniff returned its tab default and recordsOf took
     the branch that splits on every newline without regard for quotes. A
     quoted field containing a line break was cut in two and the columns
     after it came back empty. The same file parsed correctly with the
     comment line removed, which is exactly how it survived the
     quoted-newline fix of the day before. */
  const {headerLine,sniffDelim,guideRows,offtargetRows}=await import("../js/bio/crispor-rows.js");
  const HDR="guideId,annotation,targetSeq,mitSpecScore";
  ok("a metadata line is not mistaken for the header",
     headerLine("# Genome: hg38\n"+HDR+"\n")===HDR,headerLine("# Genome: hg38\n"+HDR+"\n"));
  ok("...nor are several of them",
     headerLine("# Genome: hg38\n# Position: chr1:1,001-4,400\n# PAM: NGG\n"+HDR)===HDR);
  ok("...nor blank lines among them",headerLine("\n# Genome: hg38\n\n"+HDR)===HDR);
  ok("...while a file that opens on its header still reads it",headerLine(HDR)===HDR);
  ok("so the delimiter does not depend on the preamble",
     [0,1,2,3].every(n=>sniffDelim(headerLine("# Genome: hg38\n".repeat(n)+HDR))===","),
     [0,1,2,3].map(n=>sniffDelim(headerLine("# Genome: hg38\n".repeat(n)+HDR))));
  ok("...and a tab file is still read as one, preamble or not",
     [0,1,2].every(n=>sniffDelim(headerLine("# Genome: hg38\n".repeat(n)+HDR.replace(/,/g,"\t")))==="\t"));

  /* The consequence, through the real parser. Stated as agreement across a
     preamble of every length rather than as one fixture: the rule is that
     the preamble costs nothing, and a single case cannot say that. */
  const sp="GACCGGAACGATCTCGCGTA";
  const gbody=HDR+"\n1,\"two\nlines\","+sp+"AGG,57\n";
  const grows=n=>guideRows("# Genome: hg38\n".repeat(n)+gbody,"wt");
  ok("the bare file is read, so the comparison below is not vacuous",
     !!grows(0)&&grows(0).size===1,grows(0)&&grows(0).size);
  ok("a metadata preamble costs no row",
     [0,1,2,3].every(n=>{const m=grows(n);return !!m&&m.size===1;}),
     [0,1,2,3].map(n=>{const m=grows(n);return m?m.size:null;}));
  ok("...and no score behind a quoted newline",
     [0,1,2,3].every(n=>{const m=grows(n),r=m&&[...m.values()][0];return !!r&&String(r.mit)==="57";}),
     [0,1,2,3].map(n=>{const m=grows(n),r=m&&[...m.values()][0];return r?r.mit:null;}));

  /* The off-targets parser sniffs the same way at its own call site. Fixing
     only the one the review cited would have left the other standing. */
  const OH="guideSeq,mismatchCount,locusDesc,cfdOfftargetScore";
  /* The quoted newline sits in locusDesc, so what a mis-split destroys is
     the CFD column BEHIND it - the record itself survives, keyed and
     counted, carrying a null score. Counting records would have called that
     file intact: the first version of this assertion did, and passed against
     the unfixed parser. The score is the thing to measure. */
  const obody=OH+"\n"+sp+"AGG,2,\"exon:ACTB\nsecond line\",0.21\n";
  const orows=n=>offtargetRows("# Genome: hg38\n".repeat(n)+obody,"wt");
  const ocfd=n=>{const a=orows(n),e=a&&a[sp]&&a[sp].exonAll&&a[sp].exonAll[0];return e?e.cfd:null;};
  ok("the bare off-targets file keeps the score of its exonic hit",ocfd(0)===0.21,ocfd(0));
  ok("...and a preamble costs neither the record nor the score behind it",
     [0,1,2,3].every(n=>ocfd(n)===0.21),[0,1,2,3].map(ocfd));

  /* ---- THE REMOVAL ---------------------------------------------------
     Removing a file takes what it said with it. The handler cleared the rows
     and the name and left the other two per-slot families standing - the PAM
     and the genome/locus checks - so a later nuclease change judged the
     REMAINING file on the departed one's header and discarded it. Same shape
     as the shared-PAM bug of the day before: that fix made the field
     per-slot and never taught removal about it. */
  const gsrc=readFileSync("js/tabs/guide.js","utf8");
  const cut=gsrc.indexOf("const forget=kind=>{");
  const forgetSrc=gsrc.slice(cut,gsrc.indexOf("wireClear(\"revClrGuides\"",cut));
  ok("the removal handler is where this expects it",
     cut>0&&/q\.row=null/.test(forgetSrc),forgetSrc.slice(0,60));
  /* Derived from what take() WRITES, not from a list kept here: add a fourth
     per-slot family and this demands that removal learn about it too. */
  const written=[...new Set([
    ...(gsrc.match(/\bsp\.(?:name|pam|checked)(?:Guides|Offt)\b/g)||[]).map(s=>s.slice(3)),
    ...(gsrc.match(/"(?:name|pam|checked)(?:Guides|Offt)"/g)||[]).map(s=>s.slice(1,-1))])];
  ok("every per-slot family is written per slot",written.length===6,written);
  ok("...and removing a file clears every field that file wrote",
     written.every(f=>new RegExp("\\b"+f+"=null").test(forgetSrc)),
     written.filter(f=>!new RegExp("\\b"+f+"=null").test(forgetSrc)));
  ok("...and the merged view is recomputed from what is left standing",
     /q\.checked=mergeChecked\(q\)/.test(forgetSrc));
  /* The retention check must read the slots, not a shared field: that is the
     half of the earlier fix that was correct and must stay correct. */
  ok("retention still judges every slot rather than one shared field",
     /\["pamGuides","pamOfft"\]/.test(gsrc));
}

console.log(`\n${p}/${n} passed`);
process.exit(p===n?0:1);
