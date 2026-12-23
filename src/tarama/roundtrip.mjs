import { readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { isDeepStrictEqual } from "node:util";
import ts from "typescript";
import { cagrilariYurut } from "./kum-havuzu.mjs";

const scalar = x => typeof x === "boolean" || Number.isSafeInteger(x) ||
  (typeof x === "string" && x.length <= 256);
function literal(node, values) {
  if (ts.isIdentifier(node)) return values.get(node.text);
  if (ts.isStringLiteralLike(node) && scalar(node.text)) return node.text;
  if (ts.isNumericLiteral(node) && Number.isSafeInteger(+node.text)) return +node.text;
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
}

// Only an explicit universal statement naming the composition widens the domain.
function variations(title, outer, inner, seed) {
  const match = /^([\w$]+)\(\s*([\w$]+)\(\s*x\s*\)\s*\)\s*={1,3}\s*x for all (ASCII strings|nonnegative integers)\.?$/.exec(title);
  if (!match || match[1] !== outer || match[2] !== inner) return [];
  if (match[3] === "ASCII strings" && typeof seed === "string" && /^[\x00-\x7f]*$/.test(seed))
    return ["", " ", " A ", "aA", "\0", "\n", "a+b/%", "x".repeat(128)];
  return match[3] === "nonnegative integers" && Number.isSafeInteger(seed) && seed >= 0
    ? [0, 1, 2, 9, 10, 127, 128, 255, 256, 1024] : [];
}

function mine(sf, exports, pairs, examples) {
  const bindings = new Map(), line = n => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  for (const s of sf.statements) {
    if (!ts.isImportDeclaration(s) || !s.importClause || s.importClause.isTypeOnly || !ts.isStringLiteral(s.moduleSpecifier)) continue;
    const spec = s.moduleSpecifier.text;
    const file = /^\.{1,2}\//.test(spec) && !/[\\%?#]/.test(spec) ? posix.join(posix.dirname(sf.fileName), spec) : "";
    const add = (local, name) => {
      let entry;
      if (/^(node:)?assert(\/strict)?$/.test(spec))
        entry = {assert: name, strict: spec.endsWith("/strict") || name === "strict"};
      if (/^(node:)?test$/.test(spec) && ["default","test","it"].includes(name)) entry = {test:true};
      if (file && !file.startsWith("../") && name !== "default") entry = exports.get(file)?.get(name);
      if (entry) bindings.set(local, entry);
    };
    const {name, namedBindings:b} = s.importClause;
    if (name) add(name.text, "default");
    if (b && ts.isNamespaceImport(b)) add(b.name.text, "default");
    if (b && ts.isNamedImports(b)) for (const e of b.elements)
      if (!e.isTypeOnly) add(e.name.text, (e.propertyName || e.name).text);
  }
  const lookup = n => ts.isIdentifier(n) ? bindings.get(n.text) : undefined;
  const unary = n => ts.isCallExpression(n) && !n.questionDotToken && n.arguments.length === 1 &&
    ts.isIdentifier(n.expression) && lookup(n.expression)?.dosya ? lookup(n.expression) : undefined;
  function check(call, values, title) {
    const e = call.expression, member = ts.isPropertyAccessExpression(e);
    const a = lookup(member ? e.expression : e);
    if (!a?.assert || call.arguments.length !== 2 || call.questionDotToken || e.questionDotToken) return;
    if (member && !["strict","default"].includes(a.assert)) return;
    const method = member ? e.name.text : a.assert;
    if (!["strictEqual","deepStrictEqual"].includes(method) && !(a.strict && ["equal","deepEqual"].includes(method))) return;
    const [actual,expected] = call.arguments, outer = unary(actual);
    if (!outer) return;
    const nested = actual.arguments[0], inner = unary(nested), value = literal(expected, values);
    if (!inner) {
      const x = literal(nested, values);
      if (scalar(x) && scalar(value)) {
        if (!examples.has(outer)) examples.set(outer,new Map());
        const seen = examples.get(outer);
        if (seen.size < 32) seen.set(x, {dosya:sf.fileName,satir:line(call)});
      }
      return;
    }
    if (outer.dosya !== inner.dosya || !scalar(value) || value !== literal(nested.arguments[0], values)) return;
    const key = JSON.stringify([outer.dosya,outer.ad,inner.ad]);
    if (!pairs.has(key)) pairs.set(key, {outer,inner,inputs:new Map()});
    const {inputs} = pairs.get(key), source = {dosya:sf.fileName,satir:line(call)};
    if (inputs.size < 32) inputs.set(value, {source});
    for (const x of variations(title,actual.expression.text,nested.expression.text,value))
      if (!inputs.has(x) && inputs.size < 32) inputs.set(x, {source,title});
  }

  // Do not execute test files or lift assertions from catches, guards, skipped
  // tests or arbitrary callbacks. Reject scopes that can shadow imported names.
  function walk(statements, before, title, top) {
    const values = new Map(before);
    for (const s of statements) {
      if (ts.isVariableStatement(s)) {
        for (const d of s.declarationList.declarations)
          if (!ts.isIdentifier(d.name) || bindings.has(d.name.text) || before.has(d.name.text)) return;
      } else if (ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) {
        if (s.name && (bindings.has(s.name.text) || before.has(s.name.text))) return;
      }
    }
    for (const s of statements) {
      if (ts.isVariableStatement(s) && s.declarationList.flags & ts.NodeFlags.Const) {
        for (const d of s.declarationList.declarations) if (d.initializer) values.set(d.name.text,literal(d.initializer,values));
      } else if (ts.isExpressionStatement(s) && ts.isCallExpression(s.expression)) {
        const c = s.expression, [name,fn] = c.arguments;
        if (top && lookup(c.expression)?.test && c.arguments.length === 2 && ts.isStringLiteralLike(name) &&
          ts.isArrowFunction(fn) && !fn.parameters.length) {
          if (ts.isBlock(fn.body)) walk(fn.body.statements, values, name.text, false);
          else if (ts.isCallExpression(fn.body)) check(fn.body,values,name.text);
        } else check(c,values,title);
      } else if (ts.isForOfStatement(s) && ts.isArrayLiteralExpression(s.expression) &&
        ts.isVariableDeclarationList(s.initializer) && s.initializer.flags & ts.NodeFlags.Const &&
        s.initializer.declarations.length === 1 && ts.isBlock(s.statement) && s.statement.statements.length === 1) {
        const id = s.initializer.declarations[0].name;
        if (!ts.isIdentifier(id) || bindings.has(id.text)) continue;
        const body = s.statement.statements[0];
        if (!ts.isExpressionStatement(body) || !ts.isCallExpression(body.expression)) continue;
        for (const item of s.expression.elements.slice(0,32))
          check(body.expression,new Map(values).set(id.text,literal(item,values)),title);
      }
    }
  }
  walk(sf.statements,new Map(),"",true);
}

function scenarios(root,k,limit) {
  const exports = new Map(), pairs = new Map(), examples = new Map();
  for (const f of k.fonksiyonlar) {
    if (f.async || f.params.length !== 1 || f.params[0].dinlenen) continue;
    if (!exports.has(f.dosya)) exports.set(f.dosya,new Map());
    exports.get(f.dosya).set(f.ad,f);
  }
  for (const file of k.testler) {
    const sf = ts.createSourceFile(file,readFileSync(join(root,file),"utf8"),ts.ScriptTarget.Latest,true);
    if (!sf.parseDiagnostics.length) mine(sf,exports,pairs,examples);
  }
  const rows = [];
  for (const {outer,inner,inputs} of pairs.values()) {
    const seeds = [...inputs.keys()];
    for (const [x,example] of examples.get(inner) || []) {
      if (inputs.size < 32 && !inputs.has(x) && seeds.some(s=>typeof s === typeof x))
        inputs.set(x,{source:inputs.get(seeds.find(s=>typeof s === typeof x)).source,example});
    }
    rows.push([...inputs].map(([x,evidence])=>({x,evidence,outer,inner,task:{
      modul:outer.dosya,fonksiyon:outer.ad,oncesi:[{fonksiyon:inner.ad,argumanlar:[x]}],argumanlar:[{__onceki:0}]
    }})));
  }
  const batch = [];
  for (let i=0;i<32;i++) for (const row of rows) {
    if (batch.length >= limit) return batch;
    if (row[i]) batch.push(row[i]);
  }
  return batch;
}

function stable(r) {
  return !!r?.ikinci && scalar(r.donus) && Object.is(r.donus,r.ikinci.donus) &&
    r.onceki?.length === 1 && isDeepStrictEqual(r.onceki,r.ikinci.onceki);
}
export async function roundTrips(root,k,budget) {
  const result = {records:[],confirmed:[],review:[],workers:0};
  const limit = Math.min(32,Math.floor(budget));
  if (!(limit > 0)) return result;
  const batch = scenarios(root,k,limit);
  if (!batch.length) return result;
  const first = await cagrilariYurut(root,batch.map(b=>b.task));
  result.workers += first.surecSayisi || 0;
  for (const [i,{x,evidence,outer,inner,task}] of batch.entries()) {
    const r = first.sonuc?.[i], ok = stable(r);
    const kategori = evidence.example ? "roundtrip.aday" : evidence.title ? "roundtrip.evrensel" : "roundtrip.ornek";
    const record = {modul:outer.dosya,fonksiyon:outer.ad,kaynak:"roundtrip",kategori,girdi:x,
      oncesi:task.oncesi,belgeKaynagi:evidence.source,kararli:ok,gozlenen:r?.donus,karar:"belirsiz"};
    result.records.push(record);
    if (!ok) { record.neden = first.neden || "Kararlı ve karşılaştırılabilir dönüş yok"; continue; }
    if (Object.is(x,r.donus)) {
      if (!evidence.example) record.karar = "gecti";
      else record.neden = "Ters işlem özelliği bu girdi için belgelenmemiş";
      continue;
    }
    const second = await cagrilariYurut(root,[task]);
    result.workers += second.surecSayisi || 0;
    const again = second.sonuc?.[0];
    const reproduced = stable(again) && Object.is(r.donus,again.donus) && isDeepStrictEqual(r.onceki,again.onceki);
    const proven = reproduced && !evidence.example;
    if (proven) record.karar = "hata";
    record.neden = !reproduced ? "Bağımsız tekrarı yok" : evidence.example
      ? "Geçerli örnek, ancak ters işlem özelliğinin kapsamı belirsiz" : "Testte belirtilen ters işlem özelliği bozuldu";
    (proven ? result.confirmed : result.review).push({
      dosya:outer.dosya,kodSatiri:outer.satir,fonksiyon:outer.ad,denetim:"roundtrip",
      belgeKaynagi:evidence.source,ornekKaynagi:evidence.example,ozellik:evidence.title || outer.ad+"("+inner.ad+"(x)) === x",
      neden:record.neden,karsiOrnek:{girdi:x,beklenen:x,gozlenen:r.donus,kategori,oncesi:task.oncesi},
      yenidenUretim:reproduced?"4/4":"2/4"
    });
  }
  return result;
}
