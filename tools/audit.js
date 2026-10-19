import fs from "fs";
import path from "path";
import * as acorn from "acorn";
import * as walk from "acorn-walk";
/* Default to the shipped module tree; override with `node tools/audit.js <dir>`
   (the split pipeline used out/js, which is why this was once hard-coded). */
const ROOT=process.argv[2]||"js", files=[];
(function w(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);
  e.isDirectory()?w(p):e.name.endsWith(".js")&&files.push(p);}})(ROOT);
const BUILTIN=new Set(["window","document","console","Math","JSON","Object","Array","String","Number",
"Boolean","Date","Promise","Set","Map","RegExp","Error","fetch","URL","URLSearchParams","setTimeout",
"clearTimeout","setInterval","location","navigator","XLSX","CSS","Intl","isFinite","isNaN","parseInt",
"parseFloat","encodeURIComponent","decodeURIComponent","atob","btoa","TextDecoder","Uint8Array",
"ArrayBuffer","DataView","FileReader","Blob","CustomEvent","MouseEvent","Event","matchMedia","alert",
"requestAnimationFrame","structuredClone","globalThis","undefined","NaN","Infinity","self","history"]);
const info=new Map(), graph=new Map();
for(const f of files){
  const src=fs.readFileSync(f,"utf8");
  const ast=acorn.parse(src,{ecmaVersion:2022,sourceType:"module",locations:true});
  const imported=new Set(), local=new Set(), deps=[], named=[], exported=new Set();
  for(const n of ast.body){
    if(n.type==="ImportDeclaration"){
      deps.push(path.normalize(path.join(path.dirname(f),n.source.value)));
      n.specifiers.forEach(s=>{
        imported.add(s.local.name);
        /* Keep WHICH name is asked of WHICH module. A default or namespace
           import asks for nothing by name and is skipped. */
        if(s.type==="ImportSpecifier")
          named.push({from:path.normalize(path.join(path.dirname(f),n.source.value)),
                      name:s.imported.name});
      });
    } else {
      /* Every name this module PUBLISHES, so another module asking for one
         that is not there can be caught here rather than by the browser. */
      if(n.type==="ExportNamedDeclaration"){
        if(n.declaration){
          const dd=n.declaration;
          if(dd.type==="FunctionDeclaration"||dd.type==="ClassDeclaration") exported.add(dd.id.name);
          else if(dd.type==="VariableDeclaration") dd.declarations.forEach(d=>{
            if(d.id.type==="Identifier") exported.add(d.id.name);
            else if(d.id.type==="ObjectPattern") d.id.properties.forEach(q=>q.value&&q.value.type==="Identifier"&&exported.add(q.value.name));
          });
        }
        (n.specifiers||[]).forEach(sp=>exported.add((sp.exported||sp.local).name));
      }
      if(n.type==="ExportAllDeclaration") exported.add("*");
      const t=n.type==="ExportNamedDeclaration"?n.declaration:n;
      if(!t) continue;
      if(t.type==="FunctionDeclaration") local.add(t.id.name);
      else if(t.type==="VariableDeclaration") t.declarations.forEach(d=>d.id.type==="Identifier"&&local.add(d.id.name));
    }
  }
  /* Every name BOUND anywhere in the file, not just at top level: function and
     arrow parameters, nested declarations, catch params, class names, labels.
     Collecting only top-level declarations made the cross-module check fire on
     any common word used as a parameter here and declared at top level in some
     other module - `th(tbl,i,label,...)` against a `const label` elsewhere. */
  const bind=p=>{ if(!p) return;
    if(p.type==="Identifier") local.add(p.name);
    else if(p.type==="ObjectPattern") p.properties.forEach(q=>bind(q.value||q.argument));
    else if(p.type==="ArrayPattern") p.elements.forEach(bind);
    else if(p.type==="AssignmentPattern") bind(p.left);
    else if(p.type==="RestElement") bind(p.argument);
  };
  walk.full(ast,n=>{
    if(n.type==="FunctionDeclaration"||n.type==="FunctionExpression"||n.type==="ArrowFunctionExpression"){
      if(n.id) local.add(n.id.name); n.params.forEach(bind);
    }
    else if(n.type==="VariableDeclarator") bind(n.id);
    else if(n.type==="CatchClause") bind(n.param);
    else if(n.type==="ClassDeclaration"||n.type==="ClassExpression"){ if(n.id) local.add(n.id.name); }
    else if(n.type==="LabeledStatement") local.add(n.label.name);
  });

  // every identifier referenced at any depth
  const used=new Set();
  walk.full(ast,n=>{ if(n.type==="Identifier") used.add(n.name); });
  info.set(f,{imported,local,used,src,named,exported});
  graph.set(f,deps);
}
// a name is "unresolved" if used here, declared in SOME other module, and not imported
const declaredSomewhere=new Map();
for(const [f,i] of info) for(const n of i.local) declaredSomewhere.set(n,f);
let problems=0;
for(const [f,i] of info){
  const missing=[...i.used].filter(n=>declaredSomewhere.has(n)&&declaredSomewhere.get(n)!==f
                                    &&!i.imported.has(n)&&!i.local.has(n));
  if(missing.length){problems++;console.log("MISSING IMPORT",f,"->",[...new Set(missing)].join(", "));}
}
console.log(problems?`${problems} modules with missing imports`:"no missing imports");
/* Does every import path point at a file that exists? The check above finds a
   name used without being imported; it never looked at whether the module the
   import names is actually there, so a typo'd path passed silently as "no
   missing imports". That breaks the app at load, which only the browser smoke
   test would have caught - and only if it happened to be run. */
