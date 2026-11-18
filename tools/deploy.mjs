/* Deploy the site to the OVH shared host, over SFTP.
 *
 * Why a script rather than dragging the folder into an FTP client: what must
 * NOT be uploaded is the interesting part. The repository holds .git - which
 * on the development machines contains a GitHub token - plus tools/, logs/,
 * node_modules/ and the CRISPOR dataset. A hand-made upload is the one
 * plausible way any of that ends up readable at the web root, and nobody
 * would notice. So the list below is a whitelist: three named files at the
 * root and four directories, with an extension check that refuses anything
 * the site does not actually serve.
 *
 * The preview gate
 * ----------------
 * The domain already points at this hosting, so the first file written into
 * www/ is live to the whole internet. Until the site is meant to be
 * public, every deploy also writes an .htaccess asking for a password, which
 * Apache applies to the whole tree. Going public is then one deliberate act -
 * `node tools/deploy.mjs --go` - and not a side effect of uploading.
 *
 *     node tools/deploy.mjs              upload, gate ON   (the safe default)
 *     node tools/deploy.mjs --dry-run    list what would go, touch nothing
 *     node tools/deploy.mjs --go         upload and REMOVE the gate: public
 *     node tools/deploy.mjs --lock       put the gate back, upload nothing
 *
 * Credentials
 * -----------
 * deploy.secrets, at the repository root and git-ignored. Copy
 * deploy.secrets.example to it and fill in the two values. The file is read
 * here and never printed, never committed, and never passed on a command
 * line, where it would show up in a process list.
 *
 * On Linux the password reaches ssh through SSH_ASKPASS. On Windows there is
 * no reliable equivalent, so sftp simply prompts in the terminal and you type
 * it - the rest of the script is identical.
 */

import {createHash, randomBytes} from "node:crypto";
import {spawnSync} from "node:child_process";
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

/* The site's own address is a constant, not a literal: tools/test.mjs refuses
   a second copy of it anywhere in the repository. */
import {HOME} from "../js/core/site.js";
import {shipped} from "./shipping.mjs";

const HOST = "ftp.cluster129.hosting.ovh.net";
const USER = "crisprc";
const ROOT = "/home/crisprc/www";

/* Everything the browser asks for, and nothing else - the list lives in
   tools/shipping.mjs because tools/stamp.mjs reads the same one. When the two
   were separate, the model weights the site ships were absent from the build
   id the site prints as their provenance. */

const argv  = process.argv.slice(2);
const DRY   = argv.includes("--dry-run");
const GO    = argv.includes("--go");
const LOCK  = argv.includes("--lock");
const win   = process.platform === "win32";

const die = m => { console.error("\n  " + m + "\n"); process.exit(1); };


/* ---------- the preview gate ---------- */

const HTACCESS = user => [
  "# Written by tools/deploy.mjs. The site is not public yet: this asks for a",
  "# password over the whole tree. `node tools/deploy.mjs --go` deletes it.",
  "AuthType Basic",
  `AuthName "crispr-design - preview"`,
  `AuthUserFile ${ROOT}/.htpasswd`,
  "Require valid-user",
  "",
  `# user: ${user}`,
  ""].join("\n");

/* {SHA} is htpasswd's -s format: Apache has read it for twenty years and it
   needs no apr1 implementation here. It is a gate on an unpublished site, not
   a password store - the real protection is that nothing secret is behind it. */
const htpasswd = (user, pass) =>
  `${user}:{SHA}${createHash("sha1").update(pass).digest("base64")}\n`;

/* ---------- secrets ---------- */

