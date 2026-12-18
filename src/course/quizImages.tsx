import { useRef, useState } from 'react';
import type { QuizQuestion } from '../types/game';

type Load = { attempt: number; state: 'failed' | 'retrying' | 'ready' };

export function useQuizImages(question: QuizQuestion) {
  const [loads, setLoads] = useState<Record<string, Load>>({});
  const images = [
    ...(question.image ? [{ src: question.image, label: 'คลื่นไฟฟ้าหัวใจ' }] : []),
    ...question.options.flatMap(option => option.image ? [{ src: option.image, label: option.text }] : []),
  ];
  const failed = images.filter(({ src }) => loads[src]?.state === 'failed');
  const retrying = images.some(({ src }) => loads[src]?.state === 'retrying');
  const message = failed.length ? 'โหลดภาพไม่ได้: ' + failed.map(item => item.label).join(' · ')
    : retrying ? 'กำลังโหลดภาพอีกครั้ง…' : Object.keys(loads).length ? 'โหลดภาพครบแล้ว' : '';

  function image(source: string) {
    const attempt = loads[source]?.attempt ?? 0;
    const url = new URL(source, document.baseURI);
    if (attempt) url.searchParams.set('retry', String(attempt));
    function settled(state: 'failed' | 'ready') {
      setLoads(previous => {
        const last = previous[source];
        // The card and its comparison dialog use the same image. Ignore a
        // late response from an older attempt and untouched successful images.
        if ((last?.attempt ?? 0) !== attempt || last?.state === state ||
            (state === 'ready' && last?.state !== 'retrying')) return previous;
        return { ...previous, [source]: { attempt, state } };
      });
    }
    return { src: attempt ? url.href : source, onError: () => settled('failed'), onLoad: () => settled('ready') };
  }

  function retry() {
    setLoads(previous => {
      const next = { ...previous };
      for (const [src, load] of Object.entries(previous)) {
        if (load.state === 'failed') next[src] = { attempt: load.attempt + 1, state: 'retrying' };
      }
      return next;
    });
  }

  return { image, notice: { message, canRetry: !!failed.length, retry } };
}

export function ImageRecoveryNotice({ message, canRetry, retry }: { message: string; canRetry: boolean; retry: () => void }) {
  const status = useRef<HTMLParagraphElement>(null);
  return (
    <div className={message ? 'quiz-image-recovery' : 'sr-only'}>
      <p role="status" tabIndex={-1} ref={status}>{message}</p>
      {canRetry && <button type="button" className="blue-course" onClick={() => {
        status.current?.focus({ preventScroll: true });
        retry();
      }}>ลองโหลดภาพที่ขาดอีกครั้ง</button>}
    </div>
  );
}
