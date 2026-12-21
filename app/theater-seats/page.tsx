import {notFound} from "next/navigation";
import {requireJournalMember} from "@/lib/journal-members";
import {TheatreShell} from "@/components/theatre/TheatreShell";
import {PageHeading} from "@/components/theatre/PageHeading";
import {SeatDirectory} from "@/components/theater-log/SeatDirectory";
import {TicketSeatPicker} from "@/components/theater-log/TicketSeatPicker";
import {seatLayouts} from "@/lib/theater-seats/layouts";
import sources from "@/lib/theater-seats/official-sources.json";
import {seatContext} from "@/lib/theater-seats/context";
import {tokyoDay} from "@/lib/weekly-cast/model";
export const dynamic="force-dynamic";
export const metadata={title:"劇場座席表 | THEATRE NOTES"};
export default async function Page({searchParams}:{searchParams:Promise<{plan?:string;log?:string;work?:string;theater?:string;date?:string}>}){
 const p=await searchParams,target=p.log?"log":p.plan?"plan":null,id=p.log||p.plan;
 let context=null;if(target&&id){await requireJournalMember("/theater-seats?"+target+"="+encodeURIComponent(id));context=await seatContext(target,id);if(!context)notFound();}
 return <TheatreShell section="seats"><main style={{maxWidth:1100,margin:"auto",padding:16,minWidth:0}}><PageHeading section="seats" title="劇場座席表">公式座席図から、次の一席を。</PageHeading>
 {context?<TicketSeatPicker context={context} layouts={seatLayouts} today={tokyoDay()}/>:<SeatDirectory layouts={seatLayouts} sources={sources} today={tokyoDay()} work={p.work} theater={p.theater} date={p.date}/>}
 </main></TheatreShell>;
}
