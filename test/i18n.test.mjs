import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const { STRINGS, lang, tn, pluralLocale, DockerCardEditor } = load("docker-card.js", ["STRINGS", "lang", "tn", "pluralLocale", "DockerCardEditor"]);
const placeholders = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
// Plural forms (key_one, key_few, key_many…) are optional per language: the key without suffix is the fallback.
const PLURAL = /_(zero|one|two|few|many|other)$/;

test("I18N parity: every language has exactly the keys of en", () => {
  const ref = Object.keys(STRINGS.en).filter((k) => !PLURAL.test(k)).sort();
  for (const code of ["en", "fr", "de", "es", "sr", "sr-Latn", "it", "nl", "pt", "pl", "ro", "da", "sv", "bg", "ru", "uk", "hu", "sk", "cs", "sl", "lv", "el"]) {
    assert.ok(STRINGS[code], `missing language ${code}`);
    const keys = Object.keys(STRINGS[code]);
    assert.deepEqual(keys.filter((k) => !PLURAL.test(k)).sort(), ref, `key mismatch in ${code}`);
    for (const k of keys.filter((k) => PLURAL.test(k))) {
      const base = k.replace(PLURAL, "");
      assert.ok(base in STRINGS.en, `${code}.${k} has no base key in en`);
      assert.ok(String(STRINGS[code][k]).trim() !== "", `${code}.${k} is empty`);
      assert.deepEqual(placeholders(STRINGS[code][k]), placeholders(STRINGS.en[base]), `placeholders of ${code}.${k}`);
    }
    // A key with plural forms covers every category the language uses for a realistic count, 0 to 1000
    // (other may use the base key; fr, es, it and pt "many" only starts at a million).
    const bases = new Set(keys.filter((k) => PLURAL.test(k)).map((k) => k.replace(PLURAL, "")));
    const rules = new Intl.PluralRules(pluralLocale(code));
    const cats = [...new Set(Array.from({ length: 1001 }, (_, n) => rules.select(n)))].filter((c) => c !== "other");
    for (const base of bases) for (const c of cats) assert.ok(`${base}_${c}` in STRINGS[code], `missing ${code}.${base}_${c}`);
    for (const key of ref) {
      const value = STRINGS[code][key];
      if (Array.isArray(STRINGS.en[key])) {
        assert.ok(Array.isArray(value), `${code}.${key} should be an array`);
        assert.equal(value.length, STRINGS.en[key].length, `length of ${code}.${key}`);
      }
      assert.ok(String(value).trim() !== "", `${code}.${key} is empty`);
      assert.deepEqual(placeholders(value), placeholders(STRINGS.en[key]), `placeholders of ${code}.${key}`);
    }
  }
});

test("I18N script: sr is Cyrillic and sr-Latn is Latin (proper nouns, brands and units aside)", () => {
  const keep = /CPU|RAM|Dockhand|Monitor Docker|Portainer|Maintenant|Docker|Home Assistant|URL|\{\w+\}/g;
  for (const [key, value] of Object.entries(STRINGS.sr)) {
    assert.doesNotMatch(String(value).replace(keep, ""), /[A-Za-z]/, `Latin letter in sr.${key}`);
  }
  for (const [key, value] of Object.entries(STRINGS["sr-Latn"])) {
    assert.doesNotMatch(String(value), /[Ѐ-ӿ]/, `Cyrillic letter in sr-Latn.${key}`);
  }
});

test("I18N resolution: full code, then the part before the dash, then en", () => {
  const hass = (language) => ({ locale: { language } });
  assert.equal(lang(hass("fr-FR")), "fr");
  assert.equal(lang(hass("sr-Latn")), "sr-Latn");
  assert.equal(lang(hass("sr")), "sr");
  assert.equal(lang(hass("ja")), "en");
  assert.equal(lang(hass("sr-Latn"), { language: "de" }), "de", "config.language wins over hass");
  assert.equal(lang({ language: "sr-Latn" }), "sr-Latn", "hass.language is used without hass.locale");
});

