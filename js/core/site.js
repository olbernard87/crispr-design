/* The site's own address, in one place.
 *
 * It was typed out eleven times: six in js/io/export.js, once each in
 * js/io/project.js, js/tabs/qpcr.js and js/ui/cite.js, plus CITATION.cff and
 * the README. Eleven copies of a string that is about to be bought is eleven
 * chances to ship a workbook pointing at an address that does not resolve -
 * and a workbook outlives the session that made it, so the reader has no way
 * to tell a typo from a site that moved.
 *
 * This is the same rule the suite already enforces for the author's name and
 * for every number stated in prose: one source, and a check that refuses a
 * second copy. tools/test.mjs scans the repository for the literal and allows
 * it only here, in CITATION.cff - which GitHub parses as YAML and cannot
 * import anything - and in the README.
 *
 * Bare host AND url, because the two uses are different: a spreadsheet cell
 * reads "crispr-design.fr" under a "Tool" heading, and a citation needs
 * something a reader can click. */
export const SITE="crispr-design.fr";
export const HOME="https://"+SITE;
