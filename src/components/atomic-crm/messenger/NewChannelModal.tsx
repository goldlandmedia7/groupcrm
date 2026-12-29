import { useState } from "react";
import { X, Hash, Building2, FolderKanban, Users, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useModalShortcuts } from "@/hooks/useModalShortcuts";
import type { Project } from "../types";
import { TenantMemberPicker } from "../misc/TenantMemberPicker";
import type { CreateConversationInput } from "./chatApi";

const COMPANIES = [
  { tenantId: 1, label: "Goldland Contracting LLC" },
  { tenantId: 2, label: "Abbadi Tech Technical Services" },
  { tenantId: 3, label: "Casavera Interiors LLC" },
] as const;

interface NewChannelModalProps {
  isOpen: boolean;
  onClose: () => void;
  projects: Project[];
  currentUserId: string | undefined;
  /** Rejects with a user-facing message; the modal stays open on failure. */
  onCreateChannel: (input: CreateConversationInput) => Promise<void>;
}

function toChannelName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "-")
    .slice(0, 80);
}

export const NewChannelModal = ({
  isOpen,
  onClose,
  projects,
  currentUserId,
  onCreateChannel,
}: NewChannelModalProps) => {
  const { handleBackdropClick, requestClose, discardPrompt } =
    useModalShortcuts({ isOpen, onClose, guardUnsavedChanges: true });
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState<"channel" | "project">("channel");
  const [tenantId, setTenantId] = useState<number>(1);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const tenantProjects = projects.filter(
    (p) => Number(p.tenant_id) === tenantId,
  );
  const selectedProject = tenantProjects.find(
    (p) => String(p.id) === selectedProjectId,
  );

  const toggleMember = (userId: string) =>
    setMemberIds((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId],
    );

  const reset = () => {
    setName("");
    setDescription("");
    setType("channel");
    setSelectedProjectId("");
    setMemberIds([]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = toChannelName(name);
    if (!finalName || (type === "project" && !selectedProject)) return;
    setIsSubmitting(true);
    try {
      await onCreateChannel({
        tenantId,
        type,
        name: finalName,
        description: description.trim() || undefined,
        participantIds: memberIds,
        projectId: selectedProject ? String(selectedProject.id) : undefined,
        projectName: selectedProject?.reference_no,
      });
      reset();
      onClose();
    } catch {
      // The caller reports the error; keep the form so the user can retry.
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      onClick={handleBackdropClick}
      className="fixed inset-0 z-50 flex items-center-safe justify-center bg-background/80 backdrop-blur-sm p-2 pad-safe sm:p-4 overflow-y-auto animate-in fade-in duration-150"
    >
      {discardPrompt}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-channel-title"
        className="w-full max-w-lg bg-card rounded-2xl border border-border shadow-2xl p-4 sm:p-6 space-y-5 animate-in zoom-in-95 duration-150"
      >
        <div className="flex items-start justify-between">
          <div className="space-y-0.5">
            <h2
              id="new-channel-title"
              className="text-base font-bold text-foreground flex items-center gap-2"
            >
              <Hash className="w-4 h-4 text-primary" />
              Create Team Channel or Project Thread
            </h2>
            <p className="text-xs text-muted-foreground">
              Only the members you add can read and post in it.
            </p>
          </div>
          <button
            type="button"
            onClick={requestClose}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="channel-type"
                className="font-semibold text-muted-foreground"
              >
                Conversation Scope
              </label>
              <select
                id="channel-type"
                value={type}
                onChange={(e) =>
                  setType(e.target.value as "channel" | "project")
                }
                className="w-full px-3 py-2 rounded-lg bg-background border border-border text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="channel">Team Channel</option>
                <option value="project">Project Thread</option>
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="channel-company"
                className="font-semibold text-muted-foreground flex items-center gap-1"
              >
                <Building2 className="w-3.5 h-3.5" /> Company
              </label>
              <select
                id="channel-company"
                value={tenantId}
                onChange={(e) => {
                  setTenantId(Number(e.target.value));
                  setSelectedProjectId("");
                  setMemberIds([]);
                }}
                className="w-full px-3 py-2 rounded-lg bg-background border border-border text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              >
                {COMPANIES.map((c) => (
                  <option key={c.tenantId} value={c.tenantId}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {type === "project" && (
            <div className="space-y-1">
              <label
                htmlFor="channel-project"
                className="font-semibold text-muted-foreground flex items-center gap-1"
              >
                <FolderKanban className="w-3.5 h-3.5" /> Linked Project *
              </label>
              <select
                id="channel-project"
                required
                value={selectedProjectId}
                onChange={(e) => {
                  setSelectedProjectId(e.target.value);
                  const p = tenantProjects.find(
                    (pr) => String(pr.id) === e.target.value,
                  );
                  if (p && !name) {
                    setName(toChannelName(`${p.reference_no}-${p.name}`));
                  }
                }}
                className="w-full px-3 py-2 rounded-lg bg-background border border-border text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="">
                  {tenantProjects.length
                    ? "Select a project"
                    : "No projects in this company"}
                </option>
                {tenantProjects.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.reference_no} · {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1">
            <label
              htmlFor="channel-name"
              className="font-semibold text-muted-foreground"
            >
              Channel Name *
            </label>
            <div className="relative">
              <span className="absolute left-3 top-2 text-muted-foreground font-mono">
                #
              </span>
              <input
                id="channel-name"
                type="text"
                required
                maxLength={80}
                placeholder="e.g. dubai-municipality-revisions"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full pl-7 pr-3 py-2 rounded-lg bg-background border border-border text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="channel-description"
              className="font-semibold text-muted-foreground"
            >
              Topic & Purpose
            </label>
            <input
              id="channel-description"
              type="text"
              maxLength={500}
              placeholder="e.g. Coordination for structural remarks & inspection dates"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-background border border-border text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          <div className="space-y-1">
            <p className="font-semibold text-muted-foreground flex items-center gap-1">
              <Users className="w-3.5 h-3.5" /> Members
              {memberIds.length > 0 ? ` (${memberIds.length})` : ""}
            </p>
            <TenantMemberPicker
              tenantId={tenantId}
              enabled={isOpen}
              excludedUserIds={currentUserId ? [currentUserId] : []}
              selected={memberIds}
              onToggle={toggleMember}
              emptyMessage="No other active members in this company."
              idPrefix="new-channel-member"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={
                isSubmitting ||
                !toChannelName(name) ||
                (type === "project" && !selectedProject)
              }
            >
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Create Channel
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
