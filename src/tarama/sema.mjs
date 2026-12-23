// Exported object contracts only. Never import a target in the scanner process.
import ts from "typescript";
import { createHash } from "node:crypto";

const safe = s => /^[A-Za-z_$][\w$]{0,63}$/.test(s) && !Object.hasOwn(Object.prototype, s) && s !== "prototype" && !s.startsWith("__");
function fields(node) {
  if (!node || !ts.isObjectLiteralExpression(node) || node.properties.length > 64) throw Error("object");
  const obj = Object.create(null);
  for (const p of node.properties) {
    const k = p.name?.text;
    if (typeof k !== "string" || !safe(k) || Object.hasOwn(obj,k) ||
        !(ts.isPropertyAssignment(p) || ts.isMethodDeclaration(p))) throw Error("dynamic");
    obj[k] = p.initializer ?? p;
  }
  return obj;
}
function literal(n, d=0) {
  if (d > 3) throw Error("depth");
  if (ts.isStringLiteral(n) && n.text.length <= 512) return n.text;
  if (ts.isNumericLiteral(n) && Number.isSafeInteger(+n.text)) return +n.text;
  if (ts.isPrefixUnaryExpression(n) && n.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(n.operand)) return -literal(n.operand,d+1);
  if ([ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword].includes(n.kind)) return n.kind === ts.SyntaxKind.TrueKeyword;
  return Object.fromEntries(Object.entries(fields(n)).map(([k,v]) => [k,literal(v,d+1)]));
}
export function semaBul(sf,{typed=false}={}) {
  if (sf.parseDiagnostics.length || !(typed ? /\.[cm]?[jt]s$/ : /\.[cm]?js$/).test(sf.fileName)) return [];
  const result = [];
  for (const st of sf.statements) {
    if (!ts.isExportAssignment(st) || st.isExportEquals || !ts.isObjectLiteralExpression(st.expression)) continue;
    try {
      const p = fields(st.expression);
      const pick = keys => keys.find(k => p[k]);
      const src = pick(["inputs","parameters"]), dst = pick(["outputs","measures","results"]);
      const doc = pick(["policy","description","contract"]);
      const methods = Object.entries(p).filter(([,v]) => (ts.isMethodDeclaration(v) || ts.isArrowFunction(v) || ts.isFunctionExpression(v)) && !v.asteriskToken && v.parameters.length === 1 && !v.parameters[0].dotDotDotToken);
      if (!src || !dst || !doc || methods.length !== 1) continue;
      const [[method, node]] = methods;
      const inputs = literal(p[src]), outputs = literal(p[dst]), policy = literal(p[doc]);
      if (!policy || typeof policy !== "string" || !Object.keys(outputs).length || !Object.keys(inputs).length ||
          Object.values(outputs).some(x => typeof x !== "object") ||
          !Object.values(inputs).every(x => (typeof x.example === "boolean" || typeof x.example === "string" || Number.isSafeInteger(x.example)) &&
          ["min","max"].every(k => !(k in x) || Number.isSafeInteger(x[k])) && !(x.example < x.min || x.example > x.max))) continue;
      const line = n => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line+1;
      const contract = {title:p.title ? literal(p.title) : "",policy,inputs,outputs};
      const hash = createHash("sha256").update(JSON.stringify(contract)).digest("hex");
      const positions = field => Object.fromEntries(Object.entries(fields(p[field])).map(([k,v])=>[k,line(v)]));
      result.push({modul:sf.fileName,method,line:line(node),source:line(p[doc]),hash,contract,
        positions:{inputs:positions(src),outputs:positions(dst)}});
    } catch { /* computed or ambiguous metadata is not a contract */ }
  }
  return result;
}
