// Kaynak koddan (TypeScript/JavaScript sözdizim ağacı) eşik adayları çıkarır: karşılaştırmalardaki sayısal sabitler
// ve sabit tanımlarındaki aritmetik ifadeler (ör. 5 * 3600 * 1000). Kodun doğru olduğunu VARSAYMAZ;
// yalnız "burada bir sınır var" der, böylece üretici sözleşme eşiğinin yanında koddaki eşiği de sınar.
// Python için basit düzenli ifade taraması yapılır.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

function tsYukle() {
  for (const yer of [import.meta.url, process.cwd() + "/", "/opt/node-tools/"]) { try { return createRequire(yer)("typescript"); } catch {} }
  return null;
}

function degerlendir(ts, n) {
  if (ts.isNumericLiteral(n)) return Number(n.text);
  if (ts.isParenthesizedExpression(n)) return degerlendir(ts, n.expression);
  if (ts.isPrefixUnaryExpression(n) && n.operator === ts.SyntaxKind.MinusToken) { const v = degerlendir(ts, n.operand); return v == null ? null : -v; }
  if (ts.isBinaryExpression(n)) {
    const a = degerlendir(ts, n.left), b = degerlendir(ts, n.right);
    if (a == null || b == null) return null;
    switch (n.operatorToken.kind) { case ts.SyntaxKind.AsteriskToken: return a * b; case ts.SyntaxKind.PlusToken: return a + b; case ts.SyntaxKind.MinusToken: return a - b; case ts.SyntaxKind.SlashToken: return b ? a / b : null; }
  }
  return null;
}

const KARSI = new Set(["<", "<=", ">", ">=", "===", "==", "!==", "!="]);

export function astEsikleri(dosyalar) {
  const ts = tsYukle();
  const out = [];
  for (const dosya of dosyalar) {
    let kaynak; try { kaynak = readFileSync(dosya, "utf8"); } catch { continue; }
    if (dosya.endsWith(".py")) {
      for (const m of kaynak.matchAll(/([<>]=?|==)\s*(\d+(?:\.\d+)?)/g)) out.push({ dosya, deger: Number(m[2]), birim: "?", tur: "karsilastirma" });
      continue;
    }
    if (!ts) continue;
    const sf = ts.createSourceFile(dosya, kaynak, ts.ScriptTarget.Latest, true);
    const gez = (n) => {
      if (ts.isVariableDeclaration(n) && n.initializer) {
        const v = degerlendir(ts, n.initializer);
        if (v != null && Number.isFinite(v) && Math.abs(v) >= 2 && !ts.isNumericLiteral(n.initializer)) out.push({ dosya, ad: n.name.getText(), deger: v, birim: v >= 1000 && v % 1000 === 0 ? "ms" : "?", tur: "sabit", satir: sf.getLineAndCharacterOfPosition(n.pos).line + 1 });
      }
      if (ts.isBinaryExpression(n) && KARSI.has(n.operatorToken.getText())) {
        for (const yan of [n.left, n.right]) {
          const v = degerlendir(ts, yan);
          if (v != null && Number.isFinite(v) && Math.abs(v) >= 2) out.push({ dosya, deger: v, birim: v >= 1000 && v % 1000 === 0 ? "ms" : "?", tur: "karsilastirma", satir: sf.getLineAndCharacterOfPosition(n.pos).line + 1 });
        }
      }
      ts.forEachChild(n, gez);
    };
    gez(sf);
  }
  const gor = new Set();
  return out.filter((e) => { const k = e.dosya + e.deger; if (gor.has(k)) return false; gor.add(k); return true; });
}

// Koşul ve veri akışı ipuçları: karşılaştırmalardaki metin sabitleri, switch/case değerleri, null/undefined
// korumaları ve iki değişken arasındaki ilişkiler (a < b). Kodun doğru olduğunu varsaymaz.
export function astKosullar(dosyalar) {
  const ts = tsYukle();
  const out = { stringler: [], iliskiler: [], nullKorumasi: 0, kosul: 0, kullanilabilir: !!ts };
  if (!ts) return out;
  for (const dosya of dosyalar) {
    let kaynak; try { kaynak = readFileSync(dosya, "utf8"); } catch { continue; }
    if (dosya.endsWith(".py")) continue;
    const sf = ts.createSourceFile(dosya, kaynak, ts.ScriptTarget.Latest, true);
    const satir = (n) => sf.getLineAndCharacterOfPosition(n.getStart()).line + 1;
    const gez = (n) => {
      if (ts.isIfStatement(n) || ts.isConditionalExpression(n)) out.kosul++;
      if (ts.isBinaryExpression(n) && KARSI.has(n.operatorToken.getText())) {
        const op = n.operatorToken.getText();
        for (const [yan, karsi] of [[n.left, n.right], [n.right, n.left]]) {
          if (ts.isStringLiteral(yan)) out.stringler.push({ dosya, deger: yan.text, karsi: karsi.getText().slice(0, 60), satir: satir(n) });
          if (yan.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(yan) && yan.text === "undefined")) out.nullKorumasi++;
        }
        const id = (x) => ts.isIdentifier(x) || ts.isPropertyAccessExpression(x);
        if (["<", "<=", ">", ">="].includes(op) && id(n.left) && id(n.right)) out.iliskiler.push({ dosya, sol: n.left.getText(), op, sag: n.right.getText(), satir: satir(n) });
      }
      if (ts.isCaseClause(n) && ts.isStringLiteral(n.expression)) out.stringler.push({ dosya, deger: n.expression.text, karsi: "case", satir: satir(n) });
      ts.forEachChild(n, gez);
    };
    gez(sf);
  }
  return out;
}
