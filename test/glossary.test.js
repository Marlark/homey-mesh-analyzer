'use strict';

const test = require('node:test');
const assert = require('node:assert');

const LANGUAGES = ['en', 'sv', 'nl', 'de', 'no', 'da', 'fr', 'es', 'it'];

test('every word of the glossary has a name and a text in every language', async () => {
  const { TERMS, ROW_TERM } = await import('../web-ui/src/glossary.js');
  for (const language of LANGUAGES) {
    const { ui } = require(`../locales/${language}.json`);
    for (const term of TERMS) {
      assert.ok(ui.glossary[term]?.word && ui.glossary[term]?.text, `${language}: ${term}`);
    }
    assert.ok(ui.glossary.title && ui.glossary.about.includes('__word__'), language);
    for (const row of Object.keys(ROW_TERM)) assert.ok(ui[row], `${language}: row ${row} has a label`);
  }
  for (const term of Object.values(ROW_TERM)) assert.ok(TERMS.includes(term), term);
});

test('the explanation of a word is not copied from another language', () => {
  const [en, ...others] = LANGUAGES.map((language) => require(`../locales/${language}.json`).ui.glossary);
  for (const other of others) assert.notStrictEqual(other.router.text, en.router.text);
});
