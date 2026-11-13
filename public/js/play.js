/**
 * play.js - Mando Móvil Oficial de Maratón Clásico (Modo Simultáneo con Avatares y Colores)
 * - Los equipos personalizan su ficha con su Nombre, Avatar vectorial y Color.
 * - Todos los equipos juegan y responden simultáneamente durante 15 segundos.
 */

document.addEventListener('DOMContentLoaded', () => {
  const socket = io();

  const urlParams = new URLSearchParams(window.location.search);
  const roomCode = (urlParams.get('room') || 'MARA').toUpperCase();

  const AVATAR_DEFS = [
    { id: 'zorro', name: 'Zorro', gradient: 'linear-gradient(135deg, #ffedd5 0%, #fed7aa 100%)' },
    { id: 'leon', name: 'León', gradient: 'linear-gradient(135deg, #fef08a 0%, #fde047 100%)' },
    { id: 'panda', name: 'Panda', gradient: 'linear-gradient(135deg, #f1f5f9 0%, #cbd5e1 100%)' },
    { id: 'tigre', name: 'Tigre', gradient: 'linear-gradient(135deg, #fed7aa 0%, #fb923c 100%)' },
    { id: 'oso', name: 'Oso', gradient: 'linear-gradient(135deg, #fef3c7 0%, #d97706 100%)' },
    { id: 'perro', name: 'Perro', gradient: 'linear-gradient(135deg, #ffedd5 0%, #f97316 100%)' },
    { id: 'gato', name: 'Gato', gradient: 'linear-gradient(135deg, #fce7f3 0%, #f472b6 100%)' },
    { id: 'conejo', name: 'Conejo', gradient: 'linear-gradient(135deg, #ffe4e6 0%, #fda4af 100%)' },
    { id: 'mono', name: 'Mono', gradient: 'linear-gradient(135deg, #fae8ff 0%, #e879f9 100%)' },
    { id: 'unicornio', name: 'Unicornio', gradient: 'linear-gradient(135deg, #ede9fe 0%, #c084fc 100%)' },
    { id: 'dragon', name: 'Dragón', gradient: 'linear-gradient(135deg, #ccfbf1 0%, #2dd4bf 100%)' },
    { id: 'aguila', name: 'Águila', gradient: 'linear-gradient(135deg, #e0f2fe 0%, #38bdf8 100%)' },
    { id: 'robot', name: 'Robot', gradient: 'linear-gradient(135deg, #dcfce7 0%, #4ade80 100%)' },
    { id: 'cohete', name: 'Cohete', gradient: 'linear-gradient(135deg, #e0e7ff 0%, #818cf8 100%)' },
    { id: 'fuego', name: 'Fuego', gradient: 'linear-gradient(135deg, #fee2e2 0%, #f87171 100%)' },
    { id: 'corona', name: 'Corona', gradient: 'linear-gradient(135deg, #fef9c3 0%, #facc15 100%)' },
    { id: 'diamante', name: 'Diamante', gradient: 'linear-gradient(135deg, #cffafe 0%, #22d3ee 100%)' },
    { id: 'estrella', name: 'Estrella', gradient: 'linear-gradient(135deg, #fef08a 0%, #f59e0b 100%)' },
    { id: 'rayo', name: 'Rayo', gradient: 'linear-gradient(135deg, #fef9c3 0%, #fbbf24 100%)' },
    { id: 'trofeo', name: 'Trofeo', gradient: 'linear-gradient(135deg, #fde68a 0%, #f59e0b 100%)' }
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

  function getAppleGradient(hex) {
    if (!hex) return 'linear-gradient(135deg, #ff7b72 0%, #d93829 100%)';
    const lower = hex.toLowerCase();
    return APPLE_GRADIENTS[lower] || `linear-gradient(135deg, ${hex}cc 0%, ${hex} 100%)`;
  }

  function getAvatarHtml(avatarId) {
    const valid = AVATAR_DEFS.find(a => a.id === avatarId);
    const id = valid ? valid.id : 'zorro';
    return `<img src="/img/avatars/${id}.png" class="avatar-3d-img" alt="${id}">`;
  }

  let selectedAvatar = 'zorro';
  let selectedColor = '#d93829';
  let selectedTeamId = null;
  let myTeam = null;
  let gameState = null;
  let selectedOptionIndex = null;
  let timerInterval = null;
  let diceWatchdogTimer = null;
  let questionDeadlineMs = 0;
  let questionTotalMs = 15000;
  let activeQuestionKey = null;
  let isQuestionActive = false;
  let serverOffsetMs = 0;
  let bestRttMs = Infinity;
  let hasClockOffset = false;
  let lastTokenVisualKey = '';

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
      tokenPreviewCircle.style.background = getAppleGradient(selectedColor);
    }
    if (tokenPreviewIcon) {
      tokenPreviewIcon.innerHTML = getAvatarHtml(selectedAvatar);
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
      btn.style.background = av.gradient;
      btn.innerHTML = `<img src="/img/avatars/${av.id}.png" class="avatar-3d-img" alt="${av.name}">`;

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

  function measureClockOffset(samples = 3) {
    let count = 0;
    function pingOnce() {
      if (!socket || !socket.connected) return;
      const clientSentAt = Date.now();
      socket.emit('time:sync', { clientSentAt }, (res) => {
        if (!res || !res.serverNow) return;
        const now = Date.now();
        const rtt = Math.max(0, now - (res.clientSentAt || clientSentAt));
        if (rtt <= bestRttMs + 40 || !hasClockOffset) {
          if (rtt < bestRttMs || !hasClockOffset) {
            bestRttMs = rtt;
            serverOffsetMs = res.serverNow + (rtt / 2) - now;
            hasClockOffset = true;
            if (isQuestionActive && activeQuestionEndsAt > 0) {
              questionDeadlineMs = activeQuestionEndsAt - serverOffsetMs;
              renderPhoneTimerTick();
            }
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

  let activeQuestionEndsAt = 0;

  function rejoinTeamOnConnect() {
    try {
      const savedTeamId = (myTeam && myTeam.id) || sessionStorage.getItem('maraton_team_id');
      const savedCustomName = (myTeam && myTeam.name) || sessionStorage.getItem('maraton_custom_name') || '';
      const savedAvatar = (myTeam && myTeam.avatar) || sessionStorage.getItem('maraton_avatar') || 'rayo';
      const savedColor = (myTeam && myTeam.color) || sessionStorage.getItem('maraton_color') || '#d93829';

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
  }

  socket.on('connect', () => {
    bestRttMs = Infinity;
    measureClockOffset(3);
    rejoinTeamOnConnect();
  });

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

  // Temporizador sincronizado contra deadline local derivado del tiempo restante del servidor
  function renderPhoneTimerTick() {
    if (!questionDeadlineMs) return;
    const remainingMs = Math.max(0, questionDeadlineMs - Date.now());
    const remainingSec = Math.ceil(remainingMs / 1000);
    const ratio = questionTotalMs > 0 ? Math.max(0, Math.min(1, remainingMs / questionTotalMs)) : 0;

    if (phoneTimerCount) {
      phoneTimerCount.textContent = `${remainingSec} s`;
    }
    if (phoneTimerBar) {
      phoneTimerBar.style.transition = 'none';
      phoneTimerBar.style.transform = `scaleX(${ratio})`;
    }

    if (remainingMs <= 0) {
      if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
      }
    }
  }

  function syncQuestionTimerFromPayload(qOrSeconds) {
    let totalMs = 15000;
    let remainingMs = 15000;
    let endsAt = 0;
    let token = '';

    if (typeof qOrSeconds === 'number') {
      totalMs = Math.max(1000, qOrSeconds * 1000);
      remainingMs = totalMs;
    } else if (qOrSeconds && typeof qOrSeconds === 'object') {
      const limitSec = Number(qOrSeconds.timeLimit || qOrSeconds.timeLimitSec || 15);
      totalMs = Number(qOrSeconds.questionDurationMs) > 0
        ? Number(qOrSeconds.questionDurationMs)
        : Math.max(1000, limitSec * 1000);
      endsAt = Number(qOrSeconds.questionEndsAt) || 0;
      token = qOrSeconds.questionToken || qOrSeconds.prompt || qOrSeconds.question || '';

      if (typeof qOrSeconds.remainingMs === 'number' && Number.isFinite(qOrSeconds.remainingMs)) {
        remainingMs = Math.max(0, Math.min(totalMs, qOrSeconds.remainingMs));
      } else {
        remainingMs = totalMs;
      }
    }

    const isSameToken = Boolean(token && token === activeQuestionKey && questionDeadlineMs > 0);
    questionTotalMs = totalMs;
    if (endsAt > 0) {
      activeQuestionEndsAt = endsAt;
    }

    if (hasClockOffset && endsAt > 0) {
      // Deadline fijo basado en el reloj del servidor + compensación de RTT: jamás salta por jitter
      questionDeadlineMs = endsAt - serverOffsetMs;
    } else if (!isSameToken) {
      questionDeadlineMs = Date.now() + remainingMs;
    } else {
      const candidateDeadline = Date.now() + remainingMs;
      if (Math.abs(candidateDeadline - questionDeadlineMs) > 1200) {
        questionDeadlineMs = candidateDeadline;
      }
    }

    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }

    renderPhoneTimerTick();

    if (Math.max(0, questionDeadlineMs - Date.now()) > 0) {
      timerInterval = setInterval(renderPhoneTimerTick, 100);
    }
  }

  function startQuestionTimer(seconds = 15) {
    syncQuestionTimerFromPayload(seconds);
  }

  function stopQuestionTimer() {
    questionDeadlineMs = 0;
    activeQuestionEndsAt = 0;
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

    const tokenVisualKey = `${myTeam.color || ''}|${myTeam.avatar || 'zorro'}`;
    if (myTeamToken && tokenVisualKey !== lastTokenVisualKey) {
      lastTokenVisualKey = tokenVisualKey;
      myTeamToken.style.background = getAppleGradient(myTeam.color);
      myTeamToken.innerHTML = getAvatarHtml(myTeam.avatar || 'zorro');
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
          phoneLobbyToken.style.background = getAppleGradient(myTeam.color);
          phoneLobbyToken.innerHTML = getAvatarHtml(myTeam.avatar || 'zorro');
        }
        if (phoneLobbyName) phoneLobbyName.textContent = myTeam.name;
        if (phoneLobbyChips) {
          const connectedTeams = (state.teams || []).filter(t => t.connected);
          phoneLobbyChips.innerHTML = connectedTeams.map(t => `
            <span class="phone-roster-chip" style="--chip-bg: ${t.color}">
              <span class="phone-roster-chip-token" style="background: ${getAppleGradient(t.color)};">${getAvatarHtml(t.avatar || 'zorro')}</span>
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
      const qKey = state.currentQuestion.questionToken || state.currentQuestion.prompt || state.currentQuestion.question || '';
      if (!isQuestionActive || activeQuestionKey !== qKey) {
        showQuestionOnPhone(state.currentQuestion);
      } else {
        syncQuestionTimerFromPayload(state.currentQuestion);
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
        const stakeKm = 1;
        if (phoneTopicTitle) phoneTopicTitle.textContent = catName;
        if (phoneTopicDot) {
          phoneTopicDot.style.backgroundColor = catColor;
          phoneTopicDot.style.boxShadow = `0 0 12px ${catColor}`;
        }
        if (phoneTopicStake) phoneTopicStake.textContent = 'Por 1 km de avance';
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
      waitActiveToken.style.background = getAppleGradient(myTeam.color);
      waitActiveToken.innerHTML = getAvatarHtml(myTeam.avatar || 'zorro');
    }
    if (waitActiveName) {
      waitActiveName.textContent = '¡Listos para la siguiente pregunta!';
    }
    if (waitPhaseTitle) {
      waitPhaseTitle.textContent = 'Esperando al anfitrión';
    }
    if (waitPhaseDesc) {
      waitPhaseDesc.textContent = 'El anfitrión hará girar el dado en el tablero para comenzar la ronda de 15 segundos.';
    }
  }

  function showQuestionOnPhone(q) {
    if (diceWatchdogTimer) {
      clearTimeout(diceWatchdogTimer);
      diceWatchdogTimer = null;
    }
    const qKey = q.questionToken || q.prompt || q.question || '';
    if (isQuestionActive && activeQuestionKey === qKey) {
      syncQuestionTimerFromPayload(q);
      return;
    }

    isQuestionActive = true;
    activeQuestionKey = qKey;
    selectedOptionIndex = null;

    phoneWaitCard.style.display = 'none';
    if (phoneTopicStage) phoneTopicStage.style.display = 'none';
    phoneResultCard.style.display = 'none';
    phoneQuestionStage.style.display = 'flex';

    if (phoneVoteStatus) phoneVoteStatus.style.display = 'none';

    const cat = q.category || q.categoryInfo || {};
    if (phoneCatDot) phoneCatDot.style.backgroundColor = cat.color || '#dd4f19';
    if (phoneCatTitle) phoneCatTitle.textContent = cat.name || 'Cultura General';
    if (phoneStakeBadge) phoneStakeBadge.textContent = 'Por 1 km';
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

    syncQuestionTimerFromPayload(q);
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
      phoneResultKm.textContent = isCorrect ? '+1 km' : '+0 km';
    }

    if (phoneResultExplanation) {
      phoneResultExplanation.textContent = '';
      phoneResultExplanation.style.display = 'none';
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
    const stakeKm = 1;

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
      if (phoneTopicStake) phoneTopicStake.textContent = 'Por 1 km de avance';
      if (phoneTopicBar) {
        phoneTopicBar.style.animation = 'none';
        void phoneTopicBar.offsetWidth;
        phoneTopicBar.style.animation = 'phoneTopicProgress 3.2s linear forwards';
      }
    }

    // Respaldo: si por latencia o microcorte no llegó question:new a los 3.8s, pedir sync
    if (diceWatchdogTimer) clearTimeout(diceWatchdogTimer);
    diceWatchdogTimer = setTimeout(() => {
      diceWatchdogTimer = null;
      if (!isQuestionActive && socket && socket.connected && myTeam) {
        socket.emit('room:request_sync', { roomCode });
      }
    }, 3800);
  });

  // Re-sincronizar inmediatamente al volver de segundo plano o desbloquear pantalla
  function handleVisibilityResync() {
    if (document.visibilityState === 'hidden') return;
    if (isQuestionActive && questionDeadlineMs > 0) {
      renderPhoneTimerTick();
    }
    if (socket && socket.connected && myTeam) {
      socket.emit('room:request_sync', { roomCode });
    }
  }

  document.addEventListener('visibilitychange', handleVisibilityResync);
  window.addEventListener('pageshow', handleVisibilityResync);
  window.addEventListener('focus', handleVisibilityResync);

  socket.on('game:reset_to_lobby', () => {
    myTeam = null;
    selectedOptionIndex = null;
    isQuestionActive = false;
    activeQuestionKey = null;
    stopQuestionTimer();
    try {
      sessionStorage.removeItem('maraton_team_id');
      sessionStorage.removeItem('maraton_custom_name');
      sessionStorage.removeItem('maraton_avatar');
      sessionStorage.removeItem('maraton_color');
    } catch (_) {}
    if (phoneTopicStage) phoneTopicStage.style.display = 'none';
    controllerView.style.display = 'none';
    connectView.style.display = 'block';
    if (connectErrorBox) connectErrorBox.style.display = 'none';
  });
});
