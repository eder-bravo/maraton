/**
 * gameManager.test.js - Pruebas unitarias de la lógica del Maratón por equipos
 */

const assert = require('assert');
const test = require('node:test');
const { MaratonGame, RoomManager, CATEGORIES } = require('../src/gameManager');

const sampleQuestions = [
  { id: 1, category: 'geografia', question: '¿Río más largo de México?', options: ['Bravo', 'Lerma', 'Balsas', 'Yaqui'], correct: 0, km: 2, explanation: 'Bravo' },
  { id: 2, category: 'historia', question: '¿Año de la Revolución?', options: ['1810', '1857', '1910', '1917'], correct: 2, km: 2, explanation: '1910' },
  { id: 3, category: 'arte', question: '¿Cien años de soledad?', options: ['Fuentes', 'García Márquez', 'Rulfo', 'Paz'], correct: 1, km: 1, explanation: 'Gabo' },
  { id: 4, category: 'ciencia', question: '¿Símbolo del oro?', options: ['Ag', 'Au', 'Fe', 'Cu'], correct: 1, km: 1, explanation: 'Au' }
];

test('Inicialización de partida y equipos', () => {
  const game = new MaratonGame('TEST', { targetKm: 42 }, sampleQuestions);
  assert.strictEqual(game.roomCode, 'TEST');
  assert.strictEqual(game.targetKm, 42);
  assert.strictEqual(game.teams.length, 4);
  assert.strictEqual(game.ignorancia.km, 0);
  assert.strictEqual(game.phase, 'lobby');
});

test('Límite de 5 integrantes por equipo', () => {
  const game = new MaratonGame('TEST', {}, sampleQuestions);
  for (let i = 1; i <= 5; i++) {
    const res = game.addPlayer({ socketId: `s_${i}`, playerName: `Jugador ${i}`, teamId: 'rojo' });
    assert.strictEqual(res.success, true);
  }
  // El 6to jugador debe ser rechazado
  const excess = game.addPlayer({ socketId: 's_6', playerName: 'Sexto Jugador', teamId: 'rojo' });
  assert.strictEqual(excess.error, 'El equipo ya tiene 5 integrantes (cupo lleno)');
  assert.strictEqual(game.teams[0].members.length, 5);
});

test('Rotación automática de vocero / capitán por turno', () => {
  const game = new MaratonGame('TEST', {}, sampleQuestions);
  game.addPlayer({ socketId: 's1', playerName: 'Ana', teamId: 'rojo' });
  game.addPlayer({ socketId: 's2', playerName: 'Beto', teamId: 'rojo' });
  game.addPlayer({ socketId: 's3', playerName: 'Carlos', teamId: 'rojo' });
  game.addPlayer({ socketId: 's4', playerName: 'Diana', teamId: 'rojo' });
  game.addPlayer({ socketId: 's5', playerName: 'Elena', teamId: 'rojo' });

  game.startGame();
  assert.strictEqual(game.getActiveCaptain(game.teams[0]).name, 'Ana');

  // Ronda 1: contestan y se resuelve
  game.nextQuestion('geografia');
  game.resolveQuestion(0); // acierto

  // El turno pasó al siguiente equipo (azul), pero el rotation index del rojo ya avanzó
  assert.strictEqual(game.teams[0].captainRotationIndex, 1);
  assert.strictEqual(game.getActiveCaptain(game.teams[0]).name, 'Beto');
});

test('Voto en vivo y cálculo de consenso de equipo', () => {
  const game = new MaratonGame('TEST', {}, sampleQuestions);
  game.addPlayer({ socketId: 's1', playerName: 'Ana', teamId: 'rojo' });
  game.addPlayer({ socketId: 's2', playerName: 'Beto', teamId: 'rojo' });
  game.addPlayer({ socketId: 's3', playerName: 'Carlos', teamId: 'rojo' });

  game.startGame();
  game.nextQuestion('geografia');

  // Ana vota opción 0
  const v1 = game.castVote('s1', 0);
  assert.strictEqual(v1.success, true);
  assert.strictEqual(v1.consensusOption, null); // 1 de 3 aún no es mayoría

  // Beto vota opción 0
  const v2 = game.castVote('s2', 0);
  assert.strictEqual(v2.success, true);
  assert.strictEqual(v2.consensusOption, 0); // 2 de 3 es mayoría (consenso)
});

