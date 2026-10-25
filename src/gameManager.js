/**
 * gameManager.js - Lógica del Videojuego Maratón Clásico para Equipos de 5
 */

const fs = require('fs');
const path = require('path');

const CATEGORIES = {
  geografia: { name: 'Geografía', color: '#2b6cb0', icon: '🌍' },
  historia: { name: 'Historia', color: '#b7791f', icon: '📜' },
  arte: { name: 'Arte y Literatura', color: '#c53030', icon: '🎨' },
  ciencia: { name: 'Ciencias y Técnica', color: '#276749', icon: '🔬' },
  deportes: { name: 'Deportes y Entretenimiento', color: '#dd6b20', icon: '⚽' },
  cultura: { name: 'Cultura General y Retos', color: '#6b46c1', icon: '🎭' }
};

const DEFAULT_TEAMS = [
  { id: 'rojo', name: 'Los Halcones', color: '#e53e3e', icon: '🦅' },
  { id: 'azul', name: 'Los Titanes', color: '#3182ce', icon: '⚡' },
  { id: 'verde', name: 'Los Jaguares', color: '#38a169', icon: '🐆' },
  { id: 'amarillo', name: 'Los Rayos', color: '#d69e2e', icon: '☀️' }
];

class MaratonGame {
  constructor(roomCode, options = {}, questionBank = []) {
    this.roomCode = (roomCode || 'MARA').toUpperCase();
    this.targetKm = options.targetKm || 42;
    this.timePerQuestion = options.timePerQuestion || 30;
    this.difficulty = options.difficulty || 'normal'; // normal o hard
    this.questionBank = Array.isArray(questionBank) && questionBank.length > 0
      ? [...questionBank]
      : this.loadDefaultQuestions();
    
    this.usedQuestionIds = new Set();
    this.phase = 'lobby'; // lobby, question, resolved, game_over
    this.turnNumber = 0;
    this.activeTeamIndex = 0;
    
    // Ignorancia
    this.ignorancia = {
      name: 'La Ignorancia',
      km: 0,
      icon: '💀'
    };
    
    // Equipos
    const teamConfigs = options.teams && options.teams.length >= 2 ? options.teams : DEFAULT_TEAMS;
    this.teams = teamConfigs.map(t => ({
      id: t.id,
      name: t.name,
      color: t.color,
      icon: t.icon,
      km: 0,
      members: [], // { id, name, socketId, isCaptain }
      captainRotationIndex: 0,
      powerups: {
        freno: 1,     // -2 km a la Ignorancia
        doble: 1,     // x2 km en acierto o fallo
        descarte: 1,  // 50/50 descarta 2 erróneas
        cambio: 1     // Cambia pregunta
      }
    }));
    
    // Turno activo
    this.currentQuestion = null;
    this.currentDice = null;
    this.currentVotes = {}; // { [playerId]: optionIndex }
    this.currentDiscarded = []; // opciones eliminadas por 50/50
    this.doublePointsActive = false;
    this.confirmedAnswer = null; // { optionIndex, confirmedBy, confirmedAt }
    this.resolution = null; // { isCorrect, kmGained, teamId, winner }
    this.winner = null;
    this.checkpointsTriggered = new Set();
  }

  loadDefaultQuestions() {
    try {
      const qPath = path.join(__dirname, 'questions.json');
      if (fs.existsSync(qPath)) {
        return JSON.parse(fs.readFileSync(qPath, 'utf8'));
      }
    } catch (e) {
      console.error('Error cargando questions.json:', e);
    }
    return [];
  }

  // --- GESTIÓN DE JUGADORES Y EQUIPOS ---

