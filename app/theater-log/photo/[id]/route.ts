import {resumeStore} from "@/lib/theater-resume/store";
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
 try{
  const {db,userId}=await resumeStore(),{id}=await params;
  const result=await db.from("theater_log_photos").select("storage_path,log:theater_logs!inner(user_id)").eq("id",id).eq("log.user_id",userId).maybeSingle();
  if(result.error||!result.data)return new Response(null,{status:404});
  const file=await db.storage.from("theater-photos").download(result.data.storage_path);
  if(file.error||!file.data)return new Response(null,{status:404});
  if(!["image/jpeg","image/png","image/webp","image/gif","image/avif"].includes(file.data.type))return new Response(null,{status:415});
  return new Response(file.data,{headers:{"Content-Type":file.data.type||"image/jpeg","Cache-Control":"private,no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; sandbox"}});
 }catch{return new Response(null,{status:401})}
}
