import { reducedMotion } from './preferences';

const active = new Map<Element,Animation>();
export function playOnce(node:Element|null,frames:Keyframe[],duration:number){
  if (!node || !node.isConnected || document.hidden || reducedMotion()) return;
  active.get(node)?.cancel();
  const motion=node.animate(frames,{duration,easing:'cubic-bezier(.2,.76,.27,1)'});
  active.set(node,motion);
  motion.onfinish=motion.oncancel=()=>{ if(active.get(node)===motion) active.delete(node) };
  return motion;
}
const backgroundClips = new Set<HTMLVideoElement>();
function sync(){
 for (const node of document.querySelectorAll<HTMLVideoElement>('.lesson-art video')) {
   if (document.hidden && !node.paused) { backgroundClips.add(node); node.pause(); }
   if (!document.hidden && backgroundClips.has(node)) void node.play().catch(()=>{});
 }
 if (!document.hidden) backgroundClips.clear();
 document.documentElement.classList.toggle('playback-hidden',document.hidden);
 for(const a of active.values()) document.hidden?a.pause():a.play();
}
function press(event:MouseEvent){
 const button=event.target instanceof Element?event.target.closest('button'):null;
 if(!button || button.disabled || button.closest('[data-tool-id],.ecg-mobile-lead,.hotspot-control') || !button.closest('.course-shell,.illustrated-entry,.app-shell'))return;
 playOnce(button,[{scale:'.975'},{scale:'1.025',offset:.55},{scale:'1'}],175);
}
document.addEventListener('visibilitychange',sync);
document.addEventListener('click',press,true);
sync();
if(import.meta.hot) import.meta.hot.dispose(()=>{
 document.removeEventListener('visibilitychange',sync);
 document.removeEventListener('click',press,true);
 for(const motion of active.values())motion.cancel();
});
