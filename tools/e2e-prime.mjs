/* Does a pegRNA this tool emits actually install the edit that was asked for?
 *
 * Every other test here checks that the code says what it does. This one
 * checks the chemistry: it takes each emitted pegRNA and replays what the
 * prime editor would do with it, against the raw genome, using an oracle
 * written from the mechanism rather than from the tool's own index
 * arithmetic.
 *
 *   PBS  anneals to the 3' end of the nicked strand, so RC(PBS) must equal
 *        the UNEDITED protospacer-strand sequence ending at the nick.
 *   RTT  templates the 3' flap, so RC(RTT) must equal the INTENDED EDITED
 *        protospacer-strand sequence starting one base 3' of the nick.
 *
 * If both hold, the flap that gets synthesised is exactly the edited allele,
 * and the design is right. If the second fails, the tool would have the user
 * order an oligo that writes the wrong sequence into the genome - the one
 * class of error here that costs a synthesis order rather than a re-run.
 *
 * The locus is synthetic and the edit is chosen in GENOMIC coordinates first,
 * then converted to c. notation, so the oracle never needs the tool's own
 * CDS-to-genome map. Both gene orientations are covered, because a minus
 * strand gene runs its CDS opposite to the protospacer strand and that is
 * where the arithmetic is easiest to get wrong.
 *
 * Run:  node tools/e2e-prime.mjs        (ENGINE=chromium|firefox|webkit)
 */
import http from "http"; import fs from "fs"; import path from "path";
import {RC} from "../js/bio/seq.js";

async function loadPlaywright(){
  for(const spec of ["playwright","/opt/npm-tools/node_modules/playwright/index.js"]){
    try{ const m=await import(spec); return m.default||m; }catch(e){}
  }
  throw new Error("playwright not found");
}
const pw=await loadPlaywright();
const ENGINE=(process.env.ENGINE||"chromium").toLowerCase();
const ROOT=process.cwd();
const MIME={".html":"text/html",".js":"text/javascript",".css":"text/css"};
const srv=http.createServer((req,res)=>{
  let f=decodeURIComponent(req.url.split("?")[0]); if(f==="/")f="/index.html";
  const p=path.join(ROOT,f);
  if(!p.startsWith(ROOT)||!fs.existsSync(p)){ res.writeHead(404); return res.end(); }
  res.writeHead(200,{"content-type":MIME[path.extname(p)]||"application/octet-stream"});
  res.end(fs.readFileSync(p));
});
await new Promise(r=>srv.listen(0,r));
const PORT=srv.address().port;

let n=0,p=0;
const add=(name,c,extra="")=>{n++;console.log(`${c?"PASS":"FAIL"} [${ENGINE}] ${name}`+(c?"":"  "+JSON.stringify(extra)));if(c)p++;};

/* ---------------- fixture ---------------- */
let rng=20260214;
const rnd=()=>((rng=(rng*1103515245+12345)&0x7fffffff)/0x7fffffff);
const CHR=Array.from({length:6000},()=>"ACGT"[Math.floor(rnd()*4)]).join("");
const EX=[[1000,1200],[2000,2300],[3500,3700]];     // 0-based half-open
const CDS_START=1050, CDS_END=3650;                  // thickStart / thickEnd

/* My own CDS<->genome map, written from the exon table. Deliberately not
   imported from js/bio/model.js: an oracle that shares the mapping it is
   checking cannot catch a mapping error. */
function cdsMap(minus){
  const g=[];
  for(const [s,e] of EX){
    const a=Math.max(s,CDS_START), b=Math.min(e,CDS_END);
    for(let x=a;x<b;x++) g.push(x);
  }
  g.sort((x,y)=>x-y);
  if(minus) g.reverse();
  return g;                      // g[cdsIndex] = genomic coordinate
}
const COMP={A:"T",T:"A",G:"C",C:"G"};

function tx(minus){
  return {chrom:"chr1",chromStart:1000,chromEnd:3700,thickStart:CDS_START,thickEnd:CDS_END,
    strand:minus?"-":"+",name:"synth.1",geneName:"SYNTH",transcriptType:"protein_coding",
    blockCount:EX.length,chromStarts:EX.map(e=>e[0]-1000).join(",")+",",
    blockSizes:EX.map(e=>e[1]-e[0]).join(",")+",",tag:"MANE_Select"};
}