test("I18N resolution: Italian, Dutch, Portuguese and Polish", () => {
  const hass = (language) => ({ locale: { language } });
  assert.equal(lang(hass("it-IT")), "it");
  assert.equal(lang(hass("nl-BE")), "nl");
  assert.equal(lang(hass("pt")), "pt");
  assert.equal(lang(hass("pt-BR")), "pt", "Brazilian Portuguese falls back to European Portuguese");
  assert.equal(lang(hass("pl-PL")), "pl");
  assert.equal(lang(hass("sr-Latn")), "sr-Latn");
  assert.equal(lang(hass("ja")), "en");
});

test("I18N resolution: Romanian, Danish, Swedish, Bulgarian, Russian, Ukrainian, Hungarian, Slovak, Czech, Slovenian, Latvian and Greek", () => {
  const hass = (language) => ({ locale: { language } });
  for (const code of ["ro", "da", "sv", "bg", "ru", "uk", "hu", "sk", "cs", "sl", "lv", "el"]) {
    assert.equal(lang(hass(code)), code);
  }
  assert.equal(lang(hass("ro-RO")), "ro");
  assert.equal(lang(hass("sv-FI")), "sv");
  assert.equal(lang(hass("ru-RU")), "ru");
  assert.equal(lang(hass("cs-CZ")), "cs");
  assert.equal(lang(hass("el-GR")), "el");
  assert.equal(lang(hass("ja")), "en");
});

test("Editor: the language list offers every translation, plus automatic", () => {
  const editor = new DockerCardEditor();
  editor._config = {};
  const field = editor._schema([]).find((s) => s.name === "language");
  // The card runs in another realm (vm): copy the values into a local array before comparing.
  const values = [...field.selector.select.options].map((o) => o.value);
  assert.deepEqual([...values].sort(), ["", ...Object.keys(STRINGS)].sort());
  const labels = Object.fromEntries(field.selector.select.options.map((o) => [o.value, o.label]));
  assert.equal(labels.it, "Italiano");
  assert.equal(labels.nl, "Nederlands");
  assert.equal(labels.pt, "Português (Portugal)");
  assert.equal(labels.pl, "Polski");
  const natives = {
    ro: "Română",
    da: "Dansk",
    sv: "Svenska",
    bg: "Български",
    ru: "Русский",
    uk: "Українська",
    hu: "Magyar",
    sk: "Slovenčina",
    cs: "Čeština",
    sl: "Slovenščina",
    lv: "Latviešu",
    el: "Ελληνικά",
  };
  for (const [code, name] of Object.entries(natives)) assert.equal(labels[code], name, code);
});

test("I18N plurals: Polish counted nouns follow Intl.PluralRules, other languages keep their forms", () => {
  const pl = { locale: { language: "pl" } };
  const forms = (key, oneKey) => [0, 1, 2, 4, 5, 12, 22, 25].map((n) => `${n} ${tn(pl, {}, key, n, oneKey)}`);
  assert.deepEqual(forms("cores"), ["0 rdzeni", "1 rdzeń", "2 rdzenie", "4 rdzenie", "5 rdzeni", "12 rdzeni", "22 rdzenie", "25 rdzeni"]);
  assert.deepEqual(forms("containers_lc", "container_lc").slice(1, 5), ["1 kontener", "2 kontenery", "4 kontenery", "5 kontenerów"]);
  assert.deepEqual(forms("stacks_lc").slice(1, 4), ["1 stos", "2 stosy", "4 stosy"]);
  assert.deepEqual(forms("images_lc").slice(1, 4), ["1 obraz", "2 obrazy", "4 obrazy"]);
  assert.deepEqual(forms("updates_lc").slice(1, 4), ["1 aktualizacja", "2 aktualizacje", "4 aktualizacje"]);
  assert.equal(tn(pl, {}, "stacks_lc", "—"), "stosów", "a dash keeps the fallback form");
  const en = { locale: { language: "en" } };
  assert.equal(tn(en, {}, "containers_lc", 1, "container_lc"), "container");
  assert.equal(tn(en, {}, "containers_lc", 3, "container_lc"), "containers");
  assert.equal(tn(en, {}, "cores", 2), "cores");
  assert.equal(tn({ locale: { language: "fr" } }, {}, "containers_lc", 1, "container_lc"), "conteneur");
});

