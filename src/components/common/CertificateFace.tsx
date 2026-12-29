import { useLayoutEffect, useRef, type ReactNode } from 'react';
import './certificate-face.css';

// Thai vowel/tone marks and wide Latin capitals have very different ink widths.
// Fit the actual rendered name into the blank band, keeping cqw sizing for print.
function RecipientName({ name, sample }: { name: string; sample?: boolean }) {
  const recipient = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const text = recipient.current;
    const card = text?.parentElement;
    if (!text || !card) return;
    const fit = () => {
      const width = card.clientWidth;
      if (!width) return; // The dialog or its artwork can still be hidden.
      const fits = (size: number) => {
        text.style.fontSize = size + 'cqw';
        return text.offsetHeight <= width * 0.105 && text.scrollWidth <= text.clientWidth;
      };
      if (fits(4.4)) return;
      let min = 0.7;
      let max = 4.4;
      for (let i = 0; i < 7; i++) {
        const candidate = (min + max) / 2;
        if (fits(candidate)) min = candidate;
        else max = candidate;
      }
      text.style.fontSize = min + 'cqw';
    };
    const observer = new ResizeObserver(fit);
    observer.observe(card);
    document.fonts.addEventListener('loadingdone', fit);
    window.addEventListener('beforeprint', fit);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', fit);
      window.removeEventListener('beforeprint', fit);
    };
  }, [name]);
  return <strong ref={recipient} data-sample={sample || undefined}>{name}</strong>;
}

/** The certificate as it prints. `children` is the artwork: full size to print, light to preview. */
export function CertificateFace({ name, sample, date, email, children, ...canvas }: {
  name: string; sample?: boolean; date?: string; email?: string; children: ReactNode;
  id?: string; hidden?: boolean; 'aria-hidden'?: boolean;
}) {
  return <div className="certificate-face" {...canvas}>
    {children}
    <RecipientName name={name} sample={sample} />
    {email && <small className="certificate-email">{email}</small>}
    <span>{date}</span>
  </div>;
}
