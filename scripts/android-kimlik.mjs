#!/usr/bin/env node
// TradeLog — Android uygulama kimliğini (paket adı + görünen ad) tek kaynaktan uygular (Aşama 3, Kart 3.1).
//
// Tek kaynak: kökteki capacitor.config.json → "appId" (paket adı) ve "appName" (görünen ad).
// Betik bunları android/ projesine yazar:
//   - android/app/build.gradle            namespace ve applicationId
//   - android/app/src/main/res/values/strings.xml   app_name, title_activity_main, package_name, custom_url_scheme
//   - android/app/src/main/java/<paket>/MainActivity.java   `package` satırı ve klasör yolu
//
// Kullanım:
//   node scripts/android-kimlik.mjs           # uygula (değişen dosyaları yazar)
//   node scripts/android-kimlik.mjs --check   # yalnızca denetle; tutarsızlıkta çıkış kodu 1 (CI bunu çalıştırır)
//
// Not: Paket adı Play Console'a ilk yüklemeden sonra DEĞİŞTİRİLEMEZ. Şu anki "com.calojemax.tradelog" GEÇİCİDİR.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const check = process.argv.includes('--check');
const rel = (p) => path.relative(root, p);

const config = JSON.parse(fs.readFileSync(path.join(root, 'capacitor.config.json'), 'utf8'));
const { appId, appName } = config;

// Android paket adı kuralı: en az iki parça, her parça harfle başlar, yalnızca [A-Za-z0-9_].
if (typeof appId !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(appId)) {
  console.error(`capacitor.config.json: geçersiz appId: ${JSON.stringify(appId)}`);
  process.exit(1);
}
if (typeof appName !== 'string' || !appName.trim()) {
  console.error('capacitor.config.json: appName boş');
  process.exit(1);
}

const problems = [];
const writes = [];

function update(file, transform) {
  const before = fs.readFileSync(file, 'utf8');
  const after = transform(before);
  if (after !== before) {
    problems.push(rel(file));
    writes.push(() => fs.writeFileSync(file, after));
  }
}

function replaceOnce(text, re, value, file, what) {
  const m = text.match(re);
  if (!m) throw new Error(`${rel(file)}: ${what} bulunamadı`);
  return text.replace(re, value);
}

const xmlEscape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, "\\'").replace(/"/g, '\\"');

// 1. build.gradle
const gradle = path.join(root, 'android/app/build.gradle');
update(gradle, (t) => {
  t = replaceOnce(t, /^(\s*namespace\s*=\s*)"[^"]*"/m, `$1"${appId}"`, gradle, 'namespace');
  t = replaceOnce(t, /^(\s*applicationId\s+)"[^"]*"/m, `$1"${appId}"`, gradle, 'applicationId');
  return t;
});

// 2. strings.xml
const strings = path.join(root, 'android/app/src/main/res/values/strings.xml');
update(strings, (t) => {
  const set = (name, value) => {
    t = replaceOnce(t, new RegExp(`(<string name="${name}">)[^<]*(</string>)`), `$1${xmlEscape(value)}$2`, strings, name);
  };
  set('app_name', appName);
  set('title_activity_main', appName);
  set('package_name', appId);
  set('custom_url_scheme', appId);
  return t;
});

// 3. MainActivity.java: doğru klasörde ve doğru `package` satırıyla
const javaRoot = path.join(root, 'android/app/src/main/java');
const findActivities = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? findActivities(p) : e.name === 'MainActivity.java' ? [p] : [];
});
const activities = findActivities(javaRoot);
if (activities.length !== 1) {
  console.error(`android/app/src/main/java altında tam bir MainActivity.java bekleniyordu, bulunan: ${activities.length}`);
  process.exit(1);
}
const current = activities[0];
const wanted = path.join(javaRoot, ...appId.split('.'), 'MainActivity.java');
const src = fs.readFileSync(current, 'utf8');
const fixed = replaceOnce(src, /^package\s+[\w.]+;/m, `package ${appId};`, current, 'package satırı');
if (current !== wanted || fixed !== src) {
  problems.push(`${rel(current)} → ${rel(wanted)} (package ${appId})`);
  writes.push(() => {
    fs.mkdirSync(path.dirname(wanted), { recursive: true });
    fs.writeFileSync(wanted, fixed);
    if (current !== wanted) {
      fs.unlinkSync(current);
      // eski paket klasörlerinden boş kalanları sil
      for (let d = path.dirname(current); d !== javaRoot && fs.readdirSync(d).length === 0; d = path.dirname(d)) fs.rmdirSync(d);
    }
  });
}

if (check) {
  if (problems.length) {
    console.error(`Android kimliği capacitor.config.json ile tutarsız (appId=${appId}, appName=${appName}):`);
    for (const p of problems) console.error('  - ' + p + ' güncel değil');
    console.error('Düzeltmek için: node scripts/android-kimlik.mjs');
    process.exit(1);
  }
  console.log(`Android kimliği tutarlı: appId=${appId}, appName=${appName}`);
} else {
  for (const w of writes) w();
  console.log(problems.length ? problems.map((p) => 'güncellendi: ' + p).join('\n') : 'Değişiklik yok.');
  console.log(`appId=${appId}, appName=${appName}. Sonra: npm run build && npx cap sync android`);
}
