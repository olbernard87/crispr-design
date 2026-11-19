/* Catch the defect class that dominated this codebase's review: a number
 * typed into user-facing prose that no longer matches the constant it
 * describes.
 *
 *   "ne place un nick à moins de 35 nt"      while the code searched 67
 *   "Les 9 pegRNA ci-dessous"                while the matrix held 3
 *   "Breslauer 1986"                         under a SantaLucia Tm
 *   a 900 bp ceiling                         that scaled with the exon
 *
 * None was a logic error. Each was a true sentence that quietly stopped being
 * true, and no behavioural test can see them, because the behaviour was right
 * and only the description was wrong.
 *
 * The check: every numeric constant the code names is looked for as a LITERAL
 * inside the prose the user reads. If RTT_MAX is 74 and a sentence also says
 * "74 nt", those two are now free to drift apart - the sentence should
 * interpolate ${RTT_MAX} instead. Numbers that are genuinely part of the
 * prose - citations, measured values from papers, years - are not constants
 * in the code and never match; where one legitimately does, it goes in ALLOW
 * below with a reason.
 *
 *   node tools/prose.mjs
 */
import {readFileSync, readdirSync} from "fs";
import * as acorn from "acorn";
import * as walk from "acorn-walk";
import path from "path";

const ROOT=process.cwd();
const FILES=[];
for(const d of ["js/tabs"])
  for(const f of readdirSync(path.join(ROOT,d)).sort())
    if(f.endsWith(".js")) FILES.push(d+"/"+f);
/* js/core/tips.js was this guard's blind spot, and the Method tab paid for it:
   "the total length exceeds 40 nt" shipped in both languages while RTT_MAX was
   74, and a sentence describing a 15 nt double-strand-break exclusion outlived
   the rule by the whole of its removal (js/tabs/prime.js:533). Every tooltip
   and the entire Method page live here, which is the densest user-facing prose
   in the project - it belongs under the same rule as the tabs.
   index.html is NOT added: the French Method text is static HTML and cannot
   interpolate a constant, so this guard would flag numbers it offers no way to
   fix. The French is held to the English instead, by the number-parity
   assertions in tools/test.mjs. */
/* js/core/tips.js carries every tooltip AND the whole Method page - the
   densest user-facing prose in the project - and was outside this guard until
   2026-10-16. It cost two wrong numbers on screen: a 40 nt RTT ceiling while
   RTT_MAX was 74, and a 20 nt spacer whatever the nuclease.
   Bringing it in reported 50 numbers. Thirty-two were constants the code
   already held and now interpolate; the eighteen that remain are prose, each
   with its reason in ALLOW above. index.html is deliberately NOT added: the
   French Method text is static HTML and cannot interpolate anything, so this
   guard would report numbers it offers no way to fix. The French is held to
   the English instead, by the number-parity assertions in tools/test.mjs. */
FILES.push("js/core/tips.js");
/* js/core/glossary.js holds the chip terms in both languages and the text
   behind them; it is user-facing prose under the same rule. */
FILES.push("js/core/glossary.js");
/* ...and everything else that carries text a user reads. Until now this guard
   looked at js/tabs/ and tips.js only, which left the whole sentence layer
   outside it: js/core/i18n.js is 35 KB of displayed prose, js/ui/render.js
   holds the gate table and every verdict sentence, js/io/ writes the workbook
   headers. That is how js/ui/render.js came to carry four typed copies of the
   CFD floor and an exon padding of "± 50 pb" beside an EXON_PAD it does not
   import. Pointed at all of them the guard reports a handful of numbers, each
   either fixed or listed in ALLOW with its reason - it was never the rule that
   was too weak, only its aim. */
for(const d of ["js/ui","js/io","js/data"])
  for(const f of readdirSync(path.join(ROOT,d)).sort())
    if(f.endsWith(".js")) FILES.push(d+"/"+f);
FILES.push("js/core/i18n.js"); FILES.push("js/flow.js"); FILES.push("js/app.js");

/* Numbers that are genuinely part of the sentence rather than a reading of a
   constant. Every entry is a place this guard has been told to look away, so
   each carries its reason and the list is meant to stay short. */
