import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { Link, useSearchParams } from "react-router";
import { useGetList, useCreate, useNotify, useGetIdentity } from "ra-core";
import {
  Hash,
  Send,
  Paperclip,
  FolderKanban,
  Handshake,
  ChevronRight,
  ExternalLink,
  Plus,
  Search,
  Users,
  Download,
  FileText,
  User,
  ArrowRight,
  ArrowLeft,
  ThumbsUp,
  Heart,
  Check,
  Star,
  X,
  Phone,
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
import {
  byLatestActivity,
  dmPartnerKey,
  memberInitials,
} from "./directMessages";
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
import { AttachProjectModal } from "./AttachProjectModal";
import { discussionRecordLink, discussionSubject } from "./discussionLinks";
import { MeetingPanel } from "../meetings/MeetingPanel";
import type { Conversation, Meeting, Message, Project } from "../types";
import { persistOptimisticMessage } from "./persistMessage";
import { getAuthUserId } from "../providers/commons/canAccess";
import { CALL_DIALOG_CLASS } from "../meetings/callDialog";
import { ChatSkeleton, MessageListSkeleton } from "../misc/Skeletons";

/** Icon-only on phones and tablets (44px tap target), labelled from xl. */
const HEADER_ACTION_CLASS =
  "size-11 p-0 text-xs xl:size-auto xl:h-8 xl:px-3 gap-1.5";

export const MessengerPage = () => {
  const notify = useNotify();
  const [create] = useCreate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { identity } = useGetIdentity();
  const authUserId = getAuthUserId(identity);

  // Active channel id from URL query or default to 1
  const initialConvId = Number(searchParams.get("c")) || 1;
  const [selectedConvId, setSelectedConvId] = useState<number>(initialConvId);
  const [showMobileChat, setShowMobileChat] = useState<boolean>(true);

  const [companyFilter, setCompanyFilter] = useState<
    "all" | "goldland" | "abbadi" | "casavera"
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [inputText, setInputText] = useState("");
  const [isNewChannelModalOpen, setIsNewChannelModalOpen] = useState(false);
  const [isNewDmOpen, setIsNewDmOpen] = useState(false);
  const [isMembersOpen, setIsMembersOpen] = useState(false);
  const [isAttachProjectModalOpen, setIsAttachProjectModalOpen] =
    useState(false);
  const [stagedAttachment, setStagedAttachment] = useState<{
    file_name: string;
    file_type: string;
    file_size: string;
    file_path?: string;
    file_url?: string;
  } | null>(null);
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

  const messagesEndRef = useRef<HTMLDivElement>(null);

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

  const fileInputRef = useRef<HTMLInputElement>(null);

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
    setShowMobileChat(true);
    setSearchParams({ c: id.toString() });
  };

  // Scroll to bottom when conversation or message changes
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [selectedConvId, localMessages.length]);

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

  const channelsList = filteredConversations.filter(
    (c) => c.type === "channel",
  );
  const projectChatsList = filteredConversations.filter(
    (c) => c.type === "project",
  );
  const dmChatsList = filteredConversations
    .filter((c) => c.type === "dm")
    .sort(byLatestActivity);
  const leadChatsList = filteredConversations.filter((c) => c.type === "lead");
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
  // database rejects with 403.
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
      !isSupabaseBackendAvailable()
    )
      return;
    void markConversationRead(selectedConvId, authUserId);
  }, [authUserId, selectedConvId, isMemberOfSelected, currentMessageCount]);

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim() && !stagedAttachment) return;

    // Detect project reference tags like #GL-PRJ-2026-001
    const matchTag = inputText.match(/#(GL|AT|CV)-PRJ-\d{4}-\d{3}/i);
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
      return;
    }

    const newMessage: Message = {
      id: Date.now(),
      conversation_id: selectedConvId,
      tenant_id: activeConversation?.tenant_id,
      sender_id: authUserId,
      sender_name: currentPersona.fullName || "Unknown",
      sender_role: currentPersona.role || "Employee",
      body: inputText.trim(),
      reactions: [],
      attachments: stagedAttachment
        ? [
            {
              file_name: stagedAttachment.file_name,
              file_type: stagedAttachment.file_type,
              file_url: stagedAttachment.file_url || "",
              file_size: stagedAttachment.file_size,
            },
          ]
        : [],
      project_ref: linkedProjRef,
      project_id: linkedProjId,
      created_at: new Date().toISOString(),
    };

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
            },
          );
          if (error) throw error;
          return { data: savedMessage as Message };
        },
        setLocalMessages,
      );
      setInputText("");
      setStagedAttachment(null);
      void refetchMessages();
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "Message could not be saved. Please try again.",
        { type: "error" },
      );
    }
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
    } = message;
    try {
      const { data: _savedMessage, error } = await getSupabaseClient().rpc(
        "crm_send_message",
        {
          _conversation_id: conversation_id,
          _body: body,
          _sender_name: sender_name,
          _sender_role: sender_role,
          _attachments: attachments,
          _project_ref: project_ref,
          _project_id: project_id,
        },
      );
      if (error) throw error;
      setLocalMessages((messages) =>
        messages.map((current) =>
          current.id === message.id
            ? { ...current, delivery_status: "sent" }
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
    if (!isSupabaseBackendAvailable()) return;
    try {
      const reactions = await toggleMessageReaction(messageId, emoji);
      setLocalMessages((prev) =>
        prev.map((msg) => (msg.id === messageId ? { ...msg, reactions } : msg)),
      );
    } catch (error) {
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

  return (
    <div className="w-full h-[calc(100vh-5rem)] flex flex-col pb-4">
      {/* Top Banner Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/80">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight md:text-2xl text-foreground">
            <Users className="w-5 h-5 text-primary" />
            Group Team Messenger & Project Rooms
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Internal departmental coordination, site issue channels, and 1-on-1
            team messaging.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Company filter */}
          <div className="flex max-w-full items-center gap-1 overflow-x-auto no-scrollbar p-1 bg-muted/40 rounded-xl border border-border text-xs">
            {(["all", "goldland", "abbadi", "casavera"] as const).map(
              (comp) => (
                <button
                  key={comp}
                  type="button"
                  onClick={() => setCompanyFilter(comp)}
                  className={`shrink-0 whitespace-nowrap px-3 py-1 font-semibold rounded-lg capitalize transition-colors ${
                    companyFilter === comp
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {comp === "all"
                    ? "All Channels"
                    : comp === "goldland"
                      ? "Goldland"
                      : comp === "abbadi"
                        ? "Abbadi"
                        : "Casavera"}
                </button>
              ),
            )}
          </div>

          <Button
            size="sm"
            onClick={() => setIsNewChannelModalOpen(true)}
            className="text-xs flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            New Channel
          </Button>
        </div>
      </div>

      {/* Main Two-Column Messenger Body */}
      <div className="flex-1 flex flex-col md:flex-row gap-4 pt-3 min-h-0 w-full overflow-hidden">
        {/* Left Sidebar: Channels & DMs */}
        <div
          className={`${showMobileChat ? "hidden md:flex" : "flex"} w-full md:w-72 lg:w-80 shrink-0 flex-col rounded-2xl border border-border/70 bg-card/60 backdrop-blur-sm overflow-hidden min-h-0 shadow-sm`}
        >
          {/* Search channel */}
          <div className="p-3 border-b border-border/60">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
              <input
                type="text"
                placeholder="Search channels or DMs..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl bg-background border border-border text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
          </div>

          {/* Channels & DM scrollable container */}
          <div className="flex-1 overflow-y-auto p-2 space-y-4 text-xs scrollbar-thin">
            {/* 1. Departmental Channels */}
            <div className="space-y-1">
              <span className="px-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground/80 flex items-center justify-between">
                <span>Channels</span>
                <span>{channelsList.length}</span>
              </span>
              <div className="space-y-0.5 pt-1">
                {channelsList.map((chan) => {
                  const isSelected = chan.id === selectedConvId;
                  return (
                    <button
                      key={chan.id}
                      type="button"
                      onClick={() => selectConversation(chan.id)}
                      className={`w-full text-left px-2.5 py-2 rounded-xl transition-all flex items-center justify-between gap-2 ${
                        isSelected
                          ? "bg-primary text-primary-foreground font-bold shadow-sm"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                      }`}
                    >
                      <div className="flex items-center gap-2 truncate">
                        <Hash className="w-3.5 h-3.5 shrink-0 opacity-70" />
                        <span className="truncate">{chan.name}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {chan.unread_count > 0 && !isSelected && (
                          <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-primary text-primary-foreground font-bold">
                            {chan.unread_count}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Project Site Threads */}
            <div className="space-y-1">
              <span className="px-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground/80 flex items-center justify-between">
                <span>Project Rooms</span>
                <span>{projectChatsList.length}</span>
              </span>
              <div className="space-y-0.5 pt-1">
                {projectChatsList.map((projChan) => {
                  const isSelected = projChan.id === selectedConvId;
                  return (
                    <button
                      key={projChan.id}
                      type="button"
                      onClick={() => selectConversation(projChan.id)}
                      className={`w-full text-left px-2.5 py-2 rounded-xl transition-all flex items-center justify-between gap-2 ${
                        isSelected
                          ? "bg-primary text-primary-foreground font-bold shadow-sm"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                      }`}
                    >
                      <div className="flex items-center gap-2 truncate">
                        <FolderKanban className="w-3.5 h-3.5 shrink-0 opacity-70" />
                        <span className="truncate">{projChan.name}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {projChan.unread_count > 0 && !isSelected && (
                          <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-500 text-white font-bold">
                            {projChan.unread_count}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Lead discussions: one chat per lead, opened from the lead page */}
            {leadChatsList.length > 0 && (
              <div className="space-y-1">
                <span className="px-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground/80 flex items-center justify-between">
                  <span>Lead discussions</span>
                  <span>{leadChatsList.length}</span>
                </span>
                <div className="space-y-0.5 pt-1">
                  {leadChatsList.map((leadChat) => {
                    const isSelected = leadChat.id === selectedConvId;
                    return (
                      <button
                        key={leadChat.id}
                        type="button"
                        onClick={() => selectConversation(leadChat.id)}
                        className={`w-full text-left px-2.5 py-2 rounded-xl transition-all flex items-center justify-between gap-2 ${
                          isSelected
                            ? "bg-primary text-primary-foreground font-bold shadow-sm"
                            : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                        }`}
                      >
                        <div className="flex items-center gap-2 truncate">
                          <Handshake className="w-3.5 h-3.5 shrink-0 opacity-70" />
                          <span className="truncate">{leadChat.name}</span>
                        </div>
                        {leadChat.unread_count > 0 && !isSelected && (
                          <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-primary text-primary-foreground font-bold">
                            {leadChat.unread_count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 3. Direct Messages */}
            <div className="space-y-1">
              <span className="px-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground/80 flex items-center justify-between">
                <span>Direct Messages</span>
                <button
                  type="button"
                  onClick={() => setIsNewDmOpen(true)}
                  aria-label="New direct message"
                  className="p-0.5 rounded hover:bg-muted hover:text-foreground"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </span>
              <div className="space-y-0.5 pt-1">
                {dmChatsList.map((dm) => {
                  const isSelected = dm.id === selectedConvId;
                  return (
                    <button
                      key={dm.id}
                      type="button"
                      onClick={() => selectConversation(dm.id)}
                      className={`w-full text-left px-2.5 py-2 rounded-xl transition-all flex items-center justify-between gap-2 ${
                        isSelected
                          ? "bg-primary text-primary-foreground font-bold shadow-sm"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                      }`}
                    >
                      <div className="flex items-center gap-2 truncate">
                        <div
                          className="w-6 h-6 rounded-full bg-primary/20 text-primary flex items-center justify-center font-bold text-[10px] shrink-0"
                          aria-hidden="true"
                        >
                          {memberInitials(conversationTitle(dm))}
                        </div>
                        <span className="truncate">
                          {conversationTitle(dm)}
                        </span>
                      </div>
                      {dm.unread_count > 0 && !isSelected && (
                        <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-primary text-primary-foreground font-bold">
                          {dm.unread_count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Right Active Chat Pane */}
        <div
          className={`${showMobileChat ? "flex" : "hidden md:flex"} flex-1 min-w-0 flex-col rounded-2xl border border-border/70 bg-card overflow-hidden min-h-0 shadow-sm`}
        >
          {/* Active Chat Header: one row on every screen size; actions
              collapse to labelled icon buttons on narrow screens. */}
          <div className="p-3 sm:p-4 border-b border-border/70 flex items-center justify-between gap-2 bg-muted/20">
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
              {/* Mobile Back Button */}
              <button
                type="button"
                onClick={() => setShowMobileChat(false)}
                aria-label="Back to conversations"
                className="md:hidden relative z-10 inline-flex size-11 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground shrink-0 touch-manipulation"
                title="Back to Channels"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>

              <div className="hidden sm:flex w-10 h-10 rounded-2xl bg-primary/10 text-primary items-center justify-center shrink-0">
                {activeConversation?.type === "project" ? (
                  <FolderKanban className="w-5 h-5" />
                ) : activeConversation?.type === "lead" ? (
                  <Handshake className="w-5 h-5" />
                ) : activeConversation?.type === "dm" ? (
                  <User className="w-5 h-5" />
                ) : (
                  <Hash className="w-5 h-5" />
                )}
              </div>

              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-2">
                  <h2 className="truncate text-base font-bold text-foreground">
                    {conversationTitle(activeConversation)}
                  </h2>
                  <span className="hidden shrink-0 sm:inline-flex">
                    {getCompanyBadge(activeConversation?.operating_company)}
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
                      <ChevronRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
                    {activeConversation?.type === "dm"
                      ? dmPartner(activeConversation)?.email ||
                        "Private conversation"
                      : activeConversation?.description ||
                        "Active team discussion thread."}
                  </p>
                )}
              </div>
            </div>

            {/* Call & Project Hub Actions */}
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {activeConversation && (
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
              )}
              <Button
                type="button"
                variant="outline"
                onClick={() => handleStartInstantCall("audio")}
                className={HEADER_ACTION_CLASS}
                aria-label="Start voice call"
                title="Start Voice Call"
              >
                <Phone className="w-4 h-4 text-emerald-500" />
                <span className="hidden xl:inline">Voice Call</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={() => handleStartInstantCall("video")}
                className={HEADER_ACTION_CLASS}
                aria-label="Start video call"
                title="Start Video Meeting"
              >
                <Video className="w-4 h-4 text-primary" />
                <span className="hidden xl:inline">Video Call</span>
              </Button>

              {activeConversation?.project_id && !activeRecordLink && (
                <Button
                  variant="outline"
                  className={`${HEADER_ACTION_CLASS} text-primary border-primary/30 hover:bg-primary/10 font-bold`}
                  aria-label={`Open project ${activeConversation.project_name ?? ""}`.trim()}
                  title={`View Project Hub (${activeConversation.project_name})`}
                  nativeButton={false}
                  render={
                    <Link
                      to={`/projects/${activeConversation.project_id}/show`}
                    />
                  }
                >
                  <ExternalLink className="w-4 h-4" />
                  <span className="hidden xl:inline">Project Hub</span>
                </Button>
              )}
            </div>
          </div>

          {/* Messages Scroll Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs scrollbar-thin">
            {messagesLoading && currentMessages.length === 0 ? (
              <MessageListSkeleton />
            ) : currentMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 text-muted-foreground space-y-2">
                <Hash className="w-10 h-10 stroke-1 opacity-50" />
                {activeConversation && activeRecordLink ? (
                  <>
                    <p className="font-semibold text-sm">
                      This chat was created to discuss {activeRecordLink.noun}{" "}
                      {discussionSubject(activeConversation)}
                    </p>
                    <p className="text-xs max-w-sm">
                      Everyone working on it is a member and is notified of new
                      messages. Share updates here instead of a separate group.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-semibold text-sm">
                      Welcome to #{activeConversation?.name}
                    </p>
                    <p className="text-xs max-w-sm">
                      This is the start of the #{activeConversation?.name}{" "}
                      conversation. Send the first update!
                    </p>
                  </>
                )}
              </div>
            ) : (
              currentMessages.map((msg, index) => {
                const prevMsg = currentMessages[index - 1];
                const showDateHeader =
                  !prevMsg ||
                  new Date(prevMsg.created_at).toDateString() !==
                    new Date(msg.created_at).toDateString();

                return (
                  <div key={msg.id} className="space-y-3">
                    {showDateHeader && (
                      <div className="flex items-center justify-center my-3">
                        <span className="px-3 py-1 rounded-full text-[10px] font-semibold bg-muted/60 text-muted-foreground border border-border/50">
                          {new Date(msg.created_at).toLocaleDateString(
                            "en-AE",
                            {
                              weekday: "short",
                              month: "short",
                              day: "numeric",
                            },
                          )}
                        </span>
                      </div>
                    )}

                    <div className="flex items-start gap-3 group">
                      <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs shrink-0 ring-2 ring-primary/20">
                        {msg.sender_name?.slice(0, 1) || "U"}
                      </div>

                      <div className="flex-1 space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-foreground">
                            {msg.sender_name || "Team Member"}
                          </span>
                          {msg.sender_role && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-muted/70 text-muted-foreground font-medium">
                              {msg.sender_role}
                            </span>
                          )}
                          <span className="text-[10px] text-muted-foreground/70 tabular-nums ml-auto">
                            {new Date(msg.created_at).toLocaleTimeString(
                              "en-AE",
                              {
                                hour: "2-digit",
                                minute: "2-digit",
                              },
                            )}
                          </span>
                        </div>

                        {/* Message body */}
                        <div className="p-3 rounded-2xl bg-muted/25 border border-border/50 text-foreground leading-relaxed text-xs">
                          {msg.body}

                          {/* Clickable project tag link */}
                          {msg.project_ref && msg.project_id && (
                            <div className="mt-2.5 pt-2 border-t border-border/40 flex items-center justify-between">
                              <span className="inline-flex items-center gap-1 tracking-wide tabular-nums text-[11px] font-bold text-primary">
                                <FolderKanban className="w-3 h-3" />
                                {msg.project_ref}
                              </span>
                              <Link
                                to={`/projects/${msg.project_id}/show`}
                                className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline font-semibold"
                              >
                                Jump to Project Hub{" "}
                                <ArrowRight className="w-3 h-3" />
                              </Link>
                            </div>
                          )}
                        </div>

                        {msg.delivery_status &&
                          msg.delivery_status !== "sent" && (
                            <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                              <span>
                                {msg.delivery_status === "pending"
                                  ? "Sending…"
                                  : "Could not send"}
                              </span>
                              {msg.delivery_status === "failed" && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-6 px-2 text-[10px]"
                                  onClick={() => void handleRetryMessage(msg)}
                                >
                                  Retry
                                </Button>
                              )}
                            </div>
                          )}

                        {/* Attachments Card */}
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="space-y-1 pt-1">
                            {msg.attachments.map((att, i) => (
                              <div
                                key={i}
                                className="p-2.5 rounded-xl border border-border/70 bg-background/80 flex items-center justify-between gap-3 max-w-sm"
                              >
                                <div className="flex items-center gap-2 truncate">
                                  <FileText className="w-4 h-4 text-primary shrink-0" />
                                  <div className="truncate">
                                    <p className="font-semibold text-xs truncate text-foreground">
                                      {att.file_name}
                                    </p>
                                    {att.file_size && (
                                      <span className="text-[10px] text-muted-foreground tabular-nums">
                                        {att.file_size}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 w-7 p-0 shrink-0"
                                  onClick={() => {
                                    const url = (att as { file_url?: string })
                                      .file_url;
                                    if (url) {
                                      window.open(
                                        url,
                                        "_blank",
                                        "noopener,noreferrer",
                                      );
                                    } else {
                                      notify(
                                        `Downloading ${att.file_name}...`,
                                        {
                                          type: "info",
                                        },
                                      );
                                    }
                                  }}
                                >
                                  <Download className="w-3.5 h-3.5 text-muted-foreground hover:text-foreground" />
                                </Button>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Reactions bar */}
                        <div className="flex items-center gap-1 pt-1">
                          {msg.reactions &&
                            msg.reactions.map((react, i) => {
                              const userHasReacted = react.users
                                .map(String)
                                .includes(authUserId ?? "");
                              return (
                                <button
                                  key={i}
                                  type="button"
                                  onClick={() =>
                                    toggleReaction(msg.id, react.emoji)
                                  }
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border transition-colors ${
                                    userHasReacted
                                      ? "bg-primary/15 border-primary text-primary font-bold"
                                      : "bg-muted/40 border-border/60 text-muted-foreground hover:bg-muted"
                                  }`}
                                >
                                  {react.emoji === "like" ? (
                                    <ThumbsUp className="w-3 h-3 text-primary" />
                                  ) : react.emoji === "love" ? (
                                    <Heart className="w-3 h-3 text-rose-500" />
                                  ) : react.emoji === "check" ? (
                                    <Check className="w-3 h-3 text-emerald-500" />
                                  ) : (
                                    <Star className="w-3 h-3 text-amber-500" />
                                  )}
                                  <span>{react.count}</span>
                                </button>
                              );
                            })}

                          {/* Quick Add Reaction Popover triggers */}
                          <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5 ml-1">
                            {[
                              { key: "like", icon: ThumbsUp, label: "Like" },
                              { key: "check", icon: Check, label: "Check" },
                              { key: "star", icon: Star, label: "Star" },
                              { key: "love", icon: Heart, label: "Love" },
                            ].map((item) => (
                              <button
                                key={item.key}
                                type="button"
                                title={item.label}
                                onClick={() => toggleReaction(msg.id, item.key)}
                                className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                              >
                                <item.icon className="w-3 h-3" />
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Composer / Input Area */}
          <div className="p-3 border-t border-border/70 bg-muted/10 space-y-2">
            {stagedAttachment && (
              <div className="flex items-center justify-between p-2 rounded-xl bg-primary/10 border border-primary/30 text-xs">
                <span className="flex items-center gap-1.5 font-medium text-foreground">
                  <FileText className="w-3.5 h-3.5 text-primary" />
                  Attachment: <strong>{stagedAttachment.file_name}</strong> (
                  {stagedAttachment.file_size})
                </span>
                <button
                  type="button"
                  onClick={() => setStagedAttachment(null)}
                  className="text-muted-foreground hover:text-foreground p-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <form onSubmit={handleSendMessage} className="space-y-2">
              <div className="relative">
                <textarea
                  rows={2}
                  placeholder={`Message #${activeConversation?.name || "chat"} (Enter to send, Shift+Enter for new line)...`}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  className="w-full p-3 pr-12 rounded-xl bg-background border border-border text-foreground text-xs placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-primary resize-none"
                />

                <Button
                  type="submit"
                  size="sm"
                  className="absolute right-2.5 bottom-3 h-8 w-8 p-0 rounded-lg shadow-sm"
                  disabled={!inputText.trim() && !stagedAttachment}
                >
                  <Send className="w-4 h-4" />
                </Button>
              </div>

              {/* Action Toolbar */}
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-1">
                  {/* Link Project button */}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsAttachProjectModalOpen(true)}
                    className="h-7 text-xs flex items-center gap-1 text-muted-foreground hover:text-foreground"
                  >
                    <FolderKanban className="w-3.5 h-3.5 text-primary" />
                    Link Project
                  </Button>

                  {/* Attach Document */}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-7 text-xs flex items-center gap-1 text-muted-foreground hover:text-foreground"
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    Attach File
                  </Button>
                  <input
                    type="file"
                    ref={fileInputRef}
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target?.files?.[0];
                      if (!file) return;
                      const uploadResult = await uploadFileToStorage(
                        file,
                        selectedConvId,
                        activeConversation?.tenant_id,
                      );
                      if (uploadResult) {
                        setStagedAttachment(uploadResult);
                        notify(`Attached ${uploadResult.file_name}`, {
                          type: "info",
                        });
                      }
                      e.target.value = "";
                    }}
                  />
                </div>

                <span className="text-[11px] text-muted-foreground">
                  Posting as{" "}
                  <strong>
                    {currentPersona.fullName ||
                      currentPersona.email ||
                      "Unknown"}
                  </strong>
                </span>
              </div>
            </form>
          </div>
        </div>
      </div>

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

      {/* Attach Project Modal */}
      <AttachProjectModal
        isOpen={isAttachProjectModalOpen}
        onClose={() => setIsAttachProjectModalOpen(false)}
        projects={projects}
        onSelectProject={(proj) => {
          setInputText((prev) =>
            prev ? `${prev} #${proj.reference_no}` : `#${proj.reference_no} `,
          );
        }}
      />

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
            <MeetingPanel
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
