/* How much does the ranking depend on the weights nobody measured?
 *
 * The S score combines RS2, CFD and the out-of-frame score at 47/29/24. Every
 * term inside it is now verified against an external reference; the recipe
 * that mixes them is not, and never was. Those weights were chosen, not
 * fitted, so the honest question is not "are they right" - nothing available
 * can answer that - but "does the answer change if they are wrong".
 *
 * That is measurable without any new data, and this is the measurement.
 *
 * It imports scoreSet from the app rather than reimplementing it; a harness
 * with its own copy of the scoring would be measuring the harness.
 *
 * The guides are real: GSDMD exon 3 on hg38, RS2 and CFD from an actual
 * CRISPOR run, out-of-frame from this tool's own Bae implementation at the
 * cut. 33 guides that survived the gates.
 *
 * Run: node tools/sensitivity.mjs
 */
import {scoreSet, WEIGHTS} from "../js/bio/score.js";

const REAL="69,86,76;63,93,76;70,95,65;62,94,65;68,92,58;65,88,64;56,95,64;56,94,63;42,97,74;67,77,64;47,94,66;52,91,63;59,89,57;61,82,61;49,84,72;53,90,62;47,91,66;54,84,65;49,83,70;52,89,60;51,94,53;49,85,64;48,76,74;39,86,66;48,87,50;40,73,72;35,87,62;41,75,67;39,77,66;37,86,56;45,74,59;49,66,56;24,88,57";
const ROWS=REAL.split(";").map(t=>{const[rs2,cfd,oof]=t.split(",").map(Number);return{rs2,cfd,oof};});

const order=(rows,w)=>scoreSet(rows,w).scores.map((s,i)=>[s,i]).sort((a,b)=>b[0]-a[0]).map(x=>x[1]);
const sameSet=(a,b)=>a.length===b.length&&a.every(x=>b.includes(x));
const rnd=(lo,hi)=>lo+Math.random()*(hi-lo);
function spearman(a,b){
  const n=a.length, ra=[], rb=[];
  a.forEach((v,i)=>ra[v]=i); b.forEach((v,i)=>rb[v]=i);
  const m=(n-1)/2; let num=0,da=0,db=0;
  for(let i=0;i<n;i++){const x=ra[i]-m,y=rb[i]-m;num+=x*y;da+=x*x;db+=y*y;}
  return num/Math.sqrt(da*db);
}
const jitter=rel=>({rs2:WEIGHTS.rs2*rnd(1-rel,1+rel),
                    cfd:WEIGHTS.cfd*rnd(1-rel,1+rel),
                    oof:WEIGHTS.oof*rnd(1-rel,1+rel)});

const N=20000, baseOrder=order(ROWS), baseTop3=baseOrder.slice(0,3);

console.log("Does the retained SET survive a different weighting?");
console.log("  (what the user acts on: they order the kept guides, not the top one)\n");
for(const rel of [0.25,0.5,0.75]){
  let setChanged=0, oneChanged=0, rhoSum=0, worst=1;
  for(let i=0;i<N;i++){
    const o=order(ROWS,jitter(rel));
    if(!sameSet(o.slice(0,3),baseTop3)) setChanged++;
    if(o[0]!==baseOrder[0]) oneChanged++;
    const rho=spearman(baseOrder,o); rhoSum+=rho; if(rho<worst) worst=rho;
  }
  console.log(`  weights ±${(rel*100).toFixed(0).padStart(2)}%   top-3 set changed ${(100*setChanged/N).toFixed(1).padStart(5)}%`
    +`   but the #1 guide changed ${(100*oneChanged/N).toFixed(1).padStart(5)}%`
    +`   rank correlation ${(rhoSum/N).toFixed(3)} (worst ${worst.toFixed(3)})`);
}

console.log("\nWhere does order stop being reliable? (pairs, weights ±25%)");
console.log("  This is what the tier epsilon should be set from.\n");
{
  const base=scoreSet(ROWS).scores;
  const perts=Array.from({length:4000},()=>scoreSet(ROWS,jitter(0.25)).scores);
  const bins=[[0,1],[1,2],[2,4],[4,6],[6,8],[8,12],[12,20],[20,100]];
  const stat=bins.map(()=>({pairs:0,flips:0,trials:0}));
  for(let i=0;i<ROWS.length;i++) for(let j=i+1;j<ROWS.length;j++){
    const gap=Math.abs(base[i]-base[j]);
    const b=bins.findIndex(([lo,hi])=>gap>=lo&&gap<hi); if(b<0) continue;
    stat[b].pairs++;
    const sign=Math.sign(base[i]-base[j]);
    for(const p of perts){ stat[b].trials++; if(Math.sign(p[i]-p[j])!==sign) stat[b].flips++; }
  }
  console.log("  baseline gap     pairs   order flips");
  bins.forEach(([lo,hi],k)=>{
    const s=stat[k]; if(!s.pairs) return;
    console.log(`  ${(lo+"–"+hi+" pts").padEnd(15)} ${String(s.pairs).padStart(5)}   ${(100*s.flips/s.trials).toFixed(1).padStart(5)}%`);
  });
}

console.log("\nNamed alternative weightings, same guides:\n");
for(const [label,w] of Object.entries({
  "equal 1/1/1":{rs2:1,cfd:1,oof:1},
  "drop out-of-frame":{rs2:47,cfd:29,oof:0},
  "double out-of-frame":{rs2:47,cfd:29,oof:48},
  "RS2 alone":{rs2:1,cfd:0,oof:0},
  "CFD alone":{rs2:0,cfd:1,oof:0},
  "out-of-frame alone":{rs2:0,cfd:0,oof:1}})){
  const o=order(ROWS,w);
  console.log(`  ${label.padEnd(21)} top-3 ${sameSet(o.slice(0,3),baseTop3)?"same     ":"DIFFERENT"}`
    +`   #1 ${o[0]===baseOrder[0]?"same   ":"changed"}   rho ${spearman(baseOrder,o).toFixed(3)}`);
}