/* Apply an edit to the plus strand of the whole chromosome, from GENOMIC
   facts only. gPos is the genomic coordinate of the first edited base; for an
   insertion, ins is already given in plus-strand orientation. */
function editedChr(kind,gPos,payload){
  const s=CHR.split("");
  if(kind==="sub"){ s[gPos]=payload; return s.join(""); }
  if(kind==="ins"){ s.splice(payload.at,0,payload.seq); return s.join(""); }
  if(kind==="del"){ s.splice(gPos,payload); return s.join(""); }
  return CHR;
}

const browser=await pw[ENGINE].launch();
const pg=await browser.newPage();
const errs=[]; pg.on("pageerror",e=>errs.push(String(e)));

/* Unhandled rejections, collected IN the page.
   Chromium reports one as a "pageerror" too, so this overlaps there - but
   the hook above is engine behaviour and this is the event itself, which is
   what every engine fires. Firefox and WebKit cannot be installed in this
   container, so the overlap is the only thing that can be checked here, and
   that is a reason to record the event rather than to trust the hook.
   What prompted it: a TypeError in renderExons on a cleared state surfaced
   as four unrelated-looking failures (an empty fixture) and then killed the
   harness before its own error assertions could run. The cause was in the
   page the whole time; nothing was asking the page for it. */
const rejected=[];
/* Collected in NODE, not in the page. addInitScript re-runs on every
   document, so an array living on window was emptied by each navigation and
   read once, at the end: a rejection on the first page of a run that
   navigates - which several of these harnesses do, dozens of times - was
   gone before anything looked. Proven by a mutation that rejected on the
   first load only; the assertion passed while the rejection had happened. */
await pg.exposeFunction("__rejSink",s=>{rejected.push(String(s));});
await pg.addInitScript(()=>{
  addEventListener("unhandledrejection",e=>{
    const s=String((e.reason&&(e.reason.stack||e.reason.message))||e.reason).slice(0,400);
    /* If the sink is missing - exposeFunction not called, or called twice and
       thrown - the rejection must not vanish. It goes to a page-local list the
       assertion also reads, so "nothing collected" cannot be mistaken for
       "nothing happened". */
    try{ window.__rejSink(s); }
    catch(_){ (window.__rejFallback=window.__rejFallback||[]).push(s); } }); });

