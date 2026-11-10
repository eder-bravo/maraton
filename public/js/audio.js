/**
 * audio.js - Motor de Audio de Estudio y Música de Fondo para Maratón Clásico
 * Incluye música instrumental continua (estilo concurso clásico) con auto-ducking
 * y efectos sonoros para cada interacción de preguntas, respuestas y avance de fichas.
 */

class MaratonAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.noiseBuffer = null;

    this.sfxMuted = false;
    this.masterMuted = false;
    this.musicEnabled = false;
    this.musicPlaying = false;
    this.bgmAudio = null;
    this.bgmSource = null;

    this.masterVolume = 1.0;
    this.baseMusicVolume = 0.35;
    this.baseSfxVolume = 0.85;

    this.currentVoiceAudio = null;
    this.voiceRestoreTimer = null;
    this.voiceQueueTimeout = null;
    this.lastOptionSelectTime = 0;
  }

  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.masterVolume, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.setValueAtTime(this.baseMusicVolume, this.ctx.currentTime);
      this.musicGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.setValueAtTime(this.baseSfxVolume, this.ctx.currentTime);
      this.sfxGain.connect(this.masterGain);

      this._createNoiseBuffer();
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    this._ensureBgmElement();
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  _ensureBgmElement() {
    if (this.bgmAudio) return;
    try {
      this.bgmAudio = new Audio('/audio/bgm-maraton.mp3');
      this.bgmAudio.loop = true;
      this.bgmAudio.preload = 'auto';

      if (this.ctx && !this.bgmSource) {
        this.bgmSource = this.ctx.createMediaElementSource(this.bgmAudio);
        this.bgmSource.connect(this.musicGain);
      }
    } catch (_) {}
  }

  isUnlocked() {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  isAudioUnlocked() {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  unlockAndStartMusic() {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') {
      return this.ctx.resume().then(() => {
        this.startBackgroundMusic();
        return true;
      }).catch(() => false);
    }
    this.startBackgroundMusic();
    return Promise.resolve(true);
  }

  setMasterVolume(val) {
    const v = Math.max(0, Math.min(1, parseFloat(val)));
    this.masterVolume = v;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
    }
  }

  setMusicVolume(val) {
    const v = Math.max(0, Math.min(1, parseFloat(val)));
    this.baseMusicVolume = v * 0.45;
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(this.baseMusicVolume, this.ctx.currentTime, 0.05);
    }
  }

  getMusicVolume() {
    return this.baseMusicVolume / 0.45;
  }

  toggleAudio() {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().then(() => {
        if (!this.musicEnabled) {
          this.startBackgroundMusic();
        }
      }).catch(() => {});
    }

    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      if (this.masterMuted) {
        this.masterMuted = false;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(this.masterVolume, now, 0.05);
        if (!this.musicEnabled || !this.musicPlaying) {
          this.startBackgroundMusic();
        }
        return true;
      } else {
        this.masterMuted = true;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(0.0001, now, 0.05);
        return false;
      }
    }

    return !this.masterMuted;
  }

  toggle() {
    return this.toggleAudio();
  }

  _createNoiseBuffer() {
    if (!this.ctx) return;
    const bufferSize = this.ctx.sampleRate * 0.2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  // Atenúa suavemente la música de fondo cuando suena un efecto o la voz
  _duckMusic(durationSec = 2.5, duckRatio = 0.2) {
    if (!this.ctx || !this.musicGain || !this.musicEnabled) return;
    const now = this.ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setTargetAtTime(this.baseMusicVolume * duckRatio, now, 0.08);
    setTimeout(() => {
      if (!this.musicGain || !this.ctx || !this.musicEnabled) return;
      const t = this.ctx.currentTime;
      this.musicGain.gain.cancelScheduledValues(t);
      this.musicGain.gain.setTargetAtTime(this.baseMusicVolume, t, 0.45);
    }, durationSec * 1000);
  }

  duckMusic(durationSec = 2.5, duckRatio = 0.2) {
    this._duckMusic(durationSec, duckRatio);
  }

  // ========================================================
  // MÚSICA DE FONDO OFICIAL (PISTA INSTRUMENTAL MARATÓN)
  // ========================================================
  startBackgroundMusic() {
    this.musicEnabled = true;
    this.init();
    if (this.musicPlaying && this.bgmAudio && !this.bgmAudio.paused) return;

    this.musicPlaying = true;
    this._ensureBgmElement();

    if (this.ctx && this.musicGain) {
      const now = this.ctx.currentTime;
      this.musicGain.gain.setValueAtTime(0.0001, now);
      this.musicGain.gain.linearRampToValueAtTime(this.baseMusicVolume, now + 1.8);
    }

    if (this.bgmAudio) {
      const p = this.bgmAudio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          this.musicPlaying = false;
        });
      }
    }
  }

  stopBackgroundMusic() {
    this.musicEnabled = false;
    this.musicPlaying = false;
    if (this.bgmAudio) {
      this.bgmAudio.pause();
    }
    if (this.ctx && this.musicGain) {
      this.musicGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.15);
    }
  }

  toggleBackgroundMusic() {
    if (this.musicEnabled) {
      this.stopBackgroundMusic();
    } else {
      this.startBackgroundMusic();
    }
    return this.musicEnabled;
  }

  toggleSfx() {
    this.sfxMuted = !this.sfxMuted;
    if (this.ctx && this.sfxGain) {
      this.sfxGain.gain.setTargetAtTime(this.sfxMuted ? 0 : this.baseSfxVolume, this.ctx.currentTime, 0.05);
    }
    return !this.sfxMuted;
  }

  // ========================================================
  // LOCUTORA DEL JUEGO (VOZ COQUETA / ANIMADORA DE MARATÓN)
  // Audio neural estudio (es-MX-DaliaNeural) con modulación y presencia humana
  // Canal único garantizado sin empalmes entre clips de voz ni con SFX
  // ========================================================
  stopLocutora() {
    if (this.voiceQueueTimeout) {
      clearTimeout(this.voiceQueueTimeout);
      this.voiceQueueTimeout = null;
    }
    if (this.voiceRestoreTimer) {
      clearTimeout(this.voiceRestoreTimer);
      this.voiceRestoreTimer = null;
    }
    if (this.currentVoiceAudio) {
      try {
        this.currentVoiceAudio.pause();
        this.currentVoiceAudio.currentTime = 0;
      } catch (_) {}
      this.currentVoiceAudio = null;
    }
  }

  playLocutora(category, onComplete, delayMs = 0) {
    if (this.masterMuted || this.sfxMuted) {
      if (typeof onComplete === 'function') onComplete();
      return;
    }
    this.init();

    // Detener cualquier locución previa inmediatamente
    this.stopLocutora();

    const startPlayback = () => {
      const voiceClips = {
        'roll': ['/audio/locutora/roll-1.mp3', '/audio/locutora/roll-2.mp3', '/audio/locutora/roll-3.mp3', '/audio/locutora/roll-4.mp3'],
        'question': ['/audio/locutora/question-1.mp3', '/audio/locutora/question-2.mp3'],
        'correct': ['/audio/locutora/correct-1.mp3', '/audio/locutora/correct-2.mp3'],
        'wrong': ['/audio/locutora/wrong-1.mp3', '/audio/locutora/wrong-2.mp3'],
        'win-team': ['/audio/locutora/win-team.mp3'],
        'win-ig': ['/audio/locutora/win-team.mp3']
      };

      const list = voiceClips[category] || voiceClips['roll'];
      const chosenUrl = list[Math.floor(Math.random() * list.length)];

      const audio = new Audio(chosenUrl);
      audio.volume = 1.0;
      this.currentVoiceAudio = audio;

      let restored = false;
      const restoreMusic = () => {
        if (restored) return;
        restored = true;
        if (this.currentVoiceAudio === audio) {
          this.currentVoiceAudio = null;
        }
        if (this.musicGain && this.ctx && this.musicEnabled) {
          const t = this.ctx.currentTime;
          this.musicGain.gain.cancelScheduledValues(t);
          this.musicGain.gain.setTargetAtTime(this.baseMusicVolume, t, 0.35);
        }
        if (typeof onComplete === 'function') onComplete();
      };

      // Poner música en segundo plano tenue (8%) para primer plano nítido de la locutora
      if (this.musicGain && this.ctx && this.musicEnabled) {
        const now = this.ctx.currentTime;
        this.musicGain.gain.cancelScheduledValues(now);
        this.musicGain.gain.setTargetAtTime(this.baseMusicVolume * 0.08, now, 0.05);
      }

      audio.onended = restoreMusic;
      audio.onerror = restoreMusic;
      this.voiceRestoreTimer = setTimeout(restoreMusic, 6000);

      audio.play().catch(() => {
        restoreMusic();
      });
    };

    if (delayMs > 0) {
      this.voiceQueueTimeout = setTimeout(startPlayback, delayMs);
    } else {
      startPlayback();
    }
  }

  speakLocutora(categoryOrText, onComplete, delayMs = 0) {
    const text = String(categoryOrText || '').toLowerCase();
    let cat = 'roll';
    if (text.includes('dado') || text === 'roll') {
      cat = 'roll';
    } else if (text.includes('segundo') || text.includes('tiempo') || text.includes('respondan') || text === 'question') {
      cat = 'question';
    } else if (text.includes('bien') || text.includes('acert') || text.includes('excelente') || text === 'correct') {
      cat = 'correct';
    } else if (text.includes('pena') || text.includes('nadie') || text.includes('cuidado') || text === 'wrong') {
      cat = 'wrong';
    } else if (text.includes('felicidades') || text.includes('ganador') || text === 'win-team') {
      cat = 'win-team';
    } else if (text.includes('meta primero') || text === 'win-ig') {
      cat = 'win-team';
    }
    this.playLocutora(cat, onComplete, delayMs);
  }

  // Compatibilidad con llamadas previas
  toggle() {
    return this.toggleSfx();
  }

  _playMusicStep(step) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // Progresión cálida de 4 acordes (Fmaj9 -> Dm9 -> Gm9 -> C13)
    const chords = [
      [174.61, 220.00, 261.63, 329.63, 392.00], // Fmaj9
      [146.83, 220.00, 261.63, 329.63, 349.23], // Dm9
      [196.00, 233.08, 293.66, 349.23, 440.00], // Gm9
      [130.81, 220.00, 233.08, 329.63, 392.00]  // C13
    ];

    const bar = Math.floor(step / 8);
    const beatInBar = step % 8;
    const currentChord = chords[bar];

    // 1. Acorde de Piano Eléctrico / Rhodes cálido al inicio de cada compás y sincopado suave en el paso 5
    if (beatInBar === 0 || beatInBar === 5) {
      const dur = beatInBar === 0 ? 1.45 : 0.75;
      const vel = beatInBar === 0 ? 0.055 : 0.032;
      currentChord.slice(1).forEach((freq, idx) => {
        this._playWarmPadNote(freq, now + idx * 0.015, dur, vel);
      });
    }

    // 2. Bajo acústico / sintético suave en tiempos principales
    const bassNotes = [
      [87.31, null, 110.00, null, 130.81, null, 110.00, 98.00],  // F
      [73.42, null, 110.00, null, 146.83, null, 130.81, 110.00], // Dm
      [98.00, null, 116.54, null, 146.83, null, 130.81, 116.54], // Gm
      [65.41, null, 98.00,  null, 130.81, null, 146.83, 130.81]  // C
    ];
    const bassFreq = bassNotes[bar][beatInBar];
    if (bassFreq) {
      this._playBassNote(bassFreq, now, 0.28, 0.12);
    }

    // 3. Motivo melódico de vibráfono suave (ambiente de estudio de televisión)
    const melody = {
      0: 523.25, 2: 659.25, 4: 587.33, 6: 523.25,
      8: 440.00, 11: 523.25, 12: 587.33,
      16: 392.00, 18: 440.00, 20: 523.25, 22: 587.33,
      24: 659.25, 27: 587.33, 28: 523.25, 30: 440.00
    };
    if (melody[step]) {
      this._playVibeNote(melody[step], now, 0.42, 0.035);
    }

    // 4. Pulso sutil de escobillas / shaker
    if (step % 2 === 1) {
      this._playSoftBrush(now, 0.014);
    }
  }

  _playWarmPadNote(freq, startTime, duration, amp) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, startTime);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(780, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(amp, startTime + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.05);
  }

  _playBassNote(freq, startTime, duration, amp) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(220, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(amp, startTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.03);
  }

  _playVibeNote(freq, startTime, duration, amp) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(amp, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(this.musicGain);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.03);
  }

  _playSoftBrush(startTime, amp) {
    if (!this.noiseBuffer) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(5200, startTime);
    filter.Q.setValueAtTime(2.5, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(amp, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.045);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);

    src.start(startTime);
    src.stop(startTime + 0.05);
  }

  // ========================================================
  // EFECTOS DE SONIDO DE LAS INTERACCIONES (SFX)
  // ========================================================

  // Aviso de nuevo turno de equipo
  playTurnChime() {
    if (this.sfxMuted) return;
    this.init();
    if (!this.ctx) return;
    this._duckMusic(0.5);

    const ctx = this.ctx;
    const now = ctx.currentTime;
    [440, 587.33].forEach((freq, i) => {
      const t = now + i * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.28, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.35);
    });
  }

  // Sonido de Dado Rodando y Cayendo
  playDiceRoll() {
    if (this.sfxMuted) return;
    this.init();
    if (!this.ctx) return;
    this._duckMusic(1.1);

    const ctx = this.ctx;
    const now = ctx.currentTime;

    for (let i = 0; i < 8; i++) {
      const burstTime = now + (i * 0.11) + (Math.random() * 0.02);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220 + i * 35 + Math.random() * 60, burstTime);
      osc.frequency.exponentialRampToValueAtTime(85, burstTime + 0.075);

      gain.gain.setValueAtTime(0.22 + (i * 0.02), burstTime);
      gain.gain.exponentialRampToValueAtTime(0.001, burstTime + 0.075);

      osc.connect(gain);
      gain.connect(this.sfxGain);

      osc.start(burstTime);
      osc.stop(burstTime + 0.085);
    }

    // Tono firme al detenerse el dado
    const lockTime = now + 0.95;
    const oscLock = ctx.createOscillator();
    const gainLock = ctx.createGain();
    oscLock.type = 'sine';
    oscLock.frequency.setValueAtTime(523.25, lockTime);
    oscLock.frequency.exponentialRampToValueAtTime(659.25, lockTime + 0.16);
    gainLock.gain.setValueAtTime(0.32, lockTime);
    gainLock.gain.exponentialRampToValueAtTime(0.001, lockTime + 0.25);
    oscLock.connect(gainLock);
    gainLock.connect(this.sfxGain);
    oscLock.start(lockTime);
    oscLock.stop(lockTime + 0.28);
  }

  // Aparición de la Tarjeta de Pregunta
  playQuestionReveal() {
    if (this.sfxMuted) return;
    this.init();
    if (!this.ctx) return;
    this._duckMusic(0.6);

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const notes = [349.23, 440.00, 523.25, 698.46];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.2, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  // Interacción cuando el equipo toca/selecciona una opción (A, B, C, D)
  playOptionSelect(optionIdx = 0) {
    if (this.sfxMuted) return;
    const nowMs = Date.now();
    // Evitar saturación o empalmes si varios equipos votan al mismo milisegundo
    if (nowMs - this.lastOptionSelectTime < 120) return;
    this.lastOptionSelectTime = nowMs;

    this.init();
    if (!this.ctx) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const tones = [440.00, 493.88, 554.37, 659.25];
    const freq = tones[optionIdx % 4] || 440;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.12, now + 0.09);

    gain.gain.setValueAtTime(0.26, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  // Salto de ficha de equipo avanzando casilla por casilla en el tablero
  playStepHop(stepIdx = 0) {
    if (this.sfxMuted) return;
    this.init();
    if (!this.ctx) return;
    this._duckMusic(0.35);

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    const baseFreq = 340 + (stepIdx * 45);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.65, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.25, now + 0.16);

    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    osc.connect(gain);
    gain.connect(this.sfxGain);

    osc.start(now);
    osc.stop(now + 0.18);
  }

  // Avance pesado de La Ignorancia en el tablero
  playIgnoranceStomp() {
    if (this.sfxMuted) return;
    this.init();
    if (!this.ctx) return;
    this._duckMusic(0.45);

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.24);

    gain.gain.setValueAtTime(0.38, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    osc.connect(gain);
    gain.connect(this.sfxGain);

    osc.start(now);
    osc.stop(now + 0.26);
  }

  // Tic-tac de reloj en los últimos segundos
  playTick() {
    if (this.sfxMuted) return;
    this.init();
    if (!this.ctx) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(840, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.035);

    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

    osc.connect(gain);
    gain.connect(this.sfxGain);

    osc.start(now);
    osc.stop(now + 0.045);
  }

  playClockTick() {
    this.playTick();
  }

  // Respuesta Correcta
  playCorrect() {
    if (this.sfxMuted) return;
    this.init();
    if (!this.ctx) return;
    this._duckMusic(1.2);

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const freqs = [523.25, 659.25, 783.99, 1046.50];

    freqs.forEach((freq, idx) => {
      const startTime = now + (idx * 0.075);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, startTime);

      gain.gain.setValueAtTime(0.3, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.65);

      osc.connect(gain);
      gain.connect(this.sfxGain);

      osc.start(startTime);
      osc.stop(startTime + 0.7);
    });
  }

  // Respuesta Incorrecta
  playWrong() {
    if (this.sfxMuted) return;
    this.init();
    if (!this.ctx) return;
    this._duckMusic(1.1);

    const ctx = this.ctx;
    const now = ctx.currentTime;

    [138.59, 146.83].forEach(freq => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.linearRampToValueAtTime(freq * 0.88, now + 0.5);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(600, now);

      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);

      osc.start(now);
      osc.stop(now + 0.6);
    });
  }

  // Motivo grave cuando avanza La Ignorancia
  playIgnoranceLaugh() {
    this.playWrong();
  }

  // Fanfarria de Victoria en el Km 42
  playFanfare() {
    if (this.sfxMuted) return;
    this.init();
    if (!this.ctx) return;
    this._duckMusic(2.6);

    const ctx = this.ctx;
    const now = ctx.currentTime;

    const notes = [
      { t: 0.0, d: 0.15, f: 392.00 },
      { t: 0.18, d: 0.15, f: 392.00 },
      { t: 0.36, d: 0.15, f: 392.00 },
      { t: 0.54, d: 0.55, f: 523.25 },
      { t: 1.15, d: 0.22, f: 659.25 },
      { t: 1.42, d: 0.95, f: 783.99 }
    ];

    notes.forEach(n => {
      const startTime = now + n.t;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.f, startTime);

      gain.gain.setValueAtTime(0.32, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + n.d);

      osc.connect(gain);
      gain.connect(this.sfxGain);

      osc.start(startTime);
      osc.stop(startTime + n.d + 0.05);
    });
  }
}

window.maratonAudio = new MaratonAudio();
