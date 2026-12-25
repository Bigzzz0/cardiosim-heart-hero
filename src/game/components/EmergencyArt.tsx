import React from 'react';
import { GameArt } from './GameArt';

/** Bell and exclamation marks from the supplied 03 Illustrator file, artboard 2.
 * Keep the original vector contours without the full-page backdrop/raster shadows.
 * The surrounding status already announces the warning. */
export function EmergencyArt() {
  return <span className="supplied-emergency-art" aria-hidden="true">
    <svg viewBox="-2 -2 166 98" fill="currentColor" focusable="false">
      <path d="M89.6 77.1C88.2 86.8 67.8 92 43.9 88.7C20 85.4 1.7 74.8 3 65.1C3.5 61.6 6.5 58.7 11.3 56.5C17.1 53.9 21.1 48.7 21.9 42.4C21.9 42.3 21.9 42.1 22 41.9C25 19.5 43.5 9 61.3 11.5C79 14 89.4 28.4 86.3 50.8C86.1 52.8 85.7 54.8 85.2 56.7C84 61.4 84.9 66.5 87.7 70.5C89.2 72.7 89.9 74.9 89.6 77.1Z" />
      <path fill="var(--bell-opening, #fff)" d="M79.4 79.7C78.5 86.2 62.2 89.1 43.1 86.2C24 83.3 9.4 75.7 10.4 69.2C11.3 62.7 27.6 59.9 46.7 62.8C65.8 65.7 80.4 73.3 79.4 79.7Z" />
      <path d="M48.6 81.1C48.6 86.5 43.9 90.9 38.1 90.9C32.3 90.9 27.7 86.5 27.7 81.1C27.7 75.7 32.3 71.3 38.1 71.3C43.9 71.3 48.6 75.7 48.6 81.1Z" />
      <path d="M39 77.9L39 77.9C37.2 77.4 36.1 75.4 36.7 73.6L41.8 56.6C42.4 54.7 44.3 53.7 46.2 54.2C48 54.8 49 56.8 48.5 58.6L43.3 75.6C42.8 77.4 40.8 78.5 39 77.9Z" />
      <path d="M63.6 1.4L63.6 1.4C65.1 1.8 66.1 3.3 65.7 4.8L65.1 7.7C64.7 9.2 63.2 10.1 61.7 9.8C60.2 9.5 59.3 7.9 59.6 6.5L60.3 3.5C60.6 2 62.1 1.1 63.6 1.4Z" />
      <path d="M127.4 72.3L152 27.5L161.4 34.2L127.4 72.3Z" />
      <path d="M112.4 61.6L118.3 9.6L132.1 12.5L112.4 61.6Z" />
      <path d="M127.3 83.1C126.6 86 123.8 87.8 120.9 87.2C118 86.5 116.2 83.7 116.8 80.8C117.5 78 120.3 76.1 123.2 76.8C126.1 77.4 127.9 80.3 127.3 83.1Z" />
      <path d="M116.1 71.4C116.1 74.3 113.7 76.7 110.8 76.7C107.9 76.7 105.5 74.3 105.5 71.4C105.5 68.4 107.9 66.1 110.8 66.1C113.7 66.1 116.1 68.4 116.1 71.4Z" />
    </svg>
  </span>;
}

/** The prescription slip pinned to the doctor's order. */
export function OrderTicketArt() {
  return <GameArt className="order-ticket-art">{({ pearl, blue, gold }) => <>
    <rect x="9" y="9" width="42" height="51" rx="7" fill={blue}/>
    <rect x="14" y="14" width="32" height="41" rx="4" fill={pearl} strokeWidth="2.6"/>
    <rect x="20" y="4" width="20" height="13" rx="5" fill={gold}/>
    <path d="M22 43V25h7a5 5 0 0 1 0 10h-7m6 0 11 13m0-8-9 8" stroke="#cf3a50" strokeWidth="3.6"/>
  </>}</GameArt>;
}
