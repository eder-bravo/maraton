/**
 * gameManager.js - Motor de Juego de Maratón Clásico por Equipos
 */

const fs = require('fs');
const path = require('path');

const CATEGORIES = {
  ciberseguridad: { name: 'Ciberseguridad', color: '#1d5fa7', code: 'CIB', icon: 'CIB' },
  redes: { name: 'Redes', color: '#1f7343', code: 'RED', icon: 'RED' },
  electronica: { name: 'Electrónica', color: '#b86b14', code: 'ELE', icon: 'ELE' },
  estructura_datos: { name: 'Estructura de datos', color: '#5c3799', code: 'EDD', icon: 'EDD' },
  fundamentos_programacion: { name: 'Fundamentos de programación', color: '#c95118', code: 'FPR', icon: 'FPR' },
  poo: { name: 'Programación orientada a objetos', color: '#b82929', code: 'POO', icon: 'POO' }
};

const TEAM_PALETTES = [
  { id: 'rojo', defaultName: 'Equipo Rojo', shortName: 'Rojo', color: '#d93829', token: '1', code: 'E1' },
  { id: 'azul', defaultName: 'Equipo Azul', shortName: 'Azul', color: '#1d63b8', token: '2', code: 'E2' },
  { id: 'verde', defaultName: 'Equipo Verde', shortName: 'Verde', color: '#1b8a4b', token: '3', code: 'E3' },
  { id: 'amarillo', defaultName: 'Equipo Amarillo', shortName: 'Amarillo', color: '#d97706', token: '4', code: 'E4' },
  { id: 'morado', defaultName: 'Equipo Morado', shortName: 'Morado', color: '#7c3aed', token: '5', code: 'E5' },
  { id: 'naranja', defaultName: 'Equipo Naranja', shortName: 'Naranja', color: '#ea580c', token: '6', code: 'E6' },
  { id: 'cian', defaultName: 'Equipo Cian', shortName: 'Cian', color: '#0891b2', token: '7', code: 'E7' },
  { id: 'rosa', defaultName: 'Equipo Rosa', shortName: 'Rosa', color: '#db2777', token: '8', code: 'E8' },
  { id: 'lima', defaultName: 'Equipo Lima', shortName: 'Lima', color: '#65a30d', token: '9', code: 'E9' },
  { id: 'indigo', defaultName: 'Equipo Índigo', shortName: 'Índigo', color: '#4338ca', token: '10', code: 'E10' },
  { id: 'esmeralda', defaultName: 'Equipo Esmeralda', shortName: 'Esmeralda', color: '#059669', token: '11', code: 'E11' },
  { id: 'terracota', defaultName: 'Equipo Terracota', shortName: 'Terracota', color: '#c2410c', token: '12', code: 'E12' },
  { id: 'fucsia', defaultName: 'Equipo Fucsia', shortName: 'Fucsia', color: '#86198f', token: '13', code: 'E13' },
  { id: 'bronce', defaultName: 'Equipo Bronce', shortName: 'Bronce', color: '#a16207', token: '14', code: 'E14' },
  { id: 'grafito', defaultName: 'Equipo Grafito', shortName: 'Grafito', color: '#334155', token: '15', code: 'E15' }
];

const DEFAULT_TEAMS = TEAM_PALETTES.slice(0, 4);

