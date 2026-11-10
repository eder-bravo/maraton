/**
 * play.js - Controlador Oficial para el Celular Único por Equipo (Maratón Clásico)
 * - Cuando NO es tu turno, muestra una pantalla clara indicando qué equipo está jugando
 *   (con su ficha, color y fase actual), sin mostrar opciones de respuesta confusas.
 * - En tu turno, te permite elegir si juegas por 1 km o por 2 km antes de girar el dado.
 * - Al terminar una pregunta, el equipo que ya jugó sólo ve su resultado (sin botón),
 *   y el equipo al que le toca ve el botón "¡Me toca!" para iniciar su turno.
 */

document.addEventListener('DOMContentLoaded', () => {
  const socket = io();

  const urlParams = new URLSearchParams(window.location.search);
  const roomCode = (urlParams.get('room') || 'MARA').toUpperCase();

  let selectedTeamId = (urlParams.get('team') || 'rojo').toLowerCase();
  let myTeam = null;
  let gameState = null;
  let selectedOptionIndex = null;
  let lastTurnNotifiedKey = '';

  const connectView = document.getElementById('connect-view');
  const connectTeamForm = document.getElementById('connect-team-form');
  const teamPickGrid = document.getElementById('team-pick-grid');
  const slotSelectionHint = document.getElementById('slot-selection-hint');
  const inputCustomName = document.getElementById('input-custom-name');
  const connectErrorBox = document.getElementById('connect-error-box');

  const controllerView = document.getElementById('controller-view');
  const myTeamToken = document.getElementById('my-team-token');
  const myTeamName = document.getElementById('my-team-name');
  const myTeamKm = document.getElementById('my-team-km');
  const phoneIgKm = document.getElementById('phone-ig-km');

  const turnStatusHeadline = document.getElementById('turn-status-headline');
  const turnStatusSub = document.getElementById('turn-status-sub');

  const phoneLobbyWait = document.getElementById('phone-lobby-wait');
  const phoneLobbyToken = document.getElementById('phone-lobby-token');
  const phoneLobbyName = document.getElementById('phone-lobby-name');
  const phoneLobbyChips = document.getElementById('phone-lobby-chips');

  const phoneRollCard = document.getElementById('phone-roll-card');
  const phoneDiePreview = document.getElementById('phone-die-preview');
  const phoneDiePips = document.getElementById('phone-die-pips');
  const phoneRollTitle = document.getElementById('phone-roll-title');
  const phoneRollDesc = document.getElementById('phone-roll-desc');
  const btnRollDice = document.getElementById('btn-roll-dice');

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
  const phoneQuestionText = document.getElementById('phone-question-text');
  const phoneOptionsStack = document.getElementById('phone-options-stack');
  const phoneConfirmFooter = document.getElementById('phone-confirm-footer');
  const btnConfirmAnswer = document.getElementById('btn-confirm-answer');

  const phoneResultCard = document.getElementById('phone-result-card');
  const phoneResultTag = document.getElementById('phone-result-tag');
  const phoneResultVerdict = document.getElementById('phone-result-verdict');
  const phoneResultKm = document.getElementById('phone-result-km');
  const phoneResultExplanation = document.getElementById('phone-result-explanation');
  const phoneHandoffWait = document.getElementById('phone-handoff-wait');
  const phoneNextTeamLabel = document.getElementById('phone-next-team-label');
  const phoneHandoffMine = document.getElementById('phone-handoff-mine');
  const btnPhoneNextTurn = document.getElementById('btn-phone-next-turn');

  const btnConnectTeam = document.getElementById('btn-connect-team');

  const DEFAULT_SLOTS = [
    { id: 'rojo', token: '1', color: '#d93829', defaultName: 'Rojo' },
    { id: 'azul', token: '2', color: '#1d63b8', defaultName: 'Azul' },
    { id: 'verde', token: '3', color: '#1b8a4b', defaultName: 'Verde' },
    { id: 'amarillo', token: '4', color: '#d97706', defaultName: 'Amarillo' },
    { id: 'morado', token: '5', color: '#7c3aed', defaultName: 'Morado' },
    { id: 'naranja', token: '6', color: '#ea580c', defaultName: 'Naranja' },
    { id: 'cian', token: '7', color: '#0891b2', defaultName: 'Cian' },
    { id: 'rosa', token: '8', color: '#db2777', defaultName: 'Rosa' },
    { id: 'lima', token: '9', color: '#65a30d', defaultName: 'Lima' },
    { id: 'indigo', token: '10', color: '#4338ca', defaultName: 'Índigo' },
    { id: 'esmeralda', token: '11', color: '#059669', defaultName: 'Esmeralda' },
    { id: 'terracota', token: '12', color: '#c2410c', defaultName: 'Terracota' },
    { id: 'fucsia', token: '13', color: '#86198f', defaultName: 'Fucsia' },
    { id: 'bronce', token: '14', color: '#a16207', defaultName: 'Bronce' },
    { id: 'grafito', token: '15', color: '#334155', defaultName: 'Grafito' }
  ];

  function renderSlotsGrid(slotsData) {
    if (!teamPickGrid) return;
    const slots = (Array.isArray(slotsData) && slotsData.length > 0) ? slotsData : DEFAULT_SLOTS;
    teamPickGrid.innerHTML = '';
    let freeCount = 0;

    slots.forEach(slot => {
      const isTaken = Boolean(slot.isTaken);
      if (!isTaken) freeCount++;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `team-slot-btn ${slot.id === selectedTeamId && !isTaken ? 'selected' : ''} ${isTaken ? 'is-taken' : ''}`;
      btn.dataset.team = slot.id;
      btn.style.setProperty('--slot-color', slot.color);
      btn.setAttribute('aria-disabled', isTaken ? 'true' : 'false');
      btn.title = isTaken ? `Apartado (${slot.teamName || 'Equipo'})` : `Ficha #${slot.token} ${slot.defaultName}`;

      btn.innerHTML = `
        <span class="slot-token-badge" style="background-color: ${slot.color};">${slot.token}</span>
        <span class="slot-name-label">${slot.defaultName}</span>
        <span class="slot-taken-tag">Ocupado</span>
      `;

      btn.addEventListener('click', () => {
        if (isTaken) return;
        selectedTeamId = slot.id;
        teamPickGrid.querySelectorAll('.team-slot-btn').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        if (slotSelectionHint) {
          slotSelectionHint.textContent = `Ficha seleccionada: #${slot.token} - ${slot.defaultName}`;
        }
      });

      teamPickGrid.appendChild(btn);
    });

    if (slotSelectionHint) {
      const activeSlot = slots.find(s => s.id === selectedTeamId);
      if (activeSlot && !activeSlot.isTaken) {
        slotSelectionHint.textContent = `Ficha seleccionada: #${activeSlot.token} - ${activeSlot.defaultName}`;
      } else {
        const firstFree = slots.find(s => !s.isTaken);
        if (firstFree) {
          selectedTeamId = firstFree.id;
          slotSelectionHint.textContent = `Ficha seleccionada: #${firstFree.token} - ${firstFree.defaultName}`;
          const matchBtn = teamPickGrid.querySelector(`[data-team="${selectedTeamId}"]`);
          if (matchBtn) matchBtn.classList.add('selected');
        } else {
          slotSelectionHint.textContent = 'Todos los 15 lugares están apartados.';
        }
      }
    }

    if (btnConnectTeam) {
      if (freeCount === 0) {
        btnConnectTeam.disabled = true;
        btnConnectTeam.textContent = 'Lugares agotados (15/15)';
        connectErrorBox.textContent = 'Se ha alcanzado el límite máximo de 15 equipos.';
        connectErrorBox.style.display = 'block';
      } else {
        btnConnectTeam.disabled = false;
        btnConnectTeam.textContent = 'Conectar equipo';
        if (connectErrorBox.textContent === 'Se ha alcanzado el límite máximo de 15 equipos.') {
          connectErrorBox.style.display = 'none';
        }
      }
    }
  }

  // Render inicial de slots
  renderSlotsGrid(DEFAULT_SLOTS);

  // Consultar estado previo de la sala para saber equipos apartados
  socket.emit('lobby:preview', { roomCode }, res => {
    if (res && res.state) {
      gameState = res.state;
      if (res.state.availableSlots) {
        renderSlotsGrid(res.state.availableSlots);
      }
    }
  });

  // Re-conexión automática si este celular ya tenía apartado su lugar en esta sesión
  try {
    const savedTeamId = sessionStorage.getItem('maraton_team_id');
    const savedCustomName = sessionStorage.getItem('maraton_custom_name') || '';
    if (savedTeamId) {
      socket.emit('team:connect', {
        roomCode,
        teamId: savedTeamId,
        customName: savedCustomName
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

  connectTeamForm.addEventListener('submit', e => {
    e.preventDefault();
    connectErrorBox.style.display = 'none';

    const customName = inputCustomName.value.trim();

    socket.emit('team:connect', {
      roomCode,
      teamId: selectedTeamId,
      customName
    }, res => {
      if (!res || res.error) {
        connectErrorBox.textContent = (res && res.error) ? res.error : 'No fue posible apartar el equipo.';
        connectErrorBox.style.display = 'block';
        if (res && res.state && res.state.teams) {
          updateTeamPicker(res.state.teams);
        }
        return;
      }

      myTeam = res.team;
      gameState = res.state;

      try {
        sessionStorage.setItem('maraton_team_id', myTeam.id);
        sessionStorage.setItem('maraton_custom_name', myTeam.name);
      } catch (_) {}

      connectView.style.display = 'none';
      controllerView.style.display = 'flex';

      renderControllerState(gameState);
    });
  });

  function renderDiePipsOnPhone(faceNumber) {
    const pipPositions = {
      1: [[50, 50]],
      2: [[30, 30], [70, 70]],
      3: [[30, 30], [50, 50], [70, 70]],
      4: [[30, 30], [70, 30], [30, 70], [70, 70]],
      5: [[30, 30], [70, 30], [50, 50], [30, 70], [70, 70]],
      6: [[30, 26], [70, 26], [30, 50], [70, 50], [30, 74], [70, 74]]
    };

    const coords = pipPositions[faceNumber] || pipPositions[5];
    phoneDiePips.innerHTML = coords.map(([cx, cy]) => {
      const fill = (faceNumber === 1 || (faceNumber === 5 && cx === 50 && cy === 50)) ? '#dd4f19' : '#141614';
      const r = faceNumber === 1 ? 12 : 8;
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`;
    }).join('');
  }

  function renderWaitingStage(activeTeam, state) {
    phoneRollCard.style.display = 'none';
    phoneQuestionStage.style.display = 'none';
    phoneResultCard.style.display = 'none';
    phoneWaitCard.style.display = 'flex';

    const otherName = activeTeam ? activeTeam.name : 'Otro equipo';
    const otherColor = activeTeam ? activeTeam.color : '#d93829';
    const otherToken = activeTeam ? (activeTeam.token || activeTeam.icon || '1') : '1';

    waitActiveBanner.style.setProperty('--wait-team-color', otherColor);
    waitActiveToken.style.backgroundColor = otherColor;
    waitActiveToken.textContent = otherToken;
    waitActiveName.textContent = otherName;

    if (state.phase === 'question' && state.currentQuestion) {
      const q = state.currentQuestion;
      const catName = q.category?.name || 'Cultura General';
      const stake = q.stakeKm || 2;
      waitPhaseTitle.textContent = `Respondiendo ${catName} por ${stake}\u00A0km`;
      waitPhaseDesc.textContent = `${otherName} está eligiendo su respuesta en este momento. Observa la pregunta en la pantalla del tablero.`;
    } else if (state.phase === 'dice_rolling') {
      waitPhaseTitle.textContent = `${otherName} está girando el dado`;
      waitPhaseDesc.textContent = 'Sorteando la categoría de la pregunta en el tablero principal.';
    } else {
      waitPhaseTitle.textContent = `Esperando el tiro de ${otherName}`;
      waitPhaseDesc.textContent = `${otherName} tiene el turno para elegir distancia y lanzar el dado. Te avisaremos aquí cuando te toque.`;
    }
  }

  function renderControllerState(state) {
    if (!state || !myTeam) return;

    const updatedMyTeam = state.teams.find(t => t.id === myTeam.id);
    if (updatedMyTeam) {
      myTeam = updatedMyTeam;
    }

    myTeamToken.style.backgroundColor = myTeam.color;
    myTeamToken.textContent = myTeam.token || myTeam.icon || '1';
    myTeamName.textContent = myTeam.name;
    myTeamKm.textContent = `${myTeam.km}\u00A0km`;
    phoneIgKm.textContent = `${state.ignorancia ? state.ignorancia.km : 0}\u00A0km`;

    // Si la partida está en sala de espera (lobby), mostrar pantalla de espera hasta que el anfitrión comience
    if (state.phase === 'lobby') {
      phoneRollCard.style.display = 'none';
      phoneWaitCard.style.display = 'none';
      phoneQuestionStage.style.display = 'none';
      phoneResultCard.style.display = 'none';
      if (phoneLobbyWait) {
        phoneLobbyWait.style.display = 'flex';
        if (phoneLobbyToken) {
          phoneLobbyToken.textContent = myTeam.token || '1';
          phoneLobbyToken.style.backgroundColor = myTeam.color || '#d93829';
        }
        if (phoneLobbyName) {
          phoneLobbyName.textContent = myTeam.name;
        }
        if (phoneLobbyChips) {
          const connectedTeams = (state.teams || []).filter(t => t.connected);
          phoneLobbyChips.innerHTML = connectedTeams.map(t => `
            <span class="phone-roster-chip">
              <span class="phone-roster-chip-token" style="background-color: ${t.color};">${t.token}</span>
              <span>${t.name}</span>
            </span>
          `).join('');
        }
      }
      turnStatusHeadline.textContent = 'Sala de espera';
      turnStatusHeadline.style.color = '#b45309';
      return;
    }

    if (phoneLobbyWait) phoneLobbyWait.style.display = 'none';

    if (state.phase === 'resolved' && state.resolution) {
      renderResolutionOnPhone(state.resolution);
      return;
    }

    const activeTeam = state.activeTeam || state.teams[state.currentTeamIndex];
    const isMyTurn = Boolean(activeTeam && activeTeam.id === myTeam.id);

    if (isMyTurn) {
      turnStatusHeadline.textContent = 'Es tu turno ahora';
      turnStatusHeadline.style.color = '#e5a812';
      phoneWaitCard.style.display = 'none';

      if (state.phase === 'turn_start' || state.phase === 'dice_rolling') {
        phoneRollCard.style.display = 'flex';
        phoneQuestionStage.style.display = 'none';
        phoneResultCard.style.display = 'none';

        if (state.phase === 'turn_start') {
          turnStatusSub.textContent = 'Tu turno está activo';
          const notifyKey = `${state.roundNumber}-${myTeam.id}-turn_start`;
          if (notifyKey !== lastTurnNotifiedKey) {
            lastTurnNotifiedKey = notifyKey;
            if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
            if (window.maratonAudio) window.maratonAudio.playTurnChime();
          }

          phoneDiePreview.classList.remove('rolling');
          renderDiePipsOnPhone(5);
          phoneRollTitle.textContent = 'Es el turno de tu equipo';
          phoneRollDesc.textContent = 'Gira el dado para sortear la materia en el tablero principal.';
          btnRollDice.disabled = false;
          btnRollDice.textContent = 'Girar el dado';
        } else {
          btnRollDice.disabled = true;
          btnRollDice.textContent = 'Girando el dado...';
        }
      } else if (state.phase === 'question' && state.currentQuestion) {
        phoneRollCard.style.display = 'none';
        phoneResultCard.style.display = 'none';
        phoneQuestionStage.style.display = 'flex';

        renderQuestionOnPhone(state.currentQuestion, state.selectedOption);
      }
    } else {
      const otherName = activeTeam ? activeTeam.name : 'Otro equipo';
      turnStatusHeadline.textContent = `En espera · Juega ${otherName}`;
      turnStatusHeadline.style.color = '#9aa39c';

      renderWaitingStage(activeTeam, state);
    }
  }

  function renderQuestionOnPhone(q, currentSelectedOption) {
    const catColor = q.category?.color || '#dd4f19';
    phoneCatDot.style.backgroundColor = catColor;
    phoneCatTitle.textContent = q.category?.name || 'Cultura General';
    phoneStakeBadge.textContent = `Por ${q.stakeKm || 2}\u00A0km`;
    phoneQuestionText.textContent = q.prompt || q.question;

    const letters = ['A', 'B', 'C', 'D'];
    phoneOptionsStack.querySelectorAll('.phone-opt-card').forEach((btn, idx) => {
      btn.classList.remove('is-selected', 'is-correct', 'is-wrong');
      btn.disabled = false;
      btn.querySelector('.phone-opt-key').textContent = letters[idx];
      btn.querySelector('.phone-opt-text').textContent = q.options[idx] || '';

      if (currentSelectedOption === idx) {
        btn.classList.add('is-selected');
      }
    });

    setupOptionButtons();

    phoneConfirmFooter.style.display = 'block';
    if (currentSelectedOption !== null && currentSelectedOption !== undefined) {
      selectedOptionIndex = currentSelectedOption;
      btnConfirmAnswer.disabled = false;
      btnConfirmAnswer.textContent = `Confirmar opción ${letters[currentSelectedOption]}`;
    } else {
      selectedOptionIndex = null;
      btnConfirmAnswer.disabled = true;
      btnConfirmAnswer.textContent = 'Selecciona una opción';
    }
  }

  function renderResolutionOnPhone(res) {
    if (!myTeam || !res) return;

    phoneRollCard.style.display = 'none';
    phoneWaitCard.style.display = 'none';
    phoneQuestionStage.style.display = 'none';
    phoneResultCard.style.display = 'block';

    const wasAnsweringTeam = Boolean(res.teamId === myTeam.id);
    const isNextTeam = Boolean(res.nextTeam === myTeam.id);
    const nextTeamName = res.nextTeamName || 'el siguiente equipo';

    if (wasAnsweringTeam) {
      phoneResultTag.textContent = 'Resultado de tu turno';
    } else {
      phoneResultTag.textContent = `Turno de ${res.teamName || 'equipo anterior'}`;
    }

    if (res.isCorrect) {
      phoneResultVerdict.textContent = `Respuesta correcta · ${res.teamName}`;
      phoneResultVerdict.style.color = '#15803d';
      phoneResultKm.textContent = `+${res.kmChange || res.kmGained || 1}\u00A0km en el tablero`;
      phoneResultKm.style.color = '#15803d';
    } else {
      phoneResultVerdict.textContent = `Respuesta incorrecta · ${res.teamName}`;
      phoneResultVerdict.style.color = '#b91c1c';
      phoneResultKm.textContent = `La Ignorancia avanza +${res.ignoranciaGain || 1}\u00A0km`;
      phoneResultKm.style.color = '#b91c1c';
    }

    phoneResultExplanation.textContent = res.explanation || '';

    if (isNextTeam) {
      turnStatusHeadline.textContent = '¡Te toca el siguiente turno!';
      turnStatusHeadline.style.color = '#22c55e';
      phoneHandoffWait.style.display = 'none';
      phoneHandoffMine.style.display = 'flex';
      btnPhoneNextTurn.textContent = '¡Me toca!';
      if (navigator.vibrate) navigator.vibrate([100, 50, 140]);
    } else {
      turnStatusHeadline.textContent = `Siguiente turno: ${nextTeamName}`;
      turnStatusHeadline.style.color = '#9aa39c';
      phoneHandoffMine.style.display = 'none';
      phoneHandoffWait.style.display = 'flex';
      phoneNextTeamLabel.textContent = `Ahora le toca a ${nextTeamName}`;
    }
  }

  btnRollDice.addEventListener('click', () => {
    if (btnRollDice.disabled) return;
    if (navigator.vibrate) navigator.vibrate(50);

    btnRollDice.disabled = true;
    btnRollDice.textContent = 'Girando el dado...';
    phoneDiePreview.classList.add('rolling');

    socket.emit('team:roll_dice', { roomCode }, res => {
      if (res && res.error) {
        phoneDiePreview.classList.remove('rolling');
        btnRollDice.disabled = false;
        btnRollDice.textContent = 'Girar el dado';
      }
    });
  });

  function setupOptionButtons() {
    phoneOptionsStack.querySelectorAll('.phone-opt-card').forEach(btn => {
      btn.onclick = () => {
        if (btn.disabled) return;
        const idx = parseInt(btn.dataset.index, 10);
        selectedOptionIndex = idx;

        if (navigator.vibrate) navigator.vibrate(25);

        phoneOptionsStack.querySelectorAll('.phone-opt-card').forEach(b => b.classList.remove('is-selected'));
        btn.classList.add('is-selected');

        const letter = ['A', 'B', 'C', 'D'][idx];
        btnConfirmAnswer.disabled = false;
        btnConfirmAnswer.textContent = `Confirmar respuesta (${letter})`;

        socket.emit('team:select_option', { optionIndex: idx });
      };
    });
  }

  setupOptionButtons();

  btnConfirmAnswer.addEventListener('click', () => {
    if (btnConfirmAnswer.disabled || selectedOptionIndex === null) return;
    if (navigator.vibrate) navigator.vibrate([40, 40, 60]);

    btnConfirmAnswer.disabled = true;
    btnConfirmAnswer.textContent = 'Enviando respuesta...';

    socket.emit('team:confirm_answer', { optionIndex: selectedOptionIndex });
  });

  btnPhoneNextTurn.addEventListener('click', () => {
    if (navigator.vibrate) navigator.vibrate(40);
    socket.emit('turn:next', { roomCode });
  });

  socket.on('state:sync', state => {
    gameState = state;
    if (myTeam) {
      renderControllerState(state);
    } else if (state && state.availableSlots) {
      renderSlotsGrid(state.availableSlots);
    }
  });

  socket.on('state:update', state => {
    gameState = state;
    if (myTeam) {
      renderControllerState(state);
    } else if (state && state.availableSlots) {
      renderSlotsGrid(state.availableSlots);
    }
  });

  socket.on('game:started', data => {
    if (data && data.state) {
      gameState = data.state;
      if (myTeam) {
        renderControllerState(gameState);
      }
    }
  });

  socket.on('dice:rolled', data => {
    if (!myTeam || !gameState) return;
    const activeTeam = data.activeTeam || gameState.activeTeam;
    const isMyTurn = Boolean(activeTeam && activeTeam.id === myTeam.id);
    if (!isMyTurn) return;

    const roll = data.diceResult || data.dice || {};
    phoneDiePreview.classList.add('rolling');
    setTimeout(() => {
      phoneDiePreview.classList.remove('rolling');
      renderDiePipsOnPhone(roll.dieRoll || 6);
      const catName = roll.category?.name || 'Cultura General';
      phoneRollTitle.textContent = `${catName}`;
      phoneRollDesc.textContent = 'Abriendo tarjeta oficial de pregunta...';
    }, 550);
  });

  socket.on('question:new', data => {
    if (!myTeam || !gameState) return;
    const q = data.question || data;
    selectedOptionIndex = null;
    const activeTeam = data.activeTeam || gameState.activeTeam;
    const isMyTurn = Boolean(activeTeam && activeTeam.id === myTeam.id);

    if (isMyTurn) {
      phoneRollCard.style.display = 'none';
      phoneWaitCard.style.display = 'none';
      phoneResultCard.style.display = 'none';
      phoneQuestionStage.style.display = 'flex';

      renderQuestionOnPhone({
        prompt: q.prompt || q.question,
        options: q.options,
        category: q.category || q.categoryInfo,
        stakeKm: q.stakeKm || q.kmStake || data.kmStake || 2
      }, null);
    } else {
      renderWaitingStage(activeTeam, {
        phase: 'question',
        currentQuestion: {
          category: q.category || q.categoryInfo,
          stakeKm: q.stakeKm || q.kmStake || data.kmStake || 2
        }
      });
    }
  });

  socket.on('question:resolved', res => {
    renderResolutionOnPhone(res);
  });
});
