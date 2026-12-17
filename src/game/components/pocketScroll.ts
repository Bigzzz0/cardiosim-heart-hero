// Signed pixels/second; the middle of the board stays still while aiming.
export function pocketSpeed(y:number, height:number) {
  if (height<=0 || y<0 || y>height) return 0;
  const edge=Math.min(32,height/4);
  if(y<edge) return -360*(1-y/edge);
  if(y>height-edge) return 360*(1-(height-y)/edge);
  return 0;
}
