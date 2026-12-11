/* Something to cite, because the footer already asks to be cited.
 *
 * "Pour toute publication, merci d'indiquer la version utilisée" has been in
 * the footer for a while, under a build hash. A build hash is the right thing
 * to pin a RESULT to, and the wrong thing to put in a methods section: it
 * names no author, no title and no year, and it resolves to nothing if the
 * domain ever lapses. A reader who wants to do the right thing had to invent
 * the rest of the reference themselves.
 *
 * So the site hands over the whole line, with the version AND the build in
 * it: the version is what a reader cites, the build is what makes a workbook
 * from a given day reproducible, and they answer different questions.
 *
 * DOI is null until the repository is archived. Setting it is the only edit
 * needed here, and CITATION.cff at the root carries the same fields for
 * GitHub's own "Cite this repository" button - which renders APA and BibTeX
 * from that file, so neither is written out twice. */
import {VERSION} from "../version.js";
import {HOME} from "../core/site.js";

export const AUTHOR="Bernard O.";
export const TITLE="crispr-design: guide RNA design in the browser";
/* Re-exported rather than redeclared: this module is where a reader
   looks for the citation, and js/core/site.js is where the address
   lives. */
export {HOME};
/* The CONCEPT DOI of the Zenodo archive, which is NOT the version DOI.
   Zenodo mints both on the first release: 10.5281/zenodo.25100878 is v1.0.0 and will
   resolve to that code for ever, while this one always resolves to the
   latest version. A methods section that cites the tool means the latter;
   pinning the former would freeze every future citation on today's build,
   and the mistake is invisible until a second version exists.
   CITATION.cff carries the same value, and a test refuses the two files
   disagreeing about whether a DOI exists at all. */
export const DOI="10.5281/zenodo.25100877";

/** The reference, from parts. Separate from the values so BOTH branches can
 *  be tested: the DOI one is the one that will matter and the one nobody can
 *  exercise while DOI is null, which is exactly how it would be wrong on the
 *  day it is finally set. */
export function citationLine({version,build,date,doi}){
  const v=(version&&version!=="0.0.0")?`Version ${version}`:"Unreleased";
  return [AUTHOR, TITLE+".",
          `${v} (build ${build}, ${date}).`,
          doi?`https://doi.org/${doi}`:HOME].join(" ");
}

/** The line a METHODS SECTION wants, which is not the reference above.
 *
 *  A bibliography entry is four clauses - author, title, version, build,
 *  URL - and nobody writes four clauses inline about a web tool; they write
 *  a parenthesis. Reported: "use shorter version for the credit line ...
 *  make it like: (guides were designed with the help of ... Version 1.0.0)".
 *
 *  The build STAYS in it. Ten characters, and it is the only thing here that
 *  pins a result to the code that produced it - the rules this tool applies
 *  have already changed more than once, and a methods section that names a
 *  version without a build cannot say which of those rules were in force.
 *  The full reference is not lost: CITATION.cff at the root carries it, and
 *  GitHub renders APA and BibTeX from that file.
 *
 *  Bilingual, unlike the reference, because this one is a sentence. */
export function methodsWords({version,build,doi},fr){
  const where=doi?`https://doi.org/${doi}`:HOME;
  const v=(version&&version!=="0.0.0")
    ? `version ${version}`
    : (fr?"version non publi\u00e9e":"unreleased version");
  return fr
    ? `(guides con\u00e7us avec l'aide de ${where}, ${v}, build ${build})`
    : `(guides were designed with the help of ${where}, ${v}, build ${build})`;
}

/** The methods line for the code actually running. */
export const buildMethods=(fr)=>methodsWords(
  {version:VERSION.version,build:VERSION.build,doi:DOI},fr);

/** The reference for the code actually running. */
export const buildCitation=()=>citationLine(
  {version:VERSION.version,build:VERSION.build,date:VERSION.date,doi:DOI});
