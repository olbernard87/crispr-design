import {buildCds, buildExonModel} from "../bio/model.js";
import {primerTm} from "../bio/primers.js";
import {GC, RC} from "../bio/seq.js";
import {$, say} from "../core/dom.js";
import {F} from "../core/i18n.js";
import {S} from "../core/state.js";
import {xlRow} from "../io/export.js";
import {gencodeTx, jget, locateGene, refseqTx} from "../data/ucsc.js";
import {pamOk} from "./base.js";

const SGRNA_SCAFFOLD="GTTTTAGAGCTAGAAATAGCAAGTTAAAATAAGGCTAGTCCGTTATCAACTTGAAAAAGTGGCACCGAGTCGGTGC";

const CODE={TTT:"F",TTC:"F",TTA:"L",TTG:"L",CTT:"L",CTC:"L",CTA:"L",CTG:"L",ATT:"I",ATC:"I",ATA:"I",ATG:"M",
 GTT:"V",GTC:"V",GTA:"V",GTG:"V",TCT:"S",TCC:"S",TCA:"S",TCG:"S",CCT:"P",CCC:"P",CCA:"P",CCG:"P",
 ACT:"T",ACC:"T",ACA:"T",ACG:"T",GCT:"A",GCC:"A",GCA:"A",GCG:"A",TAT:"Y",TAC:"Y",TAA:"*",TAG:"*",
 CAT:"H",CAC:"H",CAA:"Q",CAG:"Q",AAT:"N",AAC:"N",AAA:"K",AAG:"K",GAT:"D",GAC:"D",GAA:"E",GAG:"E",
 TGT:"C",TGC:"C",TGA:"*",TGG:"W",CGT:"R",CGC:"R",CGA:"R",CGG:"R",AGT:"S",AGC:"S",AGA:"R",AGG:"R",
 GGT:"G",GGC:"G",GGA:"G",GGG:"G"};

const AA3={Ala:"A",Arg:"R",Asn:"N",Asp:"D",Cys:"C",Gln:"Q",Glu:"E",Gly:"G",His:"H",Ile:"I",Leu:"L",
 Lys:"K",Met:"M",Phe:"F",Pro:"P",Ser:"S",Thr:"T",Trp:"W",Tyr:"Y",Val:"V",Ter:"*"};

function parseEdit(txt,cds){
  const t=txt.trim().replace(/\s+/g,"");
  let m;
  if((m=/^c\.(\d+)([ACGT])>([ACGT])$/i.exec(t)))
    return {kind:"sub",cdsPos:+m[1],ref:m[2].toUpperCase(),alt:m[3].toUpperCase()};
  if((m=/^c\.(\d+)_?(\d+)?ins([ACGT]+)$/i.exec(t)))
    return {kind:"ins",cdsPos:+m[1],ins:m[3].toUpperCase()};
  if((m=/^c\.(\d+)_(\d+)del$/i.exec(t)))
    return {kind:"del",cdsPos:+m[1],cdsEnd:+m[2]};
  if((m=/^c\.(\d+)del$/i.exec(t)))
    return {kind:"del",cdsPos:+m[1],cdsEnd:+m[1]};
  if((m=/^p\.([A-Z][a-z]{2}|[A-Z])(\d+)([A-Z][a-z]{2}|[A-Z]|\*)$/.exec(t))){
    const from=AA3[m[1]]||m[1], to=m[3]==="*"?"*":(AA3[m[3]]||m[3]), aa=+m[2];
    // Reject letters that are not amino acids, rather than reporting them as a
    // mismatch against the protein — the user mistyped, they did not miscount.
    const AA1="ACDEFGHIKLMNPQRSTVWY";
    if(!AA1.includes(from)) return {err:"bad-aa",which:m[1]};
    if(to!=="*"&&!AA1.includes(to)) return {err:"bad-aa",which:m[3]};
    const i=(aa-1)*3, cod=cds.slice(i,i+3);
    if(cod.length<3) return {err:"aa-range"};
    if(CODE[cod]!==from) return {err:"aa-mismatch",found:CODE[cod],cod};
    // pick the target codon needing the fewest substitutions
    let best=null;
    Object.keys(CODE).forEach(c=>{
      if(CODE[c]!==to) return;
      let d=0,pos=[];
      for(let k=0;k<3;k++) if(c[k]!==cod[k]){d++;pos.push(k);}
      if(!best||d<best.d) best={c,d,pos};
    });
    if(!best) return {err:"no-codon"};
    if(best.d===1) return {kind:"sub",cdsPos:i+best.pos[0]+1,ref:cod[best.pos[0]],alt:best.c[best.pos[0]],
                           note:`${from}${aa}${to} · ${cod}→${best.c}`};
    return {kind:"codon",cdsPos:i+1,ref:cod,alt:best.c,note:`${from}${aa}${to} · ${cod}→${best.c} (${best.d} substitutions)`};
  }
  return null;
}

