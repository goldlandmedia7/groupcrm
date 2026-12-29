import { MoreHorizontal, Reply } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Message } from "../types";

const BUTTON_CLASS =
  "inline-flex size-11 touch-manipulation items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:size-7";
const ICON_CLASS = "size-5 md:size-3.5";

export interface MessageMenuActions {
  onReply: (message: Message) => void;
  onEdit: (message: Message) => void;
  onDelete: (message: Message) => void;
}

/** Reply, and for the person's own messages edit and delete. */
export const MessageMenu = ({
  message,
  isMine,
  onReply,
  onEdit,
  onDelete,
}: MessageMenuActions & { message: Message; isMine: boolean }) => (
  <>
    <button
      type="button"
      title="Reply"
      aria-label="Reply"
      onClick={() => onReply(message)}
      className={BUTTON_CLASS}
    >
      <Reply className={ICON_CLASS} />
    </button>
    {isMine && (
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger
          aria-label="More message actions"
          className={BUTTON_CLASS}
        >
          <MoreHorizontal className={ICON_CLASS} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {message.body && (
            <DropdownMenuItem
              className="min-h-11 md:min-h-0"
              onClick={() => onEdit(message)}
            >
              Edit
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            className="min-h-11 text-destructive md:min-h-0"
            onClick={() => onDelete(message)}
          >
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    )}
  </>
);

/** The message a reply answers, shown above the reply. */
export const QuotedMessage = ({ original }: { original?: Message }) => (
  <div className="mb-1.5 border-l-2 border-primary/60 pl-2 text-xs text-muted-foreground">
    {original && !original.deleted_at ? (
      <>
        <p className="font-semibold">{original.sender_name || "Team member"}</p>
        <p className="line-clamp-2">{messageSummary(original)}</p>
      </>
    ) : (
      <p className="italic">
        {original ? "This message was deleted" : "An earlier message"}
      </p>
    )}
  </div>
);

/** One line that stands for a message: its text, or its file's name. */
export const messageSummary = (message: Message): string =>
  message.body || message.attachments?.[0]?.file_name || "Attachment";
