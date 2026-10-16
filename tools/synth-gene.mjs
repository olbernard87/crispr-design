/* The synthetic gene the end-to-end harnesses design against.
 *
 * Extracted because a second harness needed the same locus, and two hand-kept
 * copies of a genome fixture is precisely the drift CLAUDE.md describes for the
 * twelve charts: the day one copy gains an exon, the two harnesses silently
 * stop testing the same gene.
 *
 * Seeded, so the sequence is identical on every run and a failure can be
 * reproduced from the seed alone rather than from a saved file.
 */
import {RC} from "../js/bio/seq.js";

let rng=991177;
const rnd=()=>((rng=(rng*1103515245+12345)&0x7fffffff)/0x7fffffff);

export const CHR=Array.from({length:7000},()=>"ACGT"[Math.floor(rnd()*4)]).join("");
export const EX=[[1000,1300],[2200,2600],[4000,4400]];   // 0-based half-open
export const CDS_START=1060, CDS_END=4340;
export const COMP={A:"T",T:"A",G:"C",C:"G"};

/* One exon covering the whole locus: a gene on which no RT-qPCR pair can
 * discriminate genomic DNA, because there is no junction to cross. */
export const EX_ONE=[[1000,4400]];

export function tx(minus,exons){
  const E=exons||EX;
  return {chrom:"chr1",chromStart:1000,chromEnd:4400,thickStart:CDS_START,thickEnd:CDS_END,
    strand:minus?"-":"+",name:"synth.1",geneName:"SYNTH",transcriptType:"protein_coding",
    blockCount:E.length,chromStarts:E.map(e=>e[0]-1000).join(",")+",",
    blockSizes:E.map(e=>e[1]-e[0]).join(",")+",",tag:"MANE_Select"};
}

/* The oracle: our own splice from the exon table, so a harness never checks the
 * app against the code that produced the claim. */
export function spliceMine(minus,exons){
  const E=exons||EX;
  const order=E.map((_,i)=>i).sort((a,b)=>minus?E[b][0]-E[a][0]:E[a][0]-E[b][0]);
  let mrna="",acc=0; const junc=[];
  order.forEach((k,i)=>{
    let seg=CHR.slice(E[k][0],E[k][1]);
    if(minus) seg=RC(seg);
    acc+=seg.length; mrna+=seg;
    if(i<order.length-1){
      const nx=order[i+1];
      junc.push({at:acc, intron: minus?(E[k][0]-E[nx][1]):(E[nx][0]-E[k][1])});
    }
  });
  return {mrna,junc};
}
