// A view is a probe, never a contract. Its return value and absence of state
// changes must still be checked by the isolated worker on every replay.
import ts from "typescript";
import {readFileSync} from "node:fs";
import {join,posix} from "node:path";

const safe=k=>typeof k==="string" && k.length<=128 && !["__proto__","prototype","constructor"].includes(k);
const object=v=>v!==null && typeof v==="object" && !Array.isArray(v);
const site=n=>({dosya:n.getSourceFile().fileName,satir:n.getSourceFile().getLineAndCharacterOfPosition(n.getStart()).line+1});
const bare=n=>n && ts.skipOuterExpressions(n);
function walk(node,visit) {
  if (visit(node)!==false) ts.forEachChild(node,child=>walk(child,visit));
}

// Use TS's lexical bindings (including shadowing), with no tsconfig, module
// resolution, ambient libraries or filesystem access by the compiler.
function bindings(files) {
  const host={
    getSourceFile:f=>files.get(f), fileExists:f=>files.has(f), readFile:f=>files.get(f)?.text,
    getDefaultLibFileName:()=>"",getCurrentDirectory:()=>"",getCanonicalFileName:f=>f,
    useCaseSensitiveFileNames:()=>true,getNewLine:()=>"\n"
  };
  const opts={noResolve:true,noLib:true,types:[],allowJs:true,target:ts.ScriptTarget.Latest};
  const checker=ts.createProgram([...files.keys()],opts,host).getTypeChecker();
  return n=>{
    const symbol=ts.isShorthandPropertyAssignment(n.parent) && n.parent.name===n
      ? checker.getShorthandAssignmentValueSymbol(n.parent) : checker.getSymbolAtLocation(n);
    const ds=symbol?.declarations;
    return ds?.length===1 ? ds[0] : undefined;
  };
}

function resolve(n,decl,depth=0) {
  n=bare(n);
  if (!n || !ts.isIdentifier(n)) return n;
  if (depth>=8) return;
  const d=decl(n);
  if (d && ts.isVariableDeclaration(d) && (d.parent.flags & ts.NodeFlags.Const))
    return resolve(d.initializer,decl,depth+1);
  return n;
}

function imported(n,decl,mod) {
  n=resolve(n,decl);
  if (!n || !ts.isIdentifier(n)) return;
  const d=decl(n);
  if (!d || !ts.isImportSpecifier(d) || d.isTypeOnly || d.parent.parent.isTypeOnly) return;
  const path=d.parent.parent.parent.moduleSpecifier.text;
  if (path?.startsWith(".") && posix.join(posix.dirname(d.getSourceFile().fileName),path)===mod)
    return (d.propertyName??d.name).text;
}

// Only follow helpers with a single return expression, never an arbitrary
// object with a similarly named method. A bare Promise is not an instance.
function instance(n,decl,plan,depth=0,awaited=false) {
  n=resolve(n,decl);
  if (!n || depth>6) return false;
  if (ts.isAwaitExpression(n)) return instance(n.expression,decl,plan,depth+1,true);
  if (ts.isNewExpression(n)) return imported(n.expression,decl,plan.module)===plan.className;
  if (!ts.isCallExpression(n)) return false;
  const fn=resolve(n.expression,decl);
  const d=fn && ts.isIdentifier(fn) ? decl(fn) : fn;
  if (!d?.body || !ts.isFunctionLike(d) || d.asteriskToken) return false;
  const async=d.modifiers?.some(m=>m.kind===ts.SyntaxKind.AsyncKeyword);
  if (async && !awaited) return false;
  const results=[];
  if (!ts.isBlock(d.body)) results.push(d.body);
  else walk(d.body,x=>{
    if (ts.isFunctionLike(x)) return false;
    if (ts.isReturnStatement(x)) results.push(x.expression);
  });
  return results.length===1 && instance(results[0],decl,plan,depth+1,awaited);
}

