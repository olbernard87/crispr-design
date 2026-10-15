import {buildExonModel} from "../bio/model.js";
import {clearNear, noGeneFound} from "../ui/genes.js";
import {dimer3, primerStats} from "../bio/primers.js";
import {RC} from "../bio/seq.js";
import {$, copy, say} from "../core/dom.js";
import {F, L, T} from "../core/i18n.js";
import {S} from "../core/state.js";
import {canonSymbol, gencodeTx, jget, locateGene, refseqTx} from "../data/ucsc.js";
import {askScope} from "../io/scope.js";
import {fitCols} from "../io/export.js";

function splice(ref,dna,winA){
  const es=String(ref.exonStarts).split(",").filter(x=>x!=="").map(Number);
  const ee=String(ref.exonEnds).split(",").filter(x=>x!=="").map(Number);
  const minus=ref.strand==="-";
  const idx=es.map((_,i)=>i).sort((a,b)=>minus?es[b]-es[a]:es[a]-es[b]);
  let mrna="", junc=[], blocks=[], acc=0;
  idx.forEach((k,n)=>{
    let seg=dna.slice(es[k]-winA,ee[k]-winA);
    if(minus) seg=RC(seg);
    blocks.push({exon:n+1,gStart:es[k],gEnd:ee[k],mStart:acc,mEnd:acc+seg.length-1,len:seg.length});
    acc+=seg.length; mrna+=seg;
    if(n<idx.length-1){
      const nx=idx[n+1];
      const intron=minus?(es[k]-ee[nx]):(es[nx]-ee[k]);
      junc.push({at:acc,leftExon:n+1,rightExon:n+2,intron});
    }
  });
  return {mrna,junc,blocks,minus};
}

/* Choose up to three pairs, preferring genuine fallbacks.
 *
 * Pairs separated by at least 30 nt fail independently: a SNP, a repeat or a
 * secondary structure under one is unlikely to sit under the others. But that
 * rule can only be met when the usable window is wide enough, and often it is
 * not - a gene with a single exon-exon junction downstream of the cut confines
 * every valid forward primer to a few nucleotides. On SAXO2, 143 valid pairs
 * all start between 427 and 434, and this step used to keep ONE and drop 142
 * usable designs, leaving no way to tell "only one is possible" from "many
 * exist, all close together". The remaining slots are now filled with variants
 * and labelled as such, which is what the Sanger tab already does.
 *
 * Exported so the behaviour is tested here rather than in a copy of it. */
/* Named so the sentence that explains the shortfall cannot drift from it. */
export const FS_SEP=30;         // nt two independent pairs' forward primers must differ by

export function pickPairs(cands){
  const picked=[];
  for(const p of cands){ if(picked.every(q=>Math.abs(q.fs-p.fs)>=FS_SEP)) picked.push(p); if(picked.length===3) break; }
  const nIndependent=picked.length;
  if(picked.length<3) for(const p of cands){
    if(picked.length===3) break;
    if(picked.includes(p)) continue;
    // Not a different design if both oligos are the same sequence.
    if(picked.some(q=>q.F.seq===p.F.seq&&q.R.seq===p.R.seq)) continue;
    picked.push(p);
  }
  picked.forEach((p,i)=>{ p.independent=i<nIndependent; });
  return {picked,nIndependent};
}

function genomicToMrna(T,g){
  for(const b of T.blocks) if(g>=b.gStart&&g<b.gEnd)
    return T.minus ? b.mStart+(b.gEnd-1-g) : b.mStart+(g-b.gStart);
  return -1;
}

