import {nmWords, primerNmNow} from "../ui/primer-conc.js";
import {AFTER_MIN, AMP_BAND, END_RUN_MIN, FAR_BAND, FAR_REV, REPEAT_REFUSE, REV_BAND, TOCUT_BAND, dimerRisk, endPenalty, hairpinUnchecked, primerStats, taBoost, PAIRS_MAX, PAIRS_DEFAULT} from "../bio/primers.js";
import {clearNear, noGeneFound} from "../ui/genes.js";
import {RC, cleanSeq} from "../bio/seq.js";
import {identifySite} from "../bio/nucleases.js";
import {$, esc, needGene, say} from "../core/dom.js";
import {F, L, badLetters, bp, coord, qty, siteCompat, siteGeom, siteWhy} from "../core/i18n.js";
import {S} from "../core/state.js";
import {xlRow} from "../io/export.js";
import {jget, locateGene} from "../data/ucsc.js";
import {SANGER_PAD} from "../bio/model.js";
import {chip} from "../core/glossary.js";

export async function designPrimers(){
  const fr=S.lang==="fr";
  const gene=$("pGene").value.trim();
  const species=$("pSpecies").value;
  const pol=$("pPol").value;
  /* Stripped of formatting, NOT of letters. These four handlers used to run
     .replace(/[^ACGT]/g,"") on the textarea, which deleted an N and spliced
     its flanks together - so everything downstream, identifySite included,
     searched for a molecule the user never pasted, and the refusal
     identifySite had been given could never fire. cleanSeq reports what it
     cannot place and the run stops on it. */
  const {seq:raw,bad:rawBad}=cleanSeq($("pSeq").value);
  $("pOut").innerHTML="";
  /* Cleared before the run, so a failure cannot leave the previous result in
     state. applyLang re-renders every tab that holds one, so a language switch
     after a failed run used to paint the old success back over the error. */
  S.primers=null;
  if(!gene){ needGene("stP"); return; }
  if(rawBad.length){ say("stP",(fr)=>badLetters(fr,rawBad,"spacer"),true); return; }
  /* raw.slice(0,20) used to stand here, silently cutting a 23 nt Cas12a
     crRNA down to a 20 nt SpCas9 one. The pasted sequence is now kept whole
     and identifySite reads the nuclease off its length and flanking PAM. */
  const spacer=raw;
  $("goPrimers").disabled=true;
  try{
    say("stP",(fr)=>fr?`Localisation du sgRNA dans ${gene}…`:`Locating the sgRNA in ${gene}…`);
    const loc=await locateGene(gene,species);
    if(!loc){ noGeneFound("stP","pGene"); return; }
    // No canonSymbol here - this tab only needs the locus - so the symbol
    // is remembered as typed, once it has resolved.
    clearNear("pGene");
    const winA=Math.max(0,loc.start-SANGER_PAD), winB=loc.end+SANGER_PAD;
    const j=await jget("/getData/sequence",{genome:species,chrom:loc.chrom,start:winA,end:winB});
    /* The case is kept, not thrown away: UCSC soft-masks repeats, and a
       primer sitting in one has hundreds of thousands of annealing sites
       rather than one. `dna` stays uppercase for everything that reads bases;
       `soft` is the same string with RepeatMasker's verdict still in it. */
    const soft=String(j.dna||"");
    const dna=soft.toUpperCase();
    /* The nuclease is not asked for on this tab: it is read off the pasted
       spacer's length and the PAM in its flank. Refuses rather than falling
       back on SpCas9 - a wrong enzyme would place the cut, and this tab
       PRINTS that cut as a genomic coordinate. */
    const site=identifySite(dna,spacer);
    if(!site.ok){
      $("pOut").innerHTML="";
      say("stP",(fr)=>siteWhy(site,gene,fr),true);
      return;
    }
    const plus=site.strand==="+", pos=site.pos, cut=site.cut;   // index inside dna
    const gA=site.gA, gB=site.gB;                 // guide + PAM footprint, to avoid
    say("stP",(fr)=>fr?"Calcul des primers…":"Computing primers…");

    /* Named once, used by both the filter and the sentence that explains it.
       These four bounds were written out as digits in the failure message, so
       changing a bound silently made the explanation wrong. */
    const DTM_MAX=2, AMP_MIN=AMP_BAND[0], AMP_MAX=AMP_BAND[1];
    const TOCUT_MIN=TOCUT_BAND[0], TOCUT_MAX=TOCUT_BAND[1];
    /* The fallback band, used ONLY when the repeat rule has emptied the one
       above. Measured on CASP3: 9 of its 15 usable guides lost every forward
       candidate to that rule, and all of them were 100 % masked - the only
       stretches in the near band that ever looked like primers were the Alu
       itself. Without somewhere else to look, those nine guides simply have
       no Sanger assay.
       Sequencing from further away costs read quality at the cut rather than
       specificity: a clean reaction is reliable to roughly 700-900 bases, so a
       primer 600 bp before the cut still reads it, but with less margin than
       one at 230. That is a trade the reader has to see, so a pair found out
       here carries the distance on a chip. The band is not widened when the
       near one is empty for Tm or GC: those primers would be no better out
       here, and moving the goalposts would hide a hard locus. */
    const FAR_MAX=FAR_BAND, FAR_TOCUT_MAX=FAR_MAX+10, FAR_AMP_MAX=1800;
    /* The primer lengths tried. Named for the same reason as the bounds above:
       the new "too AT-rich" message quotes them, and tools/prose.mjs refuses a
       number typed into a sentence next to a loop that could change it. */
    const LEN_MIN=18, LEN_MAX=27;
    const cands=[];
    /* How many candidates the repeat rule alone discarded, per side. Measured
       on this gene with the rule in place: on 9 of its 15 usable guides the
       forward band went from hundreds of accepted primers to NONE, and every
       one of those hundreds was 100 % masked - not 51 %, all of them wholly
       inside the repeat. The clean parts of the band offered nothing on Tm and
       GC, which is not a coincidence: an Alu is GC-richer and more
       primer-like than the AT-rich sequence around it, so the only stretches
       that ever looked like good primers WERE the repeat.
       That makes "no primer meets the criteria" the commonest outcome on such
       a cut, and the reader has to be told which rule emptied the window -
       "probably too repetitive or too AT-rich" was a guess, and the site now
       knows the answer. */
    const repOnly={F:0,R:0};
    /* Forward primer: 3' end before the cut. The old upper bound of 350 bp was
       unreachable - toCut (measured from the primer's 5' end) is capped at 320
       below, which with an 18-27 nt primer caps the 3'-end distance near 303.
       A bound that can never bind just makes the rule set look more permissive
       than it is. 310 is the real ceiling; the floor still bites. */
    const fwdFrom=far=>{
      for(let e=cut-far;e<=cut-150;e++){
        for(let L=LEN_MIN;L<=LEN_MAX;L++){
          const st=e-L+1;
          if(st<0) continue;
          if(!(e<gA||st>gB)) continue;
          const p=primerStats(dna.slice(st,e+1),primerNmNow(),soft.slice(st,e+1));
          if(p.ok){ p.start=st; p.end=e; cands.push(p); }
          else if(far===310 && p.rep>=REPEAT_REFUSE
                  && primerStats(dna.slice(st,e+1),primerNmNow()).ok) repOnly.F++;
        }
      }
    };
    fwdFrom(310);
    const revs=[];
    /* Reverse primer: 3' end REV_BAND bp after the cut, with the same fallback
       as the forward one. Both loops are written as functions of their far
       bound so the fallback runs the SAME filter, not a second copy of it.
       Which side is blocked is not a detail: the first version of this
       fallback widened only the forward band, and the gene that prompted it
       was blocked downstream - so the design still returned nothing and the
       page still said so, having just searched the one side that was fine. */
    const revFrom=far=>{
      for(let a=cut+REV_BAND[0];a<=cut+far;a++){
        for(let L=LEN_MIN;L<=LEN_MAX;L++){
          const b=a+L-1;
          if(b>=dna.length) continue;
          if(!(b<gA||a>gB)) continue;
          /* RC() of the uppercase stretch for the sequence, the masked
             stretch unreversed for the repeat fraction: reversing it would
             change nothing but cost a complement table. */
          const p=primerStats(RC(dna.slice(a,b+1)),primerNmNow(),soft.slice(a,b+1));
          if(p.ok){ p.start=a; p.end=b; revs.push(p); }
          else if(far===REV_BAND[1] && p.rep>=REPEAT_REFUSE
                  && primerStats(RC(dna.slice(a,b+1)),primerNmNow()).ok) repOnly.R++;
        }
      }
    };
    revFrom(REV_BAND[1]);
    /* Only repeats open a far band, per side. repOnly says so: it counts the
       candidates the near band offered that nothing BUT the repeat rule
       refused. A band emptied by Tm or GC is left alone - those primers would
       be no better further out, and moving the bound would hide a hard
       locus. */
    const widened={F: !cands.length && repOnly.F>0,
                   R: !revs.length  && repOnly.R>0};
    if(widened.F) fwdFrom(FAR_MAX);
    if(widened.R) revFrom(FAR_REV);
    const TOCUT_HI = widened.F?FAR_TOCUT_MAX:TOCUT_MAX;
    const AMP_HI   = (widened.F||widened.R)?FAR_AMP_MAX:AMP_MAX;
    if(!cands.length||!revs.length){
      say("stP","");
      /* Which side is empty, and whether the repeat rule is why. A side that
         is empty AND had candidates refused for repeats only is a repeat
         problem; a side that is empty with none refused is a Tm or GC
         problem, and saying "repetitive" there would send the reader looking
         for an Alu that is not the obstacle. */
      const dead=[], byRep=[], tried=[];
      if(!cands.length){ dead.push(fr?"en amont":"upstream"); if(repOnly.F) byRep.push("F");
                         if(widened.F) tried.push(FAR_MAX); }
      if(!revs.length){ dead.push(fr?"en aval":"downstream"); if(repOnly.R) byRep.push("R");
                        if(widened.R) tried.push(FAR_REV); }
      const nRef=repOnly.F+repOnly.R;
      $("pOut").innerHTML=`<div class="note warn">${fr
        ?`Aucune amorce ne satisfait les critères ${dead.join(" ni ")} de la coupure.`
        :`No primer meets the criteria ${dead.join(" or ")} of the cut.`} ${byRep.length
        ? (fr
          ?`Les ${qty(nRef)} candidates que la fenêtre offrait par ailleurs sont toutes refusées parce qu'elles sont posées dans une répétition génomique : une amorce dans un élément Alu s'apparie à des centaines de milliers d'endroits et la trace Sanger qui en sort est illisible.${tried.length
            ?` La recherche a déjà été élargie jusqu'à ${qty(Math.max(...tried))} pb de la coupure et la répétition s'étend au-delà : ce n'est pas une fenêtre à déplacer de quelques dizaines de bases. Prenez une autre coupure, dans un autre exon si celui-ci est bordé de répétitions.`
            :` Prenez un autre guide dans le tableau.`}`
          :`The ${qty(nRef)} candidates the window otherwise offered are all refused because they sit in a genomic repeat: a primer inside an Alu element anneals at hundreds of thousands of places and the Sanger trace it yields is unreadable.${tried.length
            ?` The search was already widened out to ${qty(Math.max(...tried))} bp from the cut and the repeat runs past it: this is not a window to shift by a few dozen bases. Take another cut site, in another exon if this one is flanked by repeats.`
            :` Pick another guide from the table.`}`)
        : (fr
          ?`La région est trop riche en AT ou trop déséquilibrée en GC pour cette fenêtre : aucune longueur entre ${LEN_MIN} et ${LEN_MAX} nt n'y atteint la gamme de Tm. Prenez un autre guide dans le tableau.`
          :`The region is too AT-rich or too GC-skewed for this window: no length between ${LEN_MIN} and ${LEN_MAX} nt reaches the Tm range there. Pick another guide from the table.`)}</div>`;
      return;
    }
    /* Count WHICH constraint discards each combination. "No primers found"
       sends the researcher to the conclusion that the locus is hard, when the
       truth is usually that one bound - almost always delta-Tm in a flank with
       skewed GC - emptied the set on its own. */
    const killed={dTm:0,amp:0,dimer:0,toCut:0,after:0};
    const pairs=[];
    for(const F2 of cands) for(const R2 of revs){
      const dTm=Math.abs(F2.tm-R2.tm);
      if(dTm>DTM_MAX){ killed.dTm++; continue; }
      const amp=R2.end-F2.start+1;
      if(amp<AMP_MIN||amp>AMP_HI){ killed.amp++; continue; }
      /* dimerRisk, not dimer3: see js/bio/primers.js - the old test could only
         see two 3' ends meeting, never a 3' end against the other primer's
         interior, which is the dimer that gets extended. */
      { const d=dimerRisk(F2.seq,R2.seq,primerNmNow()); if(d.hot||d.end){ killed.dimer++; continue; } }
      const toCut=cut-F2.start;                      // Sanger read reaches the cut here
      const after=amp-toCut;
      if(toCut<TOCUT_MIN||toCut>TOCUT_HI){ killed.toCut++; continue; }
      if(after<AFTER_MIN){ killed.after++; continue; }
      const pen = dTm*3
        + Math.abs((F2.tm+R2.tm)/2-61)*2
        + Math.abs(toCut-230)/20
        + Math.abs(amp-650)/60
        + endPenalty(F2,R2)
        /* Outside the preferred 57-66 C window the pair still works, at a
           lower annealing temperature, but it ranks below anything inside. */
        + (F2.tmPref?0:2.5)+(R2.tmPref?0:2.5);
      pairs.push({F:F2,R:R2,amp,toCut,after,dTm,pen});
    }
    if(!pairs.length){
      say("stP","");
      const LBL={
        dTm:  [`l'écart de Tm maximal de ${DTM_MAX} °C`,`the ${DTM_MAX} °C maximum Tm difference`],
        amp:  [`la taille d'amplicon ${AMP_MIN}–${AMP_HI} pb`,`the ${AMP_MIN}–${AMP_HI} bp amplicon size`],
        dimer:[`le test de dimère en 3′`,`the 3′ dimer test`],
        toCut:[`la coupure à ${TOCUT_MIN}–${TOCUT_HI} pb du forward`,`the cut ${TOCUT_MIN}–${TOCUT_HI} bp from the forward primer`],
        after:[`les ${AFTER_MIN} pb de trace exigées après la coupure`,`the ${AFTER_MIN} bp of trace required after the cut`]};
      const worst=Object.keys(killed).sort((a,b)=>killed[b]-killed[a])[0];
      const tot=Object.values(killed).reduce((a,b)=>a+b,0);
      const pct=tot?Math.round(100*killed[worst]/tot):0;
      $("pOut").innerHTML=`<div class="note warn">${fr
        ?`<b>Aucune paire ne satisfait toutes les contraintes à la fois.</b> La contrainte qui a éliminé le plus de combinaisons est <b>${LBL[worst][0]}</b> : ${pct} % des ${tot.toLocaleString("fr-FR")} paires examinées sont tombées là. ${worst==="dTm"?"C'est le cas typique d'un flanc au GC déséquilibré — un îlot CpG d'un côté, une région riche en A/T de l'autre — où aucun couple n'a des Tm compatibles. Essayez un autre site de coupure dans le même exon.":"Essayez un autre site de coupure dans le même exon, où la géométrie sera différente."}`
        :`<b>No pair satisfies every constraint at once.</b> The constraint that discarded the most combinations is <b>${LBL[worst][1]}</b>: ${pct}% of the ${qty(tot)} pairs examined failed there. ${worst==="dTm"?"That is the signature of a flank with skewed GC — a CpG island on one side, an A/T-rich region on the other — where no couple has compatible Tm. Try another cut site in the same exon.":"Try another cut site in the same exon, where the geometry will differ."}`}</div>`;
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
    /* How many pairs to keep is the reader's call: three is a sensible panel to
       order, one is enough when the budget is the constraint, five gives room
       when the locus is awkward. Read once here so every loop below agrees. */
    const want=Math.max(1,Math.min(PAIRS_MAX,+($("pCount")&&$("pCount").value)||PAIRS_DEFAULT));
    const take=sep=>{
      const out=[];
      for(const p of pairs){
        if(out.every(q=>Math.abs(q.F.start-p.F.start)>=sep&&Math.abs(q.R.end-p.R.end)>=sep)) out.push(p);
        if(out.length===want) break;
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
      if(picked.length===want) break;
    }
    if(picked.length<2){
      for(const sep of [30,25]){
        const got=take(sep);
        if(got.length>picked.length) picked=got;
        if(picked.length===want) break;
      }
    }
    // Separation actually obtained, which can exceed the threshold that found it.
    const sepReal=picked.length<2 ? null : Math.min(...picked.flatMap((a,i)=>
      picked.slice(i+1).map(b=>Math.min(Math.abs(a.F.start-b.F.start),Math.abs(a.R.end-b.R.end)))));
    // Below ~45 bp the footprints are adjacent rather than apart: same region,
    // same risk. Those are variants of one amplicon, not independent options.
    const independent=sepReal!=null&&sepReal>=45;

    S.primers={gene,species,chrom:loc.chrom,winA,cut,plus,spacer,pol,picked,sep:sepReal,independent,site,
                nM:primerNmNow(),
                widened,farMax:FAR_MAX,farRev:FAR_REV,toCutMax:TOCUT_MAX,
                nRepRefused:repOnly};
    say("stP","");
    renderPrimers();
  }catch(e){ say("stP",(fr)=>F().net+" ("+e.message+")",true); }
  finally{ $("goPrimers").disabled=false; }
}

