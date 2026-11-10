/**
 * host.js - Controlador de la Pantalla Principal del Tablero (Maratón Clásico)
 * - Pantalla 100% de visualización (sin botones de "Siguiente turno" ni controles intrusivos).
 * - Cuando un equipo selecciona una respuesta en su celular, la opción muestra explícitamente
 *   el número, color y nombre de ese equipo (ej. "Seleccionada por Rojos").
 * - La ficha negra de La Ignorancia usa un icono geométrico claro (sin la sigla "IG").
 */

document.addEventListener('DOMContentLoaded', () => {
  const socket = io();

  const urlParams = new URLSearchParams(window.location.search);
  const roomCode = (urlParams.get('room') || 'MARA').toUpperCase();

  let gameState = null;
  let timerInterval = null;
  let remainingSeconds = 30;
  let lastAnnouncedTurnKey = '';
  let masterAudioEnabled = true;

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

  const currentPositions = {
    rojo: 0,
    azul: 0,
    verde: 0,
    amarillo: 0,
    ignorancia: 0
  };

  // Referencias DOM
  const scoreboardRibbon = document.getElementById('scoreboard-ribbon');
  const btnAudioMaster = document.getElementById('btn-audio-master');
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
  const ignoranceKm = document.getElementById('ignorance-km');

  const diceStageCard = document.getElementById('dice-stage-card');
  const svgDieWrapper = document.getElementById('svg-die-wrapper');
  const diePipsLayer = document.getElementById('die-pips-layer');
  const diceInstructionTitle = document.getElementById('dice-instruction-title');
  const diceInstructionSub = document.getElementById('dice-instruction-sub');

  const triviaCardSurface = document.getElementById('trivia-card-surface');
  const qCatDot = document.getElementById('q-cat-dot');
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

  btnAudioMaster.addEventListener('click', (e) => {
    e.stopPropagation();
    const isActive = window.maratonAudio.toggleAudio();
    masterAudioEnabled = isActive;
    btnAudioMaster.textContent = isActive ? 'Audio activo' : 'Audio silenciado';
    btnAudioMaster.classList.toggle('is-muted', !isActive);
  });

  btnResetGame.addEventListener('click', () => {
    unlockAudioFromGesture();
    const shouldGoToLobby = confirm('¿Deseas volver a la sala de espera (lobby) para cambiar o agregar equipos?\n\n- Aceptar: Volver al Lobby\n- Cancelar: Reiniciar la carrera a 0 km con los equipos actuales');
    socket.emit('host:reset_game', { roomCode, toLobby: shouldGoToLobby });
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

  if (btnHostRollDice) {
    btnHostRollDice.addEventListener('click', () => {
      unlockAudioFromGesture();
      socket.emit('host:roll_dice', { roomCode });
    });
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

      if (p.isIgnorance) {
        g.innerHTML = `
          <title>Ficha Negra: La Ignorancia</title>
          <circle r="18" fill="rgba(0,0,0,0.55)" filter="url(#pawn-drop-shadow)" cy="3"/>
          <circle r="16.5" fill="#141416" stroke="#ef4444" stroke-width="2.5"/>
          <circle r="10.5" fill="#27272a" stroke="#f8f3e8" stroke-width="1.5"/>
          <circle r="4.5" fill="#ef4444"/>
        `;
      } else {
        const fontSize = String(p.token).length > 1 ? '11' : '13.5';
        g.innerHTML = `
          <title>Ficha ${p.token}: ${p.name || 'Equipo'}</title>
          <circle r="18" fill="rgba(0,0,0,0.55)" filter="url(#pawn-drop-shadow)" cy="3"/>
          <circle r="16.5" fill="#f8f3e8" stroke="#262626" stroke-width="1.5"/>
          <circle r="13.5" fill="${p.color}" stroke="#ffffff" stroke-width="1.5"/>
          <text y="5" text-anchor="middle" font-family="'Arial Black', Impact, sans-serif" font-size="${fontSize}" font-weight="900" fill="#ffffff">${p.token}</text>
        `;
      }

      pawnsLayer.appendChild(g);
    }
    return g;
  }

  function initPawnsLayer() {
    pawnsLayer.innerHTML = '';
    ensurePawnElement({
      id: 'ignorancia',
      color: '#18181b',
      token: '',
      isIgnorance: true
    });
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
    // Para 11 o más fichas: cuadrícula dinámica proporcional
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

    const pawnsData = [
      ...(gameState.teams || []).map(t => ({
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
        km: Math.min(gameState.ignorancia ? gameState.ignorancia.km : 0, 42),
        token: '',
        name: 'La Ignorancia',
        shortName: 'La Ignorancia',
        color: '#18181b',
        connected: true,
        isIgnorance: true
      }
    ];

    // Asegurar elementos SVG para todas las fichas activas
    pawnsData.forEach(p => ensurePawnElement(p));

    // Remover fichas de equipos eliminados o que no participan
    const validIds = new Set(pawnsData.map(p => `pawn-${p.id}`));
    Array.from(pawnsLayer.querySelectorAll('.board-pawn')).forEach(el => {
      if (!validIds.has(el.id)) el.remove();
    });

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
          pawnEl.setAttribute('transform', `translate(${baseCx + offset.dx}, ${baseCy + offset.dy}) scale(${offset.scale})`);
        }
      });
    });

    renderUnifiedScoreboard(pawnsData);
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

  function renderUnifiedScoreboard(pawnsData) {
    scoreboardRibbon.innerHTML = '';
    const activeTeamId = gameState.activeTeam ? gameState.activeTeam.id : (gameState.teams && gameState.teams[gameState.currentTeamIndex]?.id);

    pawnsData.forEach(p => {
      const isTurn = !p.isIgnorance && p.id === activeTeamId && gameState.phase !== 'lobby';
      const pill = document.createElement('div');
      pill.className = `score-pill ${isTurn ? 'is-active' : ''} ${p.connected && !p.isIgnorance ? 'is-connected' : ''}`;

      const tokenHtml = p.isIgnorance
        ? '<span class="score-pill-token token-ignorancia" title="Ficha Negra: La Ignorancia"></span>'
        : `<span class="score-pill-token" style="background-color: ${p.color};">${p.token}</span>`;
      const dotHtml = p.isIgnorance ? '' : '<span class="score-conn-dot" title="Estado del celular"></span>';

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
  // 4. ESTADO DE LA COLUMNA DERECHA (UN SOLO PANEL ACTIVO)
  // ========================================================
  function getActiveTeamObject() {
    if (!gameState) return { name: 'Equipo Rojo', color: '#d93829', token: '1' };
    return gameState.activeTeam || (gameState.teams ? gameState.teams[gameState.currentTeamIndex] : null) || (gameState.teams ? gameState.teams[0] : null) || { name: 'Equipo Rojo', color: '#d93829', token: '1' };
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
          lobbyTeamsList.innerHTML = connectedTeams.map(t => `
            <div class="lobby-team-chip" style="--team-col: ${t.color};">
              <span class="lobby-team-token" style="background-color: ${t.color};">${t.token}</span>
              <span class="lobby-team-name">${t.name}</span>
              <span class="lobby-team-status">Listo</span>
            </div>
          `).join('');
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

    // Fuera de lobby, mostrar la consola de turnos
    if (lobbyStageCard) lobbyStageCard.style.display = 'none';
    if (turnConsoleStage) turnConsoleStage.style.display = 'flex';

    const activeTeam = state.activeTeam || (state.teams ? state.teams[state.currentTeamIndex] : null);
    if (!activeTeam) return;

    activeTeamToken.style.backgroundColor = activeTeam.color;
    activeTeamToken.textContent = activeTeam.token || activeTeam.icon || '1';
    activeTeamName.textContent = activeTeam.name;
    activeTeamKm.textContent = `${activeTeam.km}\u00A0km`;
    ignoranceKm.textContent = `${state.ignorancia ? state.ignorancia.km : 0}\u00A0km`;

    activeTurnKicker.textContent = activeTeam.connected
      ? 'Equipo en turno · Celular conectado'
      : 'Equipo en turno · Esperando celular';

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

    if (state.phase === 'turn_start') {
      clearInterval(timerInterval);
      diceStageCard.style.display = 'flex';
      triviaCardSurface.style.display = 'none';
      svgDieWrapper.classList.remove('rolling');
      renderDiePips(5);

      diceInstructionTitle.textContent = `Turno de ${activeTeam.name}`;
      diceInstructionSub.textContent = activeTeam.connected
        ? 'Elige 1 km o 2 km y tira el dado desde el celular.'
        : 'Conecta el celular del equipo para tirar.';
    } else if (state.phase === 'dice_rolling' && state.diceResult) {
      diceStageCard.style.display = 'flex';
      triviaCardSurface.style.display = 'none';
      renderDiePips(state.diceResult.dieRoll || 6);
      diceInstructionTitle.textContent = `${state.diceResult.category.name} · ${state.diceResult.stakeKm}\u00A0km`;
      diceInstructionSub.textContent = `Abriendo tarjeta para ${activeTeam.name}...`;
    } else if (state.phase === 'question' && state.currentQuestion) {
      populateQuestionCard(state.currentQuestion, state.selectedOption, activeTeam);
    }
  }

  function populateQuestionCard(q, selectedIdx = null, activeTeam = null) {
    const teamObj = activeTeam || getActiveTeamObject();
    diceStageCard.style.display = 'none';
    triviaCardSurface.style.display = 'flex';
    triviaFeedbackFooter.style.display = 'none';

    const catColor = q.category?.color || '#dd4f19';
    qCatDot.style.backgroundColor = catColor;
    qCatName.textContent = q.category?.name || 'Cultura General';
    const stake = q.stakeKm || 2;
    qStakePill.textContent = `Por ${stake}\u00A0km`;
    qText.textContent = q.prompt || q.question;

    const letters = ['A', 'B', 'C', 'D'];
    Array.from(triviaOptionsList.children).forEach((row, idx) => {
      row.className = 'sheet-option';
      row.style.removeProperty('--selected-team-color');
      row.querySelector('.sheet-option-key').textContent = letters[idx];
      row.querySelector('.sheet-option-label').textContent = q.options[idx] || '';
      const tagEl = row.querySelector('.sheet-option-tag');
      tagEl.textContent = '';

      if (selectedIdx === idx) {
        row.classList.add('is-team-selected');
        row.style.setProperty('--selected-team-color', teamObj.color || '#d97706');
        tagEl.textContent = `Seleccionada por ${teamObj.name}`;
      }
    });
  }

  function highlightLiveTeamSelection(optionIndex, teamName, teamColor) {
    const activeTeam = getActiveTeamObject();
    const resolvedName = teamName || activeTeam.name;
    const resolvedColor = teamColor || activeTeam.color || '#d97706';

    Array.from(triviaOptionsList.children).forEach((row, idx) => {
      row.classList.remove('is-team-selected');
      const tagEl = row.querySelector('.sheet-option-tag');
      if (idx === optionIndex) {
        row.classList.add('is-team-selected');
        row.style.setProperty('--selected-team-color', resolvedColor);
        tagEl.textContent = `Seleccionada por ${resolvedName}`;
      } else {
        row.style.removeProperty('--selected-team-color');
        tagEl.textContent = '';
      }
    });
  }

  function startQuestionCountdown(seconds) {
    clearInterval(timerInterval);
    remainingSeconds = seconds;
    triviaTimerFill.style.width = '100%';
    triviaTimerFill.style.backgroundColor = '#15803d';
    triviaTimerSeconds.textContent = `${remainingSeconds}\u00A0s`;

    timerInterval = setInterval(() => {
      remainingSeconds--;
      const pct = Math.max(0, (remainingSeconds / seconds) * 100);
      triviaTimerFill.style.width = `${pct}%`;
      triviaTimerSeconds.textContent = `${Math.max(0, remainingSeconds)}\u00A0s`;

      if (remainingSeconds <= 5 && remainingSeconds > 0) {
        triviaTimerFill.style.backgroundColor = '#b91c1c';
        window.maratonAudio.playTick(true);
      } else if (remainingSeconds <= 12) {
        triviaTimerFill.style.backgroundColor = '#d97706';
      }

      if (remainingSeconds <= 0) {
        clearInterval(timerInterval);
        socket.emit('host:resolve_timeout', { roomCode });
      }
    }, 1000);
  }

  function renderResolvedQuestionOnCard(res) {
    clearInterval(timerInterval);
    diceStageCard.style.display = 'none';
    triviaCardSurface.style.display = 'flex';

    const chosenIdx = res.chosenIndex !== undefined ? res.chosenIndex : res.chosenOption;
    const correctIdx = res.correctIndex;
    const teamLabel = res.teamName || getActiveTeamObject().name;

    Array.from(triviaOptionsList.children).forEach((row, idx) => {
      row.classList.remove('is-team-selected', 'is-correct', 'is-wrong-choice');
      const tagEl = row.querySelector('.sheet-option-tag');
      tagEl.textContent = '';

      if (idx === correctIdx) {
        row.classList.add('is-correct');
        tagEl.textContent = chosenIdx === correctIdx
          ? `Seleccionada por ${teamLabel} · Correcta`
          : 'Respuesta correcta';
      } else if (idx === chosenIdx) {
        row.classList.add('is-wrong-choice');
        tagEl.textContent = `Seleccionada por ${teamLabel} · Incorrecta`;
      }
    });

    triviaFeedbackFooter.style.display = 'block';

    if (res.isCorrect) {
      window.maratonAudio.playCorrect();
      feedbackVerdict.textContent = `Respuesta correcta · Avanza ${teamLabel}`;
      feedbackVerdict.style.color = '#15803d';
      feedbackKmDelta.textContent = `+${res.kmChange || res.kmGained || 1}\u00A0km`;
      feedbackKmDelta.style.backgroundColor = '#15803d';
    } else {
      window.maratonAudio.playWrong();
      feedbackVerdict.textContent = `${teamLabel} falló · Avanza La Ignorancia`;
      feedbackVerdict.style.color = '#b91c1c';
      feedbackKmDelta.textContent = `+${res.ignoranciaGain || res.ignoranceAdvance || 1}\u00A0km La Ignorancia`;
      feedbackKmDelta.style.backgroundColor = '#b91c1c';
    }

    const nextHint = res.nextTeamName ? ` · Siguiente turno: ${res.nextTeamName}` : '';
    feedbackExplanation.textContent = `${res.explanation || ''}${nextHint}`;
  }

  function showVictoryBanner(winner) {
    clearInterval(timerInterval);
    diceStageCard.style.display = 'none';
    triviaCardSurface.style.display = 'none';
    victoryStageBanner.style.display = 'flex';

    window.maratonAudio.playFanfare();

    if (winner && (winner.type === 'team' || (winner.id && winner.id !== 'ignorancia'))) {
      const winnerName = winner.name || winner.teamName || 'El equipo ganador';
      victoryHeadline.textContent = `${winnerName} gana el Maratón`;
      victorySub.textContent = 'Cruzaron la meta de los 42 kilómetros antes que La Ignorancia.';
    } else {
      victoryHeadline.textContent = 'La Ignorancia cruzó la meta primero';
      victorySub.textContent = 'La ficha negra alcanzó el kilómetro 42.';
    }
  }

  // ========================================================
  // 5. EVENTOS SOCKET.IO
  // ========================================================
  socket.emit('host:join', { roomCode }, (res) => {
    if (res && res.success && res.state) {
      gameState = res.state;
      initSvgBoard();
      initLobbyQR();
      updatePawnsAndStandings(false);
      renderStageFromState(gameState);
    }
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
  });

  socket.on('dice:rolled', (data) => {
    const roll = data.diceResult || data.dice || {};
    const activeTeam = data.activeTeam || getActiveTeamObject();
    window.maratonAudio.playDiceRoll();

    diceStageCard.style.display = 'flex';
    triviaCardSurface.style.display = 'none';
    svgDieWrapper.classList.add('rolling');

    setTimeout(() => {
      svgDieWrapper.classList.remove('rolling');
      renderDiePips(roll.dieRoll || 6);
      const catName = roll.category?.name || roll.category || 'Cultura General';
      diceInstructionTitle.textContent = `${catName}`;
      diceInstructionSub.textContent = `Abriendo tarjeta para ${activeTeam.name}...`;
    }, 600);
  });

  socket.on('question:new', (payload) => {
    const q = payload.question || payload;
    if (!q) return;
    const activeTeam = payload.activeTeam || getActiveTeamObject();
    window.maratonAudio.playQuestionReveal();
    populateQuestionCard({
      prompt: q.prompt || q.question,
      options: q.options,
      category: q.category || q.categoryInfo,
      stakeKm: q.stakeKm || q.kmStake || payload.kmStake || 2,
      timeLimitSec: q.timeLimitSec || q.timeLimit || 30
    }, null, activeTeam);
    startQuestionCountdown(q.timeLimitSec || q.timeLimit || 30);
  });

  socket.on('team:option_selected', (data) => {
    window.maratonAudio.playOptionSelect(data.optionIndex);
    highlightLiveTeamSelection(data.optionIndex, data.teamName, data.teamColor);
  });

  socket.on('question:resolved', (res) => {
    renderResolvedQuestionOnCard(res);
  });

  socket.on('game:victory', (data) => {
    showVictoryBanner(data.winner);
  });

  initSvgBoard();
  initLobbyQR();
  attemptStartStudioAudio();
});
