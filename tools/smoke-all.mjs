/* Run the smoke suite across every installed engine, in one command.
 *
 * This exists because GitHub Actions minutes ran out and the three-engine
 * matrix in .github/workflows/ci.yml cannot run. The engines are the whole
 * point of that matrix, and they do not need a CI runner - only a machine that
 * can download the browser builds. Skips, loudly, any engine that is not
 * installed, so a machine with Chromium alone still gets a useful run.
 *
 * It has now been done: Windows, 2026-10-23, all three engines, 73/73 each.
 * The 14 e2e harnesses were run separately per engine (ENGINE=firefox,
 * ENGINE=webkit) and pass too - 601/601 on chromium and webkit, and the same
 * minus e2e-mobile's two touch viewports on firefox, which Playwright cannot
 * emulate there. README.md carries the table.
 *
 * Install the engines once:   npx playwright install chromium firefox webkit
 * Then:                       node tools/smoke-all.mjs
 *
 * Node spawns these itself rather than relying on shell syntax, so the same
 * command works in PowerShell, cmd and bash.
 */
import {spawnSync} from "child_process";
import fs from "fs";
import path from "path";
import {fileURLToPath} from "url";

/* An engine whose build is not on this machine is SKIPPED, not failed. The
 * header above promised that; until now the run reported FAIL and exited 1,
 * which turned "the browser was never downloaded" into "the code is broken"
 * and made `npm run check` red on any machine with Chromium alone. Playwright
 * tells us where it expects the binary, so existence is the test. */
async function loadPlaywright(){
  for(const spec of ["playwright","/opt/npm-tools/node_modules/playwright/index.js"]){
    try{ const m=await import(spec); return m.default||m; }catch(e){}
  }
  return null;
}
const PW=await loadPlaywright();
function installed(engine){
  if(!PW||!PW[engine]) return null;            // cannot tell: run it and see
  let exe=null;
  try{ exe=PW[engine].executablePath(); }catch(e){ return false; }
  return !!exe&&fs.existsSync(exe);
}

const here=path.dirname(fileURLToPath(import.meta.url));
const smoke=path.join(here,"smoke.mjs");
const ENGINES=(process.argv.slice(2).length?process.argv.slice(2):["chromium","firefox","webkit"]);

const results=[];
for(const engine of ENGINES){
  console.log(`\n${"=".repeat(60)}\n  ${engine}\n${"=".repeat(60)}`);
  if(installed(engine)===false){
    console.log(`  not installed on this machine - npx playwright install ${engine}`);
    results.push({engine,status:0,out:"SKIP"});
    continue;
  }
  const r=spawnSync(process.execPath,[smoke],{stdio:"inherit",env:{...process.env,ENGINE:engine}});
  results.push({engine,status:r.status,out:r.status===0?"pass":"FAIL"});
}

console.log(`\n${"=".repeat(60)}`);
let bad=0, skipped=[];
for(const r of results){
  if(r.status!==0) bad++;
  if(r.out==="SKIP") skipped.push(r.engine);
  console.log(`  ${r.out.padEnd(5)} ${r.engine}${r.status!==0?`  (exit ${r.status})`:""}`);
}
console.log(`${"=".repeat(60)}`);
const ran=results.length-skipped.length;
if(bad) console.log(`${bad} of ${results.length} engines failed`);
else if(skipped.length) console.log(
  `${ran} engine${ran===1?"":"s"} passed; NOT TESTED: ${skipped.join(", ")}`+
  `\n  install them to cover every browser:  npx playwright install ${skipped.join(" ")}`);
else console.log(`all ${results.length} engines passed`);
process.exit(bad?1:0);
