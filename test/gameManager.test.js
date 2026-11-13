/**
 * gameManager.test.js - Pruebas unitarias de la lógica de Maratón Clásico
 */

const assert = require('assert');
const test = require('node:test');
const { MaratonGame, RoomManager } = require('../src/gameManager');

const sampleQuestions = [
  { id: 1, category: 'ciberseguridad', question: '¿Qué concepto protege los datos contra alteraciones?', options: ['Integridad', 'Pentesting', 'Autenticación', 'MFA'], correct: 0, km: 1, explanation: 'Integridad' },
  { id: 2, category: 'redes', question: '¿Qué protocolo asigna direcciones IP dinámicas?', options: ['DNS', 'ARP', 'DHCP', 'ICMP'], correct: 2, km: 1, explanation: 'DHCP' },
  { id: 3, category: 'poo', question: '¿Qué principio permite tratar objetos distintos bajo una misma interfaz?', options: ['Encapsulamiento', 'Polimorfismo', 'Herencia', 'Abstracción'], correct: 1, km: 1, explanation: 'Polimorfismo' },
  { id: 4, category: 'electronica', question: '¿Qué componente almacena energía en un campo eléctrico?', options: ['Resistor', 'Capacitor', 'Diodo', 'Transistor'], correct: 1, km: 1, explanation: 'Capacitor' }
];

test('Inicialización de partida y equipos sin emojis', () => {
  const game = new MaratonGame('TEST', { targetKm: 42 }, sampleQuestions);
  assert.strictEqual(game.roomCode, 'TEST');
  assert.strictEqual(game.targetKm, 42);
  assert.strictEqual(game.teams.length, 0);
  assert.strictEqual(game.getAvailableSlots().length, 15);
  assert.strictEqual(game.ignorancia, undefined);
  assert.strictEqual(game.phase, 'lobby');
});

test('Conexión de 1 celular por equipo y control del anfitrión para iniciar', () => {
  const game = new MaratonGame('TEST', { targetKm: 42 }, sampleQuestions);

  // Intentar iniciar sin equipos debe fallar
  const startEmpty = game.startGame();
  assert.strictEqual(startEmpty.success, undefined);
  assert.match(startEmpty.error, /No hay equipos conectados/);

  // Conectar el equipo Verde
  const conn = game.connectTeam({ socketId: 'sock_verde', teamId: 'verde', customName: 'Escuadra Verde' });
  assert.strictEqual(conn.success, true);
  assert.strictEqual(conn.team.connected, true);
  assert.strictEqual(game.teams.length, 1);
  assert.strictEqual(game.phase, 'lobby'); // Sigue en lobby esperando al anfitrión

  // El anfitrión comienza la partida
  const started = game.startGame();
  assert.strictEqual(started.success, true);
  assert.strictEqual(game.phase, 'turn_start');
  assert.strictEqual(game.getActiveTeam().id, 'verde');

  // El equipo Verde gira el dado, abre pregunta, selecciona opción y confirma
  const roll = game.rollDice();
  assert.strictEqual(roll.success, true);

  const qRes = game.nextQuestion('ciberseguridad');
  assert.strictEqual(qRes.success, true);

  const sel = game.selectOption('sock_verde', 0);
  assert.strictEqual(sel.success, true);
  assert.strictEqual(sel.optionIndex, 0);

  const resolved = game.resolveQuestion(0);
  assert.strictEqual(resolved.success, true);
  assert.strictEqual(resolved.resolution.isCorrect, true);
});

test('Crecimiento dinámico y flexible de equipos sin límite artificial', () => {
  const game = new MaratonGame('TEST', {}, sampleQuestions);
  const initialSlots = game.getAvailableSlots();
  assert.strictEqual(initialSlots.length, 15);

  // Conectar 20 equipos distintos (superando los 15 de la paleta básica)
  for (let i = 1; i <= 20; i++) {
    const res = game.connectTeam({
      socketId: `sock_${i}`,
      teamId: null,
      customName: `Equipo Dinámico ${i}`
    });
    assert.strictEqual(res.success, true);
    assert.strictEqual(game.teams.length, i);
  }

  assert.strictEqual(game.teams.length, 20);
});

test('Bloqueo de equipo ya apartado por otro celular', () => {
  const game = new MaratonGame('TEST', {}, sampleQuestions);
  const conn1 = game.connectTeam({ socketId: 'cel_1', teamId: 'rojo', customName: 'Halcones' });
  assert.strictEqual(conn1.success, true);

  // Otro celular intenta apartar el mismo equipo Rojo
  const conn2 = game.connectTeam({ socketId: 'cel_2', teamId: 'rojo', customName: 'Intruso' });
  assert.strictEqual(conn2.success, undefined);
  assert.match(conn2.error, /ya fue apartado/);

  // El mismo celular puede reconectar sin error
  const reconn = game.connectTeam({ socketId: 'cel_1', teamId: 'rojo' });
  assert.strictEqual(reconn.success, true);
});

