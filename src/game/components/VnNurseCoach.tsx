import React from 'react';
import { Sparkles } from 'lucide-react';
import { AnimatedNurse2 } from './AnimatedNurse2';

interface VnNurseCoachProps {
  message: string;
  label?: string;
  excited?: boolean;
  tone?: 'calm' | 'urgent' | 'success';
  compact?: boolean;
  variant?: 'pill' | 'hero';
}

export function VnNurseCoach({
  message,
  label = 'พี่พยาบาลแนะนำ',
  excited = false,
  tone = 'calm',
  compact = false,
  variant = 'pill',
}: VnNurseCoachProps) {
  const mood = tone === 'urgent' ? 'alert' : excited || tone === 'success' ? 'celebrate' : 'calm';

  return (
    <div className={`vn-coach vn-coach--${tone} vn-coach--${variant} ${compact ? 'is-compact' : ''}`}>
      <div className="vn-coach-avatar" aria-hidden="true">
        <div className="vn-coach-nurse-frame">
          <AnimatedNurse2 framing="portrait" mood={mood} speaking={excited} line={message} />
        </div>
      </div>
      <div className="vn-coach-bubble">
        <span className="vn-coach-tag">
          <Sparkles size={11} /> {label}
        </span>
        <p>{message}</p>
      </div>
    </div>
  );
}
