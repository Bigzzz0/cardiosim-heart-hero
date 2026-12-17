import { useEffect, useState } from 'react';
import { HeartPulse } from 'lucide-react';
import { ASSETS } from '../constants/assets';
import './opening.css';

const art = [
  ASSETS.ui.cardioSimLogoHd,
  ASSETS.ui.coverBackdrop,
  ASSETS.ui.coverPills,
  ASSETS.ui.coverFirstaid,
  ASSETS.ui.loginBackdrop,
];

// The start button and saved rounds work before the decorative art finishes loading.
export function Opening() {
  const [count, setCount] = useState(0);
  const [visible, show] = useState(false);
  useEffect(() => {
    const display = window.setTimeout(() => show(true), 240);
    const timeout = window.setTimeout(() => show(false), 4500);
    const images = art.map((url) => {
      const image = new Image();
      image.onload = image.onerror = () => setCount((n) => n + 1);
      image.src = url;
      return image;
    });
    return () => {
      window.clearTimeout(display);
      window.clearTimeout(timeout);
      for (const image of images) image.onload = image.onerror = null;
    };
  }, []);

  if (!visible || count >= art.length) return null;
  return (
    <div className="opening-load" role="status">
      <HeartPulse size={23} aria-hidden />
      <b>กำลังเตรียมภาพ · เริ่มได้เลย</b>
      <progress aria-label="เตรียมภาพประกอบ" max={art.length} value={count} />
    </div>
  );
}
