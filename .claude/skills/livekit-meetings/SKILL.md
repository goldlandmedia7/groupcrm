---
name: livekit-meetings
description: GroupCRM video meetings on LiveKit - scheduling, join codes, internal employee entry, guest waiting room and admission, host moderation, tokens issued by edge functions. Use for any change or bug in meetings/, the guest waiting room, meeting invitations or the meeting-* edge functions.
---

# Meetings (LiveKit)

## Where things live

- UI: `src/components/atomic-crm/meetings/` - `MeetingsPage.tsx` (schedule/list),
  `MeetingDetail.tsx`, `MeetingPanel.tsx`, `MeetingParticipantsCard.tsx`,
  `GuestWaitingRoomPage.tsx` (public guest page), `InviteMembersDialog.tsx`.
- Client API: `meetings/livekitService.ts` (all edge-function calls:
  `fetchMeetingLiveKitToken`, `admitOrDeclineParticipant`, `inviteMeetingMembers`,
  `requestMeetingEntry`, `moderateMeeting`, `submitGuestJoinRequest`,
  `pollGuestLiveKitToken`). `isSupabaseBackendAvailable()` gates demo mode.
- Edge functions: `meeting-token`, `meeting-start`, `meeting-guest-request`,
  `meeting-guest-admit`, `meeting-guest-token`, `meeting-member-request`,
  `meeting-moderate`, `meeting-invite`, `meeting-detail`, `meeting-ics`,
  `meeting-scheduler`; shared rules in `supabase/functions/_shared/meetingAccess.ts`
  and `livekitToken.ts` (both unit-tested in the `functions` vitest project).
- Database tests: `supabase/tests/meeting_admission.sql`.

## Rules

- LiveKit API secret lives only in edge-function env; tokens are minted server-side
  with the narrowest grants (guests: no publish of admin data, room-scoped, short TTL).
- Internal employees: allowed only if they belong to the meeting's company (or are
  invited); guests always go through the waiting room unless the host admits.
- Guests are untrusted: validate names/emails, rate-limit requests, never reveal
  other participants' contact details.
- Host actions (admit, decline, mute, remove, end) re-check host rights server-side.
- Meeting audit events are written (`meeting.*` actions in the audit log).

## Testing

- Unit: `meetingAdmission.test.tsx`, `meetingCodes.test.ts`, `livekitService.test.ts`,
  `_shared/meetingAccess.test.ts`.
- Two-browser check on QA for admission changes: host in one session, guest or
  employee in another; verify the host's waiting list refreshes without reload.
- Report clearly when LiveKit media itself was not exercised.
