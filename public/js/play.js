/**
 * play.js - Lógica del Cliente Móvil (Smartphones de los Participantes)
 */

document.addEventListener('DOMContentLoaded', () => {
  const socket = io();

  let myPlayerData = null;
  let myTeamData = null;
  let currentRoom = null;
  let selectedOption = null;
  let isVocero = false;
  let isMyTeamTurn = false;
  let isQuestionActive = false;

  // Elementos DOM
  const joinView = document.getElementById('join-view');
  const activePlayerView = document.getElementById('active-player-view');
  const joinForm = document.getElementById('join-form');
  const inputRoom = document.getElementById('input-room');
  const inputName = document.getElementById('input-name');
  const joinError = document.getElementById('join-error');
  const teamSelectorGrid = document.getElementById('team-selector-grid');

  const playerHeader = document.getElementById('player-header');
  const myTeamIcon = document.getElementById('my-team-icon');
  const myTeamName = document.getElementById('my-team-name');
  const myPlayerName = document.getElementById('my-player-name');
  const myTeamKm = document.getElementById('my-team-km');

  const roleBanner = document.getElementById('role-banner');
  const roleIcon = document.getElementById('role-icon');
  const roleText = document.getElementById('role-text');

  const mobileCatBadge = document.getElementById('mobile-cat-badge');
  const mobileKmStake = document.getElementById('mobile-km-stake');
  const mobileQText = document.getElementById('mobile-q-text');
  const mobileOptionsList = document.getElementById('mobile-options-list');

  const confirmBox = document.getElementById('confirm-box');
  const btnConfirmAnswer = document.getElementById('btn-confirm-answer');

  const btnPowerupFreno = document.getElementById('btn-powerup-freno');
  const btnPowerupDoble = document.getElementById('btn-powerup-doble');
  const btnPowerupDescarte = document.getElementById('btn-powerup-descarte');
  const btnPowerupCambio = document.getElementById('btn-powerup-cambio');
  const qtyFreno = document.getElementById('qty-freno');
  const qtyDoble = document.getElementById('qty-doble');
  const qtyDescarte = document.getElementById('qty-descarte');
  const qtyCambio = document.getElementById('qty-cambio');

  // Precargar Room de la URL
  const urlParams = new URLSearchParams(window.location.search);
  const roomParam = urlParams.get('room');
  if (roomParam) {
    inputRoom.value = roomParam.toUpperCase();
  } else {
    inputRoom.value = 'MARA';
  }

  // Selección de equipo en formulario
  let selectedTeamId = 'rojo';
  teamSelectorGrid.querySelectorAll('.team-option-card').forEach(card => {
    card.addEventListener('click', () => {
      teamSelectorGrid.querySelectorAll('.team-option-card').forEach(c => c.classList.remove('selected'));
      card.classList.add('selected');
      selectedTeamId = card.dataset.team;
    });
  });

  // Enviar formulario de ingreso
  joinForm.addEventListener('submit', e => {
    e.preventDefault();
    joinError.style.display = 'none';

    const roomCode = inputRoom.value.trim().toUpperCase();
    const playerName = inputName.value.trim();

    if (!roomCode || !playerName) return;

    socket.emit('player:join', { roomCode, playerName, teamId: selectedTeamId }, res => {
      if (res && res.error) {
        joinError.textContent = res.error;
        joinError.style.display = 'block';
        return;
      }

      myPlayerData = res.player;
      myTeamData = res.team;
      currentRoom = roomCode;

      setupPlayerUI();
      joinView.style.display = 'none';
      activePlayerView.style.display = 'flex';
    });
  });

  function setupPlayerUI() {
    myTeamIcon.textContent = myTeamData.icon;
    myTeamName.textContent = myTeamData.name;
    myPlayerName.textContent = `Jugador: ${myPlayerData.name}`;
    myTeamKm.textContent = `${myTeamData.km || 0} KM`;
    playerHeader.style.borderLeftColor = myTeamData.color;
  }

  // Votación al hacer clic en opciones
  mobileOptionsList.querySelectorAll('.mobile-option-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!isMyTeamTurn || !isQuestionActive) return;

      const optIdx = parseInt(btn.dataset.index, 10);
      selectedOption = optIdx;

      // Háptica móvil
      if (navigator.vibrate) navigator.vibrate(30);

      // Resaltar localmente
      mobileOptionsList.querySelectorAll('.mobile-option-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');

      // Enviar voto al servidor
      socket.emit('player:vote', { optionIndex: optIdx });

      // Si soy vocero, habilitar botón de confirmación
      if (isVocero) {
        btnConfirmAnswer.disabled = false;
        btnConfirmAnswer.textContent = `✅ CONFIRMAR RESPUESTA (Opción ${['A', 'B', 'C', 'D'][optIdx]})`;
      }
    });
  });

  // Confirmación del Vocero
  btnConfirmAnswer.addEventListener('click', () => {
    if (!isVocero || selectedOption === null || !isQuestionActive) return;

    if (navigator.vibrate) navigator.vibrate([40, 50, 40]);
    btnConfirmAnswer.disabled = true;
    btnConfirmAnswer.textContent = '⏳ Confirmando respuesta...';

    socket.emit('player:confirm_answer', { optionIndex: selectedOption });
  });

  // Comodines
  function setupPowerup(btn, type) {
    btn.addEventListener('click', () => {
      if (!isMyTeamTurn || !isQuestionActive) {
        alert('Solo puedes usar comodines durante el turno de tu equipo');
        return;
      }
      if (confirm(`¿Deseas activar el comodín ${type.toUpperCase()} para tu equipo?`)) {
        socket.emit('player:use_powerup', { powerupType: type }, res => {
          if (res && res.error) {
            alert(res.error);
          }
        });
      }
    });
  }

  setupPowerup(btnPowerupFreno, 'freno');
  setupPowerup(btnPowerupDoble, 'doble');
  setupPowerup(btnPowerupDescarte, 'descarte');
  setupPowerup(btnPowerupCambio, 'cambio');

  // --- RECEPCIÓN DE SOCKET.IO ---

  socket.on('state:update', state => {
    if (!state || !myTeamData) return;

    // Actualizar datos de mi equipo
    const team = state.teams.find(t => t.id === myTeamData.id);
    if (team) {
      myTeamKm.textContent = `${team.km} KM`;
      myTeamData.km = team.km;

      // Actualizar comodines
      if (team.powerups) {
        qtyFreno.textContent = team.powerups.freno;
        btnPowerupFreno.disabled = team.powerups.freno <= 0;

        qtyDoble.textContent = team.powerups.doble;
        btnPowerupDoble.disabled = team.powerups.doble <= 0;

        qtyDescarte.textContent = team.powerups.descarte;
        btnPowerupDescarte.disabled = team.powerups.descarte <= 0;

        qtyCambio.textContent = team.powerups.cambio;
        btnPowerupCambio.disabled = team.powerups.cambio <= 0;
      }

      // Determinar si soy el vocero activo de mi equipo en esta ronda
      if (team.activeVocero && team.activeVocero.id === myPlayerData.id) {
        isVocero = true;
        roleBanner.className = 'role-banner vocero';
        roleIcon.textContent = '👑';
        roleText.textContent = 'Eres el Vocero de esta ronda (Confirmas la respuesta)';
      } else {
        isVocero = false;
        roleBanner.className = 'role-banner deliberador';
        roleIcon.textContent = '💬';
        const voceroName = team.activeVocero ? team.activeVocero.name : 'Tu vocero';
        roleText.textContent = `Deliberador (${voceroName} confirmará la respuesta)`;
      }
    }

    isMyTeamTurn = state.activeTeam === myTeamData.id;
    isQuestionActive = state.phase === 'question';

    // Mostrar u ocultar caja de confirmación del vocero
    if (isVocero && isMyTeamTurn && isQuestionActive) {
      confirmBox.style.display = 'block';
    } else {
      confirmBox.style.display = 'none';
    }

    // Actualizar pregunta si está activa
    if (state.question && isQuestionActive) {
      updateQuestionUI(state.question);
    } else if (state.phase === 'lobby') {
      mobileQText.textContent = 'Esperando a que comience la partida...';
    } else if (state.phase === 'turn_start') {
      mobileQText.textContent = isMyTeamTurn ? '¡Es el turno de tu equipo! Tirando dados...' : 'Turno de otro equipo en la pista...';
    }
  });

  socket.on('question:new', q => {
    selectedOption = null;
    btnConfirmAnswer.disabled = true;
    btnConfirmAnswer.textContent = '✅ CONFIRMAR RESPUESTA DEL EQUIPO';
    updateQuestionUI(q);
  });

  socket.on('team:votes_updated', ({ votes, consensusOption }) => {
    // Limpiar votos anteriores
    for (let i = 0; i < 4; i++) {
      const container = document.getElementById(`votes-${i}`);
      if (container) container.innerHTML = '';
    }

    // Mostrar nombres de compañeros
    votes.forEach(v => {
      const container = document.getElementById(`votes-${v.optionIndex}`);
      if (container) {
        const pill = document.createElement('span');
        pill.className = 'teammate-pill';
        pill.textContent = v.playerName;
        container.appendChild(pill);
      }
    });

    // Si hay consenso y soy vocero, autoseleccionar y sugerir
    if (consensusOption !== null && isVocero && selectedOption === null) {
      const btn = mobileOptionsList.querySelector(`[data-index="${consensusOption}"]`);
      if (btn) {
        btn.click();
      }
    }
  });

  socket.on('question:resolved', res => {
    isQuestionActive = false;
    mobileOptionsList.querySelectorAll('.mobile-option-btn').forEach(btn => {
      const idx = parseInt(btn.dataset.index, 10);
      if (idx === res.correctOption) {
        btn.style.borderColor = '#10b981';
        btn.style.background = '#064e3b';
      } else if (idx === res.chosenOption) {
        btn.style.borderColor = '#ef4444';
      }
    });

    if (res.teamId === myTeamData.id) {
      mobileQText.textContent = res.isCorrect
        ? `🎉 ¡ACIERTO! Su equipo avanzó +${res.kmGained} KM`
        : `❌ Fallaron la pregunta. La Ignorancia avanzó +${res.ignoranceAdvance} KM`;
    }
  });

  function updateQuestionUI(q) {
    mobileCatBadge.className = `cat-badge ${q.category}`;
    mobileCatBadge.textContent = `${q.categoryInfo.icon} ${q.categoryInfo.name}`;
    mobileKmStake.textContent = `${q.kmStake} KM`;
    mobileQText.textContent = q.question;

    mobileOptionsList.querySelectorAll('.mobile-option-btn').forEach((btn, idx) => {
      btn.classList.remove('selected', 'discarded');
      btn.style.borderColor = '';
      btn.style.background = '';
      btn.querySelector('.mobile-option-text').textContent = q.options[idx] || '';

      const container = document.getElementById(`votes-${idx}`);
      if (container) container.innerHTML = '';

      if (q.discarded && q.discarded.includes(idx)) {
        btn.classList.add('discarded');
      }
    });
  }
});
