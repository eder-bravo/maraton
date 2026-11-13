/**
 * server.js - Servidor HTTP y WebSockets para Maratón Clásico
 */

const express = require('express');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const { RoomManager, CATEGORIES } = require('./gameManager');
const voiceService = require('./voiceService');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
  pingInterval: 10000,
  pingTimeout: 5000,
  perMessageDeflate: false
});

const PORT = process.env.PORT || 3000;
const roomManager = new RoomManager();
const roomTimers = new Map();

app.use(express.json());

// Servir clips de audio neural cacheados desde el volumen persistente de datos
const audioCacheDir = process.env.AUDIO_CACHE_DIR || path.join(__dirname, '../data/audio-cache');
if (!fs.existsSync(audioCacheDir)) {
  try { fs.mkdirSync(audioCacheDir, { recursive: true }); } catch (_) {}
}
app.use('/audio/cache', express.static(audioCacheDir, {
  etag: false,
  lastModified: false,
  setHeaders: (res) => {
    res.setHeader('Cache-Control', 'public, max-age=86400');
  }
}));
app.use(express.static(path.join(__dirname, '../public'), {
  etag: false,
  lastModified: false,
  setHeaders: (res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
}));

function clearRoomTimers(code) {
  const timers = roomTimers.get(code);
  if (timers) {
    for (const key of Object.keys(timers)) {
      if (timers[key]) {
        clearTimeout(timers[key]);
      }
    }
    roomTimers.delete(code);
  }
}

function setRoomTimer(code, key, timerId) {
  const timers = roomTimers.get(code) || {};
  if (timers[key]) clearTimeout(timers[key]);
  timers[key] = timerId;
  roomTimers.set(code, timers);
}

function broadcastState(code, game) {
  const state = game.getPublicState();
  io.to(`room_${code}`).emit('state:sync', state);
}

// --- RUTAS DE SALUD Y API REST ---

app.get('/healthz', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'maraton',
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
});

app.get('/api/categories', (req, res) => {
  res.json(CATEGORIES);
});

app.get('/api/questions/stats', (req, res) => {
  const qPath = path.join(__dirname, 'questions.json');
  try {
    const questions = require(qPath);
    const byCategory = {};
    questions.forEach(q => {
      byCategory[q.category] = (byCategory[q.category] || 0) + 1;
    });
    res.json({ total: questions.length, byCategory });
  } catch (e) {
    res.status(500).json({ error: 'No se pudo leer el banco de preguntas' });
  }
});

app.post('/api/rooms', (req, res) => {
  const { roomCode, targetKm, timePerQuestion, difficulty, teams } = req.body || {};
  const game = roomManager.createRoom(roomCode, {
    targetKm: targetKm ? parseInt(targetKm, 10) : 42,
    timePerQuestion: timePerQuestion ? parseInt(timePerQuestion, 10) : 15,
    difficulty: difficulty || 'normal',
    teams
  });
  game.startGame();
  res.json({ success: true, roomCode: game.roomCode, state: game.getPublicState() });
});

app.get('/api/rooms/:code', (req, res) => {
  const game = roomManager.getRoom(req.params.code);
  if (!game) {
    return res.status(404).json({ error: 'Sala no encontrada' });
  }
  res.json(game.getPublicState());
});

// --- COMUNICACIÓN EN TIEMPO REAL CON SOCKET.IO ---