/* ---------------- run one case ---------------- */
async function runCase({label,minus,kind,cdsIdx,altCds,insCds,delN,pam:pamKind='NGG'}){
  const map=cdsMap(minus);
  const gPos=map[cdsIdx];                       // genomic coord of the edited base
  const refCds = minus ? COMP[CHR[gPos]] : CHR[gPos];
  let edit, expectedChr;
  if(kind==="sub"){
    edit=`c.${cdsIdx+1}${refCds}>${altCds}`;
    expectedChr=editedChr("sub",gPos, minus?COMP[altCds]:altCds);
  }else if(kind==="ins"){
    // c.N_N+1insXYZ: inserted between CDS positions N and N+1. On the plus
    // strand that splice point is after gPos for a plus gene and before it
    // for a minus gene, and the payload is reverse-complemented for a minus
    // gene because the CDS runs the other way.
    edit=`c.${cdsIdx+1}_${cdsIdx+2}ins${insCds}`;
    expectedChr=editedChr("ins",gPos,{at: minus?gPos:gPos+1, seq: minus?RC(insCds):insCds});
  }else{
    // c.N_Mdel: the CDS run is contiguous in the genome, so on the plus strand
    // it starts at the lowest of the mapped coordinates.
    const gs=[]; for(let k=0;k<delN;k++) gs.push(map[cdsIdx+k]);
    gs.sort((x,y)=>x-y);
    edit=`c.${cdsIdx+1}_${cdsIdx+delN}del`;
    expectedChr=editedChr("del",gs[0],delN);
  }

  await pg.addInitScript(({CHR,T,minus})=>{
    window.fetch=async(url)=>{
      const u=new URL(String(url)), q=u.searchParams, body={};
      if(u.pathname==="/search") body.positionMatches=[{matches:[{posName:q.get("search"),position:"chr1:1001-3700"}]}];
      else if(u.pathname==="/getData/track") body[q.get("track")]= q.get("track")==="knownGene"?[T]:[];
      else if(u.pathname==="/getData/sequence") body.dna=CHR.slice(+q.get("start"),+q.get("end"));
      return {ok:true,status:200,json:async()=>body};
    };
    void minus;
  },{CHR,T:tx(minus),minus});

  await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});
  const got=await pg.evaluate(async({edit,pamKind})=>{
    document.querySelector('[data-tab="prime"]').click();
    document.getElementById("xGene").value="SYNTH";
    document.getElementById("xEdit").value=edit;
    document.getElementById("xSys").value="pe2";
    document.getElementById("xPam").value=pamKind;
    document.getElementById("goPrime").click();
    for(let i=0;i<300&&document.getElementById("goPrime").disabled;i++)
      await new Promise(r=>setTimeout(r,20));
    await new Promise(r=>setTimeout(r,60));
    const P=window.__crisprDesign.S.prime;
    if(!P) return {msg:(document.getElementById("xOut").textContent||"").slice(0,140)};
    return {picked:P.picked.map(x=>({strand:x.strand,spacer:x.spacer,pam:x.pam,nickPlus:x.nickPlus,
      matrix:x.matrix.map(m=>({pbsL:m.pbsL,PBS:m.PBS,rttLen:m.rttLen,RTT:m.RTT,homo:m.homo,ext:m.ext}))}))};
  },{edit,pamKind});

  if(!got.picked){ add(`${label}: produced a design`,false,got.msg); return; }
  add(`${label}: produced a design`,got.picked.length>0,got.picked.length);

  // Protospacer-strand views of the unedited and intended-edited genome.
  let rows=0, bad=[];
  for(const ps of got.picked){
    const plus = ps.strand==="+";
    const X = plus ? CHR : RC(CHR);                       // unedited, protospacer strand
    const Y = plus ? expectedChr : RC(expectedChr);       // INTENDED edited, protospacer strand
    /* Index, on the protospacer strand, of the base immediately 5' of the
       nick. nickPlus is the plus-strand coordinate of protospacer position 17.
       For a minus-strand protospacer the edit lies at lower plus coordinates
       than the nick, so bases above it are untouched and the reverse-strand
       index of the nick is the same before and after the edit. */
    const nk = plus ? ps.nickPlus : (CHR.length-1-ps.nickPlus);
    if(X.slice(nk-16,nk+4)!==ps.spacer){ bad.push(`${ps.strand}: spacer not at the stated nick`); continue; }
    if(X.slice(nk+4,nk+7)!==ps.pam){ bad.push(`${ps.strand}: PAM not 3 nt 3' of the nick`); continue; }
    /* The PAM must belong to the class that was asked for. Prime editing with
       SpG or SpRY needs a different editor protein, so emitting an NGG-only
       design under NRN - or an NRN site under NGG - would send the user to the
       wrong plasmid. */
    const PAMRX={NGG:/^.GG$/,NG:/^.G./,NRN:/^.[AG]./};
    if(!PAMRX[pamKind].test(ps.pam)) bad.push(`${ps.strand}: PAM ${ps.pam} is not ${pamKind}`);
    for(const m of ps.matrix){
      rows++;
      const pbsWant=X.slice(nk-m.pbsL+1,nk+1);
      if(RC(m.PBS)!==pbsWant) bad.push(`${ps.strand} PBS${m.pbsL}: anneals to ${RC(m.PBS)} not ${pbsWant}`);
      const flap=RC(m.RTT), flapWant=Y.slice(nk+1,nk+1+m.rttLen);
      if(flap!==flapWant) bad.push(`${ps.strand} RTT${m.rttLen}: writes ${flap} but the edit needs ${flapWant}`);
      if(flap===X.slice(nk+1,nk+1+m.rttLen)) bad.push(`${ps.strand} RTT${m.rttLen}: flap equals the unedited genome, no edit installed`);
      if(m.ext!==m.RTT+m.PBS) bad.push(`${ps.strand}: extension is not RTT+PBS`);
      if(bad.length>4) break;
    }
    if(bad.length>4) break;
  }
  add(`${label}: ${rows} pegRNAs — PBS anneals to the unedited genome, flap writes the intended allele`,
      bad.length===0 && rows>0, bad.slice(0,4));

  /* ---- PE3 / PE3b nicking guides ----
   * A nicking guide is an ordinary Cas9 site, so it can be found in the
   * genome and its nick derived from its PAM, with no reference to how the
   * tool placed it. The two regimes make opposite claims, and each is
   * checkable against the genome rather than against the filter meant to
   * enforce it:
   *   PE3  - the spacer exists in the UNEDITED genome and must not touch the
   *          edit, and its nick sits 40-90 nt from the pegRNA nick.
   *   PE3b - the spacer exists in the EDITED genome and must be ABSENT from
   *          the unedited one, on both strands. That absence is the entire
   *          mechanism: it is why the guide cannot cut before the edit is
   *          installed, and so why PE3b yields fewer indels than PE3.
   */
  const n2=await pg.evaluate(async()=>{
    document.getElementById("xSys").value="pe3";
    document.getElementById("goPrime").click();
    for(let i=0;i<300&&document.getElementById("goPrime").disabled;i++)
      await new Promise(r=>setTimeout(r,20));
    await new Promise(r=>setTimeout(r,60));
    const P=window.__crisprDesign.S.prime;
    return P?P.picked.map(x=>({strand:x.strand,nickPlus:x.nickPlus,
      nick2:(x.nick2||[]).map(g=>({spacer:g.spacer,pam:g.pam,strand:g.strand,dist:g.dist,pe3b:g.pe3b,offBand:g.offBand}))})):null;
  });
  if(!n2){ add(`${label}: PE3 pass produced a design`,false); return; }

  /* Locate a guide in a genome from its own sequence, and derive its nick
     from its PAM.
     The nick is a BOND, between protospacer positions 17 and 18, so what is
     returned is the boundary between two forward bases and not a base index.
     This harness used to return the base for a plus-strand guide and the
     boundary for a minus-strand one, which is the same mix the production
     file carried - so the two agreed and this check proved nothing about the
     one thing it exists to check. It is the lesson the minus-strand cut
     taught across five implementations, met again in a sixth.
     Plus strand: the protospacer occupies [i,i+20) and its PAM [i+20,i+23);
     position 17 is base i+16, position 18 is i+17, so the bond is at i+17.
     Minus strand: the protospacer occupies forward [i,i+20) read right to
     left, its PAM forward [i-3,i); position 17 is forward base i+3 and
     position 18 is forward i+2, so the bond is at forward boundary i+3. */
  const locate=(genome,sp,pm,strand)=>{
    if(strand==="+"){
      for(let i=genome.indexOf(sp);i>=0;i=genome.indexOf(sp,i+1))
        if(genome.slice(i+20,i+23)===pm) return i+17;
    }else{
      const r=RC(sp);
      for(let i=genome.indexOf(r);i>=0;i=genome.indexOf(r,i+1))
        if(RC(genome.slice(i-3,i))===pm) return i+3;
    }
    return null;
  };
  /* The pegRNA's own nick, on the same scale. nickPlus is reported by the
     tab, and the tab stores the BASE 5' of the nick for a plus-strand
     protospacer and the BOUNDARY for a minus-strand one - the asymmetry this
     check must not inherit. */
  const nickBond=ps=>ps.strand==="+" ? ps.nickPlus+1 : ps.nickPlus;
  const occurs=(genome,sp)=>genome.includes(sp)||genome.includes(RC(sp));

  let nTot=0,n3=0,n3b=0; const nb=[];
  const lenChange = expectedChr.length-CHR.length;
  for(const ps of n2){
    for(const g of ps.nick2){
      nTot++;
      if(g.strand===ps.strand){ nb.push(`${g.pe3b?"PE3b":"PE3"}: nicks the same strand as the pegRNA`); continue; }
      if(g.pe3b){
        n3b++;
        const at=locate(expectedChr,g.spacer,g.pam,g.strand);
        if(at===null){ nb.push(`PE3b ${g.spacer}: not found with its PAM in the edited genome`); continue; }
        if(occurs(CHR,g.spacer)) nb.push(`PE3b ${g.spacer}: also present in the UNEDITED genome, so it cuts both alleles`);
      }else{
        n3++;
        const at=locate(CHR,g.spacer,g.pam,g.strand);
        if(at===null){ nb.push(`PE3 ${g.spacer}: not found with its PAM in the unedited genome`); continue; }
        if(g.dist<40||g.dist>90) nb.push(`PE3 ${g.spacer}: distance ${g.dist} outside the 40-90 nt band`);
        /* Distances are measured in window indices, which only coincide with
           genomic distance when the edit changes no lengths. Checked where it
           is exact rather than approximated elsewhere. */
        if(lenChange===0){
          const real=Math.abs(at-nickBond(ps));
          if(real!==g.dist) nb.push(`PE3 ${g.spacer}: reports ${g.dist} nt but the nicks are ${real} nt apart`);
        }
      }
      if(nb.length>4) break;
    }
    if(nb.length>4) break;
  }
  add(`${label}: ${nTot} nicking guides (${n3} PE3, ${n3b} PE3b) sit where they claim`,
      nb.length===0 && nTot>0, nb.slice(0,4));
  /* Not conditional on n3b: making it conditional meant that a change which
     stopped PE3b guides being produced AT ALL simply removed the assertion
     instead of failing it. PE3b is the regime the protocol says to use
     "whenever possible", so its disappearance is the regression to catch. */
  add(`${label}: at least one PE3b guide exists, and none of them anneal to the unedited allele`,
      n3b>0 && !nb.some(x=>/UNEDITED/.test(x)), {n3b,bad:nb.filter(x=>/UNEDITED/.test(x)).slice(0,2)});
}

