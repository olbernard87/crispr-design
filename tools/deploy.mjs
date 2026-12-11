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
import {pathToFileURL} from "node:url";

const HOST = "ftp.cluster129.hosting.ovh.net";
const USER = "crisprc";
/* The home directory is NOT /home/<user> on OVH shared hosting. This script
   carried "/home/crisprc/www" from the day it was written - a guess, never
   run against the host - and every put would have failed with "No such file".
   The real path is in the console under FTP-SSH, "Chemin du repertoire home",
   read there on 2026-11-22: /homez.1019/crisprc. It is absolute on purpose:
   the uploads could be relative to the SFTP login directory, but the gate's
   AuthUserFile cannot - Apache resolves that against the filesystem, not
   against an SFTP session - and one constant that is right everywhere beats
   two that have to agree.
   If OVH ever migrates the account the number changes; the deploy then fails
   on the first put rather than silently, and tools/verify-live.mjs would find
   no files on the host. */
const HOME_DIR = "/homez.1019/crisprc";
/* Exported so tools/test.mjs asserts the batch against the path the script
   actually uses, rather than against a copy of it that went stale the day
   the real one was corrected. */
export const ROOT = HOME_DIR + "/www";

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

/* The cache rules, which belong to the PUBLIC site as much as to the gated
   one - so they live in both bodies, and --go replaces .htaccess instead of
   deleting it.
   Why they matter here: the site is a graph of ES modules, and a browser
   caches each module under its own URL. Revalidate one and serve another from
   cache and the page runs a MIXED build - the stamp it prints then describes
   only part of the code that produced a result, which is the single thing
   that stamp exists to rule out. Without this file Apache sends no
   Cache-Control at all and browsers fall back to heuristic caching, which is
   how a reader ends up on last week's code with nothing to tell them.
   no-cache is not "do not store": it is "ask before reusing", and the answer
   is a 304 of a few hundred bytes. */
const CACHE = [
  "# Written by tools/deploy.mjs.",
  "<IfModule mod_headers.c>",
  "  # Everything whose content can change a result: revalidated every load.",
  "  <FilesMatch \"\\.(html|js|css|json)$\">",
  "    Header set Cache-Control \"no-cache, must-revalidate\"",
  "  </FilesMatch>",
  "  # Fonts carry their content in their name and never change silently.",
  "  <FilesMatch \"\\.(woff2)$\">",
  "    Header set Cache-Control \"public, max-age=31536000, immutable\"",
  "  </FilesMatch>",
  "</IfModule>",
  "# If mod_headers is missing, the block above is skipped in silence and the",
  "# server goes back to heuristic caching. That case is not left unanswered:",
  "# js/app.js re-reads js/version.js on load and whenever the tab returns to",
  "# the foreground, and tells the reader on screen when the build running is",
  "# no longer the one being served. It does not depend on this file.",
  ""];

/* user set -> the preview gate on top of the cache rules; user null -> the
   public body, which is the cache rules alone. Exported so tools/test.mjs can
   assert what each one contains rather than trust this comment. */