// Closed data subset. No computed keys, spreads, methods or calls. The shared
// budget also bounds expansion of repeated references to nested constants.
function literal(node,decl,budget={left:160},depth=0) {
  if (depth>8 || --budget.left<0) return;
  const n=resolve(node,decl);
  if (!n) return;
  if (ts.isStringLiteralLike(n) && n.text.length<=512) return n.text;
  if (ts.isNumericLiteral(n) && Number.isFinite(Number(n.text))) return Number(n.text);
  if (ts.isPrefixUnaryExpression(n) && n.operator===ts.SyntaxKind.MinusToken && ts.isNumericLiteral(n.operand)
      && Number.isFinite(Number(n.operand.text))) return -Number(n.operand.text);
  if (n.kind===ts.SyntaxKind.TrueKeyword) return true;
  if (n.kind===ts.SyntaxKind.FalseKeyword) return false;
  if (n.kind===ts.SyntaxKind.NullKeyword) return null;
  const parse=e=>literal(e,decl,budget,depth+1);
  if (ts.isArrayLiteralExpression(n) && n.elements.length<=32) {
    const items=n.elements.map(parse);
    if (!items.includes(undefined)) return items;
  }
  if (!ts.isObjectLiteralExpression(n) || n.properties.length>32) return;
  const out={};
  for (const p of n.properties) {
    const shorthand=ts.isShorthandPropertyAssignment(p) && !p.objectAssignmentInitializer;
    if ((!shorthand && !ts.isPropertyAssignment(p)) || !safe(p.name.text) || Object.hasOwn(out,p.name.text)) return;
    const value=parse(shorthand ? p.name : p.initializer);
    if (value===undefined) return;
    out[p.name.text]=value;
  }
  return out;
}

// Bind switches to this function's query parameter, never a switch on some
// unrelated state field, even if it has the very same property name.
function branches(fn,decl) {
  const request=Symbol("request"), result=[];
  let remaining=32;
  // Follow data origins only. A wrapper taking one dynamic input and literal
  // options can preserve the request shape, but that is only a search hint.
  function origin(expr,env,depth=0) {
    if (depth>6) return;
    const x=resolve(expr,decl);
    if (!x) return;
    const source=e=>origin(e,env,depth+1);
    if (ts.isIdentifier(x)) {
      const d=decl(x);
      if (env.has(d)) return env.get(d);
      if (!d || !ts.isBindingElement(d) || d.dotDotDotToken || !ts.isObjectBindingPattern(d.parent)) return;
      const owner=d.parent.parent;
      if (env.get(owner)===request || (ts.isVariableDeclaration(owner) &&
          (owner.parent.flags & ts.NodeFlags.Const) && source(owner.initializer)===request))
        return (d.propertyName??d.name).text;
    }
    if (ts.isCallExpression(x) && ts.isIdentifier(x.expression) && x.arguments.length>0 &&
        x.arguments.length<=4 && x.arguments.slice(1).every(a=>literal(a,decl)!==undefined))
      return source(x.arguments[0]);
    if ((ts.isPropertyAccessExpression(x) || ts.isElementAccessExpression(x)) && source(x.expression)===request)
      return ts.isPropertyAccessExpression(x) ? x.name.text : literal(x.argumentExpression,decl);
  }

  // Follow direct calls to local dispatchers, carrying the actual parameter
  // bindings and any outer case constraints. Never resolve or execute imports.
  function scan(target,env,outer,stack) {
    if (stack.includes(target) || stack.length>=4 || remaining--<=0) return;
    walk(target.body,n=>{
      if (ts.isFunctionLike(n) || result.length>=128) return false;
      if (!ts.isSwitchStatement(n)) return;
      const key=origin(n.expression,env);
      if (!safe(key)) return;
      for (const clause of n.caseBlock.clauses) {
        if (result.length>=128) break;
        const tagged=ts.isCaseClause(clause);
        const value=tagged ? literal(clause.expression,decl) : undefined;
        if (tagged && !["string","number","boolean"].includes(typeof value)) continue;
        const tag=tagged ? {...outer,[key]:value} : outer;
        const fields=new Set();
        walk(clause,x=>{
          if (ts.isFunctionLike(x)) return false;
          if (ts.isCallExpression(x) && x.arguments.length && remaining>0) {
            const first=origin(x.arguments[0],env);
            if (first!==request && !safe(first)) return;
            const callee=resolve(x.expression,decl);
            const local=callee && ts.isIdentifier(callee) ? decl(callee) : callee;
            if (!local?.body || !ts.isFunctionLike(local) || !local.parameters.length) return;
            const next=new Map(env);
            for (const [i,param] of local.parameters.entries())
              next.set(param,origin(x.arguments[i],env));
            scan(local,next,tag,[...stack,target]);
          }
          if (!ts.isIdentifier(x) && !ts.isPropertyAccessExpression(x) && !ts.isElementAccessExpression(x)) return;
          const f=origin(x,env);
          if (safe(f) && !Object.hasOwn(tag,f) && fields.size<12) fields.add(f);
        });
        if (tagged && result.length<128)
          result.push({key,tag,fields:[...fields],site:site(clause)});
      }
    });
  }
  scan(fn,new Map([[fn.parameters[1],request]]),{},[]);
  return result;
}

