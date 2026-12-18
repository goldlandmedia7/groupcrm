-- Company feed: make posting, liking and commenting work and trustworthy.
--
-- The feed screen sent `content`, `badge` and `recipient_name`, which the
-- table did not have (it has `body`), so posting failed; the table was still
-- empty on QA. Every post was signed "Navas, Managing Director" by the
-- browser, and likes / comments rewrote the whole row, so they needed edit
-- rights and anyone with edit rights could change the author.
--
-- Now:
--   * the database records the real author (user, name, role) on insert;
--   * text, type, badge and recipient are validated;
--   * likes live in feed_post_likes (one per person) and comments are added
--     through crm_feed_add_comment, both callable by anyone who can read the
--     post;
--   * authorship, counters and comments cannot be edited directly.

alter table public.feed_posts
  add column if not exists content text,
  add column if not exists badge text,
  add column if not exists recipient_name text,
  add column if not exists author_user_id uuid default auth.uid(),
  add column if not exists author_avatar text,
  add column if not exists updated_at timestamptz not null default now();

update public.feed_posts set content = body where content is null;

alter table public.feed_posts
  alter column body drop not null,
  alter column comments set default '[]'::jsonb;

alter table public.feed_posts
  drop constraint if exists feed_posts_type_check,
  add constraint feed_posts_type_check
    check (type in ('announcement', 'appreciation', 'milestone', 'deal', 'update')),
  drop constraint if exists feed_posts_badge_check,
  add constraint feed_posts_badge_check
    check (badge is null or badge in ('star_performer', 'fast_approvals',
      'deal_closer', 'safety_champion', 'client_delight')),
  drop constraint if exists feed_posts_text_check,
  add constraint feed_posts_text_check
    check (length(btrim(coalesce(content, ''))) between 1 and 5000
           and (title is null or length(title) <= 200)
           and (recipient_name is null or length(recipient_name) <= 120)),
  drop constraint if exists feed_posts_counts_check,
  add constraint feed_posts_counts_check
    check (likes_count >= 0 and comments_count >= 0);

create or replace function public.crm_feed_posts_prepare()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  internal_write boolean := coalesce(current_setting('crm.feed_internal', true), '') = 'on';
begin
  new.content := btrim(coalesce(new.content, new.body, ''));
  new.body := new.content;
  new.title := nullif(btrim(coalesce(new.title, '')), '');
  new.recipient_name := nullif(btrim(coalesce(new.recipient_name, '')), '');

  if tg_op = 'INSERT' then
    -- The signed-in person is the author, whatever the browser sent.
    if auth.uid() is not null then
      new.author_user_id := auth.uid();
      new.author_name := coalesce(public.crm_person_name(auth.uid()), new.author_name);
      new.author_role := (
        select coalesce(nullif(m.job_title, ''), r.label)
        from public.tenant_memberships m
        left join public.access_roles r on r.id = m.access_role_id
        where m.user_id = auth.uid() and m.tenant_id = new.tenant_id and m.status = 'active'
        order by m.is_default desc
        limit 1
      );
    end if;
    new.likes_count := 0;
    new.comments_count := 0;
    new.comments := '[]'::jsonb;
    new.created_at := now();
  elsif not internal_write then
    new.author_user_id := old.author_user_id;
    new.author_name := old.author_name;
    new.author_role := old.author_role;
    new.author_avatar := old.author_avatar;
    new.tenant_id := old.tenant_id;
    new.likes_count := old.likes_count;
    new.comments_count := old.comments_count;
    new.comments := old.comments;
    new.created_at := old.created_at;
  end if;

  if new.type = 'appreciation' then
    if new.recipient_name is null then
      raise exception 'Name the colleague you are recognising.' using errcode = '23514';
    end if;
  else
    new.badge := null;
    new.recipient_name := null;
  end if;

  new.updated_at := now();
  return new;
end;
$function$;

revoke all on function public.crm_feed_posts_prepare() from public, anon, authenticated;

drop trigger if exists crm_feed_posts_10_prepare on public.feed_posts;
create trigger crm_feed_posts_10_prepare
  before insert or update on public.feed_posts
  for each row execute function public.crm_feed_posts_prepare();