/* Why the search left its usual band, per side, and what that costs. The two
   sides cost different things and must not be explained in one sentence:
   upstream costs READ MARGIN, because the Sanger trace has to cross the extra
   distance before it reaches the cut; downstream costs only amplicon LENGTH,
   since the read is anchored on the forward primer and never travels to the
   reverse one. Saying "the search was widened" without saying which side, as
   the first version did, left the reader unable to tell which of the two
   applied to the oligos in front of him. */
function widenNote(P,fr){
  const W=P.widened; if(!W||(!W.F&&!W.R)) return "";
  const n=P.nRepRefused||{F:0,R:0};
  const bits=[];
  if(W.F) bits.push(fr
    ?`<b>En amont</b>, entre ${TOCUT_BAND[0]} et ${P.toCutMax} pb de la coupure — la bande où ce site place normalement le forward — les ${qty(n.F)} amorces qui passaient les critères de Tm et de GC étaient toutes posées dans une répétition génomique. La recherche est allée jusqu'à <b>${P.farMax} pb</b>. Ce que cela coûte est de la marge de lecture : la trace Sanger doit parcourir cette distance avant d'atteindre la coupure, donc demandez une lecture longue et contrôlez la qualité de la trace avant de conclure sur un indel.`
    :`<b>Upstream</b>, between ${TOCUT_BAND[0]} and ${P.toCutMax} bp from the cut — the band where this site normally places the forward primer — the ${qty(n.F)} primers that passed the Tm and GC criteria all sat in a genomic repeat. The search went out to <b>${P.farMax} bp</b>. What that costs is read margin: the Sanger trace must cross the extra distance before it reaches the cut, so ask for a long read and check the trace quality before calling an indel.`);
  if(W.R) bits.push(fr
    ?`<b>En aval</b>, entre ${REV_BAND[0]} et ${REV_BAND[1]} pb de la coupure, les ${qty(n.R)} amorces acceptables étaient toutes dans une répétition. La recherche est allée jusqu'à <b>${P.farRev} pb</b>. Ce côté ne coûte pas de marge de lecture — la trace part du forward et ne voyage jamais jusqu'au reverse — seulement un amplicon plus long, dont le temps d'élongation ci-dessous tient compte.`
    :`<b>Downstream</b>, between ${REV_BAND[0]} and ${REV_BAND[1]} bp from the cut, the ${qty(n.R)} acceptable primers all sat in a repeat. The search went out to <b>${P.farRev} bp</b>. This side costs no read margin — the trace starts at the forward primer and never travels to the reverse one — only a longer amplicon, which the extension time below already accounts for.`);
  /* Marked, so a harness can read THIS note rather than regex over every
     warning on the page: the specificity warning below also talks about what
     lies upstream, and an assertion that matched it instead of this one
     passed for the wrong reason. */
  return `<div class="note warn" data-widen="${(W.F?"F":"")+(W.R?"R":"")}" style="margin-top:12px"><b>${fr
    ?"La recherche a été élargie.":"The search was widened."}</b> ${bits.join(" ")}</div>`;
}

