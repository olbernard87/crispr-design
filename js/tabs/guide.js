import {bestExon, buildExonModel} from "../bio/model.js";
import {GC, RC, baeOOF} from "../bio/seq.js";
import {$, say} from "../core/dom.js";
import {F} from "../core/i18n.js";
import {S} from "../core/state.js";
import {xlRow} from "../io/export.js";
import {canonSymbol, gencodeTx, jget, locateGene, refseqTx} from "../data/ucsc.js";

export async function revLookup(){
  const fr=S.lang==="fr";
  let gene=$("revGene").value.trim();
  const species=$("revSpecies").value;
  const annot=$("annot").value;
  const raw=$("revSeq").value.toUpperCase().replace(/[^ACGT]/g,"");
  $("revOut").innerHTML="";
  if(!gene){ say("stRev",fr?"Renseignez un gène.":"Enter a gene.",true); return; }
  if(raw.length<20){ say("stRev",fr?`Séquence trop courte : ${raw.length} nt utilisables, 20 minimum.`:`Sequence too short: ${raw.length} usable nt, 20 required.`,true); return; }
  const spacer=raw.slice(0,20);
  const givenPam=raw.length>=23?raw.slice(20,23):null;
  $("goRev").disabled=true;
  try{
    say("stRev",fr?`Recherche dans ${gene}…`:`Searching ${gene}…`);
    const loc=await locateGene(gene,species);
    if(!loc){ say("stRev",F().noGene,true); return; }
    const a=Math.max(0,loc.start-8000), b=loc.end+8000;
    const tx=annot==="refseq"
      ? (await refseqTx(gene,species,loc.chrom,a,b))
      : (await gencodeTx(gene,species,loc.chrom,a,b));
    const tx2=tx.length?tx:await refseqTx(gene,species,loc.chrom,a,b);
    if(!tx2.length){ say("stRev",F().noCoding,true); return; }
    gene=canonSymbol(tx2,gene);
    const m=buildExonModel(tx2);
    const winA=Math.max(0,loc.start-2000), winB=loc.end+2000;
    const j=await jget("/getData/sequence",{genome:species,chrom:loc.chrom,start:winA,end:winB});
    const dna=String(j.dna||"").toUpperCase();

    const f=dna.indexOf(spacer), r=dna.indexOf(RC(spacer));
    if(f<0&&r<0){
      say("stRev","");
      $("revOut").innerHTML=`<div class="note warn">${fr
        ?`<b>Séquence absente de ${gene}.</b> Elle ne correspond à aucune position du locus ${loc.chrom} (± 2 kb), sur aucun des deux brins. Soit elle cible un autre gène, soit elle contient une erreur de saisie, soit elle vient d'une autre espèce ou d'un autre assemblage. Pour une recherche sur le génome entier, passez par CRISPOR : aucun navigateur ne peut le faire seul.`
        :`<b>Sequence not found in ${gene}.</b> It matches no position in the ${loc.chrom} locus (± 2 kb), on either strand. Either it targets another gene, or it contains a typo, or it comes from another species or assembly. For a genome-wide search use CRISPOR: no browser can do it alone.`}</div>`;
      return;
    }
    const plus=f>=0;
    const pos=plus?f:r;
    const pam=plus?dna.slice(pos+20,pos+23):RC(dna.slice(pos-3,pos));
    const cut=winA+(plus?pos+17:pos+2);
    const gStart=winA+pos, gEnd=winA+pos+19;
    const validPam=/^[ACGT]GG$/.test(pam);
    const oof=baeOOF(dna,(plus?pos+17:pos+2));
    const gc=GC(spacer);
    const exon=m.rows.find(e=>cut>=e.start&&cut<=e.end)||null;
    const best=bestExon(m.rows);
    const chip=(cls,txt)=>`<span class="chip ${cls}">${txt}</span>`;
    const yn=(ok,good,bad)=>ok?chip("c-pass",good):chip("c-fail",bad);
    const rows=[
      [fr?"Gène et brin":"Gene and strand", `<b>${gene}</b> · ${fr?"brin":"strand"} <b>${plus?"+":"−"}</b> · ${m.ref.strand===(plus?"+":"−")?(fr?"sens du gène":"gene sense"):(fr?"antisens du gène":"gene antisense")}`,"r.gene"],
      [fr?"Position":"Position", `<span class="seq">${loc.chrom}:${(gStart+1).toLocaleString("en-US")}–${(gEnd+1).toLocaleString("en-US")}</span>`,"r.pos"],
      ["PAM", validPam
        ? `<span class="seq pam">${pam}</span> ${chip("c-pass","NGG ok")}${givenPam&&givenPam!==pam?` ${chip("c-warn",fr?`vous aviez écrit ${givenPam}`:`you wrote ${givenPam}`)}`:""}`
        : `<span class="seq">${pam||"—"}</span> ${chip("c-fail",fr?"pas de NGG — inutilisable avec SpCas9":"no NGG — unusable with SpCas9")}`,"r.pam"],
      [fr?"Site de coupure":"Cut site", `<span class="seq">${loc.chrom}:${(cut+1).toLocaleString("en-US")}</span>`,"r.cut"],
      [fr?"Exon touché":"Exon hit", exon
        ? `${fr?"exon":"exon"} <b>${exon.n}</b>${best&&best.n===exon.n?' <span class="star">★</span>':""} · ${exon.cl>0?`${exon.nTx}/${exon.nTot} ${fr?"transcrits":"transcripts"} · ${Math.round(100*exon.pos)}% ${fr?"de la CDS":"of CDS"}`:(fr?"région non traduite":"untranslated region")} · ${exon.cl>0?(exon.mod3?chip("c-pass",fr?"≢ 3 ok":"≢ 3 ok"):chip("c-warn",fr?"longueur multiple de 3":"length multiple of 3")):""} ${exon.nmdRisk?chip("c-fail",fr?"zone NMD":"NMD zone"):""}`
        : chip("c-warn",fr?"intronique ou hors exon — pas de knock-out par frameshift":"intronic or outside an exon — no frameshift knockout"),"r.exon"],
      ["GC", `${gc.toFixed(0)} % ${(gc>=35&&gc<=75)?chip("c-pass","35–75"):chip("c-fail",fr?"hors bornes":"out of range")}`,"r.gc"],
      ["TTTT", /TTTT/.test(spacer)?chip("c-fail",fr?"présent — termine la transcription U6":"present — terminates U6 transcription"):chip("c-pass",fr?"absent":"absent"),"r.tttt"],
      [fr?"Première base":"First base", spacer[0]==="G"?chip("c-pass","G"):`${spacer[0]} ${chip("c-warn",fr?"ajouter un G en 5′ si U6":"prepend a G if U6")}`,"r.first"],
      [fr?"Score out-of-frame":"Out-of-frame score", oof==null?"—":`${oof.toFixed(0)} / 100 ${oof<40?chip("c-fail",fr?"faible":"low"):oof<60?chip("c-warn",fr?"moyen":"moderate"):chip("c-pass",fr?"bon":"good")}`,"r.oof"]
    ];

    // Verdict: blockers make the guide unusable, issues make it a compromise.
    const bl=[], iss=[], nt=[];
    if(!validPam) bl.push(fr?"Aucun PAM NGG en 3′ : SpCas9 ne peut pas couper ici.":"No NGG PAM at the 3′ end: SpCas9 cannot cut here.");
    if(!exon) bl.push(fr?"La coupure tombe hors exon : un indel intronique ne décale aucun cadre de lecture.":"The cut falls outside any exon: an intronic indel shifts no reading frame.");
    else{
      if(exon.cl===0) bl.push(fr?"La coupure tombe en région non traduite : la protéine n'est pas affectée.":"The cut falls in an untranslated region: the protein is unaffected.");
      if(exon.nmdRisk) bl.push(fr?"Exon en zone d'échappement au NMD : le transcrit muté reste stable malgré le codon stop prématuré.":"Exon in the NMD-escape zone: the mutant transcript stays stable despite the premature stop.");
      if(exon.cl>0&&!exon.mod3) iss.push(fr?`Longueur codante de l'exon multiple de 3 : si l'exon est sauté, la délétion reste en phase et la protéine peut rester fonctionnelle.`:`Exon coding length is a multiple of 3: if the exon is skipped, the deletion stays in frame and the protein may remain functional.`);
      if(exon.cl>0&&exon.frac<0.7) iss.push(fr?`Exon présent dans seulement ${exon.nTx}/${exon.nTot} transcrits : une partie des isoformes échappe à l'édition.`:`Exon present in only ${exon.nTx}/${exon.nTot} transcripts: some isoforms escape editing.`);
      if(exon.cl>0&&exon.pos<0.10) iss.push(fr?`Coupure à ${Math.round(100*exon.pos)} % de la CDS : un ATG alternatif en aval peut relancer la traduction.`:`Cut at ${Math.round(100*exon.pos)}% of the CDS: a downstream alternative ATG may restart translation.`);
      if(exon.cl>0&&exon.pos>0.65) iss.push(fr?`Coupure à ${Math.round(100*exon.pos)} % de la CDS : la protéine tronquée conserve l'essentiel de ses domaines.`:`Cut at ${Math.round(100*exon.pos)}% of the CDS: the truncated protein keeps most of its domains.`);
    }
    if(gc<35||gc>75) bl.push(fr?`GC de ${gc.toFixed(0)} % hors des bornes 35–75.`:`GC of ${gc.toFixed(0)}% outside the 35–75 range.`);
    else if(gc>65||gc<40) iss.push(fr?`GC de ${gc.toFixed(0)} %, en limite de fourchette.`:`GC of ${gc.toFixed(0)}%, at the edge of the range.`);
    if(/TTTT/.test(spacer)) iss.push(fr?"TTTT dans le spacer : terminateur Pol-III, rédhibitoire sous promoteur U6, sans effet en RNP synthétique.":"TTTT in the spacer: a Pol-III terminator, disqualifying under a U6 promoter, harmless with synthetic RNP.");
    if(oof!=null&&oof<40) iss.push(fr?`Score out-of-frame de ${oof.toFixed(0)}/100 : environ ${(100-oof).toFixed(0)} % des délétions prédites conserveraient le cadre de lecture. Coupure efficace n'est pas knock-out.`:`Out-of-frame score of ${oof.toFixed(0)}/100: roughly ${(100-oof).toFixed(0)}% of predicted deletions would keep the reading frame. Efficient cutting is not knockout.`);
    else if(oof!=null&&oof<60) iss.push(fr?`Score out-of-frame de ${oof.toFixed(0)}/100, moyen.`:`Out-of-frame score of ${oof.toFixed(0)}/100, moderate.`);
    if(spacer[0]!=="G") nt.push(fr?"Première base différente de G : ajoutez un G en 5′ pour une expression sous U6. Sans objet en RNP synthétique.":"First base is not G: prepend a G for U6 expression. Irrelevant with synthetic RNP.");
    nt.push(fr?"Spécificité non évaluée : seule une recherche génome entier par CRISPOR dira si ce guide coupe ailleurs.":"Specificity not assessed: only a genome-wide CRISPOR search will tell whether this guide cuts elsewhere.");

    const vClass=bl.length?"c-fail":(iss.length>=2?"c-warn":(iss.length?"c-warn":"c-pass"));
    const vText=bl.length?(fr?"Inutilisable tel quel":"Unusable as is")
      :(iss.length>=2?(fr?"Utilisable avec réserves":"Usable with reservations")
      :(iss.length?(fr?"Utilisable avec une réserve":"Usable with one reservation")
      :(fr?"Bon guide":"Good guide")));
    const li=arr=>arr.map(x=>`<li>${x}</li>`).join("");
    const verdict=`<div class="note ${bl.length||iss.length?"warn":""}" style="margin-top:14px">
      <div style="font-size:14px;margin-bottom:6px"><b>${fr?"Conclusion":"Conclusion"} :</b> <span class="chip ${vClass}">${vText}</span></div>
      ${bl.length?`<div style="margin-bottom:5px"><b>${fr?"Bloquant":"Blocking"}</b><ul style="margin:3px 0 0;padding-left:19px">${li(bl)}</ul></div>`:""}
      ${iss.length?`<div style="margin-bottom:5px"><b>${fr?"Réserves":"Reservations"}</b><ul style="margin:3px 0 0;padding-left:19px">${li(iss)}</ul></div>`:""}
      ${nt.length?`<div><b>${fr?"À savoir":"Worth knowing"}</b><ul style="margin:3px 0 0;padding-left:19px">${li(nt)}</ul></div>`:""}
    </div>`;
    say("stRev","");
    // Kept as plain facts, not markup: the Excel sheet needs the values, and
    // the on-screen table above renders the same ones with chips around them.
    S.rev={gene,species,spacer,chrom:loc.chrom,gStart,gEnd,cut,
           strand:plus?"+":"-",
           sense:m.ref.strand===(plus?"+":"-")?(fr?"sens du gène":"gene sense"):(fr?"antisens du gène":"gene antisense"),
           pam,validPam,
           exon:exon?exon.n:null, exonTx:exon?`${exon.nTx}/${exon.nTot}`:"",
           cdsPct:(exon&&exon.cl>0)?Math.round(100*exon.pos):null,
           nmd:!!(exon&&exon.nmdRisk),
           gc,tttt:/TTTT/.test(spacer),first:spacer[0],oof,
           verdict:vText,bl,iss,nt};
    $("revOut").innerHTML=`
      <div class="well" style="margin-top:14px"><table><tbody>
        ${rows.map(([k,v,tip])=>`<tr><td style="color:var(--fg-dim);width:34%"><span data-tipkey="${tip}" tabindex="0">${k}</span></td><td style="white-space:normal">${v}</td></tr>`).join("")}
      </tbody></table></div>
      ${verdict}
      ${xlRow("guide",fr)}
      <div class="note">${fr
        ?`Recherche limitée au locus de <b>${gene}</b>. Elle ne dit rien de l'unicité de ce guide dans le génome : un spacer peut être parfait ici et couper ailleurs. Seul CRISPOR répond à ça.`
        :`Search limited to the <b>${gene}</b> locus. It says nothing about this guide's uniqueness in the genome: a spacer can be perfect here and cut elsewhere. Only CRISPOR answers that.`}</div>`;
  }catch(e){ say("stRev",F().net+" ("+e.message+")",true); }
  finally{ $("goRev").disabled=false; }
}