function *variants({key,tag,fields,site},examples,rows) {
  const fill={};
  // Preserve correlations where possible, e.g. an identifier and its owner
  // from one observed command. No Cartesian product or invented data.
  for (const row of fields.length ? rows : []) {
    const picked={...tag};
    for (const f of fields) if (Object.hasOwn(row,f)) {
      picked[f]=row[f];
      if (!Object.hasOwn(fill,f)) fill[f]=row[f];
    }
    if (fields.every(f=>Object.hasOwn(picked,f))) yield {args:picked,site};
  }
  yield {args:{...tag,...fill},site};
  for (const e of examples) if (Object.hasOwn(e.args,key)) yield {args:{...e.args,...tag},site};
  yield {args:tag,site};
}

export function views(root,k,plan,commands=[]) {
  if (!k.kaynak.includes(plan.module)) return [];
  const files=new Map();
  for (const path of [plan.module,...k.testler.slice(0,80)]) {
    const text=readFileSync(join(root,path),"utf8");
    const file=ts.createSourceFile(path,text,ts.ScriptTarget.Latest,true);
    if (!file.parseDiagnostics.length) files.set(path,file);
  }
  const api=files.get(plan.module);
  if (!api) return [];
  const decl=bindings(files), exports=new Map(), calls=new Map(), data=[];
  const defs=new Map();
  for (const s of api.statements) {
    if (ts.isFunctionDeclaration(s) && s.name) defs.set(s.name.text,s);
    if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations)
      if (d.initializer && ts.isFunctionLike(d.initializer)) defs.set(d.name.text,d.initializer);
  }
  for (const f of k.fonksiyonlar) {
    const fn=defs.get(f.yerelAd);
    if (f.dosya===plan.module && safe(f.ad) && fn?.body && fn.parameters.length>=2) exports.set(f.ad,fn);
  }
  if (!exports.size) return [];
  for (const file of files.values()) if (file!==api) walk(file,n=>{
    if (ts.isObjectLiteralExpression(n) && data.length<256) {
      const obj=literal(n,decl);
      if (obj) data.push(obj);
    }
    if (!ts.isCallExpression(n) || n.arguments.length!==2) return;
    const name=imported(n.expression,decl,plan.module);
    if (!exports.has(name) || !instance(n.arguments[0],decl,plan)) return;
    const args=literal(n.arguments[1],decl);
    if (!object(args)) return;
    if (!calls.has(name)) calls.set(name,[]);
    const examples=calls.get(name);
    if (examples.length<128) examples.push({args,site:site(n)});
  });

  const rows=[];
  function collect(x,depth=0) {
    if (depth>4 || rows.length>=512 || !object(x)) return;
    rows.push(x);
    for (const child of Object.values(x)) if (object(child)) collect(child,depth+1);
  }
  for (const c of commands.slice(0,256)) collect(c);
  rows.push(...data);
  const result=[], seen=new Set(), queue=[];
  function emit(name,{args,site}) {
    const raw=JSON.stringify(args);
    if (raw.length>4096 || result.length>=128 || seen.has(name+"\n"+raw)) return;
    seen.add(name+"\n"+raw);
    result.push({name,args:JSON.parse(raw),site});
  }
  for (const [name,examples] of calls) {
    for (const e of examples) emit(name,e);
    if (result.length>=128) break;
    for (const branch of branches(exports.get(name),decl)) {
      if (queue.length>=256) break;
      queue.push({name,gen:variants(branch,examples,rows)});
    }
  }
  // Cover different dispatch cases before spending the budget on more ids.
  while (queue.length && result.length<128) {
    const task=queue.shift(), next=task.gen.next();
    if (!next.done) {emit(task.name,next.value);queue.push(task);}
  }
  return result;
}
