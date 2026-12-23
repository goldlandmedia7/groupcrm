import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { AccessTenant, UserRow } from "./accessApi";
import {
  listAccessReviewItems,
  listAccessReviews,
  reviewAccessItem,
  startAccessReview,
  type AccessReview,
  type AccessReviewItem,
} from "./lifecycleApi";
import { isReviewDue, reviewRevokeNote } from "./lifecycleSchemas";
import { errorMessage } from "./errorMessage";
import { FieldMessage } from "./OffboardDialog";
import { LinesSkeleton } from "../misc/Skeletons";

export function ReviewsTab({
  users,
  companies,
  actorUserId,
}: {
  users: UserRow[];
  companies: AccessTenant[];
  actorUserId: string;
}) {
  const [reviews, setReviews] = useState<AccessReview[] | null>(null);
  const [openReview, setOpenReview] = useState<AccessReview | null>(null);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await listAccessReviews();
      setReviews(next);
      setOpenReview((current) =>
        current ? (next.find((r) => r.id === current.id) ?? null) : null,
      );
    } catch (cause) {
      setError(errorMessage(cause, "Could not load access reviews."));
      setReviews([]);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const start = async (tenantId: number) => {
    setStarting(tenantId);
    setError("");
    try {
      await startAccessReview(tenantId);
      const next = await listAccessReviews();
      setReviews(next);
      setOpenReview(
        next.find((r) => r.tenant_id === tenantId && !r.completed_at) ?? null,
      );
    } catch (cause) {
      setError(errorMessage(cause, "Could not start the review."));
    } finally {
      setStarting(null);
    }
  };

  return (
    <section className="space-y-4" aria-label="Access reviews">
      <p className="text-sm text-muted-foreground">
        Every 90 days, confirm that each person still needs their access to each
        company.
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        {companies.map((company) => {
          const forCompany = (reviews ?? []).filter(
            (r) => r.tenant_id === company.id,
          );
          const open = forCompany.find((r) => !r.completed_at);
          const lastDone = forCompany.find((r) => r.completed_at);
          const due = isReviewDue(lastDone?.completed_at);
          return (
            <article key={company.id} className="rounded-lg border p-4 text-sm">
              <h2 className="font-medium">{company.name}</h2>
              <p className="mt-1 text-muted-foreground">
                {lastDone?.completed_at
                  ? `Last reviewed ${new Date(lastDone.completed_at).toLocaleDateString()}`
                  : "Never reviewed"}
              </p>
              {due && !open && (
                <span className="mt-2 inline-block rounded-full bg-amber-500/15 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-300">
                  Review due
                </span>
              )}
              <div className="mt-3">
                {open ? (
                  <Button size="sm" onClick={() => setOpenReview(open)}>
                    Continue review
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={starting !== null || reviews === null}
                    onClick={() => void start(company.id)}
                  >
                    Start review
                  </Button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {openReview && (
        <ReviewChecklist
          key={openReview.id}
          review={openReview}
          users={users}
          actorUserId={actorUserId}
          companyName={
            companies.find((c) => c.id === openReview.tenant_id)?.name ?? ""
          }
          onCompleted={() => void load()}
        />
      )}
    </section>
  );
}

function ReviewChecklist({
  review,
  users,
  actorUserId,
  companyName,
  onCompleted,
}: {
  review: AccessReview;
  users: UserRow[];
  actorUserId: string;
  companyName: string;
  onCompleted: () => void;
}) {
  const [items, setItems] = useState<AccessReviewItem[] | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [noteErrors, setNoteErrors] = useState<Record<number, string>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setItems(await listAccessReviewItems(review.id));
    } catch (cause) {
      setError(errorMessage(cause, "Could not load the review."));
      setItems([]);
    }
  }, [review.id]);
  useEffect(() => {
    void load();
  }, [load]);

  const decide = async (
    item: AccessReviewItem,
    decision: "keep" | "revoke",
  ) => {
    const note = notes[item.id] ?? "";
    if (decision === "revoke") {
      const parsed = reviewRevokeNote.safeParse(note);
      if (!parsed.success) {
        setNoteErrors((prev) => ({
          ...prev,
          [item.id]: parsed.error.issues[0].message,
        }));
        return;
      }
    }
    setNoteErrors((prev) => ({ ...prev, [item.id]: "" }));
    setSavingId(item.id);
    setError("");
    try {
      await reviewAccessItem(item.id, decision, note);
      const next = await listAccessReviewItems(review.id);
      setItems(next);
      if (next.every((i) => i.decision)) onCompleted();
    } catch (cause) {
      setError(errorMessage(cause, "Could not save the decision."));
    } finally {
      setSavingId(null);
    }
  };

  const nameOf = (userId: string) => {
    const user = users.find((u) => u.user_id === userId);
    return user ? `${user.first_name} ${user.last_name}` : "Team member";
  };
  const decided = (items ?? []).filter((i) => i.decision).length;

  return (
    <section
      className="space-y-3 rounded-lg border p-4"
      aria-label={`Review for ${companyName}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-medium">Review: {companyName}</h2>
        {items && (
          <p className="text-sm text-muted-foreground">
            {decided} of {items.length} decided
            {review.completed_at ? " · completed" : ""}
          </p>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {items === null ? (
        <LinesSkeleton label="Loading reviews" lines={4} />
      ) : (
        <ul className="divide-y">
          {items.map((item) => (
            <li
              key={item.id}
              className="grid gap-2 py-3 sm:grid-cols-[1fr_auto] sm:items-start"
            >
              <div className="text-sm">
                <p className="font-medium">{nameOf(item.user_id)}</p>
                <p className="text-muted-foreground">
                  {item.role_label ?? "No role"}
                  {item.effective_to
                    ? ` · temporary until ${new Date(item.effective_to).toLocaleDateString()}`
                    : ""}
                </p>
                {!item.decision && item.user_id !== actorUserId && (
                  <>
                    <label
                      className="sr-only"
                      htmlFor={`review-note-${item.id}`}
                    >
                      Note for {nameOf(item.user_id)}
                    </label>
                    <input
                      id={`review-note-${item.id}`}
                      className="mt-2 h-9 w-full rounded-md border bg-background px-3 text-sm"
                      placeholder="Note (required to revoke)"
                      maxLength={500}
                      value={notes[item.id] ?? ""}
                      aria-invalid={noteErrors[item.id] ? true : undefined}
                      aria-describedby={
                        noteErrors[item.id]
                          ? `review-note-${item.id}-error`
                          : undefined
                      }
                      onChange={(event) =>
                        setNotes((prev) => ({
                          ...prev,
                          [item.id]: event.target.value,
                        }))
                      }
                    />
                    <FieldMessage
                      id={`review-note-${item.id}-error`}
                      message={noteErrors[item.id]}
                    />
                  </>
                )}
              </div>
              {item.decision ? (
                <span className="text-sm capitalize text-muted-foreground">
                  {item.decision === "keep" ? "Kept" : "Revoked"}
                </span>
              ) : (
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={savingId !== null}
                    onClick={() => void decide(item, "keep")}
                  >
                    Keep
                  </Button>
                  {item.user_id !== actorUserId && (
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={savingId !== null}
                      onClick={() => void decide(item, "revoke")}
                    >
                      Revoke
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
