import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
} from "react";
import { useNotify } from "ra-core";
import {
  FileText,
  FolderKanban,
  Loader2,
  Paperclip,
  Send,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { formatBytes, MAX_UPLOAD_BYTES } from "../files/filesApi";
import type { Message, Project } from "../types";
import { messageSummary } from "./MessageMenu";
import { AttachProjectModal } from "./AttachProjectModal";

export interface StagedAttachment {
  file_name: string;
  file_type: string;
  file_size: string;
  file_path?: string;
  file_bucket?: string;
  file_url?: string;
}

export interface MessageComposerHandle {
  attachFile: (file: File) => void;
  focus: () => void;
}

interface Draft {
  text: string;
  attachment: StagedAttachment | null;
}

const EMPTY_DRAFT: Draft = { text: "", attachment: null };
const MAX_TEXTAREA_PX = 200;

interface MessageComposerProps {
  ref?: Ref<MessageComposerHandle>;
  conversationId: number;
  placeholder: string;
  projects: Project[];
  /** Resolves true when the message was saved. */
  onSend: (
    text: string,
    attachment: StagedAttachment | null,
  ) => Promise<boolean>;
  onUpload: (file: File) => Promise<StagedAttachment | null>;
  /** The message being answered. */
  replyTo: Message | null;
  onCancelReply: () => void;
}

/** Touch keyboards keep Enter for new lines; the send button sends. */
const prefersEnterForNewLine = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(pointer: coarse)").matches;

export const MessageComposer = ({
  ref,
  conversationId,
  placeholder,
  projects,
  onSend,
  onUpload,
  replyTo,
  onCancelReply,
}: MessageComposerProps) => {
  const notify = useNotify();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Unsent text and files are kept per chat while switching between chats.
  const draftsRef = useRef(new Map<number, Draft>());
  const shownConversationRef = useRef(conversationId);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [uploadingName, setUploadingName] = useState<string | null>(null);
  const [isProjectPickerOpen, setIsProjectPickerOpen] = useState(false);

  useEffect(() => {
    const previous = shownConversationRef.current;
    if (previous === conversationId) return;
    draftsRef.current.set(previous, draft);
    shownConversationRef.current = conversationId;
    setDraft(draftsRef.current.get(conversationId) ?? EMPTY_DRAFT);
    // Only the chat switch matters here; the draft is read as it was.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_TEXTAREA_PX)}px`;
  }, [draft.text]);

  const attachFile = async (file: File) => {
    if (file.size > MAX_UPLOAD_BYTES) {
      notify(`${file.name} is larger than ${formatBytes(MAX_UPLOAD_BYTES)}.`, {
        type: "warning",
      });
      return;
    }
    const forConversation = conversationId;
    setUploadingName(file.name);
    try {
      const uploaded = await onUpload(file);
      if (!uploaded) return;
      if (shownConversationRef.current === forConversation) {
        setDraft((current) => ({ ...current, attachment: uploaded }));
      } else {
        const saved = draftsRef.current.get(forConversation) ?? EMPTY_DRAFT;
        draftsRef.current.set(forConversation, {
          ...saved,
          attachment: uploaded,
        });
      }
    } finally {
      setUploadingName(null);
    }
  };

  useImperativeHandle(ref, () => ({
    attachFile: (f) => void attachFile(f),
    focus: () => textareaRef.current?.focus(),
  }));

  const canSend =
    !uploadingName && (draft.text.trim().length > 0 || draft.attachment);

  const send = async () => {
    if (!canSend) return;
    const sent = draft;
    // Clear at once so the next message can be typed; put it back on failure.
    setDraft(EMPTY_DRAFT);
    textareaRef.current?.focus();
    const ok = await onSend(sent.text.trim(), sent.attachment);
    if (!ok) {
      setDraft((current) =>
        current.text || current.attachment ? current : sent,
      );
    }
  };

  return (
    <div className="space-y-1.5 border-t border-border/70 bg-muted/10 p-3">
      {replyTo && (
        <div className="flex items-center justify-between gap-2 rounded-xl border-l-4 border-primary bg-primary/10 py-1.5 pl-3 pr-1.5 text-xs">
          <div className="min-w-0">
            <p className="font-semibold">
              Replying to {replyTo.sender_name || "Team member"}
            </p>
            <p className="truncate text-muted-foreground">
              {messageSummary(replyTo)}
            </p>
          </div>
          <button
            type="button"
            aria-label="Cancel reply"
            onClick={onCancelReply}
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>
      )}
      {(draft.attachment || uploadingName) && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2 text-xs">
          <span className="flex min-w-0 items-center gap-2 text-foreground">
            {uploadingName ? (
              <Loader2 className="size-4 shrink-0 animate-spin text-primary" />
            ) : (
              <FileText className="size-4 shrink-0 text-primary" />
            )}
            <span className="truncate">
              {uploadingName ? (
                <>Uploading {uploadingName}…</>
              ) : (
                <>
                  <strong>{draft.attachment?.file_name}</strong>{" "}
                  <span className="text-muted-foreground">
                    {draft.attachment?.file_size}
                  </span>
                </>
              )}
            </span>
          </span>
          {draft.attachment && !uploadingName && (
            <button
              type="button"
              aria-label="Remove attachment"
              onClick={() =>
                setDraft((current) => ({ ...current, attachment: null }))
              }
              className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
        className="flex items-end gap-1 rounded-2xl border border-border bg-background p-1.5 transition-shadow focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-ring/40"
      >
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Attach a file"
          title="Attach a file"
          disabled={Boolean(uploadingName)}
          onClick={() => fileInputRef.current?.click()}
          className="size-10 shrink-0 rounded-xl text-muted-foreground hover:text-foreground md:size-9"
        >
          <Paperclip className="size-4" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Link a project"
          title="Link a project"
          onClick={() => setIsProjectPickerOpen(true)}
          className="size-10 shrink-0 rounded-xl text-muted-foreground hover:text-foreground md:size-9"
        >
          <FolderKanban className="size-4" />
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void attachFile(file);
            e.target.value = "";
          }}
        />

        <textarea
          ref={textareaRef}
          rows={1}
          aria-label="Message"
          placeholder={placeholder}
          value={draft.text}
          onChange={(e) =>
            setDraft((current) => ({ ...current, text: e.target.value }))
          }
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing &&
              !prefersEnterForNewLine()
            ) {
              e.preventDefault();
              void send();
            }
          }}
          onPaste={(e) => {
            const file = e.clipboardData.files?.[0];
            if (file) {
              e.preventDefault();
              void attachFile(file);
            }
          }}
          className="placeholder:overflow-hidden placeholder:whitespace-nowrap max-h-[200px] min-h-10 flex-1 resize-none bg-transparent px-2 py-2.5 text-sm leading-5 text-foreground placeholder:text-muted-foreground/70 focus:outline-none md:min-h-9 md:py-2"
        />

        <Button
          type="submit"
          size="icon"
          aria-label="Send message"
          disabled={!canSend}
          className="size-10 shrink-0 rounded-xl md:size-9"
        >
          <Send className="size-4" />
        </Button>
      </form>

      <p className="hidden px-1 text-[11px] text-muted-foreground md:block">
        <kbd className="font-sans font-semibold">Enter</kbd> to send ·{" "}
        <kbd className="font-sans font-semibold">Shift + Enter</kbd> for a new
        line · drop or paste a file to attach it
      </p>

      <AttachProjectModal
        isOpen={isProjectPickerOpen}
        onClose={() => setIsProjectPickerOpen(false)}
        projects={projects}
        onSelectProject={(project) => {
          setDraft((current) => ({
            ...current,
            text: current.text
              ? `${current.text} #${project.reference_no} `
              : `#${project.reference_no} `,
          }));
          textareaRef.current?.focus();
        }}
      />
    </div>
  );
};