export async function designPrime(){
  const fr=S.lang==="fr";
  const gene=$("xGene").value.trim(), species=$("xSpecies").value;
  const sys=$("xSys").value, pamKind=$("xPam").value;
  $("xOut").innerHTML="";
  if(!gene){ say("stX",fr?"Renseignez un gène.":"Enter a gene.",true); return; }
  if(!$("xEdit").value.trim()){ say("stX",fr?"Décrivez l'édition voulue.":"Describe the edit you want.",true); return; }
  $("goPrime").disabled=true;
  try{
    say("stX",fr?"Analyse du gène…":"Analysing the gene…");
    const loc=await locateGene(gene,species);
    if(!loc){ say("stX",F().noGene,true); return; }
    const a=Math.max(0,loc.start-8000), b=loc.end+8000;
    let tx=await gencodeTx(gene,species,loc.chrom,a,b);
    if(!tx.length) tx=await refseqTx(gene,species,loc.chrom,a,b);
    if(!tx.length){ say("stX",F().noCoding,true); return; }
    const m=buildExonModel(tx), ref=m.ref;
    const j=await jget("/getData/sequence",{genome:species,chrom:loc.chrom,start:a,end:b});
    const dna=String(j.dna||"").toUpperCase();
    const C=buildCds(ref,m.rows,dna,a);

    const ed=parseEdit($("xEdit").value,C.seq);
    if(!ed||ed.err){
      say("stX","");
      $("xOut").innerHTML=`<div class="note warn">${fr
        ? (ed&&ed.err==="aa-mismatch"
            ? `L'acide aminé demandé ne correspond pas à la protéine : le codon à cette position est <b>${ed.cod}</b>, soit ${ed.found}. Vérifiez la numérotation, qui dépend du transcrit de référence (${ref.name}).`
            : ed&&ed.err==="aa-range" ? `Position hors de la séquence codante : le transcrit ${ref.name} code ${Math.floor(C.seq.length/3)-1} acides aminés.`
            : ed&&ed.err==="bad-aa" ? `<b>${ed.which}</b> n'est pas un acide aminé. Utilisez le code à une lettre (R, H, W…) ou à trois lettres (Arg, His, Trp…), ou <code>*</code> pour un codon stop.`
            : "Syntaxe non reconnue. Formats acceptés : <code>c.400G&gt;A</code>, <code>p.R133H</code>, <code>c.400_401insATG</code>, <code>c.400_405del</code>.")
        : (ed&&ed.err==="aa-mismatch"
            ? `The requested amino acid does not match the protein: the codon at that position is <b>${ed.cod}</b>, i.e. ${ed.found}. Check the numbering, which depends on the reference transcript (${ref.name}).`
            : ed&&ed.err==="aa-range" ? `Position outside the coding sequence: transcript ${ref.name} codes for ${Math.floor(C.seq.length/3)-1} amino acids.`
            : ed&&ed.err==="bad-aa" ? `<b>${ed.which}</b> is not an amino acid. Use the one-letter code (R, H, W…) or the three-letter code (Arg, His, Trp…), or <code>*</code> for a stop codon.`
            : "Unrecognised syntax. Accepted: <code>c.400G&gt;A</code>, <code>p.R133H</code>, <code>c.400_401insATG</code>, <code>c.400_405del</code>.")}</div>`;
      return;
    }
    // Validate the reference base(s) against the real CDS.
    const i0=ed.cdsPos-1;
    // Out of range first: otherwise a position past the stop codon is reported
    // as a base mismatch against an undefined base, which reads as a bug.
    const last = ed.kind==="del" ? ed.cdsEnd : ed.kind==="ins" ? ed.cdsPos+1 : ed.cdsPos;
    if(i0<0||last>C.seq.length){
      say("stX","");
      $("xOut").innerHTML=`<div class="note warn">${fr
        ?`Position hors de la séquence codante : le transcrit ${ref.name} compte ${C.seq.length} nucléotides codants (${Math.floor(C.seq.length/3)-1} acides aminés), donc c.1 à c.${C.seq.length}.`
        :`Position outside the coding sequence: transcript ${ref.name} has ${C.seq.length} coding nucleotides (${Math.floor(C.seq.length/3)-1} amino acids), so c.1 to c.${C.seq.length}.`}</div>`;
      return;
    }
    if(ed.kind==="sub"&&C.seq[i0]!==ed.ref){
      say("stX","");
      $("xOut").innerHTML=`<div class="note warn">${fr
        ?`La base de référence ne correspond pas : la position c.${ed.cdsPos} porte un <b>${C.seq[i0]||"?"}</b>, pas un ${ed.ref}. La numérotation dépend du transcrit ${ref.name}.`
        :`The reference base does not match: position c.${ed.cdsPos} carries a <b>${C.seq[i0]||"?"}</b>, not a ${ed.ref}. Numbering depends on transcript ${ref.name}.`}</div>`;
      return;
    }
    const mp=C.map[i0];
    if(!mp){ say("stX",fr?"Position hors de la séquence codante.":"Position outside the coding sequence.",true); return; }
    // The edit is written into one contiguous stretch of genomic DNA, so every
    // CDS base it touches must be genomically adjacent and in the same exon.
    // A codon, an insertion point or a deletion straddling a splice junction
    // cannot be written by a single pegRNA — refuse instead of writing nonsense.
    const span = ed.kind==="codon" ? 3
               : ed.kind==="del"   ? (ed.cdsEnd-ed.cdsPos+1)
               : ed.kind==="ins"   ? 2
               : 1;
    for(let k=0;k<span-1;k++){
      const u=C.map[i0+k], v=C.map[i0+k+1];
      if(!u||!v||u.exon!==v.exon||Math.abs(v.g-u.g)!==1){
        say("stX","");
        $("xOut").innerHTML=`<div class="note warn">${fr
          ?`L'édition demandée franchit une jonction exon-exon (exon ${u?u.exon:"?"} → exon ${v?v.exon:"?"} dans le transcrit ${ref.name}). Les bases concernées ne sont pas contiguës dans le génome : un seul pegRNA ne peut pas les réécrire. Décomposez l'édition, ou visez une position entièrement interne à un exon.`
          :`The requested edit crosses an exon-exon junction (exon ${u?u.exon:"?"} → exon ${v?v.exon:"?"} in transcript ${ref.name}). The bases involved are not contiguous in the genome, so a single pegRNA cannot rewrite them. Split the edit, or target a position wholly inside one exon.`}</div>`;
        return;
      }
    }
    const gEdit=mp.g;                       // genomic position of the first edited base
    const geneMinus=C.minus;
    say("stX",fr?"Recherche des protospacers…":"Searching protospacers…");

    // Apply the edit to a genomic window, on the + strand of the genome.
    const applyEdit=(seqPlus,offset)=>{
      const s=seqPlus.split("");
      const at=gEdit-offset;
      if(ed.kind==="sub"){ s[at]= geneMinus?RC(ed.alt):ed.alt; return s.join(""); }
      if(ed.kind==="codon"){
        const alt=geneMinus?RC(ed.alt):ed.alt;
        const start=geneMinus?at-2:at;
        for(let k=0;k<3;k++) s[start+k]=alt[k];
        return s.join("");
      }
      if(ed.kind==="ins"){
        const ins=geneMinus?RC(ed.ins):ed.ins;
        s.splice(geneMinus?at:at+1,0,ins); return s.join("");
      }
      if(ed.kind==="del"){
        const n=ed.cdsEnd-ed.cdsPos+1;
        const gs=[]; for(let k=0;k<n;k++){ const q=C.map[i0+k]; if(q) gs.push(q.g); }
        gs.sort((x,y)=>x-y);
        const from=gs[0]-offset;
        s.splice(from,n); return s.join("");
      }
      return seqPlus;
    };

    /* Design bounds follow Doman et al., Nat Protoc 2022 (PMC9799714), the
       current Liu-lab protocol, rather than the 2019 paper.

       HOMOLOGY depends on the EDIT, which the old fixed {10,13,16} ignored:
       "For small changes such as SNPs, the shortest RTT length tested should
       encode at least 7 nt of homology downstream of the edit... For larger
       edits such as the insertion of epitope tags, a longer stretch of
       downstream homology (~20 nt minimum) is recommended", plus "two longer
       RTT lengths (~4-10 nt longer than the minimum)". With a 16 nt ceiling
       every indel design the tool emitted sat below the recommended minimum.
       The 1-4 nt indel row interpolates between the two published rules and is
       labelled as judgement, not citation. */
    const edLen = ed.kind==="ins" ? ed.ins.length
                : ed.kind==="del" ? (ed.cdsEnd-ed.cdsPos+1)
                : 0;                                    // sub / codon swap
    const HOMO = edLen===0   ? [7,12,17]
               : edLen>=5    ? [20,25,30]
               : [10,15,20];                            // 1-4 nt indel: judgement
    /* PBS: the protocol starts at 10, 13 and 15 and reports optimal lengths
       "ranged from 8 to 15 nt", so the floor of 10 was cutting off real
       designs. */
    const PBSL=[8,10,12,13,15];
    /* RTT ceiling: the protocol reports "the optimal RTT range is even larger
       (10 to 74 nt)", so the old hard reject at 40 excluded designs its own
       authors found best. Long RTTs are now ranked down, not deleted. */
    const RTT_MAX=74;

    const cands=[];
    const W=260;                                  // search window around the edit
    // The horizon follows the RTT budget instead of a magic 35: no published
    // maximum nick-to-edit distance was found, and in practice it is the RTT
    // ceiling that binds.
    const DMAX=Math.min(70,RTT_MAX-Math.min(...HOMO));
    for(const strand of ["+","-"]){
      for(let d=1;d<=DMAX;d++){                   // nick-to-edit distance
        // nick sits d nt upstream (5' on the protospacer strand) of the edit
        const nickPlus = strand==="+" ? gEdit-d : gEdit+d;
        // protospacer position from the nick
        let spacer,pam,protoStartPlus;
        if(strand==="+"){
          protoStartPlus=nickPlus-16;             // nick after position 17
          spacer=dna.slice(protoStartPlus-a,protoStartPlus-a+20);
          pam=dna.slice(protoStartPlus-a+20,protoStartPlus-a+23);
        }else{
          const protoEndPlus=nickPlus+16;
          spacer=RC(dna.slice(protoEndPlus-a-19,protoEndPlus-a+1));
          pam=RC(dna.slice(protoEndPlus-a-22,protoEndPlus-a-19));
        }
        if(!spacer||spacer.length!==20||/[^ACGT]/.test(spacer)) continue;
        if(!pamOk(pam,pamKind)) continue;
        // Build the edited sequence read 5'->3' on the protospacer strand,
        // starting one base 3' of the nick.
        const wStart=Math.min(nickPlus,gEdit)-W, wEnd=Math.max(nickPlus,gEdit)+W;
        const winPlus=dna.slice(wStart-a,wEnd-a);
        const editedPlus=applyEdit(winPlus,wStart);
        const strandSeq = strand==="+" ? editedPlus : RC(editedPlus);
        // index of the base just 3' of the nick, in strandSeq
        const nickIdx = strand==="+" ? (nickPlus-wStart+1) : (wEnd-nickPlus);
        // PBS comes from the UNEDITED genome, 5' of the nick
        const unStrand = strand==="+" ? winPlus : RC(winPlus);
        // Locate the edit on the protospacer strand by diffing the edited and
        // unedited sequences, instead of inferring it from the CDS distance.
        // The CDS runs in the gene's direction, which may be opposite to the
        // protospacer strand, so a multi-base edit (a codon swap, a deletion)
        // can straddle the nick even though its first base looks downstream.
        // Everything the flap must rewrite has to lie 3' of the nick: if the
        // first difference falls at or before the nick, the PBS would anneal
        // to bases that the edit removes or changes, and the design is void.
        let fd=0; const lim=Math.min(unStrand.length,strandSeq.length);
        while(fd<lim && unStrand[fd]===strandSeq[fd]) fd++;
        let k=0;
        while(k<lim-fd && unStrand[unStrand.length-1-k]===strandSeq[strandSeq.length-1-k]) k++;
        const lastEd=strandSeq.length-1-k;      // last changed index, edited strand
        if(fd<nickIdx) continue;                // edit straddles or precedes the nick
        const reach=lastEd+1-nickIdx;           // nt the flap must write to realise the edit
        for(const pbsL of PBSL){
          const pbsStart=nickIdx-pbsL;
          if(pbsStart<0) continue;
          const pbsGen=unStrand.slice(pbsStart,nickIdx);        // 5'->3' on protospacer strand
          if(pbsGen.length!==pbsL||/[^ACGT]/.test(pbsGen)) continue;
          const PBS=RC(pbsGen);
          for(const homo of HOMO){
            // From position 18 the flap carries: the run up to and through the
            // edit (`reach`), then `homo` nt of homology to the genome.
            const need=Math.max(reach,0)+homo;
            if(need>RTT_MAX) continue;
            const rttLen=need;
            const templ=strandSeq.slice(nickIdx,nickIdx+rttLen);
            if(templ.length!==rttLen||/[^ACGT]/.test(templ)) continue;
            const RTT=RC(templ);
            /* The protocol says to omit designs whose 3' extension begins with
               cytosine, but is explicit that it is their observation and "not
               others". Dropping ~25 % of candidates on a single-lab effect is
               how a usable target returns nothing, so these are kept, flagged,
               and heavily penalised - and only surfaced at all when no clean
               design exists. */
            const startsC=RTT[0]==="C";
            /* Poly-U: under U6 "four or more consecutive uridines in the
               pegRNA sequence may act as a transcriptional terminator", and the
               protocol asks that the spacer, PBS and RTT each avoid them. The
               tool checked this for ordinary sgRNAs and never for pegRNAs. */
            const polyT=[spacer,PBS,RTT].some(x=>/TTTT/.test(x));
            // Report the distance actually measured on the protospacer strand,
            // from position 18 to the first base the flap changes.
            const dEff=fd-nickIdx+1;
            cands.push({strand,spacer,pam,d:dEff,pbsL,PBS,rttLen,RTT,homo,
              ext:RTT+PBS, nickPlus, startsC, polyT, edLen,
              gcPbs:GC(PBS), tmPbs:primerTm(PBS),
              pen: dEff/6 + Math.abs(pbsL-13)/4 + Math.abs(GC(PBS)-50)/18
                 + (homo===HOMO[0]?0:0.3)            // protocol minimum first
                 + rttLen/40                          // long flaps rank lower
                 + (startsC?6:0) + (polyT?3:0)});
          }
        }
      }
    }
    if(!cands.length){
      say("stX","");
      $("xOut").innerHTML=`<div class="note warn">${fr
        ?`Aucun protospacer utilisable avec un PAM ${pamKind} ne place un nick à moins de 35 nt en amont de l'édition. Élargissez le PAM (SpG ou SpRY) : c'est le cas d'usage principal de ces variants en édition prime.`
        :`No usable protospacer with an ${pamKind} PAM places a nick within 35 nt upstream of the edit. Relax the PAM (SpG or SpRY): this is the main use case for those variants in prime editing.`}</div>`;
      return;
    }
    cands.sort((x,y)=>x.pen-y.pen);
    /* Prefer designs with no flag at all; fall back to flagged ones rather than
       reporting "no design found", which is what a hard reject on a single-lab
       observation produces on an otherwise usable target. */
    const clean=cands.filter(c=>!c.startsC&&!c.polyT);
    const take=list=>{ const out=[];
      for(const c of list){ if(out.every(q=>q.spacer!==c.spacer)) out.push(c); if(out.length===3) break; }
      return out; };
    let picked=take(clean);
    if(picked.length<3){
      const have=new Set(picked.map(c=>c.spacer));
      picked=picked.concat(take(cands.filter(c=>!have.has(c.spacer))).slice(0,3-picked.length));
    }
    const nDroppedC=cands.filter(c=>c.startsC).length, nPolyT=cands.filter(c=>c.polyT).length;

    // Secondary nicking guides, on the strand opposite the pegRNA's.
    //
    // Two regimes, and they are NOT the same search:
    //  - PE3: the nick is deliberately placed 40-90 nt from the pegRNA nick,
    //    which is where Anzalone 2019 found the best efficiency/indel balance.
    //    Its spacer must not touch the edit, so it also cuts the unedited
    //    allele — hence the indels.
    //  - PE3b: the spacer COVERS the edited base, so the guide only anneals
    //    once the edit is installed. That constraint fixes its position close
    //    to the edit, so the 40-90 nt window would exclude it entirely. It is
    //    searched separately, over whatever offsets the geometry allows, and
    //    its spacer must be read from the EDITED sequence — that is the oligo
    //    to order, and the point of the design.
    if(sys==="pe3") picked.forEach(p=>{
      const opp=p.strand==="+"?"-":"+";
      // local window with the edit installed, in plus-strand orientation
      const L0=Math.min(p.nickPlus,gEdit)-170, L1=Math.max(p.nickPlus,gEdit)+170;
      if(L0<a||L1>b) { p.nick2=[]; return; }
      const refWin=dna.slice(L0-a,L1-a);
      const edWin=applyEdit(refWin,L0);
      // Map the pegRNA nick from reference-window indices to edited-window
      // indices, using the exact splice point applyEdit uses.
      const nickIdxRef=p.nickPlus-L0, atRef=gEdit-L0;
      let spliceAt=atRef, delta=0, gone=0;
      if(ed.kind==="ins"){ spliceAt=geneMinus?atRef:atRef+1; delta=ed.ins.length; }
      else if(ed.kind==="del"){
        const n=ed.cdsEnd-ed.cdsPos+1, gs=[];
        for(let k=0;k<n;k++){ const q=C.map[i0+k]; if(q) gs.push(q.g); }
        gs.sort((x,y)=>x-y);
        spliceAt=gs[0]-L0; delta=-n; gone=n;
      }
      const nickIdxEd = nickIdxRef>=spliceAt+gone ? nickIdxRef+delta
                      : nickIdxRef<spliceAt ? nickIdxRef : spliceAt;
      const atEd = atRef>=spliceAt+gone ? atRef+delta
                 : atRef<spliceAt ? atRef : spliceAt;
      const out=[];
      const scan=(win,nickIdx,editIdx,editLen,fromEdited)=>{
        for(let i=0;i+23<=win.length;i++){
          let sp,pm,nick2;
          if(opp==="+"){ sp=win.slice(i,i+20); pm=win.slice(i+20,i+23); nick2=i+16; }
          else{ sp=RC(win.slice(i+3,i+23)); pm=RC(win.slice(i,i+3)); nick2=i+6; }
          if(/[^ACGT]/.test(sp)||!pamOk(pm,pamKind)) continue;
          const spLo=opp==="+"?i:i+3, spHi=opp==="+"?i+19:i+22;   // spacer span in window
          const covers = editIdx+editLen-1>=spLo && editIdx<=spHi;
          if(fromEdited!==covers) continue;        // PE3b from edited, PE3 from reference
          const dist=Math.abs(nick2-nickIdx);
          /* PE3: Doman 2022 gives "the optimal secondary nick is 50-90 nt
             upstream or downstream of the epegRNA-guided nick" - 40 was the
             2019 figure. 40-50 is kept but ranked below the recommended band
             rather than accepted silently.
             PE3b: the protocol gives NO distance window. Its only rule is to
             position the protospacer so it "overlaps with the edited base(s)",
             and it recommends trying PE3b "whenever possible". The old 15 nt
             floor came from double-strand-break reasoning that does not apply
             here - a PE3b guide can only anneal once the edit is installed, so
             the two nicks are not contemporaneous, which is the whole mechanism
             by which PE3b lowers indels. Worse, the d/6 term favours small
             nick-to-edit distances, where almost every PE3b offset fell under
             15: the tool preferred pegRNAs for which it then reported no PE3b.
             The 100 nt cap was unreachable anyway and is gone. */
          if(!fromEdited&&(dist<40||dist>90)) continue;
          // A PE3b guide is only PE3b if its spacer cannot anneal to the
          // UNEDITED allele. Covering the edit is not enough: inserting into
          // a homopolymer, or a change inside a repeat, can leave the edited
          // spacer still present in the reference. Then it cuts both alleles
          // and is just a badly placed PE3 guide.
          if(fromEdited&&(refWin.indexOf(sp)>=0||refWin.indexOf(RC(sp))>=0)) continue;
          out.push({spacer:sp,pam:pm,strand:opp,dist,pe3b:fromEdited,
                    offBand:!fromEdited&&(dist<50)});
        }
      };
      const editLenEd = ed.kind==="ins"?ed.ins.length : ed.kind==="codon"?3 : ed.kind==="del"?1 : 1;
      scan(edWin,nickIdxEd,atEd,editLenEd,true);                  // PE3b candidates
      scan(refWin,nickIdxRef,atRef,ed.kind==="del"?(ed.cdsEnd-ed.cdsPos+1):editLenEd,false); // PE3
      // Show both regimes: PE3b first because it is the better compromise,
      // but always keep one plain PE3 option so the user is not left without
      // a fallback when the PE3b guide has a poor spacer.
      // PE3 ranked toward the middle of the recommended 50-90 band; anything
      // in the legacy 40-50 strip sorts after everything inside it.
      const rank=l=>l.sort((x,y)=>x.pe3b? x.dist-y.dist
                   : (x.offBand?1:0)-(y.offBand?1:0)||Math.abs(x.dist-70)-Math.abs(y.dist-70));
      const b3=rank(out.filter(n=>n.pe3b)), p3=rank(out.filter(n=>!n.pe3b));
      const seen=new Set(), keep=[];
      const take=(n)=>{ if(!n||seen.has(n.spacer)) return; seen.add(n.spacer); keep.push(n); };
      take(b3[0]); take(p3[0]); take(b3[1]); take(p3[1]);
      p.nick2=keep.slice(0,3);
    });

    S.prime={gene,species,sys,pamKind,chrom:loc.chrom,ref:ref.name,refHow:m.refHow,ed,
             gEdit,cdsLen:C.seq.length,picked,exon:(C.map[i0]||{}).exon};
    say("stX","");
    renderPrime();
  }catch(e){ say("stX",F().net+" ("+e.message+")",true); }
  finally{ $("goPrime").disabled=false; }
}

export function renderPrime(){
  const P=S.prime; if(!P) return;
  const fr=S.lang==="fr";
  const ed=P.ed;
  const what = ed.kind==="sub" ? `c.${ed.cdsPos}${ed.ref}>${ed.alt}`
    : ed.kind==="codon" ? `c.${ed.cdsPos} ${ed.ref}→${ed.alt}`
    : ed.kind==="ins" ? `c.${ed.cdsPos} ins${ed.ins}`
    : `c.${ed.cdsPos}_${ed.cdsEnd} del`;
  const blocks=P.picked.map((p,i)=>`
    <div class="panel" style="margin-top:14px;background:var(--bg)">
      <h3 style="font-size:14px;margin-bottom:9px">${fr?`pegRNA n° ${i+1}`:`pegRNA #${i+1}`} ${i===0?'<span class="chip c-pass">'+(fr?"recommandé":"recommended")+'</span>':''}</h3>
      <div class="well" style="margin-top:0"><table><tbody>
        <tr><td style="color:var(--fg-dim);width:30%">${fr?"Spacer (protospacer)":"Spacer (protospacer)"}</td><td class="seq" style="white-space:normal">${p.spacer} <span class="pam">${p.pam}</span> · ${fr?"brin":"strand"} ${p.strand}</td></tr>
        <tr><td style="color:var(--fg-dim)">PBS</td><td class="seq" style="white-space:normal">${p.PBS} · ${p.pbsL} nt · GC ${p.gcPbs.toFixed(0)} % · Tm ${p.tmPbs.toFixed(0)} °C</td></tr>
        <tr><td style="color:var(--fg-dim)">RTT</td><td class="seq" style="white-space:normal">${p.RTT} · ${p.rttLen} nt · ${fr?"homologie":"homology"} ${p.homo} nt${
          p.startsC?` <span class="chip c-warn" data-tipkey="x.startc" tabindex="0">${fr?"commence par C":"starts with C"}</span>`:""}${
          p.polyT?` <span class="chip c-warn" data-tipkey="x.polyt" tabindex="0">TTTT</span>`:""}</td></tr>
        <tr><td style="color:var(--fg-dim)">${fr?"Extension 3′ (RTT+PBS)":"3′ extension (RTT+PBS)"}</td><td class="seq" style="white-space:normal">${p.ext}</td></tr>
        <tr><td style="color:var(--fg-dim)">${fr?"Nick → édition":"Nick → edit"}</td><td>${p.d} nt ${p.d<=15?'<span class="chip c-pass">'+(fr?"proche":"close")+'</span>':p.d<=25?'<span class="chip c-warn">'+(fr?"moyen":"moderate")+'</span>':'<span class="chip c-fail">'+(fr?"éloigné":"far")+'</span>'}</td></tr>
      </tbody></table></div>
      <details style="margin-top:10px">
        <summary style="cursor:pointer;font-size:13px;color:var(--accent)">${fr?"pegRNA complet à synthétiser":"full pegRNA to synthesise"}</summary>
        <div class="seq" style="white-space:normal;word-break:break-all;margin-top:7px;font-size:12px;line-height:1.6">
          <b>${p.spacer}</b><span style="color:var(--fg-faint)">${SGRNA_SCAFFOLD}</span><span style="color:var(--accent)">${p.RTT}</span><span style="color:var(--pass)">${p.PBS}</span></div>
        <div class="sorthint">${fr?"spacer · scaffold · RTT · PBS":"spacer · scaffold · RTT · PBS"}</div>
      </details>
      ${p.nick2&&p.nick2.length?`<div class="well" style="margin-top:10px"><table>
        <thead><tr><th>${fr?"Nick secondaire":"Nicking guide"}</th><th>PAM</th><th>${fr?"Brin":"Strand"}</th><th class="num-c">${fr?"Distance":"Distance"}</th><th></th></tr></thead>
        <tbody>${p.nick2.map(n=>`<tr><td class="seq">${n.spacer}</td><td class="seq pam">${n.pam}</td><td class="seq">${n.strand}</td><td class="num-c">${n.dist} nt${n.offBand?` <span class="chip c-warn" data-tipkey="x.offband" tabindex="0">40–50</span>`:""}</td>
          <td>${n.pe3b?'<span class="chip c-pass">PE3b</span>':'<span class="chip c-mut">PE3</span>'}</td></tr>`).join("")}</tbody></table></div>`:""}
    </div>`).join("");
  $("xOut").innerHTML=`
    <div class="kv" style="margin-top:4px">
      <div>${fr?"Édition":"Edit"} <b>${what}</b>${ed.note?` · ${ed.note}`:""}</div>
      <div>${fr?"Transcrit":"Transcript"} <b>${P.ref}</b>${P.refHow&&P.refHow!=="longest"?"":` <span class="chip c-warn" data-tipkey="ex.how" tabindex="0">${fr?"plus long CDS":"longest CDS"}</span>`} · ${fr?"exon":"exon"} ${P.exon||"—"}</div>
      <div>${fr?"Position génomique":"Genomic position"} <b>${P.chrom}:${(P.gEdit+1).toLocaleString("en-US")}</b></div>
      <div>${fr?"Système":"System"} <b>${P.sys.toUpperCase()}</b> · PAM ${P.pamKind}</div>
    </div>
    ${blocks}
    <div class="note">${fr
      ?`<b>Ce que le site ne fait pas.</b> Il produit le pegRNA cœur — spacer, scaffold, RTT, PBS — qui se déduit sans ambiguïté de la géométrie. Il ne produit pas d'epegRNA : le motif 3′ stabilisateur (tevopreQ1 ou mpknot) doit être relié au PBS par un <b>linker calculé</b> pour ne pas s'apparier avec le spacer ou le scaffold. Ce linker se détermine avec <a href="https://peglit.liugroup.us/" target="_blank" rel="noopener">PegLIT</a>, pas à la main. Le gain d'un epegRNA est de 3 à 4 fois, donc l'étape vaut la peine.`
      :`<b>What the site does not do.</b> It produces the core pegRNA — spacer, scaffold, RTT, PBS — which follows unambiguously from the geometry. It does not produce an epegRNA: the stabilising 3′ motif (tevopreQ1 or mpknot) must be joined to the PBS by a <b>computed linker</b> that does not pair with the spacer or scaffold. That linker is determined with <a href="https://peglit.liugroup.us/" target="_blank" rel="noopener">PegLIT</a>, not by hand. An epegRNA gains 3 to 4 fold, so the step is worth taking.`}</div>
    <div class="note warn">${fr
      ?`<b>Choix du système.</b> PE2 n'utilise que le pegRNA : le moins d'indels, le moins efficace. PE3 ajoute un nick sur le brin non édité et gagne en efficacité au prix d'indels. <b>PE3b</b> est le meilleur compromis quand il est disponible : son spacer chevauche la base éditée, donc il ne coupe qu'une fois l'édition installée — même gain, bien moins d'indels. En cellules compétentes pour la réparation des mésappariements, co-exprimer MLH1 dominant-négatif (PE4 ou PE5) apporte encore environ un facteur 2.`
      :`<b>Choosing the system.</b> PE2 uses the pegRNA alone: fewest indels, lowest efficiency. PE3 adds a nick on the non-edited strand, gaining efficiency at the cost of indels. <b>PE3b</b> is the best compromise where available: its spacer overlaps the edited base, so it only cuts once the edit is installed — same gain, far fewer indels. In mismatch-repair-proficient cells, co-expressing dominant-negative MLH1 (PE4 or PE5) adds roughly another twofold.`}</div>
    <div class="note warn">${fr
      ?`<b>Spécificité non évaluée.</b> Un spacer de pegRNA reste un site cible Cas9 ordinaire : il peut avoir des off-targets, et le spacer du nick secondaire aussi. Le site ne peut pas les chercher — l'alignement génome entier (BLAT) n'est pas accessible depuis un navigateur — donc il ne les a pas cherchés. Passez chaque spacer affiché ici par <a href="https://crispor.gi.ucsc.edu/" target="_blank" rel="noopener">CRISPOR</a> avant de commander, exactement comme pour l'onglet Design. Le PBS et le RTT ne s'apparient qu'au site visé et ne sont pas concernés.`
      :`<b>Specificity not assessed.</b> A pegRNA spacer is still an ordinary Cas9 target site: it can have off-targets, and so can the nicking guide's spacer. The site cannot look for them — genome-wide alignment (BLAT) is not reachable from a browser — so it has not. Run every spacer shown here through <a href="https://crispor.gi.ucsc.edu/" target="_blank" rel="noopener">CRISPOR</a> before ordering, exactly as for the Design tab. The PBS and RTT anneal only at the target site and are not affected.`}</div>
    <div class="sorthint">${fr
      ?"Validation : séquençage d'amplicon analysé par <a href='https://crispresso.pinellolab.partners.org/' target='_blank' rel='noopener'>CRISPResso2</a>, jamais TIDE ni ICE, qui ne lisent que les indels et seraient aveugles à une substitution. Vérifiez aussi le taux d'indels au site, qui est l'effet secondaire propre à PE3."
      :"Validation: amplicon sequencing analysed with <a href='https://crispresso.pinellolab.partners.org/' target='_blank' rel='noopener'>CRISPResso2</a>, never TIDE or ICE, which read only indels and would be blind to a substitution. Also check the indel rate at the site, the side effect specific to PE3."}</div>
    ${xlRow("prime",fr)}`;
}
