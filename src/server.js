/**
 * server.js - Servidor HTTP y WebSockets para Videojuego Maratón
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

app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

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

  // El host se conecta a la sala (Pantalla Principal Proyector/TV)
  socket.on('host:join', ({ roomCode }) => {
    const code = (roomCode || 'MARA').toUpperCase();
    let game = roomManager.getRoom(code);
    if (!game) {
      game = roomManager.createRoom(code);
    }
    currentRoomCode = code;
    playerRole = 'host';
    socket.join(`room_${code}`);
    socket.join(`host_${code}`);

    socket.emit('state:update', game.getPublicState());
  });

  // Modo Mesa / Respaldo se conecta a la sala
  socket.on('table:join', ({ roomCode }) => {
    const code = (roomCode || 'MARA').toUpperCase();
    let game = roomManager.getRoom(code);
    if (!game) {
      game = roomManager.createRoom(code);
    }
    currentRoomCode = code;
    playerRole = 'table';
    socket.join(`room_${code}`);
    socket.join(`table_${code}`);

    socket.emit('state:update', game.getPublicState());
  });

  // Un jugador se une desde su celular
  socket.on('player:join', ({ roomCode, playerName, teamId }, callback) => {
    const code = (roomCode || '').toUpperCase();
    const game = roomManager.getRoom(code);
    if (!game) {
      if (typeof callback === 'function') callback({ error: 'La sala no existe' });
      return;
    }

    const result = game.addPlayer({ socketId: socket.id, playerName, teamId });
    if (result.error) {
      if (typeof callback === 'function') callback({ error: result.error });
      return;
    }

    currentRoomCode = code;
    playerRole = 'player';
    socket.join(`room_${code}`);
    socket.join(`team_${code}_${teamId}`);

    if (typeof callback === 'function') {
      callback({
        success: true,
        player: result.player,
        team: result.team,
        state: game.getPublicState()
      });
    }

    // Notificar al host y a la sala que un jugador entró
    io.to(`room_${code}`).emit('state:update', game.getPublicState());
  });

  // Host inicia la partida
  socket.on('host:start_game', () => {
    if (!currentRoomCode) return;
    const game = roomManager.getRoom(currentRoomCode);
    if (!game) return;

    const res = game.startGame();
    if (res.success) {
      io.to(`room_${currentRoomCode}`).emit('state:update', game.getPublicState());
      io.to(`room_${currentRoomCode}`).emit('game:started', { activeTeam: game.getActiveTeam() });
    }
  });

  // Host tira el dado
  socket.on('host:roll_dice', () => {
    if (!currentRoomCode) return;
    const game = roomManager.getRoom(currentRoomCode);
    if (!game) return;

    const dice = game.rollDice();
    io.to(`room_${currentRoomCode}`).emit('dice:rolled', dice);
    io.to(`room_${currentRoomCode}`).emit('state:update', game.getPublicState());
  });

  // Host lanza la siguiente pregunta
  socket.on('host:next_question', ({ category } = {}) => {
    if (!currentRoomCode) return;
    const game = roomManager.getRoom(currentRoomCode);
    if (!game) return;

    const q = game.nextQuestion(category);
    io.to(`room_${currentRoomCode}`).emit('question:new', q);
    io.to(`room_${currentRoomCode}`).emit('state:update', game.getPublicState());
  });

  // Un integrante del equipo emite o cambia su voto
  socket.on('player:vote', ({ optionIndex }) => {
    if (!currentRoomCode) return;
    const game = roomManager.getRoom(currentRoomCode);
    if (!game) return;

    const res = game.castVote(socket.id, optionIndex);
    if (res.success) {
      const found = game.getPlayerBySocketId(socket.id);
      if (found) {
        // Enviar votos en tiempo real a los compañeros de ese equipo
        io.to(`team_${currentRoomCode}_${found.team.id}`).emit('team:votes_updated', {
          votes: res.votes,
          consensusOption: res.consensusOption
        });
        // Notificar al host que el equipo está deliberando
        io.to(`host_${currentRoomCode}`).emit('team:deliberating', {
          teamId: found.team.id,
          votesCount: res.votes.length,
          consensusOption: res.consensusOption
        });
      }
    }
  });

  // El vocero / capitán confirma la respuesta final del equipo
  socket.on('player:confirm_answer', ({ optionIndex }) => {
    if (!currentRoomCode) return;
    const game = roomManager.getRoom(currentRoomCode);
    if (!game) return;

    const res = game.confirmAnswer(socket.id, optionIndex);
    if (res.success) {
      io.to(`room_${currentRoomCode}`).emit('question:resolved', res.resolution);
      io.to(`room_${currentRoomCode}`).emit('state:update', game.getPublicState());
    }
  });

  // Un integrante usa un comodín de equipo
  socket.on('player:use_powerup', ({ powerupType }, callback) => {
    if (!currentRoomCode) return;
    const game = roomManager.getRoom(currentRoomCode);
    if (!game) return;

    const res = game.usePowerup(socket.id, powerupType);
    if (typeof callback === 'function') callback(res);

    if (res.success) {
      io.to(`room_${currentRoomCode}`).emit('powerup:used', res);
      io.to(`room_${currentRoomCode}`).emit('state:update', game.getPublicState());
    }
  });

  // Host o temporizador resuelve la pregunta por tiempo agotado o forzado
  socket.on('host:resolve_timeout', () => {
    if (!currentRoomCode) return;
    const game = roomManager.getRoom(currentRoomCode);
    if (!game || game.phase !== 'question') return;

    // Resuelve como fallo por tiempo
    const res = game.resolveQuestion(null);
    if (res.success) {
      io.to(`room_${currentRoomCode}`).emit('question:resolved', res.resolution);
      io.to(`room_${currentRoomCode}`).emit('state:update', game.getPublicState());
    }
  });

  // Modo Mesa: Ajuste manual de kilometraje
  socket.on('table:adjust_km', ({ targetId, delta }) => {
    if (!currentRoomCode) return;
    const game = roomManager.getRoom(currentRoomCode);
    if (!game) return;

    const res = game.adjustKm(targetId, delta);
    if (res.success) {
      io.to(`room_${currentRoomCode}`).emit('km:adjusted', res);
      io.to(`room_${currentRoomCode}`).emit('state:update', game.getPublicState());
    }
  });

  // Desconexión de socket
  socket.on('disconnect', () => {
    if (currentRoomCode && playerRole === 'player') {
      const game = roomManager.getRoom(currentRoomCode);
      if (game) {
        const removed = game.removePlayerBySocketId(socket.id);
        if (removed) {
          io.to(`room_${currentRoomCode}`).emit('state:update', game.getPublicState());
        }
      }
    }
  });
});

server.listen(PORT, () => {
  console.log(`[Maratón] Servidor escuchando en http://0.0.0.0:${PORT}`);
});