export function renderPrimers(){
  const P=S.primers; if(!P) return;
  const fr=S.lang==="fr";
  /* What distinguishes THIS pair from the other two, measured rather than
     asserted. The chips say whether a primer ends well; they cannot say which
     of three sound pairs to prefer, which is the question actually being asked
     when someone reads three nearly identical panels. Only properties where
     this pair is the single best are listed - a tie names nobody, because
     "shortest amplicon" printed under two pairs tells the reader nothing. */
  const sole=(f,low)=>{
    const v=P.picked.map(f), x=low?Math.min(...v):Math.max(...v);
    return (q)=>v.filter(w=>w===x).length===1&&f(q)===x;
  };
  const shortest=sole(x=>x.amp,true), longestRead=sole(x=>x.after,false),
        closestTm=sole(x=>x.dTm,true), nearestCut=sole(x=>Math.abs(x.toCut-x.amp/2),true);
  const merits=(p,i)=>{
    if(P.picked.length<2) return "";
    const m=[];
    if(shortest(p))    m.push(fr?"l'amplicon le plus court":"the shortest amplicon");
    if(longestRead(p)) m.push(fr?"la plus longue lecture après la coupure":"the longest read after the cut");
    if(closestTm(p))   m.push(fr?"les deux Tm les plus proches":"the closest pair of Tm");
    if(nearestCut(p))  m.push(fr?"la coupure la mieux centrée dans l'amplicon":"the most centred cut");
    const ends=[p.F,p.R], noRun=ends.every(e=>e.run<END_RUN_MIN), clamped=ends.every(e=>e.clamp);
    if(clamped&&noRun) m.push(fr?"deux extrémités 3′ sans réserve":"two 3′ ends with no reservation");
    if(!m.length) return `<div class="sorthint" style="margin-top:-4px">${fr
      ?`Aucun critère mesuré ici ne la distingue des autres paires — départagez-la sur vos propres contraintes.`
      :`No criterion measured here sets it apart from the other pairs — choose on your own constraints.`}</div>`;
    const list=m.length>1?m.slice(0,-1).join(", ")+(fr?" et ":" and ")+m[m.length-1]:m[0];
    return `<div class="sorthint" style="margin-top:-4px">${fr
      ?`Parmi les ${P.picked.length} paires, c'est elle qui a ${list}.`
      :`Of the ${P.picked.length} pairs, this one has ${list}.`}</div>`;
  };
  /* Specificity is the one check this site cannot run, so "recommandée" is a
     verdict it cannot earn on its own. The badge is withheld until In-Silico
     PCR has answered for that pair, and it goes to the first pair the reader
     confirms as single-band - not necessarily pair 1. A user hit exactly
     this: pair 1 was recommended and returned two bands.
     The answers live on S.primers so a language switch, which re-renders the
     whole tab, does not wipe them. */
  const V=i=>(P.verif&&P.verif[i])||"";
  const recoIdx=()=>{ for(let i=0;i<P.picked.length;i++) if(V(i)==="one") return i; return -1; };
  const standing=(i,fr)=>{
    if(V(i)==="many") return chip("multiband",fr);
    if(i===recoIdx())  return chip("reco",fr);
    if(V(i)==="")      return chip("tocheck",fr);
    return P.picked.length>1?chip(P.independent?"fallback":"variant",fr):"";
  };
  /* The distance chip, on the pairs that are actually out in the far band.
     Keyed on the measured toCut rather than on P.widened: a widened search
     can still return a pair inside the normal band, and calling that one
     distant would be a label the measurement does not support. */
  const farChip=(p,fr)=>p.toCut>(P.toCutMax||Infinity)?chip("far",fr,p.toCut):"";

  /* Declared ABOVE `blocks`: the cards are built eagerly by that map, so a
     const declared further down is still in its temporal dead zone when the
     first card asks for it, and renderPrimers throws before drawing a pair. */
  const ucscFor=q=>`https://genome.ucsc.edu/cgi-bin/hgPcr?db=${P.species}&wp_target=genome&wp_f=${q.F.seq}&wp_r=${q.R.seq}&wp_size=4000&wp_perfect=15&wp_good=15`;
  const blocks=P.picked.map((p,i)=>{
    const ta=Math.round(Math.min(p.F.tm,p.R.tm)+taBoost(P.pol));
    const ext=Math.max(15,Math.round(p.amp/1000*30));
    const row=(lab,pr,dir)=>`<tr>
      <td><b>${lab}</b><br><span class="meta" style="font-size:11px;color:var(--fg-faint)">${dir}</span></td>
      <td class="seq" style="white-space:normal">${esc(pr.seq)}</td>
      <td class="num-c">${pr.seq.length}</td>
      <td class="num-c">${pr.tm.toFixed(1)}</td>
      <td class="num-c">${pr.gc.toFixed(0)}</td>
      <td>${chip(pr.clamp?"clamp":"noclamp",fr)}
          ${pr.run>=END_RUN_MIN?chip("run",fr,pr.run):""}
          ${pr.inRepeat?chip("repeat",fr,Math.round(pr.rep*100)):""}</td></tr>`;
    return `<div class="panel" style="margin-top:14px;background:var(--bg)">
      <h3 style="font-size:14px;margin-bottom:9px">
        <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;font:inherit">
          <input type="checkbox" class="ppick" data-pair="${i}"${
            /* Rendered from state, not defaulted to checked: renderPrimers
               runs again on a language switch, which would silently re-tick
               every pair and export what the reader had just excluded. */
            !P.chosen||P.chosen.indexOf(i)>=0?" checked":""} style="width:auto;margin:0">
          ${fr?`Paire n° ${i+1}`:`Pair #${i+1}`}</label>
        ${standing(i,fr)} ${farChip(p,fr)}</h3>
      ${merits(p,i)}
      <div class="well" style="margin-top:0"><table>
        <thead><tr><th></th><th>${fr?"Séquence 5′→3′":"Sequence 5′→3′"}</th><th class="num-c">nt</th><th class="num-c">Tm °C</th><th class="num-c">GC %</th><th></th></tr></thead>
        <tbody>
          ${row("FORWARD",p.F,fr?"amorce de séquençage":"sequencing primer")}
          ${row("REVERSE",p.R,fr?"brin opposé":"opposite strand")}
        </tbody></table></div>
      <div class="kv" style="margin-top:10px">
        <div><span data-tipkey="p.amp" tabindex="0">${fr?"Amplicon":"Amplicon"}</span> <b>${p.amp} ${bp()}</b></div>
        <div><span data-tipkey="p.tocut" tabindex="0">${fr?"Coupure à":"Cut at"}</span> <b>${p.toCut} ${bp()}</b> ${fr?"du forward":"from the forward"}</div>
        <div><span data-tipkey="p.after" tabindex="0">${fr?"Trace après coupure":"Trace after cut"}</span> <b>${p.after} ${bp()}</b></div>
        <div>ΔTm <b>${p.dTm.toFixed(1)} °C</b></div>
        <div>${fr?"Hybridation":"Annealing"} <b>${ta} °C</b></div>
      </div>
      <div class="row" style="margin-top:10px">
        <a class="btn ghost mini-btn" target="_blank" rel="noopener"
           data-ucscpair="${i}" href="${ucscFor(p)}">${fr
          ?`Vérifier cette paire — UCSC In-Silico PCR`
          :`Check this pair — UCSC In-Silico PCR`}</a>
        <label style="display:inline-flex;align-items:center;gap:6px;margin:0;font-size:13.5px;color:var(--fg-dim)">
          ${fr?"Une seule bande ?":"A single band?"}
          <select class="pverif" data-pair="${i}" style="width:auto">
            <option value=""${V(i)===""?" selected":""}>${fr?"— pas encore vérifié":"— not checked yet"}</option>
            <option value="one"${V(i)==="one"?" selected":""}>${fr?"oui, une seule":"yes, a single one"}</option>
            <option value="many"${V(i)==="many"?" selected":""}>${fr?"non, plusieurs":"no, several"}</option>
          </select></label>
      </div>
      <div class="sorthint">${fr
        ?`Cyclage ${P.pol==="q5"?"Q5":"Phusion"} : 98 °C 30 s → 35× [98 °C 10 s, ${ta} °C 20 s, 72 °C ${ext} s] → 72 °C 2 min. Séquencer avec le primer FORWARD.`
        :`${P.pol==="q5"?"Q5":"Phusion"} cycling: 98 °C 30 s → 35× [98 °C 10 s, ${ta} °C 20 s, 72 °C ${ext} s] → 72 °C 2 min. Sequence with the FORWARD primer.`}</div>
    </div>`;
  }).join("");
  /* The advice used to name pair 1 and link pair 1's sequences whatever was
     ticked: the user had pair 2 selected and was told to check pair 1 at UCSC -
     a specificity check on an oligo he was not going to order. Both notes now
     follow the first TICKED pair, and sync() keeps them in step as the ticks
     change, so the sentence and the link always describe the same oligos. */
  const leadIdx=()=>{const c=Array.isArray(P.chosen)?P.chosen:null; return c&&c.length?c[0]:0;};
  const pairName=(i,f)=>f?`paire n° ${i+1}`:`pair #${i+1}`;
  const lead0=leadIdx(), ucsc=ucscFor(P.picked[lead0]);
  $("pOut").innerHTML=`
    <div class="kv" style="margin-top:4px">
      <div>${fr?"Coupure":"Cut"} <b>${P.chrom}:${coord(P.winA+P.cut+1)}</b></div>
      <div>${fr?"sgRNA sur le brin":"sgRNA on strand"} <b>${P.plus?"+":"−"}</b></div>
      ${P.site?`<div>${fr?"Nucl\u00e9ase d\u00e9duite":"Nuclease inferred"} <b>${siteGeom(P.site,fr)}</b></div>`:""}
      <div>${P.picked.length} ${fr?"paires proposées":"pairs proposed"}</div>
    </div>
    ${P.site?`<div class="sorthint" style="margin-top:4px">${siteCompat(P.site,fr)}${fr
      ?" \u2014 aucune nucl\u00e9ase n'est demand\u00e9e sur cet onglet : elle est lue sur la longueur du spacer et le PAM qui le borde."
      :" \u2014 no nuclease is asked for on this tab: it is read from the spacer's length and the PAM that flanks it."}</div>`:""}
    ${P.picked.length<2?"":`<div class="note${P.independent?"":" warn"}" style="margin-top:12px">${
      P.independent
      ? (fr?`<b>Paires indépendantes.</b> Les sites d'hybridation sont séparés d'au moins <b>${P.sep} pb</b>, donc les paires n° 2 et 3 ne s'appuient pas sur la même séquence que la n° 1. Si la première échoue à cause d'un SNP, d'une répétition ou d'un bloc GC sous une amorce, les suivantes sont de vraies solutions de repli.`
           :`<b>Independent pairs.</b> The annealing sites are at least <b>${P.sep} bp</b> apart, so pairs 2 and 3 do not rest on the same sequence as pair 1. If the first fails because of a SNP, a repeat or a GC block under a primer, the others are genuine fallbacks.`)
      : (fr?`<b>Ce sont des variantes, pas des solutions de repli.</b> La fenêtre de lecture Sanger impose la position des amorces, et il n'y reste que <b>${P.sep} pb</b> d'écart entre les sites d'hybridation : les trois paires couvrent presque le même amplicon. Si la n° 1 échoue pour une raison liée à la région — répétition, bloc GC, SNP du donneur — les deux autres échoueront probablement aussi. Pour un vrai repli, visez une autre coupure ou passez par une amorce externe.`
           :`<b>These are variants, not fallbacks.</b> The Sanger read window fixes where the primers can sit, and only <b>${P.sep} bp</b> separate the annealing sites: all three pairs cover nearly the same amplicon. If pair 1 fails for a reason tied to the region — a repeat, a GC block, a donor SNP — the other two will very likely fail too. For a real fallback, target another cut site or move to an external primer.`)}</div>`}
    ${widenNote(P,fr)}
    <h3 style="font-size:15px;margin:18px 0 0">${fr
      ?"Étape 1 — Conception":"Step 1 — Design"}</h3>
    ${blocks}
    <h3 style="font-size:15px;margin:18px 0 0">${fr
      ?"Étape 2 — Vérifier la spécificité sur UCSC In-Silico PCR"
      :"Step 2 — Check specificity with UCSC In-Silico PCR"}</h3>
    <div class="sorthint" style="margin-top:2px">${fr
      ?"Chaque paire ci-dessus porte son propre lien : vérifiez celle que vous comptez commander, pas forcément la première."
      :"Every pair above carries its own link: check the one you intend to order, not necessarily the first."}</div>
    <div class="note">${fr
      ?`<b>Conseil.</b> Vérifier la spécificité de votre paire d'intérêt : un seul produit sur le génome, et sur les transcrits un seul gène — plusieurs isoformes du même gène ne font qu'une bande. Commandez en dessalé standard, échelle 25 nmol. Après PCR, contrôle sur gel 1–1,5 %, purification ExoSAP-IT ou colonne, puis Sanger avec le FORWARD. Analysez les deux traces, éditée et contrôle, dans ICE ou TIDE avec le sgRNA. Pour un knock-out par indels, une trace Sanger suffit ; pour l'édition de base ou prime, elle ne suffit pas et il faut un séquençage d'amplicon analysé par <a href="https://crispresso2.pinellolab.org/" target="_blank" rel="noopener">CRISPResso2</a>.`
      :`<b>Tip.</b> Check the specificity of the pair you intend to order: a single product on the genome, and on transcripts a single gene - several isoforms of the same gene make one band. Order standard desalted, 25 nmol scale. After PCR, check on a 1–1.5% gel, purify with ExoSAP-IT or a column, then Sanger with the FORWARD primer. Analyse both traces, edited and control, in ICE or TIDE with the sgRNA. For an indel knockout a Sanger trace is enough; for base or prime editing it is not, and you need amplicon sequencing analysed with <a href="https://crispresso2.pinellolab.org/" target="_blank" rel="noopener">CRISPResso2</a>.`}</div>
    <div class="note warn" style="margin-top:12px">${fr
      ?`<b>La spécificité de ces amorces n'est pas vérifiée.</b> Le site contrôle la géométrie et les Tm, pas le fait que la paire n'amplifie qu'un seul endroit du génome. Une paire parfaite sur tous les critères listés ici peut tomber dans une duplication segmentaire ou un paralogue et donner une trace mixte, qui se lit exactement comme un indel hétérozygote — c'est-à-dire comme le résultat que vous cherchez. Le contrôle ne peut pas être automatisé depuis le navigateur : BLAT et In-Silico PCR sont servis par un hôte UCSC qui n'autorise pas les requêtes inter-origines, contrairement à l'API utilisée pour les séquences. Passez la <span id="pRefB">${pairName(lead0,true)}</span> par <a id="pUcscB" href="${ucsc}" target="_blank" rel="noopener">UCSC In-Silico PCR</a> : un seul produit attendu sur les chromosomes principaux. Un second produit identique sur un contig en <code>_alt</code> ou <code>_fix</code> est le même locus, pas un second site : hg38 décrit certaines régions deux fois. Sur les transcrits, une ligne par isoforme est normale — c'est un autre nom de gène qui disqualifie.`
      :`<b>The specificity of these primers is not checked.</b> The site controls geometry and Tm, not whether the pair amplifies a single place in the genome. A pair that satisfies every criterion listed here can still sit in a segmental duplication or a paralogue and give a mixed trace, which reads exactly like a heterozygous indel — that is, like the result you are looking for. The check cannot be automated from the browser: BLAT and In-Silico PCR are served by a UCSC host that does not allow cross-origin requests, unlike the API used for sequences. Run <span id="pRefB">${pairName(lead0,false)}</span> through <a id="pUcscB" href="${ucsc}" target="_blank" rel="noopener">UCSC In-Silico PCR</a>: a single product is expected on the main chromosomes. A second, identical product on an <code>_alt</code> or <code>_fix</code> contig is the same locus, not a second site: hg38 describes some regions twice. Against transcripts, one line per isoform is normal - it is another gene's name that disqualifies.`}</div>
    <div class="note warn" style="margin-top:12px">${hairpinUnchecked(fr)}</div>
    <!-- This credited Breslauer 1986 with a Schildkraut salt correction long
         after the file stopped using either: those are Primer3's tp=0 / sc=0
         defaults, while the nearest-neighbour table in bio/primers.js is
         SantaLucia 1998 with its own entropy salt term. A tool that states
         which method produced a number must state the one it used. -->
    <div class="sorthint">${fr
      ?`Tm calculée avec les paramètres plus proches voisins de SantaLucia 1998 (équivalent de Primer3 PRIMER_TM_FORMULA=1 avec PRIMER_SALT_CORRECTIONS=1), à 50 mM de sel monovalent et ${nmWords(P.nM,true)} d'oligo.`
      :`Tm computed with the SantaLucia 1998 nearest-neighbour parameters (equivalent to Primer3's PRIMER_TM_FORMULA=1 with PRIMER_SALT_CORRECTIONS=1), at 50 mM monovalent salt and ${nmWords(P.nM,false)} of oligo.`}</div>
    ${xlRow("primers",fr)}
    <div class="row" style="margin-top:-6px"><span class="sorthint" id="pPickHint"></span></div>`;
  /* Which pairs leave in the file. The tab used to export all of them with no
     say in the matter, while the RT-qPCR tab let you tick - the same errand
     with two different answers. The ticks are read into S.primers.chosen
     rather than out of the DOM by the exporter: js/io/export.js builds this
     sheet, and a builder that reaches into one tab's markup cannot be tested
     without a browser. */
  const pick=()=>[...document.querySelectorAll(".ppick")].filter(c=>c.checked).map(c=>+c.dataset.pair);
  const sync=()=>{
    const idx=pick(); if(S.primers) S.primers.chosen=idx;
    const lead=idx.length?idx[0]:0, q=P.picked[lead], href=ucscFor(q);
    ["pRefA","pRefB"].forEach(id=>{const e=$(id); if(e) e.textContent=pairName(lead,fr);});
    ["pUcscA","pUcscB"].forEach(id=>{const e=$(id); if(e) e.href=href;});
    const h=$("pPickHint");
    if(h) h.textContent=fr?`${idx.length} paire${idx.length>1?"s":""} s\u00e9lectionn\u00e9e${idx.length>1?"s":""} sur ${P.picked.length} pour l\u2019export`
                         :`${idx.length} of ${P.picked.length} pair${P.picked.length>1?"s":""} selected for export`;
  };
  document.querySelectorAll(".ppick").forEach(c=>c.onchange=sync);
  /* Recording "several bands" also unticks the pair: it is the one answer that
     disqualifies it, and leaving it in the workbook as a listed pair would
     carry the verdict's opposite into the file. The tick can be set again by
     hand - the reader may want it anyway, for instance when the second band is
     far enough in size to separate on a gel. The answers are written to
     S.primers so re-rendering (a language switch does it) keeps them. */
  document.querySelectorAll(".pverif").forEach(sel=>sel.onchange=()=>{
    if(!S.primers) return;
    const i=+sel.dataset.pair;
    S.primers.verif=S.primers.verif||[];
    S.primers.verif[i]=sel.value;
    if(sel.value==="many"){
      const box=document.querySelector(`.ppick[data-pair="${i}"]`);
      if(box&&box.checked) box.checked=false;
      S.primers.chosen=pick();
    }
    renderPrimers();
  });
  sync();
}