const ALLOW=[
  /* ---- percentages ----------------------------------------------------
     This rule has only just begun to fire: the % sat inside a group closed
     by \b, and % is not a word character, so no boundary could ever match.
     Everything below was typed into the text for as long as the site has
     existed and nothing could see it. Each entry is a figure this tool does
     NOT compute - a published measurement, a protocol concentration, or the
     end of a scale. The three that WERE this tool's own numbers are now
     interpolated: GC_COMFORT, POS_FLAT and PRIMER_GC. POS_FLAT caught a real
     drift on its way in: the prose said the flat optimum ran from 15 %, the
     code has used 0.17 since it stopped being a staircase. */
  {re:/(?:≤|&le;) ?1 ?%[^.]{0,30}(?:CBE|indels)|(?:≤|&le;) ?0[.,]1 ?%[^.]{0,30}ABE|1 ?% d'indels|0,1 ?% pour un ABE/,
   why:"indel rates measured by Komor 2016 and Gaudelli 2017 for the two base "+
       "editor families; published properties of the enzymes, not settings"},
  {re:/gel 1–1,5 %|1–1\.5% gel|1-1,5 %|1-1\.5%/,
   why:"an agarose concentration in a bench protocol, chosen by the reader at "+
       "the bench; this tool computes nothing about it"},
  {re:/57 ?% (?:of|des) false positives|57 ?% des faux positifs|pour 2 ?% (?:of|des)|for 2% of true/,
   why:"Haeussler 2016's measurement of the CFD 0.023 filter across 625 "+
       "validated off-targets: how many false positives it removes and at "+
       "what cost. A published evaluation of the threshold, quoted as such"},
  {re:/fréquence de modification supérieure à 1 ?%|modification frequency above 1%/,
   why:"the sensitivity limit of that same published evaluation"},
  {re:/fr[ée]quen(?:ce|cy) ?(?:>=|≥) ?1 ?%|MAF ?(?:>=|≥) ?1 ?%|= 1 ?%\)/,
   why:"the frequency threshold that DEFINES the dbSnp155Common track at UCSC; "+
       "a property of the data source, not a cut this site applies"},
  {re:/55 ?% sans enchaînement|55 ?% with no run|43 ?% à trois T|43 ?% at three T|10 ?% à quatre|10 ?% at four|1 ?% à cinq|1 ?% at five/,
   why:"the median efficiencies measured across 92,423 pegRNAs in the paper "+
       "being summarised, by T-run length; a published table"},
  {re:/0 à 100 ?%|0 to 100%|Trop près de 0 ?%|Too close to 0 ?%|Trop près de 100 ?%|Too close to 100 ?%/,
   why:"the ends of a scale, not a measurement: 0 and 100 are what the score "+
       "runs between, and a scale that named its bounds from a constant would "+
       "be naming them twice"},
  {re:/1[.,]4 ?% (?:of|des)\b|Genome Biol 24:89/,
   why:"Glaser 2023's measured translocation frequency, and its citation. It "+
       "is there to withdraw a claim this site used to make - \"no indels, no "+
       "translocations, a deterministic outcome\" - and a measurement quoted "+
       "to refute a promise has to be the published number, not one this tool "+
       "computes. The sentence has to carry the CONDITION with it: the paper "+
       "combined a Cas9 nuclease knock-in with a Cas9 base editor, and gives "+
       "1.4 % as the figure that approach REDUCED translocations to. Quoted "+
       "without the nuclease, it charges base editing for the nuclease's "+
       "double-strand breaks"},
  {re:/fewer than 13 nt/,      why:"verbatim quotation from Doman 2022, inside quotation marks; the code's MMR_MAX_NT is pinned to it by the test suite"},
  {re:/moins de 13 nt/,        why:"the same quotation, in the French sentence that introduces it"},
  {re:/10 to 74 nt/,           why:"quoted RTT range from Doman 2022"},
  {re:/10 à 74 nt/,            why:"the same, in French"},
  {re:/8 (?:to|à) 15 nt/,      why:"quoted PBS range from Doman 2022"},
  {re:/20 nt minimum/,         why:"quoted homology-arm figure from Doman 2022"},
  {re:/7 nt of homology/,      why:"quoted, likewise"},
  {re:/21 nt/,                 why:"length of a guide after prepending a 5' G, a property of the construct, stated where it is explained"},
  {re:/50 mM|50 nM/,           why:"the Tm conditions, stated beside the method they belong to"},
  /* The bare "35 %" and "75 %" alternatives were NOT scoped to that tooltip:
     an ALLOW entry matches anywhere in all 31 scanned files, so these two
     silenced the GC band wherever it was typed. Harmless while the percent
     rule was dead; the moment the rule started firing they hid three tooltips
     stating the opposite of the gate table and one half-interpolated pair.
     The range forms stay - "35-75" and "25-85" are how r.gc names the two
     bands it exists to explain - and every bare number now has to be
     interpolated or argued for on its own. */
  {re:/35[–-]75|25[–-]85/, why:"the two GC band RANGES, named in the tooltip whose job is to explain them; the bare numbers are interpolated from GC_COMFORT"},
  {re:/linker de 8 nt|8 nt linker/,  why:"PegLIT's linker length - a property of the external tool this text sends the user to, not a bound in this code"},
  {re:/9 construction|9 construct/, why:"the panel size the protocol prescribes (3 PBS x 3 RTT), quoted; the heading that reports what was actually produced interpolates p.matrix.length"},
  {re:/92[  ,]423/,                 why:"the size of the PRIDICT screen, a published figure"},
  {re:/98 ?°C|72 ?°C/,               why:"fixed denaturation and extension temperatures of the cycling programme; the annealing temperature, the one this code computes, is interpolated beside them"},

  /* ---- added when js/core/tips.js came under this guard, 2026-10-16 ----
     Everything in tips.js that COULD be read from the code now is: the GC
     bands, the RTT ceiling, the PE3 window, the PBS lengths, the annealing
     temperature and its margin, the Q5/Taq boost, the gDNA size thresholds,
     the NMD window, the exon flank, the spacer length and the Cas9 cut
     offset all interpolate. What is left below is prose, and each entry says
     why it is prose rather than a constant. */
  {re:/extrémités cohésives de 5 nt|leaving 5 nt cohesive ends/,
   why:"Cas12a leaves 5 nt staggered overhangs - a published property of the "+
       "enzyme, not a number this tool computes; the nuclease table's "+
       "stagger field is a cut-position offset (23), a different quantity"},
  {re:/décalage de 5 nt entre les deux brins|5 nt stagger between the two strands/,
   why:"the same published property, stated where the cut coordinate is explained"},
  {re:/PBS lengths of 9 and 11 nt can be tried|found to be 10 nt in the initial screen/,
   why:"inside a verbatim quotation from Doman 2022, in quotation marks; the "+
       "lengths the tool actually offers are PBS_LENGTHS and are interpolated "+
       "in the same sentence"},
  {re:/hybride ARN:ADN de 10 à 15 nt|10-15 nt RNA:DNA hybrid/,
   why:"the length range of the hybrid being discussed, a physical description "+
       "of what a DNA:DNA Tm fails to model, not a setting"},
  {re:/g \+ 19bp protospacer/,
   why:"verbatim quotation of how PRIDICT's own library was built, in "+
       "quotation marks; it describes an external tool, not this one"},
  {re:/varier la Tm de plus de 20 °C|moves the Tm by more than 20 °C/,
   why:"a measurement made on this codebase - at fixed length, GC moves Tm by "+
       "over 20 C - reported as a finding, not read from a constant"},
  {re:/de 60 à 56 °C|from 60 to 56 °C/,
   why:"the sensitivity run behind the decision NOT to offer an annealing "+
       "temperature field: 60 to 56 moved two verdicts out of ninety-nine. "+
       "56 is the value that was tried, not a value the tool uses"},
  /* ---- added 2026-10-19, when this guard was pointed at js/ui, js/io,
     js/data, js/core/i18n.js and js/flow.js, and taught that a quoted
     ${fr?"…":"…"} is prose too. Seventeen numbers surfaced; three were
     defects and are fixed (the exon padding in render.js, the spacer length
     in the project workbook header, and a Tm tolerance typed three times
     beside the Q_DTM_MAX that holds it). The rest are below. ---- */
  {re:/430 guides/,
   why:"the size of the Labuhn 2017 dataset, a published figure quoted where "+
       "the weak correlation it measured is explained"},
  {re:/20 nt pour SpCas9|20 nt for SpCas9/,
   why:"the three nuclease spacer lengths listed together, in js/core/i18n.js: "+
       "core/ is the lowest layer and must not import bio/, where NUCLEASES "+
       "holds them. The sentence names all three precisely so no single "+
       "interpolated value would do"},
  {re:/un tous les 21 pb|one every 21 bp/,
   why:"a figure derived from the published variant density quoted beside it "+
       "(476 per 10 kb), reported as the reason evaSnp is filtered - not a "+
       "bound this code applies"},
  {re:/Amplicon de 60 à 150 pb|Amplicon between 60 and 150 bp/,
   why:"the acceptance criterion for buying a COMMERCIAL assay, not the range "+
       "this site searches when it designs its own primers (Q_AMP_MIN to "+
       "Q_AMP_MAX, 70 to 200). Two different quantities that happen to share "+
       "a screen; interpolating the search bounds here would state the wrong "+
       "rule"},
  {re:/les 12 nt c[oôò]t[eé]s? PAM|the 12 nt next to the PAM/,
   why:"the seed region, a published property of Cas9 recognition; this tool "+
       "does not compute a seed length anywhere"},
];

