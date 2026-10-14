import {bestExon, buildExonModel} from "./bio/model.js";
import {clearNear, noGeneFound, rememberGene} from "./ui/genes.js";
import {NUCLEASES, gates, scanPAM} from "./bio/nucleases.js";
import {baeOOF} from "./bio/seq.js";
import {$, say, setStep} from "./core/dom.js";
import {F} from "./core/i18n.js";
import {S} from "./core/state.js";
import {canonSymbol, gencodeTx, jget, locateGene, refseqTx} from "./data/ucsc.js";
import {applyDomains, fetchDomains} from "./data/uniprot.js";
import {annotate, fetchContext} from "./data/variants.js";
import {renderCrispor, renderExons, renderFinal, renderGuides} from "./ui/render.js";
import {SORT} from "./ui/sort.js";

export async function runGene(){
  const gene=$("gene").value.trim();
  // Returning silently left the button looking broken once the field stopped
  // shipping a default value. Every other tab says this; so does this one now.
  if(!gene){ say("st1",S.lang==="fr"?"Renseignez un gène.":"Enter a gene.",true); return; }
  S.cfg={gene,species:$("species").value,deliv:$("deliv").value,nuc:$("nuc").value,cells:$("cells").value,annot:$("annot").value,n:+$("nGuides").value};
  S.exon=null;S.guides=[];S.final=[];renderFinal();
  $("goGene").disabled=true;
  try{
    say("st1",F().searching);
    const loc=await locateGene(gene,S.cfg.species);
    if(!loc){noGeneFound("st1","gene"); return;}
    say("st1",F().tracks);
    const a=Math.max(0,loc.start-8000), b=loc.end+8000;
    const [gc,rs]=await Promise.all([
      gencodeTx(gene,S.cfg.species,loc.chrom,a,b),
      refseqTx(gene,S.cfg.species,loc.chrom,a,b)
    ]);
    const sets={"GENCODE":gc,"RefSeq Curated":rs};
    let primary=S.cfg.annot==="refseq"?"RefSeq Curated":"GENCODE";
    if(!sets[primary].length) primary=primary==="GENCODE"?"RefSeq Curated":"GENCODE";
    if(!sets[primary].length){say("st1",F().noCoding,true);return;}
    const other=primary==="GENCODE"?"RefSeq Curated":"GENCODE";

    S.tx=sets[primary]; S.src=primary;
    // Official spelling from the annotation, not the user's typing.
    S.cfg.gene=canonSymbol(S.tx,gene);
    /* Remembered only once the annotation has confirmed it, in the spelling
       the annotation uses - so the suggestion list never teaches a typo. */
    rememberGene(S.cfg.gene,S.cfg.species); clearNear("gene");
    const m=buildExonModel(S.tx);
    S.ref=m.ref;S.exons=m.rows;S.refHow=m.refHow;
    say("st1",S.lang==="fr"?"Récupération des domaines protéiques…":"Fetching protein domains…");
    const dom=await fetchDomains(gene,S.cfg.species).catch(()=>null);
    S.dom=applyDomains(m.rows,m.totalCds,dom);
    S.domRaw=dom;

    // Run the other catalogue too: if the two disagree on which genomic exon
    // to target, the user needs to know before ordering anything.
    S.alt=null;
    if(sets[other].length){
      const m2=buildExonModel(sets[other]);
      S.alt={source:other,n:sets[other].length,best:bestExon(m2.rows),ref:m2.ref.name};
    }
    say("st1",F().found(S.tx.length,primary));
    renderExons();setStep(2);
    const best=bestExon(S.exons);
    S.reco=best?best.n:null;   // the recommendation stays visible after the user picks another exon
    if(best) await chooseExon(best.n);
    else say("st2",F().noGuide,true);
  }catch(e){ say("st1",F().net+" ("+e.message+")",true); }
  finally{ $("goGene").disabled=false; }
}

export async function chooseExon(n){
  const e=S.exons.find(x=>x.n===n);
  if(!e) return;
  S.exon=e;renderExons();
  S.guides=[];S.final=[];renderFinal();
  try{
    say("st2",F().seq);
    const pad=50;
    const start=Math.max(0,e.start-pad), end=e.end+pad;
    const j=await jget("/getData/sequence",{genome:S.cfg.species,chrom:S.ref.chrom,start,end});
    S.seq=String(j.dna||"").toUpperCase();S.seqStart=start;
    say("st2",F().scan);
    const cs=Math.max(e.start,S.ref.cdsStart), ce=Math.min(e.end,S.ref.cdsEnd);
    let hits=scanPAM(S.seq,start,cs,ce,(S.cfg&&S.cfg.nuc)||"wt");
    const seen=new Set();
    hits=hits.filter(g=>{const k=g.strand+g.spacer+g.cut;if(seen.has(k))return false;seen.add(k);return true;});
    hits.forEach(g=>{
      gates(g,S.cfg);
      g.oof=baeOOF(S.seq,g.cut-start);
      g.pre=(g.oof==null?50:g.oof)/100*0.6 + (1-Math.abs(g.gc-55)/45)*0.4;
    });
    hits.sort((a,b)=>(a.fails.length-b.fails.length)||(b.pre-a.pre));
    hits.forEach((g,i)=>{g.rank=i+1;});   // stable pre-selection rank, survives sorting
    S.guides=hits;
    /* Common variants and repeats under each protospacer: one query per exon
       window covers every candidate. Deliberately not awaited before the table
       is shown — the annotation is a bonus, and a slow or failing UCSC track
       must not hold the design hostage. The table redraws when it lands. */
    S.ctx=null;
    fetchContext(S.cfg.species,S.ref.chrom,start,end).then(ctx=>{
      if(S.seqStart!==start) return;              // user moved on to another exon
      S.ctx=ctx;
      S.guides.forEach(g=>annotate(g,ctx,(S.cfg&&S.cfg.nuc)||"wt"));
      renderGuides();
      if(S.final&&S.final.length){
        S.final.forEach(g=>annotate(g,ctx,(S.cfg&&S.cfg.nuc)||"wt"));
        renderFinal();
      }
    }).catch(()=>{});
    // Which nuclease actually suits THIS target? Rather than leave the user to
    // guess from seven names, scan the same window with every enzyme and count
    // what each one finds. The answer is sequence-dependent: a GC-rich exon is
    // rich in NGG and nearly empty of TTTV, and the reverse holds in AT-rich
    // DNA. Counting is cheap, the sequence is already in hand.
    S.nucScan=Object.keys(NUCLEASES).map(k=>{
      const h2=scanPAM(S.seq,start,cs,ce,k);
      const uniq=new Set(); let passing=0;
      h2.forEach(g=>{const key=g.strand+g.spacer+g.cut; if(uniq.has(key))return; uniq.add(key);
        gates(g,Object.assign({},S.cfg,{nuc:k})); if(!g.fails.length) passing++;});
      return {key:k,label:NUCLEASES[k].label,pam:NUCLEASES[k].pam,
              total:uniq.size,passing,note:NUCLEASES[k].note};
    });
    S.offt=null; S.guidesRaw=null;   // off-target data belongs to one exon only
    SORT.guide=null; SORT.final=null;
    const kept=hits.filter(g=>!g.fails.length).length;
    say("st2",F().exonSel(e.n,e.cl));
    if(!kept){say("st3",F().noGuide,true);renderGuides();setStep(3);return;}
    renderGuides();say("st3",F().guides(kept,hits.length));
    renderCrispor();setStep(4);
  }catch(err){ say("st2",F().net+" ("+err.message+")",true); }
}
