/**
 * host.js - Controlador de la Pantalla Principal del Tablero (Maratón Clásico)
 * - Modo simultáneo: Todos los equipos compiten en la pista respondiendo en 15 segundos.
 * - Soporte de Avatares vectoriales y Colores personalizados por equipo.
 * - Botón "¡Hacer girar el dado!" con efectos de sonido, locutora coqueta y ducking musical.
 * - Control de volumen de música en barra superior con bucle suave.
 * - Distribución en vivo de respuestas de cada equipo y avance al finalizar la ronda.
 */

document.addEventListener('DOMContentLoaded', () => {
  const socket = io();

  const urlParams = new URLSearchParams(window.location.search);
  const roomCode = (urlParams.get('room') || 'MARA').toUpperCase();

  let gameState = null;
  let timerInterval = null;
  let remainingSeconds = 15;
  let questionDeadlineMs = 0;
  let questionTotalMs = 15000;
  let activeQuestionToken = null;
  let activeQuestionEndsAt = 0;
  let lastTickSecond = null;
  let timeoutEmittedForToken = null;
  let serverOffsetMs = 0;
  let bestRttMs = Infinity;
  let hasClockOffset = false;
  let masterAudioEnabled = true;

  const AVATAR_KEYS = [
    'zorro', 'leon', 'panda', 'tigre', 'oso',
    'perro', 'gato', 'conejo', 'mono', 'unicornio',
    'dragon', 'aguila', 'robot', 'cohete', 'fuego',
    'corona', 'diamante', 'estrella', 'rayo', 'trofeo'
  ];

  const APPLE_GRADIENTS = {
    '#d93829': 'linear-gradient(135deg, #ff7b72 0%, #d93829 100%)',
    '#1d63b8': 'linear-gradient(135deg, #60a5fa 0%, #1d63b8 100%)',
    '#1b8a4b': 'linear-gradient(135deg, #4ade80 0%, #1b8a4b 100%)',
    '#d97706': 'linear-gradient(135deg, #fcd34d 0%, #d97706 100%)',
    '#7c3aed': 'linear-gradient(135deg, #c084fc 0%, #7c3aed 100%)',
    '#ea580c': 'linear-gradient(135deg, #fb923c 0%, #ea580c 100%)',
    '#0891b2': 'linear-gradient(135deg, #38bdf8 0%, #0891b2 100%)',
    '#db2777': 'linear-gradient(135deg, #f472b6 0%, #db2777 100%)',
    '#059669': 'linear-gradient(135deg, #34d399 0%, #059669 100%)',
    '#c2410c': 'linear-gradient(135deg, #fb923c 0%, #c2410c 100%)'
  };

  const APPLE_COLOR_STOPS = {
    '#d93829': { light: '#ff8a80', dark: '#d93829' },
    '#1d63b8': { light: '#82b1ff', dark: '#1d63b8' },
    '#1b8a4b': { light: '#69f0ae', dark: '#1b8a4b' },
    '#d97706': { light: '#ffe57f', dark: '#d97706' },
    '#7c3aed': { light: '#ea80fc', dark: '#7c3aed' },
    '#ea580c': { light: '#ffab40', dark: '#ea580c' },
    '#0891b2': { light: '#80d8ff', dark: '#0891b2' },
    '#db2777': { light: '#ff80ab', dark: '#db2777' },
    '#059669': { light: '#69f0ae', dark: '#059669' },
    '#c2410c': { light: '#ff9e80', dark: '#c2410c' }
  };

  function getAppleGradient(hex) {
    if (!hex) return 'linear-gradient(135deg, #ff7b72 0%, #d93829 100%)';
    const lower = hex.toLowerCase();
    return APPLE_GRADIENTS[lower] || `linear-gradient(135deg, ${hex}cc 0%, ${hex} 100%)`;
  }

  function getAppleGradientStops(hex) {
    if (!hex) return { light: '#ff8a80', dark: '#d93829' };
    const lower = hex.toLowerCase();
    return APPLE_COLOR_STOPS[lower] || { light: '#ffffff', dark: hex };
  }

  function getAvatarImgSrc(avatarId) {
    const id = AVATAR_KEYS.includes(avatarId) ? avatarId : 'zorro';
    return `/img/avatars/${id}.png`;
  }

  const CASILLAS_COORDS = [
    { col: 6, row: 6 },
    { col: 5, row: 6 },
    { col: 4, row: 6 },
    { col: 3, row: 6 },
    { col: 2, row: 6 },
    { col: 1, row: 6 },
    { col: 0, row: 6 },
    { col: 0, row: 5 },
    { col: 0, row: 4 },
    { col: 0, row: 3 },
    { col: 0, row: 2 },
    { col: 0, row: 1 },
    { col: 0, row: 0 },
    { col: 1, row: 0 },
    { col: 2, row: 0 },
    { col: 3, row: 0 },
    { col: 4, row: 0 },
    { col: 5, row: 0 },
    { col: 6, row: 0 },
    { col: 6, row: 1 },
    { col: 6, row: 2 },
    { col: 6, row: 3 },
    { col: 6, row: 4 },
    { col: 6, row: 5 },
    { col: 5, row: 5 },
    { col: 4, row: 5 },
    { col: 3, row: 5 },
    { col: 2, row: 5 },
    { col: 1, row: 5 },
    { col: 1, row: 4 },
    { col: 1, row: 3 },
    { col: 1, row: 2 },
    { col: 1, row: 1 },
    { col: 2, row: 1 },
    { col: 3, row: 1 },
    { col: 4, row: 1 },
    { col: 5, row: 1 },
    { col: 5, row: 2 },
    { col: 5, row: 3 },
    { col: 5, row: 4 },
    { col: 4, row: 4 },
    { col: 3, row: 4 },
    { col: 2, row: 4 }
  ];

  const CASILLAS_COLORS = [
    '#9aa5b1',
    '#dd4f19', '#e5a812', '#6e8522', '#dd4f19', '#dd4f19',
    '#e5a812', '#6e8522', '#f0b917',
    '#dd4f19', '#6e8522', '#e5a812', '#dd4f19', '#6e8522', '#f0b917',
    '#e5a812', '#6e8522', '#dd4f19', '#f0b917',
    '#6e8522', '#dd4f19', '#e5a812', '#6e8522', '#dd4f19',
    '#6e8522', '#6e8522', '#dd4f19', '#e5a812', '#f0b917',
    '#6e8522', '#e5a812', '#6e8522', '#f0b917',
    '#6e8522', '#dd4f19', '#dd4f19', '#f0b917',
    '#6e8522', '#e5a812', '#dd4f19',
    '#e5a812', '#dd4f19',
    'checkered'
  ];

  const MILESTONES = {
    5: '5',
    10: '10',
    15: '15',
    20: '20',
    25: '25',
    30: '30',
    35: '35',
    40: '40'
  };

  const CASILLAS_ARROWS = {
    2: 0,
    4: 0,
    6: 90,
    8: 90,
    12: 180,
    14: 180,
    17: 180,
    18: 270,
    21: 270,
    23: 0,
    26: 0,
    28: 90,
    31: 90,
    32: 180,
    34: 180,
    36: 270,
    38: 270,
    39: 0,
    41: 0
  };

  const currentPositions = {};

  // Referencias DOM
  const scoreboardRibbon = document.getElementById('scoreboard-ribbon');
  const btnAudioMaster = document.getElementById('btn-audio-master');
  const audioStatusLabel = document.getElementById('audio-status-label');
  const volumeSlider = document.getElementById('volume-slider');
  const volumePercentLabel = document.getElementById('volume-percent-label');
  const btnResetGame = document.getElementById('btn-reset-game');
  const btnHostRollDice = document.getElementById('btn-host-roll-dice');

  const lobbyStageCard = document.getElementById('lobby-stage-card');
  const turnConsoleStage = document.getElementById('turn-console-stage');
  const lobbyQrFrame = document.getElementById('lobby-qr-frame');
  const lobbyJoinUrl = document.getElementById('lobby-join-url');
  const lobbyTeamsCount = document.getElementById('lobby-teams-count');
  const lobbyTeamsList = document.getElementById('lobby-teams-list');
  const btnHostStartGame = document.getElementById('btn-host-start-game');
  const lobbyActionHint = document.getElementById('lobby-action-hint');

  const casillasLayer = document.getElementById('casillas-layer');
  const pawnsLayer = document.getElementById('pawns-layer');

  const activeTeamToken = document.getElementById('active-team-token');
  const activeTurnKicker = document.getElementById('active-turn-kicker');
  const activeTeamName = document.getElementById('active-team-name');
  const activeTeamKm = document.getElementById('active-team-km');
  const activeTeamMeta = document.getElementById('active-team-meta');

  const diceStageCard = document.getElementById('dice-stage-card');
  const svgDieWrapper = document.getElementById('svg-die-wrapper');
  const diePipsLayer = document.getElementById('die-pips-layer');
  const diceInstructionTitle = document.getElementById('dice-instruction-title');
  const diceInstructionSub = document.getElementById('dice-instruction-sub');

  const topicStageCard = document.getElementById('topic-stage-card');
  const topicCatDot = document.getElementById('topic-cat-dot');
  const topicTitle = document.getElementById('topic-title');
  const topicStake = document.getElementById('topic-stake');
  const topicPulseFill = document.getElementById('topic-pulse-fill');

  const liveLeaderboardCard = document.getElementById('live-leaderboard-card');
  const leaderboardList = document.getElementById('leaderboard-list');

  const triviaCardSurface = document.getElementById('trivia-card-surface');
  const qCatDot = document.getElementById('q-cat-dot');
  const qCatName = document.getElementById('q-cat-name');
  const qStakePill = document.getElementById('q-stake-pill');
  const triviaTimerFill = document.getElementById('trivia-timer-fill');
  const triviaTimerSeconds = document.getElementById('trivia-timer-seconds');
  const qText = document.getElementById('q-text');

  const simulStatusBar = document.getElementById('simul-status-bar');
  const simulCounterLabel = document.getElementById('simul-counter-label');
  const simulTeamDots = document.getElementById('simul-team-dots');

  const triviaOptionsList = document.getElementById('trivia-options-list');
  const triviaFeedbackFooter = document.getElementById('trivia-feedback-footer');
  const btnHostNextRound = document.getElementById('btn-host-next-round');

  const victoryStageBanner = document.getElementById('victory-stage-banner');
  const victoryHeadline = document.getElementById('victory-headline');
  const victorySub = document.getElementById('victory-sub');

  // ========================================================
  // 1. AUDIO Y MÚSICA DE FONDO PERMANENTE
  // ========================================================
  function attemptStartStudioAudio() {
    window.maratonAudio.startBackgroundMusic();
  }

  function unlockAudioFromGesture() {
    window.maratonAudio.unlockAndStartMusic();
  }

  document.addEventListener('pointerdown', () => {
    if (!window.maratonAudio.isAudioUnlocked()) {
      unlockAudioFromGesture();
    }
  }, { passive: true });

  if (volumeSlider) {
    volumeSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      if (volumePercentLabel) volumePercentLabel.textContent = `${val}%`;
      window.maratonAudio.setMusicVolume(val / 100);
    });
  }

  btnAudioMaster.addEventListener('click', (e) => {
    e.stopPropagation();
    const isActive = window.maratonAudio.toggleAudio();
    masterAudioEnabled = isActive;
    if (audioStatusLabel) {
      audioStatusLabel.textContent = isActive ? 'Música activa' : 'Música silenciada';
    }
    btnAudioMaster.classList.toggle('is-muted', !isActive);
  });

  btnResetGame.addEventListener('click', () => {
    unlockAudioFromGesture();
    if (!confirm('¿Deseas reiniciar la partida y liberar todos los equipos registrados para comenzar desde cero?')) return;
    window.maratonAudio.stopLocutora();
    socket.emit('host:reset_game', { roomCode, toLobby: true }, (res) => {
      if (res && res.success) {
        gameState = res.state;
        pawnsLayer.innerHTML = '';
        if (scoreboardRibbon) scoreboardRibbon.innerHTML = '';
        if (leaderboardList) leaderboardList.innerHTML = '';
        if (liveLeaderboardCard) liveLeaderboardCard.style.display = 'none';
        Object.keys(currentPositions).forEach(k => delete currentPositions[k]);
        renderLobbyState(gameState);
      }
    });
  });

  if (btnHostStartGame) {
    btnHostStartGame.addEventListener('click', () => {
      unlockAudioFromGesture();
      socket.emit('host:start_game', { roomCode }, (res) => {
        if (res && res.error) {
          alert(res.error);
        }
      });
    });
  }

  if (btnHostRollDice) {
    btnHostRollDice.addEventListener('click', () => {
      unlockAudioFromGesture();
      btnHostRollDice.disabled = true;
      setTimeout(() => { btnHostRollDice.disabled = false; }, 1500);
      socket.emit('host:roll_dice', { roomCode });
    });
  }

  if (btnHostNextRound) {
    btnHostNextRound.addEventListener('click', () => {
      unlockAudioFromGesture();
      socket.emit('host:next_turn', { roomCode });
    });
  }

  function initLobbyQR() {
    if (!lobbyQrFrame || typeof QRCode === 'undefined') return;
    const playUrl = `${window.location.origin}/play.html`;
    if (lobbyJoinUrl) {
      lobbyJoinUrl.textContent = `${window.location.host}/play.html`;
    }
    lobbyQrFrame.innerHTML = '';
    try {
      new QRCode(lobbyQrFrame, {
        text: playUrl,
        width: 126,
        height: 126,
        colorDark: '#141715',
        colorLight: '#ffffff',
        correctLevel: QRCode.CorrectLevel.M
      });
    } catch (err) {
      console.warn('No se pudo generar código QR en vivo:', err);
    }
  }

  // ========================================================
  // 2. TABLERO ESPIRAL DE 42 KM
  // ========================================================
  function initSvgBoard() {
    casillasLayer.innerHTML = '';

    CASILLAS_COORDS.forEach((coord, i) => {
      const x = coord.col * 100 + 3;
      const y = coord.row * 100 + 3;
      const w = 94;
      const h = 94;
      const cx = x + w / 2;
      const cy = y + h / 2;

      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('id', `casilla-${i}`);
      g.setAttribute('class', 'board-casilla');

      if (i === 0) {
        g.innerHTML = `
          <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="#b8c0c8" stroke="#082413" stroke-width="2.5"/>
          <text x="${cx}" y="${y + 22}" text-anchor="middle" font-family="'Arial Black', sans-serif" font-weight="900" font-size="12.5" fill="#141814" letter-spacing="1.2">SALIDA</text>
          <g transform="translate(${cx}, ${cy - 2})">
            <path d="M 10 -10 L -4 0 L 10 10 M 20 -10 L 6 0 L 20 10" fill="none" stroke="#141814" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
          </g>
        `;
      } else if (i === 42) {
        g.innerHTML = `
          <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="url(#checkers-pattern)" stroke="#e5a812" stroke-width="4"/>
          <rect x="${x + 8}" y="${y + 30}" width="${w - 16}" height="${h - 60}" rx="5" fill="rgba(10, 14, 10, 0.9)" stroke="#e5a812" stroke-width="1.5"/>
          <text x="${cx}" y="${y + 53}" text-anchor="middle" font-family="'Arial Black', sans-serif" font-weight="900" font-size="16" fill="#e5a812" letter-spacing="1.5">META</text>
        `;
      } else {
        const color = CASILLAS_COLORS[i];
        let content = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${color}" stroke="#072112" stroke-width="2.2"/>`;

        if (MILESTONES[i]) {
          const num = MILESTONES[i];
          content += `
            <text x="${cx}" y="${y + 63}" text-anchor="middle" font-family="'Arial Black', sans-serif" font-weight="900" font-size="42" fill="#f8f3e8" filter="drop-shadow(0 3px 5px rgba(0,0,0,0.55))">${num}</text>
          `;
        } else if (CASILLAS_ARROWS[i] !== undefined) {
          const deg = CASILLAS_ARROWS[i];
          content += `
            <g class="tile-arrow" transform="translate(${cx}, ${cy}) rotate(${deg})">
              <path d="M 6 -13 L -8 0 L 6 13" fill="none" stroke="rgba(248, 243, 232, 0.88)" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round" filter="drop-shadow(0 2px 3px rgba(0,0,0,0.38))"/>
              <path d="M 18 -13 L 4 0 L 18 13" fill="none" stroke="rgba(248, 243, 232, 0.45)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
            </g>
          `;
        }
        g.innerHTML = content;
      }

      casillasLayer.appendChild(g);
    });

    initPawnsLayer();
  }

  function ensurePawnElement(p) {
    let g = document.getElementById(`pawn-${p.id}`);
    if (!g) {
      g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('id', `pawn-${p.id}`);
      g.setAttribute('class', 'board-pawn');

      const coord = CASILLAS_COORDS[0];
      const cx = coord.col * 100 + 50;
      const cy = coord.row * 100 + 56;
      g.setAttribute('transform', `translate(${cx}, ${cy})`);
      pawnsLayer.appendChild(g);
    }

    const avatarSrc = getAvatarImgSrc(p.avatar);
    const stops = getAppleGradientStops(p.color);
    const gradId = `pawn-grad-${String(p.id).replace(/[^a-zA-Z0-9-_]/g, '')}`;
    g.innerHTML = `
      <defs>
        <radialGradient id="${gradId}" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.45"/>
          <stop offset="28%" stop-color="${stops.light}"/>
          <stop offset="100%" stop-color="${stops.dark}"/>
        </radialGradient>
      </defs>
      <title>${p.name || 'Equipo'}</title>
      <circle r="19" fill="rgba(0,0,0,0.4)" filter="url(#pawn-drop-shadow)" cy="3"/>
      <circle r="17.5" fill="url(#${gradId})" stroke="#ffffff" stroke-width="2"/>
      <image href="${avatarSrc}" x="-12.5" y="-12.5" width="25" height="25" preserveAspectRatio="xMidYMid meet"/>
    `;
    return g;
  }

  function initPawnsLayer() {
    pawnsLayer.innerHTML = '';
  }

  function getPawnOffsets(indexInTile, totalInTile) {
    if (totalInTile <= 1) return { dx: 0, dy: 0, scale: 1 };
    if (totalInTile === 2) {
      return indexInTile === 0 ? { dx: -16, dy: 0, scale: 0.95 } : { dx: 16, dy: 0, scale: 0.95 };
    }
    if (totalInTile === 3) {
      const pts = [{ dx: -15, dy: -11 }, { dx: 15, dy: -11 }, { dx: 0, dy: 14 }];
      return { ...pts[indexInTile], scale: 0.9 };
    }
    if (totalInTile === 4) {
      const pts = [{ dx: -16, dy: -15 }, { dx: 16, dy: -15 }, { dx: -16, dy: 15 }, { dx: 16, dy: 15 }];
      return { ...pts[indexInTile], scale: 0.88 };
    }
    if (totalInTile <= 7) {
      if (indexInTile === 0) return { dx: 0, dy: 0, scale: 0.82 };
      const angle = (2 * Math.PI * (indexInTile - 1)) / (totalInTile - 1);
      return {
        dx: Math.round(23 * Math.cos(angle)),
        dy: Math.round(23 * Math.sin(angle)),
        scale: 0.82
      };
    }
    if (totalInTile <= 10) {
      const angle = (2 * Math.PI * indexInTile) / totalInTile;
      return {
        dx: Math.round(26 * Math.cos(angle)),
        dy: Math.round(26 * Math.sin(angle)),
        scale: 0.75
      };
    }
    const cols = Math.ceil(Math.sqrt(totalInTile));
    const col = (indexInTile % cols) - (cols - 1) / 2;
    const row = Math.floor(indexInTile / cols) - (cols - 1) / 2;
    const spacing = Math.max(12, Math.floor(70 / cols));
    const scale = Math.max(0.46, Math.min(0.72, 2.3 / cols));
    return {
      dx: Math.round(col * spacing),
      dy: Math.round(row * spacing),
      scale
    };
  }

  async function updatePawnsAndStandings(shouldAnimate = false) {
    if (!gameState) return;

    const pawnsData = (gameState.teams || []).map(t => ({
      id: t.id,
      km: Math.min(t.km, 42),
      token: t.token || t.icon || '1',
      avatar: t.avatar || 'rayo',
      name: t.name,
      shortName: t.shortName || t.name,
      color: t.color,
      connected: Boolean(t.connected),
      isIgnorance: false
    }));

    pawnsData.forEach(p => ensurePawnElement(p));

    const validIds = new Set(pawnsData.map(p => `pawn-${p.id}`));
    Array.from(pawnsLayer.querySelectorAll('.board-pawn')).forEach(el => {
      if (!validIds.has(el.id)) el.remove();
    });

    if (shouldAnimate) {
      for (const p of pawnsData) {
        const prev = currentPositions[p.id] || 0;
        const next = p.km;
        if (next > prev) {
          await animatePawnHopSequence(p.id, prev, next, false);
          currentPositions[p.id] = next;
        } else {
          currentPositions[p.id] = next;
        }
      }
    } else {
      pawnsData.forEach(p => {
        currentPositions[p.id] = p.km;
      });
    }

    const tileGroups = {};
    pawnsData.forEach(p => {
      const km = currentPositions[p.id];
      if (!tileGroups[km]) tileGroups[km] = [];
      tileGroups[km].push(p.id);
    });

    Object.keys(tileGroups).forEach(kmStr => {
      const km = parseInt(kmStr, 10);
      const group = tileGroups[km];
      const coord = CASILLAS_COORDS[Math.min(km, 42)];
      const baseCx = coord.col * 100 + 50;
      const baseCy = km === 0 ? (coord.row * 100 + 56) : (coord.row * 100 + 50);

      group.forEach((pawnId, idx) => {
        const offset = getPawnOffsets(idx, group.length);
        const pawnEl = document.getElementById(`pawn-${pawnId}`);
        if (pawnEl) {
          pawnEl.setAttribute('transform', `translate(${baseCx + offset.dx}, ${baseCy + offset.dy}) scale(${offset.scale})`);
        }
      });
    });

    renderUnifiedScoreboard(pawnsData);
    renderLiveLeaderboard(gameState.teams || []);
  }

  function formatResponseTime(ms) {
    if (!ms || ms <= 0) return '0.0s';
    const totalSec = ms / 1000;
    if (totalSec < 60) {
      return `${totalSec.toFixed(1)}s`;
    }
    const mins = Math.floor(totalSec / 60);
    const remSec = (totalSec % 60).toFixed(1);
    return `${mins}m ${remSec < 10 ? '0' : ''}${remSec}s`;
  }

  function renderLiveLeaderboard(teams) {
    if (!leaderboardList) return;
    if (!teams || teams.length === 0) {
      leaderboardList.innerHTML = '<p class="leaderboard-empty">Esperando equipos en pista...</p>';
      return;
    }

    const sorted = [...teams].sort((a, b) => {
      const kmDiff = (b.km || 0) - (a.km || 0);
      if (kmDiff !== 0) return kmDiff;
      // Desempate por tiempo acumulado de respuesta (el más veloz primero)
      return (a.totalTimeMs || 0) - (b.totalTimeMs || 0);
    });

    // Capturar posiciones previas para animación FLIP suave
    const prevPositions = new Map();
    Array.from(leaderboardList.children).forEach(child => {
      const id = child.dataset.teamId;
      if (id) {
        prevPositions.set(id, child.getBoundingClientRect().top);
      }
    });

    leaderboardList.innerHTML = '';
    sorted.forEach((team, index) => {
      const item = document.createElement('div');
      item.className = `leaderboard-item ${index === 0 ? 'is-leader' : ''}`;
      item.dataset.teamId = team.id;

      const avatarSrc = getAvatarImgSrc(team.avatar);
      const rank = index + 1;
      const rankLabel = rank === 1 ? '1º' : `${rank}º`;

      item.innerHTML = `
        <span class="leaderboard-rank rank-${rank}">${rankLabel}</span>
        <div class="leaderboard-avatar-wrap" style="background: ${getAppleGradient(team.color)};">
          <img src="${avatarSrc}" class="leaderboard-avatar-img" alt="${team.name}">
        </div>
        <div class="leaderboard-info">
          <span class="leaderboard-team-name">${team.name}</span>
          <div class="leaderboard-bar-track">
            <div class="leaderboard-bar-fill" style="width: ${Math.min(100, ((team.km || 0) / 42) * 100)}%; background-color: ${team.color || '#d93829'};"></div>
          </div>
        </div>
        <div class="leaderboard-score-col">
          <span class="leaderboard-km">${team.km || 0}&nbsp;km</span>
          <span class="leaderboard-time" title="Tiempo acumulado de desempate">${formatResponseTime(team.totalTimeMs)}</span>
        </div>
      `;
      leaderboardList.appendChild(item);
    });

    requestAnimationFrame(() => {
      Array.from(leaderboardList.children).forEach(child => {
        const id = child.dataset.teamId;
        const prevTop = prevPositions.get(id);
        if (prevTop !== undefined) {
          const currentTop = child.getBoundingClientRect().top;
          const deltaY = prevTop - currentTop;
          if (deltaY !== 0) {
            child.style.transform = `translateY(${deltaY}px)`;
            child.style.transition = 'transform 0s';
            requestAnimationFrame(() => {
              child.style.transition = 'transform 0.4s cubic-bezier(0.2, 0.8, 0.2, 1)';
              child.style.transform = 'translateY(0)';
            });
          }
        }
      });
    });
  }

  async function animatePawnHopSequence(pawnId, fromKm, toKm, isIgnorance) {
    const pawnEl = document.getElementById(`pawn-${pawnId}`);
    if (!pawnEl) return;

    let stepCount = 0;
    for (let k = fromKm + 1; k <= toKm; k++) {
      const coord = CASILLAS_COORDS[Math.min(k, 42)];
      const cx = coord.col * 100 + 50;
      const cy = k === 0 ? (coord.row * 100 + 56) : (coord.row * 100 + 50);

      const casillaEl = document.getElementById(`casilla-${k}`);
      if (casillaEl) casillaEl.classList.add('casilla-active-hop');

      pawnEl.classList.add('pawn-hopping');
      pawnEl.setAttribute('transform', `translate(${cx}, ${cy})`);

      window.maratonAudio.playStepHop(stepCount);
      stepCount++;

      await new Promise(r => setTimeout(r, 230));

      if (casillaEl) casillaEl.classList.remove('casilla-active-hop');
      pawnEl.classList.remove('pawn-hopping');
    }
  }

  function renderUnifiedScoreboard(pawnsData) {
    if (!scoreboardRibbon) return;
    scoreboardRibbon.innerHTML = '';
    const activeTeamId = gameState.activeTeam ? gameState.activeTeam.id : (gameState.teams && gameState.teams[gameState.currentTeamIndex]?.id);

    pawnsData.forEach(p => {
      const isTurn = p.id === activeTeamId && gameState.phase !== 'lobby';
      const pill = document.createElement('div');
      pill.className = `score-pill ${isTurn ? 'is-active' : ''} ${p.connected ? 'is-connected' : ''}`;

      const avatarSrc = getAvatarImgSrc(p.avatar);
      const tokenHtml = `
        <span class="score-pill-token" style="background: ${getAppleGradient(p.color)};">
          <img src="${avatarSrc}" class="score-pill-avatar-img" alt="${p.name}">
        </span>
      `;
      const dotHtml = '<span class="score-conn-dot" title="Estado del celular"></span>';

      pill.innerHTML = `
        ${tokenHtml}
        <span class="score-pill-name">${p.name}</span>
        <span class="score-pill-km">${p.km}&nbsp;km</span>
        ${dotHtml}
      `;
      scoreboardRibbon.appendChild(pill);
    });
  }

  // ========================================================
  // 3. DADO DE 6 CARAS EN SVG
  // ========================================================
  function renderDiePips(faceNumber) {
    const pipPositions = {
      1: [[50, 50]],
      2: [[30, 30], [70, 70]],
      3: [[30, 30], [50, 50], [70, 70]],
      4: [[30, 30], [70, 30], [30, 70], [70, 70]],
      5: [[30, 30], [70, 30], [50, 50], [30, 70], [70, 70]],
      6: [[30, 26], [70, 26], [30, 50], [70, 50], [30, 74], [70, 74]]
    };

    const coords = pipPositions[faceNumber] || pipPositions[5];
    diePipsLayer.innerHTML = coords.map(([cx, cy]) => {
      const fill = (faceNumber === 1 || (faceNumber === 5 && cx === 50 && cy === 50)) ? '#dd4f19' : '#141614';
      const r = faceNumber === 1 ? 12 : 8;
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`;
    }).join('');
  }

  // ========================================================
  // 4. ESTADO DE LA CONSOLA LATERAL
  // ========================================================
  function getActiveTeamObject() {
    if (!gameState) return { name: 'Equipo Rojo', color: '#d93829', token: '1', avatar: 'rayo' };
    return gameState.activeTeam || (gameState.teams ? gameState.teams[gameState.currentTeamIndex] : null) || (gameState.teams ? gameState.teams[0] : null) || { name: 'Equipo Rojo', color: '#d93829', token: '1', avatar: 'rayo' };
  }

  function initSimulStatusBar(teams = []) {
    // La barra de respuestas en vivo se retiró para mantener la pantalla limpia con muchos equipos
  }

  function markTeamVoteDot(teamId, answeredCount, totalTeams) {
    // El avance visual se concentra en el temporizador superior
  }

  function renderStageFromState(state) {
    if (state.phase === 'lobby') {
      if (lobbyStageCard) lobbyStageCard.style.display = 'flex';
      if (turnConsoleStage) turnConsoleStage.style.display = 'none';

      const connectedTeams = (state.teams || []).filter(t => t.connected || t.membersCount > 0);
      if (lobbyTeamsCount) {
        lobbyTeamsCount.textContent = `${connectedTeams.length} ${connectedTeams.length === 1 ? 'equipo' : 'equipos'}`;
      }

      if (lobbyTeamsList) {
        if (connectedTeams.length === 0) {
          lobbyTeamsList.innerHTML = '<p class="lobby-empty-text">Aún no hay equipos conectados. Escanea el código QR o ingresa al enlace para unirte.</p>';
        } else {
          lobbyTeamsList.innerHTML = connectedTeams.map(t => {
            const avatarSrc = getAvatarImgSrc(t.avatar);
            return `
              <div class="lobby-team-chip" style="--team-col: ${t.color};">
                <span class="lobby-team-token" style="background: ${getAppleGradient(t.color)};">
                  <img src="${avatarSrc}" class="lobby-team-avatar-img" alt="${t.name}">
                </span>
                <span class="lobby-team-name">${t.name}</span>
                <span class="lobby-team-status">Listo</span>
              </div>
            `;
          }).join('');
        }
      }

      if (btnHostStartGame) {
        btnHostStartGame.disabled = connectedTeams.length === 0;
        btnHostStartGame.textContent = connectedTeams.length === 0
          ? 'Comenzar partida'
          : `Comenzar partida (${connectedTeams.length} ${connectedTeams.length === 1 ? 'equipo' : 'equipos'})`;
      }

      if (lobbyActionHint) {
        lobbyActionHint.textContent = connectedTeams.length === 0
          ? 'Conecta al menos 1 equipo desde su celular para comenzar.'
          : 'Haz clic para comenzar en cuanto todos los equipos estén listos.';
      }
      return;
    }

    if (lobbyStageCard) lobbyStageCard.style.display = 'none';
    if (turnConsoleStage) turnConsoleStage.style.display = 'flex';

    const activeTeam = state.activeTeam || (state.teams ? state.teams[state.currentTeamIndex] : null) || (state.teams ? state.teams[0] : null);
    if (activeTeam && activeTeamToken) {
      const avatarSrc = getAvatarImgSrc(activeTeam.avatar);
      activeTeamToken.style.borderColor = activeTeam.color;
      activeTeamToken.style.backgroundColor = '#ffffff';
      activeTeamToken.innerHTML = `<img src="${avatarSrc}" class="active-team-avatar-img" alt="${activeTeam.name}">`;
      if (activeTeamName) activeTeamName.textContent = activeTeam.name;
      if (activeTeamKm) activeTeamKm.textContent = `${activeTeam.km}\u00A0km`;
      if (activeTeamMeta) activeTeamMeta.textContent = `${state.targetKm || 42}\u00A0km`;
      if (activeTurnKicker) activeTurnKicker.textContent = 'Ronda simultánea · Todos los equipos';
    }

    if (liveLeaderboardCard && state.phase !== 'lobby') {
      liveLeaderboardCard.style.display = 'flex';
      renderLiveLeaderboard(state.teams || []);
    }

    if (state.status === 'finished' || state.phase === 'game_over') {
      showVictoryBanner(state.winner);
      return;
    }

    victoryStageBanner.style.display = 'none';

    if (state.phase === 'turn_start') {
      clearInterval(timerInterval);
      timerInterval = null;
      questionDeadlineMs = 0;
      activeQuestionToken = null;
      lastTickSecond = null;
      diceStageCard.style.display = 'flex';
      if (topicStageCard) topicStageCard.style.display = 'none';
      triviaCardSurface.style.display = 'none';
      svgDieWrapper.classList.remove('rolling');
      renderDiePips(5);

      if (diceInstructionTitle) diceInstructionTitle.textContent = 'Girar el dado';
      if (diceInstructionSub) diceInstructionSub.textContent = 'Sortea la materia para la ronda simultánea.';
    } else if (state.phase === 'dice_rolling') {
      // socket dice:rolled gestiona la animación y la transición de tema
    } else if (state.phase === 'question' && state.currentQuestion) {
      if (topicStageCard) topicStageCard.style.display = 'none';
      populateQuestionCard(state.currentQuestion);
      syncHostQuestionTimer(state.currentQuestion);
    }
  }

  function populateQuestionCard(q) {
    diceStageCard.style.display = 'none';
    triviaCardSurface.style.display = 'flex';
    if (btnHostNextRound) {
      btnHostNextRound.style.visibility = 'hidden';
      btnHostNextRound.style.pointerEvents = 'none';
    }

    const catColor = q.category?.color || '#dd4f19';
    qCatDot.style.backgroundColor = catColor;
    qCatName.textContent = q.category?.name || 'Cultura General';
    const stake = 1;
    qStakePill.textContent = 'Por 1\u00A0km';
    qText.textContent = q.prompt || q.question;

    const letters = ['A', 'B', 'C', 'D'];
    Array.from(triviaOptionsList.children).forEach((row, idx) => {
      row.className = 'sheet-option';
      row.querySelector('.sheet-option-key').textContent = letters[idx];
      row.querySelector('.sheet-option-label').textContent = q.options[idx] || '';

      const distEl = document.getElementById(`opt-dist-${idx}`);
      if (distEl) distEl.innerHTML = '';
    });
  }

  function renderHostTimerTick() {
    if (!questionDeadlineMs) return;
    const remainingMs = Math.max(0, questionDeadlineMs - Date.now());
    remainingSeconds = Math.ceil(remainingMs / 1000);
    const pct = questionTotalMs > 0 ? Math.max(0, Math.min(100, (remainingMs / questionTotalMs) * 100)) : 0;

    triviaTimerFill.style.transition = 'none';
    triviaTimerFill.style.width = `${pct}%`;
    triviaTimerSeconds.textContent = `${remainingSeconds}\u00A0s`;

    if (remainingSeconds <= 3 && remainingSeconds > 0) {
      triviaTimerFill.style.backgroundColor = '#b91c1c';
      if (lastTickSecond !== remainingSeconds) {
        lastTickSecond = remainingSeconds;
        window.maratonAudio.playTick(true);
      }
    } else if (remainingSeconds <= 8) {
      triviaTimerFill.style.backgroundColor = '#d97706';
      lastTickSecond = remainingSeconds;
    } else {
      triviaTimerFill.style.backgroundColor = '#15803d';
      lastTickSecond = remainingSeconds;
    }

    if (remainingMs <= 0) {
      clearInterval(timerInterval);
      timerInterval = null;
      const tokenKey = activeQuestionToken || 'current';
      if (timeoutEmittedForToken !== tokenKey) {
        timeoutEmittedForToken = tokenKey;
        socket.emit('host:resolve_timeout', { roomCode });
      }
    }
  }

  function syncHostQuestionTimer(qOrSeconds) {
    let totalMs = 15000;
    let remainingMs = 15000;
    let endsAt = 0;
    let token = null;

    if (typeof qOrSeconds === 'number') {
      totalMs = Math.max(1000, qOrSeconds * 1000);
      remainingMs = totalMs;
    } else if (qOrSeconds && typeof qOrSeconds === 'object') {
      const limitSec = Number(qOrSeconds.timeLimit || qOrSeconds.timeLimitSec || 15);
      totalMs = Number(qOrSeconds.questionDurationMs) > 0
        ? Number(qOrSeconds.questionDurationMs)
        : Math.max(1000, limitSec * 1000);
      endsAt = Number(qOrSeconds.questionEndsAt) || 0;
      if (typeof qOrSeconds.remainingMs === 'number' && Number.isFinite(qOrSeconds.remainingMs)) {
        remainingMs = Math.max(0, Math.min(totalMs, qOrSeconds.remainingMs));
      } else {
        remainingMs = totalMs;
      }
      token = qOrSeconds.questionToken || qOrSeconds.prompt || qOrSeconds.question || null;
    }

    const isSameToken = Boolean(token && token === activeQuestionToken && questionDeadlineMs > 0);
    if (token && token !== activeQuestionToken) {
      lastTickSecond = null;
      timeoutEmittedForToken = null;
      activeQuestionToken = token;
    }

    questionTotalMs = totalMs;
    if (endsAt > 0) {
      activeQuestionEndsAt = endsAt;
    }

    if (hasClockOffset && endsAt > 0) {
      questionDeadlineMs = endsAt - serverOffsetMs;
    } else if (!isSameToken) {
      questionDeadlineMs = Date.now() + remainingMs;
    } else {
      const candidateDeadline = Date.now() + remainingMs;
      if (Math.abs(candidateDeadline - questionDeadlineMs) > 1200) {
        questionDeadlineMs = candidateDeadline;
      }
    }

    clearInterval(timerInterval);
    timerInterval = null;
    renderHostTimerTick();

    if (Math.max(0, questionDeadlineMs - Date.now()) > 0) {
      timerInterval = setInterval(renderHostTimerTick, 100);
    }
  }

  function startQuestionCountdown(seconds) {
    syncHostQuestionTimer(seconds);
  }

  function renderResolvedQuestionOnCard(res) {
    clearInterval(timerInterval);
    timerInterval = null;
    questionDeadlineMs = 0;
    diceStageCard.style.display = 'none';
    triviaCardSurface.style.display = 'flex';

    const correctIdx = res.correctIndex;
    const distribution = res.distribution || {};
    const correctCount = res.correctCount !== undefined ? res.correctCount : 0;
    const stakeKm = 1;

    Array.from(triviaOptionsList.children).forEach((row, idx) => {
      row.classList.remove('is-team-selected', 'is-correct', 'is-wrong-choice');
      const distContainer = document.getElementById(`opt-dist-${idx}`);
      if (distContainer) distContainer.innerHTML = '';

      const teamsVoted = distribution[idx] || [];
      if (teamsVoted.length > 0 && distContainer) {
        // Mostrar únicamente al primer equipo que respondió para mantener la opción en una sola línea
        const firstTeam = teamsVoted[0];
        const avatarSrc = getAvatarImgSrc(firstTeam.avatar);
        const allNames = teamsVoted.map(t => t.name).join(', ');
        const tooltip = teamsVoted.length > 1
          ? `Primero en responder: ${firstTeam.name} (${teamsVoted.length} equipos: ${allNames})`
          : firstTeam.name;

        distContainer.innerHTML = `
          <div class="team-dist-badge is-single" title="${tooltip}">
            <span class="team-dist-avatar-circle" style="background: ${getAppleGradient(firstTeam.color)};">
              <img src="${avatarSrc}" alt="${firstTeam.name}">
            </span>
            <span class="team-dist-single-name">${firstTeam.name}</span>
          </div>
        `;
      }

      if (idx === correctIdx) {
        row.classList.add('is-correct');
      } else if (teamsVoted.length > 0) {
        row.classList.add('is-wrong-choice');
      }
    });

    if (btnHostNextRound) {
      btnHostNextRound.style.visibility = 'visible';
      btnHostNextRound.style.pointerEvents = 'auto';
    }

    if (correctCount > 0) {
      window.maratonAudio.playCorrect();
      // Si exactamente 1 equipo acertó, reproducir voz personalizada con su nombre
      if (res.customVoiceUrl) {
        window.maratonAudio.playCustomVoice(res.customVoiceUrl, null, 680);
      } else {
        window.maratonAudio.speakLocutora('correct', null, 680);
      }
    } else {
      window.maratonAudio.playWrong();
      window.maratonAudio.speakLocutora('wrong', null, 550);
    }
  }

  function showVictoryBanner(winner, customVoiceUrl = null) {
    clearInterval(timerInterval);
    diceStageCard.style.display = 'none';
    if (topicStageCard) topicStageCard.style.display = 'none';
    triviaCardSurface.style.display = 'none';
    victoryStageBanner.style.display = 'flex';

    window.maratonAudio.playFanfare();

    const winnerName = (winner && (winner.name || winner.teamName)) || 'El equipo ganador';
    victoryHeadline.textContent = `${winnerName} gana el Maratón`;
    victorySub.textContent = '¡Felicidades! Completaron la carrera de los 42 kilómetros.';
    if (customVoiceUrl) {
      window.maratonAudio.playCustomVoice(customVoiceUrl, null, 1400);
    } else {
      window.maratonAudio.speakLocutora('win-team', null, 1400);
    }
  }

  // ========================================================
  // 5. EVENTOS SOCKET.IO
  // ========================================================
  function measureHostClockOffset(samples = 3) {
    let count = 0;
    function pingOnce() {
      if (!socket || !socket.connected) return;
      const clientSentAt = Date.now();
      socket.emit('time:sync', { clientSentAt }, (res) => {
        if (!res || !res.serverNow) return;
        const now = Date.now();
        const rtt = Math.max(0, now - (res.clientSentAt || clientSentAt));
        if (rtt < bestRttMs || !hasClockOffset) {
          bestRttMs = rtt;
          serverOffsetMs = res.serverNow + (rtt / 2) - now;
          hasClockOffset = true;
          if (questionDeadlineMs > 0 && activeQuestionEndsAt > 0 && gameState && gameState.phase === 'question') {
            questionDeadlineMs = activeQuestionEndsAt - serverOffsetMs;
            renderHostTimerTick();
          }
        }
      });
      count++;
      if (count < samples) {
        setTimeout(pingOnce, 250);
      }
    }
    pingOnce();
  }

  function joinHostRoom() {
    socket.emit('host:join', { roomCode }, (res) => {
      if (res && res.success && res.state) {
        gameState = res.state;
        initSvgBoard();
        initLobbyQR();
        updatePawnsAndStandings(false);
        renderStageFromState(gameState);
      }
    });
  }

  socket.on('connect', () => {
    bestRttMs = Infinity;
    measureHostClockOffset(3);
    joinHostRoom();
  });

  socket.on('state:sync', (state) => {
    const isFirstLoad = !gameState;
    gameState = state;
    if (isFirstLoad) {
      initSvgBoard();
      initLobbyQR();
      updatePawnsAndStandings(false);
    } else {
      updatePawnsAndStandings(true);
    }
    if (state.phase !== 'resolved') {
      renderStageFromState(state);
    }
  });

  socket.on('game:started', (data) => {
    if (data && data.state) {
      gameState = data.state;
      updatePawnsAndStandings(true);
      renderStageFromState(gameState);
    }
    window.maratonAudio.playTurnChime();
    window.maratonAudio.speakLocutora('roll', null, 360);
  });

  socket.on('dice:rolled', (data) => {
    const roll = data.diceResult || data.dice || data || {};
    window.maratonAudio.playDiceRoll();
    window.maratonAudio.speakLocutora('roll');

    diceStageCard.style.display = 'flex';
    if (topicStageCard) topicStageCard.style.display = 'none';
    triviaCardSurface.style.display = 'none';
    svgDieWrapper.classList.add('rolling');

    const catName = data.categoryName || roll.categoryName || (roll.category && roll.category.name) || 'Cultura General';
    const catColor = data.categoryColor || roll.categoryColor || (roll.category && roll.category.color) || '#dd4f19';
    const stakeKm = 1;

    setTimeout(() => {
      svgDieWrapper.classList.remove('rolling');
      renderDiePips(roll.dieRoll || roll.pips || 6);

      // Presentar materia sorteada antes de la pregunta
      diceStageCard.style.display = 'none';
      if (topicStageCard) {
        topicStageCard.style.display = 'flex';
        if (topicTitle) topicTitle.textContent = catName;
        if (topicCatDot) {
          topicCatDot.style.backgroundColor = catColor;
          topicCatDot.style.boxShadow = `0 0 16px ${catColor}`;
        }
        if (topicStake) topicStake.textContent = 'Por 1 km de avance simultáneo';
        if (topicPulseFill) {
          topicPulseFill.style.animation = 'none';
          void topicPulseFill.offsetWidth;
          topicPulseFill.style.animation = 'topicProgress 3.2s linear forwards';
        }
      }
    }, 600);
  });

  socket.on('question:new', (payload) => {
    const q = payload.question || payload;
    if (!q) return;

    window.maratonAudio.playQuestionReveal();

    if (diceStageCard) diceStageCard.style.display = 'none';
    if (topicStageCard) topicStageCard.style.display = 'none';
    if (liveLeaderboardCard) liveLeaderboardCard.style.display = 'flex';

    const teams = (gameState && gameState.teams)
      ? gameState.teams.filter(t => t.connected || t.membersCount > 0)
      : [];
    initSimulStatusBar(teams);

    const catName = q.categoryName || (q.category && q.category.name) || 'Cultura General';
    const catColor = q.categoryColor || (q.category && q.category.color) || '#dd4f19';
    const stakeKm = 1;

    populateQuestionCard({
      prompt: q.prompt || q.question,
      options: q.options,
      category: { name: catName, color: catColor },
      stakeKm: 1
    });

    syncHostQuestionTimer(q);
    // El chime de revelación de pregunta suena primero y la voz entra tras 380 ms
    window.maratonAudio.speakLocutora('question', null, 380);
  });

  socket.on('team:answered', (data) => {
    window.maratonAudio.playOptionSelect(data.optionIndex !== undefined ? data.optionIndex : 0);
    const total = data.totalTeams || data.totalCount || (gameState && gameState.teams ? gameState.teams.filter(t => t.connected || t.membersCount > 0).length : 1);
    markTeamVoteDot(data.teamId, data.answeredCount, total);
  });

  socket.on('question:resolved', (res) => {
    renderResolvedQuestionOnCard(res);
  });

  socket.on('game:victory', (data) => {
    showVictoryBanner(data.winner, data.customVoiceUrl);
  });

  function handleHostVisibilityResync() {
    if (document.visibilityState === 'hidden') return;
    if (questionDeadlineMs > 0 && gameState && gameState.phase === 'question') {
      renderHostTimerTick();
    }
    if (socket && socket.connected) {
      socket.emit('room:request_sync', { roomCode });
    }
  }

  document.addEventListener('visibilitychange', handleHostVisibilityResync);
  window.addEventListener('pageshow', handleHostVisibilityResync);
  window.addEventListener('focus', handleHostVisibilityResync);

  initSvgBoard();
  initLobbyQR();
  attemptStartStudioAudio();
});
