/**
 * play.js - Controlador Oficial para el Celular Único por Equipo (Maratón Clásico)
 * Sigue la arquitectura limpia de tasteskill.dev: sentence case, un solo estado activo
 * por pantalla y retroalimentación inmediata hacia el tablero.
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
  const inputCustomName = document.getElementById('input-custom-name');
  const connectErrorBox = document.getElementById('connect-error-box');

  const controllerView = document.getElementById('controller-view');
  const myTeamToken = document.getElementById('my-team-token');
  const myTeamName = document.getElementById('my-team-name');
  const myTeamKm = document.getElementById('my-team-km');
  const phoneIgKm = document.getElementById('phone-ig-km');

  const turnStatusHeadline = document.getElementById('turn-status-headline');
  const turnStatusSub = document.getElementById('turn-status-sub');

  const phoneRollCard = document.getElementById('phone-roll-card');
  const phoneDiePreview = document.getElementById('phone-die-preview');
  const phoneDiePips = document.getElementById('phone-die-pips');
  const phoneRollTitle = document.getElementById('phone-roll-title');
  const phoneRollDesc = document.getElementById('phone-roll-desc');
  const btnRollDice = document.getElementById('btn-roll-dice');

  const phoneQuestionStage = document.getElementById('phone-question-stage');
  const phoneCatDot = document.getElementById('phone-cat-dot');
  const phoneCatTitle = document.getElementById('phone-cat-title');
  const phoneStakeBadge = document.getElementById('phone-stake-badge');
  const phoneQuestionText = document.getElementById('phone-question-text');
  const phoneOptionsStack = document.getElementById('phone-options-stack');
  const phoneConfirmFooter = document.getElementById('phone-confirm-footer');
  const btnConfirmAnswer = document.getElementById('phone-confirm-footer').querySelector('#btn-confirm-answer');

  const phoneResultCard = document.getElementById('phone-result-card');
  const phoneResultVerdict = document.getElementById('phone-result-verdict');
  const phoneResultKm = document.getElementById('phone-result-km');
  const phoneResultExplanation = document.getElementById('phone-result-explanation');
  const btnPhoneNextTurn = document.getElementById('btn-phone-next-turn');

  teamPickGrid.querySelectorAll('.team-tile').forEach(btn => {
    if (btn.dataset.team === selectedTeamId) {
      teamPickGrid.querySelectorAll('.team-tile').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
    }
    btn.addEventListener('click', () => {
      teamPickGrid.querySelectorAll('.team-tile').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      selectedTeamId = btn.dataset.team;
    });
  });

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
      const fill = (faceNumber === 1 || (faceNumber === 5 && cx === 50 && cy === 50)) ? '#dd4f19' : '#141614';
      const r = faceNumber === 1 ? 12 : 8;
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`;
    }).join('');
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
    phoneIgKm.textContent = `${state.ignorancia.km}\u00A0km`;

    const activeTeam = state.activeTeam || state.teams[state.currentTeamIndex];
    const isMyTurn = Boolean(activeTeam && activeTeam.id === myTeam.id);

    if (isMyTurn) {
      turnStatusHeadline.textContent = 'Es tu turno';
      turnStatusHeadline.style.color = '#e5a812';
      if (state.phase === 'turn_start') {
        turnStatusSub.textContent = 'Tu turno está activo';
        const notifyKey = `${state.roundNumber}-${myTeam.id}-turn_start`;
        if (notifyKey !== lastTurnNotifiedKey) {
          lastTurnNotifiedKey = notifyKey;
          if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
          if (window.maratonAudio) window.maratonAudio.playTurnChime();
        }
      }
    } else {
      const otherName = activeTeam ? activeTeam.name : 'Otro equipo';
      turnStatusHeadline.textContent = `Turno de ${otherName}`;
      turnStatusHeadline.style.color = '#9aa39c';
      turnStatusSub.textContent = `Juega ${otherName}`;
    }

    if (state.phase === 'turn_start' || state.phase === 'dice_rolling') {
      phoneRollCard.style.display = 'flex';
      phoneQuestionStage.style.display = 'none';
      phoneResultCard.style.display = 'none';

      if (isMyTurn) {
        if (state.phase === 'turn_start') {
          phoneDiePreview.classList.remove('rolling');
          renderDiePipsOnPhone(5);
          phoneRollTitle.textContent = 'Listo para girar el dado';
          phoneRollDesc.textContent = 'Presiona el botón para lanzar el dado en el tablero y abrir tu pregunta.';
          btnRollDice.disabled = false;
          btnRollDice.textContent = 'Girar el dado';
        } else {
          btnRollDice.disabled = true;
          btnRollDice.textContent = 'Girando el dado...';
        }
      } else {
        phoneDiePreview.classList.remove('rolling');
        renderDiePipsOnPhone(5);
        phoneRollTitle.textContent = `Esperando a ${activeTeam?.shortName || 'otro equipo'}`;
        phoneRollDesc.textContent = `${activeTeam ? activeTeam.name : 'El equipo en turno'} está lanzando el dado en el tablero.`;
        btnRollDice.disabled = true;
        btnRollDice.textContent = 'Esperando tu turno';
      }
    } else if (state.phase === 'question' && state.currentQuestion) {
      phoneRollCard.style.display = 'none';
      phoneResultCard.style.display = 'none';
      phoneQuestionStage.style.display = 'flex';

      renderQuestionOnPhone(state.currentQuestion, isMyTurn, state.selectedOption);
    }
  }

  function renderQuestionOnPhone(q, isMyTurn, currentSelectedOption) {
    const catColor = q.category?.color || '#dd4f19';
    phoneCatDot.style.backgroundColor = catColor;
    phoneCatTitle.textContent = q.category?.name || 'Cultura General';
    phoneStakeBadge.textContent = `Por ${q.stakeKm || 2}\u00A0km`;
    phoneQuestionText.textContent = q.prompt || q.question;

    const letters = ['A', 'B', 'C', 'D'];
    phoneOptionsStack.querySelectorAll('.phone-opt-card').forEach((btn, idx) => {
      btn.classList.remove('is-selected', 'is-correct', 'is-wrong');
      btn.disabled = !isMyTurn;
      btn.querySelector('.phone-opt-key').textContent = letters[idx];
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
        btnConfirmAnswer.textContent = `Confirmar opción ${letters[currentSelectedOption]}`;
      } else {
        selectedOptionIndex = null;
        btnConfirmAnswer.disabled = true;
        btnConfirmAnswer.textContent = 'Selecciona una opción';
      }
    } else {
      phoneConfirmFooter.style.display = 'none';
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

  phoneOptionsStack.querySelectorAll('.phone-opt-card').forEach(btn => {
    btn.addEventListener('click', () => {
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
    });
  });

  btnConfirmAnswer.addEventListener('click', () => {
    if (btnConfirmAnswer.disabled || selectedOptionIndex === null) return;
    if (navigator.vibrate) navigator.vibrate([40, 40, 60]);

    btnConfirmAnswer.disabled = true;
    btnConfirmAnswer.textContent = 'Enviando respuesta...';

    socket.emit('team:confirm_answer', { optionIndex: selectedOptionIndex });
  });

  btnPhoneNextTurn.addEventListener('click', () => {
    socket.emit('turn:next', { roomCode });
  });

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
      phoneRollTitle.textContent = `${catName} por ${stake}\u00A0km`;
      phoneRollDesc.textContent = 'Abriendo pregunta en tu pantalla...';
    }, 550);
  });

  socket.on('question:new', data => {
    if (!myTeam || !gameState) return;
    const q = data.question || data;
    selectedOptionIndex = null;
    const activeTeam = data.activeTeam || gameState.activeTeam;
    const isMyTurn = Boolean(activeTeam && activeTeam.id === myTeam.id);

    phoneRollCard.style.display = 'none';
    phoneResultCard.style.display = 'none';
    phoneQuestionStage.style.display = 'flex';

    renderQuestionOnPhone({
      prompt: q.prompt || q.question,
      options: q.options,
      category: q.category || q.categoryInfo,
      stakeKm: q.stakeKm || q.kmStake || data.kmStake || 2
    }, isMyTurn, null);
  });

  socket.on('question:resolved', res => {
    if (!myTeam) return;

    const chosenIdx = res.chosenIndex !== undefined ? res.chosenIndex : res.winningOption;
    const correctIdx = res.correctIndex;

    phoneOptionsStack.querySelectorAll('.phone-opt-card').forEach((btn, idx) => {
      btn.disabled = true;
      btn.classList.remove('is-selected');
      if (idx === correctIdx) {
        btn.classList.add('is-correct');
      } else if (idx === chosenIdx) {
        btn.classList.add('is-wrong');
      }
    });

    phoneConfirmFooter.style.display = 'none';
    phoneQuestionStage.style.display = 'none';
    phoneResultCard.style.display = 'block';

    if (res.isCorrect) {
      phoneResultVerdict.textContent = `Respuesta correcta · ${res.teamName}`;
      phoneResultVerdict.style.color = '#15803d';
      phoneResultKm.textContent = `+${res.kmChange || res.kmGained || 1}\u00A0km en el tablero`;
      phoneResultKm.style.color = '#15803d';
    } else {
      phoneResultVerdict.textContent = 'Respuesta incorrecta';
      phoneResultVerdict.style.color = '#b91c1c';
      phoneResultKm.textContent = `La Ignorancia avanza +${res.ignoranciaGain || 1}\u00A0km`;
      phoneResultKm.style.color = '#b91c1c';
    }

    phoneResultExplanation.textContent = res.explanation || '';
  });
});