export const htaccessBody = user => (user
  ? CACHE.concat([
      "# The site is not public yet: this asks for a password over the whole",
      "# tree. `node tools/deploy.mjs --go` replaces this file with the same",
      "# cache rules and no password.",
      "AuthType Basic",
      `AuthName "crispr-design - preview"`,
      `AuthUserFile ${ROOT}/.htpasswd`,
      "Require valid-user",
      "",
      `# user: ${user}`,
      ""])
  : CACHE).join("\n");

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
  /* SFTP_PASSWORD is OPTIONAL, and that is the point. An SSH key is the
     better credential here: nothing to type, nothing to keep in a file,
     nothing to leak, and no 15-character transcription to get wrong. OVH's
     shared hosting takes a public key on the FTP user, and sftp offers
     publickey before password, so a key simply wins and this field is never
     read. Left empty, the script says so once and lets ssh try the key; the
     failure, if it comes, is then ssh's own and legible.
       Measured against the live host before this was relaxed: the server
     offers "publickey,password" for this user, and the SSH_ASKPASS helper IS
     invoked and IS answered - so a rejection means the VALUE was refused, not
     that the plumbing swallowed it. That is what makes a missing password a
     reasonable state rather than a misconfiguration. */
  if (!out.SFTP_PASSWORD)
    console.log("\n  deploy.secrets has no SFTP_PASSWORD - relying on an SSH key.\n");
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
  /* No password, no askpass: ssh then has only its keys to offer, which is
     exactly what we want it to try. Forcing an empty one through SSH_ASKPASS
     would spend the server's password attempt on an empty string and bury the
     key's own error underneath it. */
  if (!password) {
    /* nothing to arrange */
  } else if (!win) {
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

  /* BatchMode=no, and BEFORE -b, which is not a style choice.
     sftp -b appends -obatchmode yes to the ssh command line at the position
     where -b appears, and BatchMode=yes is what turns OFF every password
     prompt - the terminal one this script promises Windows users, and
     SSH_ASKPASS with it. So this script could never have authenticated by
     password on either platform; it was only ever going to work against a
     host that takes a key. Raised by an outside review and then measured
     here, because the fix depends on two behaviours that are easy to assume
     the wrong way round:
       sftp -S <echo> -b f -o BatchMode=no u@h  ->  -obatchmode yes -o BatchMode=no
       sftp -S <echo> -o BatchMode=no -b f u@h  ->  -o BatchMode=no -obatchmode yes
       ssh -G -o BatchMode=no -o BatchMode=yes  ->  batchmode no
       ssh -G -o BatchMode=yes -o BatchMode=no  ->  batchmode yes
     The first -o wins, so ours has to come first. OpenSSH 9.6p1.
     Then run end to end against a real sshd with password authentication and
     this same SSH_ASKPASS helper, which is the only way to be sure, since
     every step above is about a prompt that never appears:
       as written, no override   ->  Permission denied (publickey,password,
                                     keyboard-interactive), exit 255
       -o BatchMode=no before -b ->  file transferred, exit 0
       -o BatchMode=no after -b  ->  Permission denied, exit 255
     -b is kept: it is what makes sftp stop at the first failed command
     instead of carrying on through the rest of the upload. */
  const r = spawnSync("sftp", [
    "-o", "BatchMode=no",
    "-o", "StrictHostKeyChecking=accept-new",
    "-b", batch, `${USER}@${HOST}`
  ], {stdio: "inherit", env});

  rmSync(tmp, {recursive: true, force: true});
  if (r.error) die(`could not run sftp: ${r.error.message}`);
  if (r.status !== 0) die(`sftp exited ${r.status}. Nothing further was done.`);
}

/* THE ORDER OF THE BATCH, which is the only thing standing between an
 * unpublished site and the open internet, and which was wrong.
 *
 * The files went up first and the gate last. The docblock at the top of this
 * file says it plainly - "the first file written into www/ is live to the
 * whole internet" - and then the code wrote all 78 of them before the
 * .htaccess that was supposed to be covering them. On a first deploy that is
 * the entire upload, over a domain that already resolves. Raised by an
 * outside review.
 *
 * Gating:  .htpasswd, then .htaccess, then the files. The password file goes
 *          first so there is no moment where .htaccess names an AuthUserFile
 *          that does not exist yet, which is a 500 rather than a hole, but a
 *          needless one.
 * Going public: the files, then .htpasswd, then .htaccess. Removing the
 *          password file while the gate still stands means requests get a
 *          500 for an instant; removing the gate first would leave .htpasswd
 *          readable at a known path for that same instant, on a server whose
 *          handling of dot-ht files this script does not control. A moment of
 *          500 is recoverable, a leaked hash is not.
 *          The gate is now REPLACED rather than deleted: the same file also
 *          carries the cache rules, and a public site with no .htaccess gets
 *          no Cache-Control at all - which is the mixed-build case. So the
 *          last line of a --go run writes the public body over the gated one,
 *          after the password file is gone.
 * Pure, and exported, so tools/test.mjs can assert the order rather than
 * trust this comment. */
