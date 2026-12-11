import type { Message } from "../types";

type MessageWithoutLocalId = Omit<Message, "id">;

/** Persist an optimistic message without sending its browser-only ID to Postgres. */
export async function persistOptimisticMessage(
  message: Message,
  persist: (payload: MessageWithoutLocalId) => Promise<unknown>,
  updateMessages: (update: (messages: Message[]) => Message[]) => void,
) {
  updateMessages((messages) => [...messages, message]);
  const { id: _localId, ...payload } = message;

  try {
    await persist(payload);
  } catch (error) {
    updateMessages((messages) =>
      messages.filter(({ id }) => id !== message.id),
    );
    throw error;
  }
}
