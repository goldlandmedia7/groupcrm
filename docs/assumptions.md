# Assumptions

Ambiguous requirements resolved with the safest default, per `CLAUDE.md`.
Each entry names the decision, why, and how to reverse it.

## Meeting admission (fix/meeting-admission-v3, 2026-12-17)

1. **Project members need an invitation and host admission.** Previously
   `meeting-token` let any project member (and any user with any
   `meeting_participants` row, whatever its status) into the room. Now only
   the host, a `meetings.manage` holder in the meeting's tenant, or an
   invitee the host has admitted gets a LiveKit token. To restore direct
   project-member entry, add it to `decideMemberToken` in
   `supabase/functions/_shared/meetingAccess.ts` with tests.

2. **Meetings with `host_id IS NULL` are left unchanged.** Seven QA meetings
   predate the host_id fix; their `created_by` holds a display name, so
   backfilling the host would be a guess. Only `meetings.manage` holders
   (administrators included) can admit or moderate in them.

3. **`meetings.manage` is the "authorized administrator" permission** for
   admitting, declining, inviting and moderating in a meeting the caller does
   not host. Administrators hold it through `crm_has_permission`.

4. **Membership effective dates are enforced** (`effective_from` /
   `effective_to`) for internal tokens, invitations and entry requests, in the
   Edge Functions. RLS helper `crm_is_tenant_member` still checks only
   `status = 'active'`; aligning it is a separate security-backlog item.

5. **A declined or removed participant cannot re-request.** Removal from the
   room marks the row `removed`; neither a declined nor a removed row can move
   back to `waiting`. The host can re-invite only after deleting the row.

6. **Waiting-room refresh uses 3-second polling**, not Postgres Changes:
   `meetings` / `meeting_participants` are not in the `supabase_realtime`
   publication on QA. Polling runs only while a moderator has a live meeting
   open, or while the user's own entry request is pending.

7. **Guest abuse protection is bounded by capacity.** Waiting, admitted and
   joined guests count toward `max_guests`; declined, removed and left guests
   free their seat. There is no per-IP rate limit (Edge Functions have no
   shared store here); a flood of requests fills the waiting room up to
   `max_guests` and is then refused with 409.

8. **Existing 5-digit join codes stay valid.** New meetings get
   crypto-random codes (`GL-XXXX-XXXX`) and room names independent of the
   code. Old codes are not rotated automatically.

9. **The public meet.jit.si fallback was removed.** It joined a public room
   named after `room_name` whenever the LiveKit token was refused, bypassing
   admission. A refused user now sees the reason and a retry button.
