import { useEffect, type ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { part, useParts, whenIdle, type Part } from '../late';
import { path, type Step } from './session';
import { warmRoom } from './warmRoom';

/**
 * Each course screen is its own file, fetched when it is first needed and then warmed
 * up one step ahead while the player reads.
 */
// Keep this order: it is also the order of the stylesheets (see scripts/eager-styles.mjs).
const research = part(() => import('./Research'));
const certificate = part(() => import('../components/common/CertificateModal'));
const results = part(() => import('../components/stages/Stage15Results'));
const survey = part(() => import('../components/stages/Stage16Survey'));
const report = part(() => import('./StageReport'));
const landing = part(() => import('../components/stages/Stage0Landing'));
const lessons = part(() => import('../components/stages/Stage2LearningHub'));
const cases = part(() => import('../components/stages/Stage3ScenarioSelect'));
const pre = part(() => import('../components/stages/Stage1PreTest'));
const post = part(() => import('../components/stages/Stage14PostTest'));
const confidence = part(() => import('./Confidence'));
const guide = part(() => import('./Guide'));
const bits = part(() => import('./FloatingBits'));
const trail = part(() => import('./TrailBar'));
import './course.css';
import './fit-screens.css';
const entry = part(() => import('../backend/BackendEntry'));
const admin = part(() => import('../backend/AdminDashboard'));

export const Stage0Landing = landing.view('Stage0Landing');
export const BackendEntry = entry.view('BackendEntry');
export const TrailBar = trail.view('TrailBar');
export const FloatingBits = bits.view('FloatingBits');
export const Guide = guide.view('Guide');
export const Stage1PreTest = pre.view('Stage1PreTest');
export const Stage14PostTest = post.view('Stage14PostTest');
export const Confidence = confidence.view('Confidence');
export const Stage2LearningHub = lessons.view('Stage2LearningHub');
export const Stage3ScenarioSelect = cases.view('Stage3ScenarioSelect');
export const StageReport = report.view('StageReport');
export const Stage16Survey = survey.view('Stage16Survey');
export const Stage15Results = results.view('Stage15Results');
export const CertificateModal = certificate.view('CertificateModal');
export const AdminDashboard = admin.view('default');
export const Research = research.view('Research');

const shell = [trail, bits];
const files = {
  landing: [landing], legacy: [landing, cases], entry: [entry], admin: [admin], research: [research],
  pre: [...shell, pre], before: [...shell, confidence], lessons: [...shell, lessons], cases: [...shell, cases],
  report: [...shell, guide, report], post: [...shell, post], after: [...shell, confidence],
  survey: [...shell, survey], results: [...shell, results, certificate],
} satisfies Record<Step | 'landing' | 'legacy' | 'entry' | 'admin' | 'research', Part[]>;
export type Screen = keyof typeof files;

/** What the player opens next, fetched early. The screen that needs a file still reports when it is missing. */
async function warmAfter(screen: Screen) {
  const step = path.indexOf(screen as Step);
  const next = screen === 'landing' || screen === 'entry' ? 'pre' : step < 0 ? undefined : path[step + 1];
  if (next) await Promise.all(files[next].map(item => item.load().catch(() => {})));
  if (screen === 'lessons' || screen === 'cases') await warmRoom();
}

/** Ready as soon as the screen can render without waiting. */
export function useScreen(screen: Screen) {
  const state = useParts(files[screen]);
  useEffect(() => state.ready ? whenIdle(() => void warmAfter(screen), 4000) : undefined, [screen, state.ready]);
  return state;
}

export function ScreenFailed({ retry }: { retry: () => void }) {
  return <div className="course-loading player-view" role="alert">
    <div className="player-loading-card">
      <span>เปิดหน้านี้ไม่ได้ ตรวจการเชื่อมต่อแล้วลองอีกครั้ง</span>
      <button type="button" className="primary-course" onClick={retry}><RotateCcw size={18} aria-hidden="true" /> ลองใหม่</button>
    </div>
  </div>;
}

/** For the pages that are a single screen. */
export function ScreenPage({ screen, wait, children }: { screen: Screen; wait: ReactNode; children: () => ReactNode }) {
  const { ready, failed, retry } = useScreen(screen);
  return <>{ready ? children() : failed ? <ScreenFailed retry={retry} /> : wait}</>;
}
