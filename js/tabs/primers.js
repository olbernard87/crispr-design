import {dimer3, primerStats} from "../bio/primers.js";
import {RC} from "../bio/seq.js";
import {$, say} from "../core/dom.js";
import {F, L} from "../core/i18n.js";
import {S} from "../core/state.js";
import {xlRow} from "../io/export.js";
import {jget, locateGene} from "../data/ucsc.js";

export async function designPrimers(){
  const fr=S.lang==="fr";
  const gene=$("pGene").value.trim();
  const species=$("pSpecies").value;
  const pol=$("pPol").value;
  const raw=$("pSeq").value.toUpperCase().replace(/[^ACGT]/g,"");
  $("pOut").innerHTML="";
  if(!gene){ say("stP",fr?"Renseignez un gène.":"Enter a gene.",true); return; }
  if(raw.length<20){ say("stP",fr?`sgRNA trop court : ${raw.length} nt, 20 minimum.`:`sgRNA too short: ${raw.length} nt, 20 required.`,true); return; }
  const spacer=raw.slice(0,20);
  $("goPrimers").disabled=true;
  try{
    say("stP",fr?`Localisation du sgRNA dans ${gene}…`:`Locating the sgRNA in ${gene}…`);
    const loc=await locateGene(gene,species);
    if(!loc){ say("stP",F().noGene,true); return; }
    const winA=Math.max(0,loc.start-3000), winB=loc.end+3000;
    const j=await jget("/getData/sequence",{genome:species,chrom:loc.chrom,start:winA,end:winB});
    const dna=String(j.dna||"").toUpperCase();
    const f=dna.indexOf(spacer), r=dna.indexOf(RC(spacer));
    if(f<0&&r<0){
      say("stP","");
      $("pOut").innerHTML=`<div class="note warn">${fr
        ?`<b>sgRNA absent de ${gene}.</b> Impossible de placer la coupure, donc impossible de dessiner l'amplicon. Vérifiez le gène, l'espèce et la séquence.`
        :`<b>sgRNA not found in ${gene}.</b> The cut cannot be placed, so no amplicon can be designed. Check the gene, species and sequence.`}</div>`;
      return;
    }
    const plus=f>=0, pos=plus?f:r;
    const cut=plus?pos+17:pos+2;                 // index inside dna
    const gA=plus?pos:pos-3, gB=plus?pos+22:pos+19;   // guide + PAM footprint, to avoid
    say("stP",fr?"Calcul des primers…":"Computing primers…");

    const cands=[];
    // Forward primer: 3' end 150–350 bp before the cut.
    for(let e=cut-350;e<=cut-150;e++){
      for(let L=18;L<=27;L++){
        const st=e-L+1;
        if(st<0) continue;
        if(!(e<gA||st>gB)) continue;
        const p=primerStats(dna.slice(st,e+1));
        if(p.ok){ p.start=st; p.end=e; cands.push(p); }
      }
    }
    const revs=[];
    // Reverse primer: 3' end 250–550 bp after the cut.
    for(let a=cut+250;a<=cut+550;a++){
      for(let L=18;L<=27;L++){
        const b=a+L-1;
        if(b>=dna.length) continue;
        if(!(b<gA||a>gB)) continue;
        const p=primerStats(RC(dna.slice(a,b+1)));
        if(p.ok){ p.start=a; p.end=b; revs.push(p); }
      }
    }
    if(!cands.length||!revs.length){
      say("stP","");
      $("pOut").innerHTML=`<div class="note warn">${fr
        ?"Aucun primer ne satisfait les critères dans cette fenêtre. La région est probablement trop répétitive ou trop riche en AT."
        :"No primer meets the criteria in this window. The region is probably too repetitive or too AT-rich."}</div>`;
      return;
    }
    const pairs=[];
    for(const F2 of cands) for(const R2 of revs){
      const dTm=Math.abs(F2.tm-R2.tm);
      if(dTm>2) continue;
      const amp=R2.end-F2.start+1;
      if(amp<450||amp>900) continue;
      if(dimer3(F2.seq,R2.seq)) continue;
      const toCut=cut-F2.start;                      // Sanger read reaches the cut here
      const after=amp-toCut;
      if(toCut<170||toCut>320) continue;
      if(after<280) continue;
      const pen = dTm*3
        + Math.abs((F2.tm+R2.tm)/2-61)*2
        + Math.abs(toCut-230)/20
        + Math.abs(amp-650)/60
        + (F2.clamp?0:1)+(R2.clamp?0:1)
        + (F2.run>=4?1.5:0)+(R2.run>=4?1.5:0)
        + (F2.last5>3?1:0)+(R2.last5>3?1:0);
      pairs.push({F:F2,R:R2,amp,toCut,after,dTm,pen});
    }
    if(!pairs.length){
      say("stP","");
      $("pOut").innerHTML=`<div class="note warn">${fr
        ?"Aucune paire ne satisfait toutes les contraintes simultanément. Élargissez la fenêtre ou acceptez un écart de Tm plus grand."
        :"No pair satisfies every constraint at once. Widen the window or accept a larger Tm difference."}</div>`;
      return;
    }
    pairs.sort((a,b)=>a.pen-b.pen);

    /* Pairs 2 and 3 exist to be fallbacks, so they have to fail independently
       of pair 1. A 25 bp offset — the old rule — only just clears a ~22 nt
       footprint: it dodges a single SNP under a primer, but a repeat, a GC
       block or any awkward stretch is wider than that and takes all three
       pairs down together. Ask for real separation first and give up ground
       only as far as the Sanger window allows, then report what was achieved
       instead of presenting near-duplicates as backups. */
    const take=sep=>{
      const out=[];
      for(const p of pairs){
        if(out.every(q=>Math.abs(q.F.start-p.F.start)>=sep&&Math.abs(q.R.end-p.R.end)>=sep)) out.push(p);
        if(out.length===3) break;
      }
      return out;
    };
    /* Two genuinely independent pairs beat three variants of one amplicon, so
       independence is settled before count: take the most pairs available at a
       separation that still means something (>=45 bp), and only drop below that
       when it cannot even yield a second pair — one pair is no fallback at all. */
    let picked=[];
    for(const sep of [80,60,45]){
      const got=take(sep);
      if(got.length>picked.length) picked=got;
      if(picked.length===3) break;
    }
    if(picked.length<2){
      for(const sep of [30,25]){
        const got=take(sep);
        if(got.length>picked.length) picked=got;
        if(picked.length===3) break;
      }
    }
    // Separation actually obtained, which can exceed the threshold that found it.
    const sepReal=picked.length<2 ? null : Math.min(...picked.flatMap((a,i)=>
      picked.slice(i+1).map(b=>Math.min(Math.abs(a.F.start-b.F.start),Math.abs(a.R.end-b.R.end)))));
    // Below ~45 bp the footprints are adjacent rather than apart: same region,
    // same risk. Those are variants of one amplicon, not independent options.
    const independent=sepReal!=null&&sepReal>=45;

    S.primers={gene,species,chrom:loc.chrom,winA,cut,plus,spacer,pol,picked,sep:sepReal,independent};
    say("stP","");
    renderPrimers();
  }catch(e){ say("stP",F().net+" ("+e.message+")",true); }
  finally{ $("goPrimers").disabled=false; }
}

