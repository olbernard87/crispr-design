import {buildCds, buildExonModel} from "../bio/model.js";
import {gates} from "../bio/nucleases.js";
import {GC, RC} from "../bio/seq.js";
import {$, say} from "../core/dom.js";
import {F} from "../core/i18n.js";
import {S} from "../core/state.js";
import {xlRow} from "../io/export.js";
import {canonSymbol, gencodeTx, jget, locateGene, refseqTx} from "../data/ucsc.js";

const BE_WINDOW={cbe:[4,8],abe:[4,9]};

const PAM_RX={NGG:/^.GG$/,NG:/^.G./,NRN:/^.[AG]./};

export function pamOk(p,kind){ const rx=PAM_RX[kind]; return !!p&&p.length===3&&rx.test(p); }

export async function designBase(){
  const fr=S.lang==="fr";
  let gene=$("bGene").value.trim(), species=$("bSpecies").value;
  const strat=$("bStrat").value, editor=$("bEditor").value, pamKind=$("bPam").value;
  $("bOut").innerHTML="";
  if(!gene){ say("stB",fr?"Renseignez un gène.":"Enter a gene.",true); return; }
  if(strat==="istop"&&editor!=="cbe"){
    say("stB",fr?"iSTOP exige un CBE : seule la conversion C vers T crée un codon stop."
                :"iSTOP requires a CBE: only C to T creates a stop codon.",true); return;
  }
  $("goBase").disabled=true;
  try{
    say("stB",fr?"Analyse du gène…":"Analysing the gene…");
    const loc=await locateGene(gene,species);
    if(!loc){ say("stB",F().noGene,true); return; }
    const a=Math.max(0,loc.start-8000), b=loc.end+8000;
    let tx=await gencodeTx(gene,species,loc.chrom,a,b);
    if(!tx.length) tx=await refseqTx(gene,species,loc.chrom,a,b);
    if(!tx.length){ say("stB",F().noCoding,true); return; }
    gene=canonSymbol(tx,gene);
    const m=buildExonModel(tx), ref=m.ref;
    const j=await jget("/getData/sequence",{genome:species,chrom:loc.chrom,start:a,end:b});
    const dna=String(j.dna||"").toUpperCase();
    say("stB",fr?"Recherche des cibles éditables…":"Searching editable targets…");

    // Candidate bases to convert: {g (genomic), strand of the edited base, label}
    const cands=[];
    if(strat==="istop"){
      const C=buildCds(ref,m.rows,dna,a);
      const plusGene=!C.minus;
      for(let i=0;i+2<C.seq.length;i+=3){
        const cod=C.seq.slice(i,i+3);
        const aaN=i/3+1;
        const push=(off,strandOfC,res)=>{
          const mp=C.map[i+off]; if(!mp) return;
          cands.push({g:mp.g,exon:mp.exon,aa:aaN,cdsIdx:i+off,
            strand: strandOfC==="sense" ? (plusGene?"+":"-") : (plusGene?"-":"+"),
            label:`${cod} → ${res}`, kind:"istop", res});
        };
        if(cod==="CAA") push(0,"sense","TAA");
        else if(cod==="CAG") push(0,"sense","TAG");
        else if(cod==="CGA") push(0,"sense","TGA");
        else if(cod==="TGG"){ push(2,"anti","TGA"); push(1,"anti","TAG"); }
      }
    }else{
      // Splice donor GT at each exon end, acceptor AG at each exon start.
      const byPos=m.rows.slice().sort((x,y)=>x.start-y.start);
      byPos.forEach((e,k)=>{
        const addSite=(g1,g2,what)=>{
          for(const g of [g1,g2]){
            const ch=dna[g-a]; if(!ch) continue;
            if(editor==="cbe"&&ch==="C") cands.push({g,exon:e.n,strand:"+",kind:"splice",label:what+" C→T"});
            if(editor==="cbe"&&ch==="G") cands.push({g,exon:e.n,strand:"-",kind:"splice",label:what+" G→A (antisens)"});
            if(editor==="abe"&&ch==="A") cands.push({g,exon:e.n,strand:"+",kind:"splice",label:what+" A→G"});
            if(editor==="abe"&&ch==="T") cands.push({g,exon:e.n,strand:"-",kind:"splice",label:what+" T→C (antisens)"});
          }
        };
        if(k>0) addSite(e.start-2,e.start-1,fr?"accepteur AG":"acceptor AG");
        if(k<byPos.length-1) addSite(e.end,e.end+1,fr?"donneur GT":"donor GT");
      });
    }
    if(!cands.length){
      say("stB","");
      $("bOut").innerHTML=`<div class="note warn">${fr
        ?"Aucune base convertible trouvée pour cette stratégie dans ce gène."
        :"No convertible base found for this strategy in this gene."}</div>`;
      return;
    }
    // For each candidate, find protospacers placing it inside the window.
    const [w1,w2]=BE_WINDOW[editor];
    const tgtBase=editor==="cbe"?"C":"A";
    const hits=[];
    cands.forEach(c=>{
      for(let pos=w1;pos<=w2;pos++){
        // protospacer runs 5'->3' on c.strand; the edited base sits at `pos`
        let spacer,pam,protoStart;
        if(c.strand==="+"){
          protoStart=c.g-(pos-1);
          spacer=dna.slice(protoStart-a,protoStart-a+20);
          pam=dna.slice(protoStart-a+20,protoStart-a+23);
        }else{
          const end=c.g+(pos-1);
          spacer=RC(dna.slice(end-a-19,end-a+1));
          pam=RC(dna.slice(end-a-22,end-a-19));
        }
        if(!spacer||spacer.length!==20||/[^ACGT]/.test(spacer)) continue;
        if(!pamOk(pam,pamKind)) continue;
        if(spacer[pos-1]!==tgtBase) continue;
        const win=spacer.slice(w1-1,w2);
        const bys=[];
        for(let k=0;k<win.length;k++){
          const p=w1+k;
          if(win[k]===tgtBase&&p!==pos) bys.push(p);
        }
        const g={spacer,pam,strand:c.strand,cut:c.g,gc:GC(spacer),fails:[]};
        gates(g,{deliv:"u6"});
        hits.push({...c,spacer,pam,pos,bystanders:bys,gc:g.gc,fails:g.fails,warns:g.warns||[],needG:!!g.needG,
          exonRow:m.rows.find(e=>e.n===c.exon)});
      }
    });
    const clean=hits.filter(h=>!h.fails.length);
    if(!clean.length){
      say("stB","");
      $("bOut").innerHTML=`<div class="note warn">${fr
        ?`${cands.length} bases convertibles trouvées, mais aucune n'est accessible avec un PAM ${pamKind} dans la fenêtre d'édition. Essayez un PAM élargi (SpG ou SpRY).`
        :`${cands.length} convertible bases found, but none is reachable with an ${pamKind} PAM inside the editing window. Try a relaxed PAM (SpG or SpRY).`}</div>`;
      return;
    }
    clean.sort((x,y)=>
      x.bystanders.length-y.bystanders.length ||
      Math.abs(x.pos-6)-Math.abs(y.pos-6) ||
      ((y.exonRow?y.exonRow.score:0)-(x.exonRow?x.exonRow.score:0)));
    S.base={gene,species,strat,editor,pamKind,chrom:loc.chrom,ref:ref.name,
            nCand:cands.length,hits:clean.slice(0,12)};
    say("stB","");
    renderBase();
  }catch(e){ say("stB",F().net+" ("+e.message+")",true); }
  finally{ $("goBase").disabled=false; }
}

