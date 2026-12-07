import type { DictionaryMeaning, DictionaryResult } from '../types';

const dictCache = new Map<string, DictionaryResult>();
const translateCache = new Map<string, string>();

/** Clean a tapped token to extract a word (strips surrounding punctuation) */
export function cleanWord(raw: string): string {
  return raw
    .trim()
    .replace(/^[^\p{L}\p{N}'-]+|[^\p{L}\p{N}'-]+$/gu, '')
    .replace(/^'+|'+$/g, '');
}

/** Translate English text (word or paragraph) to Vietnamese */
export async function translateToVietnamese(text: string): Promise<string> {
  const trimmed = text.trim();
  if (!trimmed) return '';
  const cacheKey = trimmed.toLowerCase();
  const cached = translateCache.get(cacheKey);
  if (cached) return cached;

  // Primary: Google Translate free gtx endpoint
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=vi&dt=t&q=${encodeURIComponent(
      trimmed
    )}`;
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && Array.isArray(data[0])) {
        const translated = data[0]
          .map((seg: unknown) => (Array.isArray(seg) ? String(seg[0] ?? '') : ''))
          .join('')
          .trim();
        if (translated) {
          translateCache.set(cacheKey, translated);
          return translated;
        }
      }
    }
  } catch {
    // fall through to backup
  }

  // Fallback: MyMemory API
  try {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      trimmed.slice(0, 480)
    )}&langpair=en|vi`;
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      const translated = data?.responseData?.translatedText;
      if (translated && typeof translated === 'string') {
        translateCache.set(cacheKey, translated);
        return translated;
      }
    }
  } catch {
    // ignore
  }

  return '';
}

/** Lookup English word: IPA phonetics, audio, English meanings + Vietnamese translation */
export async function lookupEnglishWord(rawWord: string): Promise<DictionaryResult> {
  const cleaned = cleanWord(rawWord);
  const query = cleaned.toLowerCase();

  if (!query) {
    return {
      word: rawWord,
      phonetic: '',
      vietnameseMeaning: '',
      meanings: [],
      notFound: true,
    };
  }

  const cached = dictCache.get(query);
  if (cached) return cached;

  const [dictRes, viMeaning] = await Promise.all([
    fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(query)}`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    translateToVietnamese(query),
  ]);

  let phonetic = '';
  let audioUrl: string | undefined;
  const meanings: DictionaryMeaning[] = [];

  if (Array.isArray(dictRes) && dictRes.length > 0) {
    const entry = dictRes[0];
    phonetic = entry.phonetic || '';

    if (Array.isArray(entry.phonetics)) {
      for (const p of entry.phonetics) {
        if (!phonetic && p.text) phonetic = p.text;
        if (!audioUrl && p.audio) {
          audioUrl = p.audio.startsWith('//') ? `https:${p.audio}` : p.audio;
        }
      }
    }

    if (Array.isArray(entry.meanings)) {
      for (const m of entry.meanings.slice(0, 3)) {
        const defs = Array.isArray(m.definitions)
          ? m.definitions.slice(0, 2).map((d: { definition?: string; example?: string }) => ({
              definition: d.definition || '',
              example: d.example,
            }))
          : [];
        if (defs.length > 0) {
          meanings.push({
            partOfSpeech: m.partOfSpeech || '',
            definitions: defs,
          });
        }
      }
    }
  }

  const result: DictionaryResult = {
    word: cleaned,
    phonetic,
    audioUrl,
    vietnameseMeaning: viMeaning,
    meanings,
    notFound: meanings.length === 0 && !viMeaning,
  };

  dictCache.set(query, result);
  return result;
}

let currentAudio: HTMLAudioElement | null = null;

/** Immediately stops any active speech synthesis or audio playback */
export function stopSpeaking(): void {
  if (currentAudio) {
    try {
      currentAudio.pause();
      currentAudio.currentTime = 0;
    } catch {
      // ignore
    }
    currentAudio = null;
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

/**
 * Play English pronunciation reliably on iPad Safari & desktop.
 * Uses native Web Speech API directly within the user gesture so iOS Safari
 * never blocks audio due to async network latency or CORS failures.
 */
export function speakEnglish(text: string, _audioUrl?: string, onEnd?: () => void): void {
  const cleaned = text.trim();
  if (!cleaned) return;
  stopSpeaking();

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

  try {
    const utter = new SpeechSynthesisUtterance(cleaned);
    utter.lang = 'en-US';
    utter.rate = cleaned.includes(' ') ? 0.94 : 0.88;

    const voices = window.speechSynthesis.getVoices();
    const preferredVoice =
      voices.find((v) => v.lang === 'en-US' && /samantha|siri|ava|allison|google/i.test(v.name)) ||
      voices.find((v) => v.lang === 'en-US') ||
      voices.find((v) => v.lang.startsWith('en'));

    if (preferredVoice) {
      utter.voice = preferredVoice;
    }

    if (onEnd) {
      utter.onend = onEnd;
      utter.onerror = onEnd;
    }

    window.speechSynthesis.speak(utter);
  } catch {
    onEnd?.();
  }
}
