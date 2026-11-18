/* What the site serves - one list, read by both the deploy and the build stamp.
 *
 * There were two answers to "which files make up this site" and they did not
 * agree. tools/deploy.mjs uploaded index.html, css/, js/, data/ and vendor/.
 * tools/stamp.mjs hashed js/, css/ and index.html only, and the hash it
 * produced is printed in every exported workbook as the provenance of the
 * numbers in it. So the 162 kB of FORECasT weights in data/forecast-theta.json
 * - which decide every repair-outcome prediction the site makes - and
 * vendor/xlsx.bundle.js - which decides what the workbook itself contains -
 * sat OUTSIDE the identifier that claims to pin the code. Replace the weights,
 * ship, and two workbooks with contradicting predictions carry the same build
 * id and the same date. That is the exact failure the stamp exists to prevent.
 *
 * The fix is not a longer list in stamp.mjs - that is the same mistake with a
 * later expiry date, because the next data file added would be missed too. It
 * is one list, here, derived once and consumed twice.
 *
 *   shipped()      every file the deploy uploads
 *   hashed()       those of them whose CONTENT can change a result
 *
 * hashed() is the smaller set on purpose: a font or a licence travels with the
 * site but cannot change a number in a workbook, and a build id that moves
 * when NOTICE gains a comma is an identifier nobody trusts. The split is by
 * extension rather than by file, so a new .json under data/ is covered the day
 * it is added and nobody has to remember this file exists.
 */
import {existsSync, readdirSync} from "node:fs";

/* LICENSE and NOTICE are here because Apache-2.0 section 4 asks for them to
   travel with the code, and serving the modules IS distributing the code. */
export const ROOT_FILES = ["index.html", "robots.txt", "sitemap.xml",
                           "LICENSE", "LICENSE-FORECasT.txt", "NOTICE"];
export const TREES      = ["css", "js", "data", "vendor"];
export const SERVED     = new Set(["html", "css", "js", "json", "woff2", "txt", "xml"]);

/* Of those, the kinds whose bytes reach a result: markup, style, code, and the
   data the code reads. woff2, txt and xml ship but cannot change a number. */
export const HASHED     = new Set(["html", "css", "js", "json"]);

export const ext = f => f.includes(".") ? f.split(".").pop().toLowerCase() : "";

const walk = d => readdirSync(d, {withFileTypes: true}).flatMap(e =>
  e.isDirectory() ? walk(d + "/" + e.name) : [d + "/" + e.name]);

/* `die` is passed in so the deploy can print its own message and stop, while
   the test suite and the stamp get an exception they can catch. */
export function shipped(die = m => { throw new Error(m); }) {
  const files = [];
  for (const f of ROOT_FILES) {
    if (!existsSync(f)) die(`${f} is missing. Run this from the repository root.`);
    files.push(f);
  }
  for (const d of TREES) {
    if (!existsSync(d)) die(`${d}/ is missing. Run this from the repository root.`);
    for (const f of walk(d)) {
      /* A new kind of file under css/ js/ data/ vendor/ is either something
         the site serves - add it to SERVED on purpose - or something that
         should never have been there. Either way it stops the deploy rather
         than riding along unnoticed. */
      if (!SERVED.has(ext(f))) die(`${f} is not a kind of file the site serves.\n` +
        `  Add its extension to SERVED in tools/shipping.mjs if it belongs on the web,\n` +
        `  or move it out of ${f.split("/")[0]}/ if it does not.`);
      files.push(f);
    }
  }
  return files;
}

/** The shipped files whose content can change a result, in a stable order. */
export function hashed(die) {
  return shipped(die).filter(f => HASHED.has(ext(f))).sort();
}
