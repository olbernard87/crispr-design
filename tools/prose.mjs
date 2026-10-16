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
/* NOT pushed yet, deliberately. Adding it reports 51 numbers, and most are
   legitimate prose - published figures, quoted protocol ranges, citation
   years - each of which needs its own verified reason in ALLOW above. Writing
   51 ALLOW entries without checking each one would be the same dishonesty
   this guard exists to catch, so the triage is its own piece of work. The two
   real defects it found have been fixed (the Method tab's RTT ceiling, and the
   two tooltips that stated a 20 nt spacer and a 3 nt PAM whatever the
   nuclease), and the French side is now held to the English by the
   number-parity assertions in tools/test.mjs.
       FILES.push("js/core/tips.js");   <- enable once ALLOW is triaged */

/* Numbers that are genuinely part of the sentence rather than a reading of a
   constant. Every entry is a place this guard has been told to look away, so
   each carries its reason and the list is meant to stay short. */
const ALLOW=[
  {re:/fewer than 13 nt/,      why:"verbatim quotation from Doman 2022, inside quotation marks; the code's MMR_MAX_NT is pinned to it by the test suite"},
  {re:/moins de 13 nt/,        why:"the same quotation, in the French sentence that introduces it"},
  {re:/10 to 74 nt/,           why:"quoted RTT range from Doman 2022"},
  {re:/10 à 74 nt/,            why:"the same, in French"},
  {re:/8 (?:to|à) 15 nt/,      why:"quoted PBS range from Doman 2022"},
  {re:/20 nt minimum/,         why:"quoted homology-arm figure from Doman 2022"},
  {re:/7 nt of homology/,      why:"quoted, likewise"},
  {re:/21 nt/,                 why:"length of a guide after prepending a 5' G, a property of the construct, stated where it is explained"},
  {re:/50 mM|50 nM/,           why:"the Tm conditions, stated beside the method they belong to"},
  {re:/35[–-]75|25[–-]85|35 %|75 %/, why:"GC bands, stated in the tooltip whose job is to explain them"},
  {re:/linker de 8 nt|8 nt linker/,  why:"PegLIT's linker length - a property of the external tool this text sends the user to, not a bound in this code"},
  {re:/9 construction|9 construct/, why:"the panel size the protocol prescribes (3 PBS x 3 RTT), quoted; the heading that reports what was actually produced interpolates p.matrix.length"},
  {re:/92[  ,]423/,                 why:"the size of the PRIDICT screen, a published figure"},
  {re:/98 ?°C|72 ?°C/,               why:"fixed denaturation and extension temperatures of the cycling programme; the annealing temperature, the one this code computes, is interpolated beside them"},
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
      out += /`/.test(span) ? literalText(span) : "\u0000";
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
const UNIT=/\b(\d[\d  ,.]*)\s*(nt|pb|bp|%|°C|nucléotides|nucleotides|e?pegRNAs?|paires?|pairs?|guides?|constructions?|constructs?|amorces?|primers?)\b/gi;

let bad=0;
for(const f of FILES){
  const src=stripComments(readFileSync(path.join(ROOT,f),"utf8"));
  const text=literalText(src);
  {
    for(const m of text.matchAll(UNIT)){
      const around=text.slice(Math.max(0,m.index-70),m.index+70).replace(/\u0000/g,"${…}");
      if(ALLOW.some(a=>a.re.test(around))) continue;
      const ctx=around.replace(/\s+/g," ").trim();
      console.log(`${f}: "${m[1]}${m[2]}" is written out instead of interpolated\n    …${ctx}…`);
      bad++;
    }
  }
}
console.log(bad===0
  ? `prose: every number the interface states comes from the code (${FILES.length} tab files)`
  : `prose: ${bad} number(s) typed into the text instead of read from the code`);
process.exit(bad?1:0);
