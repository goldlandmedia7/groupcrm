import { useMemo } from "react";
import {
  X,
  Award,
  Megaphone,
  Building2,
  Briefcase,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNotify } from "ra-core";
import { useModalShortcuts } from "@/hooks/useModalShortcuts";
import { useActiveTenant } from "@/hooks/useTenant";
import type { FeedPost } from "../types";
import { useTenantMembers } from "../misc/useTenantMembers";
import { FieldError } from "../misc/validation/FieldError";
import { SaveError } from "../misc/validation/FormField";
import { useValidatedForm } from "../misc/validation/useValidatedForm";
import { postSchema } from "./feedSchema";

/** Author, counters and comments are set by the database. */
export type NewFeedPost = Pick<
  FeedPost,
  "tenant_id" | "type" | "title" | "content" | "badge" | "recipient_name"
>;

const FORM_ID = "create-post";

interface CreatePostModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Saves the post; a rejection keeps the form open with the reason. */
  onCreatePost: (newPost: NewFeedPost) => Promise<void>;
}

export const CreatePostModal = (props: CreatePostModalProps) =>
  props.isOpen ? <PostForm {...props} /> : null;

const PostForm = ({ onClose, onCreatePost }: CreatePostModalProps) => {
  const notify = useNotify();
  const { handleBackdropClick, requestClose, discardPrompt } =
    useModalShortcuts({ isOpen: true, onClose, guardUnsavedChanges: true });
  const { tenant, tenants } = useActiveTenant();
  const companies = useMemo(
    () => tenants.filter((t) => t.tenant_id != null),
    [tenants],
  );
  const form = useValidatedForm(
    FORM_ID,
    postSchema,
    {
      tenantId: tenant?.tenant_id ?? companies[0]?.tenant_id ?? 1,
      type: "announcement",
      title: "",
      content: "",
      badge: "star_performer",
      recipientName: "",
    },
    "Could not publish the post.",
  );
  const { errors, bind, values } = form;
  const type = values.type as FeedPost["type"];
  const setType = (next: FeedPost["type"]) => form.setField("type", next);
  const { members } = useTenantMembers(Number(values.tenantId), {
    enabled: type === "appreciation",
  });

  const handleSubmit = form.handleSubmit(async (data) => {
    await onCreatePost({
      tenant_id: data.tenantId,
      type: data.type,
      title: data.title,
      content: data.content,
      badge: data.type === "appreciation" ? data.badge : undefined,
      recipient_name:
        data.type === "appreciation" ? data.recipientName : undefined,
    });
    notify(
      data.type === "appreciation"
        ? `Recognition posted for ${data.recipientName}`
        : "Post published",
      { type: "success" },
    );
    onClose();
  });

  return (
    <div
      onClick={handleBackdropClick}
      className="fixed inset-0 z-50 flex items-center-safe justify-center p-2 pad-safe sm:p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-150 overflow-y-auto"
    >
      {discardPrompt}
      <div className="relative w-full max-w-lg bg-card text-card-foreground border border-border rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-border/80 bg-muted/20">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20">
              <Megaphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-foreground">
                Post to Company Feed
              </h3>
              <p className="text-xs text-muted-foreground">
                Broadcast announcements, celebrate milestones, or award
                recognition badges.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground bg-muted border border-border rounded">
              ESC
            </kbd>
            <button
              type="button"
              onClick={requestClose}
              className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              title="Close (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Form */}
        <form
          id={FORM_ID}
          noValidate
          onSubmit={handleSubmit}
          className="p-6 space-y-4"
        >
          {/* Post Type Selector */}
          <div className="grid grid-cols-4 gap-2 text-xs">
            <button
              type="button"
              onClick={() => setType("announcement")}
              className={`p-2.5 rounded-xl border flex flex-col items-center gap-1 font-semibold transition-all ${
                type === "announcement"
                  ? "bg-primary/10 border-primary text-primary"
                  : "bg-muted/30 border-border/60 text-muted-foreground hover:text-foreground"
              }`}
            >
              <Megaphone className="w-4 h-4" />
              <span>Broadcast</span>
            </button>
            <button
              type="button"
              onClick={() => setType("appreciation")}
              className={`p-2.5 rounded-xl border flex flex-col items-center gap-1 font-semibold transition-all ${
                type === "appreciation"
                  ? "bg-amber-500/10 border-amber-500/40 text-amber-400"
                  : "bg-muted/30 border-border/60 text-muted-foreground hover:text-foreground"
              }`}
            >
              <Award className="w-4 h-4" />
              <span>Badge</span>
            </button>
            <button
              type="button"
              onClick={() => setType("milestone")}
              className={`p-2.5 rounded-xl border flex flex-col items-center gap-1 font-semibold transition-all ${
                type === "milestone"
                  ? "bg-blue-500/10 border-blue-500/40 text-blue-400"
                  : "bg-muted/30 border-border/60 text-muted-foreground hover:text-foreground"
              }`}
            >
              <Building2 className="w-4 h-4" />
              <span>Milestone</span>
            </button>
            <button
              type="button"
              onClick={() => setType("deal")}
              className={`p-2.5 rounded-xl border flex flex-col items-center gap-1 font-semibold transition-all ${
                type === "deal"
                  ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-400"
                  : "bg-muted/30 border-border/60 text-muted-foreground hover:text-foreground"
              }`}
            >
              <Briefcase className="w-4 h-4" />
              <span>Deal Win</span>
            </button>
          </div>

          {/* If Appreciation: Badge & Recipient */}
          {type === "appreciation" && (
            <div className="p-3.5 bg-amber-500/5 border border-amber-500/20 rounded-xl space-y-3 animate-in fade-in">
              <div className="space-y-1.5 text-xs">
                <label
                  htmlFor={`${FORM_ID}-badge`}
                  className="text-amber-400 font-semibold flex items-center gap-1"
                >
                  <Award className="w-3.5 h-3.5" /> Badge
                </label>
                <select
                  {...bind("badge")}
                  className="w-full bg-muted/40 border border-border rounded-lg px-2.5 py-2 text-foreground text-xs"
                >
                  <option value="star_performer">
                    Star Performer of the Month
                  </option>
                  <option value="fast_approvals">
                    Fast Approvals & NOC Champion
                  </option>
                  <option value="deal_closer">High-Value Deal Closer</option>
                  <option value="safety_champion">
                    Zero Incident Site Safety Champion
                  </option>
                  <option value="client_delight">
                    Client Delight & Luxury Standards
                  </option>
                </select>
              </div>

              <div className="space-y-1.5 text-xs">
                <label
                  htmlFor={`${FORM_ID}-recipientName`}
                  className="text-muted-foreground font-medium"
                >
                  Colleague *
                </label>
                <select
                  {...bind("recipientName")}
                  className="w-full bg-muted/40 border border-border rounded-lg px-2.5 py-2 text-foreground text-xs"
                >
                  <option value="">Choose a colleague</option>
                  {members.map((sale) => {
                    const name = `${sale.first_name} ${sale.last_name}`.trim();
                    return (
                      <option key={sale.id} value={name}>
                        {name}
                      </option>
                    );
                  })}
                </select>
                <FieldError
                  formId={FORM_ID}
                  field="recipientName"
                  errors={errors}
                />
              </div>
            </div>
          )}

          {/* Title */}
          <div className="space-y-1.5 text-xs">
            <label
              htmlFor={`${FORM_ID}-title`}
              className="text-foreground font-semibold"
            >
              Title
            </label>
            <input
              type="text"
              placeholder={
                type === "appreciation"
                  ? "e.g., Outstanding speed on DEWA transformer energization"
                  : "e.g., New Authority Circular from Dubai Municipality"
              }
              maxLength={200}
              {...bind("title")}
              className="w-full bg-muted/40 border border-border rounded-xl px-3 py-2.5 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          {/* Content */}
          <div className="space-y-1.5 text-xs">
            <label
              htmlFor={`${FORM_ID}-content`}
              className="text-foreground font-semibold"
            >
              Message *
            </label>
            <textarea
              rows={4}
              placeholder="Write your update or recognition note..."
              maxLength={5000}
              {...bind("content")}
              className="w-full bg-muted/40 border border-border rounded-xl p-3 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <FieldError formId={FORM_ID} field="content" errors={errors} />
          </div>

          {companies.length > 1 && (
            <div className="space-y-1.5 text-xs">
              <label
                htmlFor={`${FORM_ID}-tenantId`}
                className="text-muted-foreground font-medium"
              >
                Post to
              </label>
              <select
                {...bind("tenantId")}
                className="w-full bg-muted/40 border border-border rounded-lg px-2.5 py-2 text-foreground"
              >
                {companies.map((company) => (
                  <option key={company.id} value={company.tenant_id ?? ""}>
                    {company.legal_name || company.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <SaveError message={form.saveError} />

          {/* Actions */}
          <div className="pt-3 border-t border-border flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={form.saving}
              className="bg-primary text-primary-foreground text-xs font-semibold gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              {form.saving ? "Publishing…" : "Publish"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