io.on('connection', socket => {
  let currentRoomCode = null;
  let playerRole = null; // 'host' | 'player' | 'table'

  function ensureRoom(rawCode) {
    const code = (rawCode || 'MARA').toUpperCase();
    let game = roomManager.getRoom(code);
    if (!game) {
      game = roomManager.createRoom(code);
    }
    return { code, game };
  }

  // Pantalla del Tablero (/host.html)
  socket.on('host:join', (payload = {}, callback) => {
    const { code, game } = ensureRoom(payload.roomCode);
    currentRoomCode = code;
    playerRole = 'host';
    socket.join(`room_${code}`);
    socket.join(`host_${code}`);

    const state = game.getPublicState();
    if (typeof callback === 'function') {
      callback({ success: true, state });
    }
    socket.emit('state:update', state);
  });

  // Modo Mesa (/table.html)
  socket.on('table:join', (payload = {}) => {
    const { code, game } = ensureRoom(payload.roomCode);
    currentRoomCode = code;
    playerRole = 'table';
    socket.join(`room_${code}`);
    socket.join(`table_${code}`);

    socket.emit('state:update', game.getPublicState());
  });

  // Vista previa de equipos apartados en la sala antes de conectar (/play.html)
  socket.on('lobby:preview', (payload = {}, callback) => {
    const code = (payload.roomCode || 'MARA').toUpperCase();
    const { game } = ensureRoom(code);
    currentRoomCode = code;
    socket.join(`room_${code}`);
    const state = game.getPublicState();
    if (typeof callback === 'function') {
      callback({ success: true, state });
    }
    socket.emit('state:sync', state);
  });

  // Ping ligero para medir desfase de reloj (NTP-style) sin depender del reloj local del celular
  socket.on('time:sync', (payload = {}, callback) => {
    const response = {
      clientSentAt: Number(payload.clientSentAt) || 0,
      serverNow: Date.now()
    };
    if (typeof callback === 'function') {
      callback(response);
    } else {
      socket.emit('time:pong', response);
    }
  });

  // Solicitud explícita de re-sincronización de estado (ej. al volver de segundo plano en celular)
  socket.on('room:request_sync', (payload = {}, callback) => {
    const code = (payload.roomCode || currentRoomCode || 'MARA').toUpperCase();
    const game = roomManager.getRoom(code);
    if (!game) return;
    socket.join(`room_${code}`);
    const state = game.getPublicState();
    if (typeof callback === 'function') {
      callback({ success: true, state });
    }
    socket.emit('state:sync', state);
  });

  // Conexión de un Equipo desde su celular (/play.html)
  function handleTeamJoin({ roomCode, playerName, customName, teamId, avatar, color }, callback) {
    const { code, game } = ensureRoom(roomCode);
    const result = game.connectTeam({
      socketId: socket.id,
      teamId: teamId || null,
      customName: customName || playerName || '',
      avatar: avatar || 'rayo',
      color: color || '#d93829'
    });

    if (result.error) {
      if (typeof callback === 'function') callback({ error: result.error });
      return;
    }

    currentRoomCode = code;
    playerRole = 'player';
    socket.join(`room_${code}`);
    socket.join(`team_${code}_${result.team.id}`);

    // Pre-generar clips de voz neural en background con el nombre del equipo
    voiceService.prepareTeamClips(result.team.name).catch(() => {});

    const state = game.getPublicState();
    if (typeof callback === 'function') {
      callback({
        success: true,
        player: result.player,
        team: result.team,
        state
      });
    }

    broadcastState(code, game);
  }

  socket.on('team:connect', handleTeamJoin);
  socket.on('player:join', handleTeamJoin);

  // Iniciar partida desde el anfitrión en el tablero
  function handleStartGame(payload = {}, callback) {
    const code = (payload.roomCode || currentRoomCode || 'MARA').toUpperCase();
    const { game } = ensureRoom(code);
    clearRoomTimers(code);
    const res = game.startGame();
    if (res.error) {
      if (typeof callback === 'function') callback({ error: res.error });
      return;
    }
    const state = game.getPublicState();
    if (typeof callback === 'function') callback({ success: true, state });

    // Asegurar síntesis de todos los equipos al iniciar
    (game.teams || []).forEach(t => {
      voiceService.prepareTeamClips(t.name).catch(() => {});
    });

    broadcastState(code, game);
    io.to(`room_${code}`).emit('game:started', { state });
    io.to(`room_${code}`).emit('turn:started', {
      activeTeam: state.activeTeam ? state.activeTeam.id : null,
      activeTeamName: state.activeTeam ? state.activeTeam.name : null
    });
  }

  // Reiniciar partida o volver a sala de espera
  function handleResetGame(payload = {}, callback) {
    const code = (payload.roomCode || currentRoomCode || 'MARA').toUpperCase();
    const { game } = ensureRoom(code);
    clearRoomTimers(code);
    if (payload.toLobby) {
      game.resetToLobby();
      io.to(`room_${code}`).emit('game:reset_to_lobby');
    } else {
      game.resetGame(payload.targetKm || 42);
    }
    const state = game.getPublicState();
    if (typeof callback === 'function') callback({ success: true, state });

    // Asegurar síntesis de todos los equipos al iniciar
    (game.teams || []).forEach(t => {
      voiceService.prepareTeamClips(t.name).catch(() => {});
    });

    broadcastState(code, game);
    if (state.phase === 'turn_start') {
      io.to(`room_${code}`).emit('turn:started', {
        activeTeam: state.activeTeam ? state.activeTeam.id : null,
        activeTeamName: state.activeTeam ? state.activeTeam.name : null
      });
    }
  }

  socket.on('host:start_game', handleStartGame);
  socket.on('game:start', handleStartGame);
  socket.on('host:reset_game', handleResetGame);
  socket.on('game:reset', handleResetGame);

  function triggerSimultaneousResolution(code, { force = false } = {}) {
    const g = roomManager.getRoom(code);
    if (!g || g.phase !== 'question') return;

    // Protección anti-cierre prematuro: si no todos han respondido y lleva menos de 13.5s abierta, ignorar timeout
    const timeOpen = Date.now() - (g.questionOpenedAt || 0);
    const allAnswered = g.haveAllConnectedTeamsAnswered();
    if (!allAnswered && !force && timeOpen < 13500) {
      console.warn(`[Maratón] Intento de cierre prematuro ignorado (${timeOpen}ms abierta)`);
      return;
    }

    clearRoomTimers(code);
    const res = g.resolveSimultaneousQuestion();
    if (res && res.resolution) {
      const resolution = res.resolution;
      // Si exactamente 1 equipo acertó, anunciar "¡Punto para [Equipo]!"
      if (resolution.correctCount === 1 && resolution.correctTeams && resolution.correctTeams[0]) {
        const teamName = resolution.correctTeams[0].name;
        const voiceUrl = voiceService.getTeamCorrectUrl(teamName);
        if (voiceUrl) {
          resolution.customVoiceUrl = voiceUrl;
        }
      } else if (resolution.correctCount > 1 && resolution.firstCorrectTeam) {
        // Cuando varios contestan correcto, reconocer al primero: "¡Ven, fuiste primero, [Equipo]!"
        const firstName = resolution.firstCorrectTeam.name;
        const voiceUrl = voiceService.getTeamFirstUrl(firstName);
        if (voiceUrl) {
          resolution.customVoiceUrl = voiceUrl;
        }
      }
      io.to(`room_${code}`).emit('question:resolved', resolution);
      io.to(`room_${code}`).emit('question:result', resolution);
      broadcastState(code, g);
      if (g.phase === 'game_over' && g.winner) {
        const winnerName = g.winner.teamName || g.winner.name;
        const winVoiceUrl = voiceService.getTeamWinUrl(winnerName);
        io.to(`room_${code}`).emit('game:victory', {
          winner: g.winner,
          customVoiceUrl: winVoiceUrl || null
        });
      }
    }
  }

  // Girar el Dado (inicia la ronda para todos los equipos)
  function handleRollDice(payload = {}, callback) {
    const code = (payload.roomCode || currentRoomCode || 'MARA').toUpperCase();
    const game = roomManager.getRoom(code);
    if (!game) return;

    // Si estaba en resolved o lobby, preparar inicio de ronda
    if (game.phase === 'resolved' || game.phase === 'lobby') {
      game.startNextTurn();
    }

    clearRoomTimers(code);
    const dice = game.rollDice();
    game.phase = 'dice_rolling';

    if (typeof callback === 'function') {
      callback({ success: true, dice });
    }

    io.to(`room_${code}`).emit('dice:rolled', {
      dice,
      dieRoll: dice.dieRoll,
      pips: dice.pips,
      category: dice.category,
      categoryKey: dice.categoryKey,
      categoryName: dice.categoryName || (dice.category && dice.category.name) || 'Cultura General',
      categoryColor: dice.categoryColor || (dice.category && dice.category.color) || '#d93829',
      stakeKm: 1,
      kmStake: 1,
      activeTeam: game.getActiveTeam()
    });
    broadcastState(code, game);

    // Presentar primero el tema/materia sorteada (~3.2s) antes de abrir la pregunta
    const timerId = setTimeout(() => {
      const q = game.nextQuestion(dice.categoryKey);
      const qPayload = {
        ...q,
        question: q,
        timeLimit: 15,
        kmStake: 1,
        stakeKm: 1
      };
      io.to(`room_${code}`).emit('question:new', qPayload);
      io.to(`room_${code}`).emit('question:show', qPayload);
      broadcastState(code, game);

      // Temporizador de 15.5 segundos para la resolución simultánea ligado al token de la pregunta
      const expectedToken = game.questionToken;
      const qTimer = setTimeout(() => {
        const currentGame = roomManager.getRoom(code);
        if (currentGame && currentGame.questionToken === expectedToken) {
          triggerSimultaneousResolution(code, { force: true });
        }
      }, 15500);
      setRoomTimer(code, 'questionTimer', qTimer);
    }, 3200);

    setRoomTimer(code, 'diceTimer', timerId);
  }

  socket.on('team:roll_dice', handleRollDice);
  socket.on('host:roll_dice', handleRollDice);
  socket.on('game:roll-dice', handleRollDice);

  // Lanzar pregunta directamente (respaldo manual)
  function handleNextQuestion(payload = {}) {
    const code = (payload.roomCode || currentRoomCode || 'MARA').toUpperCase();
    const game = roomManager.getRoom(code);
    if (!game) return;

    clearRoomTimers(code);
    const q = game.nextQuestion(payload.category);
    const qPayload = {
      ...q,
      question: q,
      timeLimit: 15,
      kmStake: 1,
      stakeKm: 1
    };
    io.to(`room_${code}`).emit('question:new', qPayload);
    io.to(`room_${code}`).emit('question:show', qPayload);
    broadcastState(code, game);

    const expectedToken = game.questionToken;
    const qTimer = setTimeout(() => {
      const currentGame = roomManager.getRoom(code);
      if (currentGame && currentGame.questionToken === expectedToken) {
        triggerSimultaneousResolution(code, { force: true });
      }
    }, 15500);
    setRoomTimer(code, 'questionTimer', qTimer);
  }

  socket.on('host:next_question', handleNextQuestion);
  socket.on('game:reveal-question', handleNextQuestion);

  // Respuesta de un equipo (simultánea durante los 15 segundos)
  function handleTeamAnswer({ optionIndex } = {}, callback) {
    if (!currentRoomCode) return;
    const game = roomManager.getRoom(currentRoomCode);
    if (!game || game.phase !== 'question') {
      if (typeof callback === 'function') callback({ error: 'No hay pregunta activa' });
      return;
    }

    const rec = game.recordTeamAnswer(socket.id, optionIndex);
    if (rec.error) {
      if (typeof callback === 'function') callback({ error: rec.error });
      return;
    }

    if (typeof callback === 'function') callback({ success: true, ...rec });

    io.to(`room_${currentRoomCode}`).emit('team:answered', {
      teamId: rec.teamId,
      teamName: rec.teamName,
      teamAvatar: rec.teamAvatar,
      teamColor: rec.teamColor,
      answeredCount: rec.answeredCount,
      totalCount: rec.totalCount,
      totalTeams: rec.totalCount
    });

    // Si todos los equipos conectados ya respondieron, dar 1.2s para que el último usuario vea su voto registrado antes de revelar
    if (rec.allDone) {
      const expectedToken = game.questionToken;
      const allDoneTimer = setTimeout(() => {
        const currentGame = roomManager.getRoom(currentRoomCode);
        if (currentGame && currentGame.questionToken === expectedToken) {
          triggerSimultaneousResolution(currentRoomCode, { force: true });
        }
      }, 1200);
      setRoomTimer(currentRoomCode, 'allDoneTimer', allDoneTimer);
    }
  }

  socket.on('team:submit_answer', handleTeamAnswer);
  socket.on('team:confirm_answer', handleTeamAnswer);
  socket.on('team:select_option', handleTeamAnswer);
  socket.on('player:vote', handleTeamAnswer);

  // Avanzar a la siguiente pregunta / ronda
  function handleNextTurn(payload = {}) {
    const code = (payload.roomCode || currentRoomCode || 'MARA').toUpperCase();
    const game = roomManager.getRoom(code);
    if (!game) return;

    clearRoomTimers(code);
    game.startNextTurn();
    broadcastState(code, game);
    io.to(`room_${code}`).emit('turn:started', {
      phase: game.phase,
      turnNumber: game.turnNumber,
      activeTeam: game.getActiveTeam().id,
      activeTeamName: game.getActiveTeam().name
    });
  }

  socket.on('host:next_turn', handleNextTurn);
  socket.on('host:next_round', handleNextTurn);
  socket.on('turn:next', handleNextTurn);

  // Tiempo agotado (resuelve de forma simultánea)
  function handleTimeout(payload = {}) {
    const code = (payload.roomCode || currentRoomCode || 'MARA').toUpperCase();
    triggerSimultaneousResolution(code, { force: false });
  }

  socket.on('host:resolve_timeout', handleTimeout);
  socket.on('question:timeout', handleTimeout);

  // Modo Mesa: Ajuste manual de kilometraje
  socket.on('table:adjust_km', ({ targetId, delta } = {}) => {
    if (!currentRoomCode) return;
    const game = roomManager.getRoom(currentRoomCode);
    if (!game) return;

    const res = game.adjustKm(targetId, delta);
    if (res.success) {
      io.to(`room_${currentRoomCode}`).emit('km:adjusted', res);
      broadcastState(currentRoomCode, game);
    }
  });

  // Desconexión
  socket.on('disconnect', () => {
    if (currentRoomCode && playerRole === 'player') {
      const game = roomManager.getRoom(currentRoomCode);
      if (game) {
        const removed = game.removePlayerBySocketId(socket.id);
        if (removed) {
          game.ensureActiveTeamConnected();
          broadcastState(currentRoomCode, game);
        }
      }
    }
  });
});

server.listen(PORT, () => {
  console.log(`[Maratón] Servidor escuchando en http://0.0.0.0:${PORT}`);
});