/* Block comments and line comments both, including trailing ones: a `//`
   note at the end of a code line is not prose, and counting it as prose is
   how this guard first reported a judgement call in a comment as a defect.
   The lookbehind keeps https:// intact. */
const stripComments=t=>t.replace(/\/\*[\s\S]*?\*\//g,"").replace(/(?<!:)\/\/[^\n]*/g,"");

/* The prose a user actually reads.
 *
 * NOT by matching backtick pairs: these messages are nested template
 * literals - `<div>${fr ? `...` : `...`}</div>` - and a regex that pairs the
 * first backtick with the next one swallows the boundary and never sees the
 * inner text. That is how the first version of this guard reported the
 * codebase clean while the sentence it was written for sat untouched.
 *
 * Instead every ${...} span is removed with a brace-counting scan, leaving
 * only text the code did not compute. An interpolated number is safe by
 * construction; a literal one is the thing being looked for.
 */
function literalText(src){
  let out="", i=0;
  while(i<src.length){
    if(src[i]==="$"&&src[i+1]==="{"){
      const start=i+2; let depth=1; i+=2;
      while(i<src.length&&depth){ if(src[i]==="{")depth++; else if(src[i]==="}")depth--; i++; }
      const span=src.slice(start,i-1);
      /* An interpolation holding a backtick is a conditional carrying prose -
         ${fr ? `...` : `...`} is how every message in this codebase is
         written - so its text is examined, not discarded. One with no
         backtick is a computed value and is safe by construction.
         Deleting both is how the second version of this guard went blind to
         the very sentence it was written for. */
      /* A quoted string counts as prose too, not only a backtick. The test
         used to be "does this interpolation contain a backtick", so the very
         common `${fr?"Séquence de l'exon ciblé (± 50 pb)":"..."}` - a
         conditional whose two branches are ordinary double-quoted strings -
         was classified as a computed value and thrown away. Every bilingual
         label written that way was invisible here, which is most of the gate
         table and most of js/core/i18n.js. */
      out += (/`/.test(span)||/["'][^"']{3,}["']/.test(span))
        ? literalText(span) : "\u0000";
      continue;
    }
    out+=src[i++];
  }
  return out.replace(/<[^>]*>/g," ");
}

/* A number carrying a unit is a claim about the computation. If it is not
   interpolated, nothing keeps it true: "ne place un nick à moins de 35 nt"
   survived long after the search reached 67, because no test can see a
   sentence. */
/* Units proper, plus the things this tool COUNTS. "Les 9 pegRNA ci-dessous"
   was as wrong as any length: the matrix held three. A count of something the
   code produced is a claim about the computation exactly as a length is. */
/* transcrits / transcripts / isoformes / isoforms / exons were missing, and
   they are the units of the one measurement this tool reports about an
   outside catalogue: "21 isoformes dans GENCODE" typed into a tooltip passed
   this check while the figure beside it was interpolated from the
   measurement. Caught by the FR/EN number comparison in tools/test.mjs
   instead, which is a weaker place for it - that check compares the two
   languages to each other, so a figure typed identically into BOTH would
   have satisfied it. */
/* The percent sign sat INSIDE a group closed by \b, and % is not a word
   character: a boundary there can only match when a word character follows
   immediately, which it never does. So this rule has never once fired, on a
   site whose score weights, GC band and agreement figures are all
   percentages. Verified against the old expression: "35 %", "35%", "29% of
   the score" and "7.4% of values" all came back with no match. It is its own
   alternative now, with no trailing boundary.
   The ASCII space is deliberately NOT in the digit class: it is already in
   the \\s* that follows, and having it in both made the expression quadratic
   on a run of spaces - 60 000 of them took 8 s. Unreachable with this corpus
   (tags collapse to one space), but a scanner that can be made slow by its
   input is one nobody runs. Verified identical findings on the corpus after
   the change. */
const UNIT=/\b(\d[\d\u202f\u00a0,.]*)\s*(?:%|(?:nt|pb|bp|\u00b0C|nucl\u00e9otides|nucleotides|e?pegRNAs?|paires?|pairs?|guides?|constructions?|constructs?|amorces?|primers?|transcrits?|transcripts?|isoformes?|isoforms?|exons?)\b)/gi;

let bad=0;
for(const f of FILES){
  const src=stripComments(readFileSync(path.join(ROOT,f),"utf8"));
  const text=literalText(src);
  {
    for(const m of text.matchAll(UNIT)){
      const around=text.slice(Math.max(0,m.index-70),m.index+70).replace(/\u0000/g,"${…}");
      /* An ALLOW phrase only excuses the number it is ABOUT. Tested against
         the whole ±70-character window, any entry excused whatever number
         happened to sit near it: /21 nt/, whose reason is a G-prepended
         guide, also silenced "3 nt from the PAM" twice in tips.js - a
         different quantity, derivable from NUCLEASES, suppressed with no
         reason of its own. The match must now cover the number itself. */
      const tight=text.slice(Math.max(0,m.index-70),m.index+70);
      const at=Math.min(70,m.index);
      const covers=re=>{
        const g=new RegExp(re.source,re.flags.includes("g")?re.flags:re.flags+"g");
        for(const h of tight.matchAll(g))
          if(h.index<=at+m[0].length&&h.index+h[0].length>=at) return true;
        return false;
      };
      if(ALLOW.some(a=>covers(a.re))) continue;
      const ctx=around.replace(/\s+/g," ").trim();
      console.log(`${f}: "${m[0].trim()}" is written out instead of interpolated\n    …${ctx}…`);
      bad++;
    }
  }
}
/* A ${TOKEN} inside a QUOTED string is printed verbatim: quotes do not
   interpolate. js/ui/map.js shipped "avec ${EXON_PAD} pb de part et d'autre"
   in both languages, on screen, for as long as that line existed - and no
   guard could see it. This one reads numbers, and that token carries none;
   the token-leak scan in tools/test.mjs is pointed at the tips.js dictionary
   and index.html only.
   Parsed, not matched. A regex cannot tell a quoted string from a template
   literal that happens to contain an apostrophe, and the first version of
   this check reported 91 of them. acorn knows the difference: a Literal node
   whose raw text opens with a quote is a quoted string, full stop. */
let leaks=0;
for(const f of FILES){
  const src=readFileSync(path.join(ROOT,f),"utf8");
  let ast;
  try{ ast=acorn.parse(src,{ecmaVersion:2022,sourceType:"module"}); }
  catch(e){ console.log(`${f}: cannot be parsed - ${e.message}`); leaks++; continue; }
  walk.full(ast,n=>{
    if(n.type!=="Literal"||typeof n.value!=="string") return;
    if(!/^["']/.test(src.slice(n.start,n.end))) return;   // not a quoted string
    /* Any ${...}, not just a bare identifier. ${S.cfg.n}, ${nz.spacer} and
       ${pad(2)} are the dominant interpolation forms in this codebase, so a
       scan that only saw ${EXON_PAD} missed the common case of the very bug
       it was written for. Measured on the whole tree: zero false positives -
       there is no legitimate ${ inside a display string here. */
    const t=/\$\{[^}]{0,120}\}/.exec(n.value);
    if(!t) return;
    console.log(`${f}: ${t[0]} sits in a quoted string, so it is printed as written`);
    console.log(`    …${n.value.slice(0,90)}…`);
    leaks++;
  });
}
if(leaks) bad+=leaks;

console.log(bad===0
  ? `prose: every number the interface states comes from the code (${FILES.length} files)`
  : `prose: ${bad-leaks} number(s) typed into the text instead of read from the code`
    +(leaks?`, ${leaks} token(s) printed as written`:""));
process.exit(bad?1:0);
