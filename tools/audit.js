const fs=require("fs"),path=require("path"),acorn=require("acorn"),walk=require("acorn-walk");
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
  const imported=new Set(), local=new Set(), deps=[];
  for(const n of ast.body){
    if(n.type==="ImportDeclaration"){
      deps.push(path.normalize(path.join(path.dirname(f),n.source.value)));
      n.specifiers.forEach(s=>imported.add(s.local.name));
    } else {
      const t=n.type==="ExportNamedDeclaration"?n.declaration:n;
      if(!t) continue;
      if(t.type==="FunctionDeclaration") local.add(t.id.name);
      else if(t.type==="VariableDeclaration") t.declarations.forEach(d=>d.id.type==="Identifier"&&local.add(d.id.name));
    }
  }
  // every identifier referenced at any depth
  const used=new Set();
  walk.full(ast,n=>{ if(n.type==="Identifier") used.add(n.name); });
  info.set(f,{imported,local,used,src});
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
// cycles
const st=new Map(),cyc=[];
(function(){function dfs(n,stk){st.set(n,1);stk.push(n);
  for(const m of (graph.get(n)||[])){ if(st.get(m)===1) cyc.push(stk.slice(stk.indexOf(m)).concat(m));
    else if(!st.get(m)&&graph.has(m)) dfs(m,stk);} stk.pop();st.set(n,2);}
  for(const n of graph.keys()) if(!st.get(n)) dfs(n,[]);})();
const u=[...new Set(cyc.map(c=>c.map(x=>x.replace("out/js/","")).join(" -> ")))];
console.log(u.length?`CYCLES: ${u.length}`:"no cycles");
u.forEach(c=>console.log("  "+c));
