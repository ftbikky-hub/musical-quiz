import {resumeStore} from "@/lib/theater-resume/store";
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
 try{
  const {db,userId}=await resumeStore(),{id}=await params;
  const result=await db.from("theater_log_photos").select("storage_path,log:theater_logs!inner(user_id)").eq("id",id).eq("log.user_id",userId).maybeSingle();
  if(result.error||!result.data)return new Response(null,{status:404});
  const file=await db.storage.from("theater-photos").download(result.data.storage_path);
  if(file.error||!file.data)return new Response(null,{status:404});
  const bytes=new Uint8Array(await file.data.slice(0,16).arrayBuffer());
  const ascii=(from:number,to:number)=>String.fromCharCode(...bytes.slice(from,to));
  const mime=bytes[0]===255&&bytes[1]===216&&bytes[2]===255?"image/jpeg":
    bytes[0]===137&&ascii(1,4)==="PNG"?"image/png":ascii(0,4)==="GIF8"?"image/gif":
    ascii(0,4)==="RIFF"&&ascii(8,12)==="WEBP"?"image/webp":
    ascii(4,8)==="ftyp"&&["avif","avis"].includes(ascii(8,12))?"image/avif":null;
  if(!mime)return new Response(null,{status:415});
  return new Response(file.data,{headers:{"Content-Type":mime,"Cache-Control":"private,no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; sandbox"}});
 }catch{return new Response(null,{status:401})}
}
