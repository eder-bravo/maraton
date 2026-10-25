/**
 * host.js - Lógica del Cliente para la Pantalla Principal (Proyector/Smart TV)
 */

document.addEventListener('DOMContentLoaded', () => {
  const socket = io();

  // Obtener código de sala de la URL o default 'MARA'
  const urlParams = new URLSearchParams(window.location.search);
  const roomCode = (urlParams.get('room') || 'MARA').toUpperCase();

  let gameState = null;
  let timerInterval = null;
  let remainingSeconds = 30;

  // Elementos DOM
  const pinDisplay = document.getElementById('pin-display');
  const lobbyPinText = document.getElementById('lobby-pin-text');
  const joinUrlText = document.getElementById('join-url-text');
  const lobbyView = document.getElementById('lobby-view');
  const gameView = document.getElementById('game-view');
  const lanesContainer = document.getElementById('lanes-container');
  const lobbyTeamsGrid = document.getElementById('lobby-teams-grid');
  const turnIndicator = document.getElementById('turn-indicator');
  const kmIgnorancia = document.getElementById('km-ignorancia');
  const barIgnorancia = document.getElementById('bar-ignorancia');
  const laneIgnorancia = document.getElementById('lane-ignorancia');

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

  // Generar QR Code
  if (typeof QRCode !== 'undefined') {
    new QRCode(qrcodeCanvas, {
      text: playUrl,
      width: 220,
      height: 220,
      colorDark: '#0b1120',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.M
    });
  }

  // Conectar Host a la sala
  socket.emit('host:join', { roomCode });

  // Manejo de Audio y Pantalla Completa
  btnAudioToggle.addEventListener('click', () => {
    const isMuted = window.maratonAudio.toggleMute();
    btnAudioToggle.textContent = isMuted ? '🔇 Sonido: OFF' : '🔊 Sonido: ON';
  });

  btnFullscreen.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      btnFullscreen.textContent = '✕ Salir Completa';
    } else {
      document.exitFullscreen().catch(() => {});
      btnFullscreen.textContent = '⛶ Pantalla Completa';
    }
  });

  btnShowQr.addEventListener('click', () => { qrModal.style.display = 'flex'; });
  btnCloseQr.addEventListener('click', () => { qrModal.style.display = 'none'; });

  // Iniciar Partida
  btnStartGame.addEventListener('click', () => {
    window.maratonAudio.init();
    socket.emit('host:start_game');
  });

  // Tirar Dado
  btnRollDice.addEventListener('click', () => {
    window.maratonAudio.init();
    btnRollDice.disabled = true;
    diceCube.classList.add('dice-rolling');
    window.maratonAudio.playDiceRoll();

    // Pequeño retardo de animación
    setTimeout(() => {
      socket.emit('host:roll_dice');
    }, 600);
  });

  // Ver / Lanzar Pregunta
  btnTriggerQuestion.addEventListener('click', () => {
    btnTriggerQuestion.style.display = 'none';
    socket.emit('host:next_question');
  });

  // Siguiente Turno
  btnNextTurn.addEventListener('click', () => {
    resolutionOverlay.style.display = 'none';
    btnRollDice.disabled = false;
    btnRollDice.style.display = 'inline-flex';
    btnTriggerQuestion.style.display = 'none';
    diceCategoryTitle.textContent = 'Presiona el botón para tirar el dado';
    diceKmSubtitle.textContent = 'Determinará la categoría y los kilómetros en juego';
    diceCube.textContent = '🎲';
    clearOptionsHighlight();
  });

  // --- RECEPCIÓN DE EVENTOS DE SOCKET.IO ---

  socket.on('state:update', state => {
    gameState = state;
    renderGameState(state);
  });

  socket.on('dice:rolled', dice => {
    diceCube.classList.remove('dice-rolling');
    const diceIcons = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
    diceCube.textContent = diceIcons[dice.km - 1] || '🎲';
    diceCategoryTitle.textContent = `${dice.category.icon} Categoría: ${dice.category.name}`;
    diceKmSubtitle.textContent = `¡Están en disputa ${dice.km} Kilómetro(s)!`;

    btnRollDice.style.display = 'none';
    btnTriggerQuestion.style.display = 'inline-flex';
  });

  socket.on('question:new', q => {
    resolutionOverlay.style.display = 'none';
    displayQuestion(q);
  });

  socket.on('team:deliberating', data => {
    // Alguien está votando en el equipo
  });

  socket.on('team:votes_updated', ({ votes }) => {
    updateVoterBadges(votes);
  });

  socket.on('question:resolved', resolution => {
    stopTimer();
    revealResolution(resolution);
  });

  socket.on('powerup:used', data => {
    if (data.type === 'freno') {
      window.maratonAudio.playCorrect();
    } else if (data.type === 'doble') {
      window.maratonAudio.playFanfare();
      qKmStake.textContent = `⚡ ¡${data.kmStake} KM ZANCADA DOBLE!`;
    } else if (data.type === 'descarte') {
      data.discarded.forEach(idx => {
        const box = optionsGrid.children[idx];
        if (box) box.classList.add('discarded');
      });
    }
  });

  // --- RENDERIZADO DEL ESTADO ---

  function renderGameState(state) {
    if (!state) return;

    turnIndicator.textContent = `Ronda ${state.turnNumber || 1}`;

    // Mostrar Vista de Lobby o Juego
    if (state.phase === 'lobby') {
      lobbyView.style.display = 'flex';
      gameView.style.display = 'none';
      renderLobbyTeams(state.teams);
    } else {
      lobbyView.style.display = 'none';
      gameView.style.display = 'flex';
      renderActiveTurn(state);
    }

    // Renderizar Carriles de la Pista
    renderTrackLanes(state.teams, state.targetKm, state.activeTeam);

    // Actualizar Carril de La Ignorancia
    const ignPct = Math.min(100, (state.ignorancia.km / state.targetKm) * 100);
    kmIgnorancia.textContent = `${state.ignorancia.km} KM`;
    barIgnorancia.style.width = `${ignPct}%`;

    // Victoria
    if (state.winner) {
      handleGameOver(state.winner);
    }
  }

  function renderTrackLanes(teams, targetKm, activeTeamId) {
    lanesContainer.innerHTML = '';
    teams.forEach(team => {
      const lane = document.createElement('div');
      lane.className = `lane ${team.id === activeTeamId ? 'active-turn' : ''}`;

      const pct = Math.min(100, (team.km / targetKm) * 100);

      lane.innerHTML = `
        <div class="lane-info">
          <div class="team-badge" style="color: ${team.color};">
            <span style="font-size: 1.3rem;">${team.icon}</span>
            <span>${team.name}</span>
            <span style="font-size: 0.8rem; color: #94a3b8; font-weight: normal;">(${team.membersCount}/5)</span>
          </div>
          <span class="team-km" style="color: ${team.color};">${team.km} KM</span>
        </div>
        <div class="progress-track">
          <div class="progress-bar" style="width: ${pct}%; background: ${team.color};">
            <div class="pawn" style="color: ${team.color};">${team.icon}</div>
          </div>
        </div>
        <div class="checkpoints-markers">
          <span>0</span>
          <span>10</span>
          <span>20</span>
          <span>30</span>
          <span>🏁 ${targetKm} KM</span>
        </div>
      `;
      lanesContainer.appendChild(lane);
    });
  }

  function renderLobbyTeams(teams) {
    lobbyTeamsGrid.innerHTML = '';
    teams.forEach(team => {
      const card = document.createElement('div');
      card.className = 'lobby-team-card';
      card.style.borderColor = team.color;

      const membersHtml = team.members && team.members.length > 0
        ? team.members.map((m, i) => `
            <li class="lobby-member-item">
              <span style="color: ${team.color}; font-weight: 800;">#${i + 1}</span>
              <strong style="color: white;">${m.name}</strong>
              ${i === 0 ? '<span style="font-size: 0.75rem; color: #38bdf8; margin-left: auto;">👑 Vocero 1</span>' : ''}
            </li>
          `).join('')
        : `<li style="color: #64748b; font-size: 0.9rem; text-align: center; margin-top: 30px;">Esperando que se unan jugadores...</li>`;

      card.innerHTML = `
        <div class="lobby-team-title" style="color: ${team.color};">
          <span style="font-size: 1.5rem;">${team.icon}</span>
          <span style="font-weight: 800;">${team.name}</span>
          <span style="margin-left: auto; font-size: 0.85rem; color: #94a3b8;">${team.membersCount}/5</span>
        </div>
        <ul class="lobby-members-list">${membersHtml}</ul>
      `;
      lobbyTeamsGrid.appendChild(card);
    });
  }

  function renderActiveTurn(state) {
    const activeTeam = state.teams.find(t => t.id === state.activeTeam);
    if (!activeTeam) return;

    turnTeamIcon.textContent = activeTeam.icon;
    turnTeamName.textContent = activeTeam.name;
    turnTeamName.style.color = activeTeam.color;

    if (activeTeam.activeVocero) {
      turnVoceroName.textContent = activeTeam.activeVocero.name;
    } else {
      turnVoceroName.textContent = 'Cualquier integrante';
    }
  }

  function displayQuestion(q) {
    qCategoryBadge.className = `cat-badge ${q.category}`;
    qCategoryBadge.textContent = `${q.categoryInfo.icon} ${q.categoryInfo.name}`;
    qKmStake.textContent = `${q.kmStake} KM EN JUEGO`;
    qText.textContent = q.question;

    clearOptionsHighlight();
    Array.from(optionsGrid.children).forEach((box, idx) => {
      box.querySelector('.option-content').textContent = q.options[idx] || '';
      box.querySelector('.voters-container').innerHTML = '';
      if (q.discarded && q.discarded.includes(idx)) {
        box.classList.add('discarded');
      }
    });

    startTimer(q.timeLimit || 30);
  }

  function startTimer(seconds) {
    stopTimer();
    remainingSeconds = seconds;
    const total = seconds;
    timerBarFill.style.width = '100%';
    timerBarFill.className = 'timer-bar-fill';

    timerInterval = setInterval(() => {
      remainingSeconds--;
      const pct = Math.max(0, (remainingSeconds / total) * 100);
      timerBarFill.style.width = `${pct}%`;

      if (remainingSeconds <= 10 && remainingSeconds > 5) {
        timerBarFill.classList.add('warning');
        window.maratonAudio.playTick();
      } else if (remainingSeconds <= 5 && remainingSeconds > 0) {
        timerBarFill.classList.remove('warning');
        timerBarFill.classList.add('critical');
        window.maratonAudio.playHeartbeat();
      } else if (remainingSeconds <= 0) {
        stopTimer();
        socket.emit('host:resolve_timeout');
      }
    }, 1000);
  }

  function stopTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  function updateVoterBadges(votes) {
    // Limpiar votos anteriores
    Array.from(optionsGrid.children).forEach(box => {
      box.querySelector('.voters-container').innerHTML = '';
    });

    votes.forEach(v => {
      const box = optionsGrid.children[v.optionIndex];
      if (box) {
        const tag = document.createElement('span');
        tag.className = 'voter-tag';
        tag.textContent = v.playerName;
        box.querySelector('.voters-container').appendChild(tag);
      }
    });
  }

  function revealResolution(res) {
    clearOptionsHighlight();
    const correctBox = optionsGrid.children[res.correctOption];
    if (correctBox) correctBox.classList.add('correct');

    if (res.chosenOption !== null && res.chosenOption !== res.correctOption) {
      const wrongBox = optionsGrid.children[res.chosenOption];
      if (wrongBox) wrongBox.classList.add('wrong');
    }

    if (res.isCorrect) {
      window.maratonAudio.playCorrect();
      resBanner.textContent = '¡ACIERTO DEL EQUIPO! 🎉';
      resBanner.style.color = '#34d399';
      resSubtitle.textContent = `${res.teamName} avanza +${res.kmGained} KM (Total: ${res.teamKm} KM)`;
    } else {
      window.maratonAudio.playWrong();
      setTimeout(() => window.maratonAudio.playIgnoranceLaugh(), 400);
      resBanner.textContent = '💀 ¡LA IGNORANCIA AVANZA! 💀';
      resBanner.style.color = '#f87171';
      resSubtitle.textContent = `La Ignorancia sumó +${res.ignoranceAdvance} KM y ya marcha en ${res.ignoranciaKm} KM`;
    }

    resExplanation.textContent = res.explanation || '';
    resolutionOverlay.style.display = 'flex';
  }

  function handleGameOver(winner) {
    stopTimer();
    victoryOverlay.style.display = 'flex';

    if (winner.type === 'team') {
      window.maratonAudio.playFanfare();
      victoryTitle.textContent = '🏆 ¡EQUIPO CAMPEÓN! 🏆';
      victoryTitle.style.color = '#fbbf24';
      victorySubtitle.textContent = `¡${winner.teamName} ha conquistado los 42 KM del Maratón!`;

      const membersList = winner.members && winner.members.length > 0
        ? winner.members.map(m => `🌟 ${m.name}`).join(' &nbsp;•&nbsp; ')
        : '';
      victorySquad.innerHTML = `<strong>Escuadra de Campeones:</strong><br>${membersList}`;
    } else {
      window.maratonAudio.playIgnoranceLaugh();
      victoryTitle.textContent = '💀 ¡GANÓ LA IGNORANCIA! 💀';
      victoryTitle.style.color = '#ef4444';
      victorySubtitle.textContent = 'La Ignorancia llegó primero a la meta. ¡Todos los equipos han sido derrotados!';
      victorySquad.innerHTML = '<em>"El conocimiento es una carrera que nunca se detiene. ¡Organizen la revancha!"</em>';
    }
  }

  function clearOptionsHighlight() {
    Array.from(optionsGrid.children).forEach(box => {
      box.className = 'option-box';
    });
  }
});
