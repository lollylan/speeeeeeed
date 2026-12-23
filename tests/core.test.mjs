// Ausführen mit: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const code = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const c = new Function(code + '; return { tokenize, buildFrames, msPerWeight, getOrpIndex, sentenceTarget, makeQuiz, endsSentence };')();
const words = s => c.tokenize(s).map(t => t.text.replaceAll('\u00A0', ' '));

test('hält Zahl und Einheit sowie Abkürzungen zusammen', () => {
  assert.deepEqual(words('Er nimmt 5 mg Ramipril, z. B. morgens.'), ['Er', 'nimmt', '5 mg', 'Ramipril,', 'z. B.', 'morgens.']);
  assert.deepEqual(words('RR 120/80 mmHg.'), ['RR', '120/80 mmHg.']);
});

test('erkennt Satzenden, aber keine Abkürzungen und Datumsangaben', () => {
  for (const w of ['Ende.', 'Wirklich?', 'gut.“', 'gut.)']) assert.equal(c.endsSentence(w), true, w);
  for (const w of ['Dr.', 'z.\u00A0B.', '(ca.', '12.', 'Wort', 'Wort,']) assert.equal(c.endsSentence(w), false, w);
});

test('Absätze, Aufzählungen und Silbentrennung', () => {
  const t = c.tokenize('Diagnosen:\n- Hypertonie\n- Diabetes\n\nDie Unter-\nsuchung war\nunauffällig. Vor-\nund Nachteile.');
  assert.equal(new Set(t.map(x => x.para)).size, 4);
  assert.ok(t.some(x => x.text === 'Untersuchung'));
  assert.ok(t.some(x => x.text === 'Vor-'));
});

test('das eingestellte Tempo stimmt im Mittel', () => {
  const f = c.buildFrames(c.tokenize('Kurz, ein Satz. Danach folgt Herzrhythmusstörung, nicht 5 mg! Und Schluss.'), 1);
  const ms = f.reduce((s, x) => s + x.weight, 0) * c.msPerWeight(f, 300);
  const n = f.reduce((s, x) => s + x.n, 0);
  assert.ok(Math.abs(n / (ms / 60000) - 300) < 1e-6);
});

test('Wortgruppen decken alles ab und kreuzen keine Satzgrenze', () => {
  const t = c.tokenize('Eins zwei drei vier. Fünf sechs, sieben acht neun.');
  const f = c.buildFrames(t, 3);
  assert.equal(f[0].from, 0);
  assert.equal(f.at(-1).to, t.length - 1);
  f.slice(1).forEach((x, i) => assert.equal(x.from, f[i].to + 1));
  f.forEach(x => assert.equal(t[x.from].sent, t[x.to].sent));
});

test('Fokusbuchstabe überspringt führende Satzzeichen', () => {
  assert.equal(c.getOrpIndex('Der'), 1);
  assert.equal(c.getOrpIndex('„Der'), 2);
  assert.equal(c.getOrpIndex('–'), 0);
});

test('Satzsprung', () => {
  const f = c.buildFrames(c.tokenize('Eins zwei drei. Vier fünf sechs.'), 1);
  assert.equal(c.sentenceTarget(f, 0, 1), 3);
  assert.equal(c.sentenceTarget(f, 5, -1), 3);
  assert.equal(c.sentenceTarget(f, 3, -1), 0);
  assert.equal(c.sentenceTarget(f, 5, 1), 5);
});

test('Lückentest: Antwort dabei, keine Dopplungen, nicht im Satz verraten', () => {
  const sample = html.match(/const SAMPLE = `([\s\S]*?)`/)[1];
  for (let i = 0; i < 200; i++) {
    const quiz = c.makeQuiz(c.tokenize(sample));
    assert.equal(quiz.length, 5);
    for (const q of quiz) {
      assert.equal(new Set(q.options).size, 4);
      assert.ok(q.options.includes(q.answer));
      assert.ok(q.text.includes('_____'));
      assert.ok(!q.text.includes(q.answer), q.text);
    }
  }
  assert.deepEqual(c.makeQuiz(c.tokenize('Zu kurz.')), []);
});

test('leerer Text und reine Satzzeichen', () => {
  assert.deepEqual(c.tokenize('  \n '), []);
  assert.equal(c.tokenize('– –').length, 1);
});