function secrets() {
  if (!existsSync("deploy.secrets"))
    die("deploy.secrets is missing.\n" +
        "  Copy deploy.secrets.example to deploy.secrets and fill in the two values.\n" +
        "  It is git-ignored, so it stays on this machine.");
  const out = {};
  for (const line of readFileSync("deploy.secrets", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !line.trimStart().startsWith("#")) out[m[1]] = m[2];
  }
  if (!out.SFTP_PASSWORD) die("deploy.secrets has no SFTP_PASSWORD.");
  if (!GO && !out.GATE_PASSWORD)
    die("deploy.secrets has no GATE_PASSWORD, and the gate is what keeps the\n" +
        "  site unpublished. Set one, or pass --go if you mean to go public.");
  out.GATE_USER = out.GATE_USER || "preview";
  return out;
}

/* ---------- run sftp ---------- */

function sftp(lines, password) {
  const tmp = mkdtempSync(join(tmpdir(), "deploy-"));
  const batch = join(tmp, "batch.sftp");
  writeFileSync(batch, lines.join("\n") + "\nbye\n");

  const env = {...process.env};
  if (!win) {
    /* The password goes to ssh through a helper it runs itself, so it is
       never an argument and never appears in a process list. */
    const pwf = join(tmp, "pw");
    const ask = join(tmp, "askpass");
    writeFileSync(pwf, password + "\n", {mode: 0o600});
    writeFileSync(ask, `#!/bin/sh\ncat ${JSON.stringify(pwf)}\n`, {mode: 0o700});
    env.SSH_ASKPASS = ask;
    env.SSH_ASKPASS_REQUIRE = "force";
    env.DISPLAY = env.DISPLAY || ":0";
  } else {
    console.log("\n  Windows: sftp will ask for the password below.\n");
  }

  const r = spawnSync("sftp", [
    "-o", "StrictHostKeyChecking=accept-new",
    "-b", batch, `${USER}@${HOST}`
  ], {stdio: "inherit", env});

  rmSync(tmp, {recursive: true, force: true});
  if (r.error) die(`could not run sftp: ${r.error.message}`);
  if (r.status !== 0) die(`sftp exited ${r.status}. Nothing further was done.`);
}

/* ---------- main ---------- */

const files = shipped(die);
const dirs  = [...new Set(files.filter(f => f.includes("/"))
                               .map(f => f.slice(0, f.lastIndexOf("/"))))].sort();

if (DRY) {
  console.log(`\n  ${files.length} files, ${dirs.length} directories -> ${ROOT}\n`);
  for (const f of files) console.log("    " + f);
  console.log(`\n  gate: ${GO ? "REMOVED - the site would become PUBLIC" : "on"}\n`);
  process.exit(0);
}

const s = secrets();
const lines = [];

if (!LOCK) {
  for (const d of dirs) lines.push(`-mkdir ${ROOT}/${d}`);
  for (const f of files) lines.push(`put ${f} ${ROOT}/${f}`);
}

const tmp = mkdtempSync(join(tmpdir(), "gate-"));
if (GO) {
  /* Deleting both is what publishes the site. Done last, after the files are
     in place, so there is never a moment where an open door shows a half
     deploy. The leading - lets it pass when they are already gone. */
  lines.push(`-rm ${ROOT}/.htaccess`, `-rm ${ROOT}/.htpasswd`);
} else {
  writeFileSync(join(tmp, "htaccess"), HTACCESS(s.GATE_USER));
  writeFileSync(join(tmp, "htpasswd"), htpasswd(s.GATE_USER, s.GATE_PASSWORD));
  lines.push(`put ${join(tmp, "htaccess")} ${ROOT}/.htaccess`,
             `put ${join(tmp, "htpasswd")} ${ROOT}/.htpasswd`);
}

console.log(`\n  ${LOCK ? "gate only" : files.length + " files"} -> ${USER}@${HOST}:${ROOT}`);
sftp(lines, s.SFTP_PASSWORD);
rmSync(tmp, {recursive: true, force: true});

console.log(GO
  ? `\n  Done. The gate is gone: ${HOME} is PUBLIC.\n`
  : `\n  Done. ${HOME} asks for a password (user ${s.GATE_USER}).\n` +
    "  `node tools/deploy.mjs --go` is what makes it public.\n");
