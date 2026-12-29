import type { Message } from "../types";

type MessageWithoutLocalId = Omit<Message, "id">;

/** Persist an optimistic message without sending its browser-only ID to Postgres. */
export async function persistOptimisticMessage(
  message: Message,
  persist: (
    payload: MessageWithoutLocalId,
  ) => Promise<{ data: Message } | undefined>,
  updateMessages: (update: (messages: Message[]) => Message[]) => void,
) {
  updateMessages((messages) => [
    ...messages,
    { ...message, delivery_status: "pending" },
  ]);
  const {
    id: _localId,
    delivery_status: _deliveryStatus,
    ...payload
  } = message;

  try {
    const result = await persist(payload);
    const savedMessage = result?.data;
    if (!savedMessage) {
      throw new Error("Message persistence returned no data");
    }
    updateMessages((messages) =>
      messages.map((current) =>
        current.id === message.id
          ? { ...current, id: savedMessage.id, delivery_status: "sent" }
          : current,
      ),
    );
  } catch (error) {
    updateMessages((messages) =>
      messages.map((current) =>
        current.id === message.id
          ? { ...current, delivery_status: "failed" }
          : current,
      ),
    );
    throw error;
  }
}
