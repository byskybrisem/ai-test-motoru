import ts from "typescript";
import { readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { isDeepStrictEqual as equal } from "node:util";
import { cagrilariYurut } from "./kum-havuzu.mjs";

// Mine a public call from a project test. Do not invent class names, command shapes or seed data.
export function seeds(root,k,{separateFactory=false}={}) {
  const found = new Map();
  for (const path of k.testler.slice(0,80)) {
    const file = ts.createSourceFile(path,readFileSync(join(root,path),"utf8"),ts.ScriptTarget.Latest,true);
    if (file.parseDiagnostics.length) continue;
    const imports = new Map();
    for (const s of file.statements) {
      if (!ts.isImportDeclaration(s) || !ts.isStringLiteral(s.moduleSpecifier) || !s.moduleSpecifier.text.startsWith(".")) continue;
      const mod = posix.join(posix.dirname(path),s.moduleSpecifier.text);
      if (!k.kaynak.includes(mod) || !/\.[cm]?js$/.test(mod)) continue;
      for (const item of s.importClause?.namedBindings?.elements ?? [])
        imports.set(item.name.text,{mod,name:item.propertyName?.text ?? item.name.text});
    }
    function walk(n) {
      if (ts.isBlock(n) || ts.isSourceFile(n)) {
        const targets = new Map();
        for (const s of n.statements) {
          if (ts.isVariableStatement(s) && (s.declarationList.flags & ts.NodeFlags.Const)) {
            for (const d of s.declarationList.declarations) {
              const init = d.initializer;
              if (init && ts.isNewExpression(init) && !init.arguments?.length && ts.isIdentifier(init.expression))
                targets.set(d.name.text,imports.get(init.expression.text));
            }
          }
          if (!ts.isExpressionStatement(s)) continue;
          const call = ts.isAwaitExpression(s.expression) ? s.expression.expression : s.expression;
          if (!ts.isCallExpression(call) || !ts.isPropertyAccessExpression(call.expression) || call.arguments.length!==1) continue;
          const owner = targets.get(call.expression.expression.text);
          const seed = call.arguments[0];
          if (!owner || !ts.isCallExpression(seed) || seed.arguments.length || !ts.isIdentifier(seed.expression)) continue;
          const factory = imports.get(seed.expression.text);
          if (!factory || (!separateFactory && factory.mod!==owner.mod)) continue;
          const method = call.expression.name.text;
          const types = k.siniflar.filter(c=>c.ad===owner.name && c.metotlar.includes(method));
          if (types.length!==1) continue;
          const type = types[0];
          const read = ["snapshot","getState","toJSON"].find(m=>type.metotlar.includes(m));
          if (!read) continue;
          const site = {dosya:path,satir:file.getLineAndCharacterOfPosition(call.getStart()).line+1};
          found.set([owner.mod,owner.name,method,factory.mod,factory.name].join("|"),
            {module:owner.mod,className:owner.name,method,factory:factory.name,read,site,type,
              ...(factory.mod!==owner.mod?{factoryModule:factory.mod}:{})});
        }
      }
      ts.forEachChild(n,walk);
    }
    walk(file);
  }
  return [...found.values()];
}

// Scope each promise to a paragraph explicitly naming the API. Unsupported language abstains.
const policies = {
  atomic: text => /\batomic(?:ally)?\b|\ball.or.nothing\b|\b(?:leaves?|remains?)\b[^.]{0,60}\bunchanged\b/i.test(text),
  capture: text => /\b(?:captur\w*|cop(?:y|ies)|snapshot\w*)\b[^.]{0,36}\b(?:input|arguments?|commands?|payload)\b[^.]{0,36}\b(?:submission|immediately|invocation|call time)\b/i.test(text),
  approval: text => /\bapprove\b[^.]{0,65}\b(?:must|required)\b[^.]{0,40}\btrue\b[^.]{0,40}\bcommit\b/i.test(text),
  order: text => /\b(?:execut\w*|process\w*|run\w*) (?:strictly )?in (?:submission |call )?order\b/i.test(text)
};
export function discover(root,k) {
  const plans = [];
  if (!k.siniflar.length || !k.testler.length) return plans;
  const examples = seeds(root,k);
  if (!examples.length) return plans;
  for (const path of k.belgeler.slice(0,40)) {
    const doc = readFileSync(join(root,path),"utf8");
    for (const {0:para,index} of doc.matchAll(/[^\n]+(?:\n(?!\s*\n)[^\n]+)*/g)) {
      if (para.length>2400) continue;
      for (const example of examples) {
        const {className,method} = example;
        const text = para.replaceAll("`","").replace(/\s+/g," ").trim();
        if (!text.startsWith(className+"."+method+" ") && !text.startsWith(className+"."+method+"(")) continue;
        const sentences = text.split(/(?<=[.!?])\s+/);
        const positive = clause => !/\b(?:not|never|unless|except|sometimes|might|may|should|unsupported|if|only when|no guarantee|non)\b/i.test(clause);
        function supported(kind) {
          const clauses = sentences.filter(policies[kind]);
          if (clauses.length !== 1 || !positive(clauses[0])) return null;
          const clause = clauses[0];
          const subjects = {
            atomic:/^(?:(?:a|the|each|every) )?(?:batches|batch|transaction|transactions|it)\b/i,
            order:/^(?:calls|submissions|requests|batches|transactions|it)\b/i,
            capture:/^(?:calls|submissions|requests|batches|transactions|it)\b/i,
            approval:/^(?:(?:an?|the) )?(?:async )?approve\b/i
          };
          return clause===sentences[0] || subjects[kind].test(clause) ? clause : null;
        }
        for (const kind of Object.keys(policies)) {
          const clause = supported(kind);
          if (!clause || (kind==="order" && !supported("approval"))) continue;
          if (plans.some(p=>p.module===example.module && p.className===className && p.method===method && p.kind===kind)) continue;
          plans.push({...example,kind,clause,quote:para,source:{dosya:path,satir:doc.slice(0,index).split("\n").length}});
          if (plans.length>=16) return plans;
        }
      }
    }
  }
  return plans;
}
export async function transactions(root,plans) {
  const records=[], confirmed=[], review=[];
  let workers=0;
  for (const p of plans) {
    const {className,method,factory,kind,read} = p;
    const run = async () => {
      const r=await cagrilariYurut(root,[{modul:p.module,transaction:{className,method,factory,kind,read}}],{zamanAsimiMs:4000});
      workers+=r.surecSayisi || 0;
      return r.sonuc?.[0]?.sample;
    };
    const a=await run(), b=a && await run();
    const decisive = a && equal(a,b);
    const failed = decisive && !equal(a.expected,a.actual);
    const karar = !decisive ? "belirsiz" : failed ? "hata" : "gecti";
    const fonksiyon = className+"."+method;
    const record={modul:p.module,fonksiyon,kaynak:"transaction",kategori:kind,karar,
      belgeKaynagi:p.source,alinti:p.quote,test:p.site,factory,read,kanit:a??null};
    records.push(record);
    if (failed) confirmed.push({dosya:p.type.dosya,kodSatiri:p.type.satir,fonksiyon,
      denetim:"transaction."+kind,ozellik:p.clause,belgeKaynagi:p.source,alinti:p.quote,
      yenidenUretim:"2/2",test:p.site,entrypoint:p.module,
      karsiOrnek:{girdi:{factory,kind,read,size:a.control.size},beklenen:a.expected,gozlenen:a.actual,kategori:"transaction."+kind}});
  }
  return {records,confirmed,review,workers};
}
