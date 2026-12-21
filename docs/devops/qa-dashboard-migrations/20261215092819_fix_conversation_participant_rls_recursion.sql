-- Recovered from the QA migration ledger: applied from the Supabase dashboard
-- on 20261215 and never committed. Kept so the repo history matches the database.

CREATE OR REPLACE FUNCTION public.crm_is_conversation_participant(
  _conversation_id bigint,
  _user_id uuid DEFAULT auth.uid()
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT _user_id IS NOT NULL
    AND _user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.conversation_participants cp
      WHERE cp.conversation_id = _conversation_id
        AND cp.user_id = _user_id
        AND cp.left_at IS NULL
    );
$$;
REVOKE ALL ON FUNCTION public.crm_is_conversation_participant(bigint,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_is_conversation_participant(bigint,uuid) TO authenticated;

DROP POLICY conversation_participants_read_members ON public.conversation_participants;
CREATE POLICY conversation_participants_read_members
ON public.conversation_participants FOR SELECT TO authenticated
USING (public.crm_is_conversation_participant(conversation_id, auth.uid()));

DROP POLICY conversations_participant_read ON public.conversations;
CREATE POLICY conversations_participant_read
ON public.conversations FOR SELECT TO authenticated
USING (public.crm_is_conversation_participant(id, auth.uid()));

DROP POLICY messages_participant_read ON public.messages;
CREATE POLICY messages_participant_read
ON public.messages FOR SELECT TO authenticated
USING (public.crm_is_conversation_participant(conversation_id, auth.uid()));

CREATE POLICY messages_participant_insert_guard
ON public.messages AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (
  sender_id = (select auth.uid())
  AND public.crm_is_conversation_participant(conversation_id, auth.uid())
);

CREATE POLICY messages_participant_update_guard
ON public.messages AS RESTRICTIVE FOR UPDATE TO authenticated
USING (
  sender_id = (select auth.uid())
  OR public.crm_is_admin()
)
WITH CHECK (
  sender_id = (select auth.uid())
  OR public.crm_is_admin()
);

CREATE POLICY messages_participant_delete_guard
ON public.messages AS RESTRICTIVE FOR DELETE TO authenticated
USING (
  sender_id = (select auth.uid())
  OR public.crm_is_admin()
);

DROP POLICY conversation_reads_member_select ON public.conversation_reads;
CREATE POLICY conversation_reads_member_select
ON public.conversation_reads AS RESTRICTIVE FOR SELECT TO authenticated
USING (public.crm_is_conversation_participant(conversation_id, auth.uid()));

DROP POLICY conversation_reads_member_insert ON public.conversation_reads;
CREATE POLICY conversation_reads_member_insert
ON public.conversation_reads AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (
  user_id = (select auth.uid())
  AND public.crm_is_conversation_participant(conversation_id, auth.uid())
);

DROP POLICY conversation_reads_member_update ON public.conversation_reads;
CREATE POLICY conversation_reads_member_update
ON public.conversation_reads AS RESTRICTIVE FOR UPDATE TO authenticated
USING (
  user_id = (select auth.uid())
  AND public.crm_is_conversation_participant(conversation_id, auth.uid())
)
WITH CHECK (
  user_id = (select auth.uid())
  AND public.crm_is_conversation_participant(conversation_id, auth.uid())
);

DROP POLICY crm_private_conversation_broadcast_read ON realtime.messages;
CREATE POLICY crm_private_conversation_broadcast_read
ON realtime.messages FOR SELECT TO authenticated
USING (
  split_part(realtime.topic(), ':', 1) = 'conversation'
  AND split_part(realtime.topic(), ':', 2) ~ '^[0-9]+$'
  AND public.crm_is_conversation_participant(
    split_part(realtime.topic(), ':', 2)::bigint,
    auth.uid()
  )
);
