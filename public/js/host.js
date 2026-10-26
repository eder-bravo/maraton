/**
 * host.js - Lógica del Gran Estadio y Pista de 42 KM de Maratón
 */

document.addEventListener('DOMContentLoaded', () => {
  const socket = io();

  const urlParams = new URLSearchParams(window.location.search);
  const roomCode = (urlParams.get('room') || 'MARA').toUpperCase();

  let gameState = null;
  let timerInterval = null;
  let remainingSeconds = 30;

  // Seguimiento de posiciones previas para animación de saltos casilla por casilla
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
  const lobbyView = document.getElementById('lobby-view');
  const gameView = document.getElementById('game-view');
  const stadiumLanesContainer = document.getElementById('stadium-lanes-container');
  const lobbyTeamsGrid = document.getElementById('lobby-teams-grid');
  const turnIndicator = document.getElementById('turn-indicator');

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
      colorDark: '#0b1120',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.M
    });
  }

  // Conectar Host
  socket.emit('host:join', { roomCode });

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

  btnStartGame.addEventListener('click', () => {
    window.maratonAudio.init();
    socket.emit('host:start_game');
  });

  btnRollDice.addEventListener('click', () => {
    window.maratonAudio.init();
    btnRollDice.disabled = true;
    diceCube.classList.add('dice-rolling');
    window.maratonAudio.playDiceRoll();

    setTimeout(() => {
      socket.emit('host:roll_dice');
    }, 600);
  });

  btnTriggerQuestion.addEventListener('click', () => {
    btnTriggerQuestion.style.display = 'none';
    socket.emit('host:next_question');
  });

  btnNextTurn.addEventListener('click', () => {
    resolutionOverlay.style.display = 'none';
    btnRollDice.disabled = false;
    btnRollDice.style.display = 'inline-flex';
    btnTriggerQuestion.style.display = 'none';
    diceCategoryTitle.textContent = 'Tira el dado para definir la categoría y el kilometraje';
    diceKmSubtitle.textContent = 'Determinará los kilómetros en disputa para avanzar en la pista';
    diceCube.textContent = '🎲';
    clearOptionsHighlight();
  });

  // --- RECEPCIÓN DE SOCKET.IO ---

  socket.on('state:update', state => {
    gameState = state;
    renderGameState(state);
  });

  socket.on('dice:rolled', dice => {
    diceCube.classList.remove('dice-rolling');
    const diceIcons = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
    diceCube.textContent = diceIcons[dice.km - 1] || '🎲';
    diceCategoryTitle.textContent = `${dice.category.icon} Categoría: ${dice.category.name}`;
    diceKmSubtitle.textContent = `¡Están en juego ${dice.km} Kilómetro(s) de avance en la pista!`;

    btnRollDice.style.display = 'none';
    btnTriggerQuestion.style.display = 'inline-flex';
  });

  socket.on('question:new', q => {
    resolutionOverlay.style.display = 'none';
    displayQuestion(q);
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

  // --- CONSTRUCCIÓN INICIAL Y ACTUALIZACIÓN DE LA PISTA ---

  function buildTrackSkeleton(teams, targetKm) {
    stadiumLanesContainer.innerHTML = '';

    // Carriles de los Equipos
    teams.forEach(team => {
      const row = document.createElement('div');
      row.className = 'race-lane-row';
      row.id = `lane-row-${team.id}`;

      row.innerHTML = `
        <div class="lane-team-meta">
          <div class="lane-team-name-box" style="color: ${team.color};">
            <span style="font-size: 1.25rem;">${team.icon}</span>
            <span>${team.name}</span>
          </div>
          <span class="lane-km-counter" id="km-text-${team.id}">0 KM</span>
        </div>
        <div class="lane-tiles-track" id="track-tiles-${team.id}">
          <!-- 43 Casillas (0 a 42) -->
        </div>
      `;
      stadiumLanesContainer.appendChild(row);

      const track = row.querySelector(`#track-tiles-${team.id}`);
      populateCasillas(track, team.id, team.color, team.icon);
    });

    // Carril de La Ignorancia
    const ignRow = document.createElement('div');
    ignRow.className = 'race-lane-row ignorancia-lane';
    ignRow.id = 'lane-row-ignorancia';

    ignRow.innerHTML = `
      <div class="lane-team-meta">
        <div class="lane-team-name-box" style="color: #ef4444;">
          <span style="font-size: 1.25rem;">💀</span>
          <span>La Ignorancia</span>
        </div>
        <span class="lane-km-counter" id="km-text-ignorancia" style="color: #ef4444;">0 KM</span>
      </div>
      <div class="lane-tiles-track" id="track-tiles-ignorancia">
        <!-- 43 Casillas (0 a 42) -->
      </div>
    `;
    stadiumLanesContainer.appendChild(ignRow);

    const ignTrack = ignRow.querySelector('#track-tiles-ignorancia');
    populateCasillas(ignTrack, 'ignorancia', '#ef4444', '💀');
  }

  function populateCasillas(trackElement, laneId, color, icon) {
    trackElement.innerHTML = '';
    for (let km = 0; km <= 42; km++) {
      const tile = document.createElement('div');
      tile.className = 'track-tile';
      tile.dataset.km = km;

      if (km === 0) {
        tile.classList.add('tile-start');
        tile.textContent = '0';
      } else if (km === 10) {
        tile.classList.add('tile-milestone');
        tile.textContent = '10';
      } else if (km === 21) {
        tile.classList.add('tile-half');
        tile.textContent = '21';
      } else if (km === 30) {
        tile.classList.add('tile-wall');
        tile.textContent = '30';
      } else if (km === 42) {
        tile.classList.add('tile-finish');
        tile.textContent = '🏁';
      } else {
        tile.textContent = km;
      }

      trackElement.appendChild(tile);
    }

    // Colocar el peón en el Km 0 inicialmente
    placePawnOnTile(trackElement, 0, laneId, color, icon);
  }

  function placePawnOnTile(trackElement, km, laneId, color, icon) {
    // Remover peón anterior de esta pista
    const prevPawn = trackElement.querySelector('.lane-pawn');
    if (prevPawn) prevPawn.remove();

    const targetTile = trackElement.children[km];
    if (!targetTile) return;

    const pawn = document.createElement('div');
    pawn.className = `lane-pawn ${laneId === 'ignorancia' ? 'ignorancia-pawn' : ''}`;
    pawn.style.color = color;
    pawn.innerHTML = icon;

    targetTile.appendChild(pawn);

    // Pintar casillas recorridas
    for (let i = 0; i <= km; i++) {
      if (trackElement.children[i]) {
        trackElement.children[i].classList.add('traversed');
      }
    }
  }

  // Animación de salto casilla por casilla (Hop Step-by-Step)
  function animatePawnHop(laneId, startKm, endKm, color, icon) {
    const track = document.getElementById(`track-tiles-${laneId}`);
    if (!track) return;

    const distance = endKm - startKm;
    if (distance <= 0) {
      placePawnOnTile(track, endKm, laneId, color, icon);
      return;
    }

    let currentStep = startKm;
    const stepInterval = setInterval(() => {
      currentStep++;
      placePawnOnTile(track, currentStep, laneId, color, icon);

      const activePawn = track.querySelector('.lane-pawn');
      if (activePawn) {
        activePawn.classList.add('pawn-hop');
      }

      // Reproducir sonido de pisada/salto
      if (laneId === 'ignorancia') {
        window.maratonAudio.playIgnoranceStomp();
      } else {
        window.maratonAudio.playStepHop();
      }

      if (currentStep >= endKm) {
        clearInterval(stepInterval);
        // Mostrar badge flotante "+N KM"
        if (activePawn && distance > 0) {
          const gainBadge = document.createElement('div');
          gainBadge.className = 'floating-km-gain';
          gainBadge.textContent = `+${distance} KM!`;
          if (laneId === 'ignorancia') gainBadge.style.background = '#ef4444';
          activePawn.appendChild(gainBadge);
        }
      }
    }, 280);
  }

  // --- RENDERIZADO DEL ESTADO GENERAL ---

  function renderGameState(state) {
    if (!state) return;

    // Si aún no se construyó la pista, construirla
    if (!stadiumLanesContainer.hasChildNodes()) {
      buildTrackSkeleton(state.teams, state.targetKm);
    }

    turnIndicator.textContent = `Ronda ${state.turnNumber || 1}`;

    // Mostrar Lobby o Juego
    if (state.phase === 'lobby') {
      lobbyView.style.display = 'flex';
      gameView.style.display = 'none';
      renderLobbyTeams(state.teams);
      raceHeadlineTicker.textContent = '🏁 Fase de Registro: Los 5 integrantes de cada escuadra se están uniendo...';
    } else {
      lobbyView.style.display = 'none';
      gameView.style.display = 'flex';
      renderActiveTurn(state);
      updateRaceTicker(state);
    }

    // Actualizar posiciones de cada equipo con animación si hubo avance
    state.teams.forEach(team => {
      const oldKm = currentPositions[team.id] || 0;
      const newKm = team.km;

      const row = document.getElementById(`lane-row-${team.id}`);
      if (row) {
        row.classList.toggle('active-lane', team.id === state.activeTeam);
      }

      const kmText = document.getElementById(`km-text-${team.id}`);
      if (kmText) kmText.textContent = `${newKm} KM`;

      if (newKm !== oldKm) {
        animatePawnHop(team.id, oldKm, newKm, team.color, team.icon);
        currentPositions[team.id] = newKm;
      }
    });

    // Actualizar La Ignorancia
    const oldIgnKm = currentPositions.ignorancia || 0;
    const newIgnKm = state.ignorancia.km;
    const ignKmText = document.getElementById('km-text-ignorancia');
    if (ignKmText) ignKmText.textContent = `${newIgnKm} KM`;

    if (newIgnKm !== oldIgnKm) {
      animatePawnHop('ignorancia', oldIgnKm, newIgnKm, '#ef4444', '💀');
      currentPositions.ignorancia = newIgnKm;
    }

    if (state.winner) {
      handleGameOver(state.winner);
    }
  }

  function updateRaceTicker(state) {
    // Calcular líder de los equipos
    const sorted = [...state.teams].sort((a, b) => b.km - a.km);
    const leader = sorted[0];
    const ignKm = state.ignorancia.km;

    if (ignKm > leader.km) {
      raceHeadlineTicker.innerHTML = `⚠️ <strong style="color:#ef4444;">¡ALERTA!</strong> La Ignorancia marcha de LÍDER con <strong>${ignKm} KM</strong> • ${leader.name} persigue a ${leader.km} KM`;
    } else if (leader.km > 0) {
      const diff = leader.km - ignKm;
      raceHeadlineTicker.innerHTML = `🔥 <strong>${leader.icon} ${leader.name}</strong> a la cabeza con <strong>${leader.km} KM</strong> • Ignorancia a ${diff} KM de distancia`;
    } else {
      raceHeadlineTicker.textContent = '🏁 Salida del Maratón: ¡Todos los corredores listos en el Km 0!';
    }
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
        : `<li style="color: #64748b; font-size: 0.85rem; text-align: center; margin-top: 30px;">Esperando que se unan jugadores...</li>`;

      card.innerHTML = `
        <div class="lobby-team-title" style="color: ${team.color};">
          <span style="font-size: 1.4rem;">${team.icon}</span>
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
      resSubtitle.textContent = `La Ignorancia sumó +${res.ignoranceAdvance} KM y ya marcha en el Km ${res.ignoranciaKm}`;
    }

    resExplanation.textContent = res.explanation || '';
    resolutionOverlay.style.display = 'flex';
  }

  function handleGameOver(winner) {
    stopTimer();
    victoryOverlay.style.display = 'flex';

    if (winner.type === 'team') {
      window.maratonAudio.playFanfare();
      victoryTitle.textContent = '🏆 ¡CAMPEONES DEL MARATÓN! 🏆';
      victoryTitle.style.color = '#fbbf24';
      victorySubtitle.textContent = `¡${winner.teamName} ha completado los 42 KM y vencido a La Ignorancia!`;

      const membersList = winner.members && winner.members.length > 0
        ? winner.members.map(m => `🌟 ${m.name}`).join(' &nbsp;•&nbsp; ')
        : '';
      victorySquad.innerHTML = `<strong>Escuadra de Campeones (5 integrantes):</strong><br>${membersList}`;
    } else {
      window.maratonAudio.playIgnoranceLaugh();
      victoryTitle.textContent = '💀 ¡HA GANADO LA IGNORANCIA! 💀';
      victoryTitle.style.color = '#ef4444';
      victorySubtitle.textContent = 'La Ignorancia cruzó primero el Km 42. ¡Todos los equipos han sido derrotados!';
      victorySquad.innerHTML = '<em>"La ignorancia siempre avanza cuando el equipo duda. ¡Revancha inmediata!"</em>';
    }
  }

  function clearOptionsHighlight() {
    Array.from(optionsGrid.children).forEach(box => {
      box.className = 'option-box';
    });
  }
});
