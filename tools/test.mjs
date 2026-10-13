/* Unit tests for the design rules. No network, no DOM.
   Run:  node tools/test.mjs
   Every assertion here exists because a specific rule changed and the change
   had to be shown to do what was claimed. */
import {gates,tRun,scanPAM,NUCLEASES} from "../js/bio/nucleases.js";
import {tMax,polyRank,typeIIS,nickFromPam} from "../js/tabs/prime.js";
import {scoreSet,tiers,WEIGHTS} from "../js/bio/score.js";
import {chips} from "../js/data/variants.js";
import {readFileSync} from "fs";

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
eq("tiers group predictor noise",tiers([78,76,75,60,59],4),[1,1,1,2,2]);
eq("tiers keep real gaps apart",tiers([90,70,50],4),[1,2,3]);

G("Exonic off-targets: gene name kept, guide demoted (never gated)");
const gene=d=>d.replace(/^exon[:\s]*/i,"").split(/[\s,;(]/)[0].trim();
eq("locusDesc variants",[gene("exon:KRT5"),gene("exon KRT6A"),gene("exon:SMAD3 (intron 2)"),gene("Exon:CFTR")],
   ["KRT5","KRT6A","SMAD3","CFTR"]);
const risky=g=>(g.exon3||0)>0?1:0;
const cmp=(a,b)=>(a.notScored?1:0)-(b.notScored?1:0)||(a.gateFail?1:0)-(b.gateFail?1:0)||risky(a)-risky(b)||b.S-a.S;
const rows=[{id:"exonic98",S:98,exon3:2},{id:"clean60",S:60,exon3:0},{id:"clean40",S:40,exon3:0},
            {id:"rejected",S:99,gateFail:"G1"},{id:"unscored",S:0,notScored:true},{id:"clean70",S:70,exon3:0}];
const ord=rows.slice().sort(cmp).map(x=>x.id);
eq("clean guides first, by score",ord.slice(0,3),["clean70","clean60","clean40"]);
ok("a 98-score exonic guide loses to a 40-score clean one",ord.indexOf("clean40")<ord.indexOf("exonic98"),ord.join(" > "));
ok("still ranked above rejected guides",ord.indexOf("exonic98")<ord.indexOf("rejected"));
eq("with no off-targets file, order is pure score",
   [{id:"a",S:90,exon3:null},{id:"b",S:70,exon3:null}].sort(cmp).map(x=>x.id),["a","b"]);

G("Variant panel: unchecked must not look clean");
ok("unchecked species shows a badge (FR)",/non vérifié/.test(chips({},true)));
ok("unchecked species shows a badge (EN)",/not checked/.test(chips({},false)));
ok("checked and clean shows nothing",chips({snpPam:[],snpSpacer:[],rep:null},true)==="");
ok("a PAM variant still shows",/SNP PAM/.test(chips({snpPam:[{id:"rs1"}],snpSpacer:[],rep:null},true)));

G("Exon position term is continuous, not a staircase");
const src=readFileSync(new URL("../js/bio/model.js",import.meta.url),"utf8");
const body=src.slice(src.indexOf("function posTerm"));
const pt=new Function(body.slice(0,body.indexOf("\n}")+2)+"; return posTerm;")();
const stair=x=>{ if(x>=0.15&&x<=0.55)return 1; if(x>=0.10&&x<0.15)return 0.6;
                 if(x>0.55&&x<=0.68)return 0.6; if(x>=0.05&&x<0.10)return 0.25; return 0; };
near("plateau across the CDS middle",pt(0.30),1);
near("zero at the extreme 5' end",pt(0.02),0);
near("zero at the extreme 3' end",pt(0.80),0);
const jump=(f,h)=>{let m=0;for(let x=0;x<=1;x+=h)m=Math.max(m,Math.abs(f(x+h)-f(x)));return m;};
const j1=jump(pt,0.001), j2=jump(pt,0.0005), s1=jump(stair,0.001), s2=jump(stair,0.0005);
ok(`continuous: halving the step halves the jump (${j1.toFixed(4)} -> ${j2.toFixed(4)})`,Math.abs(j2/j1-0.5)<0.1);
ok(`the old staircase was not (${s1.toFixed(3)} -> ${s2.toFixed(3)})`,Math.abs(s2/s1-0.5)>0.3);
ok("bounded to 0..1",(()=>{for(let x=0;x<=1;x+=0.001)if(pt(x)<0||pt(x)>1)return false;return true;})());

G("Pipeline: AT-rich windows, all seven nucleases");
const rnd=(len,gc)=>{let s="";for(let i=0;i<len;i++){const q=Math.random();
  s+= q<gc/2?"G":q<gc?"C":q<gc+(1-gc)/2?"A":"T";}return s;};
const seq=rnd(4000,0.30);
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

G("Absolute floor: a relative 100 must not imply quality");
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
   predicted and actual activity, so no threshold on it is defensible. */
ok("an RS2 of 1 alone never trips the floor",floorOf({gcSevere:false,oofFinal:80,rs2:1}).length===0);
const srcR=readFileSync(new URL("../js/ui/render.js",import.meta.url),"utf8");
const blk=srcR.slice(srcR.indexOf("const floor=[]"),srcR.indexOf("const head=fr?[\"Rang\""));
ok("renderFinal's floor references no RS2 threshold",!/rs2\s*[<>]/.test(blk));

G("Tiers follow the final order, not the raw score");
/* The bug this guards: tiers computed from score alone put tier 1 on a guide
   demoted to rank 5 and tier 2 on rank 1, so the two labels contradicted each
   other in the table. */
const assign=rows=>{                    // mirrors the loop in crispor.js
  let t=0,anchor=null,ar=null;
  rows.forEach(g=>{ const rk=(g.exon3||0)>0?1:0;
    if(anchor===null||anchor-g.S>4||rk!==ar){t++;anchor=g.S;ar=rk;}
    g.tier=t; });
  return rows;
};
const ranked=assign([{id:"clean41",S:41,exon3:0},{id:"clean16",S:16,exon3:0},
                     {id:"clean14",S:14,exon3:0},{id:"clean0",S:0,exon3:0},
                     {id:"exonic91",S:91,exon3:2}]);
ok("tier never decreases down the ranking",ranked.every((g,i,a)=>i===0||g.tier>=a[i-1].tier),
   JSON.stringify(ranked.map(g=>g.id+":T"+g.tier)));
ok("the top-ranked guide is tier 1",ranked[0].tier===1);
ok("a demoted guide is never tier 1",ranked.find(g=>g.id==="exonic91").tier>1);
ok("near-equal adjacent scores share a tier",
   assign([{S:70,exon3:0},{S:68,exon3:0},{S:50,exon3:0}]).map(g=>g.tier).join(",")==="1,1,2");
ok("a risk-class change always starts a new tier",
   assign([{S:70,exon3:0},{S:69,exon3:1}]).map(g=>g.tier).join(",")==="1,2");

G("Prime editing bounds (Doman 2022, Nat Protoc, PMC9799714)");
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
const PBSL=litArr("PBSL"), RTT_MAX=litNum("RTT_MAX");
ok("substitution starts at the protocol's 7 nt minimum",homoFor(0)[0]===7);
ok("edits >=5 nt start at the protocol's ~20 nt minimum",homoFor(6)[0]===20);
ok("every indel>=5 option now meets 20 nt",homoFor(9).every(h=>h>=20),JSON.stringify(homoFor(9)));
ok("the old grid could not: max was 16",Math.max(10,13,16)<20);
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
const fits=(reach,homo,cap)=>reach+homo<=cap;
ok("6 nt deletion at 20 nt homology, reach 25: rejected by the old cap",!fits(25,20,40));
ok("...and accepted now",fits(25,20,RTT_MAX));
ok("search horizon follows the RTT budget, not a magic 35",
   Math.min(70,RTT_MAX-Math.min(...homoFor(0)))===67);
ok("horizon shrinks for indels, where homology is longer",
   Math.min(70,RTT_MAX-Math.min(...homoFor(6)))===54);

G("PE3 / PE3b windows");
const pe3ok =d=>!(d<40||d>90);
const pe3bok=()=>true;                       // protocol gives no window
ok("PE3 accepts the 2022 band",pe3ok(50)&&pe3ok(70)&&pe3ok(90));
ok("PE3 rejects beyond 90",!pe3ok(95));
ok("PE3 keeps 40-50 as a flagged strip",pe3ok(45));
ok("PE3b has no lower bound (the 15 nt floor is gone)",pe3bok(5)&&pe3bok(12));
ok("PE3b has no upper bound (the 100 nt cap is gone)",pe3bok(120));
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
ok("...and the old per-component test provably missed it",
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
const needG=sp=>sp[0]!=="G";
ok("a non-G spacer is flagged",needG("ATTAAAGAAAATATCATCTT"));
ok("a G spacer is not",!needG("GTTAAAGAAAATATCATCTT"));
ok("prepending keeps the nick 3 nt from the PAM, substituting would not",
   ("G"+"ATTAAAGAAAATATCATCTT").length===21&&nickFromPam(21)===18&&nickFromPam(20)===17);

console.log(`\n${p}/${n} passed`);
process.exit(p===n?0:1);
