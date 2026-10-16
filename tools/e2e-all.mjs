/* Run every end-to-end harness, discovered rather than listed.
 *
 * package.json enumerated them by hand and the list had already drifted:
 * e2e-crispor, e2e-export and e2e-map were missing, so three harnesses never
 * ran under `npm run e2e`. A hand-kept list of files in a directory is the
 * same trap tips.js describes for the dictionary - it derives itself there for
 * exactly this reason.
 *
 * Node spawns each harness itself rather than relying on shell syntax, so the
 * same command works in PowerShell, cmd and bash, as smoke-all.mjs does.
 *
 *   node tools/e2e-all.mjs            (ENGINE=chromium|firefox|webkit)
 */
import {spawnSync} from "child_process";
import fs from "fs"; import path from "path";
import {fileURLToPath} from "url";

const here=path.dirname(fileURLToPath(import.meta.url));
const files=fs.readdirSync(here)
  .filter(f=>/^e2e-.*\.mjs$/.test(f)&&f!=="e2e-all.mjs")
  .sort();

if(!files.length){ console.error("no e2e harness found in "+here); process.exit(1); }
console.log(`${files.length} harnesses: ${files.join(", ")}\n`);

let failed=[];
for(const f of files){
  const r=spawnSync(process.execPath,[path.join(here,f)],{stdio:"inherit"});
  if(r.status!==0) failed.push(f);
}
console.log("");
if(failed.length){ console.error(`FAILED: ${failed.join(", ")}`); process.exit(1); }
console.log(`all ${files.length} e2e harnesses passed`);