// Counted nouns as shown: the mini card footer (stacks, images, updates), the CPU gauge (cores) and the
// stack rows (containers). Counts 1, 2, 5, 21 and 22 cover the one / few / many forms of every language.
const COUNTED = [
  ["stacks_lc"],
  ["images_lc"],
  ["updates_lc"],
  ["cores"],
  ["containers_lc", "container_lc"],
];
const counted = (code, n) => COUNTED.map(([key, oneKey]) => `${n} ${tn({ locale: { language: code } }, {}, key, n, oneKey)}`).join(", ");

test("I18N plurals: 1 is singular in every language", () => {
  const one = {
    en: "1 stack, 1 image, 1 update, 1 core, 1 container",
    fr: "1 stack, 1 image, 1 mise à jour, 1 cœur, 1 conteneur",
    de: "1 Stack, 1 Image, 1 Update, 1 Kern, 1 Container",
    es: "1 stack, 1 imagen, 1 actualización, 1 núcleo, 1 contenedor",
    it: "1 stack, 1 immagine, 1 aggiornamento, 1 core, 1 container",
    nl: "1 stack, 1 image, 1 update, 1 core, 1 container",
    pt: "1 stack, 1 imagem, 1 atualização, 1 núcleo, 1 contentor",
    pl: "1 stos, 1 obraz, 1 aktualizacja, 1 rdzeń, 1 kontener",
    sr: "1 стек, 1 слика, 1 ажурирање, 1 језгро, 1 контејнер",
    "sr-Latn": "1 stek, 1 slika, 1 ažuriranje, 1 jezgro, 1 kontejner",
    ro: "1 stivă, 1 imagine, 1 actualizare, 1 nucleu, 1 container",
    da: "1 stak, 1 image, 1 opdatering, 1 kerne, 1 container",
    sv: "1 stack, 1 avbildning, 1 uppdatering, 1 kärna, 1 container",
    bg: "1 стек, 1 образ, 1 актуализация, 1 ядро, 1 контейнер",
    ru: "1 стек, 1 образ, 1 обновление, 1 ядро, 1 контейнер",
    uk: "1 стек, 1 образ, 1 оновлення, 1 ядро, 1 контейнер",
    hu: "1 stack, 1 lemezkép, 1 frissítés, 1 mag, 1 konténer",
    sk: "1 zásobník, 1 obraz, 1 aktualizácia, 1 jadro, 1 kontajner",
    cs: "1 zásobník, 1 obraz, 1 aktualizace, 1 jádro, 1 kontejner",
    sl: "1 sklad, 1 slika, 1 posodobitev, 1 jedro, 1 vsebnik",
    lv: "1 steks, 1 attēls, 1 atjauninājums, 1 kodols, 1 konteiners",
    el: "1 στοίβα, 1 εικόνα, 1 ενημέρωση, 1 πυρήνας, 1 κοντέινερ",
  };
  assert.deepEqual(Object.keys(one).sort(), Object.keys(STRINGS).sort());
  for (const [code, text] of Object.entries(one)) assert.equal(counted(code, 1), text, code);
  // Above one, the plural, as before.
  assert.equal(counted("en", 2), "2 stacks, 2 images, 2 updates, 2 cores, 2 containers");
  assert.equal(counted("fr", 21), "21 stacks, 21 images, 21 mises à jour, 21 cœurs, 21 conteneurs");
  assert.equal(counted("de", 5), "5 Stacks, 5 Images, 5 Updates, 5 Kerne, 5 Container");
  assert.equal(counted("es", 22), "22 stacks, 22 imágenes, 22 actualizaciones, 22 núcleos, 22 contenedores");
  assert.equal(counted("it", 2), "2 stack, 2 immagini, 2 aggiornamenti, 2 core, 2 container");
  assert.equal(counted("nl", 2), "2 stacks, 2 images, 2 updates, 2 cores, 2 containers");
});

