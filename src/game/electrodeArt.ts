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
