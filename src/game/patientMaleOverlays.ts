import type Phaser from 'phaser';

export const MALE_HAIR_BOX = { dx: -74, dy: -108, width: 156, height: 132 } as const;
export const MALE_FACIAL_BOX = { dx: -20, dy: -56, width: 94, height: 92 } as const;

export const MALE_HAIR_SVG_BODY = `
  <defs>
    <linearGradient id="maleHairBase" x1="-30" y1="-108" x2="40" y2="10" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#c3ccd6"/>
      <stop offset="50%" stop-color="#e3e9f0"/>
      <stop offset="100%" stop-color="#98a4b2"/>
    </linearGradient>
    <linearGradient id="maleHairShade" x1="-70" y1="-80" x2="-15" y2="10" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#7c8897"/>
      <stop offset="100%" stop-color="#abb6c3"/>
    </linearGradient>
  </defs>
  <path d="M-49,16 C-62,6 -71,-14 -70,-41 C-69,-76 -42,-104 4,-105 C42,-106 67,-86 73,-58 C75,-46 73,-36 69,-31 C65,-41 58,-51 49,-57 C36,-65 18,-68 2,-64 C-9,-61 -17,-51 -24,-37 C-30,-25 -34,-12 -39,-4 C-42,2 -45,10 -49,16 Z" fill="url(#maleHairBase)" stroke="#3c4b52" stroke-width="2.2" stroke-linejoin="round"/>
  <path d="M-47,-20 C-39,-24 -31,-14 -34,-2 C-36,7 -43,10 -49,5 Z" fill="#a8b4c2" stroke="#3c4b52" stroke-width="1.6" stroke-linejoin="round"/>
  <path d="M-67,-39 C-65,-69 -43,-94 -5,-98 C-26,-84 -42,-58 -48,-28 C-52,-12 -52,2 -48,12 C-58,3 -67,-14 -67,-39 Z" fill="url(#maleHairShade)" opacity="0.68"/>
  <path d="M-26,-88 C-4,-91 25,-86 46,-72 C57,-65 64,-54 67,-41" fill="none" stroke="#64707d" stroke-width="1.8" stroke-linecap="round"/>
  <path d="M-12,-76 C6,-78 26,-73 41,-62 M4,-64 C16,-60 28,-52 36,-42 M26,-62 C38,-56 48,-48 54,-38" fill="none" stroke="#535f6b" stroke-width="1.5" stroke-linecap="round"/>
  <path d="M-44,-48 C-34,-62 -20,-75 -2,-83" fill="none" stroke="#6e7a87" stroke-width="1.4" stroke-linecap="round"/>
`;

export const MALE_FACIAL_SVG_BODY = `
  <path d="M-10,-33 C-1,-39 14,-40 25,-36 C16,-33 3,-32 -9,-29 Z" fill="#5e6974" opacity="0.92"/>
  <path d="M40,-40 C48,-44 58,-44 65,-39 C58,-37 49,-37 41,-36 Z" fill="#5e6974" opacity="0.92"/>
  <path d="M18,-1 C14,5 13,10 15,15" fill="none" stroke="#a87c68" stroke-width="1.3" stroke-linecap="round" opacity="0.6"/>
  <path d="M27,26 C34,30 43,30 49,26" fill="none" stroke="#a87c68" stroke-width="1.2" stroke-linecap="round" opacity="0.5"/>
  <path d="M24,10 C31,5 40,5 47,6 C53,6 57,9 58,12 C52,13 46,12 41,10 C35,12 29,12 24,10 Z" fill="#8f9aa7" stroke="#5b6672" stroke-width="0.9" stroke-linejoin="round"/>
  <path d="M27,9 L30,7 M33,9 L35,6 M39,8 L41,6 M45,8 L46,6 M51,9 L51,7" stroke="#dce2e8" stroke-width="1" stroke-linecap="round"/>
`;

/**
 * Draws Case 2 senior male short hair & facial features synchronously into Phaser
 * canvas textures without adding unreviewed binary files under public/.
 */