test("I18N plurals: European Portuguese keeps 0 in the plural", () => {
  assert.equal(counted("pt", 0), "0 stacks, 0 imagens, 0 atualizações, 0 núcleos, 0 contentores");
  assert.equal(counted("pt", 2), "2 stacks, 2 imagens, 2 atualizações, 2 núcleos, 2 contentores");
  // French puts 0 in the singular (one category), as written in French.
  assert.equal(counted("fr", 0), "0 stack, 0 image, 0 mise à jour, 0 cœur, 0 conteneur");
});

test("I18N plurals: Serbian (Cyrillic and Latin) one / few / other forms for 1, 2, 5, 21, 22", () => {
  const sr = {
    1: "1 стек, 1 слика, 1 ажурирање, 1 језгро, 1 контејнер",
    2: "2 стека, 2 слике, 2 ажурирања, 2 језгра, 2 контејнера",
    5: "5 стекова, 5 слика, 5 ажурирања, 5 језгара, 5 контејнера",
    21: "21 стек, 21 слика, 21 ажурирање, 21 језгро, 21 контејнер",
    22: "22 стека, 22 слике, 22 ажурирања, 22 језгра, 22 контејнера",
  };
  const srLatn = {
    1: "1 stek, 1 slika, 1 ažuriranje, 1 jezgro, 1 kontejner",
    2: "2 steka, 2 slike, 2 ažuriranja, 2 jezgra, 2 kontejnera",
    5: "5 stekova, 5 slika, 5 ažuriranja, 5 jezgara, 5 kontejnera",
    21: "21 stek, 21 slika, 21 ažuriranje, 21 jezgro, 21 kontejner",
    22: "22 steka, 22 slike, 22 ažuriranja, 22 jezgra, 22 kontejnera",
  };
  for (const [n, text] of Object.entries(sr)) assert.equal(counted("sr", Number(n)), text, `sr ${n}`);
  for (const [n, text] of Object.entries(srLatn)) assert.equal(counted("sr-Latn", Number(n)), text, `sr-Latn ${n}`);
});

test("I18N plurals: Polish 1, 2, 5, 21, 22", () => {
  assert.equal(counted("pl", 2), "2 stosy, 2 obrazy, 2 aktualizacje, 2 rdzenie, 2 kontenery");
  assert.equal(counted("pl", 5), "5 stosów, 5 obrazów, 5 aktualizacji, 5 rdzeni, 5 kontenerów");
  assert.equal(counted("pl", 21), "21 stosów, 21 obrazów, 21 aktualizacji, 21 rdzeni, 21 kontenerów");
  assert.equal(counted("pl", 22), "22 stosy, 22 obrazy, 22 aktualizacje, 22 rdzenie, 22 kontenery");
});

test("I18N plurals: Russian and Ukrainian one / few / many forms for 1, 2, 5, 11, 21, 22", () => {
  const ru = {
    1: "1 стек, 1 образ, 1 обновление, 1 ядро, 1 контейнер",
    2: "2 стека, 2 образа, 2 обновления, 2 ядра, 2 контейнера",
    5: "5 стеков, 5 образов, 5 обновлений, 5 ядер, 5 контейнеров",
    11: "11 стеков, 11 образов, 11 обновлений, 11 ядер, 11 контейнеров",
    21: "21 стек, 21 образ, 21 обновление, 21 ядро, 21 контейнер",
    22: "22 стека, 22 образа, 22 обновления, 22 ядра, 22 контейнера",
  };
  const uk = {
    1: "1 стек, 1 образ, 1 оновлення, 1 ядро, 1 контейнер",
    2: "2 стеки, 2 образи, 2 оновлення, 2 ядра, 2 контейнери",
    5: "5 стеків, 5 образів, 5 оновлень, 5 ядер, 5 контейнерів",
    11: "11 стеків, 11 образів, 11 оновлень, 11 ядер, 11 контейнерів",
    21: "21 стек, 21 образ, 21 оновлення, 21 ядро, 21 контейнер",
    22: "22 стеки, 22 образи, 22 оновлення, 22 ядра, 22 контейнери",
  };
  for (const [n, text] of Object.entries(ru)) assert.equal(counted("ru", Number(n)), text, `ru ${n}`);
  for (const [n, text] of Object.entries(uk)) assert.equal(counted("uk", Number(n)), text, `uk ${n}`);
});

