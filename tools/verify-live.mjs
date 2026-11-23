/* What the host actually does with the files, once they are on it.
 *
 * Everything else in this repository can be checked before a deploy. This
 * cannot: whether OVH loads mod_headers, whether Basic auth really engages,
 * whether the build on the wire is the build in this working tree, and
 * whether anything that should never leave the machine is being served. The
 * cache rules in tools/deploy.mjs sit inside <IfModule mod_headers.c> and are
 * skipped IN SILENCE if the module is absent - a deploy that looks perfect
 * and serves no Cache-Control at all, which across 48 independently cached ES
 * modules is how a browser comes to run half of one build and half of
 * another.
 *
 * So this runs against the live host and reports what it finds, rather than
 * what the configuration intended.
 *
 *   node tools/verify-live.mjs            while the preview gate is up
 *   node tools/verify-live.mjs --public   after `deploy.mjs --go`
 *
 * While the gate is up every path answers 401, which is correct and which
 * also HIDES the "nothing private is served" check: a 401 for /.git/config
 * proves only that the gate is on. That check means something only on the
 * public run, and this script says so rather than quietly counting it.
 *
 * The gate password comes from deploy.secrets, the same git-ignored file
 * tools/deploy.mjs reads. It is used in an Authorization header and is never
 * printed, not even on failure.
 */
import {readFileSync, existsSync} from "fs";
import {shipped} from "./shipping.mjs";
import {HOME} from "../js/core/site.js";
import {VERSION} from "../js/version.js";

const PUBLIC=process.argv.includes("--public");
const die=m=>{ console.error("\n  "+m+"\n"); process.exit(1); };

function gate(){
  if(!existsSync("deploy.secrets")) return null;
  const out={};
  for(const line of readFileSync("deploy.secrets","utf8").split(/\r?\n/)){
    const m=line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if(m) out[m[1]]=m[2];
  }
  if(!out.GATE_PASSWORD) return null;
  return {user:out.GATE_USER||"preview",pass:out.GATE_PASSWORD};
}
const G=gate();
if(!PUBLIC&&!G)
  die("deploy.secrets has no GATE_PASSWORD, so the gated site cannot be read.\n"+
      "  Fill it in, or run with --public if the gate is already down.");

const auth=G?{Authorization:"Basic "+Buffer.from(`${G.user}:${G.pass}`).toString("base64")}:{};
let n=0,p=0;
const ok=(name,cond,extra="")=>{n++;console.log(`${cond?"PASS":"FAIL"} ${name}`+(cond?"":"  "+JSON.stringify(extra)));if(cond)p++;};

/* Never throws. A verification tool that dies on the first network problem
   reports nothing about the problem - which is what this one did the first
   time it was pointed at the domain, where OVH answers with its cluster
   certificate and node rejects the handshake. The failure IS the finding, so
   it comes back as data. */
const head=async(path,withAuth=true)=>{
  try{
    const r=await fetch(HOME+path,{method:"GET",headers:withAuth?auth:{},redirect:"manual"});
    return {status:r.status,headers:Object.fromEntries(r.headers),
            body:r.status===200?await r.text():""};
  }catch(e){
    const c=e&&e.cause||{};
    return {status:0,headers:{},body:"",
            error:c.code||e.code||"FETCH_FAILED",reason:c.reason||e.message};
  }
};

console.log(`\n  ${HOME}  —  ${PUBLIC?"public":"behind the preview gate"}\n`);

/* ---- 0. the certificate, before anything else ----
   Everything this site states about itself is https: the canonical URL, the
   sitemap, robots.txt. If the host presents a certificate for something else,
   a visitor meets a full-page browser warning before they ever see the page,
   and no other check here means anything. Measured on 2026-11-21, before the
   first deploy: the host answered with CN=cluster129.hosting.ovh.net, which
   is OVH's shared cluster and not this domain - the free Let's Encrypt
   certificate had not been issued for it yet. */
{
  const r=await head("/",false);
  const certWrong=r.error==="ERR_TLS_CERT_ALTNAME_INVALID";
  ok("the host presents a certificate for this domain",!certWrong,r.reason||r.error||"");
  if(certWrong){
    console.log("\n  The certificate is for another name, so every visitor sees a security");
    console.log("  warning. On OVH shared hosting this is the free SSL certificate: enable");
    console.log("  it in the control panel for this domain and wait for it to be issued.");
    console.log("  Nothing below this line can be trusted until it is.\n");
  }
  if(r.error&&!certWrong)
    ok("the host answers at all",false,r.error+" "+(r.reason||""));
  /* And STOP. Every check below reads a response, so with no response they
     would report what was never measured: "no Cache-Control at all" when the
     header was never seen, and - worse - "nothing outside the published list
     is reachable" PASSING because nothing at all is reachable. An assertion
     that passes when the measurement failed is the defect this whole suite
     exists to refuse; it does not get to live in the tool that checks the
     deploy. */
  if(r.error){
    console.log(`  ${p}/${n} checked — stopping here, because nothing below`);
    console.log("  can be measured until the host answers.\n");
    process.exit(1);
  }
}

