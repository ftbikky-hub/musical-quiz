import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  async headers() {
    return [{
      source: "/cast-alerts-sw.js",
      headers: [{key:"Cache-Control",value:"no-store, max-age=0"}, {key:"Service-Worker-Allowed",value:"/cast/"}],
    }];
  },
};
export default nextConfig;
