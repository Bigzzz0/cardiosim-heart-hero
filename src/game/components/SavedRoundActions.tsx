import { useId, useRef, useState } from 'react';
import { BookmarkCheck, ChevronRight, RotateCcw } from 'lucide-react';
import './saved-round-actions.css';

type SavedRoundActionsProps = {
  title: string;
  onResume: () => void;
  onRestart: () => boolean;
};

export function SavedRoundActions({ title, onResume, onRestart }: SavedRoundActionsProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const saveDescriptionId = useId();
  const confirmTitleId = useId();
  const confirmDescriptionId = useId();
  const [restartFailed, setRestartFailed] = useState(false);

  function confirmRestart() {
    if (!dialog.current || dialog.current.open) return;
    setRestartFailed(false);
    dialog.current.showModal();
    cancel.current?.focus();
  }

  return <div className="saved-round-actions">
    <div className="saved-round-marker" id={saveDescriptionId}>
      <BookmarkCheck size={19} aria-hidden="true"/>
      <span><small>มีจุดบันทึกของเคสนี้</small><strong>{title}</strong></span>
    </div>
    <div className="saved-round-buttons">
      <button type="button" className="saved-round-resume" onClick={onResume} aria-describedby={saveDescriptionId}>
        เล่นต่อจากจุดบันทึก <ChevronRight size={17} aria-hidden="true"/>
      </button>
      <button type="button" className="saved-round-restart" ref={trigger} onClick={confirmRestart} aria-haspopup="dialog">
        เริ่มใหม่
      </button>
    </div>
    <dialog ref={dialog} className="saved-round-dialog" aria-labelledby={confirmTitleId} aria-describedby={confirmDescriptionId}
      onKeyDown={event => event.stopPropagation()} onClose={() => trigger.current?.focus()}>
      <div className="saved-round-dialog-copy">
        <span className="saved-round-reset-icon"><RotateCcw size={20} aria-hidden="true"/></span>
        <div>
          <h2 id={confirmTitleId}>เริ่มเคสนี้ใหม่ไหม?</h2>
          <p id={confirmDescriptionId}>จุดบันทึกเดิมของเคสนี้จะถูกลบ และจะกลับมาเล่นจากจุดนั้นไม่ได้</p>
        </div>
      </div>
      {restartFailed && <p className="saved-round-error" role="alert">ลบจุดบันทึกไม่ได้ จุดเดิมยังอยู่ ลองอีกครั้งหรือกดยกเลิกเพื่อกลับไปเล่นต่อ</p>}
      <div className="saved-round-dialog-actions">
        <button type="button" ref={cancel} className="saved-round-cancel" onClick={() => dialog.current?.close()}>ยกเลิก</button>
        <button type="button" className="saved-round-confirm" onClick={() => setRestartFailed(!onRestart())}>ยืนยันเริ่มใหม่</button>
      </div>
    </dialog>
  </div>;
}