test("I18N plurals: Czech, Slovak and Slovenian forms for 2, 3 and 5", () => {
  assert.equal(counted("cs", 2), "2 zásobníky, 2 obrazy, 2 aktualizace, 2 jádra, 2 kontejnery");
  assert.equal(counted("cs", 5), "5 zásobníků, 5 obrazů, 5 aktualizací, 5 jader, 5 kontejnerů");
  assert.equal(counted("sk", 2), "2 zásobníky, 2 obrazy, 2 aktualizácie, 2 jadrá, 2 kontajnery");
  assert.equal(counted("sk", 5), "5 zásobníkov, 5 obrazov, 5 aktualizácií, 5 jadier, 5 kontajnerov");
  assert.equal(counted("sl", 2), "2 sklada, 2 sliki, 2 posodobitvi, 2 jedri, 2 vsebnika");
  assert.equal(counted("sl", 3), "3 skladi, 3 slike, 3 posodobitve, 3 jedra, 3 vsebniki");
  assert.equal(counted("sl", 5), "5 skladov, 5 slik, 5 posodobitev, 5 jeder, 5 vsebnikov");
});

test("I18N plurals: Romanian and Latvian", () => {
  assert.equal(counted("ro", 2), "2 stive, 2 imagini, 2 actualizări, 2 nuclee, 2 containere");
  assert.equal(counted("ro", 20), "20 de stive, 20 de imagini, 20 de actualizări, 20 de nuclee, 20 de containere");
  assert.equal(counted("lv", 2), "2 steki, 2 attēli, 2 atjauninājumi, 2 kodoli, 2 konteineri");
  assert.equal(counted("lv", 21), "21 steks, 21 attēls, 21 atjauninājums, 21 kodols, 21 konteiners");
  assert.equal(counted("lv", 10), "10 steki, 10 attēli, 10 atjauninājumi, 10 kodoli, 10 konteineri");
});

test("I18N plurals: a count that is not a number (dash, unavailable) keeps the base form", () => {
  for (const code of Object.keys(STRINGS)) {
    for (const [key] of COUNTED) {
      assert.equal(tn({ locale: { language: code } }, {}, key, "—"), STRINGS[code][key], `${code}.${key}`);
      assert.equal(tn({ locale: { language: code } }, {}, key, null), STRINGS[code][key], `${code}.${key} null`);
    }
  }
});

test("README: the features list names every language the cards ship", () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const line = readme.split("\n").find((l) => /^- Light and dark mode/.test(l));
  assert.ok(line, "no language line in the features list");
  for (const name of ["English", "French", "German", "Spanish", "Serbian", "Italian", "Dutch", "Portuguese", "Polish",
    "Romanian", "Danish", "Swedish", "Bulgarian", "Russian", "Ukrainian", "Hungarian", "Slovak", "Czech",
    "Slovenian", "Latvian", "Greek"]) {
    assert.match(line, new RegExp(name), `${name} missing from: ${line}`);
  }
  // The translations table lists every code.
  for (const code of Object.keys(STRINGS)) assert.match(readme, new RegExp(`\\| \`${code}\` \\|`), `${code} missing from the table`);
});
