/**
 * table.js - Lógica del Modo Mesa / Panel de Moderador
 */

let socket = null;
let currentRoomCode = 'MARA';
let currentQuestionData = null;

document.addEventListener('DOMContentLoaded', () => {
  socket = io();

  const tableRoomInput = document.getElementById('table-room-input');
  const btnSyncRoom = document.getElementById('btn-sync-room');
  const teamsControlsList = document.getElementById('teams-controls-list');
  const tableKmIgnorancia = document.getElementById('table-km-ignorancia');

  const btnTableRoll = document.getElementById('btn-table-roll');
  const btnTableNext = document.getElementById('btn-table-next');
  const btnTableCorrect = document.getElementById('btn-table-correct');
  const btnTableWrong = document.getElementById('btn-table-wrong');

  const readerCat = document.getElementById('reader-cat');
  const readerKm = document.getElementById('reader-km');
  const readerQuestionText = document.getElementById('reader-question-text');
  const readerOptionsList = document.getElementById('reader-options-list');
  const readerExplanation = document.getElementById('reader-explanation');

  function connectToRoom(code) {
    currentRoomCode = (code || 'MARA').toUpperCase();
    tableRoomInput.value = currentRoomCode;
    socket.emit('table:join', { roomCode: currentRoomCode });
  }

  btnSyncRoom.addEventListener('click', () => {
    connectToRoom(tableRoomInput.value.trim());
  });

  btnTableRoll.addEventListener('click', () => {
    socket.emit('host:roll_dice');
  });

  btnTableNext.addEventListener('click', () => {
    socket.emit('host:next_question');
  });

  btnTableCorrect.addEventListener('click', () => {
    if (currentQuestionData && currentQuestionData.correct !== undefined) {
      socket.emit('player:confirm_answer', { optionIndex: currentQuestionData.correct });
    } else {
      socket.emit('player:confirm_answer', { optionIndex: 0 });
    }
  });

  btnTableWrong.addEventListener('click', () => {
    socket.emit('host:resolve_timeout');
  });

  // Ajuste manual de KM (exportado globalmente para los botones onclick)
  window.adjustKm = (targetId, delta) => {
    socket.emit('table:adjust_km', { targetId, delta });
  };

  // --- RECEPCIÓN DE SOCKET.IO ---

  socket.on('state:update', state => {
    if (!state) return;
    renderTeamsControls(state.teams, state.activeTeam);
    tableKmIgnorancia.textContent = `${state.ignorancia.km} KM`;

    if (state.question) {
      displayReaderQuestion(state.question);
    }
  });

  socket.on('dice:rolled', dice => {
    readerCat.className = `cat-badge ${dice.categoryKey}`;
    readerCat.textContent = `${dice.category.icon} ${dice.category.name}`;
    readerKm.textContent = `${dice.km} KM`;
    readerQuestionText.textContent = `Dado tirado: ${dice.km} KM en juego para categoría ${dice.category.name}. Presiona "Siguiente Pregunta"`;
    readerOptionsList.innerHTML = '';
    readerExplanation.textContent = '';
  });

  socket.on('question:new', q => {
    displayReaderQuestion(q);
  });

  socket.on('question:resolved', res => {
    readerQuestionText.textContent = res.isCorrect
      ? `✅ ¡ACIERTO! ${res.teamName} sumó +${res.kmGained} KM`
      : `❌ FALLO: La Ignorancia sumó +${res.ignoranceAdvance} KM`;
    readerExplanation.textContent = res.explanation;
  });

  function renderTeamsControls(teams, activeTeamId) {
    teamsControlsList.innerHTML = '';
    teams.forEach(team => {
      const row = document.createElement('div');
      row.className = 'team-row';
      row.style.borderLeftColor = team.color;
      if (team.id === activeTeamId) {
        row.style.background = '#1a2744';
        row.style.boxShadow = '0 0 10px rgba(59, 130, 246, 0.3)';
      }

      row.innerHTML = `
        <div>
          <strong style="color: ${team.color}; font-size: 1.15rem;">${team.icon} ${team.name}</strong>
          <div style="color: #fbbf24; font-family: monospace; font-size: 1.2rem;">${team.km} KM</div>
          <div style="font-size: 0.8rem; color: #94a3b8;">${team.membersCount} integrantes</div>
        </div>
        <div class="team-actions">
          <button class="btn btn-secondary btn-sm" onclick="adjustKm('${team.id}', -1)">-1</button>
          <button class="btn btn-primary btn-sm" onclick="adjustKm('${team.id}', 1)">+1</button>
          <button class="btn btn-primary btn-sm" onclick="adjustKm('${team.id}', 2)">+2</button>
          <button class="btn btn-primary btn-sm" onclick="adjustKm('${team.id}', 3)">+3</button>
        </div>
      `;
      teamsControlsList.appendChild(row);
    });
  }

  function displayReaderQuestion(q) {
    currentQuestionData = q;
    readerCat.className = `cat-badge ${q.category}`;
    readerCat.textContent = `${q.categoryInfo.icon} ${q.categoryInfo.name}`;
    readerKm.textContent = `${q.kmStake} KM`;
    readerQuestionText.textContent = q.question;

    readerOptionsList.innerHTML = '';
    const letters = ['A', 'B', 'C', 'D'];
    q.options.forEach((opt, idx) => {
      const div = document.createElement('div');
      const isCorrect = q.correct === idx;
      div.className = `q-reader-opt ${isCorrect ? 'correct-answer' : ''}`;
      div.innerHTML = `<strong>${letters[idx]})</strong> <span>${opt}</span> ${isCorrect ? '<span style="margin-left:auto; font-size:0.85rem;">(RESPUESTA CORRECTA)</span>' : ''}`;
      readerOptionsList.appendChild(div);
    });

    readerExplanation.textContent = q.explanation || '';
  }

  // Conectar a sala inicial
  connectToRoom('MARA');
});
