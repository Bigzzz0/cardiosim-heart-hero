import {useEffect,useState} from 'react';
import {HeartPulse} from 'lucide-react';
import {ASSETS} from '../constants/assets';
import './opening.css';

const art=[ASSETS.ui.cardioSimLogoHd,ASSETS.ui.coverBackdrop,ASSETS.ui.coverPills,ASSETS.ui.coverFirstaid,ASSETS.ui.loginBackdrop];
export function Opening(){
 const [count,setCount]=useState(0);
 const [visible,show]=useState(false);
 useEffect(()=>{
   let current=true;
   const display=setTimeout(()=>show(true),240);
   const timeout=setTimeout(()=>show(false),4500);
   for(const url of art){
     const img=new Image();img.src=url;
     img.decode().catch(()=>{}).finally(()=>{if(current)setCount(x=>x+1)});
   }
   return ()=>{current=false;clearTimeout(display);clearTimeout(timeout)};
 },[]);
 if(!visible||count>=art.length)return null;
 return <div className="opening-load" role="status"><HeartPulse size={44}/><b>กำลังจัดเตรียมห้องผู้ป่วย</b>
 <progress aria-label="เตรียมภาพประกอบ" max={art.length} value={count}/><button onClick={()=>show(false)}>ข้าม</button></div>;
}
