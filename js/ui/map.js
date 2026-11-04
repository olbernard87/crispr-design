/* ui/map.js — the genome diagram. Like ui/render.js it never calls upward;
   clicking an exon announces "exon:choose" and app.js decides what happens. */
const emit=(name,detail)=>document.dispatchEvent(new CustomEvent(name,{detail}));

import {$} from "../core/dom.js";
import {S} from "../core/state.js";
import {coord} from "../core/i18n.js";
import {EXON_PAD} from "../bio/model.js";

export function renderMap(){
  const host=$("geneMap"); if(!host) return;
  if(!S.exons||!S.exons.length){ host.innerHTML=""; return; }
  const fr=S.lang==="fr", minus=S.ref.strand==="-";
  const W=940, pad=12;

  /* ---- track 1: schematic gene model ---- */
  const ex=S.exons.slice().sort((a,b)=>a.n-b.n);
  const INTRON=11, H1=30, y1=16;
  const totalEx=ex.reduce((a,e)=>a+(e.end-e.start),0);
  const avail=W-2*pad-INTRON*(ex.length-1);
  let x=pad; const boxes=[];
  ex.forEach(e=>{
    const w=Math.max(6, avail*((e.end-e.start)/totalEx));
    boxes.push({e,x,w}); x+=w+INTRON;
  });
  const scale=(x-INTRON-pad)>0 ? (W-2*pad)/(x-INTRON-pad) : 1;
  boxes.forEach(b=>{ b.x=pad+(b.x-pad)*scale; b.w=b.w*scale; });

  const sel=S.exon?S.exon.n:null, reco=S.reco;

  /* See exonLabels at the foot of this file. */
  const labelled=exonLabels(boxes,sel,reco);

  const g1=boxes.map(b=>{
    const isSel=b.e.n===sel, isReco=b.e.n===reco;
    const coding=b.e.cl>0;
    const h=coding?H1:H1*0.55, yy=y1+(H1-h)/2;
    const fill=isSel?"var(--accent)":coding?"var(--line-strong)":"var(--line)";
    const lab=labelled.has(b.e.n)?`<text x="${(b.x+b.w/2).toFixed(1)}" y="${y1+H1+13}" text-anchor="middle"
        font-size="10" fill="${isSel?"var(--accent)":"var(--fg-faint)"}" font-weight="${isSel?"700":"400"}">${b.e.n}</text>`:"";
    return `<g><title>${fr?"Exon":"Exon"} ${b.e.n} · ${b.e.end-b.e.start} ${fr?"pb":"bp"} · ${b.e.cl} ${fr?"codantes":"coding"}${isReco?" · "+(fr?"recommandé":"recommended"):""}</title>
      <rect class="exbox" data-exon="${b.e.n}" x="${b.x.toFixed(1)}" y="${yy}" width="${Math.max(2,b.w).toFixed(1)}" height="${h}"
        rx="2" fill="${fill}" stroke="${isReco&&!isSel?"var(--accent)":"none"}" stroke-width="${isReco&&!isSel?2:0}"
        stroke-dasharray="${isReco&&!isSel?"3 2":""}" style="cursor:pointer"/>${lab}</g>`;
  }).join("");
  /* The arrows follow THIS track's own order, which is the transcript's.
     Track 1 sorts by exon number, so exon 1 is leftmost whatever the strand -
     and the arrows pointed LEFT on a minus-strand gene, which is the genomic
     convention. The two in one picture say transcription runs from the last
     exon to the first. Found by an outside review.
     A schematic numbered by exon is transcript-oriented or it is nothing, so
     the arrows point the way the numbers run, and the caption below says in
     words that this track is not in genomic order when the gene is on the
     minus strand - track 2, which is, sits directly under it. */
  const arrows=[];
  for(let ax=pad+22;ax<W-pad;ax+=64){
    arrows.push(`<path d="M${ax-5} ${y1+H1/2-3.5} L${ax+2} ${y1+H1/2} L${ax-5} ${y1+H1/2+3.5}"
        fill="none" stroke="var(--fg-faint)" stroke-width="1.2"/>`);
  }
  const track1=`<svg viewBox="0 0 ${W} ${y1+H1+22}" width="100%" height="${y1+H1+22}" role="img"
      aria-label="${fr?"Modèle du gène, exons numérotés":"Gene model, numbered exons"}">
    <line x1="${pad}" y1="${y1+H1/2}" x2="${W-pad}" y2="${y1+H1/2}" stroke="var(--line-strong)" stroke-width="1.4"/>
    ${arrows.join("")}${g1}</svg>`;

  /* ---- track 2: chosen exon at true scale, with guides ---- */
  let track2="", legend="";
  if(S.exon&&S.seq){
    const e=S.exon, a0=S.seqStart, b0=S.seqStart+S.seq.length;
    const H2=130, exY=56, exH=20;
    const X=g=>pad+(W-2*pad)*((g-a0)/(b0-a0));
    const gs=S.guides||[];
    // finalRank is the field the results table ranks on: it is set only for
    // guides that cleared the off-target gates. Array order is not the ranking
    // and using it highlighted rejected guides.
    const topN=(S.cfg&&S.cfg.n)||3;
    const rankOf=new Map((S.final||[]).filter(g=>g.finalRank).map(g=>[g.spacer,g.finalRank]));
    /* A guide the off-target gate rejected is "écarté" in the step-5 table, so
       it has to be red here too. It used to stay grey - the same colour as a
       guide nobody has judged yet - which made the map disagree with the table
       it sits under. */
    const gateOut=new Set((S.final||[]).filter(g=>g.gateFail).map(g=>g.spacer));
    const n={top:0,fin:0,dead:0,cand:0};
    const marks=gs.map(g=>{
      const gx=X(g.cut), up=g.strand==="+";
      const fRank=rankOf.get(g.spacer)||0;
      const isFinal=fRank>0, isTop=isFinal&&fRank<=topN;
      const dead=!isFinal&&((g.fails&&g.fails.length)||gateOut.has(g.spacer));
      if(isTop) n.top++; else if(isFinal) n.fin++; else if(dead) n.dead++; else n.cand++;
      const col=isTop?"var(--accent)":isFinal?"var(--pass)":dead?"var(--fail)":"var(--fg-faint)";
      const len=isTop?22:isFinal?16:10, w=isTop?2.6:isFinal?1.8:1.1;
      const y0=up?exY-2:exY+exH+2, y2=up?y0-len:y0+len;
      const head=isTop?`<circle cx="${gx.toFixed(1)}" cy="${y2}" r="3.2" fill="${col}"/>`:"";
      const why=(g.fails||[]).concat(g.warns||[]).concat(gateOut.has(g.spacer)?["G1"]:[]);
      const state=dead?" · "+(fr?"écarté":"rejected")+(why.length?" ("+why.join(",")+")":"")
                 :isTop?" · "+(fr?"retenu n° ":"kept #")+fRank
                 :isFinal?" · "+(fr?"classé n° ":"ranked #")+fRank
                 :"";
      return `<g><title>${g.spacer} ${g.pam} · ${fr?"brin":"strand"} ${g.strand} · ${fr?"coupure":"cut"} ${coord(g.cut+1)}${state}</title>
        <line x1="${gx.toFixed(1)}" y1="${y0}" x2="${gx.toFixed(1)}" y2="${y2}" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>${head}</g>`;
    }).join("");
    const exX=X(e.start), exW=Math.max(3,X(e.end)-X(e.start));
    const csX=X(Math.max(e.start,S.ref.cdsStart)), ceX=X(Math.min(e.end,S.ref.cdsEnd));
    const kb=n=>coord(n);
    track2=`<svg viewBox="0 0 ${W} ${H2}" width="100%" height="${H2}" role="img"
        aria-label="${fr?"Exon ciblé à l'échelle, avec les guides":"Target exon to scale, with guides"}">
      <line x1="${pad}" y1="${exY+exH/2}" x2="${W-pad}" y2="${exY+exH/2}" stroke="var(--line)" stroke-width="1.2"/>
      <rect x="${exX.toFixed(1)}" y="${exY}" width="${exW.toFixed(1)}" height="${exH}" rx="2" fill="var(--accent-soft)" stroke="var(--accent)" stroke-width="1.2"/>
      ${ceX>csX?`<rect x="${csX.toFixed(1)}" y="${exY+3}" width="${(ceX-csX).toFixed(1)}" height="${exH-6}" fill="var(--accent)" opacity="0.28"/>`:""}
      <text x="${pad}" y="${H2-6}" font-size="10" fill="var(--fg-faint)">${S.ref.chrom}:${kb(a0+1)}</text>
      <text x="${W-pad}" y="${H2-6}" text-anchor="end" font-size="10" fill="var(--fg-faint)">${kb(b0)}</text>
      <text x="${(exX+exW/2).toFixed(1)}" y="${exY+exH-6}" text-anchor="middle" font-size="10.5" font-weight="600" fill="var(--accent)">${fr?"exon":"exon"} ${e.n}</text>
      <text x="${pad}" y="14" font-size="10" fill="var(--fg-faint)">${fr?"brin +":"+ strand"}</text>
      <text x="${pad}" y="${H2-20}" font-size="10" fill="var(--fg-faint)">${fr?"brin −":"− strand"}</text>
      ${marks}</svg>`;

    /* The legend lists the states that are actually drawn, with how many ticks
       carry each one. Measured on HMMR exon 7 before the ranking step: 14 of
       14 ticks were grey, while the legend advertised four colours - three of
       them unreachable until a CRISPOR table has been ranked, because
       finalRank and gateFail are set nowhere else (io/crispor.js). A legend
       naming colours that are not on screen reads as a broken diagram.
       <i>, not <span>: `.legend i` is an inline-flex row with gap:5px, which
       is what separates a swatch from its label. Using <span> here glued the
       colour bars to the text. */
    const swatches=[
      ["var(--accent)",   fr?"retenu":"kept",       n.top],
      ["var(--pass)",     fr?"classé":"ranked",     n.fin],
      ["var(--fg-faint)", fr?"candidat":"candidate", n.cand],
      ["var(--fail)",     fr?"écarté":"rejected",   n.dead]
    ].filter(r=>r[2]>0)
     .map(([c,l,k])=>`<i><span class="bar" style="background:${c}"></span>${l} (${k})</i>`)
     .join("");
    const pending=!rankOf.size
      ? `<i>${fr?"« retenu » et « classé » n'apparaissent qu'après le classement final"
              :"“kept” and “ranked” only appear after the final ranking"}</i>`
      : "";
    legend=`<div class="legend">${swatches}
    <i>${fr?"au-dessus = brin +, en dessous = brin −":"above = + strand, below = − strand"}</i>${pending}</div>`;
  }


  host.innerHTML=`<div class="well" style="padding:4px 6px 2px">${track1}</div>
    <div class="sorthint"><span data-tipkey="g.map" tabindex="0">${fr?"Modèle du gène — longueur des exons proportionnelle entre eux, introns à largeur fixe. Cliquez un exon pour le cibler."
                             :"Gene model — exon lengths proportional to each other, introns at fixed width. Click an exon to target it."}</span>${minus?`<span> ${fr
      ?"Lu dans le sens du transcrit, de gauche à droite : ce gène est sur le brin −, donc l'exon 1 est à la coordonnée génomique la PLUS HAUTE. La piste du dessous, elle, est en coordonnées génomiques."
      :"Read in transcript order, left to right: this gene is on the − strand, so exon 1 sits at the HIGHEST genomic coordinate. The track below is in genomic coordinates."}</span>`:""}</div>
    ${track2?`<div class="well" style="padding:4px 6px 2px;margin-top:10px">${track2}</div>
    <div class="sorthint">${fr?`Exon ciblé à l'échelle réelle, avec ${EXON_PAD} pb de part et d'autre. Chaque trait est un site de coupure.`
                             :`Target exon at true scale, with ${EXON_PAD} bp either side. Each tick is a cut site.`}</div>${legend}`:""}`;

  host.querySelectorAll(".exbox").forEach(r=>{
    r.onclick=()=>{const n=+r.getAttribute("data-exon"); if(n&&(!S.exon||S.exon.n!==n)) emit("exon:choose",{n});};
  });
}