let dangling=0;
for(const [f,deps] of graph){
  for(const d of deps){
    if(!d.startsWith(".")&&!d.startsWith("/")&&!d.startsWith(ROOT)) continue;  // bare specifier: not ours
    const hit=[d,d+".js",path.join(d,"index.js")].some(c=>fs.existsSync(c));
    if(!hit){ dangling++; console.log("DANGLING IMPORT",f,"->",d); }
  }
}
console.log(dangling?`${dangling} imports point at a file that does not exist`:"every import resolves");
/* Does every NAMED import exist in the module it names?
   The two checks above catch a name used without an import, and an import
   path pointing at no file. Neither looks at whether the module actually
   publishes the name asked of it - so `import {fileToText} from "./x.js"`
   against an `x.js` that declares fileToText WITHOUT exporting it passed as
   "no missing imports". The browser does not forgive it: it refuses the whole
   module graph with "does not provide an export named", and the page is
   blank. Reproduced on js/tabs/guide.js importing fileToText from
   js/io/crispor.js before that function was exported. */
let unexported=0;
for(const [f,inf] of info){
  for(const {from,name} of (inf.named||[])){
    const cand=[from,from+".js",path.join(from,"index.js")].find(c=>info.has(c));
    if(!cand) continue;                       // dangling: already reported above
    const ex=info.get(cand).exported;
    if(ex.has("*")) continue;                 // re-exports: not resolved here
    if(!ex.has(name)){
      unexported++;
      console.log("NOT EXPORTED",f,"->",name,"from",cand);
    }
  }
}
console.log(unexported?`${unexported} named import(s) the target does not export`
                      :"every named import is exported by its module");

// cycles
const st=new Map(),cyc=[];
(function(){function dfs(n,stk){st.set(n,1);stk.push(n);
  for(const m of (graph.get(n)||[])){ if(st.get(m)===1) cyc.push(stk.slice(stk.indexOf(m)).concat(m));
    else if(!st.get(m)&&graph.has(m)) dfs(m,stk);} stk.pop();st.set(n,2);}
  for(const n of graph.keys()) if(!st.get(n)) dfs(n,[]);})();
const u=[...new Set(cyc.map(c=>c.map(x=>x.replace("out/js/","")).join(" -> ")))];
console.log(u.length?`CYCLES: ${u.length}`:"no cycles");
u.forEach(c=>console.log("  "+c));

/* Exit non-zero on any finding. Without this the script printed its failures
   and still returned 0, so CI would report a green build over a broken module
   graph - the one thing the audit exists to prevent. */
const failed=problems+dangling+unexported+u.length;
if(failed) console.log(`\naudit FAILED: ${problems} missing-import module(s), ${dangling} dangling import(s), ${unexported} unexported name(s), ${u.length} cycle(s)`);
process.exit(failed?1:0);
