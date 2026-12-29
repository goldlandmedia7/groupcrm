import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { useGetList, useCreate, useNotify, useGetIdentity } from "ra-core";
import {
  ArrowLeft,
  ChevronRight,
  ExternalLink,
  FolderKanban,
  Handshake,
  Hash,
  MessageSquarePlus,
  Phone,
  Upload,
  User,
  Users,
  Video,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { broadcastCrmMutation } from "@/hooks/useRealtimeSync";
import { useRealtimeMessaging } from "@/hooks/useRealtimeMessaging";
import { getSupabaseClient } from "@/components/atomic-crm/providers/supabase/supabase";
import { ATTACHMENTS_BUCKET } from "@/components/atomic-crm/providers/commons/attachments";
import {
  inviteMeetingMembers,
  isSupabaseBackendAvailable,
} from "../meetings/livekitService";
import { generateJoinCode, generateRoomName } from "../meetings/meetingCodes";
import { NewChannelModal } from "./NewChannelModal";
import { NewDirectMessageDialog } from "./NewDirectMessageDialog";
import { dmPartnerKey } from "./directMessages";
import { applyReaction } from "./reactionTypes";
import { ConversationMembersDialog } from "./ConversationMembersDialog";
import { useChatNotifications } from "./useChatNotifications";
import { useConversationParticipants } from "./useConversationParticipants";
import {
  createConversation,
  fetchConversationParticipants,
  markConversationRead,
  toggleMessageReaction,
  type CreateConversationInput,
} from "./chatApi";
import { requestCall } from "../calls/callsApi";
import { discussionRecordLink, discussionSubject } from "./discussionLinks";
import { LazyMeetingPanel } from "../meetings/LazyMeetingPanel";
import type { Conversation, Meeting, Message, Project } from "../types";
import { persistOptimisticMessage } from "./persistMessage";
import { getAuthUserId } from "../providers/commons/canAccess";
import { CALL_DIALOG_CLASS } from "../meetings/callDialog";
import { ChatSkeleton } from "../misc/Skeletons";
import { PageTitle } from "../misc/PageTitle";
import { ConversationList, type CompanyFilter } from "./ConversationList";
import { MessageThread } from "./MessageThread";
import type { MessageAttachment } from "./MessageAttachments";
import { MessageChangeDialog, type MessageChange } from "./MessageChangeDialog";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  MessageComposer,
  type MessageComposerHandle,
  type StagedAttachment,
} from "./MessageComposer";

/** Icon-only on phones and tablets (44px tap target), labelled from xl. */
const HEADER_ACTION_CLASS =
  "size-11 p-0 text-xs xl:size-auto xl:h-8 xl:px-3 gap-1.5";

