import ts from "typescript";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, posix } from "node:path";
import { semaBul } from "./sema.mjs";

const source = /\.[cm]?[jt]sx?$/;
const test = /(^|\/)(tests?|spec|__tests__)\/|\.(test|spec)\./i;
const digest = text => createHash("sha256").update(text).digest("hex");
export function files(g) {
  return new Map(g.dosyalar.map(file=>[file,digest(readFileSync(join(g.kok,file)))]));
}
function local(file,spec,names) {
  if (!spec?.startsWith(".")) return;
  const p=posix.join(posix.dirname(file),spec);
  return [p,...[".js",".mjs",".ts",".mts",".cjs",".cts"].flatMap(ext=>[p+ext,p+"/index"+ext]),
    p.replace(/\.js$/,".ts")].find(x=>names.has(x));
}

// No project tsconfig, plugins, or module execution. Over-approximate dependencies
// at module level and retain individual call sites as review context only.
export function impact(g,base=null) {
  const hashes=files(g), changed=new Set();
  for (const [file,hash] of hashes) if (!base || base.get(file)!==hash) changed.add(file);
  if (base) for (const file of base.keys()) if (!hashes.has(file)) changed.add(file);
  const edges=new Map(), inverse=new Map(), nodes=[], schemas=[], issues=[];
  const known=new Set([...hashes.keys(),...(base?.keys()??[])]);
  const add=(map,key,value)=>{
    if (!map.has(key)) map.set(key,new Set());
    map.get(key).add(value);
  };
  for (const file of hashes.keys()) {
    if (!source.test(file) || file.endsWith(".d.ts")) continue;
    const body=readFileSync(join(g.kok,file),"utf8");
    const sf=ts.createSourceFile(file,body,ts.ScriptTarget.Latest,true);
    const line=n=>sf.getLineAndCharacterOfPosition(n.getStart(sf)).line+1;
    if (sf.parseDiagnostics.length) {
      issues.push({file,code:sf.parseDiagnostics[0].code});
      continue;
    }
    if (!test.test(file)) schemas.push(...semaBul(sf,{typed:true}));
    const imports=new Map(), calls=[], candidates=[], constants=new Set();
    let risk=0;
    const link=spec=>{
      const dep=local(file,spec,known);
      if (dep) { add(edges,file,dep); add(inverse,dep,file); }
      return dep;
    };
    for (const s of sf.statements) {
      if (!(ts.isImportDeclaration(s)||ts.isExportDeclaration(s))) continue;
      const dep=link(s.moduleSpecifier?.text);
      if (!dep) continue;
      const clause=s.importClause;
      if (clause?.name) imports.set(clause.name.text,dep);
      const binding=clause?.namedBindings;
      if (binding?.name) imports.set(binding.name.text,dep);
      for (const e of binding?.elements??[]) imports.set(e.name.text,dep);
    }
    function walk(n) {
      if (ts.isCallExpression(n)) {
        const e=n.expression;
        if ((e.kind===ts.SyntaxKind.ImportKeyword || e.text==="require") && n.arguments.length===1 &&
          ts.isStringLiteral(n.arguments[0])) link(n.arguments[0].text);
        const target=imports.get(e.text ?? e.expression?.text);
        if (target && calls.length<30) calls.push({line:line(n),callee:e.getText(sf).slice(0,86),target});
      }
      if (ts.isIfStatement(n) || ts.isCaseClause(n) || ts.isConditionalExpression(n) ||
          ts.isAwaitExpression(n) || ts.isThrowStatement(n)) {
        risk++;
        if (candidates.length<10) candidates.push(line(n));
      }
      if (ts.isNumericLiteral(n) && constants.size<32 && Number.isSafeInteger(+n.text)) constants.add(+n.text);
      ts.forEachChild(n,walk);
    }
    walk(sf);
    nodes.push({file,changed:changed.has(file),risk,calls,branches:candidates,constants:[...constants],test:test.test(file)});
  }
  const all=Array.from(changed).some(f=>!source.test(f));
  const trail=new Map();
  const queue=all ? nodes.map(n=>n.file) : [...changed];
  for (const file of queue) trail.set(file,null);
  for (const file of queue) for (const caller of inverse.get(file)??[]) {
    if (!trail.has(caller)) {trail.set(caller,file);queue.push(caller);}
  }
  const impacted=nodes.filter(n=>trail.has(n.file)).sort((a,b)=>Number(b.changed)-Number(a.changed)||b.risk-a.risk||a.file.localeCompare(b.file));
  const byFile=new Map(nodes.map(n=>[n.file,n]));
  const snippet=(path,at)=>{
    const lines=readFileSync(join(g.kok,path),"utf8").split("\n");
    const start=Math.max(1,at-3);
    return {file:path,start,source:lines.slice(start-1,start+12).join("\n").slice(0,900)};
  };
  const context=(file,at)=>{
    const n=byFile.get(file);
    const chain=[file];
    while (chain.length<5 && trail.get(chain.at(-1))) chain.push(trail.get(chain.at(-1)));
    const caller=Array.from(inverse.get(file)??[]).map(f=>byFile.get(f)).find(c=>c?.calls.some(x=>x.target===file));
    const call=caller?.calls.find(x=>x.target===file);
    const target=byFile.get(chain[1]??n.calls[0]?.target);
    return {chain,calls:n.calls.slice(0,4),focus:snippet(file,at??n.branches[0]??1),
      caller:call?snippet(caller.file,call.line):undefined,
      dependency:target?snippet(target.file,target.branches[0]??1):undefined};
  };
  const report={changed:base?[...changed]:null,conservative:all,modules:nodes.length,
    edges:[...edges].flatMap(([a,bs])=>[...bs].map(b=>[a,b])),
    impacted:impacted.map(n=>n.file),issues,contexts:impacted.slice(0,16).map(n=>context(n.file))};
  const rank=new Map(report.impacted.map((p,i)=>[p,i]));
  return {report,context,byFile,schemas:schemas.filter(s=>rank.has(s.modul)).sort((a,b)=>rank.get(a.modul)-rank.get(b.modul))};
}