test('Límite de 5 integrantes por equipo', () => {
  const game = new MaratonGame('TEST', {}, sampleQuestions);
  for (let i = 1; i <= 5; i++) {
    const res = game.addPlayer({ socketId: `s_${i}`, playerName: `Jugador ${i}`, teamId: 'rojo' });
    assert.strictEqual(res.success, true);
  }
  const excess = game.addPlayer({ socketId: 's_6', playerName: 'Sexto Jugador', teamId: 'rojo' });
  assert.strictEqual(excess.error, 'El equipo ya tiene 5 integrantes (cupo lleno)');
  assert.strictEqual(game.teams[0].members.length, 5);
});

test('Acierto avanza equipo y fallo no suma kilómetros', () => {
  const game = new MaratonGame('TEST', { targetKm: 10 }, sampleQuestions);
  game.addPlayer({ socketId: 's1', playerName: 'Ana', teamId: 'rojo' });
  game.addPlayer({ socketId: 's2', playerName: 'Beto', teamId: 'azul' });
  game.startGame();

  // Pregunta 1: Rojo acierta
  game.nextQuestion('ciberseguridad'); // cada pregunta vale estrictamente 1 km, correct: 0
  const r1 = game.resolveQuestion(0);
  assert.strictEqual(r1.resolution.isCorrect, true);
  assert.strictEqual(game.teams[0].km, 1);

  // Pregunta 2: Turno del equipo Azul (falla)
  game.nextQuestion('redes');
  const r2 = game.resolveQuestion(1); // incorrecto
  assert.strictEqual(r2.resolution.isCorrect, false);
  assert.strictEqual(game.teams[1].km, 0);
});

test('Condición de victoria de equipo y reinicio limpio al lobby', () => {
  const game1 = new MaratonGame('TEST1', { targetKm: 5 }, sampleQuestions);
  game1.addPlayer({ socketId: 's1', playerName: 'Ana', teamId: 'rojo' });
  game1.startGame();
  game1.teams[0].km = 4;
  game1.nextQuestion('ciberseguridad');
  game1.resolveQuestion(0);
  assert.strictEqual(game1.phase, 'game_over');
  assert.strictEqual(game1.winner.type, 'team');
  assert.strictEqual(game1.winner.teamId, 'rojo');

  // Reinicio al lobby limpia todos los equipos registrados
  const resetRes = game1.resetToLobby();
  assert.strictEqual(resetRes.success, true);
  assert.strictEqual(game1.phase, 'lobby');
  assert.strictEqual(game1.teams.length, 0);
  assert.strictEqual(game1.winner, null);
});

test('RoomManager genera y recupera salas', () => {
  const manager = new RoomManager(sampleQuestions);
  const room = manager.createRoom('MARA');
  assert.strictEqual(room.roomCode, 'MARA');
  assert.strictEqual(manager.getRoom('mara'), room);
  assert.strictEqual(manager.deleteRoom('MARA'), true);
  assert.strictEqual(manager.getRoom('MARA'), null);
});

