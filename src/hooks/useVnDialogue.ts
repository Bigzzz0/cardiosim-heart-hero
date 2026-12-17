import { observeReducedMotion, reducedMotion } from '../course/preferences';
import { useEffect, useMemo, useState } from 'react';
import { clinicalAudio } from '../services/clinicalAudioEngine';

export type VnTone = 'normal' | 'happy' | 'alert';

interface UseVnDialogueOptions {
  active?: boolean;
  tone?: VnTone;
  keyTrigger?: string | number;
}

/**
 * Thai-grapheme-safe Visual Novel typewriter hook with synthesized Nurse voice blips.
 */
export function useVnDialogue(text: string, options: UseVnDialogueOptions = {}) {
  const { active = true, tone = 'normal', keyTrigger } = options;

  const graphemes = useMemo(() => {
    const Seg = (
      Intl as unknown as {
        Segmenter?: new (
          locale: string,
          opts: { granularity: 'grapheme' }
        ) => { segment: (input: string) => Iterable<{ segment: string }> };
      }
    ).Segmenter;
    if (Seg) {
      return [...new Seg('th', { granularity: 'grapheme' }).segment(text)].map(s => s.segment);
    }
    return [...text];
  }, [text]);

  const [charCount, setCharCount] = useState(0);

  useEffect(() => {
    if (!active) {
      setCharCount(0);
      return undefined;
    }

    if (reducedMotion()) {
      setCharCount(graphemes.length);
      return undefined;
    }

    setCharCount(0);
    let idx = 0;
    let timer = 0;

    const step = () => {
      idx += 1;
      setCharCount(idx);
      const ch = graphemes[idx - 1] ?? '';
      if (idx % 2 === 1 && ch.trim() && !/^[!·()♡.]$/.test(ch)) {
        clinicalAudio.playDialogueBlip(idx, tone);
      }
      if (idx < graphemes.length) {
        const delay = ch === '!' || ch === ' ' ? 52 : 24;
        timer = window.setTimeout(step, delay);
      }
    };

    timer = window.setTimeout(step, 80);
    const unobserve = observeReducedMotion(() => {
      if (reducedMotion()) {
        window.clearTimeout(timer);
        setCharCount(graphemes.length);
      }
    });
    return () => {
      window.clearTimeout(timer);
      unobserve();
    };
  }, [active, graphemes, tone, keyTrigger]);

  const isTyping = active && charCount < graphemes.length;
  const typedText = graphemes.slice(0, charCount).join('');

  return { typedText, isTyping };
}
