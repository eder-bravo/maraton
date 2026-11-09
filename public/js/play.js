/**
 * play.js - Controlador Oficial para el Celular de cada Equipo (1 Celular por Equipo)
 * Cero emojis. Permite conectar al equipo, recibir el aviso de su turno,
 * presionar el botón de girar el dado, ver la pregunta y seleccionar/confirmar la respuesta.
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

  // Referencias DOM - Vista de Conexión
  const connectView = document.getElementById('connect-view');
  const connectTeamForm = document.getElementById('connect-team-form');
  const teamPickGrid = document.getElementById('team-pick-grid');
  const inputCustomName = document.getElementById('input-custom-name');
  const connectErrorBox = document.getElementById('connect-error-box');

  // Referencias DOM - Vista de Mando Activo
  const controllerView = document.getElementById('controller-view');
  const phoneTeamHeader = document.getElementById('phone-team-header');
  const myTeamToken = document.getElementById('my-team-token');
  const myTeamName = document.getElementById('my-team-name');
  const myTeamKm = document.getElementById('my-team-km');
  const phoneIgKm = document.getElementById('phone-ig-km');

  const turnStatusBanner = document.getElementById('turn-status-banner');
  const turnStatusHeadline = document.getElementById('turn-status-headline');
  const turnStatusSub = document.getElementById('turn-status-sub');

  const phoneRollCard = document.getElementById('phone-roll-card');
  const phoneDiePreview = document.getElementById('phone-die-preview');
  const phoneDiePips = document.getElementById('phone-die-pips');
  const phoneRollTitle = document.getElementById('phone-roll-title');
  const phoneRollDesc = document.getElementById('phone-roll-desc');
  const btnRollDice = document.getElementById('btn-roll-dice');

  const phoneQuestionStage = document.getElementById('phone-question-stage');
  const phoneTriviaHeader = document.getElementById('phone-trivia-header');
  const phoneCatTitle = document.getElementById('phone-cat-title');
  const phoneStakeBadge = document.getElementById('phone-stake-badge');
  const phoneQuestionText = document.getElementById('phone-question-text');
  const phoneOptionsStack = document.getElementById('phone-options-stack');
  const phoneConfirmFooter = document.getElementById('phone-confirm-footer');
  const btnConfirmAnswer = document.getElementById('btn-confirm-answer');

  const phoneResultCard = document.getElementById('phone-result-card');
  const phoneResultVerdict = document.getElementById('phone-result-verdict');
  const phoneResultKm = document.getElementById('phone-result-km');
  const phoneResultExplanation = document.getElementById('phone-result-explanation');
  const btnPhoneNextTurn = document.getElementById('btn-phone-next-turn');

  // Preseleccionar botón de equipo si viene por parámetro
  teamPickGrid.querySelectorAll('.team-pick-btn').forEach(btn => {
    if (btn.dataset.team === selectedTeamId) {
      teamPickGrid.querySelectorAll('.team-pick-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
    }
    btn.addEventListener('click', () => {
      teamPickGrid.querySelectorAll('.team-pick-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      selectedTeamId = btn.dataset.team;
    });
  });

  // ========================================================
  // 1. CONEXIÓN DEL EQUIPO
  // ========================================================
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
        connectErrorBox.textContent = (res && res.error) ? res.error : 'No fue posible conectar con el servidor.';
        connectErrorBox.style.display = 'block';
        return;
      }

      myTeam = res.team;
      gameState = res.state;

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
      const fill = (faceNumber === 1 || (faceNumber === 5 && cx === 50 && cy === 50)) ? '#dd4f19' : '#171917';
      const r = faceNumber === 1 ? 12 : 8;
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`;
    }).join('');
  }

  // ========================================================
  // 2. ACTUALIZACIÓN DE INTERFAZ SEGÚN FASE Y TURNO
  // ========================================================
  function renderControllerState(state) {
    if (!state || !myTeam) return;

    const updatedMyTeam = state.teams.find(t => t.id === myTeam.id);
    if (updatedMyTeam) {
      myTeam = updatedMyTeam;
    }

    // Cabecera de equipo
    phoneTeamHeader.style.borderLeftColor = myTeam.color;
    myTeamToken.style.background = myTeam.color;
    myTeamToken.textContent = myTeam.token || myTeam.icon || '1';
    myTeamName.textContent = myTeam.name;
    myTeamKm.textContent = `${myTeam.km} KM`;
    phoneIgKm.textContent = `${state.ignorancia.km} KM`;

    const activeTeam = state.activeTeam || state.teams[state.currentTeamIndex];
    const isMyTurn = Boolean(activeTeam && activeTeam.id === myTeam.id);

    // Feedback claro de si ya le toca al equipo
    if (isMyTurn) {
      turnStatusBanner.classList.remove('is-waiting');
      if (state.phase === 'turn_start') {
        turnStatusHeadline.textContent = 'YA ES EL TURNO DE TU EQUIPO';
        turnStatusSub.textContent = 'Estás listo para presionar el botón de GIRAR EL DADO.';

        const notifyKey = `${state.roundNumber}-${myTeam.id}-turn_start`;
        if (notifyKey !== lastTurnNotifiedKey) {
          lastTurnNotifiedKey = notifyKey;
          if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
          if (window.maratonAudio) window.maratonAudio.playTurnChime();
        }
      } else if (state.phase === 'dice_rolling') {
        turnStatusHeadline.textContent = 'LANZANDO EL DADO EN EL TABLERO';
        turnStatusSub.textContent = 'Preparando la pregunta para tu equipo...';
      } else if (state.phase === 'question') {
        turnStatusHeadline.textContent = 'TU EQUIPO RESPONDE AHORA';
        turnStatusSub.textContent = 'Selecciona una opción (se verá en el tablero) y confírmala.';
      } else if (state.phase === 'resolved') {
        turnStatusHeadline.textContent = 'RESPUESTA REGISTRADA';
        turnStatusSub.textContent = 'Observa el avance de las fichas en el tablero principal.';
      }
    } else {
      turnStatusBanner.classList.add('is-waiting');
      const otherName = activeTeam ? activeTeam.name : 'Otro equipo';
      turnStatusHeadline.textContent = `TURNO EN CURSO: ${otherName.toUpperCase()}`;
      turnStatusSub.textContent = 'Te avisaremos en esta pantalla en cuanto le toque a tu equipo.';
    }

    // Mostrar el panel correspondiente a la fase
    if (state.phase === 'turn_start' || state.phase === 'dice_rolling') {
      phoneRollCard.style.display = 'block';
      phoneQuestionStage.style.display = 'none';
      phoneResultCard.style.display = 'none';

      if (isMyTurn) {
        if (state.phase === 'turn_start') {
          phoneDiePreview.classList.remove('rolling');
          renderDiePipsOnPhone(5);
          phoneRollTitle.textContent = 'LISTO PARA GIRAR EL DADO';
          phoneRollDesc.textContent = 'Presiona el botón de abajo para lanzar el dado en el tablero y descubrir tu pregunta.';
          btnRollDice.disabled = false;
          btnRollDice.textContent = 'GIRAR EL DADO';
        } else {
          btnRollDice.disabled = true;
          btnRollDice.textContent = 'GIRANDO DADO...';
        }
      } else {
        phoneDiePreview.classList.remove('rolling');
        renderDiePipsOnPhone(5);
        phoneRollTitle.textContent = `ESPERANDO A ${(activeTeam?.shortName || 'OTRO EQUIPO').toUpperCase()}`;
        phoneRollDesc.textContent = `${activeTeam ? activeTeam.name : 'El equipo en turno'} está por lanzar el dado en el tablero.`;
        btnRollDice.disabled = true;
        btnRollDice.textContent = 'ESPERANDO TU TURNO';
      }
    } else if (state.phase === 'question' && state.currentQuestion) {
      phoneRollCard.style.display = 'none';
      phoneResultCard.style.display = 'none';
      phoneQuestionStage.style.display = 'block';

      renderQuestionOnPhone(state.currentQuestion, isMyTurn, state.selectedOption);
    }
  }

  function renderQuestionOnPhone(q, isMyTurn, currentSelectedOption) {
    const catColor = q.category?.color || '#dd4f19';
    phoneTriviaHeader.style.background = catColor;
    phoneCatTitle.textContent = q.category?.name || 'CULTURA GENERAL';
    phoneStakeBadge.textContent = `POR ${q.stakeKm || 2} KM`;
    phoneQuestionText.textContent = q.prompt || q.question;

    const letters = ['A', 'B', 'C', 'D'];
    phoneOptionsStack.querySelectorAll('.phone-option-btn').forEach((btn, idx) => {
      btn.classList.remove('is-selected', 'is-correct', 'is-wrong');
      btn.disabled = !isMyTurn;
      btn.querySelector('.phone-opt-letter').textContent = letters[idx];
      btn.querySelector('.phone-opt-text').textContent = q.options[idx] || '';

      if (currentSelectedOption === idx) {
        btn.classList.add('is-selected');
      }
    });

    if (isMyTurn) {
      phoneConfirmFooter.style.display = 'block';
      if (currentSelectedOption !== null && currentSelectedOption !== undefined) {
        selectedOptionIndex = currentSelectedOption;
        btnConfirmAnswer.disabled = false;
        btnConfirmAnswer.textContent = `CONFIRMAR OPCIÓN ${letters[currentSelectedOption]}`;
      } else {
        selectedOptionIndex = null;
        btnConfirmAnswer.disabled = true;
        btnConfirmAnswer.textContent = 'TOCA UNA OPCIÓN ARRIBA';
      }
    } else {
      phoneConfirmFooter.style.display = 'none';
    }
  }

  // ========================================================
  // 3. INTERACCIONES TÁCTILES DEL EQUIPO EN SU CELULAR
  // ========================================================
  btnRollDice.addEventListener('click', () => {
    if (btnRollDice.disabled) return;
    if (navigator.vibrate) navigator.vibrate(50);

    btnRollDice.disabled = true;
    btnRollDice.textContent = 'GIRANDO EL DADO...';
    phoneDiePreview.classList.add('rolling');

    socket.emit('team:roll_dice', { roomCode }, res => {
      if (res && res.error) {
        phoneDiePreview.classList.remove('rolling');
        btnRollDice.disabled = false;
        btnRollDice.textContent = 'GIRAR EL DADO';
      }
    });
  });

  phoneOptionsStack.querySelectorAll('.phone-option-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      const idx = parseInt(btn.dataset.index, 10);
      selectedOptionIndex = idx;

      if (navigator.vibrate) navigator.vibrate(25);

      phoneOptionsStack.querySelectorAll('.phone-option-btn').forEach(b => b.classList.remove('is-selected'));
      btn.classList.add('is-selected');

      const letter = ['A', 'B', 'C', 'D'][idx];
      btnConfirmAnswer.disabled = false;
      btnConfirmAnswer.textContent = `CONFIRMAR RESPUESTA (${letter})`;

      // Emitir selección en tiempo real para que el tablero ilumine la opción al instante
      socket.emit('team:select_option', { optionIndex: idx });
    });
  });

  btnConfirmAnswer.addEventListener('click', () => {
    if (btnConfirmAnswer.disabled || selectedOptionIndex === null) return;
    if (navigator.vibrate) navigator.vibrate([40, 40, 60]);

    btnConfirmAnswer.disabled = true;
    btnConfirmAnswer.textContent = 'ENVIANDO RESPUESTA AL TABLERO...';

    socket.emit('team:confirm_answer', { optionIndex: selectedOptionIndex });
  });

  btnPhoneNextTurn.addEventListener('click', () => {
    socket.emit('turn:next', { roomCode });
  });

  // ========================================================
  // 4. EVENTOS SOCKET EN TIEMPO REAL
  // ========================================================
  socket.on('state:sync', state => {
    gameState = state;
    if (myTeam && state.phase !== 'resolved') {
      renderControllerState(state);
    }
  });

  socket.on('dice:rolled', data => {
    const roll = data.diceResult || data.dice || {};
    phoneDiePreview.classList.add('rolling');
    setTimeout(() => {
      phoneDiePreview.classList.remove('rolling');
      renderDiePipsOnPhone(roll.dieRoll || 6);
      const catName = roll.category?.name || 'Cultura General';
      const stake = roll.stakeKm || 2;
      phoneRollTitle.textContent = `DADO: ${roll.dieRoll || stake} • ${catName.toUpperCase()}`;
      phoneRollDesc.textContent = `Jugando por ${stake} ${stake === 1 ? 'Kilómetro' : 'Kilómetros'}. Abriendo pregunta...`;
    }, 550);
  });

  socket.on('question:new', data => {
    if (!myTeam || !gameState) return;
    selectedOptionIndex = null;
    const activeTeam = data.activeTeam || gameState.activeTeam;
    const isMyTurn = Boolean(activeTeam && activeTeam.id === myTeam.id);

    phoneRollCard.style.display = 'none';
    phoneResultCard.style.display = 'none';
    phoneQuestionStage.style.display = 'block';

    renderQuestionOnPhone({
      prompt: data.question.prompt || data.question.question,
      options: data.question.options,
      category: data.question.category,
      stakeKm: data.question.stakeKm || data.kmStake || 2
    }, isMyTurn, null);
  });

  socket.on('question:resolved', res => {
    if (!myTeam) return;

    const chosenIdx = res.chosenIndex !== undefined ? res.chosenIndex : res.winningOption;
    const correctIdx = res.correctIndex;

    phoneOptionsStack.querySelectorAll('.phone-option-btn').forEach((btn, idx) => {
      btn.disabled = true;
      btn.classList.remove('is-selected');
      if (idx === correctIdx) {
        btn.classList.add('is-correct');
      } else if (idx === chosenIdx) {
        btn.classList.add('is-wrong');
      }
    });

    phoneConfirmFooter.style.display = 'none';
    phoneResultCard.style.display = 'block';

    if (res.isCorrect) {
      phoneResultVerdict.textContent = `RESPUESTA CORRECTA — ${res.teamName.toUpperCase()}`;
      phoneResultVerdict.style.color = '#15803d';
      phoneResultKm.textContent = `AVANZAN +${res.kmChange || res.kmGained || 1} KM EN EL TABLERO`;
      phoneResultKm.style.color = '#15803d';
    } else {
      phoneResultVerdict.textContent = 'RESPUESTA INCORRECTA';
      phoneResultVerdict.style.color = '#b91c1c';
      phoneResultKm.textContent = `LA IGNORANCIA AVANZA +${res.ignoranciaGain || 1} KM`;
      phoneResultKm.style.color = '#b91c1c';
    }

    phoneResultExplanation.textContent = res.explanation || '';
  });
});
