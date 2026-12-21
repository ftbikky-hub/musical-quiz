import {JournalNav} from "@/components/theater-log/JournalNav";
import Link from "next/link";
import type {Metadata} from "next";
import {requireJournalMember} from "@/lib/journal-members";
export const metadata:Metadata={title:"私の観劇履歴書 | THEATRE NOTES",manifest:"/theater-log/manifest.webmanifest",appleWebApp:{capable:true,title:"観劇履歴書",statusBarStyle:"default"}};
export default async function SectionLayout({children}:{children:React.ReactNode}){
 await requireJournalMember();
 return <div style={{background:"#f8f4eb",color:"#17212b",minHeight:"100vh"}}><header style={{background:"#142333",color:"#dfc386",padding:"14px 18px",display:"flex",justifyContent:"space-between",alignItems:"center"}}><Link href="/theater-log" style={{fontFamily:"serif",fontSize:14,letterSpacing:2}}>THEATRE NOTES</Link><Link href="/" style={{fontSize:11}}>書斎へ ↗</Link></header><div style={{paddingBottom:85}}>{children}</div><JournalNav/></div>;
}