test('Uso de Comodín Freno a la Ignorancia', () => {
  const game = new MaratonGame('TEST', {}, sampleQuestions);
  game.addPlayer({ socketId: 's1', playerName: 'Ana', teamId: 'rojo' });
  game.startGame();
  game.ignorancia.km = 6;

  game.nextQuestion('geografia');
  const res = game.usePowerup('s1', 'freno');
  assert.strictEqual(res.success, true);
  assert.strictEqual(game.ignorancia.km, 4); // retrocedió 2 km
  assert.strictEqual(game.teams[0].powerups.freno, 0); // agotado
});

test('Uso de Comodín Descarte 50/50', () => {
  const game = new MaratonGame('TEST', {}, sampleQuestions);
  game.addPlayer({ socketId: 's1', playerName: 'Ana', teamId: 'rojo' });
  game.startGame();
  game.nextQuestion('geografia'); // correct es 0

  const res = game.usePowerup('s1', 'descarte');
  assert.strictEqual(res.success, true);
  assert.strictEqual(res.discarded.length, 2);
  assert.ok(!res.discarded.includes(0)); // nunca descarta la correcta
});

test('Acierto avanza equipo y fallo avanza Ignorancia', () => {
  const game = new MaratonGame('TEST', { targetKm: 10 }, sampleQuestions);
  game.addPlayer({ socketId: 's1', playerName: 'Ana', teamId: 'rojo' });
  game.startGame();

  // Pregunta 1: Rojo acierta
  game.nextQuestion('geografia'); // km: 2, correct: 0
  const r1 = game.resolveQuestion(0);
  assert.strictEqual(r1.resolution.isCorrect, true);
  assert.strictEqual(game.teams[0].km, 2);
  assert.strictEqual(game.ignorancia.km, 0);

  // Pregunta 2: Turno del equipo Azul (falla)
  game.nextQuestion('historia');
  const r2 = game.resolveQuestion(1); // incorrecto
  assert.strictEqual(r2.resolution.isCorrect, false);
  assert.strictEqual(game.teams[1].km, 0);
  assert.strictEqual(game.ignorancia.km, 1); // Ignorancia avanza
});

test('Condición de victoria de equipo y de la Ignorancia', () => {
  // Test victoria de equipo
  const game1 = new MaratonGame('TEST1', { targetKm: 5 }, sampleQuestions);
  game1.addPlayer({ socketId: 's1', playerName: 'Ana', teamId: 'rojo' });
  game1.startGame();
  game1.teams[0].km = 4;
  game1.nextQuestion('geografia');
  game1.resolveQuestion(0); // suma 2 km -> 6 >= 5
  assert.strictEqual(game1.phase, 'game_over');
  assert.strictEqual(game1.winner.type, 'team');
  assert.strictEqual(game1.winner.teamId, 'rojo');

  // Test victoria de la Ignorancia
  const game2 = new MaratonGame('TEST2', { targetKm: 2 }, sampleQuestions);
  game2.addPlayer({ socketId: 's1', playerName: 'Ana', teamId: 'rojo' });
  game2.startGame();
  game2.ignorancia.km = 1;
  game2.nextQuestion('geografia');
  game2.resolveQuestion(3); // falla -> Ignorancia suma 1 -> 2 >= 2
  assert.strictEqual(game2.phase, 'game_over');
  assert.strictEqual(game2.winner.type, 'ignorancia');
});

test('RoomManager genera y recupera salas', () => {
  const manager = new RoomManager(sampleQuestions);
  const room = manager.createRoom('MARA');
  assert.strictEqual(room.roomCode, 'MARA');
  assert.strictEqual(manager.getRoom('mara'), room);
  assert.strictEqual(manager.deleteRoom('MARA'), true);
  assert.strictEqual(manager.getRoom('MARA'), null);
});
