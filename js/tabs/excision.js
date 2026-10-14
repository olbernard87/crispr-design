import {bestExon, buildExonModel} from "../bio/model.js";
import {gates, scanPAM} from "../bio/nucleases.js";
import {dimer3, primerStats} from "../bio/primers.js";
import {RC} from "../bio/seq.js";
import {$, say} from "../core/dom.js";
import {F, L} from "../core/i18n.js";
import {S} from "../core/state.js";
import {xlRow} from "../io/export.js";
import {canonSymbol, gencodeTx, jget, locateGene, refseqTx} from "../data/ucsc.js";

export async function designExcision(){
  const fr=S.lang==="fr";
  let gene=$("eGene").value.trim(), species=$("eSpecies").value, deliv=$("eDeliv").value;
  $("eOut").innerHTML="";
  if(!gene){ say("stE",fr?"Renseignez un gène.":"Enter a gene.",true); return; }
  $("goExc").disabled=true;
  try{
    say("stE",fr?"Analyse des exons…":"Analysing exons…");
    const loc=await locateGene(gene,species);
    if(!loc){ say("stE",F().noGene,true); return; }
    const a=Math.max(0,loc.start-8000), b=loc.end+8000;
    let tx=await gencodeTx(gene,species,loc.chrom,a,b);
    let src="GENCODE";
    if(!tx.length){ tx=await refseqTx(gene,species,loc.chrom,a,b); src="RefSeq Curated"; }
    if(!tx.length){ say("stE",F().noCoding,true); return; }
    gene=canonSymbol(tx,gene);
    const m=buildExonModel(tx);
    const want=parseInt($("eExon").value,10);
    const target=isFinite(want)?m.rows.find(e=>e.n===want):bestExon(m.rows);
    if(!target){ say("stE",fr?`Exon ${want} introuvable dans ce transcrit.`:`Exon ${want} not found in this transcript.`,true); return; }
    $("eExon").value=target.n;

    const byPos=m.rows.slice().sort((x,y)=>x.start-y.start);
    const i=byPos.findIndex(e=>e.n===target.n);
    const prev=byPos[i-1], next=byPos[i+1];
    if(!prev||!next){
      say("stE","");
      $("eOut").innerHTML=`<div class="note warn">${fr
        ?`L'exon ${target.n} est le premier ou le dernier du transcrit : il n'a pas deux introns encadrants, l'excision par deux guides ne s'applique pas.`
        :`Exon ${target.n} is the first or last of the transcript: it lacks two flanking introns, so dual-guide excision does not apply.`}</div>`;
      return;
    }
    say("stE",fr?"Récupération des séquences introniques…":"Fetching intron sequences…");
    const winA=Math.max(0,target.start-1100), winB=target.end+1100;
    const j=await jget("/getData/sequence",{genome:species,chrom:loc.chrom,start:winA,end:winB});
    const dna=String(j.dna||"").toUpperCase();

    // Leave at least 80 nt of each intron so the hybrid intron still splices.
    const upLo=Math.max(prev.end+80, target.start-280), upHi=target.start-30;
    const dnLo=target.end+30, dnHi=Math.min(next.start-80, target.end+280);
    const cfg={deliv};
    const collect=(lo,hi)=>{
      const out=[];
      const s=Math.max(0,lo-winA-30), e=Math.min(dna.length,hi-winA+30);
      const sub=dna.slice(s,e);
      let hits=scanPAM(sub,winA+s,lo,hi,(S.cfg&&S.cfg.nuc)||"wt");
      const seen=new Set();
      hits=hits.filter(g=>{const k=g.strand+g.spacer+g.cut;if(seen.has(k))return false;seen.add(k);return true;});
      hits.forEach(g=>{ gates(g,cfg); if(!g.fails.length) out.push(g); });
      return out;
    };
    const L=collect(upLo,upHi), R=collect(dnLo,dnHi);
    if(!L.length||!R.length){
      say("stE","");
      $("eOut").innerHTML=`<div class="note warn">${fr
        ?`Pas assez de guides valides dans les introns encadrants (${L.length} en amont, ${R.length} en aval). Les introns sont peut-être trop courts ou trop répétitifs.`
        :`Not enough valid guides in the flanking introns (${L.length} upstream, ${R.length} downstream). The introns may be too short or too repetitive.`}</div>`;
      return;
    }
    const pairs=[];
    for(const g1 of L) for(const g2 of R){
      const del=g2.cut-g1.cut;
      if(del<150||del>900) continue;
      const hybrid=(g1.cut-prev.end)+(next.start-g2.cut);
      if(hybrid<100) continue;
      const pen=Math.abs(del-(target.len+200))/60
        + Math.abs(g1.gc-55)/12 + Math.abs(g2.gc-55)/12
        + (g1.needG?0.5:0)+(g2.needG?0.5:0);
      pairs.push({g1,g2,del,hybrid,pen});
    }
    if(!pairs.length){
      say("stE","");
      $("eOut").innerHTML=`<div class="note warn">${fr
        ?"Aucune paire ne respecte à la fois la taille de délétion et la longueur minimale d'intron résiduel."
        :"No pair satisfies both the deletion size and the minimum residual intron length."}</div>`;
      return;
    }
    pairs.sort((x,y)=>x.pen-y.pen);
    const picked=[];
    for(const p of pairs){
      // Either cut being distinct is enough: requiring both to differ starves
      // the list when valid intronic guides are scarce.
      if(picked.every(q=>Math.abs(q.g1.cut-p.g1.cut)>=25||Math.abs(q.g2.cut-p.g2.cut)>=25)) picked.push(p);
      if(picked.length===3) break;
    }
    // Screening PCR: one pair outside both cuts, so WT and deleted alleles
    // give two bands on the same gel.
    picked.forEach(p=>{
      const fwdEnd=p.g1.cut-60, revStart=p.g2.cut+60;
      let best=null;
      for(let e=fwdEnd;e>fwdEnd-260;e--){
        for(let Ln=18;Ln<=26;Ln++){
          const st=e-Ln+1; if(st-winA<0) continue;
          const P1=primerStats(dna.slice(st-winA,e-winA+1));
          /* Was a hard 58-64 C window on a Tm that ran ~8 C hot. With the
             corrected nearest-neighbour set that window excluded almost every
             AT-rich flank; primerStats' own acceptable range now governs. */
          if(!P1.ok) continue;
          for(let s2=revStart;s2<revStart+260;s2++){
            for(let L2=18;L2<=26;L2++){
              const e2=s2+L2-1; if(e2-winA>=dna.length) continue;
              const P2=primerStats(RC(dna.slice(s2-winA,e2-winA+1)));
              if(!P2.ok) continue;
              if(Math.abs(P1.tm-P2.tm)>2) continue;
              if(dimer3(P1.seq,P2.seq)) continue;
              const wt=e2-st+1;
              if(wt<500||wt>1400) continue;
              const sc=Math.abs(P1.tm-P2.tm)*3+Math.abs(wt-900)/100;
              if(!best||sc<best.sc) best={F:P1,R:P2,wt,sc};
            }
          }
          if(best) break;
        }
        if(best) break;
      }
      p.pcr=best?{F:best.F,R:best.R,wt:best.wt,mut:best.wt-p.del}:null;
    });
    S.exc={gene,species,src,chrom:loc.chrom,target,prev,next,picked,deliv,nTx:tx.length};
    say("stE","");
    renderExcision();
  }catch(e){ say("stE",F().net+" ("+e.message+")",true); }
  finally{ $("goExc").disabled=false; }
}