export function renderBase(){
  const B=S.base; if(!B) return;
  const fr=S.lang==="fr";
  const [w1,w2]=BE_WINDOW[B.editor];
  const rows=B.hits.map((h,i)=>{
    const e=h.exonRow;
    const nmd=e&&e.nmdRisk;
    const hi=h.spacer.split("").map((ch,k)=>{
      const p=k+1;
      if(p===h.pos) return `<b style="color:var(--pass)">${ch}</b>`;
      if(h.bystanders.includes(p)) return `<span style="color:var(--fail)">${ch}</span>`;
      if(p>=w1&&p<=w2) return `<span style="color:var(--fg-dim)">${ch}</span>`;
      return ch;
    }).join("");
    return `<tr>
      <td class="num-c">${i+1}</td>
      <td class="seq">${h.needG?'<span style="color:var(--warn)">g</span>':''}${hi}</td>
      <td class="seq pam">${h.pam}</td>
      <td class="seq">${h.strand}</td>
      <td class="num-c">${h.pos}</td>
      <td>${h.bystanders.length?`<span class="chip c-fail">${h.bystanders.length} (${h.bystanders.join(",")})</span>`:`<span class="chip c-pass">${fr?"aucun":"none"}</span>`}</td>
      <td class="seq">${h.label}</td>
      <td class="num-c">${h.aa||"—"}</td>
      <td>${fr?"ex.":"ex."} ${h.exon}${nmd?` <span class="chip c-fail">NMD</span>`:""}</td>
      <td class="num-c">${h.gc.toFixed(0)}</td></tr>`;
  }).join("");
  const head=fr
    ?["#","Spacer 20 nt","PAM","Brin","Pos.","Bystanders","Effet","aa","Exon","GC %"]
    :["#","Spacer 20 nt","PAM","Strand","Pos.","Bystanders","Effect","aa","Exon","GC %"];
  $("bOut").innerHTML=`
    <div class="kv" style="margin-top:4px">
      <div>${fr?"Transcrit":"Transcript"} <b>${B.ref}</b></div>
      <div>${B.nCand} ${fr?"bases convertibles":"convertible bases"}</div>
      <div>${fr?"Fenêtre d'édition":"Editing window"} <b>${w1}–${w2}</b></div>
      <div>${B.editor==="cbe"?"CBE C→T":"ABE A→G"} · PAM ${B.pamKind}</div>
    </div>
    <div class="well"><table><thead><tr>${head.map(h=>`<th>${h}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>
    <div class="legend">
      <i><b style="color:var(--pass)">X</b> ${fr?"base cible":"target base"}</i>
      <i><span style="color:var(--fail)">X</span> ${fr?"bystander — converti aussi":"bystander — also converted"}</i>
      <i><span style="color:var(--fg-dim)">X</span> ${fr?"reste de la fenêtre":"rest of the window"}</i>
    </div>
    <div class="note">${fr
      ?`<b>Pourquoi cette voie.</b> Aucune cassure double brin, donc pas de spectre d'indels à mesurer, pas de délétions larges ni de translocations, et une efficacité qui ne dépend pas de la réparation. En contrepartie, le résultat dépend entièrement de la fenêtre : tout ${B.editor==="cbe"?"C":"A"} supplémentaire entre les positions ${w1} et ${w2} sera converti lui aussi. Préférez une cible sans bystander, ou vérifiez que les bystanders tombent sur des positions silencieuses.`
      :`<b>Why this route.</b> No double-strand break, so no indel spectrum to measure, no large deletions or translocations, and an efficiency that does not depend on repair. In exchange the outcome rests entirely on the window: every extra ${B.editor==="cbe"?"C":"A"} between positions ${w1} and ${w2} is converted as well. Prefer a target with no bystander, or check that bystanders fall on silent positions.`}</div>
    ${B.strat==="splice"?`<div class="note warn">${fr
      ?"Détruire un site d'épissage ne garantit pas un knock-out : la cellule peut utiliser un site cryptique voisin, sauter l'exon en conservant le cadre, ou retenir l'intron. Vérifiez le transcrit par RT-PCR, pas seulement l'ADN."
      :"Destroying a splice site does not guarantee a knockout: the cell may use a nearby cryptic site, skip the exon in frame, or retain the intron. Check the transcript by RT-PCR, not only the DNA."}</div>`:""}
    <div class="sorthint">${fr
      ?"Spécificité non évaluée : les éditeurs de base ont leurs propres off-targets, y compris indépendants du guide pour certains CBE. Passez chaque spacer par CRISPOR, et validez par séquençage de l'amplicon, analysé par <a href='https://crispresso.pinellolab.partners.org/' target='_blank' rel='noopener'>CRISPResso2</a> en mode base editor, plutôt que par TIDE, qui ne lit que les indels."
      :"Specificity not assessed: base editors have their own off-targets, some guide-independent for certain CBEs. Run each spacer through CRISPOR, and validate by amplicon sequencing, analysed with <a href='https://crispresso.pinellolab.partners.org/' target='_blank' rel='noopener'>CRISPResso2</a> in base-editor mode, rather than TIDE, which only reads indels."}</div>
    ${xlRow("base",fr)}`;
}
