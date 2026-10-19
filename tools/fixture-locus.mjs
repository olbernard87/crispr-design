/* tools/fixture-locus.mjs — the synthetic locus the browser harnesses run on.
 *
 * A deterministic 6 kb "chromosome" with three exons, plus the UCSC answers
 * that make the app believe a gene called SYNTH lives there. It was written
 * inside tools/e2e-crispor.mjs and copied nowhere; the moment a second harness
 * needed the same gene, the choice was one definition or two chromosomes that
 * would drift apart - and a test fixture that differs between harnesses makes
 * their results incomparable for no benefit.
 *
 * The seeded generator matters: the guides this locus yields, their GC, their
 * T-runs and their cut positions are the inputs every assertion downstream is
 * written against. Change the seed and you change the test data.
 */
export const SEED=20261015;

export function makeLocus(seed=SEED){
  let rng=seed;
  const rnd=()=>((rng=(rng*1103515245+12345)&0x7fffffff)/0x7fffffff);
  const CHR=Array.from({length:6000},()=>"ACGT"[Math.floor(rnd()*4)]).join("");
  const EX=[[1000,1300],[2200,2600],[4000,4400]];
  const T={chrom:"chr1",chromStart:EX[0][0],chromEnd:EX[2][1],
    thickStart:EX[0][0]+50,thickEnd:EX[2][1]-50,
    strand:"+",name:"synth.1",geneName:"SYNTH",transcriptType:"protein_coding",
    blockCount:EX.length,
    chromStarts:EX.map(e=>e[0]-EX[0][0]).join(",")+",",
    blockSizes:EX.map(e=>e[1]-e[0]).join(",")+",",tag:"MANE_Select"};
  return {CHR,EX,T};
}

/** Answer UCSC from the fixture instead of the network. Installed as an init
 *  script, so it is in place before any module runs. */
export function stubUcsc(pg,{CHR,EX,T}){
  return pg.addInitScript(({CHR,T,lo,hi})=>{
    window.fetch=async(url)=>{
      const u=new URL(String(url),location.origin), q=u.searchParams, body={};
      if(u.pathname==="/search") body.positionMatches=[{matches:[{posName:q.get("search"),position:`chr1:${lo+1}-${hi}`}]}];
      else if(u.pathname==="/getData/track") body[q.get("track")]= q.get("track")==="knownGene"?[T]:[];
      else if(u.pathname==="/getData/sequence") body.dna=CHR.slice(+q.get("start"),+q.get("end"));
      else return {ok:false,status:404,json:async()=>({})};
      return {ok:true,status:200,json:async()=>body};
    };
  },{CHR,T,lo:EX[0][0],hi:EX[2][1]});
}

/* index.html pulls SheetJS from a CDN; offline that request fails and the page
   has no XLSX at all, which is not how it behaves on a real machine. The
   request is answered locally with a stand-in that replaces window.XLSX the way
   the real script tag does. */
export function stubXlsx(pg){
/* Host-agnostic: index.html's spreadsheet library moved from cdnjs to
   jsdelivr and three harnesses pinned the old HOST, so the route stopped
   matching, the page got no XLSX at all and twelve assertions failed for a
   reason that had nothing to do with what they test. Match any OFF-SITE
   request for an xlsx bundle instead - the local server is 127.0.0.1. */
  return pg.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)[^ ]*xlsx[^ ]*\.js/i,route=>route.fulfill({
    status:200, contentType:"text/javascript",
    body:`window.XLSX={utils:{book_new:()=>({SheetNames:[],Sheets:{}}),
      aoa_to_sheet:a=>({__aoa:a}),
      book_append_sheet:(wb,ws,n)=>{wb.SheetNames.push(n);wb.Sheets[n]=ws;},
      encode_cell:({r,c})=>{let s="",n=c;for(;;){s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26)-1;if(n<0)break;}return s+(r+1);},
      sheet_to_csv:()=>""},read:()=>({SheetNames:[],Sheets:{}}),
      writeFile:()=>{}};`}));
}