/* The edit sits well inside exon 2 (CDS indices 150-449 for a plus gene), so
   nothing here is testing the splice-junction refusal, only the geometry. */
const CASES=[
  {label:"plus gene, substitution",      minus:false,kind:"sub",cdsIdx:200,altCds:null},
  {label:"minus gene, substitution",     minus:true, kind:"sub",cdsIdx:200,altCds:null},
  {label:"plus gene, 3 nt insertion",    minus:false,kind:"ins",cdsIdx:200,insCds:"ATG"},
  {label:"minus gene, 3 nt insertion",   minus:true, kind:"ins",cdsIdx:200,insCds:"ATG"},
  {label:"plus gene, 6 nt deletion",     minus:false,kind:"del",cdsIdx:200,delN:6},
  {label:"minus gene, 6 nt deletion",    minus:true, kind:"del",cdsIdx:200,delN:6},
  /* SpG and SpRY are the reason the relaxed PAMs exist in prime editing: when
     no NGG sits close enough, these do. The geometry must survive the change
     of PAM class, and the emitted PAM must match the class selected. */
  {label:"plus gene, substitution, SpG NG",   minus:false,kind:"sub",cdsIdx:260,pam:"NG"},
  {label:"minus gene, substitution, SpRY NRN",minus:true, kind:"sub",cdsIdx:260,pam:"NRN"},
];
for(const c of CASES){
  if(c.kind==="sub"){
    const map=cdsMap(c.minus);
    const ref=c.minus?COMP[CHR[map[c.cdsIdx]]]:CHR[map[c.cdsIdx]];
    c.altCds={A:"G",G:"A",C:"T",T:"C"}[ref];          // transition, always a real change
  }
  await runCase(c);
}

