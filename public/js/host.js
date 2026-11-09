/**
 * host.js - Controlador de la Pantalla Oficial del Tablero (Maratón Clásico)
 * Cero emojis. Sincronización en tiempo real con los celulares de los equipos,
 * música de fondo permanente y efectos de avance casilla por casilla.
 */

document.addEventListener('DOMContentLoaded', () => {
  const socket = io();

  const urlParams = new URLSearchParams(window.location.search);
  const roomCode = (urlParams.get('room') || 'MARA').toUpperCase();

  let gameState = null;
  let timerInterval = null;
  let remainingSeconds = 30;
  let lastAnnouncedTurnKey = '';

  // Coordenadas ortogonales de las 43 casillas (Km 0 a Km 42) en cuadrícula 7x7
  const CASILLAS_COORDS = [
    // Tramo 1: Fila inferior hacia el Oeste (0 a 6)
    { col: 6, row: 6 }, // 0: SALIDA
    { col: 5, row: 6 }, // 1
    { col: 4, row: 6 }, // 2
    { col: 3, row: 6 }, // 3
    { col: 2, row: 6 }, // 4
    { col: 1, row: 6 }, // 5: Hito 5
    { col: 0, row: 6 }, // 6: Esquina inferior-izquierda

    // Tramo 2: Columna izquierda hacia el Norte (7 a 12)
    { col: 0, row: 5 }, // 7
    { col: 0, row: 4 }, // 8
    { col: 0, row: 3 }, // 9
    { col: 0, row: 2 }, // 10: Hito 10
    { col: 0, row: 1 }, // 11
    { col: 0, row: 0 }, // 12: Esquina superior-izquierda

    // Tramo 3: Fila superior hacia el Este (13 a 18)
    { col: 1, row: 0 }, // 13
    { col: 2, row: 0 }, // 14
    { col: 3, row: 0 }, // 15: Hito 15
    { col: 4, row: 0 }, // 16
    { col: 5, row: 0 }, // 17
    { col: 6, row: 0 }, // 18: Esquina superior-derecha

    // Tramo 4: Columna derecha hacia el Sur (19 a 23)
    { col: 6, row: 1 }, // 19
    { col: 6, row: 2 }, // 20: Hito 20
    { col: 6, row: 3 }, // 21
    { col: 6, row: 4 }, // 22
    { col: 6, row: 5 }, // 23: Entrada al anillo interior

    // Tramo 5: Anillo interior inferior hacia el Oeste (24 a 28)
    { col: 5, row: 5 }, // 24
    { col: 4, row: 5 }, // 25: Hito 25
    { col: 3, row: 5 }, // 26
    { col: 2, row: 5 }, // 27
    { col: 1, row: 5 }, // 28: Esquina interior inferior-izquierda

    // Tramo 6: Anillo interior izquierdo hacia el Norte (29 a 32)
    { col: 1, row: 4 }, // 29
    { col: 1, row: 3 }, // 30: Hito 30
    { col: 1, row: 2 }, // 31
    { col: 1, row: 1 }, // 32: Esquina interior superior-izquierda

    // Tramo 7: Anillo interior superior hacia el Este (33 a 36)
    { col: 2, row: 1 }, // 33
    { col: 3, row: 1 }, // 34
    { col: 4, row: 1 }, // 35: Hito 35
    { col: 5, row: 1 }, // 36: Esquina interior superior-derecha

    // Tramo 8: Anillo interior derecho hacia el Sur (37 a 39)
    { col: 5, row: 2 }, // 37
    { col: 5, row: 3 }, // 38
    { col: 5, row: 4 }, // 39

    // Tramo 9: Recta final hacia el Oeste rumbo a la Meta (40 a 42)
    { col: 4, row: 4 }, // 40: Hito 40
    { col: 3, row: 4 }, // 41
    { col: 2, row: 4 }  // 42: META
  ];

  // Paleta impresa auténtica del tablero Maratón Clásico
  const CASILLAS_COLORS = [
    '#9aa5b1', // 0: Salida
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

  // Flechas chevron de apoyo visual (0=Oeste, 90=Norte, 180=Este, 270=Sur)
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

  const currentPositions = {
    rojo: 0,
    azul: 0,
    verde: 0,
    amarillo: 0,
    ignorancia: 0
  };

  // Referencias DOM
  const audioUnlockBanner = document.getElementById('audio-unlock-banner');
  const btnUnlockAudio = document.getElementById('btn-unlock-audio');
  const connectedTeamsStrip = document.getElementById('connected-teams-strip');
  const playUrlDisplay = document.getElementById('play-url-display');
  const btnMusicToggle = document.getElementById('btn-music-toggle');
  const btnSfxToggle = document.getElementById('btn-sfx-toggle');
  const btnResetGame = document.getElementById('btn-reset-game');
  const btnFullscreen = document.getElementById('btn-fullscreen');

  const casillasLayer = document.getElementById('casillas-layer');
  const pawnsLayer = document.getElementById('pawns-layer');
  const boardStandingsStrip = document.getElementById('board-standings-strip');

  const activeTeamPanel = document.getElementById('active-team-panel');
  const activeTeamToken = document.getElementById('active-team-token');
  const activeTurnKicker = document.getElementById('active-turn-kicker');
  const activeTeamName = document.getElementById('active-team-name');
  const activeTeamKm = document.getElementById('active-team-km');
  const ignoranceKm = document.getElementById('ignorance-km');

  const diceStageCard = document.getElementById('dice-stage-card');
  const dicePhasePill = document.getElementById('dice-phase-pill');
  const svgDieWrapper = document.getElementById('svg-die-wrapper');
  const diePipsLayer = document.getElementById('die-pips-layer');
  const diceInstructionTitle = document.getElementById('dice-instruction-title');
  const diceInstructionSub = document.getElementById('dice-instruction-sub');
  const btnBoardRollFallback = document.getElementById('btn-board-roll-fallback');

  const triviaCardSurface = document.getElementById('trivia-card-surface');
  const triviaCardHeader = document.getElementById('trivia-card-header');
  const qCatCode = document.getElementById('q-cat-code');
  const qCatName = document.getElementById('q-cat-name');
  const qStakePill = document.getElementById('q-stake-pill');
  const triviaTimerFill = document.getElementById('trivia-timer-fill');
  const triviaTimerSeconds = document.getElementById('trivia-timer-seconds');
  const qText = document.getElementById('q-text');
  const triviaOptionsList = document.getElementById('trivia-options-list');
  const triviaFeedbackFooter = document.getElementById('trivia-feedback-footer');
  const feedbackVerdict = document.getElementById('feedback-verdict');
  const feedbackKmDelta = document.getElementById('feedback-km-delta');
  const feedbackExplanation = document.getElementById('feedback-explanation');
  const btnNextTurnNow = document.getElementById('btn-next-turn-now');

  const victoryStageBanner = document.getElementById('victory-stage-banner');
  const victoryHeadline = document.getElementById('victory-headline');
  const victorySub = document.getElementById('victory-sub');
  const btnNewMatch = document.getElementById('btn-new-match');

  playUrlDisplay.textContent = `${window.location.host}/play.html`;
  playUrlDisplay.href = `/play.html?room=${roomCode}`;

  // ========================================================
  // 1. GESTIÓN DE MÚSICA DE FONDO PERMANENTE Y AUDIO
  // ========================================================
  function attemptStartStudioAudio() {
    window.maratonAudio.startBackgroundMusic();
    setTimeout(() => {
      if (!window.maratonAudio.isAudioUnlocked()) {
        audioUnlockBanner.classList.add('visible');
      } else {
        audioUnlockBanner.classList.remove('visible');
      }
    }, 250);
  }

  function unlockAudioFromGesture() {
    window.maratonAudio.unlockAndStartMusic();
    audioUnlockBanner.classList.remove('visible');
  }

  document.addEventListener('pointerdown', () => {
    if (!window.maratonAudio.isAudioUnlocked()) {
      unlockAudioFromGesture();
    }
  }, { passive: true });

  btnUnlockAudio.addEventListener('click', unlockAudioFromGesture);

  btnMusicToggle.addEventListener('click', () => {
    unlockAudioFromGesture();
    const musicOn = window.maratonAudio.toggleBackgroundMusic();
    btnMusicToggle.textContent = musicOn ? 'Música: ACTIVA' : 'Música: PAUSADA';
  });

  btnSfxToggle.addEventListener('click', () => {
    unlockAudioFromGesture();
    const sfxOn = window.maratonAudio.toggle();
    btnSfxToggle.textContent = sfxOn ? 'Efectos: ACTIVOS' : 'Efectos: SILENCIADOS';
  });

  btnFullscreen.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  });

  btnResetGame.addEventListener('click', () => {
    socket.emit('host:reset_game', { roomCode });
  });

  btnNewMatch.addEventListener('click', () => {
    socket.emit('host:reset_game', { roomCode });
  });

  // ========================================================
  // 2. CONSTRUCCIÓN DEL TABLERO ESPIRAL SVG (42 KM)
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

  function initPawnsLayer() {
    pawnsLayer.innerHTML = '';

    const pawnConfigs = [
      { id: 'rojo', color: '#d93829', token: '1' },
      { id: 'azul', color: '#1d63b8', token: '2' },
      { id: 'verde', color: '#1b8a4b', token: '3' },
      { id: 'amarillo', color: '#d99316', token: '4' },
      { id: 'ignorancia', color: '#18181b', token: 'IG', isIgnorance: true }
    ];

    pawnConfigs.forEach(cfg => {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('id', `pawn-${cfg.id}`);
      g.setAttribute('class', 'board-pawn');

      const coord = CASILLAS_COORDS[0];
      const cx = coord.col * 100 + 50;
      const cy = coord.row * 100 + 56;
      g.setAttribute('transform', `translate(${cx}, ${cy})`);

      if (cfg.isIgnorance) {
        g.innerHTML = `
          <circle r="18" fill="rgba(0,0,0,0.55)" filter="url(#pawn-drop-shadow)" cy="3"/>
          <circle r="16.5" fill="#18181b" stroke="#d93829" stroke-width="2.5"/>
          <circle r="12.5" fill="#27272a" stroke="#f8f3e8" stroke-width="1"/>
          <text y="4.5" text-anchor="middle" font-family="'Arial Black', sans-serif" font-size="11.5" font-weight="900" fill="#f8f3e8" letter-spacing="0.5">IG</text>
        `;
      } else {
        g.innerHTML = `
          <circle r="18" fill="rgba(0,0,0,0.55)" filter="url(#pawn-drop-shadow)" cy="3"/>
          <circle r="16.5" fill="#f8f3e8" stroke="#262626" stroke-width="1.5"/>
          <circle r="13.5" fill="${cfg.color}" stroke="#ffffff" stroke-width="1.5"/>
          <text y="5" text-anchor="middle" font-family="'Arial Black', sans-serif" font-size="13.5" font-weight="900" fill="#ffffff">${cfg.token}</text>
        `;
      }

      pawnsLayer.appendChild(g);
    });
  }

  function getPawnOffsets(indexInTile, totalInTile) {
    if (totalInTile <= 1) return { dx: 0, dy: 0 };
    if (totalInTile === 2) return [{ dx: -17, dy: 0 }, { dx: 17, dy: 0 }][indexInTile];
    if (totalInTile === 3) return [{ dx: -16, dy: -12 }, { dx: 16, dy: -12 }, { dx: 0, dy: 15 }][indexInTile];
    if (totalInTile === 4) return [{ dx: -17, dy: -16 }, { dx: 17, dy: -16 }, { dx: -17, dy: 16 }, { dx: 17, dy: 16 }][indexInTile];
    return [
      { dx: -20, dy: -13 },
      { dx: 20, dy: -13 },
      { dx: -20, dy: 16 },
      { dx: 20, dy: 16 },
      { dx: 0, dy: 2 }
    ][indexInTile];
  }

  async function updatePawnsAndStandings(shouldAnimate = false) {
    if (!gameState) return;

    const pawnsData = [
      ...gameState.teams.map(t => ({
        id: t.id,
        km: Math.min(t.km, 42),
        token: t.token || t.icon || '1',
        name: t.name,
        shortName: t.shortName || t.name,
        color: t.color,
        connected: Boolean(t.connected),
        isIgnorance: false
      })),
      {
        id: 'ignorancia',
        km: Math.min(gameState.ignorancia.km, 42),
        token: 'IG',
        name: 'La Ignorancia',
        shortName: 'Ignorancia',
        color: '#d93829',
        connected: true,
        isIgnorance: true
      }
    ];

    if (shouldAnimate) {
      for (const p of pawnsData) {
        const prev = currentPositions[p.id] || 0;
        const next = p.km;
        if (next > prev) {
          await animatePawnHopSequence(p.id, prev, next, p.isIgnorance);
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
          pawnEl.setAttribute('transform', `translate(${baseCx + offset.dx}, ${baseCy + offset.dy})`);
        }
      });
    });

    renderConnectedTeamsHeader(gameState.teams);
    renderStandingsStrip(pawnsData);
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

      if (isIgnorance) {
        window.maratonAudio.playIgnoranceStomp();
      } else {
        window.maratonAudio.playStepHop(stepCount);
      }
      stepCount++;

      await new Promise(r => setTimeout(r, 230));

      if (casillaEl) casillaEl.classList.remove('casilla-active-hop');
      pawnEl.classList.remove('pawn-hopping');
    }
  }

  function renderConnectedTeamsHeader(teams) {
    connectedTeamsStrip.innerHTML = '';
    teams.forEach(t => {
      const pill = document.createElement('div');
      pill.className = `team-conn-pill ${t.connected ? 'is-connected' : ''}`;
      pill.style.borderColor = t.connected ? t.color : 'rgba(255,255,255,0.16)';
      pill.innerHTML = `
        <span class="team-conn-dot"></span>
        <span>${t.shortName || t.name}</span>
      `;
      connectedTeamsStrip.appendChild(pill);
    });
  }

  function renderStandingsStrip(pawnsData) {
    boardStandingsStrip.innerHTML = '';
    const activeTeamId = gameState.activeTeam ? gameState.activeTeam.id : gameState.teams[gameState.currentTeamIndex]?.id;

    pawnsData.forEach(p => {
      const isTurn = !p.isIgnorance && p.id === activeTeamId;
      const card = document.createElement('div');
      card.className = `standing-card ${isTurn ? 'is-active-turn' : ''}`;
      card.style.borderLeftColor = p.color;

      const tokenBg = p.isIgnorance ? '#18181b' : p.color;
      card.innerHTML = `
        <div class="standing-left">
          <span class="standing-token" style="background: ${tokenBg};">${p.token}</span>
          <span class="standing-name">${p.shortName}</span>
        </div>
        <span class="standing-km">${p.km} KM</span>
      `;
      boardStandingsStrip.appendChild(card);
    });
  }

  // ========================================================
  // 3. RENDERIZADO DE DADO SVG (PUNTOS DE 1 A 6)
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
      const fill = (faceNumber === 1 || (faceNumber === 5 && cx === 50 && cy === 50)) ? '#dd4f19' : '#171917';
      const r = faceNumber === 1 ? 12 : 8;
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`;
    }).join('');
  }

  // ========================================================
  // 4. SINCRONIZACIÓN DE EQUIPO EN TURNO Y PREGUNTA ACTUAL
  // ========================================================
  function renderStageFromState(state) {
    const activeTeam = state.activeTeam || state.teams[state.currentTeamIndex];
    if (!activeTeam) return;

    // Actualizar panel del equipo actual
    activeTeamPanel.style.borderLeftColor = activeTeam.color;
    activeTeamToken.style.background = activeTeam.color;
    activeTeamToken.textContent = activeTeam.token || activeTeam.icon || '1';
    activeTeamName.textContent = activeTeam.name;
    activeTeamKm.textContent = `${activeTeam.km} KM`;
    ignoranceKm.textContent = `${state.ignorancia.km} KM`;

    const connStatus = activeTeam.connected ? 'CELULAR CONECTADO EN VIVO' : 'ESPERANDO CONEXIÓN DEL CELULAR';
    activeTurnKicker.textContent = `EQUIPO EN TURNO • ${connStatus}`;

    // Avisar sonoramente cuando inicia un nuevo turno
    const turnKey = `${state.roundNumber}-${activeTeam.id}-${state.phase}`;
    if (state.phase === 'turn_start' && turnKey !== lastAnnouncedTurnKey) {
      lastAnnouncedTurnKey = turnKey;
      window.maratonAudio.playTurnChime();
    }

    if (state.status === 'finished' || state.phase === 'game_over') {
      showVictoryBanner(state.winner);
      return;
    }

    victoryStageBanner.style.display = 'none';
    triviaCardSurface.style.display = 'flex';

    if (state.phase === 'turn_start') {
      clearInterval(timerInterval);
      diceStageCard.style.display = 'block';
      triviaFeedbackFooter.style.display = 'none';
      svgDieWrapper.classList.remove('rolling');
      renderDiePips(5);

      dicePhasePill.textContent = 'TURNO LISTO PARA LANZAR EL DADO';
      diceInstructionTitle.textContent = `Esperando que ${activeTeam.name} presione "GIRAR EL DADO" en su celular`;
      diceInstructionSub.textContent = activeTeam.connected
        ? 'El botón de lanzamiento ya está habilitado en el celular del equipo.'
        : `Conecta el celular del equipo en ${window.location.host}/play.html o usa el botón de abajo.`;

      // Tarjeta de pregunta en estado de espera limpia
      triviaCardHeader.style.background = '#244b32';
      qCatCode.textContent = 'EN ESPERA';
      qCatName.textContent = `Turno de ${activeTeam.shortName || activeTeam.name}`;
      qStakePill.textContent = 'GIRA EL DADO';
      triviaTimerFill.style.width = '100%';
      triviaTimerSeconds.textContent = '--';
      qText.textContent = `En cuanto ${activeTeam.name} presione "GIRAR EL DADO" desde su celular, se sorteará la categoría, los kilómetros en disputa y se abrirá aquí la pregunta oficial.`;

      const letters = ['A', 'B', 'C', 'D'];
      Array.from(triviaOptionsList.children).forEach((row, idx) => {
        row.className = 'trivia-option-row';
        row.querySelector('.trivia-option-letter').textContent = letters[idx];
        row.querySelector('.trivia-option-text').textContent = `Opción ${letters[idx]}`;
        row.querySelector('.trivia-option-status').textContent = '';
      });
    } else if (state.phase === 'dice_rolling' && state.diceResult) {
      diceStageCard.style.display = 'block';
      renderDiePips(state.diceResult.dieRoll || 6);
      dicePhasePill.textContent = `DADO LANZADO • CARA ${state.diceResult.dieRoll}`;
      diceInstructionTitle.textContent = `${state.diceResult.category.name} • Por ${state.diceResult.stakeKm} KM`;
      diceInstructionSub.textContent = 'Abriendo tarjeta de pregunta en pantalla y en el celular del equipo...';
    } else if (state.phase === 'question' && state.currentQuestion) {
      populateQuestionCard(state.currentQuestion, state.selectedOption);
    }
  }

  function populateQuestionCard(q, selectedIdx = null) {
    diceStageCard.style.display = 'none';
    triviaFeedbackFooter.style.display = 'none';

    const catColor = q.category?.color || '#dd4f19';
    triviaCardHeader.style.background = catColor;
    qCatCode.textContent = q.category?.code || 'MARATÓN';
    qCatName.textContent = q.category?.name || 'Cultura General';
    qStakePill.textContent = `POR ${q.stakeKm || 2} ${q.stakeKm === 1 ? 'KILÓMETRO' : 'KILÓMETROS'}`;
    qText.textContent = q.prompt;

    const letters = ['A', 'B', 'C', 'D'];
    Array.from(triviaOptionsList.children).forEach((row, idx) => {
      row.className = 'trivia-option-row';
      row.querySelector('.trivia-option-letter').textContent = letters[idx];
      row.querySelector('.trivia-option-text').textContent = q.options[idx] || '';
      const statusEl = row.querySelector('.trivia-option-status');
      statusEl.textContent = '';

      if (selectedIdx === idx) {
        row.classList.add('is-team-selected');
        statusEl.textContent = 'SELECCIONADA POR EL EQUIPO';
      }
    });
  }

  function highlightLiveTeamSelection(optionIndex, teamName) {
    Array.from(triviaOptionsList.children).forEach((row, idx) => {
      row.classList.remove('is-team-selected');
      const statusEl = row.querySelector('.trivia-option-status');
      if (idx === optionIndex) {
        row.classList.add('is-team-selected');
        statusEl.textContent = `SELECCIÓN DE ${(teamName || 'EQUIPO').toUpperCase()}`;
      } else {
        statusEl.textContent = '';
      }
    });
  }

  function startQuestionCountdown(seconds) {
    clearInterval(timerInterval);
    remainingSeconds = seconds;
    triviaTimerFill.style.width = '100%';
    triviaTimerFill.style.backgroundColor = '#15803d';
    triviaTimerSeconds.textContent = `${remainingSeconds}s`;

    timerInterval = setInterval(() => {
      remainingSeconds--;
      const pct = Math.max(0, (remainingSeconds / seconds) * 100);
      triviaTimerFill.style.width = `${pct}%`;
      triviaTimerSeconds.textContent = `${Math.max(0, remainingSeconds)}s`;

      if (remainingSeconds <= 5 && remainingSeconds > 0) {
        triviaTimerFill.style.backgroundColor = '#b91c1c';
        window.maratonAudio.playTick(true);
      } else if (remainingSeconds <= 12) {
        triviaTimerFill.style.backgroundColor = '#d97706';
      }

      if (remainingSeconds <= 0) {
        clearInterval(timerInterval);
      }
    }, 1000);
  }

  function renderResolvedQuestionOnCard(res) {
    clearInterval(timerInterval);
    diceStageCard.style.display = 'none';

    const chosenIdx = res.chosenIndex !== undefined ? res.chosenIndex : res.winningOption;
    const correctIdx = res.correctIndex;

    Array.from(triviaOptionsList.children).forEach((row, idx) => {
      row.classList.remove('is-team-selected', 'is-correct', 'is-wrong-choice');
      const statusEl = row.querySelector('.trivia-option-status');
      statusEl.textContent = '';

      if (idx === correctIdx) {
        row.classList.add('is-correct');
        statusEl.textContent = chosenIdx === correctIdx ? 'RESPUESTA DEL EQUIPO • CORRECTA' : 'RESPUESTA CORRECTA';
      } else if (idx === chosenIdx) {
        row.classList.add('is-wrong-choice');
        statusEl.textContent = 'SELECCIÓN INCORRECTA';
      }
    });

    triviaFeedbackFooter.style.display = 'block';

    if (res.isCorrect) {
      window.maratonAudio.playCorrect();
      feedbackVerdict.textContent = `RESPUESTA CORRECTA — AVANZA ${(res.teamName || 'EL EQUIPO').toUpperCase()}`;
      feedbackVerdict.style.color = '#15803d';
      feedbackKmDelta.textContent = `+${res.kmChange || res.kmGained || 1} KM`;
      feedbackKmDelta.style.background = '#15803d';
    } else {
      window.maratonAudio.playWrong();
      feedbackVerdict.textContent = 'RESPUESTA INCORRECTA — AVANZA LA IGNORANCIA';
      feedbackVerdict.style.color = '#b91c1c';
      feedbackKmDelta.textContent = `+${res.ignoranciaGain || res.ignoranceAdvance || 1} KM IGNORANCIA`;
      feedbackKmDelta.style.background = '#b91c1c';
    }

    feedbackExplanation.textContent = res.explanation || '';
  }

  function showVictoryBanner(winner) {
    clearInterval(timerInterval);
    diceStageCard.style.display = 'none';
    triviaCardSurface.style.display = 'none';
    victoryStageBanner.style.display = 'block';

    window.maratonAudio.playFanfare();

    if (winner && (winner.type === 'team' || (winner.id && winner.id !== 'ignorancia'))) {
      const winnerName = winner.name || winner.teamName || 'El Equipo Ganador';
      victoryHeadline.textContent = `${winnerName.toUpperCase()} GANA EL MARATÓN`;
      victorySub.textContent = 'Cruzaron la meta de los 42 kilómetros antes que La Ignorancia.';
    } else {
      victoryHeadline.textContent = 'LA IGNORANCIA CRUZÓ LA META PRIMERO';
      victorySub.textContent = 'La ficha negra alcanzó el kilómetro 42. Presiona "Iniciar Nueva Partida" para la revancha.';
    }
  }

  // ========================================================
  // 5. EVENTOS DE SOCKET.IO EN TIEMPO REAL
  // ========================================================
  socket.emit('host:join', { roomCode }, (res) => {
    if (res && res.success && res.state) {
      gameState = res.state;
      initSvgBoard();
      updatePawnsAndStandings(false);
      renderStageFromState(gameState);
    }
  });

  socket.on('state:sync', (state) => {
    const isFirstLoad = !gameState;
    gameState = state;
    if (isFirstLoad) {
      initSvgBoard();
      updatePawnsAndStandings(false);
    } else {
      updatePawnsAndStandings(true);
    }
    if (state.phase !== 'resolved') {
      renderStageFromState(state);
    }
  });

  socket.on('dice:rolled', (data) => {
    const roll = data.diceResult || data.dice || {};
    window.maratonAudio.playDiceRoll();

    diceStageCard.style.display = 'block';
    svgDieWrapper.classList.add('rolling');
    dicePhasePill.textContent = 'GIRANDO EL DADO...';

    setTimeout(() => {
      svgDieWrapper.classList.remove('rolling');
      renderDiePips(roll.dieRoll || 6);
      const catName = roll.category?.name || roll.category || 'Cultura General';
      const stake = roll.stakeKm || roll.km || 2;
      dicePhasePill.textContent = `RESULTADO DEL DADO: ${roll.dieRoll || stake}`;
      diceInstructionTitle.textContent = `${catName} — Por ${stake} ${stake === 1 ? 'Kilómetro' : 'Kilómetros'}`;
      diceInstructionSub.textContent = 'Mostrando pregunta en el tablero y en el celular del equipo...';
    }, 620);
  });

  function handleQuestionOpened(payload) {
    const q = payload.question;
    if (!q) return;
    window.maratonAudio.playQuestionReveal();
    populateQuestionCard({
      prompt: q.prompt || q.question,
      options: q.options,
      category: q.category,
      stakeKm: q.stakeKm || payload.kmStake || 2,
      timeLimitSec: q.timeLimitSec || q.timeLimit || 30
    }, null);
    startQuestionCountdown(q.timeLimitSec || q.timeLimit || 30);
  }

  socket.on('question:new', handleQuestionOpened);

  // Interacción en vivo cuando el equipo toca una opción en su celular
  socket.on('team:option_selected', (data) => {
    window.maratonAudio.playOptionSelect(data.optionIndex);
    highlightLiveTeamSelection(data.optionIndex, data.teamShortName || data.teamName);
  });

  // Resolución cuando el equipo confirma su respuesta en el celular
  socket.on('question:resolved', (res) => {
    renderResolvedQuestionOnCard(res);
  });

  socket.on('game:victory', (data) => {
    showVictoryBanner(data.winner);
  });

  // Botones de apoyo en el tablero
  function triggerFallbackRoll() {
    unlockAudioFromGesture();
    socket.emit('host:roll_dice', { roomCode });
  }

  svgDieWrapper.addEventListener('click', triggerFallbackRoll);
  btnBoardRollFallback.addEventListener('click', triggerFallbackRoll);

  btnNextTurnNow.addEventListener('click', () => {
    unlockAudioFromGesture();
    socket.emit('turn:next', { roomCode });
  });

  // Inicializar tablero y música al cargar
  initSvgBoard();
  attemptStartStudioAudio();
});
