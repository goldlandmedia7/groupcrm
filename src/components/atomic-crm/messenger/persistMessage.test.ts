import { describe, expect, it, vi } from "vitest";
import type { Message } from "../types";
import { persistOptimisticMessage } from "./persistMessage";

const message: Message = {
  id: 123,
  conversation_id: 9,
  sender_id: "user-1",
  body: "Keep this message",
  attachments: [],
  created_at: "2026-12-11T00:00:00.000Z",
};

describe("persistOptimisticMessage", () => {
  it("sends without the local ID and retains the optimistic message on success", async () => {
    let messages: Message[] = [];
    const updateMessages = (update: (current: Message[]) => Message[]) => {
      messages = update(messages);
    };
    const persist = vi.fn().mockResolvedValue({ data: message });

    await persistOptimisticMessage(message, persist, updateMessages);

    expect(persist).toHaveBeenCalledWith({
      conversation_id: 9,
      sender_id: "user-1",
      body: "Keep this message",
      attachments: [],
      created_at: "2026-12-11T00:00:00.000Z",
    });
    expect(messages).toEqual([{ ...message, delivery_status: "sent" }]);
  });

  it("removes only the failed optimistic message and rethrows the persistence error", async () => {
    let messages: Message[] = [{ ...message, id: 100 }];
    const updateMessages = (update: (current: Message[]) => Message[]) => {
      messages = update(messages);
    };
    const failure = new Error("row-level security policy");

    await expect(
      persistOptimisticMessage(
        message,
        () => Promise.reject(failure),
        updateMessages,
      ),
    ).rejects.toBe(failure);

    expect(messages).toEqual([
      { ...message, id: 100 },
      { ...message, delivery_status: "failed" },
    ]);
  });
});
