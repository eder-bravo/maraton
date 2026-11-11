const test = require('node:test');
const assert = require('node:assert');
const voiceService = require('../src/voiceService');

test('VoiceService generates diverse team announcement phrases', () => {
  const phrases = voiceService.getTeamPhrases('Gatos Salvajes');
  assert.ok(Array.isArray(phrases.first));
  assert.ok(phrases.first.length >= 4);
  assert.ok(phrases.first.some(p => p.includes('Gatos Salvajes está que arde')));
  assert.ok(phrases.first.some(p => p.includes('veloces')));
  assert.ok(Array.isArray(phrases.correct));
  assert.ok(phrases.correct.some(p => p.includes('Punto para Gatos Salvajes')));
  assert.ok(Array.isArray(phrases.win));
  assert.ok(phrases.win.some(p => p.includes('campeones')));
});