  addPlayer({ socketId, playerName, teamId }) {
    const cleanName = (playerName || 'Jugador').trim().substring(0, 20);
    const team = this.teams.find(t => t.id === teamId);
    if (!team) {
      return { error: 'Equipo no válido' };
    }

    // Máximo 5 integrantes por equipo
    if (team.members.length >= 5) {
      return { error: 'El equipo ya tiene 5 integrantes (cupo lleno)' };
    }

    // Evitar duplicados por socketId
    this.removePlayerBySocketId(socketId);

    const isFirstMember = team.members.length === 0;
    const player = {
      id: `p_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      socketId,
      name: cleanName,
      teamId: team.id,
      joinedAt: Date.now()
    };

    team.members.push(player);
    return { success: true, player, team };
  }

  removePlayerBySocketId(socketId) {
    for (const team of this.teams) {
      const idx = team.members.findIndex(m => m.socketId === socketId);
      if (idx !== -1) {
        const removed = team.members.splice(idx, 1)[0];
        return { team, player: removed };
      }
    }
    return null;
  }

  getPlayerBySocketId(socketId) {
    for (const team of this.teams) {
      const member = team.members.find(m => m.socketId === socketId);
      if (member) return { player: member, team };
    }
    return null;
  }

  getActiveTeam() {
    return this.teams[this.activeTeamIndex];
  }

  getActiveCaptain(team) {
    if (!team || team.members.length === 0) return null;
    const idx = team.captainRotationIndex % team.members.length;
    return team.members[idx];
  }

  // --- FLUJO DEL JUEGO ---

  startGame() {
    if (this.phase !== 'lobby') {
      return { error: 'El juego ya ha comenzado' };
    }
    this.phase = 'turn_start';
    this.turnNumber = 1;
    this.activeTeamIndex = 0;
    return { success: true, state: this.getPublicState() };
  }

  rollDice() {
    // El dado de Maratón clásico:
    // Determina los KM en juego (1 a 3) y la categoría (1 a 6)
    const diceKm = Math.floor(Math.random() * 3) + 1; // 1, 2 o 3 KM
    const catKeys = Object.keys(CATEGORIES);
    const catIndex = Math.floor(Math.random() * catKeys.length);
    const categoryKey = catKeys[catIndex];

    this.currentDice = {
      km: diceKm,
      categoryKey,
      category: CATEGORIES[categoryKey],
      rolledAt: Date.now()
    };

    return this.currentDice;
  }

  nextQuestion(forcedCategory = null) {
    const dice = this.currentDice || this.rollDice();
    const categoryKey = forcedCategory || dice.categoryKey;

    // Buscar pregunta de la categoría que no se haya usado
    let candidates = this.questionBank.filter(
      q => q.category === categoryKey && !this.usedQuestionIds.has(q.id)
    );

    // Si se agotaron de esa categoría, buscar en todas no usadas
    if (candidates.length === 0) {
      candidates = this.questionBank.filter(q => !this.usedQuestionIds.has(q.id));
    }

    // Si aún así no hay, reiniciar usadas
    if (candidates.length === 0) {
      this.usedQuestionIds.clear();
      candidates = this.questionBank;
    }

    const selected = candidates[Math.floor(Math.random() * candidates.length)];
    this.usedQuestionIds.add(selected.id);

    this.currentQuestion = {
      id: selected.id,
      category: selected.category,
      categoryInfo: CATEGORIES[selected.category] || CATEGORIES.cultura,
      question: selected.question,
      options: selected.options,
      correct: selected.correct,
      explanation: selected.explanation,
      kmStake: selected.km || (dice ? dice.km : 2)
    };

    // Reiniciar estado de la deliberación
    this.currentVotes = {};
    this.currentDiscarded = [];
    this.doublePointsActive = false;
    this.confirmedAnswer = null;
    this.resolution = null;
    this.phase = 'question';

    return this.getPublicQuestion();
  }

  getPublicQuestion() {
    if (!this.currentQuestion) return null;
    return {
      id: this.currentQuestion.id,
      category: this.currentQuestion.category,
      categoryInfo: this.currentQuestion.categoryInfo,
      question: this.currentQuestion.question,
      options: this.currentQuestion.options,
      kmStake: this.doublePointsActive
        ? this.currentQuestion.kmStake * 2
        : this.currentQuestion.kmStake,
      discarded: [...this.currentDiscarded],
      activeTeam: this.getActiveTeam().id,
      activeVocero: this.getActiveCaptain(this.getActiveTeam()),
      timeLimit: this.timePerQuestion
    };
  }

  // --- VOTO Y DELIBERACIÓN DE EQUIPO ---

  castVote(socketId, optionIndex) {
    if (this.phase !== 'question' || this.confirmedAnswer) {
      return { error: 'No es momento de votar' };
    }
    const found = this.getPlayerBySocketId(socketId);
    if (!found) return { error: 'Jugador no encontrado' };

    const { player, team } = found;
    if (team.id !== this.getActiveTeam().id) {
      return { error: 'No es el turno de tu equipo' };
    }

    if (optionIndex < 0 || optionIndex > 3 || this.currentDiscarded.includes(optionIndex)) {
      return { error: 'Opción no válida o descartada' };
    }

    this.currentVotes[player.id] = {
      playerId: player.id,
      playerName: player.name,
      optionIndex,
      votedAt: Date.now()
    };

    // Verificar si hay consenso de equipo (3 de 5 o mayoría)
    const votesByOption = {};
    Object.values(this.currentVotes).forEach(v => {
      votesByOption[v.optionIndex] = (votesByOption[v.optionIndex] || 0) + 1;
    });

    const teamSize = Math.max(team.members.length, 1);
    const threshold = Math.ceil(teamSize / 2);
    let consensusOption = null;
    for (const [opt, count] of Object.entries(votesByOption)) {
      if (count >= threshold) {
        consensusOption = parseInt(opt, 10);
        break;
      }
    }

    return {
      success: true,
      votes: this.getTeamVotes(team.id),
      consensusOption
    };
  }

  getTeamVotes(teamId) {
    const team = this.teams.find(t => t.id === teamId);
    if (!team) return [];
    return Object.values(this.currentVotes).filter(v =>
      team.members.some(m => m.id === v.playerId)
    );
  }

  confirmAnswer(socketId, optionIndex) {
    if (this.phase !== 'question') {
      return { error: 'La pregunta no está activa' };
    }
    const found = this.getPlayerBySocketId(socketId);
    if (!found) return { error: 'Jugador no encontrado' };

    const { player, team } = found;
    if (team.id !== this.getActiveTeam().id) {
      return { error: 'No es el turno de tu equipo' };
    }

    this.confirmedAnswer = {
      optionIndex,
      confirmedBy: player.name,
      confirmedAt: Date.now()
    };

    return this.resolveQuestion(optionIndex);
  }

  // --- COMODINES DE EQUIPO ---

  usePowerup(socketId, powerupType) {
    if (this.phase !== 'question') {
      return { error: 'Los comodines sólo pueden usarse durante una pregunta' };
    }
    const found = this.getPlayerBySocketId(socketId);
    if (!found) return { error: 'Jugador no encontrado' };

    const { player, team } = found;
    if (team.id !== this.getActiveTeam().id) {
      return { error: 'No es el turno de tu equipo' };
    }

    if (!team.powerups[powerupType] || team.powerups[powerupType] <= 0) {
      return { error: `Tu equipo ya agotó el comodín ${powerupType}` };
    }

    let result = {};
    if (powerupType === 'freno') {
      // Retroceder 2 km a la Ignorancia (mínimo 0)
      const prevKm = this.ignorancia.km;
      this.ignorancia.km = Math.max(0, this.ignorancia.km - 2);
      team.powerups.freno--;
      result = {
        type: 'freno',
        message: `¡${player.name} usó Freno a la Ignorancia! La Ignorancia retrocede de Km ${prevKm} a Km ${this.ignorancia.km}.`,
        ignoranciaKm: this.ignorancia.km
      };
    } else if (powerupType === 'doble') {
      if (this.doublePointsActive) {
        return { error: 'Zancada doble ya está activa' };
      }
      this.doublePointsActive = true;
      team.powerups.doble--;
      result = {
        type: 'doble',
        message: `¡${player.name} activó Zancada Doble! Los kilómetros en disputa se duplican a ${this.currentQuestion.kmStake * 2} KM.`,
        kmStake: this.currentQuestion.kmStake * 2
      };
    } else if (powerupType === 'descarte') {
      if (this.currentDiscarded.length > 0) {
        return { error: 'El descarte 50/50 ya fue utilizado en esta pregunta' };
      }
      // Eliminar 2 opciones erróneas
      const correctIdx = this.currentQuestion.correct;
      const wrongIndices = [0, 1, 2, 3].filter(i => i !== correctIdx);
      // Mezclar y tomar 2
      wrongIndices.sort(() => Math.random() - 0.5);
      this.currentDiscarded = wrongIndices.slice(0, 2);
      team.powerups.descarte--;
      result = {
        type: 'descarte',
        message: `¡${player.name} usó Descarte 50/50! Se eliminaron dos opciones incorrectas.`,
        discarded: this.currentDiscarded
      };
    } else if (powerupType === 'cambio') {
      team.powerups.cambio--;
      this.nextQuestion();
      result = {
        type: 'cambio',
        message: `¡${player.name} usó Relevo de Pregunta! Se cambió la pregunta de la ronda.`,
        newQuestion: this.getPublicQuestion()
      };
    } else {
      return { error: 'Tipo de comodín desconocido' };
    }

    return { success: true, ...result, teamPowerups: team.powerups };
  }

  // --- RESOLUCIÓN Y VERIFICACIÓN DE VICTORIA ---

  resolveQuestion(chosenOptionIndex = null) {
    if (this.phase !== 'question') {
      return { error: 'No hay pregunta por resolver' };
    }
    const team = this.getActiveTeam();
    const correctIdx = this.currentQuestion.correct;
    const isCorrect = chosenOptionIndex === correctIdx;
    const baseKm = this.currentQuestion.kmStake;
    const finalKm = this.doublePointsActive ? baseKm * 2 : baseKm;

    let ignoranceAdvance = 0;
    if (isCorrect) {
      team.km = Math.min(this.targetKm, team.km + finalKm);
    } else {
      // Si fallan, la Ignorancia avanza
      const baseIgnorance = this.difficulty === 'hard' ? 2 : 1;
      ignoranceAdvance = this.doublePointsActive ? baseIgnorance * 2 : baseIgnorance;
      this.ignorancia.km = Math.min(this.targetKm, this.ignorancia.km + ignoranceAdvance);
    }

    // Rotar capitán del equipo activo para su siguiente turno
    team.captainRotationIndex++;

    // Verificar ganador
    if (team.km >= this.targetKm) {
      this.winner = { type: 'team', teamId: team.id, teamName: team.name, members: team.members };
      this.phase = 'game_over';
    } else if (this.ignorancia.km >= this.targetKm) {
      this.winner = { type: 'ignorancia', name: 'La Ignorancia' };
      this.phase = 'game_over';
    } else {
      this.phase = 'resolved';
      // Avanzar al siguiente equipo
      this.activeTeamIndex = (this.activeTeamIndex + 1) % this.teams.length;
      this.turnNumber++;
      this.currentDice = null;
    }

    this.resolution = {
      isCorrect,
      chosenOption: chosenOptionIndex,
      correctOption: correctIdx,
      explanation: this.currentQuestion.explanation,
      teamId: team.id,
      teamName: team.name,
      teamKm: team.km,
      kmGained: isCorrect ? finalKm : 0,
      ignoranciaKm: this.ignorancia.km,
      ignoranceAdvance,
      winner: this.winner,
      nextTeam: this.getActiveTeam().id,
      nextVocero: this.getActiveCaptain(this.getActiveTeam())
    };

    return { success: true, resolution: this.resolution };
  }

  // --- MODO MESA / CONTROL MANUAL ---

  adjustKm(targetId, delta) {
    let targetName = '';
    let newKm = 0;
    if (targetId === 'ignorancia') {
      this.ignorancia.km = Math.max(0, Math.min(this.targetKm, this.ignorancia.km + delta));
      targetName = 'La Ignorancia';
      newKm = this.ignorancia.km;
    } else {
      const team = this.teams.find(t => t.id === targetId);
      if (!team) return { error: 'Equipo no encontrado' };
      team.km = Math.max(0, Math.min(this.targetKm, team.km + delta));
      targetName = team.name;
      newKm = team.km;
    }

    // Verificar victoria si se alcanzó el target
    if (newKm >= this.targetKm) {
      if (targetId === 'ignorancia') {
        this.winner = { type: 'ignorancia', name: 'La Ignorancia' };
      } else {
        const team = this.teams.find(t => t.id === targetId);
        this.winner = { type: 'team', teamId: team.id, teamName: team.name, members: team.members };
      }
      this.phase = 'game_over';
    }

    return { success: true, targetId, targetName, newKm, winner: this.winner };
  }

  // --- ESTADO PÚBLICO COMPLETO ---

  getPublicState() {
    return {
      roomCode: this.roomCode,
      phase: this.phase,
      turnNumber: this.turnNumber,
      targetKm: this.targetKm,
      timePerQuestion: this.timePerQuestion,
      difficulty: this.difficulty,
      ignorancia: { ...this.ignorancia },
      teams: this.teams.map(t => ({
        id: t.id,
        name: t.name,
        color: t.color,
        icon: t.icon,
        km: t.km,
        membersCount: t.members.length,
        members: t.members.map(m => ({ id: m.id, name: m.name })),
        activeVocero: this.getActiveCaptain(t),
        powerups: { ...t.powerups }
      })),
      activeTeam: this.getActiveTeam().id,
      activeTeamName: this.getActiveTeam().name,
      activeVocero: this.getActiveCaptain(this.getActiveTeam()),
      dice: this.currentDice,
      question: this.phase === 'question' ? this.getPublicQuestion() : null,
      resolution: this.resolution,
      winner: this.winner
    };
  }
}

// Gestor de Salas activas en memoria
class RoomManager {
  constructor(defaultQuestions = []) {
    this.rooms = new Map();
    this.defaultQuestions = defaultQuestions;
  }

  createRoom(roomCode = null, options = {}) {
    const code = (roomCode || this.generateRoomCode()).toUpperCase();
    const game = new MaratonGame(code, options, this.defaultQuestions);
    this.rooms.set(code, game);
    return game;
  }

  getRoom(roomCode) {
    if (!roomCode) return null;
    return this.rooms.get(roomCode.toUpperCase()) || null;
  }

  deleteRoom(roomCode) {
    return this.rooms.delete(roomCode.toUpperCase());
  }

  generateRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return this.rooms.has(code) ? this.generateRoomCode() : code;
  }
}

module.exports = {
  MaratonGame,
  RoomManager,
  CATEGORIES,
  DEFAULT_TEAMS
};
