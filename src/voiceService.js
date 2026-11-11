/**
 * voiceService.js - Servicio de Síntesis de Voz Neural para Nombres de Equipos
 * Utiliza Microsoft Edge TTS con la voz mexicana es-MX-DaliaNeural (tono cálido, concurso/estudio)
 * y almacena en caché los clips en /public/audio/cache/ para reproducción instantánea.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const CACHE_DIR = process.env.AUDIO_CACHE_DIR || path.join(__dirname, '../data/audio-cache');
const VOICE_NAME = 'es-MX-DaliaNeural';
const VOICE_LANG = 'es-MX';

let EdgeTTS = null;
try {
  const mod = require('node-edge-tts');
  EdgeTTS = mod.EdgeTTS;
} catch (err) {
  console.warn('[VoiceService] node-edge-tts no disponible, se usarán clips genéricos:', err.message);
}

function ensureCacheDir() {
  try {
    if (!fs.existsSync(CACHE_DIR)) {
      fs.mkdirSync(CACHE_DIR, { recursive: true });
    }
  } catch (err) {
    console.warn('[VoiceService] No se pudo crear directorio de caché de audio:', err.message);
  }
}

function cleanTeamName(name) {
  if (!name) return 'el equipo';
  return String(name)
    .replace(/[<>'"/\\{}()\[\]#*~_`^|]/g, '')
    .trim()
    .substring(0, 32);
}

function getSlug(text) {
  return crypto.createHash('md5').update(text.toLowerCase().trim()).digest('hex').substring(0, 12);
}

class VoiceService {
  constructor() {
    ensureCacheDir();
    this.ttsInstance = null;
    this.generatingPromises = new Map();
  }

  getTts() {
    if (!this.ttsInstance && EdgeTTS) {
      this.ttsInstance = new EdgeTTS({
        voice: VOICE_NAME,
        lang: VOICE_LANG,
        outputFormat: 'audio-24khz-96kbitrate-mono-mp3',
        timeout: 8000
      });
    }
    return this.ttsInstance;
  }

  async synthesize(text, filename) {
    ensureCacheDir();
    const filePath = path.join(CACHE_DIR, filename);
    const publicUrl = `/audio/cache/${filename}`;

    if (fs.existsSync(filePath)) {
      try {
        const stat = fs.statSync(filePath);
        if (stat.size > 1500) {
          return publicUrl;
        }
      } catch (_) {}
    }

    if (this.generatingPromises.has(filename)) {
      return this.generatingPromises.get(filename);
    }

    const tts = this.getTts();
    if (!tts) return null;

    const promise = (async () => {
      try {
        await tts.ttsPromise(text, filePath);
        return publicUrl;
      } catch (err) {
        console.warn(`[VoiceService] Error sintetizando "${text}":`, err.message);
        if (fs.existsSync(filePath)) {
          try { fs.unlinkSync(filePath); } catch (_) {}
        }
        return null;
      } finally {
        this.generatingPromises.delete(filename);
      }
    })();

    this.generatingPromises.set(filename, promise);
    return promise;
  }

  /**
   * Prepara en segundo plano los clips de audio con el nombre del equipo
   * para que estén listos antes de cualquier respuesta.
   */
  async prepareTeamClips(teamName) {
    const clean = cleanTeamName(teamName);
    const slug = getSlug(clean);

    const correctFilename = `team_${slug}_correct.mp3`;
    const firstFilename = `team_${slug}_first.mp3`;
    const winFilename = `team_${slug}_win.mp3`;

    const correctPhrase = `¡Punto para ${clean}!`;
    const firstPhrase = `¡Ven, fuiste primero, ${clean}!`;
    const winPhrase = `¡Felicidades a ${clean}, campeones del Maratón!`;

    // Lanzar en background sin bloquear
    const correctPromise = this.synthesize(correctPhrase, correctFilename);
    const firstPromise = this.synthesize(firstPhrase, firstFilename);
    const winPromise = this.synthesize(winPhrase, winFilename);

    return {
      correctUrl: `/audio/cache/${correctFilename}`,
      firstUrl: `/audio/cache/${firstFilename}`,
      winUrl: `/audio/cache/${winFilename}`,
      promises: Promise.all([correctPromise, firstPromise, winPromise])
    };
  }

  getTeamCorrectUrl(teamName) {
    const clean = cleanTeamName(teamName);
    const slug = getSlug(clean);
    const filename = `team_${slug}_correct.mp3`;
    const filePath = path.join(CACHE_DIR, filename);
    if (fs.existsSync(filePath) && fs.statSync(filePath).size > 1500) {
      return `/audio/cache/${filename}`;
    }
    return null;
  }

  getTeamFirstUrl(teamName) {
    const clean = cleanTeamName(teamName);
    const slug = getSlug(clean);
    const filename = `team_${slug}_first.mp3`;
    const filePath = path.join(CACHE_DIR, filename);
    if (fs.existsSync(filePath) && fs.statSync(filePath).size > 1500) {
      return `/audio/cache/${filename}`;
    }
    return null;
  }

  getTeamWinUrl(teamName) {
    const clean = cleanTeamName(teamName);
    const slug = getSlug(clean);
    const filename = `team_${slug}_win.mp3`;
    const filePath = path.join(CACHE_DIR, filename);
    if (fs.existsSync(filePath) && fs.statSync(filePath).size > 1500) {
      return `/audio/cache/${filename}`;
    }
    return null;
  }
}

module.exports = new VoiceService();