/* ---------------- splice-junction refusal ----------------
 * A single pegRNA writes one contiguous stretch of genomic DNA, so an edit
 * whose bases are not genomically adjacent cannot be written at all. The tool
 * refuses those. That refusal fails SAFE, which is exactly why it needs a
 * test: if it stopped working, nothing would look wrong - the tool would
 * quietly emit a flap built from two exons spliced together, which is a
 * sequence that exists nowhere in the genome.
 *
 * The junction is placed mid-codon by starting the CDS at 1051, so exon 1
 * carries 149 coding bases and codon 50 (CDS indices 147-149) straddles it.
 */
async function spliceCase({label,minus,edit,expectRefusal,cdsStart,cdsEnd,wantRe,wantWhat,alsoRe,alsoWhat}){
  const T={chrom:"chr1",chromStart:1000,chromEnd:3700,thickStart:cdsStart,thickEnd:cdsEnd,
    strand:minus?"-":"+",name:"synth.1",geneName:"SYNTH",transcriptType:"protein_coding",
    blockCount:EX.length,chromStarts:EX.map(e=>e[0]-1000).join(",")+",",
    blockSizes:EX.map(e=>e[1]-e[0]).join(",")+",",tag:"MANE_Select"};
  await pg.addInitScript(({CHR,T})=>{
    window.fetch=async(url)=>{
      const u=new URL(String(url)), q=u.searchParams, body={};
      if(u.pathname==="/search") body.positionMatches=[{matches:[{posName:q.get("search"),position:"chr1:1001-3700"}]}];
      else if(u.pathname==="/getData/track") body[q.get("track")]= q.get("track")==="knownGene"?[T]:[];
      else if(u.pathname==="/getData/sequence") body.dna=CHR.slice(+q.get("start"),+q.get("end"));
      return {ok:true,status:200,json:async()=>body};
    };
  },{CHR,T});
  await pg.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:"networkidle"});
  const r=await pg.evaluate(async({edit})=>{
    document.querySelector('[data-tab="prime"]').click();
    document.getElementById("xGene").value="SYNTH";
    document.getElementById("xEdit").value=edit;
    document.getElementById("xSys").value="pe2";
    document.getElementById("xPam").value="NRN";
    window.__crisprDesign.S.prime=null;
    document.getElementById("goPrime").click();
    for(let i=0;i<300&&document.getElementById("goPrime").disabled;i++)
      await new Promise(r=>setTimeout(r,20));
    await new Promise(r=>setTimeout(r,60));
    return {designed:!!window.__crisprDesign.S.prime,
            text:(document.getElementById("xOut").textContent||"").replace(/\s+/g," ").trim()};
  },{edit});
  if(expectRefusal){
    add(`${label}: refused`, !r.designed, r.text.slice(0,110));
    add(`${label}: ...and says why, naming ${wantWhat||"the junction"}`,
        (wantRe||/jonction exon-exon|exon-exon junction/).test(r.text), r.text.slice(0,180));
    if(wantRe) add(`${label}: ...and does NOT blame the PAM, which cannot help here`,
        !/SpG|SpRY|Relax the PAM|Assouplir/.test(r.text), r.text.slice(0,180));
    if(alsoRe) add(`${label}: ...and ${alsoWhat}`,alsoRe.test(r.text),r.text.slice(0,180));
  }else{
    add(`${label}: accepted`, r.designed, r.text.slice(0,110));
  }
}