export function registerMalePatientTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists('pb-male-hair')) {
    const hairTex = scene.textures.createCanvas('pb-male-hair', 312, 264);
    if (hairTex) {
      const ctx = hairTex.getContext();
      ctx.save();
      ctx.scale(2, 2);
      ctx.translate(74, 108);

      const grad = ctx.createLinearGradient(-30, -108, 40, 10);
      grad.addColorStop(0, '#c3ccd6');
      grad.addColorStop(0.5, '#e3e9f0');
      grad.addColorStop(1, '#98a4b2');

      ctx.beginPath();
      ctx.moveTo(-49, 16);
      ctx.bezierCurveTo(-62, 6, -71, -14, -70, -41);
      ctx.bezierCurveTo(-69, -76, -42, -104, 4, -105);
      ctx.bezierCurveTo(42, -106, 67, -86, 73, -58);
      ctx.bezierCurveTo(75, -46, 73, -36, 69, -31);
      ctx.bezierCurveTo(65, -41, 58, -51, 49, -57);
      ctx.bezierCurveTo(36, -65, 18, -68, 2, -64);
      ctx.bezierCurveTo(-9, -61, -17, -51, -24, -37);
      ctx.bezierCurveTo(-30, -25, -34, -12, -39, -4);
      ctx.bezierCurveTo(-42, 2, -45, 10, -49, 16);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = '#3c4b52';
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Sideburn beside ear
      ctx.beginPath();
      ctx.moveTo(-47, -20);
      ctx.bezierCurveTo(-39, -24, -31, -14, -34, -2);
      ctx.bezierCurveTo(-36, 7, -43, 10, -49, 5);
      ctx.closePath();
      ctx.fillStyle = '#a8b4c2';
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = '#3c4b52';
      ctx.stroke();

      // Crown shadow
      const shade = ctx.createLinearGradient(-70, -80, -15, 10);
      shade.addColorStop(0, 'rgba(124, 136, 151, 0.68)');
      shade.addColorStop(1, 'rgba(171, 182, 195, 0.68)');
      ctx.beginPath();
      ctx.moveTo(-67, -39);
      ctx.bezierCurveTo(-65, -69, -43, -94, -5, -98);
      ctx.bezierCurveTo(-26, -84, -42, -58, -48, -28);
      ctx.bezierCurveTo(-52, -12, -52, 2, -48, 12);
      ctx.bezierCurveTo(-58, 3, -67, -14, -67, -39);
      ctx.closePath();
      ctx.fillStyle = shade;
      ctx.fill();

      // Strand ink lines
      ctx.strokeStyle = '#5a6673';
      ctx.lineCap = 'round';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(-26, -88);
      ctx.bezierCurveTo(-4, -91, 25, -86, 46, -72);
      ctx.bezierCurveTo(57, -65, 64, -54, 67, -41);
      ctx.moveTo(-12, -76);
      ctx.bezierCurveTo(6, -78, 26, -73, 41, -62);
      ctx.moveTo(4, -64);
      ctx.bezierCurveTo(16, -60, 28, -52, 36, -42);
      ctx.moveTo(26, -62);
      ctx.bezierCurveTo(38, -56, 48, -48, 54, -38);
      ctx.stroke();

      ctx.restore();
      hairTex.refresh();
    }
  }

  if (!scene.textures.exists('pb-male-facial')) {
    const faceTex = scene.textures.createCanvas('pb-male-facial', 188, 184);
    if (faceTex) {
      const ctx = faceTex.getContext();
      ctx.save();
      ctx.scale(2, 2);
      ctx.translate(20, 56);

      // Male brows
      ctx.fillStyle = 'rgba(94, 105, 116, 0.92)';
      ctx.beginPath();
      ctx.moveTo(-10, -33);
      ctx.bezierCurveTo(-1, -39, 14, -40, 25, -36);
      ctx.bezierCurveTo(16, -33, 3, -32, -9, -29);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(40, -40);
      ctx.bezierCurveTo(48, -44, 58, -44, 65, -39);
      ctx.bezierCurveTo(58, -37, 49, -37, 41, -36);
      ctx.closePath();
      ctx.fill();

      // Nasolabial / chin lines
      ctx.strokeStyle = 'rgba(168, 124, 104, 0.58)';
      ctx.lineWidth = 1.3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(18, -1);
      ctx.bezierCurveTo(14, 5, 13, 10, 15, 15);
      ctx.moveTo(27, 26);
      ctx.bezierCurveTo(34, 30, 43, 30, 49, 26);
      ctx.stroke();

      // Senior mustache
      ctx.beginPath();
      ctx.moveTo(24, 10);
      ctx.bezierCurveTo(31, 5, 40, 5, 47, 6);
      ctx.bezierCurveTo(53, 6, 57, 9, 58, 12);
      ctx.bezierCurveTo(52, 13, 46, 12, 41, 10);
      ctx.bezierCurveTo(35, 12, 29, 12, 24, 10);
      ctx.closePath();
      ctx.fillStyle = '#8f9aa7';
      ctx.fill();
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = '#5b6672';
      ctx.stroke();

      ctx.strokeStyle = '#dce2e8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(27, 9); ctx.lineTo(30, 7);
      ctx.moveTo(33, 9); ctx.lineTo(35, 6);
      ctx.moveTo(39, 8); ctx.lineTo(41, 6);
      ctx.moveTo(45, 8); ctx.lineTo(46, 6);
      ctx.moveTo(51, 9); ctx.lineTo(51, 7);
      ctx.stroke();

      ctx.restore();
      faceTex.refresh();
    }
  }
}