export function renderExcision(){
  const E=S.exc; if(!E) return;
  const fr=S.lang==="fr";
  const t=E.target;
  const inFrame=t.cl>0&&!t.mod3;
  const blocks=E.picked.map((p,i)=>{
    const g=(lab,x)=>`<tr><td><b>${lab}</b></td>
      <td class="seq">${x.needG?'<span style="color:var(--warn)">g</span>':''}${x.spacer}</td>
      <td class="seq pam">${x.pam}</td><td class="seq">${x.strand}</td>
      <td class="num-c">${x.gc.toFixed(0)}</td>
      <td class="seq">${E.chrom}:${(x.cut+1).toLocaleString("en-US")}</td></tr>`;
    return `<div class="panel" style="margin-top:14px;background:var(--bg)">
      <h3 style="font-size:14px;margin-bottom:9px">${fr?`Paire n° ${i+1}`:`Pair #${i+1}`} ${i===0?'<span class="chip c-pass">'+(fr?"recommandée":"recommended")+'</span>':''}</h3>
      <div class="well" style="margin-top:0"><table>
        <thead><tr><th></th><th>${fr?"Spacer 20 nt":"Spacer 20 nt"}</th><th>PAM</th><th>${fr?"brin":"strand"}</th><th class="num-c">GC %</th><th>${fr?"coupure":"cut"}</th></tr></thead>
        <tbody>${g(fr?"AMONT":"UPSTREAM",p.g1)}${g(fr?"AVAL":"DOWNSTREAM",p.g2)}</tbody></table></div>
      <div class="kv" style="margin-top:10px">
        <div>${fr?"Délétion":"Deletion"} <b>${p.del} pb</b></div>
        <div>${fr?"Intron résiduel":"Residual intron"} <b>${p.hybrid} pb</b> ${p.hybrid>=150?'<span class="chip c-pass">ok</span>':'<span class="chip c-warn">'+(fr?"court":"short")+'</span>'}</div>
        ${p.pcr?`<div>${fr?"PCR de criblage":"Screening PCR"} <b>${p.pcr.wt} pb</b> ${fr?"sauvage":"WT"} / <b>${p.pcr.mut} pb</b> ${fr?"délété":"deleted"}</div>`:`<div><span class="chip c-warn">${fr?"aucune PCR de criblage trouvée":"no screening PCR found"}</span></div>`}
      </div>
      ${p.pcr?`<div class="well" style="margin-top:10px"><table>
        <thead><tr><th></th><th>${fr?"Amorce de criblage 5′→3′":"Screening primer 5′→3′"}</th><th class="num-c">Tm °C</th><th class="num-c">GC %</th></tr></thead>
        <tbody>
          <tr><td><b>FORWARD</b></td><td class="seq" style="white-space:normal">${p.pcr.F.seq}</td><td class="num-c">${p.pcr.F.tm.toFixed(1)}</td><td class="num-c">${p.pcr.F.gc.toFixed(0)}</td></tr>
          <tr><td><b>REVERSE</b></td><td class="seq" style="white-space:normal">${p.pcr.R.seq}</td><td class="num-c">${p.pcr.R.tm.toFixed(1)}</td><td class="num-c">${p.pcr.R.gc.toFixed(0)}</td></tr>
        </tbody></table></div>`:""}
    </div>`;
  }).join("");
  $("eOut").innerHTML=`
    <div class="kv" style="margin-top:4px">
      <div>${fr?"Exon ciblé":"Target exon"} <b>${t.n}</b> · ${t.len} pb · ${t.cl} pb ${fr?"codantes":"coding"}</div>
      <div>${t.nTx}/${t.nTot} ${fr?"transcrits":"transcripts"} · ${E.src}</div>
      <div>${Math.round(100*t.pos)} % ${fr?"de la CDS":"of CDS"}</div>
    </div>
    ${inFrame?`<div class="note warn"><b>${fr?"Cet exon est un multiple de 3.":"This exon is a multiple of 3."}</b> ${fr
      ?`Sa longueur codante de ${t.cl} pb est divisible par 3 : l'exciser retire des acides aminés sans décaler le cadre de lecture. Vous obtiendrez une protéine raccourcie, potentiellement fonctionnelle, pas un knock-out. Choisissez un exon dont la longueur n'est pas multiple de 3, ou une paire qui en excise deux consécutifs.`
      :`Its coding length of ${t.cl} bp is divisible by 3: excising it removes amino acids without shifting the reading frame. You get a shortened, potentially functional protein, not a knockout. Pick an exon whose length is not a multiple of 3, or a pair excising two consecutive ones.`}</div>`
    :`<div class="note"><b>${fr?"Cadre de lecture décalé.":"Reading frame shifted."}</b> ${fr
      ?`La longueur codante de ${t.cl} pb n'est pas multiple de 3 : l'excision décale le cadre et crée un codon stop prématuré en aval. C'est la configuration recherchée.`
      :`The coding length of ${t.cl} bp is not a multiple of 3: excision shifts the frame and creates a downstream premature stop. This is the configuration you want.`}</div>`}
    ${blocks}
    <div class="note">${fr
      ?`<b>Pourquoi cette stratégie.</b> Un guide unique produit un spectre d'indels dont une partie reste en phase — c'est tout le sens du score out-of-frame. L'excision supprime cette incertitude : l'allèle est soit sauvage, soit délété, et la PCR de criblage le montre directement sur gel. En contrepartie il faut deux nucléofections efficaces simultanées, donc une efficacité globale plus faible, et il reste à vérifier par séquençage que la jonction est bien celle attendue. Les coupures sont placées à au moins 30 pb des bords de l'exon et laissent au moins 80 pb de chaque intron, pour que l'intron hybride résiduel puisse encore être épissé.`
      :`<b>Why this strategy.</b> A single guide yields an indel spectrum, part of it in frame — that is what the out-of-frame score is about. Excision removes that uncertainty: an allele is either wild-type or deleted, and the screening PCR shows it directly on a gel. The cost is that two nucleofections must succeed at once, so overall efficiency is lower, and the junction still has to be confirmed by sequencing. Cuts are placed at least 30 bp from the exon edges and leave at least 80 bp of each intron, so the residual hybrid intron can still be spliced.`}</div>
    <div class="sorthint">${fr
      ?"Spécificité non évaluée : passez chaque spacer par CRISPOR comme pour un guide unique."
      :"Specificity not assessed: run each spacer through CRISPOR as you would a single guide."}</div>
    ${xlRow("excision",fr)}`;
}