-- One like per person per post.
create table if not exists public.feed_post_likes (
  post_id bigint not null references public.feed_posts(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  tenant_id bigint not null references public.tenants(id),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create index if not exists feed_post_likes_user_idx on public.feed_post_likes (user_id);

alter table public.feed_post_likes enable row level security;

drop policy if exists feed_post_likes_read on public.feed_post_likes;
create policy feed_post_likes_read on public.feed_post_likes
  for select to authenticated
  using (
    public.crm_is_admin()
    or (public.crm_is_tenant_member(tenant_id)
        and (public.crm_has_permission((select auth.uid()), 'feed_posts.list', tenant_id)
             or public.crm_has_permission((select auth.uid()), 'feed_posts.view', tenant_id)
             or public.crm_has_permission((select auth.uid()), 'feed_posts.show', tenant_id)))
  );

revoke all on public.feed_post_likes from anon, authenticated;
grant select on public.feed_post_likes to authenticated;

-- True when the caller may read the post (same rule as feed_posts_read).
create or replace function public.crm_feed_can_read(_tenant_id bigint)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select auth.uid() is not null and (
    public.crm_is_admin()
    or (public.crm_is_tenant_member(_tenant_id)
        and (public.crm_has_permission(auth.uid(), 'feed_posts.list', _tenant_id)
             or public.crm_has_permission(auth.uid(), 'feed_posts.view', _tenant_id)
             or public.crm_has_permission(auth.uid(), 'feed_posts.show', _tenant_id))));
$function$;

revoke all on function public.crm_feed_can_read(bigint) from public, anon, authenticated;

create or replace function public.crm_feed_toggle_like(_post_id bigint)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  post public.feed_posts;
  liked boolean;
  total integer;
begin
  select * into post from public.feed_posts where id = _post_id for update;
  if not found or not public.crm_feed_can_read(post.tenant_id) then
    raise exception 'Post not found.' using errcode = 'P0002';
  end if;

  delete from public.feed_post_likes where post_id = _post_id and user_id = auth.uid();
  liked := not found;
  if liked then
    insert into public.feed_post_likes (post_id, user_id, tenant_id)
    values (_post_id, auth.uid(), post.tenant_id);
  end if;

  select count(*) into total from public.feed_post_likes where post_id = _post_id;
  perform set_config('crm.feed_internal', 'on', true);
  update public.feed_posts set likes_count = total where id = _post_id;
  perform set_config('crm.feed_internal', 'off', true);

  return jsonb_build_object('liked', liked, 'likes_count', total);
end;
$function$;

create or replace function public.crm_feed_add_comment(_post_id bigint, _text text)
returns public.feed_posts
language plpgsql
security definer
set search_path to ''
as $function$
declare
  post public.feed_posts;
  clean text := btrim(coalesce(_text, ''));
begin
  if length(clean) = 0 then
    raise exception 'Write a comment first.' using errcode = '23514';
  end if;
  if length(clean) > 1000 then
    raise exception 'Comments can be at most 1000 characters.' using errcode = '23514';
  end if;

  select * into post from public.feed_posts where id = _post_id for update;
  if not found or not public.crm_feed_can_read(post.tenant_id) then
    raise exception 'Post not found.' using errcode = 'P0002';
  end if;

  perform set_config('crm.feed_internal', 'on', true);
  update public.feed_posts
     set comments = coalesce(comments, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
           'id', gen_random_uuid(),
           'author', coalesce(public.crm_person_name(auth.uid()), 'Team member'),
           'author_user_id', auth.uid(),
           'text', clean,
           'created_at', now())),
         comments_count = comments_count + 1
   where id = _post_id
  returning * into post;
  perform set_config('crm.feed_internal', 'off', true);
  return post;
end;
$function$;

revoke all on function public.crm_feed_toggle_like(bigint) from public, anon;
revoke all on function public.crm_feed_add_comment(bigint, text) from public, anon;
grant execute on function public.crm_feed_toggle_like(bigint) to authenticated;
grant execute on function public.crm_feed_add_comment(bigint, text) to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'feed_posts'
  ) then
    alter publication supabase_realtime add table public.feed_posts;
  end if;
end
$$;

-- Project form backstops (QA data already complies: checked before applying).
alter table public.projects
  drop constraint if exists projects_contract_value_check,
  add constraint projects_contract_value_check
    check (contract_value is null or contract_value >= 0),
  drop constraint if exists projects_progress_check,
  add constraint projects_progress_check
    check (progress_percent is null or progress_percent between 0 and 100),
  drop constraint if exists projects_dates_check,
  add constraint projects_dates_check
    check (start_date is null or target_completion_date is null
           or target_completion_date >= start_date);
