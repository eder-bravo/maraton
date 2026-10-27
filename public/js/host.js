/**
 * host.js - Lógica del Tablero Espiral Clásico de Maratón y Escenario de Juego
 * Pantalla Principal para Proyector / Smart TV
 */

document.addEventListener('DOMContentLoaded', () => {
  const socket = io();

  const urlParams = new URLSearchParams(window.location.search);
  const roomCode = (urlParams.get('room') || 'MARA').toUpperCase();

  let gameState = null;
  let timerInterval = null;
  let remainingSeconds = 30;

  // Coordenadas ortogonales estrictas de la espiral de 43 casillas (0 a 42)
  // en una cuadrícula de 7x7 (viewBox 0 0 700 700)
  const CASILLAS_COORDS = [
    // 0 a 6 (Fila inferior, avanzando al Oeste desde la esquina derecha)
    { col: 6, row: 6 }, // 0: Salida
    { col: 5, row: 6 }, // 1
    { col: 4, row: 6 }, // 2
    { col: 3, row: 6 }, // 3
    { col: 2, row: 6 }, // 4
    { col: 1, row: 6 }, // 5: Km 5
    { col: 0, row: 6 }, // 6: Esquina inferior-izq

    // 7 a 12 (Columna izquierda, avanzando al Norte)
    { col: 0, row: 5 }, // 7
    { col: 0, row: 4 }, // 8
    { col: 0, row: 3 }, // 9
    { col: 0, row: 2 }, // 10: Km 10
    { col: 0, row: 1 }, // 11
    { col: 0, row: 0 }, // 12: Esquina superior-izq

    // 13 a 18 (Fila superior, avanzando al Este)
    { col: 1, row: 0 }, // 13
    { col: 2, row: 0 }, // 14
    { col: 3, row: 0 }, // 15: Km 15
    { col: 4, row: 0 }, // 16
    { col: 5, row: 0 }, // 17
    { col: 6, row: 0 }, // 18: Esquina superior-der

    // 19 a 23 (Columna derecha, avanzando al Sur hacia el bucle interior)
    { col: 6, row: 1 }, // 19
    { col: 6, row: 2 }, // 20: Km 20
    { col: 6, row: 3 }, // 21
    { col: 6, row: 4 }, // 22
    { col: 6, row: 5 }, // 23

    // 24 a 28 (Bucle interior 1, fila inferior al Oeste)
    { col: 5, row: 5 }, // 24
    { col: 4, row: 5 }, // 25: Km 25
    { col: 3, row: 5 }, // 26
    { col: 2, row: 5 }, // 27
    { col: 1, row: 5 }, // 28: Esquina bucle int-izq

    // 29 a 32 (Bucle interior 1, columna izquierda al Norte)
    { col: 1, row: 4 }, // 29
    { col: 1, row: 3 }, // 30: Km 30
    { col: 1, row: 2 }, // 31
    { col: 1, row: 1 }, // 32: Esquina bucle int-sup-izq

    // 33 a 36 (Bucle interior 1, fila superior al Este)
    { col: 2, row: 1 }, // 33
    { col: 3, row: 1 }, // 34
    { col: 4, row: 1 }, // 35: Km 35
    { col: 5, row: 1 }, // 36: Esquina bucle int-sup-der

    // 37 a 39 (Bucle interior 1, columna derecha al Sur)
    { col: 5, row: 2 }, // 37
    { col: 5, row: 3 }, // 38
    { col: 5, row: 4 }, // 39

    // 40 a 42 (Recta final al Oeste hacia la meta)
    { col: 4, row: 4 }, // 40: Km 40
    { col: 3, row: 4 }, // 41
    { col: 2, row: 4 }  // 42: 🏁 META (Bandera a cuadros junto a la plaza central)
  ];

  // Paleta de colores idéntica al tablero físico de Maratón
  const CASILLAS_COLORS = [
    '#94a3b8', // 0: Salida (Plateado)
    '#ea580c', '#eab308', '#708824', '#ea580c', '#ea580c', // 1-5 (5: Naranja)
    '#eab308', '#708824', '#facc15', // 6-8 (8: Esquina Amarilla)
    '#ea580c', '#708824', '#eab308', '#ea580c', '#708824', '#facc15', // 9-14 (10: Verde, 14: Esquina)
    '#eab308', '#708824', '#ea580c', '#facc15', // 15-18 (15: Amarillo, 18: Esquina)
    '#708824', '#ea580c', '#eab308', '#708824', '#ea580c', // 19-23 (20: Naranja)
    '#708824', '#708824', '#ea580c', '#eab308', '#facc15', // 24-28 (25: Verde, 28: Esquina)
    '#708824', '#eab308', '#708824', '#facc15', // 29-32 (30: Amarillo, 32: Esquina)
    '#708824', '#ea580c', '#ea580c', '#facc15', // 33-36 (35: Naranja, 36: Esquina)
    '#708824', '#eab308', '#ea580c', // 37-39
    '#eab308', '#ea580c', // 40-41 (40: Amarillo)
    'checkered' // 42: Meta Ajedrezada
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

  // Flechas direccionales estratégicas en casillas clave (grados de rotación horaria)
  // 0 = izquierda ◀, 90 = arriba ▲, 180 = derecha ▶, 270 = abajo ▼
  const CASILLAS_ARROWS = {
    2: 0,    // left ◀
    4: 0,    // left ◀
    6: 90,   // up ▲ (esquina exterior inferior-izq)
    8: 90,   // up ▲
    12: 180, // right ▶ (esquina exterior superior-izq)
    14: 180, // right ▶
    17: 180, // right ▶
    18: 270, // down ▼ (esquina exterior superior-der)
    21: 270, // down ▼
    23: 0,   // left ◀ (entrada a la espiral interna)
    26: 0,   // left ◀
    28: 90,  // up ▲ (esquina interna inferior-izq)
    31: 90,  // up ▲
    32: 180, // right ▶ (esquina interna superior-izq)
    34: 180, // right ▶
    36: 270, // down ▼ (esquina interna superior-der)
    38: 270, // down ▼
    39: 0,   // left ◀
    41: 0    // left ◀ (recta final directo a la meta 🏁)
  };

  // Posiciones registradas de cada ficha para animar saltos casilla por casilla
  const currentPositions = {
    rojo: 0,
    azul: 0,
    verde: 0,
    amarillo: 0,
    ignorancia: 0
  };

  // Elementos DOM
  const pinDisplay = document.getElementById('pin-display');
  const lobbyPinText = document.getElementById('lobby-pin-text');
  const joinUrlText = document.getElementById('join-url-text');
  const raceHeadlineTicker = document.getElementById('race-headline-ticker');
  const boardDistanceBadge = document.getElementById('board-distance-badge');
  const casillasLayer = document.getElementById('casillas-layer');
  const pawnsLayer = document.getElementById('pawns-layer');
  const boardScoreboardBar = document.getElementById('board-scoreboard-bar');

  const lobbyView = document.getElementById('lobby-view');
  const gameView = document.getElementById('game-view');
  const lobbyTeamsGrid = document.getElementById('lobby-teams-grid');

  const turnBanner = document.getElementById('turn-banner');
  const turnTeamIcon = document.getElementById('turn-team-icon');
  const turnTeamName = document.getElementById('turn-team-name');
  const turnVoceroName = document.getElementById('turn-vocero-name');
  const diceCube = document.getElementById('dice-cube');
  const diceCategoryTitle = document.getElementById('dice-category-title');
  const diceKmSubtitle = document.getElementById('dice-km-subtitle');
  const btnRollDice = document.getElementById('btn-roll-dice');
  const btnTriggerQuestion = document.getElementById('btn-trigger-question');
  const btnStartGame = document.getElementById('btn-start-game');

  const qCategoryBadge = document.getElementById('q-category-badge');
  const qKmStake = document.getElementById('q-km-stake');
  const qText = document.getElementById('q-text');
  const timerBarFill = document.getElementById('timer-bar-fill');
  const optionsGrid = document.getElementById('options-grid');

  const resolutionOverlay = document.getElementById('resolution-overlay');
  const resBanner = document.getElementById('res-banner');
  const resSubtitle = document.getElementById('res-subtitle');
  const resExplanation = document.getElementById('res-explanation');
  const btnNextTurn = document.getElementById('btn-next-turn');

  const victoryOverlay = document.getElementById('victory-overlay');
  const victoryTitle = document.getElementById('victory-title');
  const victorySubtitle = document.getElementById('victory-subtitle');
  const victorySquad = document.getElementById('victory-squad');

  const qrModal = document.getElementById('qr-modal');
  const btnShowQr = document.getElementById('btn-show-qr');
  const btnCloseQr = document.getElementById('btn-close-qr');
  const qrcodeCanvas = document.getElementById('qrcode-canvas');
  const qrModalUrl = document.getElementById('qr-modal-url');

  const btnAudioToggle = document.getElementById('btn-audio-toggle');
  const btnFullscreen = document.getElementById('btn-fullscreen');

  // Inicializar UI
  pinDisplay.textContent = roomCode;
  lobbyPinText.textContent = roomCode;
  const playUrl = `${window.location.origin}/play.html?room=${roomCode}`;
  joinUrlText.textContent = `${window.location.host}/play.html`;
  qrModalUrl.textContent = playUrl;

  if (typeof QRCode !== 'undefined') {
    new QRCode(qrcodeCanvas, {
      text: playUrl,
      width: 200,
      height: 200,
      colorDark: '#0f172a',
      colorLight: '#ffffff'
    });
  }

  // ========================================================
  // 🎲 1. CONSTRUCCIÓN DEL TABLERO ESPIRAL SVG DE MARATÓN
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
        // Casilla 0: Salida con texto en la parte superior y flechas en el centro
        g.innerHTML = `
          <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="#94a3b8" stroke="#059669" stroke-width="2.5"/>
          <text x="${cx}" y="${y + 22}" text-anchor="middle" font-family="'Arial Black', sans-serif" font-weight="900" font-size="13" fill="#0f172a" letter-spacing="1">SALIDA</text>
          <g transform="translate(${cx}, ${cy - 2})">
            <path d="M 10 -10 L -4 0 L 10 10 M 20 -10 L 6 0 L 20 10" fill="none" stroke="#1e293b" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
          </g>
        `;
      } else if (i === 42) {
        // Casilla 42: Meta Ajedrezada
        g.innerHTML = `
          <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="url(#checkers-pattern)" stroke="#fbbf24" stroke-width="4"/>
          <rect x="${x + 6}" y="${y + 28}" width="${w - 12}" height="${h - 56}" rx="6" fill="rgba(0,0,0,0.88)" stroke="#fbbf24" stroke-width="1.5"/>
          <text x="${cx}" y="${y + 54}" text-anchor="middle" font-family="'Arial Black', sans-serif" font-weight="900" font-size="18" fill="#fbbf24">🏁 META</text>
        `;
      } else {
        // Casillas intermedias con paleta clásica
        const color = CASILLAS_COLORS[i];
        let content = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${color}" stroke="#062211" stroke-width="2"/>`;

        if (MILESTONES[i]) {
          // Hitos kilométricos numéricos (5, 10, 15, 20...)
          const num = MILESTONES[i];
          content += `
            <text x="${cx}" y="${y + 64}" text-anchor="middle" font-family="'Arial Black', sans-serif" font-weight="900" font-size="44" fill="#ffffff" filter="drop-shadow(0 3px 6px rgba(0,0,0,0.6))">${num}</text>
          `;
        } else if (CASILLAS_ARROWS[i] !== undefined) {
          // Flechas de apoyo visual para guiar la dirección de avance
          const deg = CASILLAS_ARROWS[i];
          content += `
            <g class="tile-arrow" transform="translate(${cx}, ${cy}) rotate(${deg})">
              <path d="M 6 -14 L -8 0 L 6 14" fill="none" stroke="rgba(255,255,255,0.85)" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" filter="drop-shadow(0 2px 4px rgba(0,0,0,0.4))"/>
              <path d="M 18 -14 L 4 0 L 18 14" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
            </g>
          `;
        }
        g.innerHTML = content;
      }

      casillasLayer.appendChild(g);
    });

    initPawnsLayer();
  }

  // Inicializar capa de peones SVG
  function initPawnsLayer() {
    pawnsLayer.innerHTML = '';

    const pawnConfigs = [
      { id: 'rojo', color: '#ef4444', icon: '🦅', name: 'Los Halcones' },
      { id: 'azul', color: '#3b82f6', icon: '🛡️', name: 'Los Titanes' },
      { id: 'verde', color: '#10b981', icon: '🐆', name: 'Los Jaguares' },
      { id: 'amarillo', color: '#f59e0b', icon: '⚡', name: 'Los Rayos' },
      { id: 'ignorancia', color: '#0f172a', icon: '💀', name: 'La Ignorancia', isIgnorance: true }
    ];

    pawnConfigs.forEach(cfg => {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('id', `pawn-${cfg.id}`);
      g.setAttribute('class', `board-pawn ${cfg.isIgnorance ? 'ignorancia-pawn' : ''}`);

      // Posición inicial en Km 0 (Salida)
      const coord = CASILLAS_COORDS[0];
      const cx = coord.col * 100 + 50;
      const cy = coord.row * 100 + 56;
      g.setAttribute('transform', `translate(${cx}, ${cy})`);

      if (cfg.isIgnorance) {
        g.innerHTML = `
          <circle r="19" fill="rgba(239, 68, 68, 0.35)" filter="url(#pawn-drop-shadow)"/>
          <circle r="17" fill="#000000" stroke="#ef4444" stroke-width="2.5"/>
          <circle r="13" fill="#090d16" stroke="#450a0a" stroke-width="1"/>
          <path d="M -10 -4 A 10 10 0 0 1 10 -4 A 11 6 0 0 0 -10 -4 Z" fill="rgba(255,255,255,0.3)"/>
          <text y="5" text-anchor="middle" font-size="14" font-weight="900" fill="#ffffff">💀</text>
        `;
      } else {
        g.innerHTML = `
          <circle r="18" fill="rgba(0,0,0,0.5)" filter="url(#pawn-drop-shadow)" cy="3"/>
          <circle r="17" fill="#facc15" stroke="#78350f" stroke-width="1.5"/>
          <circle r="14" fill="${cfg.color}" stroke="#ffffff" stroke-width="1.5"/>
          <path d="M -10 -4 A 10 10 0 0 1 10 -4 A 11 6 0 0 0 -10 -4 Z" fill="rgba(255,255,255,0.45)"/>
          <text y="5" text-anchor="middle" font-size="13" font-weight="900" fill="#ffffff">${cfg.icon}</text>
        `;
      }

      pawnsLayer.appendChild(g);
    });

    updatePawnsDisplay(false);
  }

  // ========================================================
  // 🏃 2. ACTUALIZACIÓN Y ANIMACIÓN DE FICHAS EN EL TABLERO
  // ========================================================
  function getPawnOffsets(indexInTile, totalInTile) {
    if (totalInTile <= 1) return { dx: 0, dy: 0 };
    if (totalInTile === 2) {
      return [{ dx: -18, dy: 0 }, { dx: 18, dy: 0 }][indexInTile];
    }
    if (totalInTile === 3) {
      return [
        { dx: -16, dy: -12 },
        { dx: 16, dy: -12 },
        { dx: 0, dy: 16 }
      ][indexInTile];
    }
    if (totalInTile === 4) {
      return [
        { dx: -18, dy: -18 },
        { dx: 18, dy: -18 },
        { dx: -18, dy: 18 },
        { dx: 18, dy: 18 }
      ][indexInTile];
    }
    // 5 fichas (ej. Salida Km 0)
    return [
      { dx: -20, dy: -14 },
      { dx: 20, dy: -14 },
      { dx: -20, dy: 16 },
      { dx: 20, dy: 16 },
      { dx: 0, dy: 2 }
    ][indexInTile];
  }

  async function updatePawnsDisplay(shouldAnimate = false) {
    if (!gameState) return;

    const targetKm = gameState.targetKm || 42;
    boardDistanceBadge.textContent = `Carrera Oficial de ${targetKm} KM`;

    // Recolectar kilometrajes actuales
    const pawnsData = [
      ...gameState.teams.map(t => ({ id: t.id, km: Math.min(t.km, 42), icon: t.icon, name: t.name, color: t.color, isIgnorance: false })),
      { id: 'ignorancia', km: Math.min(gameState.ignorancia.km, 42), icon: '💀', name: 'La Ignorancia', color: '#ef4444', isIgnorance: true }
    ];

    // Detectar si alguna ficha avanzó para animar saltos casilla por casilla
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

    // Agrupar fichas por casilla para aplicar offsets y evitar encimarse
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
      // Para Km 0 (Salida) bajamos ligeramente el centro base para no tapar el texto SALIDA
      const baseCy = km === 0 ? (coord.row * 100 + 56) : (coord.row * 100 + 50);

      group.forEach((pawnId, idx) => {
        const offset = getPawnOffsets(idx, group.length);
        const pawnEl = document.getElementById(`pawn-${pawnId}`);
        if (pawnEl) {
          pawnEl.setAttribute('transform', `translate(${baseCx + offset.dx}, ${baseCy + offset.dy})`);
        }
      });
    });

    // Actualizar barra de marcadores bajo el tablero
    renderScoreboard(pawnsData);
    updateRaceTicker(pawnsData);
  }

  // Animación física de salto paso a paso casilla por casilla
  async function animatePawnHopSequence(pawnId, fromKm, toKm, isIgnorance) {
    const pawnEl = document.getElementById(`pawn-${pawnId}`);
    if (!pawnEl) return;

    for (let k = fromKm + 1; k <= toKm; k++) {
      const coord = CASILLAS_COORDS[Math.min(k, 42)];
      const cx = coord.col * 100 + 50;
      const cy = k === 0 ? (coord.row * 100 + 56) : (coord.row * 100 + 50);

      // Resaltar casilla activa
      const casillaEl = document.getElementById(`casilla-${k}`);
      if (casillaEl) casillaEl.classList.add('casilla-active-hop');

      pawnEl.classList.add('pawn-hopping');
      pawnEl.setAttribute('transform', `translate(${cx}, ${cy})`);

      if (isIgnorance) {
        window.maratonAudio.playIgnoranceStomp();
      } else {
        window.maratonAudio.playStepHop();
      }

      await sleep(220);

      if (casillaEl) casillaEl.classList.remove('casilla-active-hop');
      pawnEl.classList.remove('pawn-hopping');
    }
  }

  function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  function renderScoreboard(pawnsData) {
    boardScoreboardBar.innerHTML = '';
    const activeTeamId = gameState.teams[gameState.currentTeamIndex]?.id;

    pawnsData.forEach(p => {
      const isTurn = p.id === activeTeamId;
      const chip = document.createElement('div');
      chip.className = `scoreboard-chip ${isTurn ? 'chip-active' : ''}`;
      chip.style.borderLeft = `4px solid ${p.color}`;
      chip.innerHTML = `
        <div class="chip-header" style="color: ${p.color};">
          <span>${p.icon}</span>
          <span>${p.name.replace('Los ', '')}</span>
        </div>
        <div class="chip-km">${p.km} KM</div>
      `;
      boardScoreboardBar.appendChild(chip);
    });
  }

  function updateRaceTicker(pawnsData) {
    const teamsOnly = pawnsData.filter(p => !p.isIgnorance).sort((a, b) => b.km - a.km);
    const leader = teamsOnly[0];
    const ign = pawnsData.find(p => p.isIgnorance);

    if (ign.km > leader.km) {
      raceHeadlineTicker.innerHTML = `⚠️ <strong style="color:#ef4444;">¡ALERTA!</strong> La Ignorancia va de LÍDER con <strong>${ign.km} KM</strong> • ${leader.name} persigue con ${leader.km} KM`;
    } else if (leader.km > 0) {
      const diff = leader.km - ign.km;
      raceHeadlineTicker.innerHTML = `🔥 <strong>${leader.icon} ${leader.name}</strong> a la cabeza con <strong>${leader.km} KM</strong> • Ignorancia a ${diff} KM`;
    } else {
      raceHeadlineTicker.textContent = '🏁 Salida del Maratón: ¡Todas las fichas en el Km 0 listas para correr!';
    }
  }

  // ========================================================
  // 👥 3. LOBBY Y ROSTER DE EQUIPOS DE 5 INTEGRANTES
  // ========================================================
  function renderLobbyTeams(teams) {
    lobbyTeamsGrid.innerHTML = '';

    teams.forEach(team => {
      const card = document.createElement('div');
      card.className = 'lobby-team-card';
      card.style.borderColor = team.color;

      const membersHtml = team.members && team.members.length > 0
        ? team.members.map((m, i) => `
            <li class="lobby-member-item">
              <span>👤</span>
              <strong style="color: #f1f5f9;">${m.name}</strong>
              ${i === 0 ? '<span style="font-size: 0.75rem; color: #38bdf8; margin-left: auto;">👑 Vocero 1</span>' : ''}
            </li>
          `).join('')
        : `<li style="color: #64748b; font-size: 0.85rem; text-align: center; margin-top: 20px;">Esperando que se unan jugadores...</li>`;

      card.innerHTML = `
        <div class="lobby-team-title" style="color: ${team.color};">
          <span style="font-size: 1.3rem;">${team.icon}</span>
          <span>${team.name}</span>
          <span style="margin-left: auto; font-size: 0.85rem; color: #94a3b8;">${team.membersCount}/5</span>
        </div>
        <ul class="lobby-members-list">
          ${membersHtml}
        </ul>
      `;
      lobbyTeamsGrid.appendChild(card);
    });
  }

  // ========================================================
  // ❓ 4. PREGUNTA Y VOTACIÓN EN VIVO DE LOS 5 INTEGRANTES
  // ========================================================
  function showQuestion(q, activeTeam, vocero, kmStake) {
    gameView.style.display = 'flex';
    lobbyView.style.display = 'none';
    resolutionOverlay.style.display = 'none';

    // Banner de turno
    turnTeamIcon.textContent = activeTeam.icon;
    turnTeamName.textContent = activeTeam.name;
    turnBanner.style.borderLeftColor = activeTeam.color;
    turnVoceroName.textContent = vocero ? vocero.name : 'Voto de Equipo';

    // Ocultar dados y mostrar tarjeta
    document.getElementById('dice-container').style.display = 'none';

    // Configurar badges de pregunta
    qCategoryBadge.textContent = q.category || 'Cultura General';
    qKmStake.textContent = `${kmStake || 2} KM EN JUEGO`;
    qText.textContent = q.question;

    // Poblar opciones
    Array.from(optionsGrid.children).forEach((box, i) => {
      box.className = 'option-box';
      box.querySelector('.option-content').textContent = q.options[i];
      box.querySelector('.voters-container').innerHTML = '';
    });

    startTimer(q.timeLimit || 30);
  }

  function startTimer(seconds) {
    clearInterval(timerInterval);
    remainingSeconds = seconds;
    timerBarFill.style.width = '100%';
    timerBarFill.style.backgroundColor = '#10b981';

    timerInterval = setInterval(() => {
      remainingSeconds--;
      const pct = (remainingSeconds / seconds) * 100;
      timerBarFill.style.width = `${Math.max(0, pct)}%`;

      if (remainingSeconds <= 5) {
        timerBarFill.style.backgroundColor = '#ef4444';
        window.maratonAudio.playClockTick();
      } else if (remainingSeconds <= 12) {
        timerBarFill.style.backgroundColor = '#f59e0b';
      }

      if (remainingSeconds <= 0) {
        clearInterval(timerInterval);
      }
    }, 1000);
  }

  function updateVoterBadges(votes) {
    Array.from(optionsGrid.children).forEach(box => {
      box.querySelector('.voters-container').innerHTML = '';
    });

    Object.entries(votes).forEach(([playerId, voteData]) => {
      const idx = voteData.optionIndex;
      const box = optionsGrid.children[idx];
      if (box) {
        const votersCont = box.querySelector('.voters-container');
        const badge = document.createElement('span');
        badge.className = 'voter-badge';
        badge.textContent = `👤 ${voteData.playerName}`;
        votersCont.appendChild(badge);
      }
    });
  }

  function showQuestionResult(res) {
    clearInterval(timerInterval);

    // Resaltar respuesta correcta
    Array.from(optionsGrid.children).forEach((box, i) => {
      if (i === res.correctIndex) {
        box.classList.add('correct');
      } else {
        box.classList.add('incorrect');
      }
    });

    resolutionOverlay.style.display = 'flex';

    if (res.isCorrect) {
      window.maratonAudio.playCorrect();
      resBanner.textContent = '🎉 ¡RESPUESTA CORRECTA! 🎉';
      resBanner.style.color = '#34d399';
      resSubtitle.textContent = `¡${res.teamName} avanza +${res.kmGained} KM hacia la meta!`;
    } else {
      setTimeout(() => window.maratonAudio.playIgnoranceLaugh(), 400);
      resBanner.textContent = '💀 ¡LA IGNORANCIA AVANZA! 💀';
      resBanner.style.color = '#f87171';
      resSubtitle.textContent = `La Ignorancia sumó +${res.ignoranceAdvance} KM y ya marcha en el Km ${res.ignoranciaKm}`;
    }

    resExplanation.textContent = res.explanation || '';
  }

  function showVictory(winner) {
    clearInterval(timerInterval);
    resolutionOverlay.style.display = 'none';
    victoryOverlay.style.display = 'flex';

    if (winner.type === 'team') {
      window.maratonAudio.playFanfare();
      victoryTitle.textContent = '🏆 ¡CAMPEONES DEL MARATÓN! 🏆';
      victoryTitle.style.color = '#fbbf24';
      victorySubtitle.textContent = `¡${winner.teamName} completó los 42 KM y venció a La Ignorancia!`;

      const membersList = winner.members && winner.members.length > 0
        ? winner.members.map(m => `🌟 ${m.name}`).join(' &nbsp;•&nbsp; ')
        : '';
      victorySquad.innerHTML = `<strong>Escuadra de Campeones (5 integrantes):</strong><br>${membersList}`;
    } else {
      window.maratonAudio.playIgnoranceLaugh();
      victoryTitle.textContent = '💀 ¡HA GANADO LA IGNORANCIA! 💀';
      victoryTitle.style.color = '#ef4444';
      victorySubtitle.textContent = 'La Ignorancia cruzó primero la casilla 42. ¡Todos los equipos han caído!';
      victorySquad.innerHTML = '<em>"La ignorancia siempre avanza cuando el equipo duda. ¡Revancha inmediata!"</em>';
    }
  }

  // ========================================================
  // 🔌 5. CONEXIÓN SOCKET Y EVENTOS
  // ========================================================
  socket.emit('host:join', { roomCode }, (res) => {
    if (!res.success) {
      alert(`Error al iniciar sala: ${res.error}`);
      return;
    }
    gameState = res.state;
    initSvgBoard();
    renderLobbyTeams(gameState.teams);
    updatePawnsDisplay(false);
  });

  socket.on('state:sync', (state) => {
    gameState = state;
    renderLobbyTeams(state.teams);
    updatePawnsDisplay(true);

    if (state.status === 'playing') {
      lobbyView.style.display = 'none';
      gameView.style.display = 'flex';
    }
  });

  socket.on('dice:rolled', (data) => {
    window.maratonAudio.playDiceRoll();
    diceCube.classList.add('dice-rolling');

    setTimeout(() => {
      diceCube.classList.remove('dice-rolling');
      diceCube.textContent = `${data.dice.km} KM`;
      diceCategoryTitle.textContent = `Categoría: ${data.dice.category}`;
      diceKmSubtitle.textContent = `Valdrán ${data.dice.km} KM de avance`;
      btnRollDice.style.display = 'none';
      btnTriggerQuestion.style.display = 'inline-block';
    }, 700);
  });

  socket.on('question:show', (data) => {
    showQuestion(data.question, data.activeTeam, data.vocero, data.kmStake);
  });

  socket.on('votes:update', (data) => {
    updateVoterBadges(data.votes);
  });

  socket.on('question:result', (res) => {
    showQuestionResult(res);
  });

  socket.on('game:victory', (data) => {
    showVictory(data.winner);
  });

  // Botones y Controles
  btnStartGame.addEventListener('click', () => {
    const targetKm = parseInt(document.getElementById('select-target-km').value, 10) || 42;
    socket.emit('game:start', { roomCode, targetKm }, (res) => {
      if (!res.success) alert(res.error);
    });
  });

  btnRollDice.addEventListener('click', () => {
    socket.emit('game:roll-dice', { roomCode });
  });

  btnTriggerQuestion.addEventListener('click', () => {
    socket.emit('game:reveal-question', { roomCode });
  });

  btnNextTurn.addEventListener('click', () => {
    resolutionOverlay.style.display = 'none';
    document.getElementById('dice-container').style.display = 'flex';
    btnRollDice.style.display = 'inline-block';
    btnTriggerQuestion.style.display = 'none';
    diceCube.textContent = '🎲';
    diceCategoryTitle.textContent = 'Tira el dado para definir la categoría y el kilometraje';
    diceKmSubtitle.textContent = 'Determinará los kilómetros en disputa para avanzar en el tablero';
    socket.emit('turn:next', { roomCode });
  });

  btnShowQr.addEventListener('click', () => { qrModal.style.display = 'flex'; });
  btnCloseQr.addEventListener('click', () => { qrModal.style.display = 'none'; });

  btnAudioToggle.addEventListener('click', () => {
    const enabled = window.maratonAudio.toggle();
    btnAudioToggle.textContent = enabled ? '🔊 Sonido: ON' : '🔇 Sonido: OFF';
  });

  btnFullscreen.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  });

  // Inicializar tablero al arrancar
  initSvgBoard();
});
