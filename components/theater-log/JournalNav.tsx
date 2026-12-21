"use client";
import Link from "next/link";
import {usePathname} from "next/navigation";
import s from "./resume.module.css";
export function JournalNav(){
 const path=usePathname();if(path==="/theater-log"||path==="/theater-log/stats")return null;
 return <nav className={s.tabs} aria-label="履歴書のメニュー">{[["home","ホーム"],["history","観劇記録"],["seats","座席マップ"],["archive","作品・俳優"],["stats","集計・年鑑"]].map(([tab,label])=><Link key={tab} href={"/theater-log?tab="+tab} style={{flex:1,textAlign:"center",padding:"16px 2px",fontSize:11,color:"#e3d5b4"}}>{label}</Link>)}</nav>;
}
