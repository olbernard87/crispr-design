/* Run an npm script and keep its output, instead of reading it back out of a
 * terminal scrollback.
 *
 * Why this exists. The browser harnesses only run where the browsers are
 * installed - this machine - and a full `npm run check` prints several
 * thousand lines across fourteen harnesses. Scrolling that back, or pasting
 * it somewhere, loses the one line that matters. .gitignore has carried a
 * `logs/` entry for exactly this since before there was anything to write
 * into it; this is the thing that writes it.
 *
 * It does NOT restate what the steps are. package.json already lists them,
 * and a second copy here would drift the way the hand-kept harness list in
 * e2e-all.mjs did - so this spawns `npm run <script>` and stays out of the
 * way. The engine is passed through the environment rather than inline in
 * the script, because `ENGINE=webkit node ...` is shell syntax that npm runs
 * through cmd.exe on Windows, where it is not syntax at all but an attempt
 * to execute a program called ENGINE=webkit.
 *
 *   node tools/run-log.mjs check
 *   node tools/run-log.mjs e2e webkit
 *
 * Output goes to the terminal AND to logs/<script>[-<engine>].txt, live:
 * written as it arrives, so a run that hangs still leaves everything it had
 * reached, which is the run you most want to read.
 */
import {spawn} from "child_process";
import fs from "fs"; import path from "path";

const [script,engine]=process.argv.slice(2);
if(!script){
  console.error("usage: node tools/run-log.mjs <npm-script> [chromium|firefox|webkit]");
  process.exit(2);
}
const ENGINES=["chromium","firefox","webkit"];
if(engine&&!ENGINES.includes(engine)){
  console.error(`unknown engine "${engine}" - one of ${ENGINES.join(", ")}`);
  process.exit(2);
}

fs.mkdirSync("logs",{recursive:true});
const file=path.join("logs",`${script.replace(/[^\w.-]/g,"-")}${engine?"-"+engine:""}.txt`);
const out=fs.createWriteStream(file);
const started=new Date();
out.write(`# npm run ${script}${engine?`   ENGINE=${engine}`:""}\n`+
          `# started ${started.toISOString()}\n\n`);
console.log(`→ ${file}\n`);

/* npm, not node: the step list stays in package.json. .cmd on Windows, where
   npm is a shell script rather than an executable. */
const cmd=process.platform==="win32"?"npm.cmd":"npm";
const kid=spawn(cmd,["run",script],
  {env:{...process.env,...(engine?{ENGINE:engine}:{})},shell:process.platform==="win32"});

const tee=stream=>d=>{ process.stdout.write(d); out.write(d); };
kid.stdout.on("data",tee());
kid.stderr.on("data",tee());
kid.on("error",e=>{ const m=`\n[run-log] could not start npm: ${e.message}\n`;
  process.stdout.write(m); out.write(m); });
kid.on("close",code=>{
  const secs=((Date.now()-started)/1000).toFixed(1);
  const tail=`\n# ${code===0?"PASSED":"FAILED (exit "+code+")"} in ${secs}s\n`;
  process.stdout.write(tail); out.end(tail);
  console.log(`\n→ ${file}`);
  process.exit(code==null?1:code);
});
