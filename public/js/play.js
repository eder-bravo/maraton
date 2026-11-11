/**
 * play.js - Mando Móvil Oficial de Maratón Clásico (Modo Simultáneo con Avatares y Colores)
 * - Los equipos personalizan su ficha con su Nombre, Avatar vectorial y Color.
 * - Todos los equipos juegan y responden simultáneamente durante 10 segundos.
 */

document.addEventListener('DOMContentLoaded', () => {
  const socket = io();

  const urlParams = new URLSearchParams(window.location.search);
  const roomCode = (urlParams.get('room') || 'MARA').toUpperCase();

  const AVATAR_DEFS = [
    { id: 'rayo', name: 'Rayo', path: 'M13 2L3 14h7v8l11-12h-7l3-8z' },
    { id: 'estrella', name: 'Estrella', path: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z' },
    { id: 'fuego', name: 'Fuego', path: 'M12 2.5C9.5 6 7 8.5 7 12a5 5 0 0010 0c0-3.5-2.5-6-5-9.5zm0 14.5a2.5 2.5 0 01-2.5-2.5c0-1.8 1.5-3 2.5-4.5 1 1.5 2.5 2.7 2.5 4.5A2.5 2.5 0 0112 17z' },
    { id: 'cohete', name: 'Cohete', path: 'M12 2.5s-4 4-4 9.5c0 2 .5 3.5 1 4.5l-2 3.5 3.5-1c1 .5 2.5 1 4.5 1s3.5-.5 4.5-1l3.5 1-2-3.5c.5-1 1-2.5 1-4.5 0-5.5-4-9.5-4-9.5zm0 9a2 2 0 110-4 2 2 0 010 4z' },
    { id: 'corona', name: 'Corona', path: 'M3 18h18v2H3zm1-4l3 2 5-6 5 6 3-2-1 5H5z' },
    { id: 'trofeo', name: 'Trofeo', path: 'M19 4h-3V2H8v2H5a2 2 0 00-2 2v2a5 5 0 004 4.9V15a3 3 0 002.8 3H11v2H8v2h8v-2h-3v-2h1.2A3 3 0 0017 15v-2.1A5 5 0 0021 8V6a2 2 0 00-2-2zM5 8V6h3v4.7A3 3 0 015 8zm14 0a3 3 0 01-3 2.7V6h3v2z' },
    { id: 'corazon', name: 'Corazón', path: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z' },
    { id: 'aguila', name: 'Halcón', path: 'M12 3L4 9l4 2-3 3 5-1-1 4 4-2-1 4 3-2 1 4 3-3 1 3 3-5-2-1 5-3-4-1 3-3-5 1 1-3z' },
    { id: 'trebol', name: 'Trébol', path: 'M12 9a3 3 0 10-3-3 3 3 0 003 3zm-2 3a3 3 0 10-3 3 3 3 0 003-3zm4 0a3 3 0 103 3 3 3 0 00-3-3zm-1 3v5h-2v-5z' },
    { id: 'tenis', name: 'Tenis', path: 'M2 18h20v2H2zm19-4.5c0-1.5-1.5-2.5-3.5-3L14 8l-3 3H7c-2.5 0-4.5 1-4.8 3.5H21z' }
  ];

  const COLOR_DEFS = [
    { id: 'rojo', name: 'Rojo', hex: '#d93829' },
    { id: 'azul', name: 'Azul', hex: '#1d63b8' },
    { id: 'verde', name: 'Verde', hex: '#1b8a4b' },
    { id: 'amarillo', name: 'Amarillo', hex: '#d97706' },
    { id: 'morado', name: 'Morado', hex: '#7c3aed' },
    { id: 'naranja', name: 'Naranja', hex: '#ea580c' },
    { id: 'cian', name: 'Cian', hex: '#0891b2' },
    { id: 'rosa', name: 'Rosa', hex: '#db2777' },
    { id: 'esmeralda', name: 'Esmeralda', hex: '#059669' },
    { id: 'terracota', name: 'Terracota', hex: '#c2410c' }
  ];

  function getAvatarSvg(avatarId) {
    const def = AVATAR_DEFS.find(a => a.id === avatarId) || AVATAR_DEFS[0];
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${def.path}" fill="currentColor"/></svg>`;
  }

  let selectedAvatar = 'rayo';
  let selectedColor = '#d93829';
  let selectedTeamId = null;
  let myTeam = null;
  let gameState = null;
  let selectedOptionIndex = null;
  let timerInterval = null;
  let activeQuestionKey = null;
  let isQuestionActive = false;

  // Elementos del DOM
  const connectView = document.getElementById('connect-view');
  const connectTeamForm = document.getElementById('connect-team-form');
  const inputCustomName = document.getElementById('input-custom-name');
  const avatarPickGrid = document.getElementById('avatar-pick-grid');
  const avatarSelectedName = document.getElementById('avatar-selected-name');
  const colorPickGrid = document.getElementById('color-pick-grid');
  const colorSelectedName = document.getElementById('color-selected-name');
  const tokenPreviewCircle = document.getElementById('token-preview-circle');
  const tokenPreviewIcon = document.getElementById('token-preview-icon');
  const tokenPreviewName = document.getElementById('token-preview-name');
  const connectErrorBox = document.getElementById('connect-error-box');
  const btnConnectTeam = document.getElementById('btn-connect-team');

  const controllerView = document.getElementById('controller-view');
  const myTeamToken = document.getElementById('my-team-token');
  const myTeamName = document.getElementById('my-team-name');
  const myTeamKm = document.getElementById('my-team-km');
  const phoneTargetKm = document.getElementById('phone-target-km');

  const phoneTopicStage = document.getElementById('phone-topic-stage');
  const phoneTopicDot = document.getElementById('phone-topic-dot');
  const phoneTopicTitle = document.getElementById('phone-topic-title');
  const phoneTopicStake = document.getElementById('phone-topic-stake');
  const phoneTopicBar = document.getElementById('phone-topic-bar');

  const phoneLobbyWait = document.getElementById('phone-lobby-wait');
  const phoneLobbyToken = document.getElementById('phone-lobby-token');
  const phoneLobbyName = document.getElementById('phone-lobby-name');
  const phoneLobbyChips = document.getElementById('phone-lobby-chips');

  const phoneWaitCard = document.getElementById('phone-wait-card');
  const waitActiveBanner = document.getElementById('wait-active-banner');
  const waitActiveToken = document.getElementById('wait-active-token');
  const waitActiveName = document.getElementById('wait-active-name');
  const waitPhaseTitle = document.getElementById('wait-phase-title');
  const waitPhaseDesc = document.getElementById('wait-phase-desc');

  const phoneQuestionStage = document.getElementById('phone-question-stage');
  const phoneCatDot = document.getElementById('phone-cat-dot');
  const phoneCatTitle = document.getElementById('phone-cat-title');
  const phoneStakeBadge = document.getElementById('phone-stake-badge');
  const phoneTimerCount = document.getElementById('phone-timer-count');
  const phoneTimerBar = document.getElementById('phone-timer-bar');
  const phoneQuestionText = document.getElementById('phone-question-text');
  const phoneOptionsStack = document.getElementById('phone-options-stack');
  const phoneVoteStatus = document.getElementById('phone-vote-status');

  const phoneResultCard = document.getElementById('phone-result-card');
  const phoneResultVerdict = document.getElementById('phone-result-verdict');
  const phoneResultKm = document.getElementById('phone-result-km');
  const phoneResultExplanation = document.getElementById('phone-result-explanation');

  // Inicializar pickers de Avatar y Color
  function updateLiveTokenPreview() {
    if (tokenPreviewCircle) {
      tokenPreviewCircle.style.setProperty('--preview-color', selectedColor);
    }
    if (tokenPreviewIcon) {
      tokenPreviewIcon.innerHTML = getAvatarSvg(selectedAvatar);
    }
    if (tokenPreviewName) {
      const name = (inputCustomName && inputCustomName.value.trim()) || 'Mi Equipo';
      tokenPreviewName.textContent = name;
    }
  }

  function renderAvatarPicker() {
    if (!avatarPickGrid) return;
    avatarPickGrid.innerHTML = '';
    AVATAR_DEFS.forEach(av => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `avatar-btn ${av.id === selectedAvatar ? 'selected' : ''}`;
      btn.title = av.name;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', av.id === selectedAvatar ? 'true' : 'false');
      btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${av.path}"/></svg>`;

      btn.addEventListener('click', () => {
        selectedAvatar = av.id;
        avatarPickGrid.querySelectorAll('.avatar-btn').forEach(b => {
          b.classList.remove('selected');
          b.setAttribute('aria-checked', 'false');
        });
        btn.classList.add('selected');
        btn.setAttribute('aria-checked', 'true');
        if (avatarSelectedName) avatarSelectedName.textContent = av.name;
        updateLiveTokenPreview();
      });

      avatarPickGrid.appendChild(btn);
    });
  }

  function renderColorPicker() {
    if (!colorPickGrid) return;
    colorPickGrid.innerHTML = '';
    COLOR_DEFS.forEach(col => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `color-dot-btn ${col.hex === selectedColor ? 'selected' : ''}`;
      btn.title = col.name;
      btn.style.setProperty('--dot-color', col.hex);
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', col.hex === selectedColor ? 'true' : 'false');

      btn.addEventListener('click', () => {
        selectedColor = col.hex;
        colorPickGrid.querySelectorAll('.color-dot-btn').forEach(b => {
          b.classList.remove('selected');
          b.setAttribute('aria-checked', 'false');
        });
        btn.classList.add('selected');
        btn.setAttribute('aria-checked', 'true');
        if (colorSelectedName) colorSelectedName.textContent = col.name;
        updateLiveTokenPreview();
      });

      colorPickGrid.appendChild(btn);
    });
  }

  if (inputCustomName) {
    inputCustomName.addEventListener('input', updateLiveTokenPreview);
  }

  renderAvatarPicker();
  renderColorPicker();
  updateLiveTokenPreview();

  // Re-conexión automática si ya estaba conectado
  try {
    const savedTeamId = sessionStorage.getItem('maraton_team_id');
    const savedCustomName = sessionStorage.getItem('maraton_custom_name') || '';
    const savedAvatar = sessionStorage.getItem('maraton_avatar') || 'rayo';
    const savedColor = sessionStorage.getItem('maraton_color') || '#d93829';

    if (savedTeamId) {
      selectedAvatar = savedAvatar;
      selectedColor = savedColor;
      socket.emit('team:connect', {
        roomCode,
        teamId: savedTeamId,
        customName: savedCustomName,
        avatar: savedAvatar,
        color: savedColor
      }, res => {
        if (res && res.success) {
          myTeam = res.team;
          gameState = res.state;
          connectView.style.display = 'none';
          controllerView.style.display = 'flex';
          renderControllerState(gameState);
        }
      });
    }
  } catch (_) {}

  // Enviar formulario de registro de equipo
  connectTeamForm.addEventListener('submit', e => {
    e.preventDefault();
    connectErrorBox.style.display = 'none';

    const customName = inputCustomName.value.trim() || 'Mi Equipo';

    btnConnectTeam.disabled = true;
    btnConnectTeam.textContent = 'Conectando...';

    socket.emit('team:connect', {
      roomCode,
      teamId: selectedTeamId,
      customName,
      avatar: selectedAvatar,
      color: selectedColor
    }, res => {
      btnConnectTeam.disabled = false;
      btnConnectTeam.textContent = 'Unirse a la partida';

      if (!res || res.error) {
        connectErrorBox.textContent = (res && res.error) ? res.error : 'No fue posible registrar el equipo.';
        connectErrorBox.style.display = 'block';
        return;
      }

      myTeam = res.team;
      gameState = res.state;

      try {
        sessionStorage.setItem('maraton_team_id', myTeam.id);
        sessionStorage.setItem('maraton_custom_name', myTeam.name);
        sessionStorage.setItem('maraton_avatar', myTeam.avatar || selectedAvatar);
        sessionStorage.setItem('maraton_color', myTeam.color || selectedColor);
      } catch (_) {}

      connectView.style.display = 'none';
      controllerView.style.display = 'flex';
      renderControllerState(gameState);
    });
  });

  // Temporizador de 10 segundos en el celular
  function startQuestionTimer(seconds = 10) {
    if (timerInterval) clearInterval(timerInterval);
    let remaining = seconds;

    if (phoneTimerCount) phoneTimerCount.textContent = `${remaining} s`;
    if (phoneTimerBar) {
      phoneTimerBar.style.transition = 'none';
      phoneTimerBar.style.transform = 'scaleX(1)';
      setTimeout(() => {
        phoneTimerBar.style.transition = `transform ${seconds}s linear`;
        phoneTimerBar.style.transform = 'scaleX(0)';
      }, 50);
    }

    timerInterval = setInterval(() => {
      remaining--;
      if (remaining >= 0 && phoneTimerCount) {
        phoneTimerCount.textContent = `${remaining} s`;
      }
      if (remaining <= 0) {
        clearInterval(timerInterval);
        timerInterval = null;
      }
    }, 1000);
  }

  function stopQuestionTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  // Renderizado del estado general del controlador
  function renderControllerState(state) {
    if (!state || !myTeam) return;

    const updatedMyTeam = (state.teams || []).find(t => t.id === myTeam.id);
    if (updatedMyTeam) myTeam = updatedMyTeam;

    if (myTeamToken) {
      myTeamToken.style.backgroundColor = myTeam.color || '#d93829';
      myTeamToken.innerHTML = getAvatarSvg(myTeam.avatar || 'rayo');
    }
    if (myTeamName) myTeamName.textContent = myTeam.name;
    if (myTeamKm) myTeamKm.textContent = `${myTeam.km} km`;
    if (phoneTargetKm) phoneTargetKm.textContent = `${state.targetKm || 42} km`;

    // 1. Estado Lobby
    if (state.phase === 'lobby') {
      if (phoneTopicStage) phoneTopicStage.style.display = 'none';
      phoneWaitCard.style.display = 'none';
      phoneQuestionStage.style.display = 'none';
      phoneResultCard.style.display = 'none';
      if (phoneLobbyWait) {
        phoneLobbyWait.style.display = 'flex';
        if (phoneLobbyToken) {
          phoneLobbyToken.style.backgroundColor = myTeam.color || '#d93829';
          phoneLobbyToken.innerHTML = getAvatarSvg(myTeam.avatar || 'rayo');
        }
        if (phoneLobbyName) phoneLobbyName.textContent = myTeam.name;
        if (phoneLobbyChips) {
          const connectedTeams = (state.teams || []).filter(t => t.connected);
          phoneLobbyChips.innerHTML = connectedTeams.map(t => `
            <span class="phone-roster-chip" style="--chip-bg: ${t.color}">
              <span class="phone-roster-chip-token" style="background-color: ${t.color};">${getAvatarSvg(t.avatar || 'rayo')}</span>
              <span>${t.name}</span>
            </span>
          `).join('');
        }
      }
      return;
    }

    if (phoneLobbyWait) phoneLobbyWait.style.display = 'none';

    // 2. Estado Resolved (mostrar veredicto)
    if (state.phase === 'resolved' && state.resolution) {
      renderResolutionOnPhone(state.resolution);
      return;
    }

    // 3. Estado Question (responder simultáneamente)
    if (state.phase === 'question' && state.currentQuestion) {
      const qKey = state.currentQuestion.prompt || state.currentQuestion.question || '';
      if (!isQuestionActive || activeQuestionKey !== qKey) {
        showQuestionOnPhone(state.currentQuestion);
      }
      return;
    }

    // 3.5 Estado Dice Rolling (el dado está sorteando materia)
    if (state.phase === 'dice_rolling') {
      isQuestionActive = false;
      stopQuestionTimer();
      phoneWaitCard.style.display = 'none';
      phoneQuestionStage.style.display = 'none';
      phoneResultCard.style.display = 'none';
      if (phoneTopicStage) {
        phoneTopicStage.style.display = 'flex';
        const dice = state.diceResult || state.dice || {};
        const catName = dice.categoryName || (dice.category && dice.category.name) || 'Cultura General';
        const catColor = dice.categoryColor || (dice.category && dice.category.color) || '#dd4f19';
        const stakeKm = dice.stakeKm || 2;
        if (phoneTopicTitle) phoneTopicTitle.textContent = catName;
        if (phoneTopicDot) {
          phoneTopicDot.style.backgroundColor = catColor;
          phoneTopicDot.style.boxShadow = `0 0 12px ${catColor}`;
        }
        if (phoneTopicStake) phoneTopicStake.textContent = `Por ${stakeKm} km de avance`;
      }
      return;
    }

    // 4. Estado de espera (inicio de ronda)
    isQuestionActive = false;
    activeQuestionKey = null;
    stopQuestionTimer();
    if (phoneTopicStage) phoneTopicStage.style.display = 'none';
    phoneQuestionStage.style.display = 'none';
    phoneResultCard.style.display = 'none';
    phoneWaitCard.style.display = 'flex';

    if (waitActiveToken) {
      waitActiveToken.style.backgroundColor = myTeam.color;
      waitActiveToken.innerHTML = getAvatarSvg(myTeam.avatar || 'rayo');
    }
    if (waitActiveName) {
      waitActiveName.textContent = '¡Listos para la siguiente pregunta!';
    }
    if (waitPhaseTitle) {
      waitPhaseTitle.textContent = 'Esperando al anfitrión';
    }
    if (waitPhaseDesc) {
      waitPhaseDesc.textContent = 'El anfitrión hará girar el dado en el tablero para comenzar la ronda de 10 segundos.';
    }
  }

  function showQuestionOnPhone(q) {
    isQuestionActive = true;
    activeQuestionKey = q.prompt || q.question || '';
    selectedOptionIndex = null;

    phoneWaitCard.style.display = 'none';
    if (phoneTopicStage) phoneTopicStage.style.display = 'none';
    phoneResultCard.style.display = 'none';
    phoneQuestionStage.style.display = 'flex';

    if (phoneVoteStatus) phoneVoteStatus.style.display = 'none';

    const cat = q.category || q.categoryInfo || {};
    if (phoneCatDot) phoneCatDot.style.backgroundColor = cat.color || '#dd4f19';
    if (phoneCatTitle) phoneCatTitle.textContent = cat.name || 'Cultura General';
    if (phoneStakeBadge) phoneStakeBadge.textContent = `Por ${q.kmStake || 2} km`;
    if (phoneQuestionText) phoneQuestionText.textContent = q.prompt || q.question;

    const optButtons = phoneOptionsStack ? phoneOptionsStack.querySelectorAll('.phone-opt-card') : [];
    optButtons.forEach((btn, idx) => {
      btn.classList.remove('selected', 'is-selected', 'is-correct', 'is-wrong');
      btn.disabled = false;
      const textEl = btn.querySelector('.phone-opt-text');
      if (textEl && q.options && q.options[idx]) {
        textEl.textContent = q.options[idx];
      }
    });

    startQuestionTimer(q.timeLimit || 10);
  }

  function renderResolutionOnPhone(res) {
    isQuestionActive = false;
    stopQuestionTimer();

    // Revelar sobre las opciones la respuesta correcta y la seleccionada
    const optButtons = phoneOptionsStack ? phoneOptionsStack.querySelectorAll('.phone-opt-card') : [];
    optButtons.forEach((btn, idx) => {
      btn.disabled = true;
      btn.classList.remove('selected', 'is-selected');
      if (idx === res.correctIndex) {
        btn.classList.add('is-correct');
      } else if (idx === selectedOptionIndex) {
        btn.classList.add('is-wrong');
      }
    });

    if (phoneVoteStatus) phoneVoteStatus.style.display = 'none';

    // Mostrar el desglose de resultados limpio y vertical
    phoneWaitCard.style.display = 'none';
    if (phoneTopicStage) phoneTopicStage.style.display = 'none';
    phoneResultCard.style.display = 'flex';

    const teamResult = (res.resultsByTeam && myTeam) ? res.resultsByTeam[myTeam.id] : null;
    const isCorrect = teamResult ? Boolean(teamResult.isCorrect) : false;

    const badgeEl = document.getElementById('phone-result-badge');
    if (badgeEl) {
      badgeEl.className = `phone-result-badge ${isCorrect ? 'is-correct' : 'is-wrong'}`;
    }

    if (phoneResultVerdict) {
      phoneResultVerdict.textContent = isCorrect ? '¡Correcto!' : 'Incorrecto';
    }

    if (phoneResultKm) {
      phoneResultKm.textContent = isCorrect ? `+${res.kmStake || 2} km` : '+0 km';
    }

    if (phoneResultExplanation) {
      phoneResultExplanation.textContent = res.explanation
        ? `${res.explanation}`
        : (res.correctText ? `Respuesta correcta: ${res.correctText}` : '');
    }
  }

  // Enviar voto al tocar una opción
  if (phoneOptionsStack) {
    phoneOptionsStack.querySelectorAll('.phone-opt-card').forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        if (selectedOptionIndex !== null) return; // Ya votó en esta ronda

        selectedOptionIndex = idx;
        if (navigator.vibrate) navigator.vibrate(35);

        // Bloquear todos los botones para que no se altere el voto
        phoneOptionsStack.querySelectorAll('.phone-opt-card').forEach(b => {
          b.classList.remove('selected', 'is-selected');
          b.disabled = true;
        });
        btn.classList.add('is-selected', 'selected');

        if (phoneVoteStatus) {
          phoneVoteStatus.style.display = 'block';
          const voteText = phoneVoteStatus.querySelector('.vote-status-text');
          const optLetter = ['A', 'B', 'C', 'D'][idx];
          if (voteText) {
            voteText.textContent = `¡Opción (${optLetter}) registrada! Esperando cierre de ronda...`;
          }
        }

        socket.emit('team:submit_answer', { optionIndex: idx });
      });
    });
  }

  // Eventos de Socket.io en tiempo real
  socket.on('state:update', state => {
    gameState = state;
    if (myTeam) renderControllerState(state);
  });

  socket.on('state:sync', state => {
    gameState = state;
    if (myTeam) renderControllerState(state);
  });

  socket.on('question:new', data => {
    if (!myTeam) return;
    const q = data.question || data;
    showQuestionOnPhone(q);
  });

  socket.on('question:resolved', res => {
    if (!myTeam) return;
    renderResolutionOnPhone(res);
  });

  socket.on('turn:started', () => {
    if (!myTeam || !gameState) return;
    renderControllerState(gameState);
  });

  socket.on('dice:rolled', (data) => {
    if (!myTeam) return;
    const roll = (data && (data.diceResult || data.dice || data)) || {};
    const catName = data.categoryName || roll.categoryName || (roll.category && roll.category.name) || 'Cultura General';
    const catColor = data.categoryColor || roll.categoryColor || (roll.category && roll.category.color) || '#dd4f19';
    const stakeKm = data.stakeKm || roll.stakeKm || 2;

    phoneWaitCard.style.display = 'none';
    phoneQuestionStage.style.display = 'none';
    phoneResultCard.style.display = 'none';

    if (phoneTopicStage) {
      phoneTopicStage.style.display = 'flex';
      if (phoneTopicTitle) phoneTopicTitle.textContent = catName;
      if (phoneTopicDot) {
        phoneTopicDot.style.backgroundColor = catColor;
        phoneTopicDot.style.boxShadow = `0 0 12px ${catColor}`;
      }
      if (phoneTopicStake) phoneTopicStake.textContent = `Por ${stakeKm} km de avance`;
      if (phoneTopicBar) {
        phoneTopicBar.style.animation = 'none';
        void phoneTopicBar.offsetWidth;
        phoneTopicBar.style.animation = 'phoneTopicProgress 3.2s linear forwards';
      }
    }
  });

  socket.on('game:reset_to_lobby', () => {
    myTeam = null;
    currentQuestion = null;
    selectedOptionIndex = null;
    isQuestionActive = false;
    sessionStorage.removeItem('maraton_team_id');
    sessionStorage.removeItem('maraton_team_token');
    sessionStorage.removeItem('maraton_team_name');
    sessionStorage.removeItem('maraton_team_avatar');
    sessionStorage.removeItem('maraton_team_color');
    if (phoneTopicStage) phoneTopicStage.style.display = 'none';
    controllerView.style.display = 'none';
    connectView.style.display = 'block';
    if (connectErrorBox) connectErrorBox.style.display = 'none';
    socket.emit('lobby:get_available_slots', {}, res => {
      if (res && res.slots) renderSlotSelector(res.slots);
    });
  });
});