/* Put the junction at the SAME CDS index in both orientations. The
   transcript's first exon is the genomically-first one for a plus gene and
   the genomically-last one for a minus gene, so trimming the CDS at opposite
   ends is what makes the two comparable: either way the first exon carries
   149 coding bases, the junction falls between CDS indices 148 and 149, and
   codon 50 (indices 147-149) straddles it.

   Getting this wrong is what my first version of this test did: it reused the
   plus-gene edit on the minus gene, where the same c. position sits safely
   inside one exon, and read the resulting acceptance as a missing refusal. */
const GEN={TTT:"F",TTC:"F",TTA:"L",TTG:"L",CTT:"L",CTC:"L",CTA:"L",CTG:"L",ATT:"I",ATC:"I",ATA:"I",ATG:"M",
 GTT:"V",GTC:"V",GTA:"V",GTG:"V",TCT:"S",TCC:"S",TCA:"S",TCG:"S",CCT:"P",CCC:"P",CCA:"P",CCG:"P",
 ACT:"T",ACC:"T",ACA:"T",ACG:"T",GCT:"A",GCC:"A",GCA:"A",GCG:"A",TAT:"Y",TAC:"Y",TAA:"*",TAG:"*",
 CAT:"H",CAC:"H",CAA:"Q",CAG:"Q",AAT:"N",AAC:"N",AAA:"K",AAG:"K",GAT:"D",GAC:"D",GAA:"E",GAG:"E",
 TGT:"C",TGC:"C",TGA:"*",TGG:"W",CGT:"R",CGC:"R",CGA:"R",CGG:"R",AGT:"S",AGC:"S",AGA:"R",AGG:"R",
 GGT:"G",GGC:"G",GGA:"G",GGG:"G"};

function cdsOf(minus,cdsStart,cdsEnd){
  const g=[];
  for(const [a,b] of EX){ const x=Math.max(a,cdsStart), y=Math.min(b,cdsEnd);
    for(let i=x;i<y;i++) g.push(i); }
  g.sort((x,y)=>x-y);
  if(minus) g.reverse();
  const seq=g.map(i=>minus?COMP[CHR[i]]:CHR[i]).join("");
  return {g,seq};
}