export function renderPrimers(){
  const P=S.primers; if(!P) return;
  const fr=S.lang==="fr";
  const esc=s=>String(s).replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]));
  const blocks=P.picked.map((p,i)=>{
    const ta=Math.round(Math.min(p.F.tm,p.R.tm)+(P.pol==="q5"?3:1));
    const ext=Math.max(15,Math.round(p.amp/1000*30));
    const row=(lab,pr,dir)=>`<tr>
      <td><b>${lab}</b><br><span class="meta" style="font-size:11px;color:var(--fg-faint)">${dir}</span></td>
      <td class="seq" style="white-space:normal">${esc(pr.seq)}</td>
      <td class="num-c">${pr.seq.length}</td>
      <td class="num-c">${pr.tm.toFixed(1)}</td>
      <td class="num-c">${pr.gc.toFixed(0)}</td>
      <td>${pr.clamp?'<span class="chip c-pass">GC clamp</span>':'<span class="chip c-mut">'+(fr?"pas de clamp":"no clamp")+'</span>'}
          ${pr.run>=4?'<span class="chip c-warn">'+(fr?`répétition ${pr.run}`:`run of ${pr.run}`)+'</span>':''}</td></tr>`;
    return `<div class="panel" style="margin-top:14px;background:var(--bg)">
      <h3 style="font-size:14px;margin-bottom:9px">${fr?`Paire n° ${i+1}`:`Pair #${i+1}`} ${i===0?'<span class="chip c-pass">'+(fr?"recommandée":"recommended")+'</span>':''}</h3>
      <div class="well" style="margin-top:0"><table>
        <thead><tr><th></th><th>${fr?"Séquence 5′→3′":"Sequence 5′→3′"}</th><th class="num-c">nt</th><th class="num-c">Tm °C</th><th class="num-c">GC %</th><th></th></tr></thead>
        <tbody>
          ${row("FORWARD",p.F,fr?"amorce de séquençage":"sequencing primer")}
          ${row("REVERSE",p.R,fr?"brin opposé":"opposite strand")}
        </tbody></table></div>
      <div class="kv" style="margin-top:10px">
        <div>${fr?"Amplicon":"Amplicon"} <b>${p.amp} pb</b></div>
        <div>${fr?"Coupure à":"Cut at"} <b>${p.toCut} pb</b> ${fr?"du forward":"from the forward"}</div>
        <div>${fr?"Trace après coupure":"Trace after cut"} <b>${p.after} pb</b></div>
        <div>ΔTm <b>${p.dTm.toFixed(1)} °C</b></div>
        <div>${fr?"Hybridation":"Annealing"} <b>${ta} °C</b></div>
      </div>
      <div class="sorthint">${fr
        ?`Cyclage ${P.pol==="q5"?"Q5":"Phusion"} : 98 °C 30 s → 35× [98 °C 10 s, ${ta} °C 20 s, 72 °C ${ext} s] → 72 °C 2 min. Séquencer avec le primer FORWARD.`
        :`${P.pol==="q5"?"Q5":"Phusion"} cycling: 98 °C 30 s → 35× [98 °C 10 s, ${ta} °C 20 s, 72 °C ${ext} s] → 72 °C 2 min. Sequence with the FORWARD primer.`}</div>
    </div>`;
  }).join("");
  const p1=P.picked[0];
  const ucsc=`https://genome.ucsc.edu/cgi-bin/hgPcr?db=${P.species}&wp_target=genome&wp_f=${p1.F.seq}&wp_r=${p1.R.seq}&wp_size=4000&wp_perfect=15&wp_good=15`;
  $("pOut").innerHTML=`
    <div class="kv" style="margin-top:4px">
      <div>${fr?"Coupure":"Cut"} <b>${P.chrom}:${(P.winA+P.cut+1).toLocaleString("en-US")}</b></div>
      <div>${fr?"sgRNA sur le brin":"sgRNA on strand"} <b>${P.plus?"+":"−"}</b></div>
      <div>${P.picked.length} ${fr?"paires proposées":"pairs proposed"}</div>
    </div>
    ${P.picked.length<2?"":`<div class="note${P.independent?"":" warn"}" style="margin-top:12px">${
      P.independent
      ? (fr?`<b>Paires indépendantes.</b> Les sites d'hybridation sont séparés d'au moins <b>${P.sep} pb</b>, donc les paires n° 2 et 3 ne s'appuient pas sur la même séquence que la n° 1. Si la première échoue à cause d'un SNP, d'une répétition ou d'un bloc GC sous une amorce, les suivantes sont de vraies solutions de repli.`
           :`<b>Independent pairs.</b> The annealing sites are at least <b>${P.sep} bp</b> apart, so pairs 2 and 3 do not rest on the same sequence as pair 1. If the first fails because of a SNP, a repeat or a GC block under a primer, the others are genuine fallbacks.`)
      : (fr?`<b>Ce sont des variantes, pas des solutions de repli.</b> La fenêtre de lecture Sanger impose la position des amorces, et il n'y reste que <b>${P.sep} pb</b> d'écart entre les sites d'hybridation : les trois paires couvrent presque le même amplicon. Si la n° 1 échoue pour une raison liée à la région — répétition, bloc GC, SNP du donneur — les deux autres échoueront probablement aussi. Pour un vrai repli, visez une autre coupure ou passez par une amorce externe.`
           :`<b>These are variants, not fallbacks.</b> The Sanger read window fixes where the primers can sit, and only <b>${P.sep} bp</b> separate the annealing sites: all three pairs cover nearly the same amplicon. If pair 1 fails for a reason tied to the region — a repeat, a GC block, a donor SNP — the other two will very likely fail too. For a real fallback, target another cut site or move to an external primer.`)}</div>`}
    ${blocks}
    <div class="note">${fr
      ?`<b>Avant de commander.</b> Vérifiez la spécificité de la paire n° 1 avec <a href="${ucsc}" target="_blank" rel="noopener">UCSC In-Silico PCR</a> : une seule bande attendue. Commandez en dessalé standard, échelle 25 nmol. Après PCR, contrôle sur gel 1–1,5 %, purification ExoSAP-IT ou colonne, puis Sanger avec le FORWARD. Analysez les deux traces, éditée et contrôle, dans ICE ou TIDE avec le sgRNA. Pour un knock-out par indels, une trace Sanger suffit ; pour l'édition de base ou prime, elle ne suffit pas et il faut un séquençage d'amplicon analysé par <a href="https://crispresso.pinellolab.partners.org/" target="_blank" rel="noopener">CRISPResso2</a>.`
      :`<b>Before ordering.</b> Check pair #1 specificity with <a href="${ucsc}" target="_blank" rel="noopener">UCSC In-Silico PCR</a>: a single band is expected. Order standard desalted, 25 nmol scale. After PCR, check on a 1–1.5% gel, purify with ExoSAP-IT or a column, then Sanger with the FORWARD primer. Analyse both traces, edited and control, in ICE or TIDE with the sgRNA. For an indel knockout a Sanger trace is enough; for base or prime editing it is not, and you need amplicon sequencing analysed with <a href="https://crispresso.pinellolab.partners.org/" target="_blank" rel="noopener">CRISPResso2</a>.`}</div>
    <div class="sorthint">${fr
      ?"Tm calculée par la formule de Primer3 PRIMER_TM_FORMULA=0 (Breslauer 1986, correction saline de Schildkraut ; Rychlik, Spencer & Rhoads, NAR 1990), à 50 mM de sel et 50 nM d'oligo."
      :"Tm computed with Primer3's PRIMER_TM_FORMULA=0 (Breslauer 1986, Schildkraut salt correction; Rychlik, Spencer & Rhoads, NAR 1990), at 50 mM salt and 50 nM oligo."}</div>
    ${xlRow("primers",fr)}`;
}
