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

/* A harness is killed rather than left hanging. Without this, one browser
   that never answers holds the whole run open with no way to tell it from a
   slow one. Ten minutes is far past the slowest harness here (e2e-boot waits
   out its own 15 s boot notice seven times, about two minutes). */
const PER_HARNESS_MS=10*60*1000;

let failed=[];
for(const f of files){
  const r=spawnSync(process.execPath,[path.join(here,f)],
                    {stdio:"inherit",timeout:PER_HARNESS_MS});
  if(r.status!==0)
    failed.push({f,status:r.status,signal:r.signal,
                 err:r.error&&String(r.error.message).slice(0,120)});
}
console.log("");
if(failed.length){
  /* WHY it failed, not just which file. "FAILED: e2e-boot.mjs" sent someone
     re-running that harness on its own, where it passed - because it had not
     failed an assertion at all: it had exited non-zero without printing one.
     A crash, a timeout and a failed assertion all looked identical here, and
     the output that would have told them apart had scrolled past thirteen
     other harnesses. */
  console.error("FAILED:");
  for(const x of failed){
    const how = x.signal ? `killed by ${x.signal}`
              : x.err    ? `could not run: ${x.err}`
              : x.status===null ? "no exit status - timed out or killed"
              : `exit ${x.status}`;
    console.error(`  ${x.f.padEnd(22)} ${how}`);
    if(x.signal||x.status===null||x.err)
      console.error(`  ${"".padEnd(22)} ...this harness did not report a failing`
        +` assertion. Run it alone to see its output:  node tools/${x.f}`);
  }
  console.error(`\n${failed.length} of ${files.length} harnesses failed.`
    +` Scroll up for the output of each, or re-run one alone.`);
  process.exit(1);
}
console.log(`all ${files.length} e2e harnesses passed`);
