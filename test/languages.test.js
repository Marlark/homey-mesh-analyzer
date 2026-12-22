'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const LANGUAGES = ['en', 'sv', 'nl', 'de', 'no', 'da', 'fr', 'es', 'it'];

function flatten(object, prefix = '') {
  return Object.entries(object).flatMap(([key, value]) => (
    value && typeof value === 'object' ? flatten(value, `${prefix}${key}.`) : [[`${prefix}${key}`, value]]
  ));
}

const tokens = (text) => (String(text).match(/__\w+__/g) || []).sort().join(',');
const read = (...parts) => JSON.parse(fs.readFileSync(path.join(ROOT, ...parts), 'utf8'));

const english = Object.fromEntries(flatten(read('locales', 'en.json')));

for (const language of LANGUAGES.filter((code) => code !== 'en')) {
  test(`locales/${language}.json has every key from en.json and no others`, () => {
    const translated = Object.fromEntries(flatten(read('locales', `${language}.json`)));
    assert.deepStrictEqual(Object.keys(translated).sort(), Object.keys(english).sort());
  });

  test(`locales/${language}.json keeps the same __tokens__ and has no empty text`, () => {
    const translated = Object.fromEntries(flatten(read('locales', `${language}.json`)));
    for (const [key, value] of Object.entries(translated)) {
      assert.ok(typeof value === 'string' && value.trim() === value && value !== '', `${key} is empty or has extra spaces`);
      assert.strictEqual(tokens(value), tokens(english[key]), `${key}: tokens differ from English`);
    }
  });

  test(`README.${language}.txt exists`, () => {
    assert.ok(fs.existsSync(path.join(ROOT, `README.${language}.txt`)));
  });
}

/** Every { en: ... } text in the Homey compose files must also have all other languages. */
function textObjects(node, found = []) {
  if (node && typeof node === 'object') {
    if ('en' in node) found.push(node);
    for (const value of Object.values(node)) textObjects(value, found);
  }
  return found;
}

function composeFiles() {
  const files = [
    ['.homeycompose', 'app.json'],
    ['drivers', 'mesh-monitor', 'driver.compose.json'],
    ['widgets', 'mesh-health', 'widget.compose.json'],
  ];
  for (const folder of ['capabilities', 'flow/actions', 'flow/conditions', 'flow/triggers']) {
    for (const name of fs.readdirSync(path.join(ROOT, '.homeycompose', folder))) {
      files.push(['.homeycompose', ...folder.split('/'), name]);
    }
  }
  return files;
}

test('compose files have a text in every language', () => {
  for (const file of composeFiles()) {
    for (const object of textObjects(read(...file))) {
      for (const language of LANGUAGES) {
        assert.ok(language in object, `${file.join('/')}: "${language}" is missing next to ${JSON.stringify(object.en)}`);
      }
    }
  }
});

test('compose texts keep the same [[placeholders]] in every language', () => {
  const placeholders = (text) => (String(text).match(/\[\[\w+\]\]/g) || []).sort().join(',');
  for (const file of composeFiles()) {
    for (const object of textObjects(read(...file))) {
      if (typeof object.en !== 'string') continue;
      for (const language of LANGUAGES) {
        assert.strictEqual(placeholders(object[language]), placeholders(object.en), `${file.join('/')}: ${language} differs in "${object.en}"`);
      }
    }
  }
});

test('every flow card with arguments has a hint in every language', () => {
  for (const folder of ['triggers', 'conditions', 'actions']) {
    for (const name of fs.readdirSync(path.join(ROOT, '.homeycompose', 'flow', folder))) {
      const card = read('.homeycompose', 'flow', folder, name);
      if (!(card.args || []).length) continue;
      for (const language of LANGUAGES) {
        assert.ok(card.hint && card.hint[language], `${folder}/${name}: hint in "${language}" is missing`);
      }
    }
  }
});

test('the widget has the same text keys in every language', () => {
  const html = fs.readFileSync(path.join(ROOT, 'widgets', 'mesh-health', 'public', 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script type="text\/javascript">([\s\S]*?)<\/script>/g)];
  const code = scripts[scripts.length - 1][1];
  const texts = new Function(`${code.slice(code.indexOf('var texts'), code.indexOf('var language'))};return texts;`)();
  assert.deepStrictEqual(Object.keys(texts).sort(), [...LANGUAGES].sort());
  for (const language of LANGUAGES) {
    assert.deepStrictEqual(Object.keys(texts[language]), Object.keys(texts.en), `widget language ${language}`);
  }
});
