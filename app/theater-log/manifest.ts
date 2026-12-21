import type {MetadataRoute} from "next";
export default function manifest():MetadataRoute.Manifest{return {name:"私の観劇履歴書",short_name:"観劇履歴書",start_url:"/theater-log",scope:"/theater-log",display:"standalone",background_color:"#f8f4eb",theme_color:"#142333",icons:[{src:"/theater-log/icon",sizes:"192x192",type:"image/png",purpose:"any"}]};}
