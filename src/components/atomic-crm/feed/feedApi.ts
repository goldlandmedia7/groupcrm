import { getSupabaseClient } from "../providers/supabase/supabase";
import type { FeedPost } from "../types";

/** Likes or unlikes a post for the signed-in person (one like each). */
export const toggleFeedLike = async (
  postId: FeedPost["id"],
): Promise<{ liked: boolean; likes_count: number }> => {
  const { data, error } = await getSupabaseClient().rpc(
    "crm_feed_toggle_like",
    { _post_id: Number(postId) },
  );
  if (error) throw new Error(error.message);
  return data as { liked: boolean; likes_count: number };
};

/** Adds a comment signed by the signed-in person. */
export const addFeedComment = async (
  postId: FeedPost["id"],
  text: string,
): Promise<void> => {
  const { error } = await getSupabaseClient().rpc("crm_feed_add_comment", {
    _post_id: Number(postId),
    _text: text,
  });
  if (error) throw new Error(error.message);
};

/** Ids of the posts the signed-in person has liked. */
export const listMyFeedLikes = async (userId: string): Promise<string[]> => {
  const { data, error } = await getSupabaseClient()
    .from("feed_post_likes")
    .select("post_id")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => String(row.post_id));
};
