---
name: crm-messaging
description: GroupCRM messenger - direct messages, group conversations, project channels, persistence, read receipts, unread counts, reactions, attachments, realtime (postgres changes and private Broadcast), notifications. Use for any change or bug in messenger/, chat RPCs, message RLS or chat realtime.
---

# Messenger

## Where things live

- UI: `src/components/atomic-crm/messenger/MessengerPage.tsx`, `NewChannelModal.tsx`,
  `NewDirectMessageDialog.tsx`, `ConversationMembersDialog.tsx`, `AttachProjectModal.tsx`.
- Client API: `messenger/chatApi.ts` (`createConversation`, participants,
  `toggleMessageReaction`, `markConversationRead`), `persistMessage.ts` (send),
  `useConversationParticipants.ts`, `useChatNotifications.ts`.
- Realtime: `src/hooks/useRealtimeMessaging.ts` (conversation channel),
  `src/hooks/useRealtimeSync.ts` (table change refresh).
- Database: `conversations`, `conversation_participants`, `messages`,
  `message_receipts`, `conversation_reads`, `conversation_typing`; RPCs
  `crm_create_conversation`, `crm_add_conversation_participants`, `crm_send_message`.

## Rules

- Only participants read or write a conversation; RLS on messages checks
  participation, and participation requires membership of the conversation's company.
- Messages are written through the RPC (server sets sender and time); never
  trust a sender id from the browser.
- Private Broadcast channels must be authorised (realtime RLS on
  `realtime.messages`), never public topics carrying message content.
- Message text is untrusted input: render as text, never as HTML.
- Unread counts derive from `conversation_reads`, not client state.

## Testing

- Unit: `MessengerPage.test.tsx`, `chatMembers.test.tsx`, `persistMessage.test.ts`.
- Two users on QA: send, receive live, reload (persists), unread badge clears on read,
  a non-participant cannot read (rolled-back SQL as that user).
