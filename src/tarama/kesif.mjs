import { semaBul } from "./sema.mjs";
import { sozluk, hataKaydi } from "./guvenli-nesne.mjs";
// Statik keşif (kod çalıştırmaz): package.json, kaynak dosyaları, dışa aktarılan fonksiyonlar (TypeScript AST),
// parametreler, JSDoc, koddaki karşılaştırma sabitleri (yalnız girdi üretimi ipucu), parametrelerde erişilen alanlar,
// belgelerdeki işlev imzaları ve komut örnekleri. Her öğe kaynak dosya:satır ile raporlanır.
import { readFileSync, existsSync } from "node:fs";
import { join, extname } from "node:path";
import { createRequire } from "node:module";
const ts = createRequire(import.meta.url)("typescript");
const KOD = new Set([".js", ".mjs", ".cjs", ".ts", ".mts", ".cts", ".jsx", ".tsx"]);
const BELGE = /(^|\/)(readme|usage|guide|docs?\/[^/]+|api|contributing)[^/]*\.(md|markdown|txt)$/i;
const TEST = /(^|\/)(tests?|__tests__|spec)\/|\.(test|spec)\.[cm]?[jt]sx?$/i;

export function kesfet(kok, dosyalar) {
  const paket = existsSync(join(kok, "package.json")) ? (() => { try { return JSON.parse(readFileSync(join(kok, "package.json"), "utf8")); } catch { return { __bozuk: true }; } })() : null;
  const kod = dosyalar.filter((f) => KOD.has(extname(f)) && !/\.d\.ts$/.test(f));
  const testler = kod.filter((f) => TEST.test(f)), kaynak = kod.filter((f) => !TEST.test(f));
  const belgeler = dosyalar.filter((f) => BELGE.test(f) || /\.md$/i.test(f) && !f.includes("/") );
  const semalar = [], fonksiyonlar = [], siniflar = [], cliAdaylari = [], satirSayisi = { kaynak: 0, test: 0 }, motorHatalari = [];
  for (const f of kod) {
    const metin = readFileSync(join(kok, f), "utf8");
    satirSayisi[TEST.test(f) ? "test" : "kaynak"] += metin.split("\n").filter((s) => s.trim() && !/^\s*(\/\/|\*|\/\*)/.test(s)).length;
    if (TEST.test(f)) continue;
    const sf = ts.createSourceFile(f, metin, ts.ScriptTarget.Latest, true, /x$/.test(f) ? ts.ScriptKind.TSX : undefined);
    try { semalar.push(...semaBul(sf,{typed:true})); } catch (e) { hataKaydi(motorHatalari, "sema-kesif", e, { dosya: f }); }
    const satir = (n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
    if (/process\.argv/.test(metin)) cliAdaylari.push(f);
    const yerel = new Map(); const disa = new Map(); // ad -> düğüm, dışa aktarılan ad -> yerel ad
    const fn = (ad, d, disAd) => {
      const params = d.parameters.map((p) => ({ ad: ts.isIdentifier(p.name) ? p.name.text : null, desen: ts.isObjectBindingPattern(p.name) ? p.name.elements.map((e) => e.name.getText(sf)) : null, varsayilan: p.initializer ? p.initializer.getText(sf).slice(0, 60) : null, dinlenen: !!p.dotDotDotToken, tip: p.type ? p.type.getText(sf).slice(0, 80) : null }));
      const jsdoc = (ts.getJSDocTags ? ts.getJSDocTags(d) : []).map((t) => ({ etiket: t.tagName.text, ad: t.name?.getText?.(sf) || null, tip: t.typeExpression ? t.typeExpression.type.getText(sf) : null, metin: typeof t.comment === "string" ? t.comment : "" }));
      const sabitler = new Set(), alanlar = Object.create(null), karsilastirma = [];
      const pAd = new Set(params.map((p) => p.ad).filter(Boolean));
      const gez = (n) => {
        if (ts.isBinaryExpression(n) && [ts.SyntaxKind.LessThanToken, ts.SyntaxKind.LessThanEqualsToken, ts.SyntaxKind.GreaterThanToken, ts.SyntaxKind.GreaterThanEqualsToken, ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken].includes(n.operatorToken.kind)) {
          for (const y of [n.left, n.right]) if (ts.isNumericLiteral(y)) sabitler.add(Number(y.text)); else if (ts.isStringLiteral(y)) sabitler.add(y.text);
          karsilastirma.push({ satir: satir(n), ifade: n.getText(sf).slice(0, 80) });
        }
        if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression)) { const k = n.expression.text; if (pAd.has(k)) (alanlar[k] ||= new Set()).add(n.name.text); }
        if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.name) && ts.isIdentifier(n.expression) === false) {}
        ts.forEachChild(n, gez);
      };
      if (d.body) gez(d.body);
      // dizi elemanı alanları: params.map((r) => r.x) / for (const r of rows) r.x
      if (d.body) { const el = (n) => { if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && ts.isIdentifier(n.expression.expression) && pAd.has(n.expression.expression.text)) { const cb = n.arguments[0]; if (cb && (ts.isArrowFunction(cb) || ts.isFunctionExpression(cb)) && cb.parameters[0] && ts.isIdentifier(cb.parameters[0].name)) { const e = cb.parameters[0].name.text, dizi = n.expression.expression.text; const gz = (m) => { if (ts.isPropertyAccessExpression(m) && ts.isIdentifier(m.expression) && m.expression.text === e) (alanlar[dizi + "[]"] ||= new Set()).add(m.name.text); ts.forEachChild(m, gz); }; gz(cb.body); } } if (ts.isForOfStatement(n) && ts.isIdentifier(n.expression) && pAd.has(n.expression.text)) { const dec = n.initializer.declarations?.[0]; if (dec && ts.isIdentifier(dec.name)) { const e = dec.name.text, dizi = n.expression.text; const gz = (m) => { if (ts.isPropertyAccessExpression(m) && ts.isIdentifier(m.expression) && m.expression.text === e) (alanlar[dizi + "[]"] ||= new Set()).add(m.name.text); ts.forEachChild(m, gz); }; gz(n.statement); } } ts.forEachChild(n, el); }; el(d.body); }
      return { dosya: f, ad: disAd, yerelAd: ad, satir: satir(d), async: !!d.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword), params, jsdoc, kodSabitleri: [...sabitler].slice(0, 40), parametreAlanlari: sozluk(Object.fromEntries(Object.entries(alanlar).map(([k, v]) => [k, [...v]]))), karsilastirmaSayisi: karsilastirma.length };
    };
    const disaAktarildi = (n) => n.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    const varsayilan = (n) => n.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
    for (const s of sf.statements) {
      if (ts.isFunctionDeclaration(s) && s.name) { yerel.set(s.name.text, s); if (disaAktarildi(s)) disa.set(varsayilan(s) ? "default" : s.name.text, s.name.text); }
      else if (ts.isFunctionDeclaration(s) && !s.name && disaAktarildi(s) && varsayilan(s)) { { try { fonksiyonlar.push(fn("default", s, "default")); } catch (e) { hataKaydi(motorHatalari, "kesif", e, { dosya: f, fonksiyon: "default" }); } } }
      else if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) { if (ts.isIdentifier(d.name) && d.initializer && (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer))) { yerel.set(d.name.text, d.initializer); if (disaAktarildi(s)) disa.set(d.name.text, d.name.text); } }
      else if (ts.isClassDeclaration(s) && s.name && disaAktarildi(s)) siniflar.push({ dosya: f, ad: s.name.text, satir: satir(s), metotlar: s.members.filter((m) => ts.isMethodDeclaration(m) && m.name).map((m) => m.name.getText(sf)) });
      else if (ts.isExportDeclaration(s) && s.exportClause && ts.isNamedExports(s.exportClause) && !s.moduleSpecifier) for (const e of s.exportClause.elements) disa.set(e.name.text, (e.propertyName || e.name).text);
      else if (ts.isExportAssignment(s) && ts.isIdentifier(s.expression)) disa.set("default", s.expression.text);
    }
    for (const [dis, ad] of disa) { const d = yerel.get(ad); if (d) { try { fonksiyonlar.push(fn(ad, d, dis)); } catch (e) { hataKaydi(motorHatalari, "kesif", e, { dosya: f, fonksiyon: dis }); } } }
  }
  // Belgeler: satır satır; `ad(param, ...)` biçimindeki imzalar ve aynı satırdaki açıklama; node komut örnekleri
  const belgeImzalari = [], komutlar = [], genelIfadeler = [];
  for (const b of belgeler) {
    const satirlar = readFileSync(join(kok, b), "utf8").split("\n"); let kodBlogu = false, heredoc = null;
    satirlar.forEach((s, i) => {
      if (/^\s*```/.test(s)) { kodBlogu = !kodBlogu; return; }
      if (heredoc) { if (s.trim() === heredoc.etiket) { komutlar.push({ ...heredoc.k, stdin: heredoc.govde.join("\n") }); heredoc = null; } else heredoc.govde.push(s); return; }
      if (kodBlogu) { const m = s.match(/^\s*(?:\$\s*)?(node\s+\S+.*)$/); if (m) { const hd = m[1].match(/<<\s*'?(\w+)'?\s*$/); const k = { dosya: b, satir: i + 1, komut: m[1].replace(/<<\s*'?\w+'?\s*$/, "").trim() }; if (hd) heredoc = { etiket: hd[1], govde: [], k }; else komutlar.push(k); } return; }
      for (const m of s.matchAll(/`([A-Za-z_$][\w$]*)\s*\(([^`)]*)\)`\s*:?\s*([^`]*(?:`[^`]*`[^`]*)*)$/g)) belgeImzalari.push({ ad: m[1], params: m[2].split(",").map((x) => x.trim()).filter(Boolean), metin: m[3].trim(), dosya: b, satir: i + 1 });
      if (/\b(all|every|each)\b.*\b(input|inputs|numeric|numbers|arguments|objects|arrays)\b/i.test(s) || /read-only|do not mutate|pure (js )?functions?/i.test(s)) genelIfadeler.push({ metin: s.trim().replace(/^[-*]\s*/, ""), dosya: b, satir: i + 1 });
    });
  }
  return { semalar, paket: paket ? { ad: paket.name, tip: paket.type, main: paket.main, bin: paket.bin, exports: paket.exports ? true : false, testBetigi: paket.scripts?.test || null, bagimliliklar: Object.keys(paket.dependencies || {}).length } : null,
    dosyaSayisi: { toplam: dosyalar.length, kaynak: kaynak.length, test: testler.length, belge: belgeler.length }, satirSayisi, kaynak, testler, belgeler, fonksiyonlar, siniflar, cliAdaylari, belgeImzalari, komutlar, genelIfadeler, motorHatalari };
}
