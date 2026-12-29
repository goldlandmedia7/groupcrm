import { ATTACHMENTS_BUCKET } from "../providers/commons/attachments";
import { getSupabaseClient } from "../providers/supabase/supabase";
import type { Message } from "../types";

export type MessageAttachment = Message["attachments"][number];

/** Private: the database lets only the chat's members open its files. */
const CHAT_BUCKET = "chat-files";

const bucketOf = (attachment: MessageAttachment) =>
  // Messages sent before chat files became private stay where they are.
  getSupabaseClient().storage.from(
    attachment.file_bucket === CHAT_BUCKET ? CHAT_BUCKET : ATTACHMENTS_BUCKET,
  );

export async function uploadChatFile(
  file: File,
  tenantId: number,
  conversationId: number,
) {
  const extension = file.name.includes(".")
    ? `.${file.name.split(".").pop()}`
    : "";
  const path = `${tenantId}/${conversationId}/${crypto.randomUUID()}${extension}`;
  const { error } = await getSupabaseClient()
    .storage.from(CHAT_BUCKET)
    .upload(path, file);
  if (error) throw new Error(`${file.name} could not be uploaded.`);
  return {
    file_name: file.name,
    file_type: file.type,
    file_size: `${Math.max(0.1, file.size / 1024 / 1024).toFixed(1)} MB`,
    file_path: path,
    file_bucket: CHAT_BUCKET,
  };
}

/** A link to a chat file that stops working after `seconds`. */
export async function signChatFile(
  attachment: MessageAttachment,
  seconds: number,
): Promise<string> {
  const { data, error } = await bucketOf(attachment).createSignedUrl(
    attachment.file_path ?? "",
    seconds,
  );
  if (error) throw new Error(`${attachment.file_name} could not be opened.`);
  return data.signedUrl;
}

/**
 * Removes a deleted message's files. The database keeps a file that another
 * message still uses, and only its sender can remove it.
 */
export async function removeChatFiles(
  attachments: MessageAttachment[],
): Promise<void> {
  const paths = attachments
    .filter((attachment) => attachment.file_bucket === CHAT_BUCKET)
    .map((attachment) => attachment.file_path)
    .filter((path): path is string => Boolean(path));
  if (paths.length === 0) return;
  const { error } = await getSupabaseClient()
    .storage.from(CHAT_BUCKET)
    .remove(paths);
  if (error) throw new Error("The message is deleted, but its file is not.");
}

/** Message data comes from other people: only web addresses may be opened. */
export const isWebAddress = (url: string | undefined): url is string =>
  Boolean(url) && /^https?:\/\//i.test(url as string);