for(const minus of [false,true]){
  const who=minus?"minus gene":"plus gene";
  // Trim at whichever end carries the transcript's FIRST exon.
  const cdsStart=minus?1050:1051, cdsEnd=minus?3649:CDS_END;
  const {g,seq}=cdsOf(minus,cdsStart,cdsEnd);
  const jIdx=148;                                  // last coding base of exon 1
  // Sanity: the fixture only tests what it claims if the junction really is here.
  add(`${who}: fixture — CDS index ${jIdx} and ${jIdx+1} are in different exons`,
      Math.abs(g[jIdx+1]-g[jIdx])!==1, {a:g[jIdx],b:g[jIdx+1]});

  const cod=seq.slice(147,150), aa=GEN[cod];
  /* The target residue has to be one that CANNOT be reached in a single
     substitution. A one-base swap is parsed as kind "sub" at one position,
     which here lies wholly inside exon 1 and is rightly accepted - so picking
     the target carelessly tests the opposite of what the label claims. With a
     minimum Hamming distance of 2 the edit is a three-base codon rewrite,
     which is what has to straddle the junction. */
  const ham=(x,y)=>[0,1,2].filter(k=>x[k]!==y[k]).length;
  const minD={};
  for(const [c,r] of Object.entries(GEN)){
    if(r==="*") continue;
    minD[r]=Math.min(minD[r]===undefined?9:minD[r],ham(c,cod));
  }
  const to=Object.keys(minD).find(r=>r!==aa&&minD[r]>=2);
  add(`${who}: a residue needing 2+ substitutions exists for codon ${cod}`,!!to,{cod,aa,minD});
  if(aa&&aa!=="*"&&to){
    await spliceCase({label:`${who}, codon 50 straddles the junction (p.${aa}50${to})`,minus,
      edit:`p.${aa}50${to}`,expectRefusal:true,cdsStart,cdsEnd});
  }else{
    add(`${who}: codon 50 is usable for the codon test`,false,{cod,aa,to});
  }
  await spliceCase({label:`${who}, deletion across the junction`,minus,
    edit:`c.${jIdx}_${jIdx+3}del`,expectRefusal:true,cdsStart,cdsEnd});
  await spliceCase({label:`${who}, insertion at the junction`,minus,
    edit:`c.${jIdx+1}_${jIdx+2}insATG`,expectRefusal:true,cdsStart,cdsEnd});
  await spliceCase({label:`${who}, deletion wholly inside the middle exon`,minus,
    edit:"c.200_205del",expectRefusal:false,cdsStart,cdsEnd});

  /* An insertion longer than the RTT budget can never produce a candidate, for
     any PAM: the flap must carry the insert plus a homology arm, and that floor
     is 20 nt for an indel of 5 nt or more against an RTT ceiling of 74. The old
     message blamed protospacer reach and told the user to try SpG or SpRY, which
     cannot help. A 3xFLAG knock-in (72 nt) lands exactly here. */
  await spliceCase({label:"a 72 nt insertion (3xFLAG) is beyond the RTT budget",
    minus:false, edit:"c.200_201ins"+"GACTACAAAGACGATGACGATAAA".repeat(3),
    expectRefusal:true, cdsStart, cdsEnd,
    wantRe:/longueur de la matrice|template length/, wantWhat:"the template length, not the PAM",
    /* Elision: the French read "La insertion" until a run in a real browser
       showed it. Pinned here because no other assertion looks at the article. */
    alsoRe:/L'insertion demandée fait/, alsoWhat:"the French article is elided"});
}

add("no uncaught exception anywhere in the run",errs.length===0,errs.slice(0,3));
/* And nothing rejected, asked of the page itself. */
{ const stranded=await pg.evaluate(()=>window.__rejFallback||[]);
  const all=rejected.concat(stranded);
  add("no promise rejected unhandled, on any document this run visited",
      all.length===0,all.slice(0,3)); }

await browser.close(); srv.close();
console.log(`\n[${ENGINE}] ${p}/${n} passed`);
process.exit(p===n?0:1);