class MaratonGame {
  constructor(roomCode, options = {}, questionBank = []) {
    this.roomCode = (roomCode || 'MARA').toUpperCase();
    this.targetKm = options.targetKm || 42;
    this.timePerQuestion = options.timePerQuestion || 15; // 15 segundos simultáneos para todos
    this.difficulty = options.difficulty || 'normal';
    this.questionBank = Array.isArray(questionBank) && questionBank.length > 0
      ? [...questionBank]
      : this.loadDefaultQuestions();

    this.usedQuestionIds = new Set();
    this.phase = 'lobby'; // lobby | turn_start | dice_rolling | question | resolved | game_over
    this.turnNumber = 0;
    this.activeTeamIndex = 0;

    // Equipos iniciales por defecto (si se pasan en options) o inicio dinámico vacío

    // Equipos dinámicos y flexibles (crecen conforme ingresan)
    if (Array.isArray(options.teams) && options.teams.length >= 1) {
      this.teams = options.teams.map((t, index) => ({
        id: t.id || `team_${index + 1}`,
        name: t.name || `Equipo ${index + 1}`,
        shortName: t.shortName || (t.name || `Equipo ${index + 1}`).split('—')[0].trim(),
        color: t.color || TEAM_PALETTES[index % TEAM_PALETTES.length].color,
        avatar: t.avatar || 'rayo',
        icon: t.avatar || t.icon || String(index + 1),
        token: t.token || t.icon || String(index + 1),
        code: t.code || `E${index + 1}`,
        km: 0,
        totalTimeMs: 0,
        totalQuestionsAnswered: 0,
        lastResponseTimeMs: 0,
        connected: Boolean(t.connected),
        controllerSocketId: t.controllerSocketId || null,
        members: t.members || [],
        captainRotationIndex: 0
      }));
    } else {
      this.teams = [];
    }

    // Estado de la ronda activa
    this.currentQuestion = null;
    this.currentDice = null;
    this.selectedOption = null;
    this.currentVotes = {}; // { [teamId]: optionIndex }
    this.voteOrder = []; // [{ teamId, teamName, optionIndex, timestamp }]
    this.confirmedAnswer = null;
    this.resolution = null;
    this.winner = null;
    this.questionOpenedAt = 0;
    this.questionDurationMs = 0;
    this.questionEndsAt = 0;
    this.questionToken = null;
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

  // --- CONEXIÓN DE EQUIPOS Y JUGADORES ---

  getAvailableSlots() {
    const slots = TEAM_PALETTES.map(p => {
      const takenTeam = this.teams.find(t => t.id === p.id);
      return {
        id: p.id,
        token: p.token,
        color: p.color,
        defaultName: p.defaultName,
        isTaken: Boolean(takenTeam && (takenTeam.connected || takenTeam.members.length > 0)),
        teamName: takenTeam ? takenTeam.name : null
      };
    });

    if (this.teams.length >= TEAM_PALETTES.length) {
      for (let i = TEAM_PALETTES.length; i < this.teams.length; i++) {
        const t = this.teams[i];
        slots.push({
          id: t.id,
          token: t.token,
          color: t.color,
          defaultName: t.name,
          isTaken: Boolean(t.connected || t.members.length > 0),
          teamName: t.name
        });
      }
      const nextNum = Math.max(slots.length + 1, this.teams.length + 1);
      const hue = Math.round((nextNum * 137.5) % 360);
      slots.push({
        id: `equipo_${nextNum}`,
        token: String(nextNum),
        color: `hsl(${hue}, 70%, 42%)`,
        defaultName: `Equipo ${nextNum}`,
        isTaken: false,
        teamName: null
      });
    }

    return slots;
  }

  getOrCreateTeamSlot(requestedId, customName = null, customAvatar = null, customColor = null) {
    let cleanId = requestedId ? String(requestedId).trim().toLowerCase() : null;

    if (cleanId) {
      if (cleanId.startsWith('t') && !isNaN(cleanId.slice(1))) {
        const num = parseInt(cleanId.slice(1), 10);
        if (num >= 1 && num <= TEAM_PALETTES.length) {
          cleanId = TEAM_PALETTES[num - 1].id;
        }
      } else if (!isNaN(cleanId)) {
        const num = parseInt(cleanId, 10);
        if (num >= 1 && num <= TEAM_PALETTES.length) {
          cleanId = TEAM_PALETTES[num - 1].id;
        }
      }
    }

    // Buscar si ya existe en this.teams
    let team = cleanId ? this.teams.find(t => t.id === cleanId) : null;
    if (team) {
      if (customAvatar) {
        team.avatar = customAvatar;
        team.icon = customAvatar;
      }
      if (customColor) team.color = customColor;
      if (customName && customName.trim().length > 0) {
        team.name = customName.trim().substring(0, 28);
        team.shortName = team.name;
      }
      return team;
    }

    // Buscar en la paleta de slots o generar uno dinámico
    let palette = cleanId ? TEAM_PALETTES.find(p => p.id === cleanId) : null;
    if (!palette && !customColor) {
      palette = TEAM_PALETTES.find(p => !this.teams.some(t => t.id === p.id));
    }

    const nextNum = this.teams.length + 1;
    const assignedId = cleanId || `equipo_${Date.now()}_${nextNum}`;
    const assignedName = (customName && customName.trim().length > 0)
      ? customName.trim().substring(0, 28)
      : (palette ? palette.defaultName : `Equipo ${nextNum}`);
    const assignedColor = customColor || (palette ? palette.color : `hsl(${Math.round((nextNum * 137.5) % 360)}, 70%, 42%)`);
    const assignedAvatar = customAvatar || 'rayo';

    team = {
      id: assignedId,
      name: assignedName,
      shortName: assignedName,
      color: assignedColor,
      avatar: assignedAvatar,
      icon: assignedAvatar,
      token: String(nextNum),
      code: `E${nextNum}`,
      km: 0,
      totalTimeMs: 0,
      totalQuestionsAnswered: 0,
      lastResponseTimeMs: 0,
      connected: false,
      controllerSocketId: null,
      members: [],
      captainRotationIndex: 0
    };

    this.teams.push(team);
    return team;
  }

  connectTeam({ socketId, teamId, customName, avatar, color }) {
    // Limpiar si este socket estaba controlando otro equipo
    this.removePlayerBySocketId(socketId);

    // Obtener o crear el slot para el equipo con avatar y color personalizables
    const team = this.getOrCreateTeamSlot(teamId, customName, avatar, color);
    if (!team) {
      return { error: 'No fue posible registrar el equipo.' };
    }

    // Si el equipo ya fue apartado por otro celular activo
    if (team.connected && team.controllerSocketId && team.controllerSocketId !== socketId) {
      return { error: `El ${team.name} ya fue apartado por otro celular.` };
    }

    if (customName && customName.trim().length > 0) {
      team.name = customName.trim().substring(0, 28);
      team.shortName = team.name;
    }
    if (avatar) {
      team.avatar = avatar;
      team.icon = avatar;
    }
    if (color) {
      team.color = color;
    }

    team.connected = true;
    team.controllerSocketId = socketId;

    const player = {
      id: `ctrl_${team.id}_${Date.now()}`,
      socketId,
      name: team.name,
      teamId: team.id,
      avatar: team.avatar,
      color: team.color,
      joinedAt: Date.now()
    };

    // En modo 1 celular por equipo, asignamos el controlador principal
    team.members = [player];

    // En fase turn_start, asegurarse de que el turno actual apunte a un equipo conectado
    if (this.phase === 'turn_start') {
      this.ensureActiveTeamConnected();
    }

    return { success: true, player, team, teamsCount: this.teams.length };
  }

  addPlayer({ socketId, playerName, teamId }) {
    const cleanName = (playerName || 'Equipo').trim().substring(0, 24);
    const team = this.getOrCreateTeamSlot(teamId, cleanName);
    if (!team) {
      return { error: 'Equipo no válido o cupo lleno' };
    }

    if (team.members.length >= 5) {
      return { error: 'El equipo ya tiene 5 integrantes (cupo lleno)' };
    }

    this.removePlayerBySocketId(socketId);

    const player = {
      id: `p_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      socketId,
      name: cleanName,
      teamId: team.id,
      joinedAt: Date.now()
    };

    team.members.push(player);
    team.connected = true;
    team.controllerSocketId = socketId;

    return { success: true, player, team };
  }

  removePlayerBySocketId(socketId) {
    for (const team of this.teams) {
      const idx = team.members.findIndex(m => m.socketId === socketId);
      if (idx !== -1) {
        const removed = team.members.splice(idx, 1)[0];
        if (team.members.length === 0) {
          team.connected = false;
          team.controllerSocketId = null;
        }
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
    return this.teams[this.activeTeamIndex] || this.teams[0] || null;
  }

  getActiveCaptain(team) {
    if (!team || team.members.length === 0) return null;
    const idx = team.captainRotationIndex % team.members.length;
    return team.members[idx];
  }

  ensureActiveTeamConnected() {
    const anyConnected = this.teams.some(t => t.members.length > 0 || t.connected);
    if (!anyConnected) return;

    const current = this.teams[this.activeTeamIndex];
    if (current && (current.members.length > 0 || current.connected)) {
      return;
    }

    for (let offset = 1; offset <= this.teams.length; offset++) {
      const candidateIdx = (this.activeTeamIndex + offset) % this.teams.length;
      const candidate = this.teams[candidateIdx];
      if (candidate.members.length > 0 || candidate.connected) {
        this.activeTeamIndex = candidateIdx;
        return;
      }
    }
  }

  // --- FLUJO DEL JUEGO ---

  startGame() {
    if (this.phase !== 'lobby') {
      return { error: 'El juego ya ha comenzado' };
    }
    const connectedTeams = this.teams.filter(t => t.connected || t.members.length > 0);
    if (connectedTeams.length === 0) {
      return { error: 'No hay equipos conectados. Conecta al menos 1 equipo desde su celular para comenzar.' };
    }
    this.phase = 'turn_start';
    this.turnNumber = 1;
    this.activeTeamIndex = 0;
    this.ensureActiveTeamConnected();
    return { success: true, state: this.getPublicState() };
  }

  resetGame(targetKm = null) {
    if (targetKm) this.targetKm = parseInt(targetKm, 10) || 42;
    this.usedQuestionIds.clear();
    this.turnNumber = 1;
    this.activeTeamIndex = 0;
    this.teams.forEach(t => {
      t.km = 0;
      t.totalTimeMs = 0;
      t.totalQuestionsAnswered = 0;
      t.lastResponseTimeMs = 0;
    });
    this.currentQuestion = null;
    this.currentDice = null;
    this.selectedOption = null;
    this.currentVotes = {};
    this.voteOrder = [];
    this.confirmedAnswer = null;
    this.resolution = null;
    this.winner = null;
    this.questionOpenedAt = 0;
    this.questionDurationMs = 0;
    this.questionEndsAt = 0;
    this.questionToken = null;
    this.phase = 'turn_start';
    this.ensureActiveTeamConnected();
    return { success: true, state: this.getPublicState() };
  }

  resetToLobby() {
    this.usedQuestionIds.clear();
    this.turnNumber = 0;
    this.activeTeamIndex = 0;
    this.teams = [];
    this.currentQuestion = null;
    this.currentDice = null;
    this.selectedOption = null;
    this.currentVotes = {};
    this.voteOrder = [];
    this.confirmedAnswer = null;
    this.resolution = null;
    this.winner = null;
    this.questionOpenedAt = 0;
    this.questionDurationMs = 0;
    this.questionEndsAt = 0;
    this.questionToken = null;
    this.phase = 'lobby';
    return { success: true, state: this.getPublicState() };
  }

  startNextTurn() {
    if (this.phase === 'game_over') return { error: 'La partida ha terminado' };
    this.phase = 'turn_start';
    this.currentDice = null;
    this.currentQuestion = null;
    this.selectedOption = null;
    this.currentVotes = {};
    this.voteOrder = [];
    this.confirmedAnswer = null;
    this.resolution = null;
    this.questionOpenedAt = 0;
    this.questionDurationMs = 0;
    this.questionEndsAt = 0;
    this.questionToken = null;
    this.ensureActiveTeamConnected();
    return { success: true, state: this.getPublicState() };
  }

  rollDice() {
    const catKeys = Object.keys(CATEGORIES);
    const pips = Math.floor(Math.random() * 6) + 1; // Cara 1 a 6 corresponde a las 6 materias de Maratón Clásico
    const categoryKey = catKeys[(pips - 1) % catKeys.length];
    const catObj = CATEGORIES[categoryKey];

    this.currentDice = {
      success: true,
      pips,
      dieRoll: pips,
      categoryKey,
      category: catObj,
      categoryName: catObj.name,
      categoryColor: catObj.color,
      stakeKm: 1,
      kmStake: 1,
      rolledAt: Date.now()
    };

    if (this.phase === 'lobby') {
      this.phase = 'turn_start';
      this.turnNumber = 1;
    }

    return this.currentDice;
  }

  nextQuestion(forcedCategory = null) {
    const dice = this.currentDice || this.rollDice();
    const categoryKey = forcedCategory || dice.categoryKey;

    let candidates = this.questionBank.filter(
      q => q.category === categoryKey && !this.usedQuestionIds.has(q.id)
    );

    if (candidates.length === 0) {
      candidates = this.questionBank.filter(q => !this.usedQuestionIds.has(q.id));
    }

    if (candidates.length === 0) {
      this.usedQuestionIds.clear();
      candidates = this.questionBank;
    }

    const selected = candidates[Math.floor(Math.random() * candidates.length)];
    this.usedQuestionIds.add(selected.id);

    const kmStake = 1; // Todas las preguntas valen estrictamente 1 km

    this.currentQuestion = {
      id: selected.id,
      category: selected.category,
      categoryInfo: CATEGORIES[selected.category] || CATEGORIES.ciberseguridad,
      question: selected.question,
      options: selected.options,
      correct: selected.correct,
      explanation: selected.explanation,
      kmStake
    };

    this.selectedOption = null;
    this.currentVotes = {};
    this.voteOrder = [];
    this.confirmedAnswer = null;
    this.resolution = null;
    this.phase = 'question';
    this.questionOpenedAt = Date.now();
    this.questionDurationMs = (this.timePerQuestion || 15) * 1000;
    this.questionEndsAt = this.questionOpenedAt + this.questionDurationMs;
    this.questionToken = `${selected.id}_${this.questionOpenedAt}_${Math.random().toString(36).substring(2, 7)}`;

    return this.getPublicQuestion();
  }

  getPublicQuestion() {
    if (!this.currentQuestion) return null;
    const now = Date.now();
    const durationMs = this.questionDurationMs || (this.timePerQuestion || 15) * 1000;
    const remainingMs = this.questionEndsAt ? Math.max(0, this.questionEndsAt - now) : durationMs;

    return {
      success: true,
      id: this.currentQuestion.id,
      questionToken: this.questionToken,
      category: this.currentQuestion.categoryInfo,
      categoryKey: this.currentQuestion.category,
      categoryInfo: this.currentQuestion.categoryInfo,
      prompt: this.currentQuestion.question,
      question: this.currentQuestion.question,
      options: this.currentQuestion.options,
      stakeKm: this.currentQuestion.kmStake,
      kmStake: this.currentQuestion.kmStake,
      selectedOption: this.selectedOption,
      selectedByTeamName: this.getActiveTeam().name,
      selectedByTeamColor: this.getActiveTeam().color,
      activeTeam: this.getActiveTeam().id,
      activeTeamName: this.getActiveTeam().name,
      activeTeamColor: this.getActiveTeam().color,
      activeTeamToken: this.getActiveTeam().token || '1',
      activeVocero: this.getActiveCaptain(this.getActiveTeam()),
      timeLimit: this.timePerQuestion,
      timeLimitSec: this.timePerQuestion,
      serverNow: now,
      questionOpenedAt: this.questionOpenedAt,
      questionEndsAt: this.questionEndsAt,
      questionDurationMs: durationMs,
      remainingMs
    };
  }

  // --- SELECCIÓN Y RESPUESTA DEL EQUIPO (SIMULTÁNEO Y COMPATIBILIDAD) ---

  getConnectedTeams() {
    return this.teams.filter(t => t.connected || (t.members && t.members.length > 0));
  }

  recordTeamAnswer(socketId, optionIndex) {
    if (this.phase !== 'question') {
      return { error: 'No hay pregunta activa en este momento' };
    }
    const found = this.getPlayerBySocketId(socketId);
    if (!found) {
      return { error: 'Equipo no reconocido en la sala' };
    }
    if (optionIndex < 0 || optionIndex > 3) {
      return { error: 'Opción no válida' };
    }

    const { team } = found;
    if (this.currentVotes[team.id] === undefined) {
      this.currentVotes[team.id] = optionIndex;
      const now = Date.now();
      const responseTimeMs = Math.max(0, now - (this.questionOpenedAt || now));
      if (!Array.isArray(this.voteOrder)) this.voteOrder = [];
      this.voteOrder.push({
        teamId: team.id,
        teamName: team.name,
        optionIndex,
        responseTimeMs,
        timestamp: now
      });
    }

    const connectedTeams = this.getConnectedTeams();
    const answeredCount = Object.keys(this.currentVotes).length;
    const totalCount = connectedTeams.length;
    const allDone = totalCount > 0 && answeredCount >= totalCount;

    return {
      success: true,
      teamId: team.id,
      teamName: team.name,
      teamAvatar: team.avatar || 'rayo',
      teamColor: team.color,
      optionIndex,
      answeredCount,
      totalCount,
      allDone
    };
  }

  haveAllConnectedTeamsAnswered() {
    const connectedTeams = this.getConnectedTeams();
    if (connectedTeams.length === 0) return false;
    return connectedTeams.every(t => this.currentVotes[t.id] !== undefined);
  }

  selectOption(socketId, optionIndex) {
    if (this.phase !== 'question' || this.confirmedAnswer) {
      return { error: 'No hay pregunta activa' };
    }
    const found = this.getPlayerBySocketId(socketId);
    if (!found) return { error: 'Equipo no reconocido' };
    if (optionIndex < 0 || optionIndex > 3) {
      return { error: 'Opción no válida' };
    }

    this.selectedOption = optionIndex;
    return this.recordTeamAnswer(socketId, optionIndex);
  }

  castVote(socketId, optionIndex) {
    return this.recordTeamAnswer(socketId, optionIndex);
  }

  confirmAnswer(socketId, optionIndex) {
    if (this.phase !== 'question') {
      return { error: 'La pregunta no está activa' };
    }
    const rec = this.recordTeamAnswer(socketId, optionIndex);
    if (rec.error) return rec;

    // Si todos los equipos conectados ya respondieron, resolvemos inmediatamente
    if (this.haveAllConnectedTeamsAnswered()) {
      return this.resolveSimultaneousQuestion();
    }
    return { success: true, pendingOthers: true, answeredCount: rec.answeredCount, totalCount: rec.totalCount };
  }

  // --- RESOLUCIÓN SIMULTÁNEA SEGÚN REGLAS DE MARATÓN CLÁSICO ---

  resolveSimultaneousQuestion() {
    if (this.phase !== 'question' || !this.currentQuestion) {
      return { error: 'No hay pregunta activa por resolver' };
    }

    const q = this.currentQuestion;
    const correctIdx = q.correct;
    const kmStake = 1; // Todas las preguntas valen estrictamente 1 km
    const connectedTeams = this.getConnectedTeams();

    const distribution = { 0: [], 1: [], 2: [], 3: [] };
    const resultsByTeam = {};
    const correctTeams = [];
    let correctCount = 0;
    let failCount = 0;

    connectedTeams.forEach(team => {
      const vote = this.currentVotes[team.id];
      const hasAnswered = vote !== undefined && vote !== null;
      const isCorrect = hasAnswered && vote === correctIdx;

      // Desempate por tiempo: calcular tiempo invertido en este problema
      if (typeof team.totalTimeMs !== 'number') team.totalTimeMs = 0;
      if (typeof team.totalQuestionsAnswered !== 'number') team.totalQuestionsAnswered = 0;

      const voteEntry = (this.voteOrder || []).find(v => v.teamId === team.id);
      const timeSpentMs = (voteEntry && typeof voteEntry.responseTimeMs === 'number')
        ? voteEntry.responseTimeMs
        : (this.timePerQuestion || 15) * 1000; // Penalización por no responder antes de los 15 segundos

      team.totalTimeMs += timeSpentMs;
      team.totalQuestionsAnswered++;
      team.lastResponseTimeMs = timeSpentMs;

      if (hasAnswered && distribution[vote]) {
        distribution[vote].push({
          id: team.id,
          name: team.name,
          avatar: team.avatar || 'rayo',
          color: team.color,
          responseTimeMs: timeSpentMs
        });
      }

      if (isCorrect) {
        team.km = Math.min(this.targetKm, team.km + kmStake);
        correctCount++;
        correctTeams.push({
          id: team.id,
          name: team.name,
          avatar: team.avatar || 'rayo',
          color: team.color,
          responseTimeMs: timeSpentMs,
          totalTimeMs: team.totalTimeMs
        });
        resultsByTeam[team.id] = {
          answered: true,
          optionIndex: vote,
          isCorrect: true,
          kmDelta: kmStake,
          currentKm: team.km,
          responseTimeMs: timeSpentMs,
          totalTimeMs: team.totalTimeMs
        };
      } else {
        failCount++;
        resultsByTeam[team.id] = {
          answered: hasAnswered,
          optionIndex: hasAnswered ? vote : -1,
          isCorrect: false,
          kmDelta: 0,
          currentKm: team.km,
          responseTimeMs: timeSpentMs,
          totalTimeMs: team.totalTimeMs
        };
      }
    });

    this.turnNumber++;
    this.currentDice = null;

    // Verificar victoria (primer equipo que alcance los 42 km con desempate por tiempo acumulado)
    const winningTeams = this.teams.filter(t => t.km >= this.targetKm);
    let isGameOver = false;
    let winner = null;

    if (winningTeams.length > 0) {
      winningTeams.sort((a, b) => {
        const kmDiff = b.km - a.km;
        if (kmDiff !== 0) return kmDiff;
        return (a.totalTimeMs || 0) - (b.totalTimeMs || 0);
      });
      this.phase = 'game_over';
      isGameOver = true;
      winner = {
        type: 'team',
        teamId: winningTeams[0].id,
        teamName: winningTeams[0].name,
        avatar: winningTeams[0].avatar || 'rayo',
        color: winningTeams[0].color,
        km: winningTeams[0].km,
        totalTimeMs: winningTeams[0].totalTimeMs || 0
      };
      this.winner = winner;
    } else {
      this.phase = 'resolved';
    }

    const activeTeam = this.getActiveTeam();
    const activeRes = activeTeam ? resultsByTeam[activeTeam.id] : null;
    const isCorrectActive = activeRes ? activeRes.isCorrect : (correctCount > 0);

    // Identificar el primer equipo en contestar correctamente
    let firstCorrectTeam = null;
    if (Array.isArray(this.voteOrder) && this.voteOrder.length > 0) {
      const firstHit = this.voteOrder.find(v => v.optionIndex === correctIdx);
      if (firstHit) {
        firstCorrectTeam = {
          id: firstHit.teamId,
          name: firstHit.teamName
        };
      }
    }

    const resolution = {
      isCorrect: isCorrectActive,
      correctOption: correctIdx,
      correctIndex: correctIdx,
      correctText: q.options[correctIdx],
      questionText: q.question,
      options: q.options,
      categoryInfo: q.categoryInfo,
      explanation: q.explanation || '',
      kmStake,
      kmGained: isCorrectActive ? kmStake : 0,
      distribution,
      resultsByTeam,
      correctTeams,
      correctCount,
      firstCorrectTeam,
      failCount,
      totalTeams: connectedTeams.length,
      isGameOver,
      winner
    };

    this.resolution = resolution;
    return { success: true, resolution };
  }

  resolveQuestion(chosenOptionIndex = null) {
    if (this.phase !== 'question') {
      return { error: 'No hay pregunta por resolver' };
    }
    const team = this.getActiveTeam();
    if (team && chosenOptionIndex !== null) {
      this.currentVotes[team.id] = chosenOptionIndex;
    }
    return this.resolveSimultaneousQuestion();
  }

  // --- MODO MESA / CONTROL MANUAL ---

  adjustKm(targetId, delta) {
    const team = this.teams.find(t => t.id === targetId);
    if (!team) return { error: 'Equipo no encontrado' };
    team.km = Math.max(0, Math.min(this.targetKm, team.km + delta));
    const targetName = team.name;
    const newKm = team.km;

    if (newKm >= this.targetKm) {
      this.winner = { type: 'team', teamId: team.id, teamName: team.name, members: team.members };
      this.phase = 'game_over';
    }

    return { success: true, targetId, targetName, newKm, winner: this.winner };
  }

  // --- ESTADO PÚBLICO COMPLETO ---

  getPublicState() {
    const activeTeamObj = this.getActiveTeam();
    const mappedTeams = this.teams.map(t => ({
      id: t.id,
      name: t.name,
      shortName: t.shortName || t.name.split('—')[0].trim(),
      color: t.color,
      avatar: t.avatar || 'rayo',
      icon: t.avatar || t.icon || 'rayo',
      token: t.token || t.icon,
      code: t.code,
      km: t.km,
      totalTimeMs: t.totalTimeMs || 0,
      totalTimeSec: Math.round(((t.totalTimeMs || 0) / 1000) * 10) / 10,
      totalQuestionsAnswered: t.totalQuestionsAnswered || 0,
      lastResponseTimeMs: t.lastResponseTimeMs || 0,
      connected: Boolean(t.connected || t.members.length > 0),
      hasAnswered: this.currentVotes[t.id] !== undefined,
      membersCount: t.members.length,
      members: t.members.map(m => ({ id: m.id, name: m.name })),
      activeVocero: this.getActiveCaptain(t)
    }));
    const activeMapped = mappedTeams[this.activeTeamIndex] || mappedTeams[0] || null;
    const pubQ = this.phase === 'question' ? this.getPublicQuestion() : null;

    return {
      roomCode: this.roomCode,
      serverNow: Date.now(),
      status: this.phase === 'game_over' ? 'finished' : (this.phase === 'lobby' ? 'lobby' : 'playing'),
      phase: this.phase,
      turnNumber: this.turnNumber,
      roundNumber: this.turnNumber,
      currentTeamIndex: this.activeTeamIndex,
      targetKm: this.targetKm,
      timePerQuestion: this.timePerQuestion,
      difficulty: this.difficulty,
      teams: mappedTeams,
      teamsCount: mappedTeams.length,
      answeredCount: Object.keys(this.currentVotes).length,
      totalTeams: this.getConnectedTeams().length,
      availableSlots: this.getAvailableSlots(),
      activeTeam: activeMapped,
      activeTeamId: activeTeamObj ? activeTeamObj.id : null,
      activeTeamName: activeTeamObj ? activeTeamObj.name : '',
      activeTeamColor: activeTeamObj ? activeTeamObj.color : '',
      activeVocero: activeTeamObj ? this.getActiveCaptain(activeTeamObj) : null,
      dice: this.currentDice,
      diceResult: this.currentDice,
      question: pubQ,
      currentQuestion: pubQ,
      selectedOption: this.selectedOption,
      resolution: this.resolution,
      winner: this.winner
    };
  }
}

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
  DEFAULT_TEAMS,
  TEAM_PALETTES
};