/* Which exon numbers get printed under the gene model, and why this is a
   function of its own.
   The old rule was "the box is wider than 16 px, or it is the selected or
   recommended exon", which silently erased the number of every short exon:
   TP53 exon 3 is 22 bp, drew a 7 px box, and sat on the diagram with no
   number under it - on a diagram whose only job is to say which exon is
   which. Box width was never the real constraint. What stops a number being
   printed is ANOTHER number already occupying that space, so that is what is
   tested here: labels are placed in priority order - selected first, then
   recommended, then left to right - and one is dropped only when it would
   actually collide with a label already placed. A lone short exon between
   two long ones keeps its number; a run of short exons still drops some,
   which is the only case where dropping was ever right.
   CH is half the advance width of one digit at font-size 10 in IBM Plex
   Sans. Measured in Chrome through getComputedTextLength: "1" and "8" both
   advance 6.02 px, "11" and "27" both 12.01 px - Plex's digits are tabular,
   so one half-width covers every number. LGAP is the clear space two
   neighbouring labels must keep between them.
   Exported because this is pure geometry: proving it through a rendered SVG
   would need a browser fixture carrying a short exon between two long ones,
   a long way from the thing being measured. */
export function exonLabels(boxes,sel,reco,CH=3.0,LGAP=2){
  const placed=[], labelled=new Set();
  const free=(cx,hw)=>!placed.some(([l,r])=>cx-hw<r+LGAP&&cx+hw>l-LGAP);
  boxes.map((b,i)=>({b,i}))
    .sort((a,b)=>{
      const rank=o=>o.b.e.n===sel?0:o.b.e.n===reco?1:2;
      return rank(a)-rank(b)||a.i-b.i;
    })
    .forEach(({b})=>{
      const cx=b.x+b.w/2, hw=String(b.e.n).length*CH+1;
      if(free(cx,hw)){ placed.push([cx-hw,cx+hw]); labelled.add(b.e.n); }
    });
  return labelled;
}
