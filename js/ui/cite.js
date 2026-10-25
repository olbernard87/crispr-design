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
/* Set this to the DOI once a release is archived, and update CITATION.cff to
   match. Nothing else changes. A placeholder that LOOKS like a DOI would be
   worse than none: it would be copied into a methods section and resolve
   nowhere. */
export const DOI=null;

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

/** The reference for the code actually running. */
export const buildCitation=()=>citationLine(
  {version:VERSION.version,build:VERSION.build,date:VERSION.date,doi:DOI});
