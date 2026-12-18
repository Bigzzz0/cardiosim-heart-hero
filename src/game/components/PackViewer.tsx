import React,{useId,useRef,useState} from 'react';
import {Expand,Minus,Plus,X} from 'lucide-react';
import './pack-viewer.css';

export function PackViewer({photo}:{photo:string}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const pane=useRef<HTMLDivElement>(null);
  const enlarge=useRef<HTMLButtonElement>(null);
  const [scale,setScale]=useState(1);
  const [aspect,setAspect]=useState(1);
  const title=useId();
  const zoom=(value:number, control:HTMLButtonElement)=>{
    const box=pane.current;
    if(!box || value===scale) return;
    const x=(box.scrollLeft+box.clientWidth/2)/box.scrollWidth;
    const y=(box.scrollTop+box.clientHeight/2)/box.scrollHeight;
    // A natively disabled focused control drops focus to <body>, outside the
    // modal's keyboard boundary. Hand off before the button is disabled.
    if(document.activeElement===control){
      if(value===3) box.focus({preventScroll:true});
      else if(value===1) enlarge.current?.focus({preventScroll:true});
    }
    setScale(value);
    requestAnimationFrame(()=>{
      if(!dialog.current?.open) return;
      box.scrollLeft=x*box.scrollWidth-box.clientWidth/2;
      box.scrollTop=y*box.scrollHeight-box.clientHeight/2;
    });
  };
  return <>
    <button type="button" className="pack-expand" aria-haspopup="dialog" onClick={()=>{
      dialog.current?.showModal();
      pane.current?.focus();
    }}><Expand size={16} aria-hidden="true"/> ดูภาพเต็มจอ</button>
    <dialog ref={dialog} className="pack-viewer" aria-labelledby={title} onClose={()=>setScale(1)}
      onKeyDown={event=>event.stopPropagation()}>
      <header>
        <b id={title}>ภาพบรรจุภัณฑ์ · {photo}</b>
        <button type="button" aria-label="ย่อภาพ" disabled={scale===1} onClick={event=>zoom(scale-1,event.currentTarget)}><Minus/></button>
        <span role="status">{scale}×</span>
        <button ref={enlarge} type="button" aria-label="ขยายภาพ" disabled={scale===3} onClick={event=>zoom(scale+1,event.currentTarget)}><Plus/></button>
        <button type="button" aria-label="ปิดภาพเต็มจอ" onClick={()=>dialog.current?.close()}><X/></button>
      </header>
      <div ref={pane} className="pack-pane" tabIndex={0} role="region" aria-label="เลื่อนภาพด้วยลูกศรหรือปัดหน้าจอ">
        <img src={'/assets/bedside-media/'+photo+'.jpg'} alt={'ภาพบรรจุภัณฑ์ '+photo} draggable="false"
          onLoad={({currentTarget: image})=>setAspect(image.naturalWidth / image.naturalHeight)}
          style={{width:`min(${100 * scale}cqw, ${100 * scale * aspect}cqh)`}}/>
      </div>
      {scale>1 && <small className="pack-pan-tip">เลื่อนดูฉลากด้วยปุ่มลูกศรหรือปัดบนภาพ</small>}
    </dialog>
  </>;
}