export async function designQpcr(){
  const fr=S.lang==="fr";
  let gene=$("qGene").value.trim(), species=$("qSpecies").value;
  const raw=$("qSeq").value.toUpperCase().replace(/[^ACGT]/g,"");
  $("qOut").innerHTML="";
  if(!gene){ say("stQ",fr?"Renseignez un gène.":"Enter a gene.",true); return; }
  if(raw.length<20){ say("stQ",fr?`sgRNA trop court : ${raw.length} nt, 20 minimum.`:`sgRNA too short: ${raw.length} nt, 20 required.`,true); return; }
  const spacer=raw.slice(0,20);
  $("goQpcr").disabled=true;
  try{
    say("stQ",fr?"Construction de l'ARNm…":"Building the mRNA…");
    const loc=await locateGene(gene,species);
    if(!loc){ noGeneFound("stQ","qGene"); return; }
    const a=Math.max(0,loc.start-8000), b=loc.end+8000;
    let tx=await gencodeTx(gene,species,loc.chrom,a,b);
    if(!tx.length) tx=await refseqTx(gene,species,loc.chrom,a,b);
    if(!tx.length){ say("stQ",F().noCoding,true); return; }
    gene=canonSymbol(tx,gene);
    /* Remembered only once the annotation has confirmed it, in the spelling
       the annotation uses - so the suggestion list never teaches a typo. */
    clearNear("qGene");
    const m=buildExonModel(tx), ref=m.ref;
    const j=await jget("/getData/sequence",{genome:species,chrom:loc.chrom,start:a,end:b});
    const dna=String(j.dna||"").toUpperCase();
    const T=splice(ref,dna,a);
    const f=dna.indexOf(spacer), r=dna.indexOf(RC(spacer));
    if(f<0&&r<0){ say("stQ",fr?`sgRNA absent de ${gene}.`:`sgRNA not found in ${gene}.`,true); return; }
    const plus=f>=0, pos=plus?f:r;
    const cutG=a+(plus?pos+17:pos+2);
    const cutM=genomicToMrna(T,cutG);
    const mr=T.mrna;
    say("stQ",fr?"Calcul des amorces…":"Computing primers…");

    const mk=(s)=>primerStats(s);
    /* A reverse primer depends only on where it ends and how long it is, not
     * on the forward primer it is being paired with - yet it was being rebuilt
     * and re-measured inside the innermost loop, so the same few thousand
     * primers were computed 7.2 million times. On CFTR that was 23.8 s in the
     * browser. Built once per end position, on demand, it is the same set of
     * primers in the same order for 1/60th of the time.
     */
    const revCache=new Array(mr.length);
    const revFor=re=>{
      let v=revCache[re];
      if(v===undefined){
        v=[];
        for(let rl=18;rl<=25;rl++){
          const rs=re-rl+1; if(rs<0) continue;
          const P=mk(RC(mr.slice(rs,re+1)));
          if(P.ok&&P.tm>=58&&P.tm<=63) v.push({P,rs});
        }
        revCache[re]=v;
      }
      return v;
    };
    const spansJ=(st,en)=>T.junc.find(J=>st<=J.at-6&&en>=J.at+5);
    const out=[];
    const lo=cutM>=0?Math.max(0,cutM):0;
    for(let fs=lo;fs<mr.length-90;fs++){
      for(let fl=18;fl<=25;fl++){
        const F2=mk(mr.slice(fs,fs+fl));
        if(!F2.ok||F2.tm<58||F2.tm>63) continue;
        for(let amp=70;amp<=200;amp++){
          const re=fs+amp-1;
          if(re>=mr.length) break;
          let best=null;
          // Same primers, same rl order, so the tie-break below is unchanged.
          for(const {P:R2,rs} of revFor(re)){
            if(rs<=fs+fl) continue;
            if(Math.abs(F2.tm-R2.tm)>1.5) continue;
            if(dimer3(F2.seq,R2.seq)) continue;
            /* Keep the reverse primer that MATCHES the forward one best, not
               the first length that happens to pass. The loop used to break on
               the first hit, which is always the shortest acceptable primer and
               therefore the coolest one in the 58-63 window - a systematic bias
               against the term this ranking weights most heavily. */
            if(best&&Math.abs(F2.tm-R2.tm)>=Math.abs(F2.tm-best.R.tm)) continue;
            const jf=spansJ(fs,fs+fl-1), jr=spansJ(rs,re), jin=T.junc.find(J=>J.at>fs+fl&&J.at<rs);
            const J=jf||jr||jin;
            if(!J) continue;
            const gSize=amp+(J.intron>0?J.intron:0);
            const dCut=cutM>=0?(fs-cutM):null;
            /* 3'-end quality, which this tab computed and then ignored while
               the Sanger tab next door scored all three. A missing GC clamp, a
               homopolymer run and a GC-rich last five bases all promote
               mispriming, and qPCR is LESS forgiving of that than Sanger: a
               non-specific product is not a messy trace, it is signal. Same
               terms and weights as js/tabs/primers.js, so the two tabs cannot
               disagree about what a good primer is. */
            const ends=(F2.clamp?0:1)+(R2.clamp?0:1)
                      +(F2.run>=4?1.5:0)+(R2.run>=4?1.5:0)
                      +(F2.last5>3?1:0)+(R2.last5>3?1:0);
            const pen=Math.abs(F2.tm-R2.tm)*3+Math.abs((F2.tm+R2.tm)/2-60)*2
              +Math.abs(amp-120)/15+((jf||jr)?0:2)+(J.intron<1000?2:0)
              +ends
              +(dCut!=null&&dCut>=0?Math.min(dCut,2000)/800:4);
            best={F:F2,R:R2,amp,fs,re,J,spanning:!!(jf||jr),gSize,dCut,pen};
          }
          if(best) out.push(best);
        }
      }
    }
    if(!out.length){
      say("stQ","");
      $("qOut").innerHTML=`<div class="note warn">${fr
        ?"Aucune amorce ne satisfait les critères en aval de la coupure. Le gène est peut-être mono-exonique, ou la région 3′ trop courte."
        :"No primer meets the criteria downstream of the cut. The gene may be single-exon, or the 3′ region too short."}</div>`;
      return;
    }
    out.sort((x,y)=>x.pen-y.pen);
    const {picked,nIndependent}=pickPairs(out);
    // Junctions downstream of the cut: the set a catalogue assay must fall in
    // to read NMD decay. Genomic coordinates are given because vendors number
    // exons against their own RefSeq, which rarely matches ours.
    const okJunc=T.junc.filter(J=>cutM<0||J.at>cutM).map(J=>{
      const L=T.blocks[J.leftExon-1];
      return {left:J.leftExon,right:J.rightExon,intron:J.intron,mPos:J.at,
              gPos:T.minus?L.gStart:L.gEnd, dCut:cutM>=0?J.at-cutM:null};
    });
    S.qpcr={gene,species,chrom:loc.chrom,ref:ref.name,cutM,mlen:mr.length,nExons:T.blocks.length,picked,
            nCand:out.length,nIndependent,
            okJunc,chem:$("qChem").value,vendor:$("qVendor").value,spacer};
    say("stQ","");
    renderQpcr();
  }catch(e){ say("stQ",F().net+" ("+e.message+")",true); }
  finally{ $("goQpcr").disabled=false; }
}

