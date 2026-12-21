import { Copy, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { invokeAccess, type UserRow } from "./accessApi";
import { Modal } from "./AccessModal";
import { errorMessage } from "./errorMessage";
import { displayName } from "./roleSummary";

/**
 * Creates a one-time set-password link for someone who never received (or
 * lost) their setup email. The link is shown once and never stored.
 */
export function SetupLinkDialog({
  user,
  onClose,
}: {
  user: UserRow;
  onClose: () => void;
}) {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const create = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await invokeAccess<{ link: string }>("setup_link", {
        user_id: user.user_id,
      });
      setLink(result.link);
    } catch (cause) {
      setError(errorMessage(cause, "Could not create a setup link."));
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setError("Copy failed. Select the link and copy it manually.");
    }
  };

  return (
    <Modal title={`Setup link for ${displayName(user)}`} close={onClose}>
      <div className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          The link lets {displayName(user)} set their password. It works once
          and expires soon (usually within an hour). Anyone holding it can open
          the account, so send it only through a private chat with this person,
          never in a group.
        </p>
        {link ? (
          <div className="space-y-2">
            <label htmlFor="setup-link" className="font-medium">
              One-time link
            </label>
            <div className="flex gap-2">
              <Input
                id="setup-link"
                readOnly
                value={link}
                onFocus={(event) => event.target.select()}
              />
              <Button type="button" onClick={() => void copy()}>
                <Copy className="mr-2 size-4" />
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>
        ) : (
          <Button type="button" onClick={() => void create()} disabled={busy}>
            {busy && <LoaderCircle className="mr-2 size-4 animate-spin" />}
            Create link
          </Button>
        )}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