/* ---- 1. the gate ---- */
if(!PUBLIC){
  const bare=await head("/",false);
  ok("the site asks for a password",bare.status===401,bare.status);
  ok("...with HTTP Basic, which is what the .htaccess declares",
     /basic/i.test(bare.headers["www-authenticate"]||""),bare.headers["www-authenticate"]);
}else{
  const bare=await head("/",false);
  ok("the site answers without a password",bare.status===200,bare.status);
}

/* ---- 2. it is THIS build ---- */
const home=await head("/");
ok("the home page is served",home.status===200,home.status);
const ours=home.body.includes(VERSION.build)||await (async()=>{
  const v=await head("/js/version.js");
  return v.body.includes(`build:"${VERSION.build}"`);
})();
ok("...and it is the build in this working tree",ours,VERSION.build);
/* Everything below reads headers and files that belong to THIS site. Before
   the first deploy the host answers with its own placeholder - OVH serves a
   "Site en construction" page - and measuring that would report two things
   that are not true: that the cache rules are missing (there is no .htaccess
   up there yet, so of course they are) and that files are missing (nothing
   was ever uploaded). The first of those is the worse lie, because it names
   mod_headers as the suspect and would send someone hunting a host feature
   over an empty directory. */
if(!ours){
  console.log("\nSKIP the cache rules, and SKIP the file count:");
  console.log("  the host is not serving this site yet, so there is nothing of");
  console.log("  ours to measure. Deploy first, then run this again.\n");
  console.log(`  ${p}/${n} checked\n`);
  process.exit(1);
}

/* ---- 3. the cache rules, which is the whole reason this file exists ---- */
const revalidate=["/index.html","/js/app.js","/css/app.css"];
for(const f of revalidate){
  const r=await head(f);
  const cc=r.headers["cache-control"]||"";
  ok(`${f} is revalidated on every load`,/no-cache/.test(cc),cc||"(no Cache-Control at all)");
}
const font=shipped().find(f=>f.endsWith(".woff2"));
if(font){
  const r=await head("/"+font);
  const cc=r.headers["cache-control"]||"";
  ok("a font is cached for a year",/immutable/.test(cc),cc||"(no Cache-Control at all)");
}
console.log("    (no Cache-Control anywhere means mod_headers is not loaded on this host)");

/* ---- 4. nothing private is served ---- */
const PRIVATE=["/.htaccess","/.htpasswd","/.git/config","/deploy.secrets",
               "/package.json","/tools/deploy.mjs","/logs/e2e-src.tgz"];
if(PUBLIC){
  const leaked=[];
  for(const f of PRIVATE){
    const r=await head(f,false);
    if(r.status===200) leaked.push(f);
  }
  ok("nothing outside the published list is reachable",leaked.length===0,leaked);
}else{
  console.log("SKIP nothing outside the published list is reachable"+
              "  (every path answers 401 while the gate is up - run again after --go)");
}

/* ---- 5. the upload is complete ---- */
const files=shipped();
const missing=[];
for(const f of files){
  try{
    const r=await fetch(`${HOME}/${f}`,{method:"HEAD",headers:auth});
    if(r.status!==200) missing.push(`${f} ${r.status}`);
  }catch(e){ missing.push(`${f} ${(e.cause&&e.cause.code)||"unreachable"}`); }
}
ok(`all ${files.length} published files are on the host`,missing.length===0,missing.slice(0,6));

console.log(`\n  ${p}/${n} passed\n`);
process.exit(p===n?0:1);
