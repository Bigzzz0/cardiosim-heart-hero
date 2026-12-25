import type { ReactNode } from 'react';
import { HeartPulse, Sparkles } from 'lucide-react';
import { AnimatedNurse } from '../components/ui/AnimatedNurse';
import { ASSETS, wardBackdropSet } from '../constants/assets';
import { useVnDialogue, type VnTone } from '../hooks/useVnDialogue';
import './clipboard.css';

/** The nurse at the ward desk and the blue clipboard she hands over. Every sign-in page is a sheet on it. */
export function ClipboardDesk({ line, tone = 'normal', excited = false, live = false, prop, children }: {
  line: string; tone?: VnTone; excited?: boolean;
  /** Announce the nurse's line when it changes. */
  live?: boolean;
  /** What floats above her open hand. */
  prop?: ReactNode;
  children: ReactNode;
}) {
  const { typedText, isTyping } = useVnDialogue(line, { tone });
  return <div className="cb-desk">
    <div className="cb-backdrop" aria-hidden="true">
      <img src={ASSETS.ui.loginBackdrop} srcSet={wardBackdropSet} sizes="100vw" alt="" draggable={false} />
      <i className="cb-sunbeam" />
      <b>✦</b><b>♥</b><b>+</b><b>✦</b>
    </div>
    <div className="cb-scene">
      <img className="cb-logo" src="/assets/ui/web/cardiosim-logo.webp" alt="CardioSim Heart Hero Simulation" />
      <div className="cb-nurse" aria-hidden="true"><AnimatedNurse excited={excited} speaking={isTyping} flip /></div>
      {prop}
      <div className="cb-bubble" data-tone={tone}>
        <b aria-hidden="true"><Sparkles />พี่พยาบาล · WARD 01</b>
        <p className="cb-said" aria-live={live ? 'polite' : undefined}>{line}</p>
        <p className="cb-typed" aria-hidden="true"><span>{line}</span><span>{typedText}{isTyping && <i>|</i>}</span></p>
        {!isTyping && <i className="cb-caret" aria-hidden="true">▼</i>}
      </div>
    </div>
    <div className="cb-board"><i className="cb-clip" aria-hidden="true" />{children}</div>
  </div>;
}

/** The student card printed at the top of every sheet. */
export function DutyCard({ owner, pill, ready, meter, children }: {
  owner: string; pill: string; ready?: boolean; meter: { value: number; max: number; label: string }; children: ReactNode;
}) {
  return <div className="cb-card" data-ready={ready || undefined}>
    <div className="cb-card-top" aria-hidden="true"><span><HeartPulse />{owner}</span><em key={pill}>{pill}</em></div>
    {children}
    <div className="cb-meter" aria-hidden="true">
      <span><i style={{ width: meter.value / meter.max * 100 + '%' }} /></span>{meter.label}
    </div>
  </div>;
}