export function renderQpcr(){
  const Q=S.qpcr; if(!Q) return;
  const fr=S.lang==="fr";
  if(Q.chem==="probe"){ renderQpcrCatalogue(Q,fr); return; }
  const blocks=Q.picked.map((p,i)=>{
    const row=(lab,pr)=>`<tr><td><b>${lab}</b></td><td class="seq" style="white-space:normal">${pr.seq}</td>
      <td class="num-c">${pr.seq.length}</td><td class="num-c">${pr.tm.toFixed(1)}</td><td class="num-c">${pr.gc.toFixed(0)}</td></tr>`;
    return `<div class="panel" style="margin-top:14px;background:var(--bg)">
      <h3 style="font-size:14px;margin-bottom:9px;display:flex;align-items:center;gap:8px">
        <label style="display:inline-flex;align-items:center;gap:6px;font-weight:600;cursor:pointer">
          <input type="checkbox" class="qpick" data-pair="${i}" checked style="width:auto;margin:0">
          ${fr?`Paire n° ${i+1}`:`Pair #${i+1}`}</label>
        ${i===0?'<span class="chip c-pass">'+(fr?"recommandée":"recommended")+'</span>':''}
        ${i>0?(p.independent
          ?`<span class="chip c-mut">${fr?"repli indépendant":"independent fallback"}</span>`
          :`<span class="chip c-warn">${fr?"variante":"variant"}</span>`):''}</h3>
      <div class="well" style="margin-top:0"><table>
        <thead><tr><th></th><th>${fr?"Séquence 5′→3′":"Sequence 5′→3′"}</th><th class="num-c">nt</th><th class="num-c">Tm °C</th><th class="num-c">GC %</th></tr></thead>
        <tbody>${row("FORWARD",p.F)}${row("REVERSE",p.R)}</tbody></table></div>
      <div class="kv" style="margin-top:10px">
        <div>${fr?"Amplicon ADNc":"cDNA amplicon"} <b>${p.amp} pb</b></div>
        <div>${fr?"Jonction":"Junction"} <b>${fr?"exons":"exons"} ${p.J.leftExon}–${p.J.rightExon}</b> ${p.spanning?'<span class="chip c-pass">'+(fr?"amorce à cheval":"primer spans")+'</span>':'<span class="chip c-warn">'+(fr?"amplicon à cheval":"amplicon spans")+'</span>'}</div>
        <div><span data-tipkey="q.gdna" tabindex="0">${fr?"Produit sur ADN génomique":"Product on gDNA"}</span> <b>${p.gSize>5000?"> 5 kb":p.gSize+" pb"}</b> ${
          p.gSize>=2000?`<span class="chip c-pass">${fr?"ADN génomique non amplifié":"genomic DNA not amplified"}</span>`
          :p.gSize>=700?`<span class="chip c-warn">${fr?"amplification possible":"amplification possible"}</span>`
          :`<span class="chip c-fail">${fr?"amplifiable — DNase obligatoire":"amplifiable — DNase required"}</span>`}</div>
        <div>${fr?"En aval de la coupure de":"Downstream of cut by"} <b>${p.dCut==null?"—":p.dCut+" nt"}</b></div>
        <div>ΔTm <b>${Math.abs(p.F.tm-p.R.tm).toFixed(1)} °C</b></div>
      </div>
    </div>`;
  }).join("");
  $("qOut").innerHTML=`
    <div class="kv" style="margin-top:4px">
      <div>${fr?"Transcrit":"Transcript"} <b>${Q.ref}</b></div>
      <div>${Q.nExons} ${fr?"exons":"exons"} · ${fr?"ARNm":"mRNA"} <b>${Q.mlen.toLocaleString("en-US")} nt</b></div>
      <div>${fr?"Coupure sur l'ARNm en":"Cut on mRNA at"} <b>${Q.cutM>=0?Q.cutM+" nt":(fr?"position intronique":"intronic position")}</b></div>
    </div>
    ${blocks}
    <div class="note warn">${fr
      ?`<b>La RT-qPCR ne démontre pas un knock-out.</b> Elle mesure la quantité d'ARNm, pas la protéine. Un indel décalant le cadre crée un codon stop prématuré que le NMD dégrade, d'où la baisse attendue — c'est pourquoi ces amorces sont placées en aval de la coupure. Mais un indel en phase, ou situé dans le dernier exon, échappe au NMD : l'ARNm reste normal alors que la protéine peut être perdue. L'inverse existe aussi, un ARNm effondré avec une protéine tronquée encore active. Confirmez toujours au niveau protéique.`
      :`<b>RT-qPCR does not demonstrate a knockout.</b> It measures mRNA, not protein. A frameshifting indel creates a premature stop codon that NMD degrades, hence the expected drop — which is why these primers sit downstream of the cut. But an in-frame indel, or one in the last exon, escapes NMD: the mRNA stays normal while the protein may be lost. The reverse happens too, a collapsed mRNA with a still-active truncated protein. Always confirm at the protein level.`}</div>
    ${Q.nIndependent<Q.picked.length?`<div class="note warn">${fr
      ?`<b>Ces paires ne sont pas des replis indépendants.</b> ${Q.nCand} paires satisfont tous les critères, mais leurs amorces sens démarrent toutes à moins de ${FS_SEP} nt les unes des autres : ${Q.gene} n'offre qu'une fenêtre étroite en aval de la coupure, le plus souvent parce qu'une seule jonction exon-exon s'y trouve. Les paires au-delà de la n° ${Q.nIndependent} sont donc des <b>variantes du même amplicon</b> : si la première échoue pour une raison liée à la région — SNP, structure secondaire, bloc GC — les autres échoueront aussi. Pour un vrai repli, ciblez une autre jonction dans la liste ci-dessous.`
      :`<b>These pairs are not independent fallbacks.</b> ${Q.nCand} pairs meet every criterion, but their forward primers all start within ${FS_SEP} nt of one another: ${Q.gene} offers only a narrow window downstream of the cut, usually because just one exon-exon junction lies there. Pairs beyond number ${Q.nIndependent} are therefore <b>variants of the same amplicon</b>: if the first fails for a reason tied to the region — a SNP, secondary structure, a GC block — the others will fail too. For a genuine fallback, target another junction from the list below.`}</div>`:""}
    ${Q.picked.some(p=>p.gSize<700)?`<div class="note warn"><b>${fr?"Introns trop courts pour vous protéger.":"Introns too short to protect you."}</b> ${fr
      ?`Les introns de ${Q.gene} sont si petits que l'ADN génomique donnerait un produit de taille voisine de l'amplicon ADNc. Franchir une jonction exon-exon ne suffit alors pas : traitement DNase sur l'ARN et contrôle sans transcriptase inverse sont indispensables, et la courbe de fusion doit être examinée.`
      :`${Q.gene}'s introns are so small that genomic DNA would give a product close in size to the cDNA amplicon. Spanning an exon-exon junction is then not enough: DNase treatment of the RNA and a no-reverse-transcriptase control are indispensable, and the melt curve must be inspected.`}</div>`:""}
    <div class="row" style="margin-top:4px">
      <button class="btn" id="qXlsx" type="button" data-tipkey="q.export">${fr?"Exporter les paires (Excel)":"Export the pairs (Excel)"}</button>
      <span class="sorthint" id="qPickHint" style="margin:0 0 0 4px"></span></div>
    <div class="sorthint">${fr
      ?"Contrôles indispensables : échantillon sans transcriptase inverse, courbe de fusion à pic unique, et au moins deux gènes de référence validés sur vos conditions. Mêmes Tm et même formule que l'onglet Primers. Ces amorces sont des oligos standards : n'importe quel synthétiseur les fabrique, en dessalé, échelle 25 nmol."
      :"Essential controls: a no-reverse-transcriptase sample, a single-peak melt curve, and at least two reference genes validated for your conditions. Same Tm and formula as the Primers tab. These are standard oligos: any supplier makes them, desalted, 25 nmol scale."}</div>`;
  /* Export: one row per primer, carrying every number shown on screen, so the
     file is self-contained. A sheet nobody can interpret six months later is
     worse than no sheet, hence the context block and the verdict in words
     rather than a bare size. Ticked pairs only; all of them by default. */
  const picked=()=>[...document.querySelectorAll(".qpick")].filter(c=>c.checked).map(c=>+c.dataset.pair);
  const hint=()=>{const n=picked().length,h=$("qPickHint");
    if(h) h.textContent=fr?`${n} paire${n>1?"s":""} sélectionnée${n>1?"s":""} sur ${Q.picked.length}`
                         :`${n} of ${Q.picked.length} pair${Q.picked.length>1?"s":""} selected`;};
  document.querySelectorAll(".qpick").forEach(c=>c.onchange=hint);
  hint();
  const btn=$("qXlsx");
  /* This tab writes its own workbook - only the pairs the user ticked, in a
     16-column layout nothing else uses - so it never went through the shared
     data-xl path and never asked the scope question. Olivier found it showing
     "Exporter les paires" alone while every other tab offered the choice. The
     check for an empty selection stays BEFORE the question: being asked what to
     export and then told you selected nothing is the wrong order. */
  if(btn) btn.onclick=()=>{
    const idx=picked();
    if(!idx.length){ say("stQ",fr?"Cochez au moins une paire.":"Tick at least one pair.",true); return; }
    if(typeof XLSX==="undefined"){ say("stQ",F().dlBlocked,true); return; }
    askScope(btn,()=>writePairs(idx));
  };
  function writePairs(idx){
    const verdict=g=>g>=2000?(fr?"ADN génomique non amplifié":"genomic DNA not amplified")
                  :g>=700 ?(fr?"amplification possible":"amplification possible")
                           :(fr?"amplifiable — DNase obligatoire":"amplifiable — DNase required");
    const head=fr
      ?["Paire","Amorce","Nom à commander","Séquence 5′→3′","Longueur nt","Tm °C","GC %","ΔTm °C",
        "Amplicon ADNc pb","Jonction exons","Type de chevauchement","Produit ADN génomique pb",
        "Verdict ADN génomique","En aval de la coupure nt","Échelle","Purification"]
      :["Pair","Primer","Name to order","Sequence 5′→3′","Length nt","Tm °C","GC %","ΔTm °C",
        "cDNA amplicon bp","Exon junction","Spanning type","gDNA product bp",
        "gDNA verdict","Downstream of cut nt","Scale","Purification"];
    const rows=[head];
    idx.forEach(i=>{
      const p=Q.picked[i], dTm=Math.abs(p.F.tm-p.R.tm).toFixed(1);
      const span=p.spanning?(fr?"amorce à cheval":"primer spans"):(fr?"amplicon à cheval":"amplicon spans");
      [["FORWARD",p.F,"F"],["REVERSE",p.R,"R"]].forEach(([lab,pr,sfx])=>{
        rows.push([i+1,lab,`${Q.gene}_qPCR${i+1}_${sfx}`,pr.seq,pr.seq.length,
          +pr.tm.toFixed(1),+pr.gc.toFixed(0),+dTm,p.amp,
          `${p.J.leftExon}-${p.J.rightExon}`,span,p.gSize,verdict(p.gSize),
          p.dCut==null?"":p.dCut,"25 nmol",fr?"Dessalé standard":"Standard desalting"]);
      });
    });
    const ctx=[[],
      [fr?"Gène":"Gene",Q.gene],[fr?"Espèce":"Species",Q.species],
      [fr?"Transcrit de référence":"Reference transcript",Q.ref],
      [fr?"Exons":"Exons",Q.nExons],[fr?"Longueur ARNm nt":"mRNA length nt",Q.mlen],
      [fr?"Coupure sur l'ARNm nt":"Cut on mRNA nt",Q.cutM>=0?Q.cutM:(fr?"position intronique":"intronic position")],
      [fr?"sgRNA utilisé":"sgRNA used",Q.spacer||$("qSeq").value],
      [fr?"Chimie":"Chemistry",Q.chem==="probe"?"TaqMan":"SYBR Green"],
      [fr?"Source":"Source","crispr-design.fr"],
      [fr?"Date":"Date",new Date().toISOString().slice(0,10)]];
    const wb=XLSX.utils.book_new();
    const ws=XLSX.utils.aoa_to_sheet(rows.concat(ctx));
    ws["!cols"]=fitCols(rows.concat(ctx));
    XLSX.utils.book_append_sheet(wb,ws,"qPCR");
    try{ XLSX.writeFile(wb,`${Q.gene}_qPCR_primers_${Q.species}.xlsx`); say("stQ","");}
    catch(e){ say("stQ",F().dlBlocked,true); }
  }
}

const VENDORS={
  thermo:{name:"Thermo Fisher — TaqMan",
    url:g=>`https://www.thermofisher.com/taqman/gene-expression/assay/query?keyword=${encodeURIComponent(g)}&productType=ge&productSubtype=ge`},
  qiagen:{name:"Qiagen — GeneGlobe",
    url:g=>`https://geneglobe.qiagen.com/us/search?searchTerm=${encodeURIComponent(g)}`}
};

function renderQpcrCatalogue(Q,fr){
  const V=VENDORS[Q.vendor]||VENDORS.thermo;
  const js=Q.okJunc;
  const rows=js.map(J=>`<tr>
      <td class="seq">${J.left}–${J.right}</td>
      <td class="num-c">${J.dCut==null?"—":"+"+J.dCut}</td>
      <td class="num-c">${J.mPos}</td>
      <td class="seq">${Q.chrom}:${(J.gPos).toLocaleString("en-US")}</td>
      <td class="num-c">${J.intron>=1000?(J.intron/1000).toFixed(1)+" kb":J.intron+" pb"}</td></tr>`).join("");
  $("qOut").innerHTML=`
    <div class="kv" style="margin-top:4px">
      <div>${fr?"Transcrit de référence":"Reference transcript"} <b>${Q.ref}</b></div>
      <div>${Q.nExons} ${fr?"exons":"exons"}</div>
      <div>${fr?"Coupure sur l'ARNm en":"Cut on mRNA at"} <b>${Q.cutM>=0?Q.cutM+" nt":(fr?"position intronique":"intronic")}</b></div>
    </div>
    <h3 style="font-size:14px;margin:16px 0 4px">${fr?`Jonctions acceptables — ${js.length} sur ${Q.nExons-1}`:`Acceptable junctions — ${js.length} of ${Q.nExons-1}`}</h3>
    <p style="color:var(--fg-dim);font-size:13px;margin:0 0 6px">${fr
      ?"Un assay dont la sonde franchit l'une de ces jonctions lit l'ARNm en aval du codon stop prématuré, là où la dégradation par NMD se mesure. Les jonctions situées en amont de la coupure sont exclues."
      :"An assay whose probe spans one of these junctions reads the mRNA downstream of the premature stop, where NMD decay shows. Junctions upstream of the cut are excluded."}</p>
    <div class="well"><table>
      <thead><tr><th>${fr?"Exons":"Exons"}</th><th class="num-c">${fr?"nt après coupure":"nt after cut"}</th><th class="num-c">${fr?"position ARNm":"mRNA position"}</th><th>${fr?"coordonnée génomique":"genomic coordinate"}</th><th class="num-c">${fr?"intron":"intron"}</th></tr></thead>
      <tbody>${rows||`<tr><td colspan="5">${fr?"Aucune jonction en aval de la coupure.":"No junction downstream of the cut."}</td></tr>`}</tbody>
    </table></div>
    <div class="note warn" style="margin-top:14px"><b>${fr?"La numérotation des exons est un piège.":"Exon numbering is a trap."}</b> ${fr
      ?`Les fournisseurs annoncent la jonction d'un assay contre <i>leur</i> transcrit de référence, qui n'est pas forcément le nôtre (${Q.ref}). Pour GSDMD, la même jonction s'appelle 10–11 sur NM_024736.7 et 13–14 sur NM_001166237.1. Fiez-vous à la coordonnée génomique ci-dessus, pas au numéro d'exon.`
      :`Vendors state an assay's junction against <i>their</i> reference transcript, which need not be ours (${Q.ref}). For GSDMD the same junction is called 10–11 on NM_024736.7 and 13–14 on NM_001166237.1. Trust the genomic coordinate above, not the exon number.`}</div>
    <h3 style="font-size:14px;margin:18px 0 4px">${fr?"Critères d'acceptation":"Acceptance criteria"}</h3>
    <ul style="color:var(--fg-dim);font-size:13.5px;margin:0 0 12px;padding-left:19px">
      <li>${fr?"La jonction annoncée figure dans le tableau ci-dessus.":"The stated junction appears in the table above."}</li>
      <li>${fr?"Suffixe <b>_m1</b> de préférence : la sonde franchit une jonction et l'ADN génomique n'est pas détecté. <b>_g1</b> franchit une jonction mais peut amplifier l'ADN génomique, <b>_s1</b> tient dans un seul exon et l'amplifie toujours.":"Prefer the <b>_m1</b> suffix: the probe spans a junction and genomic DNA is not detected. <b>_g1</b> spans a junction but may amplify genomic DNA, <b>_s1</b> sits within one exon and always amplifies it."}</li>
      <li>${fr?"Amplicon de 60 à 150 pb.":"Amplicon between 60 and 150 bp."}</li>
      <li>${fr?"Aucun SNP signalé sous une amorce ou la sonde — critique sur cellules primaires de plusieurs donneurs.":"No SNP flagged under a primer or the probe — critical with primary cells from several donors."}</li>
      <li>${fr?"Le nombre de transcrits couverts est élevé : un assay qui ne voit que quelques isoformes manquera une partie du signal.":"A high transcript coverage: an assay seeing only a few isoforms will miss part of the signal."}</li>
    </ul>
    <div class="row"><a class="btn" href="${V.url(Q.gene)}" target="_blank" rel="noopener">${fr?`Chercher ${Q.gene} chez ${V.name}`:`Search ${Q.gene} at ${V.name}`}</a></div>
    <div class="sorthint">${fr
      ?"Le site ne peut pas interroger ces catalogues en direct : aucun n'expose d'API publique et les requêtes cross-origin vers leurs pages sont refusées. Seuls les fournisseurs dont l'URL de recherche a été testée figurent ici."
      :"The site cannot query these catalogues live: none exposes a public API and cross-origin requests to their pages are refused. Only vendors whose search URL was tested appear here."}</div>`;
}
