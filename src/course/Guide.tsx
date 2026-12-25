import { AnimatedNurse2 } from '../game/components/AnimatedNurse2';

/** `cue` makes the nurse nod each time it changes. */
export function Guide({ text, happy = false, cue }: { text: string; happy?: boolean; cue?: string | number }) {
  return (
    <aside className="guide">
      <img className="guide-logo" src="/assets/ui/web/cardiosim-logo.webp" alt="CardioSim" />
      <div className="guide-person">
        <AnimatedNurse2 framing="full" mood={happy ? 'celebrate' : 'calm'} line={cue === undefined ? undefined : String(cue)} />
      </div>
      <div className="guide-talk">
        <b>พยาบาลพี่เลี้ยง</b>
        <p>{text}</p>
      </div>
    </aside>
  );
}
