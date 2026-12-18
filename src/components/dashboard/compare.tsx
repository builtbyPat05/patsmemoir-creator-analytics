"use client";

import { useState } from "react";
import type { Post } from "@/lib/dashboard-data";
import { gap } from "@/lib/analytics/compare";
import styles from "./compare.module.css";

export function Compare({youtube,tiktok}: {youtube: Post[]; tiktok: Post[]}) {
  const [yt,setYt] = useState("");
  const [tt,setTt] = useState("");
  const selected = [youtube.find(p=>p.id===yt) ?? youtube[0],tiktok.find(p=>p.id===tt) ?? tiktok[0]];
  const max = Math.max(1,...selected.map(p=>p && !p.missingViews ? p.views : 0));
  return <section className={styles.box} aria-label="Video comparison">
    <p className={styles.tag}>Post comparison · Lifetime</p>
    <h2>How did the same video travel?</h2>
    <p>Pick a post from each channel. Match the clips yourself and check their publish dates.</p>
    <div className={styles.grid}>{[youtube,tiktok].map((posts,i)=>{
      const post=selected[i];
      const label=i===0?"YouTube":"TikTok";
      return <div key={label}>
        <label>{label}
          <select disabled={!post} value={post?.id ?? ""} onChange={e=>(i===0?setYt:setTt)(e.target.value)}>
            {!post && <option value="">No posts available</option>}
            {posts.map(p=><option key={p.id} value={p.id}>{p.title} · {p.publishedAt}</option>)}
          </select>
        </label>
        {post && <><p>Published {post.publishedAt} {post.url && <a href={post.url} target="_blank" rel="noopener noreferrer">Open video ↗</a>}</p>
        <strong>{post.missingViews?"Unavailable":post.views.toLocaleString("en-US")}</strong> views
        <div className={styles.track}><div style={{width:(post.missingViews?0:post.views/max*100)+"%"}}/></div>
        <b>{post.responseRate==null?"Unavailable":post.responseRate.toFixed(2)+"%"}</b> likes + comments per view</>}
      </div>;
    })}</div>
    <p role="status"><b>{gap(selected[0]?.responseRate??null,selected[1]?.responseRate??null)}</b> · Response rate</p>
    <p>Shares are excluded for consistency. Platforms count views differently. Missing counts or zero views leave the rate unavailable.</p>
  </section>;
}
