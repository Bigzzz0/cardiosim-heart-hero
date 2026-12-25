import { useEffect, useState } from 'react';
import { HeartPulse } from 'lucide-react';
import { ASSETS, wardBackdropSet } from '../constants/assets';
import './opening.css';

const art = [
  ASSETS.ui.cardioSimLogoHd,
  ASSETS.ui.coverBackdrop,
  ASSETS.ui.coverPills,
  ASSETS.ui.coverFirstaid,
];

// The start button and saved rounds work before the decorative art finishes loading.
export function Opening() {
  const [count, setCount] = useState(0);
  const [visible, show] = useState(false);
  useEffect(() => {
    let stopped = false;
    const display = window.setTimeout(() => show(true), 240);
    const timeout = window.setTimeout(() => show(false), 4500);
    const images = art.map((url) => {
      const image = new Image();
      image.onload = image.onerror = () => setCount((n) => n + 1);
      image.src = url;
      return image;
    });
    // The next screen's backdrop waits until everything on the cover has arrived.
    void Promise.allSettled(images.map(image => image.decode())).then(() => {
      if (!stopped) new Image().srcset = wardBackdropSet;
    });
    return () => {
      stopped = true;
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
