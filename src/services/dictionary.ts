import type { DictionaryMeaning, DictionaryResult } from '../types';

const dictCache = new Map<string, DictionaryResult>();
const translateCache = new Map<string, string>();
const providerBlockedUntil = new Map<string, number>();

const MAX_CHUNK_CHARS = 450;
const RATE_LIMIT_COOLDOWN_MS = 60_000;

export interface TranslationResult {
  text: string;
  error?: string;
}

/** Clean a tapped token to extract a word (strips surrounding punctuation) */
export function cleanWord(raw: string): string {
  return raw
    .trim()
    .replace(/^[^\p{L}\p{N}'-]+|[^\p{L}\p{N}'-]+$/gu, '')
    .replace(/^'+|'+$/g, '');
}

function splitIntoChunks(paragraph: string, maxLen = MAX_CHUNK_CHARS): string[] {
  const trimmed = paragraph.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxLen) return [trimmed];

  const sentences = trimmed.split(/(?<=[.!?])\s+/);
  const chunks: string[] = [];
  let current = '';

  const pushWordSplit = (longText: string) => {
    const words = longText.split(/\s+/);
    let buf = '';
    for (const w of words) {
      if (w.length > maxLen) {
        if (buf) {
          chunks.push(buf);
          buf = '';
        }
        for (let i = 0; i < w.length; i += maxLen) {
          chunks.push(w.slice(i, i + maxLen));
        }
        continue;
      }
      const next = buf ? `${buf} ${w}` : w;
      if (next.length > maxLen) {
        if (buf) chunks.push(buf);
        buf = w;
      } else {
        buf = next;
      }
    }
    if (buf) chunks.push(buf);
  };

  for (const sentence of sentences) {
    if (sentence.length > maxLen) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      pushWordSplit(sentence);
      continue;
    }
    const next = current ? `${current} ${sentence}` : sentence;
    if (next.length > maxLen) {
      if (current) chunks.push(current);
      current = sentence;
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);

  return chunks;
}

function isProviderAvailable(name: string): boolean {
  const blockedUntil = providerBlockedUntil.get(name) ?? 0;
  return Date.now() >= blockedUntil;
}

function markProviderRateLimited(name: string): void {
  providerBlockedUntil.set(name, Date.now() + RATE_LIMIT_COOLDOWN_MS);
}

