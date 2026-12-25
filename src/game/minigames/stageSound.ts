import { clinicalAudio } from '../../services/clinicalAudioEngine';
import { cuesConnected, connectCues } from '../systems/sfx';

/**
 * In the patient room the room's own audio plays the cues. On the course pages the
 * course sound already runs, with its music, so the stage borrows it while it is open.
 */
export function openStageSound() {
  if (cuesConnected()) return () => {};
  return connectCues({ cue: (kind, options) => { if (kind !== 'auscultation') clinicalAudio.cue(kind, options); } });
}
