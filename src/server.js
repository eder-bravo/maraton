/**
 * server.js - Servidor HTTP y WebSockets para Maratón Clásico
 */

const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const { RoomManager, CATEGORIES } = require('./gameManager');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

const PORT = process.env.PORT || 3000;
const roomManager = new RoomManager();
const roomTimers = new Map();

app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

function clearRoomTimers(code) {
  const timers = roomTimers.get(code);
  if (timers) {
    if (timers.diceTimer) clearTimeout(timers.diceTimer);
    if (timers.nextTurnTimer) clearTimeout(timers.nextTurnTimer);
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
  io.to(`room_${code}`).emit('state:update', state);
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
    timePerQuestion: timePerQuestion ? parseInt(timePerQuestion, 10) : 30,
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

  // Conexión de un Equipo desde su celular (/play.html)
  function handleTeamJoin({ roomCode, playerName, customName, teamId }, callback) {
    const { code, game } = ensureRoom(roomCode);
    const result = game.connectTeam({
      socketId: socket.id,
      teamId: teamId || 'rojo',
      customName: customName || playerName || ''
    });

    if (result.error) {
      if (typeof callback === 'function') callback({ error: result.error });
      return;
    }

    currentRoomCode = code;
    playerRole = 'player';
    socket.join(`room_${code}`);
    socket.join(`team_${code}_${result.team.id}`);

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
    } else {
      game.resetGame(payload.targetKm || 42);
    }
    const state = game.getPublicState();
    if (typeof callback === 'function') callback({ success: true, state });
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

  // Girar el Dado (desde el celular del equipo en turno o desde el tablero)
  function handleRollDice(payload = {}, callback) {
    const code = (payload.roomCode || currentRoomCode || 'MARA').toUpperCase();
    const game = roomManager.getRoom(code);
    if (!game) return;

    // Si estaba en resolved, pasar primero al turno activo
    if (game.phase === 'resolved') {
      game.startNextTurn();
    }

    // Si es un jugador, verificar que sea el equipo activo
    if (playerRole === 'player') {
      const found = game.getPlayerBySocketId(socket.id);
      if (found && found.team.id !== game.getActiveTeam().id) {
        if (typeof callback === 'function') {
          callback({ error: 'Espera el turno de tu equipo para girar el dado' });
        }
        return;
      }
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
      activeTeam: game.getActiveTeam()
    });
    broadcastState(code, game);

    // Tras la animación del dado (1.3s), abrir la tarjeta oficial de la materia sorteada
    const timerId = setTimeout(() => {
      const q = game.nextQuestion(dice.categoryKey);
      const qPayload = {
        ...q,
        question: q,
        activeTeam: game.getPublicState().activeTeam,
        vocero: game.getActiveCaptain(game.getActiveTeam()),
        kmStake: q.kmStake
      };
      io.to(`room_${code}`).emit('question:new', qPayload);
      io.to(`room_${code}`).emit('question:show', qPayload);
      broadcastState(code, game);
    }, 1300);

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
      activeTeam: game.getPublicState().activeTeam,
      vocero: game.getActiveCaptain(game.getActiveTeam()),
      kmStake: q.kmStake
    };
    io.to(`room_${code}`).emit('question:new', qPayload);
    io.to(`room_${code}`).emit('question:show', qPayload);
    broadcastState(code, game);
  }

  socket.on('host:next_question', handleNextQuestion);
  socket.on('game:reveal-question', handleNextQuestion);

  // El equipo selecciona/marca una opción en su celular (se refleja en vivo en el tablero)
  function handleSelectOption({ optionIndex } = {}, callback) {
    if (!currentRoomCode) return;
    const game = roomManager.getRoom(currentRoomCode);
    if (!game) return;

    const res = game.selectOption(socket.id, optionIndex);
    if (res.error) {
      if (typeof callback === 'function') callback({ error: res.error });
      return;
    }

    game.castVote(socket.id, optionIndex);

    if (typeof callback === 'function') callback({ success: true, optionIndex });

    io.to(`room_${currentRoomCode}`).emit('team:option_selected', {
      teamId: res.teamId,
      teamName: res.teamName,
      teamColor: res.teamColor,
      optionIndex
    });
    broadcastState(currentRoomCode, game);
  }

  socket.on('team:select_option', handleSelectOption);
  socket.on('player:vote', handleSelectOption);

  // El equipo confirma su respuesta definitiva
  function handleConfirmAnswer({ optionIndex } = {}, callback) {
    if (!currentRoomCode) return;
    const game = roomManager.getRoom(currentRoomCode);
    if (!game || game.phase !== 'question') return;

    clearRoomTimers(currentRoomCode);
    const res = game.confirmAnswer(socket.id, optionIndex);
    if (res.error) {
      if (typeof callback === 'function') callback({ error: res.error });
      return;
    }

    game.ensureActiveTeamConnected();
    res.resolution.nextTeam = game.getActiveTeam().id;
    res.resolution.nextTeamName = game.getActiveTeam().name;

    if (typeof callback === 'function') callback({ success: true, resolution: res.resolution });

    io.to(`room_${currentRoomCode}`).emit('question:resolved', res.resolution);
    io.to(`room_${currentRoomCode}`).emit('question:result', res.resolution);
    broadcastState(currentRoomCode, game);

    if (game.phase === 'game_over' && game.winner) {
      io.to(`room_${currentRoomCode}`).emit('game:victory', { winner: game.winner });
    } else {
      // Avanzar automáticamente al siguiente turno si el equipo entrante no presiona "¡Me toca!" en 14s
      const code = currentRoomCode;
      const nextTimer = setTimeout(() => {
        const g = roomManager.getRoom(code);
        if (g && g.phase === 'resolved') {
          g.startNextTurn();
          broadcastState(code, g);
          io.to(`room_${code}`).emit('turn:started', {
            activeTeam: g.getActiveTeam().id,
            activeTeamName: g.getActiveTeam().name
          });
        }
      }, 14000);
      setRoomTimer(code, 'nextTurnTimer', nextTimer);
    }
  }

  socket.on('team:confirm_answer', handleConfirmAnswer);
  socket.on('player:confirm_answer', handleConfirmAnswer);

  // Pasar al siguiente turno inmediatamente
  function handleNextTurn(payload = {}) {
    const code = (payload.roomCode || currentRoomCode || 'MARA').toUpperCase();
    const game = roomManager.getRoom(code);
    if (!game) return;

    clearRoomTimers(code);
    game.startNextTurn();
    broadcastState(code, game);
    io.to(`room_${code}`).emit('turn:started', {
      activeTeam: game.getActiveTeam().id,
      activeTeamName: game.getActiveTeam().name
    });
  }

  socket.on('turn:next', handleNextTurn);
  socket.on('host:next_turn', handleNextTurn);

  // Tiempo agotado
  function handleTimeout(payload = {}) {
    const code = (payload.roomCode || currentRoomCode || 'MARA').toUpperCase();
    const game = roomManager.getRoom(code);
    if (!game || game.phase !== 'question') return;

    clearRoomTimers(code);
    const chosen = game.selectedOption !== null ? game.selectedOption : null;
    const res = game.resolveQuestion(chosen);
    if (res.success) {
      game.ensureActiveTeamConnected();
      res.resolution.nextTeam = game.getActiveTeam().id;
      res.resolution.nextTeamName = game.getActiveTeam().name;

      io.to(`room_${code}`).emit('question:resolved', res.resolution);
      io.to(`room_${code}`).emit('question:result', res.resolution);
      broadcastState(code, game);

      if (game.phase === 'game_over' && game.winner) {
        io.to(`room_${code}`).emit('game:victory', { winner: game.winner });
      } else {
        const nextTimer = setTimeout(() => {
          const g = roomManager.getRoom(code);
          if (g && g.phase === 'resolved') {
            g.startNextTurn();
            broadcastState(code, g);
            io.to(`room_${code}`).emit('turn:started', {
              activeTeam: g.getActiveTeam().id,
              activeTeamName: g.getActiveTeam().name
            });
          }
        }, 14000);
        setRoomTimer(code, 'nextTurnTimer', nextTimer);
      }
    }
  }

  socket.on('host:resolve_timeout', handleTimeout);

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
