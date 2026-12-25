// One drawing for Phaser textures, touch controls and the floating lead.
const discs = new Map<string, string>();
export function electrodeArt(color: string) {
  const cached = discs.get(color);
  if (cached) return cached;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="135" viewBox="0 0 80 90">
    <defs>
      <linearGradient id="contact" x2=".9" y2=".45"><stop stop-color="#688ba9"/><stop offset=".36" stop-color="#f9ffff"/><stop offset=".59" stop-color="#b4cedf"/><stop offset=".82" stop-color="#6386a8"/><stop offset="1" stop-color="#f4ffff"/></linearGradient>
      <linearGradient id="rim" x2=".4" y2="1"><stop stop-color="white"/><stop offset=".65" stop-color="#e1f3ff"/><stop offset="1" stop-color="#94bad9"/></linearGradient>
      <linearGradient id="shine" x2=".25" y2="1"><stop stop-color="white" stop-opacity=".7"/><stop offset=".5" stop-color="white" stop-opacity="0"/><stop offset="1" stop-color="#0a2244" stop-opacity=".32"/></linearGradient>
    </defs>
    <g stroke="#214561" stroke-width="4" stroke-linecap="round">
      <ellipse cx="40" cy="42" rx="34" ry="33" fill="#7199bd"/>
      <circle cx="40" cy="37" r="34" fill="url(#rim)"/>
      <circle cx="40" cy="37" r="26" fill="#fff" stroke="#86adc7" stroke-dasharray="3 6" stroke-width="3"/>
      <path d="M40 46Q39 69 52 84" fill="none" stroke-width="14"/>
      <path d="M40 46Q39 69 52 84" fill="none" stroke="${color}" stroke-width="8"/>
      <path d="M38 62Q39 71 47 81" stroke="#fff" stroke-opacity=".58" stroke-width="2.6" fill="none"/>
      <rect x="30" y="36" width="20" height="27" rx="6" fill="${color}"/>
      <rect x="31" y="54" width="18" height="9" rx="3" fill="url(#contact)" stroke-width="2.5"/>
      <circle cx="40" cy="39" r="18" fill="#365e82"/>
      <circle cx="40" cy="36" r="18" fill="${color}"/>
      <circle cx="40" cy="36" r="16" fill="url(#shine)" stroke="none"/>
      <circle cx="40" cy="36" r="8" fill="url(#contact)" stroke-width="3"/>
      <path d="M28 32Q30 26 36 25" stroke="white" fill="none"/>
    </g>
  </svg>`;
  const uri = 'data:image/svg+xml;base64,' + btoa(svg);
  discs.set(color, uri);
  return uri;
}

/**
 * An electrode on the chest is drawn as a share of the chest picture, so it shrinks with the screen.
 * V2 and V3 lie closest, .0507 of the width apart: at this size a gap stays between them on every screen.
 */
export const chestDisc = .046;
/** The placed drawing is a square around the middle of the disc. The plug reaches its edge. */
const placedView = 100, placedDisc = 72;
export const placedArtSize = chestDisc * placedView / placedDisc;
/** How far from the middle the plug hands over to its wire, as a share of the chest width. */
export const plugReach = placedArtSize / 2;
/** Widths of a wire on the chest, as shares of its width: the dark edge and the colour inside it. */
export const chestWire = { edge: .013, core: .0075 };

/** Turn the plug so that its end lies on the wire. The path starts in the middle of the electrode. */
export function plugAngle(path: readonly { x: number; y: number }[], reach: number) {
  const [from] = path;
  const end = path.find(point => Math.hypot(point.x - from.x, point.y - from.y) >= reach) ?? path[path.length - 1];
  return Math.atan2(end.y - from.y, end.x - from.x);
}

// Everything but the plug is round, so the whole drawing can be turned towards its wire. At rest the plug points right.
const placedDiscs = new Map<string, string>();
export function placedElectrodeArt(color: string, plug = true) {
  const key = color + plug, cached = placedDiscs.get(key);
  if (cached) return cached;
  // The plug tapers to exactly the width of the wire and has no end line, so the two read as one piece.
  const taper = (root: number, wire: number, fill: string) => {
    const tip = wire / placedArtSize * placedView / 2;
    return `<path d="M50 ${50 - root}H76Q88 ${50 - root} 100 ${50 - tip}V${50 + tip}Q88 ${50 + root} 76 ${50 + root}H50z" fill="${fill}"/>`;
  };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 ${placedView} ${placedView}">
    <defs><radialGradient id="pad"><stop offset=".6" stop-color="#fff"/><stop offset="1" stop-color="#cfe4f3"/></radialGradient>
      <radialGradient id="knob"><stop offset=".55" stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-color="#0a2244" stop-opacity=".22"/></radialGradient></defs>
    <circle cx="50" cy="50" r="33.5" fill="url(#pad)" stroke="#214561" stroke-width="5"/>
    <circle cx="50" cy="50" r="26" fill="none" stroke="#86adc7" stroke-width="2.5" stroke-dasharray="3 5.17"/>
    ${plug ? taper(14, chestWire.edge, '#214561') + taper(9, chestWire.core, color) + '<path d="M72 46h8" stroke="#fff" stroke-opacity=".6" stroke-width="2.6" stroke-linecap="round"/>' : ''}
    <circle cx="50" cy="50" r="18.5" fill="${color}" stroke="#214561" stroke-width="4"/>
    <circle cx="50" cy="50" r="16.5" fill="url(#knob)"/>
    <circle cx="50" cy="50" r="7.5" fill="#e6f1f8" stroke="#214561" stroke-width="3"/>
  </svg>`;
  const uri = 'data:image/svg+xml;base64,' + btoa(svg);
  placedDiscs.set(key, uri);
  return uri;
}

// A lead is plugged in, not necessarily correct. Never encode the answer in the port.
const sockets = new Map<string, string>();
export function leadSocketArt(color = '#587d96') {
  const cached = sockets.get(color);
  if (cached) return cached;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="72" viewBox="0 0 30 18">
    <defs>
      <linearGradient id="plate" x2="0" y2="1"><stop stop-color="#fff"/><stop offset=".55" stop-color="#c4e5f8"/><stop offset="1" stop-color="#79a6c9"/></linearGradient>
      <linearGradient id="pin"><stop stop-color="#8da8c5"/><stop offset=".4" stop-color="#fff"/><stop offset="1" stop-color="#7792a6"/></linearGradient>
    </defs>
    <g stroke="#193f60" stroke-width="1.4">
      <rect x="1" y="6" width="28" height="11" rx="5" fill="#487299"/>
      <rect x="1" y="4" width="28" height="11" rx="5" fill="url(#plate)"/>
      <rect x="9" y="3" width="12" height="10" rx="4" fill="#133757"/>
      <path d="M11 1h8v7h-8z" fill="url(#pin)"/>
      <rect x="9.5" y="5" width="11" height="6" rx="2" fill="${color}"/>
    </g>
    <path d="M12 6.6h5" stroke="white" stroke-opacity=".76" stroke-linecap="round"/>
    <circle cx="5.4" cy="9.5" r="1.3" fill="#365e82"/><circle cx="24.6" cy="9.5" r="1.3" fill="#365e82"/>
  </svg>`;
  const uri = 'data:image/svg+xml;base64,' + btoa(svg);
  sockets.set(color, uri);
  return uri;
}