test('Ronda simultánea con avatares, colores personalizados y distribución de respuestas', () => {
  const game = new MaratonGame('PARTY', { targetKm: 42, timePerQuestion: 15 }, sampleQuestions);
  
  // Registrar 3 equipos con avatar y color libre
  const t1 = game.connectTeam({ socketId: 's_halcon', teamId: null, customName: 'Halcones', avatar: 'rayo', color: '#d93829' });
  const t2 = game.connectTeam({ socketId: 's_puma', teamId: null, customName: 'Pumas', avatar: 'aguila', color: '#1d63b8' });
  const t3 = game.connectTeam({ socketId: 's_titan', teamId: null, customName: 'Titanes', avatar: 'fuego', color: '#ea580c' });

  assert.strictEqual(t1.success, true);
  assert.strictEqual(t1.team.avatar, 'rayo');
  assert.strictEqual(t2.team.avatar, 'aguila');
  assert.strictEqual(t3.team.avatar, 'fuego');

  game.startGame();
  assert.strictEqual(game.timePerQuestion, 15);

  // Nueva pregunta simultánea: correcta opción 0 (Bravo, 2 km)
  game.nextQuestion('ciberseguridad');

  // Cada equipo vota desde su celular simultáneamente
  game.recordTeamAnswer('s_halcon', 0); // Correcto
  game.recordTeamAnswer('s_puma', 0);   // Correcto
  game.recordTeamAnswer('s_titan', 1);  // Incorrecto

  assert.strictEqual(game.haveAllConnectedTeamsAnswered(), true);

  const res = game.resolveSimultaneousQuestion();
  assert.strictEqual(res.success, true);

  // Distribución
  assert.strictEqual(res.resolution.distribution[0].length, 2);
  assert.strictEqual(res.resolution.distribution[1].length, 1);
  assert.strictEqual(res.resolution.distribution[2].length, 0);
  assert.strictEqual(res.resolution.distribution[3].length, 0);
  assert.strictEqual(res.resolution.correctCount, 2);
  assert.ok(res.resolution.firstCorrectTeam);
  assert.strictEqual(res.resolution.firstCorrectTeam.name, 'Halcones');

  // Halcones y Pumas avanzan 1 km, Titanes 0 km (todas las preguntas valen 1 km)
  const halcones = game.teams.find(t => t.name === 'Halcones');
  const pumas = game.teams.find(t => t.name === 'Pumas');
  const titanes = game.teams.find(t => t.name === 'Titanes');
  assert.strictEqual(halcones.km, 1);
  assert.strictEqual(pumas.km, 1);
  assert.strictEqual(titanes.km, 0);

  // Comprobar que se registró tiempo acumulado para el desempate
  assert.strictEqual(typeof halcones.totalTimeMs, 'number');
  assert.ok(halcones.totalTimeMs >= 0);
  assert.ok(pumas.totalTimeMs >= 0);
  assert.ok(titanes.totalTimeMs >= 0);
});

test('Desempate por tiempo acumulado de respuesta en caso de empate de kilómetros', () => {
  const game = new MaratonGame('TIE', { targetKm: 2, timePerQuestion: 15 }, sampleQuestions);
  game.connectTeam({ socketId: 's_rapido', customName: 'Guepardos' });
  game.connectTeam({ socketId: 's_lento', customName: 'Tortugas' });
  game.startGame();

  // Pregunta 1: ambos contestan correctamente
  game.nextQuestion('ciberseguridad'); // correct: 0
  game.questionOpenedAt = Date.now() - 5000;

  // Guepardos contesta a los 2s
  game.recordTeamAnswer('s_rapido', 0);
  const rapidoEntry = game.voteOrder.find(v => v.teamId.includes('s_rapido') || v.teamName === 'Guepardos');
  if (rapidoEntry) rapidoEntry.responseTimeMs = 2000;

  // Tortugas contesta a los 6s
  game.recordTeamAnswer('s_lento', 0);
  const lentoEntry = game.voteOrder.find(v => v.teamId.includes('s_lento') || v.teamName === 'Tortugas');
  if (lentoEntry) lentoEntry.responseTimeMs = 6000;

  game.resolveSimultaneousQuestion();

  const rapido = game.teams.find(t => t.name === 'Guepardos');
  const lento = game.teams.find(t => t.name === 'Tortugas');

  assert.strictEqual(rapido.km, 1);
  assert.strictEqual(lento.km, 1);
  assert.strictEqual(rapido.totalTimeMs, 2000);
  assert.strictEqual(lento.totalTimeMs, 6000);

  // Verificar orden en getPublicState
  const state = game.getPublicState();
  assert.strictEqual(state.teams[0].totalTimeMs, 2000);
  assert.strictEqual(state.teams[1].totalTimeMs, 6000);
});

test('getPublicQuestion expone timestamps y remainingMs decreciente para sincronizacion', () => {
  const game = new MaratonGame('SYNC', { targetKm: 42, timePerQuestion: 15 }, sampleQuestions);
  game.connectTeam({ socketId: 's1', customName: 'Equipo A' });
  game.startGame();

  const q1 = game.nextQuestion();
  assert.ok(q1.questionToken, 'Debe incluir questionToken');
  assert.strictEqual(q1.questionDurationMs, 15000);
  assert.ok(q1.serverNow >= q1.questionOpenedAt);
  assert.strictEqual(q1.questionEndsAt, q1.questionOpenedAt + 15000);
  assert.ok(q1.remainingMs <= 15000 && q1.remainingMs > 14000);

  // Simular que pasaron 5 segundos
  game.questionOpenedAt -= 5000;
  game.questionEndsAt -= 5000;
  const q2 = game.getPublicQuestion();
  assert.ok(q2.remainingMs <= 10000 && q2.remainingMs > 9000);

  const state = game.getPublicState();
  assert.ok(state.serverNow >= q2.serverNow);
  assert.ok(state.currentQuestion.remainingMs <= 10000);
});
