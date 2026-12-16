import React from 'react';
import { StartButtonSvg } from './StartButtonSvg';

interface Props extends React.ButtonHTMLAttributes<HTMLButtonElement> { artwork?: 'start' | 'case'; }

/** Accessible HTML button using crisp vector SVG (start) or illustrated frame (case). */
export const IllustratedButton: React.FC<Props> = ({ artwork = 'case', className = '', children, ...props }) => (
  <button {...props} className={`illustrated-button illustrated-button--${artwork} ${className}`}>
    {artwork === 'start' && <StartButtonSvg />}
    <span className={artwork === 'start' ? 'sr-only' : ''}>{children}</span>
  </button>
);