async function translateSingleChunk(
  chunk: string
): Promise<{ text: string; rateLimited: boolean }> {
  const trimmed = chunk.trim();
  if (!trimmed) return { text: '', rateLimited: false };

  const cacheKey = trimmed.toLowerCase();
  const cached = translateCache.get(cacheKey);
  if (cached) return { text: cached, rateLimited: false };

  let rateLimited = false;

  // 1. Primary: Google Translate dict-chrome-ex endpoint (more resilient against gtx 429)
  if (isProviderAvailable('clients5')) {
    try {
      const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=vi&q=${encodeURIComponent(
        trimmed
      )}`;
      const res = await fetch(url);
      if (res.status === 429) {
        rateLimited = true;
        markProviderRateLimited('clients5');
      } else if (res.ok) {
        const data = await res.json();
        let translated = '';
        if (Array.isArray(data)) {
          translated = data
            .map((item: unknown) => {
              if (typeof item === 'string') return item;
              if (Array.isArray(item) && typeof item[0] === 'string') return item[0];
              return '';
            })
            .join(' ')
            .trim();
        }
        if (translated) {
          translateCache.set(cacheKey, translated);
          return { text: translated, rateLimited: false };
        }
      }
    } catch {
      // fall through
    }
  }

  // 2. Secondary: Google Translate gtx endpoint
  if (isProviderAvailable('gtx')) {
    try {
      const gtxUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=vi&dt=t&q=${encodeURIComponent(
        trimmed
      )}`;
      const res = await fetch(gtxUrl);
      if (res.status === 429) {
        rateLimited = true;
        markProviderRateLimited('gtx');
      } else if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && Array.isArray(data[0])) {
          const translated = data[0]
            .map((seg: unknown) => (Array.isArray(seg) ? String(seg[0] ?? '') : ''))
            .join('')
            .trim();
          if (translated) {
            translateCache.set(cacheKey, translated);
            return { text: translated, rateLimited: false };
          }
        }
      }
    } catch {
      // fall through
    }
  }

  // 3. Tertiary: MyMemory API
  if (isProviderAvailable('mymemory')) {
    try {
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
        trimmed.slice(0, MAX_CHUNK_CHARS)
      )}&langpair=en|vi`;
      const res = await fetch(url);
      if (res.status === 429) {
        rateLimited = true;
        markProviderRateLimited('mymemory');
      } else if (res.ok) {
        const data = await res.json();
        const status = Number(data?.responseStatus ?? 200);
        const translated = data?.responseData?.translatedText;
        if (status === 429 || data?.quotaFinished === true) {
          rateLimited = true;
          markProviderRateLimited('mymemory');
        } else if (
          status === 200 &&
          translated &&
          typeof translated === 'string' &&
          !translated.toUpperCase().includes('MYMEMORY WARNING')
        ) {
          const clean = translated.trim();
          if (clean) {
            translateCache.set(cacheKey, clean);
            return { text: clean, rateLimited: false };
          }
        }
      }
    } catch {
      // ignore
    }
  }

  return { text: '', rateLimited };
}

/** Translate English text (word or paragraphs) to Vietnamese with per-paragraph cache, chunking, and error details */
export async function translateTextDetailed(text: string): Promise<TranslationResult> {
  const trimmed = text.trim();
  if (!trimmed) return { text: '' };

  const fullKey = trimmed.toLowerCase();
  const fullCached = translateCache.get(fullKey);
  if (fullCached) return { text: fullCached };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      text: '',
      error: 'Không có kết nối mạng. Vui lòng kiểm tra Wi-Fi / 4G rồi thử lại.',
    };
  }

  const paragraphs = trimmed.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const translatedParagraphs: string[] = [];
  let anyRateLimited = false;
  let uncachedNetworkCalls = 0;

  for (const para of paragraphs) {
    const paraKey = para.toLowerCase();
    const paraCached = translateCache.get(paraKey);
    if (paraCached) {
      translatedParagraphs.push(paraCached);
      continue;
    }

    const chunks = splitIntoChunks(para, MAX_CHUNK_CHARS);
    const translatedChunks: string[] = [];

    for (const chunk of chunks) {
      const chunkKey = chunk.toLowerCase();
      const chunkCached = translateCache.get(chunkKey);
      if (chunkCached) {
        translatedChunks.push(chunkCached);
        continue;
      }

      if (uncachedNetworkCalls > 0) {
        await new Promise((r) => setTimeout(r, 80));
      }
      uncachedNetworkCalls++;

      const res = await translateSingleChunk(chunk);
      if (!res.text) {
        if (res.rateLimited) anyRateLimited = true;
        return {
          text: '',
          error: anyRateLimited
            ? 'Dịch vụ dịch đang bị giới hạn tốc độ (quá nhiều yêu cầu). Vui lòng đợi vài giây rồi bấm Thử lại.'
            : 'Không thể dịch đoạn này lúc này. Vui lòng thử lại.',
        };
      }
      translatedChunks.push(res.text);
    }

    const joinedPara = translatedChunks.join(' ').trim();
    if (joinedPara) {
      translateCache.set(paraKey, joinedPara);
      translatedParagraphs.push(joinedPara);
    }
  }

  const finalResult = translatedParagraphs.join('\n\n').trim();
  if (!finalResult) {
    return {
      text: '',
      error: anyRateLimited
        ? 'Dịch vụ dịch đang bị giới hạn tốc độ (quá nhiều yêu cầu). Vui lòng đợi vài giây rồi bấm Thử lại.'
        : 'Không thể dịch đoạn này lúc này. Vui lòng thử lại.',
    };
  }

  translateCache.set(fullKey, finalResult);
  return { text: finalResult };
}

/** Translate English text (word or paragraph) to Vietnamese */
export async function translateToVietnamese(text: string): Promise<string> {
  const res = await translateTextDetailed(text);
  return res.text;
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
