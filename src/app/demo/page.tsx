import Link from "next/link";
import { Compare } from "@/components/dashboard/compare";
import { responseRate } from "@/lib/analytics/compare";
import type { Post } from "@/lib/dashboard-data";

function sample(platform: Post["platform"], title:string, views:number, likes:number|null, comments:number):Post {
  return {platform,title,id:title,views,responseRate:responseRate(views,likes,comments),
    publishedAt:"2026-10-12",pillar:"Demo",accent:"teal",engagementRate:0};
}
export default function Demo(){
  return <main style={{maxWidth:980,margin:"5vh auto",padding:"0 16px",color:"var(--ink)"}}>
    <h1>PatsMemoir · Sample studio</h1>
    <p>Synthetic data only. Try the missing-likes example to see how reporting gaps affect the comparison.</p>
    <Compare youtube={[sample("youtube","Behind the drop",24000,912,48),sample("youtube","Campus tour",12350,520,23)]}
      tiktok={[sample("tiktok","Behind the drop",18000,1040,40),sample("tiktok","Campus tour",32000,795,45),sample("tiktok","Missing likes",980,null,5),sample("tiktok","New upload",0,0,0)]}/>
    <Link href="/">Open dashboard →</Link>
  </main>;
}