export const MessengerPage = () => {
  const notify = useNotify();
  const [create] = useCreate();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { identity } = useGetIdentity();
  const authUserId = getAuthUserId(identity);

  // Active channel id from URL query or default to 1
  const initialConvId = Number(searchParams.get("c")) || 1;
  const [selectedConvId, setSelectedConvId] = useState<number>(initialConvId);
  // Phones show the chat list unless the address names a chat, so the phone's
  // own Back and Forward move between the list and the chat.
  const showMobileChat = Boolean(searchParams.get("c"));
  const isMobile = useIsMobile();
  const isChatVisible = showMobileChat || !isMobile;

  const [companyFilter, setCompanyFilter] = useState<CompanyFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const composerRef = useRef<MessageComposerHandle>(null);
  const [isNewChannelModalOpen, setIsNewChannelModalOpen] = useState(false);
  const [isNewDmOpen, setIsNewDmOpen] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [messageChange, setMessageChange] = useState<MessageChange | null>(
    null,
  );
  useEffect(() => setReplyTo(null), [selectedConvId]);
  const [isMembersOpen, setIsMembersOpen] = useState(false);
  const [activeCall, setActiveCall] = useState<{
    meeting: Meeting;
    mode: "audio" | "video";
  } | null>(null);

  // Members of the chat are invited so they can ask to join; the server keeps
  // only active members of the meeting's tenant. Others can still be invited
  // from the meeting page.
  const inviteConversationMembers = async (meetingId: Meeting["id"]) => {
    try {
      const members = await fetchConversationParticipants([selectedConvId]);
      const userIds = [
        ...new Set(
          members
            .map((m) => m.user_id)
            .filter((id): id is string => Boolean(id) && id !== authUserId),
        ),
      ];
      if (userIds.length > 0) await inviteMeetingMembers(meetingId, userIds);
    } catch {
      notify(
        "Call started, but chat members could not be invited automatically. Invite them from the meeting page.",
        { type: "warning" },
      );
    }
  };

  const handleStartInstantCall = async (mode: "audio" | "video") => {
    // One-to-one chats ring the other person directly (they accept or
    // decline); group chats keep starting a group call room.
    if (activeConversation?.type === "dm") {
      try {
        const members = await fetchConversationParticipants([
          activeConversation.id,
        ]);
        const other = members.find(
          (m) => m.user_id && m.user_id !== authUserId,
        );
        if (!other?.user_id) throw new Error("No one else in this chat");
        requestCall({
          calleeId: other.user_id,
          calleeName: conversationTitle(activeConversation),
          mode,
        });
      } catch {
        notify("Could not start the call", { type: "error" });
      }
      return;
    }
    // The conversation's tenant is authoritative: the meeting must live in
    // the same tenant so its members are eligible for invitation and tokens.
    const tenantId =
      activeConversation?.tenant_id ??
      (activeConversation?.operating_company === "abbadi"
        ? 2
        : activeConversation?.operating_company === "casavera"
          ? 3
          : 1);
    const prefix = tenantId === 2 ? "AT" : tenantId === 3 ? "CV" : "GL";
    const code = generateJoinCode(prefix);
    const now = new Date();
    const durationMin = mode === "audio" ? 30 : 45;
    const end = new Date(now.getTime() + durationMin * 60 * 1000);
    const label = mode === "audio" ? "Voice Call" : "Video Meeting";

    const newMeeting: Partial<Meeting> = {
      title: `${conversationTitle(activeConversation)} — ${label}`,
      tenant_id: tenantId,
      kind: "instant",
      project_id: activeConversation?.project_id,
      host_id: authUserId,
      scheduled_start: now.toISOString(),
      scheduled_end: end.toISOString(),
      timezone: "Asia/Dubai",
      status: "live",
      room_name: generateRoomName(prefix),
      join_code: code,
      guest_access: "waiting_room",
      max_guests: 20,
      created_by: currentPersona.fullName || currentPersona.email || "Unknown",
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    };

    try {
      const res = await create(
        "meetings",
        { data: newMeeting },
        { returnPromise: true },
      );
      const created = res as { data?: Meeting } | Meeting;
      const meetingObj =
        "data" in created && created.data ? created.data : (created as Meeting);
      broadcastCrmMutation("meetings");
      setActiveCall({ meeting: meetingObj, mode });
      void inviteConversationMembers(meetingObj.id);
      await create("messages", {
        data: {
          conversation_id: selectedConvId,
          tenant_id: activeConversation?.tenant_id,
          sender_id: authUserId,
          sender_name:
            currentPersona.fullName || currentPersona.email || "Unknown",
          sender_role: currentPersona.role || "Employee",
          body: `Started a ${label}. Open Meetings -> #${meetingObj.id} and ask to join.`,
          created_at: now.toISOString(),
        },
      });
      window.dispatchEvent(new CustomEvent("group-crm:message-sent"));
    } catch {
      notify(`Failed to start ${label.toLowerCase()}`, { type: "error" });
    }
  };

  // Fetch conversations, messages, and projects
  const {
    data: serverConversations = [],
    isPending: conversationsPending,
    refetch: refetchConversations,
  } = useGetList<Conversation>("conversations", {
    pagination: { page: 1, perPage: 100 },
    sort: { field: "id", order: "ASC" },
  });

  // Newest 200 messages of the open conversation (the previous query loaded
  // the 300 oldest messages across all conversations, so new ones vanished).
  // isLoading, not isPending: the query is disabled until a chat is chosen.
  const {
    data: serverMessagesNewestFirst,
    isLoading: messagesLoading,
    refetch: refetchMessages,
  } = useGetList<Message>(
    "messages",
    {
      filter: { conversation_id: selectedConvId },
      pagination: { page: 1, perPage: 200 },
      sort: { field: "created_at", order: "DESC" },
    },
    { enabled: Boolean(selectedConvId) },
  );
  const serverMessages = useMemo(
    () => [...(serverMessagesNewestFirst ?? [])].reverse(),
    [serverMessagesNewestFirst],
  );

  const { data: projects = [] } = useGetList<Project>("projects", {
    pagination: { page: 1, perPage: 50 },
    sort: { field: "id", order: "ASC" },
  });

  // Local state for optimistic updates
  const [localConversations, setLocalConversations] =
    useState<Conversation[]>(serverConversations);
  const [localMessages, setLocalMessages] = useState<Message[]>(serverMessages);

  useEffect(() => {
    if (serverConversations.length > 0)
      setLocalConversations(serverConversations);
  }, [serverConversations]);

  useEffect(() => {
    if (serverMessages.length > 0) setLocalMessages(serverMessages);
  }, [serverMessages]);

  // Unread counts and "added to a conversation" arrive in realtime from the
  // user's notification rows.
  const unreadCounts = useChatNotifications(authUserId, {
    onConversationAdded: () => void refetchConversations(),
    onMessage: () => undefined,
  });

  // Fall back to the first conversation the user belongs to when the
  // requested one is not theirs (or no longer exists).
  useEffect(() => {
    if (
      localConversations.length > 0 &&
      !localConversations.some((c) => c.id === selectedConvId)
    ) {
      setSelectedConvId(localConversations[0].id);
    }
  }, [localConversations, selectedConvId]);

  // Real-time synchronization via Supabase Realtime (v2 postgres_changes) + local event bus
  useEffect(() => {
    const handleLocalSync = () => {
      refetchMessages();
      refetchConversations();
    };
    window.addEventListener("group-crm:message-sent", handleLocalSync);
    window.addEventListener("group-crm:mutation", handleLocalSync);

    if (!isSupabaseBackendAvailable()) {
      return () => {
        window.removeEventListener("group-crm:message-sent", handleLocalSync);
        window.removeEventListener("group-crm:mutation", handleLocalSync);
      };
    }

    return () => {
      window.removeEventListener("group-crm:message-sent", handleLocalSync);
      window.removeEventListener("group-crm:mutation", handleLocalSync);
    };
  }, [selectedConvId, refetchMessages, refetchConversations]);

  const uploadFileToStorage = async (
    file: File,
    _conversationId: number,
    tenantId?: number,
  ) => {
    if (!isSupabaseBackendAvailable()) {
      return {
        file_name: file.name,
        file_type: file.type,
        file_size: `${Math.max(0.1, file.size / 1024 / 1024).toFixed(1)} MB`,
      };
    }

    const supabase = getSupabaseClient();
    const pathPrefix =
      tenantId !== undefined && tenantId !== null ? `${tenantId}/` : "";
    const uniqueId = `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
    const fileExt = file.name.split(".").pop() || "";
    const fileName = fileExt ? `${uniqueId}.${fileExt}` : uniqueId;
    const filePath = `${pathPrefix}${fileName}`;

    try {
      const { error: uploadError } = await supabase.storage
        .from(ATTACHMENTS_BUCKET)
        .upload(filePath, file);

      if (uploadError) {
        console.error("Storage upload error", uploadError);
        notify("Failed to upload attachment", { type: "error" });
        return null;
      }

      const { data: signedUrlData, error: signedError } = await supabase.storage
        .from(ATTACHMENTS_BUCKET)
        .createSignedUrl(filePath, 3600);

      if (signedError) {
        console.error("Signed URL error", signedError);
        notify("Failed to generate signed URL", { type: "error" });
        return null;
      }

      const fileUrl = signedUrlData?.signedUrl || "";
      if (!fileUrl) {
        notify("Failed to get attachment URL", { type: "error" });
        return null;
      }

      return {
        file_name: file.name,
        file_type: file.type,
        file_size: `${Math.max(0.1, file.size / 1024 / 1024).toFixed(1)} MB`,
        file_path: filePath,
        file_url: fileUrl,
      };
    } catch (err) {
      console.error("Attachment upload failed", err);
      notify("Attachment upload failed", { type: "error" });
      return null;
    }
  };

  useEffect(() => {
    const cParam = Number(searchParams.get("c"));
    if (cParam && cParam !== selectedConvId) {
      setSelectedConvId(cParam);
    }
  }, [searchParams]);

  const selectConversation = (id: number) => {
    setSelectedConvId(id);
    setSearchParams({ c: id.toString() }, { state: { fromList: true } });
  };

  // Undo the step that opened the chat; a chat opened from a link has none.
  const backToList = () => {
    if (location.state?.fromList) navigate(-1);
    else setSearchParams({}, { replace: true });
  };

  const activeConversation =
    localConversations.find((c) => c.id === selectedConvId) ||
    localConversations[0];

  const handleRealtimeMessage = useCallback(() => {
    void refetchMessages();
  }, [refetchMessages]);

  useRealtimeMessaging(selectedConvId, handleRealtimeMessage);

  const currentMessages = localMessages.filter(
    (m) => m.conversation_id === selectedConvId,
  );

  const conversationsWithUnread = localConversations.map((c) => ({
    ...c,
    unread_count: c.id === selectedConvId ? 0 : (unreadCounts.get(c.id) ?? 0),
  }));

  // Direct conversations are titled with the other person's name.
  const dmIds = useMemo(
    () => localConversations.filter((c) => c.type === "dm").map((c) => c.id),
    [localConversations],
  );
  const { participants: dmParticipants } = useConversationParticipants(dmIds);
  const conversationTitle = (conversation?: Conversation) => {
    if (conversation?.type !== "dm") return conversation?.name || "Team Chat";
    const other = dmParticipants.find(
      (p) => p.conversation_id === conversation.id && p.user_id !== authUserId,
    );
    return other?.displayName || conversation.name || "Direct message";
  };
  const dmPartner = (conversation?: Conversation) =>
    conversation?.type === "dm"
      ? dmParticipants.find(
          (p) =>
            p.conversation_id === conversation.id && p.user_id !== authUserId,
        )
      : undefined;
  // Open DMs by company and person, to reopen one without a server round trip.
  const dmByPartner = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of dmParticipants) {
      if (p.user_id === authUserId) continue;
      const conversation = localConversations.find(
        (c) => c.id === p.conversation_id && c.type === "dm",
      );
      if (conversation) {
        map.set(
          dmPartnerKey(conversation.tenant_id, p.user_id),
          conversation.id,
        );
      }
    }
    return map;
  }, [dmParticipants, localConversations, authUserId]);

  // Filter conversations based on entity and search
  const filteredConversations = conversationsWithUnread.filter((c) => {
    if (companyFilter !== "all") {
      if (
        c.operating_company &&
        c.operating_company !== "group" &&
        c.operating_company !== companyFilter
      ) {
        return false;
      }
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = conversationTitle(c).toLowerCase().includes(q);
      const matchDesc = c.description?.toLowerCase().includes(q);
      return matchName || matchDesc;
    }
    return true;
  });

  const activeRecordLink = discussionRecordLink(activeConversation);

  // Current logged in persona from auth identity
  const currentPersona = useMemo(() => {
    if (!identity)
      return {
        id: 0,
        fullName: "System",
        role: "Employee",
        tenant_ids: ["goldland", "abbadi", "casavera"],
      };
    const sale = identity as any;
    return {
      id: sale.id ?? 0,
      fullName:
        sale.fullName ||
        `${sale.first_name || ""} ${sale.last_name || ""}`.trim() ||
        "Team Member",
      avatar: sale.avatar,
      email: sale.email,
      role: sale.role || (sale.administrator ? "Administrator" : "Employee"),
      title: sale.title || sale.department || "",
      tenants: sale.tenants || ["goldland", "abbadi", "casavera"],
    };
  }, [identity]);

  // Opening a conversation (or receiving messages while it is open) marks
  // its notifications read. Only conversations the caller belongs to are
  // listed (RLS), and only those may be marked read: the default id from the
  // URL can point at a conversation the caller is not a member of, which the
  // database rejects with 403. On a phone showing the list, nothing is read.
  const currentMessageCount = localMessages.filter(
    (m) => m.conversation_id === selectedConvId,
  ).length;
  const isMemberOfSelected = localConversations.some(
    (c) => c.id === selectedConvId,
  );
  useEffect(() => {
    if (
      !authUserId ||
      !selectedConvId ||
      !isMemberOfSelected ||
      !isChatVisible ||
      !isSupabaseBackendAvailable()
    )
      return;
    void markConversationRead(selectedConvId, authUserId);
  }, [
    authUserId,
    selectedConvId,
    isMemberOfSelected,
    isChatVisible,
    currentMessageCount,
  ]);

  const sendMessage = async (
    text: string,
    attachment: StagedAttachment | null,
  ): Promise<boolean> => {
    if (!text && !attachment) return false;

    // Detect project reference tags like #GL-PRJ-2026-001
    const matchTag = text.match(/#(GL|AT|CV)-PRJ-\d{4}-\d{3}/i);
    let linkedProjRef: string | undefined = undefined;
    let linkedProjId: number | undefined = undefined;

    if (matchTag) {
      linkedProjRef = matchTag[0].toUpperCase();
      const found = projects.find(
        (p) => p.reference_no.toUpperCase() === linkedProjRef,
      );
      if (found) linkedProjId = Number(found.id);
    } else if (activeConversation?.project_id) {
      linkedProjId = Number(activeConversation.project_id);
      linkedProjRef = activeConversation.project_name;
    }

    // Fail fast if no authenticated user — never send with a dummy ID
    if (!authUserId) {
      notify("Authentication required to send messages", { type: "error" });
      return false;
    }

    const newMessage: Message = {
      id: Date.now(),
      conversation_id: selectedConvId,
      tenant_id: activeConversation?.tenant_id,
      sender_id: authUserId,
      sender_name: currentPersona.fullName || "Unknown",
      sender_role: currentPersona.role || "Employee",
      body: text,
      reactions: [],
      attachments: attachment
        ? [
            {
              file_name: attachment.file_name,
              file_type: attachment.file_type,
              file_url: attachment.file_url || "",
              file_size: attachment.file_size,
              // The stored path lets a fresh link be made later: the
              // signed URL above expires after an hour.
              ...(attachment.file_path && { file_path: attachment.file_path }),
            },
          ]
        : [],
      project_ref: linkedProjRef,
      project_id: linkedProjId,
      ...(replyTo && { reply_to: replyTo.id }),
      created_at: new Date().toISOString(),
    };

    setReplyTo(null);
    try {
      await persistOptimisticMessage(
        newMessage,
        async (data) => {
          const { data: savedMessage, error } = await getSupabaseClient().rpc(
            "crm_send_message",
            {
              _conversation_id: data.conversation_id,
              _body: data.body,
              _sender_name: data.sender_name,
              _sender_role: data.sender_role,
              _attachments: data.attachments,
              _project_ref: data.project_ref,
              _project_id: data.project_id,
              // Left out unless used, so sending works before the migration.
              ...(data.reply_to && { _reply_to: data.reply_to }),
            },
          );
          if (error) throw error;
          return { data: savedMessage as Message };
        },
        setLocalMessages,
      );
      void refetchMessages();
      return true;
    } catch (error) {
      setReplyTo((current) => current ?? replyTo);
      notify(
        error instanceof Error
          ? error.message
          : "Message could not be saved. Please try again.",
        { type: "error" },
      );
      return false;
    }
  };

  // Attachments open through a fresh short-lived link when the file's path
  // is known; older messages only have the link saved when they were sent.
  const openAttachment = async (attachment: MessageAttachment) => {
    if (!attachment.file_path || !isSupabaseBackendAvailable()) {
      if (attachment.file_url) {
        window.open(attachment.file_url, "_blank", "noopener,noreferrer");
      } else {
        notify(`${attachment.file_name} is not available to open.`, {
          type: "info",
        });
      }
      return;
    }
    // Open the tab now: browsers block tabs opened after an await.
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    const { data, error } = await getSupabaseClient()
      .storage.from(ATTACHMENTS_BUCKET)
      .createSignedUrl(attachment.file_path, 300);
    const url = error ? attachment.file_url : data?.signedUrl;
    if (!url) {
      tab?.close();
      notify(`${attachment.file_name} could not be opened.`, {
        type: "error",
      });
      return;
    }
    if (tab) tab.location.href = url;
    else window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleRetryMessage = async (message: Message) => {
    setLocalMessages((messages) =>
      messages.map((current) =>
        current.id === message.id
          ? { ...current, delivery_status: "pending" }
          : current,
      ),
    );
    const {
      id: _id,
      delivery_status: _status,
      conversation_id,
      tenant_id: _tenant_id,
      sender_id: _sender_id,
      sender_name,
      sender_role,
      body,
      attachments,
      project_ref,
      project_id,
      reply_to,
    } = message;
    try {
      const { data: savedMessage, error } = await getSupabaseClient().rpc(
        "crm_send_message",
        {
          _conversation_id: conversation_id,
          _body: body,
          _sender_name: sender_name,
          _sender_role: sender_role,
          _attachments: attachments,
          _project_ref: project_ref,
          _project_id: project_id,
          ...(reply_to && { _reply_to: reply_to }),
        },
      );
      if (error) throw error;
      setLocalMessages((messages) =>
        messages.map((current) =>
          current.id === message.id
            ? {
                ...current,
                id: (savedMessage as Message).id,
                delivery_status: "sent",
              }
            : current,
        ),
      );
      void refetchMessages();
    } catch (error) {
      setLocalMessages((messages) =>
        messages.map((current) =>
          current.id === message.id
            ? { ...current, delivery_status: "failed" }
            : current,
        ),
      );
      notify(error instanceof Error ? error.message : "Message retry failed.", {
        type: "error",
      });
    }
  };

  const startConversation = async (
    input: CreateConversationInput,
    successMessage: string,
  ) => {
    try {
      const id = await createConversation(input);
      broadcastCrmMutation("conversations");
      await refetchConversations();
      selectConversation(id);
      notify(successMessage, { type: "success" });
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "The conversation could not be created.",
        { type: "error" },
      );
      throw error;
    }
  };

  const handleCreateChannel = (input: CreateConversationInput) =>
    startConversation(input, "Channel created");

  const handleStartDirectMessage = async (tenantId: number, userId: string) => {
    const existing = dmByPartner.get(dmPartnerKey(tenantId, userId));
    if (existing != null) {
      selectConversation(existing);
      return;
    }
    await startConversation(
      { tenantId, type: "dm", participantIds: [userId] },
      "Conversation opened",
    );
  };

  const toggleReaction = async (messageId: number, emoji: string) => {
    if (!isSupabaseBackendAvailable() || !authUserId) return;
    // Show it at once; toggling again puts it back if saving fails.
    const toggleLocally = () =>
      setLocalMessages((prev) =>
        prev.map((msg) =>
          msg.id === messageId
            ? {
                ...msg,
                reactions: applyReaction(
                  msg.reactions ?? [],
                  emoji,
                  authUserId,
                ),
              }
            : msg,
        ),
      );
    toggleLocally();
    try {
      const reactions = await toggleMessageReaction(messageId, emoji);
      setLocalMessages((prev) =>
        prev.map((msg) => (msg.id === messageId ? { ...msg, reactions } : msg)),
      );
    } catch (error) {
      toggleLocally();
      notify(
        error instanceof Error ? error.message : "Reaction could not be saved",
        { type: "error" },
      );
    }
  };

  const getCompanyBadge = (comp?: string) => {
    switch (comp) {
      case "goldland":
        return (
          <Badge
            variant="outline"
            className="text-[10px] bg-amber-500/10 text-amber-500 border-amber-500/20"
          >
            GL · Goldland
          </Badge>
        );
      case "abbadi":
        return (
          <Badge
            variant="outline"
            className="text-[10px] bg-blue-500/10 text-blue-400 border-blue-500/20"
          >
            AT · Abbadi Tech
          </Badge>
        );
      case "casavera":
        return (
          <Badge
            variant="outline"
            className="text-[10px] bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
          >
            CV · Casavera
          </Badge>
        );
      default:
        return (
          <Badge
            variant="outline"
            className="text-[10px] bg-slate-500/10 text-slate-400 border-slate-500/20"
          >
            Group
          </Badge>
        );
    }
  };

  if (conversationsPending) return <ChatSkeleton />;

  const conversationTypeIcon =
    activeConversation?.type === "project" ? (
      <FolderKanban className="w-5 h-5" />
    ) : activeConversation?.type === "lead" ? (
      <Handshake className="w-5 h-5" />
    ) : activeConversation?.type === "dm" ? (
      <User className="w-5 h-5" />
    ) : (
      <Hash className="w-5 h-5" />
    );

  // A placeholder wraps (and looks cut off) when a chat name is long.
  const activeTitle = conversationTitle(activeConversation);
  const composerPlaceholder =
    activeTitle.length > 24
      ? "Write a message"
      : `Message ${activeConversation?.type === "channel" ? "#" : ""}${activeTitle}`;

  const emptyThread =
    activeConversation && activeRecordLink ? (
      <>
        <Hash className="w-10 h-10 stroke-1 opacity-50" />
        <p className="font-semibold text-sm">
          This chat was created to discuss {activeRecordLink.noun}{" "}
          {discussionSubject(activeConversation)}
        </p>
        <p className="text-xs max-w-sm">
          Everyone working on it is a member and is notified of new messages.
          Share updates here instead of a separate group.
        </p>
      </>
    ) : activeConversation?.type === "dm" ? (
      <>
        <MessageSquarePlus className="w-10 h-10 stroke-1 opacity-50" />
        <p className="font-semibold text-sm">
          Say hello to {conversationTitle(activeConversation)}
        </p>
        <p className="text-xs max-w-sm">
          Only the two of you can see this conversation.
        </p>
      </>
    ) : (
      <>
        <Hash className="w-10 h-10 stroke-1 opacity-50" />
        <p className="font-semibold text-sm">
          Welcome to #{activeConversation?.name}
        </p>
        <p className="text-xs max-w-sm">
          This is the start of the conversation. Send the first update!
        </p>
      </>
    );

  const hasFiles = (e: React.DragEvent) =>
    Array.from(e.dataTransfer.types).includes("Files");

  return (
    <div className="w-full h-[calc(100dvh-11rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] md:h-[calc(100vh-5rem)] flex flex-col md:pb-4">
      {/* A phone held sideways has no height to spare for the title. */}
      <div className="hidden md:block [@media(max-height:500px)]:hidden">
        <PageTitle
          title="Messages"
          subtitle="Talk with your team in channels, project rooms and direct messages."
        />
      </div>

      <div className="flex-1 flex flex-col md:flex-row gap-4 pt-1 min-h-0 w-full overflow-hidden">
        <ConversationList
          className={showMobileChat ? "hidden md:flex" : "flex"}
          conversations={filteredConversations}
          selectedId={selectedConvId}
          onSelect={selectConversation}
          titleOf={conversationTitle}
          search={searchQuery}
          onSearchChange={setSearchQuery}
          companyFilter={companyFilter}
          onCompanyFilterChange={setCompanyFilter}
          onNewDirectMessage={() => setIsNewDmOpen(true)}
          onNewChannel={() => setIsNewChannelModalOpen(true)}
        />

        {/* Active chat */}
        <section
          aria-label="Conversation"
          className={`${showMobileChat ? "flex" : "hidden md:flex"} relative flex-1 min-w-0 flex-col rounded-2xl border border-border/70 bg-card overflow-hidden min-h-0 shadow-sm`}
          onDragOver={(e) => {
            if (!activeConversation || !hasFiles(e)) return;
            e.preventDefault();
            setIsDraggingFile(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null))
              setIsDraggingFile(false);
          }}
          onDrop={(e) => {
            if (!hasFiles(e)) return;
            e.preventDefault();
            setIsDraggingFile(false);
            const file = e.dataTransfer.files?.[0];
            if (file) composerRef.current?.attachFile(file);
          }}
        >
          {!activeConversation ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
              <MessageSquarePlus className="size-10 stroke-1 text-muted-foreground" />
              <p className="text-sm font-semibold text-foreground">
                No chats yet
              </p>
              <p className="max-w-xs text-xs text-muted-foreground">
                Message a colleague to start a conversation. Channels you are
                added to appear on the left.
              </p>
              <Button size="sm" onClick={() => setIsNewDmOpen(true)}>
                Message a colleague
              </Button>
            </div>
          ) : (
            <>
              {/* Header: one row on every screen size; actions collapse to
                  labelled icon buttons on narrow screens. */}
              <div className="p-3 sm:p-4 border-b border-border/70 flex items-center justify-between gap-2 bg-muted/20">
                <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
                  <button
                    type="button"
                    onClick={backToList}
                    aria-label="Back to conversations"
                    className="md:hidden relative z-10 inline-flex size-11 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground shrink-0 touch-manipulation"
                    title="Back to chats"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>

                  <div className="hidden sm:flex w-10 h-10 rounded-2xl bg-primary/10 text-primary items-center justify-center shrink-0">
                    {conversationTypeIcon}
                  </div>

                  <div className="min-w-0">
                    <div className="flex min-w-0 items-center gap-2">
                      <h2 className="truncate text-base font-bold text-foreground">
                        {conversationTitle(activeConversation)}
                      </h2>
                      <span className="hidden shrink-0 sm:inline-flex">
                        {getCompanyBadge(activeConversation.operating_company)}
                      </span>
                    </div>
                    {activeRecordLink ? (
                      <p className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                        <span className="truncate">
                          {activeRecordLink.noun === "lead"
                            ? "Lead discussion"
                            : "Project discussion"}
                        </span>
                        <span aria-hidden="true">·</span>
                        <Link
                          to={activeRecordLink.to}
                          className="inline-flex shrink-0 items-center font-medium text-primary hover:underline"
                        >
                          {activeRecordLink.label}
                          <ChevronRight
                            className="size-3.5"
                            aria-hidden="true"
                          />
                        </Link>
                      </p>
                    ) : (
                      <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
                        {activeConversation.type === "dm"
                          ? dmPartner(activeConversation)?.email ||
                            "Private conversation"
                          : activeConversation.description ||
                            "Team conversation"}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsMembersOpen(true)}
                    className={HEADER_ACTION_CLASS}
                    aria-label="Members"
                    title="Members"
                  >
                    <Users className="w-4 h-4" />
                    <span className="hidden xl:inline">Members</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleStartInstantCall("audio")}
                    className={HEADER_ACTION_CLASS}
                    aria-label="Start voice call"
                    title="Start voice call"
                  >
                    <Phone className="w-4 h-4 text-emerald-500" />
                    <span className="hidden xl:inline">Voice call</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleStartInstantCall("video")}
                    className={HEADER_ACTION_CLASS}
                    aria-label="Start video call"
                    title="Start video call"
                  >
                    <Video className="w-4 h-4 text-primary" />
                    <span className="hidden xl:inline">Video call</span>
                  </Button>
                  {activeConversation.project_id && !activeRecordLink && (
                    <Button
                      variant="outline"
                      className={`${HEADER_ACTION_CLASS} text-primary border-primary/30 hover:bg-primary/10 font-bold`}
                      aria-label={`Open project ${activeConversation.project_name ?? ""}`.trim()}
                      title={`Open project (${activeConversation.project_name})`}
                      nativeButton={false}
                      render={
                        <Link
                          to={`/projects/${activeConversation.project_id}/show`}
                        />
                      }
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span className="hidden xl:inline">Project</span>
                    </Button>
                  )}
                </div>
              </div>

              <MessageThread
                // Hidden on a phone showing the list, where it cannot scroll:
                // start afresh when shown, at the latest message.
                key={isChatVisible ? "shown" : "hidden"}
                conversationId={selectedConvId}
                messages={currentMessages}
                isLoading={messagesLoading}
                authUserId={authUserId}
                emptyState={emptyThread}
                onToggleReaction={(id, key) => void toggleReaction(id, key)}
                onRetry={(message) => void handleRetryMessage(message)}
                onOpenAttachment={(attachment) =>
                  void openAttachment(attachment)
                }
                onReply={(message) => {
                  setReplyTo(message);
                  composerRef.current?.focus();
                }}
                onEdit={(message) =>
                  setMessageChange({ kind: "edit", message })
                }
                onDelete={(message) =>
                  setMessageChange({ kind: "delete", message })
                }
              />

              <MessageComposer
                ref={composerRef}
                conversationId={selectedConvId}
                placeholder={composerPlaceholder}
                projects={projects}
                onSend={sendMessage}
                replyTo={replyTo}
                onCancelReply={() => setReplyTo(null)}
                onUpload={(file) =>
                  uploadFileToStorage(
                    file,
                    selectedConvId,
                    activeConversation.tenant_id,
                  )
                }
              />

              {isDraggingFile && (
                <div className="pointer-events-none absolute inset-2 z-20 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary bg-primary/10 text-sm font-semibold text-foreground backdrop-blur-[1px]">
                  <Upload className="size-6 text-primary" />
                  Drop to attach to this chat
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {messageChange && (
        <MessageChangeDialog
          change={messageChange}
          onClose={() => setMessageChange(null)}
          onSaved={() => void refetchMessages()}
        />
      )}

      {/* New Channel Modal */}
      <NewChannelModal
        isOpen={isNewChannelModalOpen}
        onClose={() => setIsNewChannelModalOpen(false)}
        projects={projects}
        currentUserId={authUserId}
        onCreateChannel={handleCreateChannel}
      />

      <NewDirectMessageDialog
        open={isNewDmOpen}
        onOpenChange={setIsNewDmOpen}
        currentUserId={authUserId}
        hasConversationWith={(tenantId, userId) =>
          dmByPartner.has(dmPartnerKey(tenantId, userId))
        }
        onStart={handleStartDirectMessage}
      />

      {activeConversation && authUserId && (
        <ConversationMembersDialog
          conversation={activeConversation}
          currentUserId={authUserId}
          isAdministrator={currentPersona.role === "Administrator"}
          open={isMembersOpen}
          onOpenChange={setIsMembersOpen}
          onLeft={() => void refetchConversations()}
        />
      )}

      {/* LiveKit Instant Call Modal */}
      <Dialog
        // A stray click outside must not drop the call.
        disablePointerDismissal
        open={Boolean(activeCall)}
        onOpenChange={(open) => {
          if (!open) setActiveCall(null);
        }}
      >
        <DialogContent className={CALL_DIALOG_CLASS}>
          {activeCall && (
            <LazyMeetingPanel
              meeting={activeCall.meeting}
              mode={activeCall.mode}
              // The caller started this call, so they host it.
              canModerate
              onEndCall={() => setActiveCall(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};
