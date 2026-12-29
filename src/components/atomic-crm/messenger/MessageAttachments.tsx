import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Message } from "../types";
import { signAttachment } from "./chatApi";

export type MessageAttachment = Message["attachments"][number];

/** Renewed before the one-hour link expires. */
const LINK_REFRESH_MS = 50 * 60_000;

const isPhoto = (attachment: MessageAttachment): boolean =>
  Boolean(attachment.file_path) && attachment.file_type.startsWith("image/");

interface MessageAttachmentsProps {
  attachments: MessageAttachment[];
  onOpen: (attachment: MessageAttachment) => void;
}

/** Photos as pictures, everything else as a file card. */
export const MessageAttachments = ({
  attachments,
  onOpen,
}: MessageAttachmentsProps) => (
  <div className="mt-1 w-full max-w-xs space-y-1">
    {attachments.map((attachment, index) =>
      isPhoto(attachment) ? (
        <PhotoPreview key={index} attachment={attachment} onOpen={onOpen} />
      ) : (
        <FileCard key={index} attachment={attachment} onOpen={onOpen} />
      ),
    )}
  </div>
);

interface AttachmentProps {
  attachment: MessageAttachment;
  onOpen: (attachment: MessageAttachment) => void;
}

const PhotoPreview = ({ attachment, onOpen }: AttachmentProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isBroken, setIsBroken] = useState(false);
  const { data: url, isError } = useQuery({
    queryKey: ["chat-photo", attachment.file_path],
    queryFn: () => signAttachment(attachment.file_path as string),
    staleTime: LINK_REFRESH_MS,
    refetchInterval: LINK_REFRESH_MS,
    meta: { persist: false },
  });
  // Some phone formats (HEIC) and removed files cannot be shown.
  if (isError || isBroken) {
    return <FileCard attachment={attachment} onOpen={onOpen} />;
  }
  return (
    <>
      <button
        type="button"
        aria-label={`View photo ${attachment.file_name}`}
        onClick={() => setIsOpen(true)}
        // A fixed size, so the chat does not jump while photos load.
        className="block h-48 w-60 max-w-full overflow-hidden rounded-xl border border-border/70 bg-muted/40"
      >
        {url && (
          <img
            src={url}
            alt={attachment.file_name}
            loading="lazy"
            decoding="async"
            onError={() => setIsBroken(true)}
            className="size-full object-cover"
          />
        )}
      </button>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle className="truncate pr-8 text-sm">
              {attachment.file_name}
            </DialogTitle>
          </DialogHeader>
          <img
            src={url}
            alt={attachment.file_name}
            className="mx-auto max-h-[70dvh] max-w-full rounded-lg object-contain"
          />
          <Button
            type="button"
            variant="outline"
            className="h-11 sm:h-9"
            onClick={() => onOpen(attachment)}
          >
            <ExternalLink className="mr-2 size-4" /> Open full size
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
};

const FileCard = ({ attachment, onOpen }: AttachmentProps) => (
  <button
    type="button"
    onClick={() => onOpen(attachment)}
    aria-label={`Open ${attachment.file_name}`}
    className="flex w-full items-center gap-2.5 rounded-xl border border-border/70 bg-background/80 p-2.5 text-left transition-colors hover:border-primary/40 hover:bg-muted/40"
  >
    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
      <FileText className="size-4 text-primary" />
    </span>
    <span className="min-w-0">
      <span className="block truncate text-sm font-medium text-foreground">
        {attachment.file_name}
      </span>
      {attachment.file_size && (
        <span className="text-[11px] tabular-nums text-muted-foreground">
          {attachment.file_size}
        </span>
      )}
    </span>
  </button>
);
