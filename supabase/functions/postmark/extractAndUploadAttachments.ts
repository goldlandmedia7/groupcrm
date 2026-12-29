import { decode } from "base64-arraybuffer";
import { supabaseAdmin } from "../_shared/supabaseAdmin.ts";

export type Attachment = {
  title: string;
  type: string;
  path: string;
  src: string;
  bucket: string;
};

/** Private: a file opens only for people who can read a note that uses it. */
const NOTE_FILES_BUCKET = "note-files";

/**
 * Extracts the attachments from the email and upload them to Supabase Storage.
 *
 * Example:
 *   "Attachments": [
 *      {
 *          "Name": "test.txt",
 *          "Content": "VGhpcyBpcyBhdHRhY2htZW50IGNvbnRlbnRzLCBiYXNlLTY0IGVuY29kZWQu",
 *          "ContentType": "text/plain",
 *          "ContentLength": 45
 *      }
 *   ]
 *
 * Return Value:
 * [{
 *    title: "test.txt",
 *    type: "text/plain",
 *    "path": "inbound/6f0c1c0e-6f3a-4a53-9b1e-0f6f6f1f2a11.txt",
 *    "src": "inbound/6f0c1c0e-6f3a-4a53-9b1e-0f6f6f1f2a11.txt",
 *    "bucket": "note-files",
 * }]
 *
 */
export const extractAndUploadAttachments = async (
  Attachments: {
    Name: string;
    Content: string;
    ContentType: string;
    ContentLength: number;
  }[],
): Promise<Attachment[]> => {
  return (
    await Promise.all(
      (Attachments || []).map(async (attachment) => {
        const { Name, Content, ContentType } = attachment;
        if (!Name || !Content || !ContentType) {
          console.warn("Attachment is missing required fields, skipping", {
            attachment,
          });
          return null;
        }

        const decodedContent = decode(Content);
        if (!decodedContent) {
          console.error("Failed to decode attachment content, skipping", {
            attachment,
          });
          return null;
        }

        const fileParts = Name.split(".");
        const fileExt = fileParts.length > 1 ? `.${Name.split(".").pop()}` : "";
        const fileName = `inbound/${crypto.randomUUID()}${fileExt}`;
        const { error: uploadError } = await supabaseAdmin.storage
          .from(NOTE_FILES_BUCKET)
          .upload(fileName, decodedContent);

        if (uploadError) {
          console.error("uploadError", uploadError);
          throw new Error("Failed to upload attachment");
        }

        return {
          title: Name,
          type: ContentType,
          path: fileName,
          src: fileName,
          bucket: NOTE_FILES_BUCKET,
        };
      }),
    )
  ).filter(Boolean) as Attachment[];
};

export const removeUploadedAttachments = async (attachments: Attachment[]) => {
  if (!attachments.length) {
    return;
  }
  const { error } = await supabaseAdmin.storage
    .from(NOTE_FILES_BUCKET)
    .remove(attachments.map((attachment) => attachment.path));
  if (error) {
    console.error("Could not remove the uploaded attachments", error);
  }
};
