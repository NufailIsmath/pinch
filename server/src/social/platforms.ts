import { config } from "../config.js";
import { graph } from "./graph.js";

/** One post, in the same shape whichever network it came from. */
export type SocialPost = {
  id: string;
  platform: "instagram" | "facebook";
  text: string;
  imageUrl: string | null;
  permalink: string;
  postedAt: string; // ISO
};

type IgMedia = {
  id: string;
  caption?: string;
  media_type?: "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM";
  media_url?: string;
  thumbnail_url?: string;
  permalink: string;
  timestamp: string;
};

const IG_MEDIA_FIELDS = "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp";

const igPost = (m: IgMedia): SocialPost => ({
  id: `ig_${m.id}`,
  platform: "instagram",
  text: m.caption ?? "",
  // Video posts: the cover frame is what carries the promo text.
  imageUrl: (m.media_type === "VIDEO" ? m.thumbnail_url : m.media_url) ?? m.thumbnail_url ?? null,
  permalink: m.permalink,
  postedAt: m.timestamp,
});

export type IgProfile = { id: string; username: string; name: string | null; biography: string | null; website: string | null };

/**
 * Business Discovery: read a public Instagram business/creator account by
 * username, through Pinch's own professional account. No permission from the
 * store is needed, only that its account is public and professional.
 */
export async function instagramByUsername(username: string, limit = 12): Promise<{ profile: IgProfile; posts: SocialPost[] }> {
  const u = username.replace(/^@/, "");
  const fields = `business_discovery.username(${u}){id,username,name,biography,website,media.limit(${limit}){${IG_MEDIA_FIELDS}}}`;
  const res = await graph<{ business_discovery: IgProfile & { media?: { data: IgMedia[] } } }>(
    config.meta.igUserId,
    { fields },
    config.meta.igAccessToken,
  );
  const bd = res.business_discovery;
  return {
    profile: { id: bd.id, username: bd.username, name: bd.name ?? null, biography: bd.biography ?? null, website: bd.website ?? null },
    posts: (bd.media?.data ?? []).map(igPost),
  };
}

/** Media of an Instagram account that connected to Pinch (read with its Page token). */
export async function instagramOwnMedia(igUserId: string, token: string, limit = 12): Promise<SocialPost[]> {
  const res = await graph<{ data: IgMedia[] }>(`${igUserId}/media`, { fields: IG_MEDIA_FIELDS, limit }, token);
  return res.data.map(igPost);
}

type FbPost = { id: string; message?: string; created_time: string; permalink_url?: string; full_picture?: string };

/**
 * Posts of a Facebook Page. Works with the Page's own token (it connected to
 * Pinch), or with the app token for any public Page once the app has Page
 * Public Content Access.
 */
export async function facebookPagePosts(pageId: string, token: string, limit = 12): Promise<SocialPost[]> {
  const res = await graph<{ data: FbPost[] }>(
    `${pageId}/posts`,
    { fields: "id,message,created_time,permalink_url,full_picture", limit },
    token,
  );
  return res.data.map((p) => ({
    id: `fb_${p.id}`,
    platform: "facebook",
    text: p.message ?? "",
    imageUrl: p.full_picture ?? null,
    permalink: p.permalink_url ?? `https://www.facebook.com/${p.id}`,
    postedAt: p.created_time,
  }));
}

export type FbPage = {
  id: string;
  name: string;
  category?: string;
  username?: string;
  location?: { latitude?: number; longitude?: number; street?: string; city?: string; country?: string };
  hours?: Record<string, string>;
};

export async function facebookPage(pageId: string, token: string): Promise<FbPage> {
  return graph<FbPage>(pageId, { fields: "id,name,category,username,location,hours" }, token);
}

/** App access token (`app_id|app_secret`), used for PPCA reads of public Pages. */
export const appToken = () => `${config.meta.appId}|${config.meta.appSecret}`;
