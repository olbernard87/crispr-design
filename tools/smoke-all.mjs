/* Run the smoke suite across every installed engine, in one command.
 *
 * This exists because GitHub Actions minutes ran out and the three-engine
 * matrix in .github/workflows/ci.yml cannot run. The engines are the whole
 * point of that matrix, and they do not need a CI runner - only a machine that
 * can download the browser builds. Skips, loudly, any engine that is not
 * installed, so a machine with Chromium alone still gets a useful run.
 *
 * Install the engines once:   npx playwright install chromium firefox webkit
 * Then:                       node tools/smoke-all.mjs
 *
 * Node spawns these itself rather than relying on shell syntax, so the same
 * command works in PowerShell, cmd and bash.
 */
import {spawnSync} from "child_process";
import path from "path";
import {fileURLToPath} from "url";

const here=path.dirname(fileURLToPath(import.meta.url));
const smoke=path.join(here,"smoke.mjs");
const ENGINES=(process.argv.slice(2).length?process.argv.slice(2):["chromium","firefox","webkit"]);

const results=[];
for(const engine of ENGINES){
  console.log(`\n${"=".repeat(60)}\n  ${engine}\n${"=".repeat(60)}`);
  const r=spawnSync(process.execPath,[smoke],{stdio:"inherit",env:{...process.env,ENGINE:engine}});
  const out=r.status===0?"pass":"FAIL";
  // A missing browser build is not a test failure; say so plainly rather than
  // letting an uninstalled engine look like broken code.
  results.push({engine,status:r.status,out});
}

console.log(`\n${"=".repeat(60)}`);
let bad=0;
for(const r of results){
  if(r.status!==0) bad++;
  console.log(`  ${r.out.padEnd(5)} ${r.engine}${r.status!==0?`  (exit ${r.status} - if the browser is not installed, run: npx playwright install ${r.engine})`:""}`);
}
console.log(`${"=".repeat(60)}`);
console.log(bad?`${bad} of ${results.length} engines failed`:`all ${results.length} engines passed`);
process.exit(bad?1:0);