/* What OVH puts in an empty docroot, and why it has to be removed rather
   than written over. A new hosting carries a placeholder at www/index.html
   which is NOT a file: it is a symlink owned by ovh, pointing at OVH's "Site
   en construction" page. sftp's put follows the link and fails on the far
   side, so the very first deploy died on the first real file - after the gate
   had already gone up, which is at least the safe half. Measured on the live
   host, 2026-12-11:
     lrwxrwxrwx 1 ovh users 38 Aug 12 09:36 index.html
   Removing it first is enough, and costs nothing afterwards: put truncates an
   ordinary file happily, so this is a no-op on every later deploy, and the
   leading - lets it pass when there is nothing there.
     Deliberately a named list rather than an rm before all 81 files. A
   delete-then-write for every path would turn one interrupted transfer into a
   hole in a live site, and index.html is the only path OVH pre-creates. If a
   future deploy dies on some other file with "dest open ... No such file or
   directory", that file is another placeholder and belongs here. */
export const OVH_PLACEHOLDERS = ["index.html"];

/* sftp's put carries the LOCAL file's mode to the server, and this repository
   is read through a Windows mount that presents every file as 0700. So a
   deploy that otherwise succeeded completely left all 81 files owner-only:
     -rwx------ 1 crisprc users 69793 index.html
   Apache runs as another user, could not read them, and answered 403 - not
   401, which is what made it legible: the gate was working, the files behind
   it were not readable. The .htaccess and .htpasswd escaped it only because
   they are generated into this machine's own tmp, at a normal umask, rather
   than read from the mount.
     So the mode is set explicitly rather than inherited, for EVERY put
   including the gate's own two: a umask change on whatever machine runs the
   deploy must not be able to take the site down again. 644 is what a served
   file needs; directories come from the server's own mkdir at 755 and are
   left alone. There is no recursive chmod in sftp and no shell on this
   hosting plan, so it is one line per file - cheap, and deterministic in a
   way a glob would not be. */
export const FILE_MODE = "644";

export function plan({files, dirs, go, lock, htaccess, htpasswd: htpw}) {
  const L = [];
  /* Every put, and the chmod that makes it readable, as one step - so the two
     cannot drift apart as the batch is reordered. */
  const put = (src, dest) => L.push(`put ${src} ${dest}`, `chmod ${FILE_MODE} ${dest}`);
  const upload = () => {
    if (lock) return;
    for (const d of dirs) L.push(`-mkdir ${ROOT}/${d}`);
    for (const f of files) {
      if (OVH_PLACEHOLDERS.includes(f)) L.push(`-rm ${ROOT}/${f}`);
      put(f, `${ROOT}/${f}`);
    }
  };
  if (go) {
    upload();
    /* The leading - lets it pass when it is already gone. */
    L.push(`-rm ${ROOT}/.htpasswd`);
    put(htaccess, `${ROOT}/.htaccess`);
  } else {
    put(htpw, `${ROOT}/.htpasswd`);
    put(htaccess, `${ROOT}/.htaccess`);
    upload();
  }
  return L;
}

/* ---------- main ----------
 *
 * Behind a run-directly guard, so that importing this file - which
 * tools/test.mjs does, to assert the order plan() produces - cannot deploy
 * anything. Same spelling as tools/stamp.mjs, and for the same reason:
 * `file://` + process.argv[1] is wrong on Windows. */
if (import.meta.url === pathToFileURL(process.argv[1]).href) {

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
const tmp = mkdtempSync(join(tmpdir(), "gate-"));
/* Written on every run, gated or public: --go uploads the public body rather
   than deleting the file. */
writeFileSync(join(tmp, "htaccess"), htaccessBody(GO ? null : s.GATE_USER));
if (!GO) writeFileSync(join(tmp, "htpasswd"), htpasswd(s.GATE_USER, s.GATE_PASSWORD));
const lines = plan({files, dirs, go: GO, lock: LOCK,
                    htaccess: join(tmp, "htaccess"),
                    htpasswd: join(tmp, "htpasswd")});

console.log(`\n  ${LOCK ? "gate only" : files.length + " files"} -> ${USER}@${HOST}:${ROOT}`);
sftp(lines, s.SFTP_PASSWORD);
rmSync(tmp, {recursive: true, force: true});

console.log(GO
  ? `\n  Done. The gate is gone: ${HOME} is PUBLIC.\n`
  : `\n  Done. ${HOME} asks for a password (user ${s.GATE_USER}).\n` +
    "  `node tools/deploy.mjs --go` is what makes it public.\n");

}
