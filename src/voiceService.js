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

  getTeamPhrases(clean) {
    return {
      first: [
        `¡Guao, el equipo ${clean} está que arde!`,
        `¡Qué bárbaros los de ${clean}! Fueron los más veloces en acertar.`,
        `¡Velocidad pura de ${clean}! Contestaron primero y nadie los alcanza.`,
        `¡Qué reflejos de ${clean}! Se llevaron la delantera en esta ronda.`,
        `¡Imparables los de ${clean}! Clavaron la respuesta antes que nadie.`
      ],
      correct: [
        `¡Punto para ${clean}!`,
        `¡Gran respuesta del equipo ${clean}!`,
        `¡Eso es todo, punto merecido para ${clean}!`,
        `¡Excelente jugada de ${clean}!`
      ],
      win: [
        `¡Felicidades a ${clean}, campeones indiscutibles del Maratón!`,
        `¡Qué carrera inolvidable! ${clean} cruza la meta y se lleva la victoria absoluta.`,
        `¡Tenemos campeones! Gran ovación para el equipo ${clean}.`
      ]
    };
  }

  /**
   * Prepara en segundo plano un repertorio variado de clips de audio
   * para el equipo dado para dar dinamismo a la narración.
   */
  async prepareTeamClips(teamName) {
    const clean = cleanTeamName(teamName);
    const slug = getSlug(clean);
    const phraseMap = this.getTeamPhrases(clean);
    const promises = [];

    for (const [type, list] of Object.entries(phraseMap)) {
      list.forEach((phrase, idx) => {
        const filename = `team_${slug}_${type}_${idx}.mp3`;
        promises.push(this.synthesize(phrase, filename));
      });
    }

    return {
      slug,
      teamName: clean,
      promises: Promise.all(promises)
    };
  }

  getAvailableVariantUrl(slug, type, totalVariants) {
    const valid = [];
    for (let i = 0; i < totalVariants; i++) {
      const filename = `team_${slug}_${type}_${i}.mp3`;
      const filePath = path.join(CACHE_DIR, filename);
      if (fs.existsSync(filePath)) {
        try {
          if (fs.statSync(filePath).size > 1500) {
            valid.push(`/audio/cache/${filename}`);
          }
        } catch (_) {}
      }
    }

    // Compatibilidad con clip legado sin índice
    const legacyFile = `team_${slug}_${type}.mp3`;
    const legacyPath = path.join(CACHE_DIR, legacyFile);
    if (fs.existsSync(legacyPath)) {
      try {
        if (fs.statSync(legacyPath).size > 1500) {
          valid.push(`/audio/cache/${legacyFile}`);
        }
      } catch (_) {}
    }

    if (valid.length === 0) return null;
    const choice = valid[Math.floor(Math.random() * valid.length)];
    return choice;
  }

  getTeamCorrectUrl(teamName) {
    const clean = cleanTeamName(teamName);
    const slug = getSlug(clean);
    return this.getAvailableVariantUrl(slug, 'correct', 4);
  }

  getTeamFirstUrl(teamName) {
    const clean = cleanTeamName(teamName);
    const slug = getSlug(clean);
    return this.getAvailableVariantUrl(slug, 'first', 5);
  }

  getTeamWinUrl(teamName) {
    const clean = cleanTeamName(teamName);
    const slug = getSlug(clean);
    return this.getAvailableVariantUrl(slug, 'win', 3);
  }
}

module.exports = new VoiceService();
