/**
 * table.js - Lógica del Panel Auxiliar de Moderación (Cero Emojis)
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
    socket.emit('host:roll_dice', { roomCode: currentRoomCode });
  });

  btnTableNext.addEventListener('click', () => {
    socket.emit('host:next_question', { roomCode: currentRoomCode });
  });

  btnTableCorrect.addEventListener('click', () => {
    if (currentQuestionData && currentQuestionData.correct !== undefined) {
      socket.emit('team:confirm_answer', { optionIndex: currentQuestionData.correct });
    } else {
      socket.emit('team:confirm_answer', { optionIndex: 0 });
    }
  });

  btnTableWrong.addEventListener('click', () => {
    socket.emit('host:resolve_timeout');
  });

  window.adjustKm = (targetId, delta) => {
    socket.emit('table:adjust_km', { targetId, delta });
  };

  socket.on('state:sync', state => {
    if (!state) return;
    const activeId = state.activeTeam ? state.activeTeam.id : null;
    renderTeamsControls(state.teams, activeId);
    tableKmIgnorancia.textContent = `${state.ignorancia.km} KM`;
  });

  socket.on('question:new', data => {
    if (data && data.question) {
      displayReaderQuestion(data.question);
    }
  });

  socket.on('question:resolved', res => {
    readerQuestionText.textContent = res.isCorrect
      ? `ACIERTO: ${res.teamName} sumó +${res.kmGained} KM`
      : `FALLO: La Ignorancia sumó +${res.ignoranceAdvance} KM`;
    readerExplanation.textContent = res.explanation || '';
  });

  function renderTeamsControls(teams, activeTeamId) {
    teamsControlsList.innerHTML = '';
    teams.forEach(team => {
      const row = document.createElement('div');
      row.className = 'team-row';
      row.style.borderLeftColor = team.color;
      if (team.id === activeTeamId) {
        row.style.background = '#133e23';
      }

      row.innerHTML = `
        <div>
          <strong style="color: ${team.color}; font-size: 1.05rem;">[${team.token || team.icon}] ${team.name}</strong>
          <div style="color: #e5a812; font-family: monospace; font-size: 1.1rem;">${team.km} KM</div>
        </div>
        <div class="team-actions">
          <button class="btn btn-secondary btn-sm" onclick="adjustKm('${team.id}', -1)">-1</button>
          <button class="btn btn-primary btn-sm" onclick="adjustKm('${team.id}', 1)">+1</button>
          <button class="btn btn-primary btn-sm" onclick="adjustKm('${team.id}', 2)">+2</button>
        </div>
      `;
      teamsControlsList.appendChild(row);
    });
  }

  function displayReaderQuestion(q) {
    currentQuestionData = q;
    readerCat.textContent = q.category?.name || 'CULTURA GENERAL';
    readerKm.textContent = `${q.stakeKm || 2} KM`;
    readerQuestionText.textContent = q.prompt || q.question;

    readerOptionsList.innerHTML = '';
    const letters = ['A', 'B', 'C', 'D'];
    (q.options || []).forEach((opt, idx) => {
      const div = document.createElement('div');
      div.className = 'q-reader-opt';
      div.innerHTML = `<strong>${letters[idx]})</strong> <span>${opt}</span>`;
      readerOptionsList.appendChild(div);
    });

    readerExplanation.textContent = '';
  }

  connectToRoom('MARA');
});
