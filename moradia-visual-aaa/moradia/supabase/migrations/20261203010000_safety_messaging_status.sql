-- MORADIA | Segurança de chat, denúncias, notificações e status de imóveis.
-- Migração ADITIVA: preserva as tabelas/colunas e os dados existentes.

-- 1) Denúncias: somente a Edge Function com chave de servidor pode inserir/consultar.
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reported_user_id uuid not null references public.profiles(id) on delete cascade,
  property_id uuid references public.properties(id) on delete set null,
  reason text not null check (char_length(trim(reason)) between 3 and 80),
  details text not null check (char_length(trim(details)) between 10 and 2000),
  email_status text not null default 'pending' check (email_status in ('pending', 'sent', 'failed')),
  created_at timestamptz not null default now(),
  constraint reports_not_self check (reporter_id <> reported_user_id)
);
create index if not exists reports_reporter_created_idx on public.reports (reporter_id, created_at desc);
create index if not exists reports_target_created_idx on public.reports (reported_user_id, created_at desc);
alter table public.reports enable row level security;
revoke all on public.reports from anon, authenticated;
grant all on public.reports to service_role;

-- 2) Notificações de mensagens não lidas.
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  message_id uuid not null unique references public.messages(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists notifications_user_unread_idx on public.notifications (user_id, read_at, created_at desc);
alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select, update (read_at) on public.notifications to authenticated;
drop policy if exists "Users read own notifications" on public.notifications;
create policy "Users read own notifications" on public.notifications
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "Users mark own notifications read" on public.notifications;
create policy "Users mark own notifications read" on public.notifications
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.create_message_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recipient uuid;
begin
  select case
    when new.sender_id = c.buyer_id then c.owner_id
    when new.sender_id = c.owner_id then c.buyer_id
    else null
  end into v_recipient
  from public.conversations c
  where c.id = new.conversation_id;

  if v_recipient is not null and v_recipient <> new.sender_id then
    insert into public.notifications (user_id, conversation_id, message_id)
    values (v_recipient, new.conversation_id, new.id)
    on conflict (message_id) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.create_message_notification() from public, anon, authenticated;
drop trigger if exists messages_create_notification on public.messages;
create trigger messages_create_notification
after insert on public.messages
for each row execute function public.create_message_notification();

-- 3) Filtro de palavrões no PostgreSQL (não pode ser contornado pelo navegador/API).
create or replace function public.moradia_message_has_profanity(p_body text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_text text;
  v_word text;
  v_pattern text;
  v_words text[] := array[
    'arrombado','arrombada','babaca','bosta','buceta','cagada','cagar','caralho',
    'corno','corna','cuzao','cuzinho','fdp','foda','foder','fodeu','fodido','fodida','fudido','fudida',
    'pqp','vsf','vtnc','cacete','caceta','merda','merdinha','piranha','porra','puta','puto',
    'vagabundo','vagabunda','idiota','imbecil','otario','otaria','desgraca','desgracado','desgracada',
    'escroto','escrota','retardado','retardada','viado','viadinho','filhadaputa','filhodaputa',
    'vaitomarnocu','tomarnocu','vaisefoder','vaiseferrar','putaquepariu'
  ];
begin
  v_text := lower(translate(coalesce(p_body, ''),
    'áàâãäéèêëíìîïóòôõöúùûüç',
    'aaaaaeeeeiiiiooooouuuuc'));
  v_text := translate(v_text, '013457@$', 'oieastas');
  v_text := regexp_replace(v_text, '([a-z0-9])!([a-z0-9])', E'\\1i\\2', 'g');

  foreach v_word in array v_words loop
    -- Permite pontuação/espaços entre letras para dificultar a evasão do filtro.
    v_pattern := '(^|[^a-z0-9])' || regexp_replace(v_word, '([a-z0-9])', E'\\1[^a-z0-9]*', 'g') || '([^a-z0-9]|$)';
    if v_text ~* v_pattern then
      return true;
    end if;
  end loop;
  return false;
end;
$$;
revoke all on function public.moradia_message_has_profanity(text) from public, anon, authenticated;

create or replace function public.moradia_guard_message_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.property_status;
begin
  if public.moradia_message_has_profanity(new.body) then
    raise exception 'Sua mensagem contém palavrões ou xingamentos. Reescreva com respeito.' using errcode = '22023';
  end if;

  select p.status into v_status
  from public.conversations c
  join public.properties p on p.id = c.property_id
  where c.id = new.conversation_id;

  if v_status is distinct from 'active'::public.property_status then
    raise exception 'Este imóvel não está disponível para novas mensagens.' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function public.moradia_guard_message_insert() from public, anon, authenticated;
drop trigger if exists messages_security_guard on public.messages;
create trigger messages_security_guard
before insert on public.messages
for each row execute function public.moradia_guard_message_insert();

-- 4) Evita combinações incoerentes: anúncio de venda não pode ficar 'Alugado' e vice-versa.
create or replace function public.moradia_validate_property_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'sold'::public.property_status and new.transaction_type <> 'sale'::public.transaction_type then
    raise exception 'O status Vendido só pode ser usado em anúncios de venda.' using errcode = '22023';
  end if;
  if new.status = 'rented'::public.property_status and new.transaction_type <> 'rent'::public.transaction_type then
    raise exception 'O status Alugado só pode ser usado em anúncios de aluguel.' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function public.moradia_validate_property_status() from public, anon, authenticated;
drop trigger if exists properties_validate_status on public.properties;
create trigger properties_validate_status
before insert or update of status, transaction_type on public.properties
for each row execute function public.moradia_validate_property_status();

-- 5) Exibe anúncios encerrados para consulta, porém bloqueia novas interações.
-- Anúncios pausados continuam visíveis somente ao proprietário.
drop policy if exists "Public can browse properties" on public.properties;
create policy "Public can browse properties" on public.properties
  for select to anon, authenticated
  using (status in ('active', 'reserved', 'sold', 'rented') or owner_id = auth.uid());

-- Somente imóveis com status disponível aceitam favoritos.
drop policy if exists "Users add own favorites" on public.favorites;
create policy "Users add own favorites" on public.favorites
  for insert to authenticated
  with check (
    user_id = auth.uid() and
    exists (select 1 from public.properties p where p.id = property_id and p.status = 'active')
  );

-- Só se inicia conversa enquanto o imóvel estiver disponível.
drop policy if exists "Buyer starts conversation with owner" on public.conversations;
create policy "Buyer starts conversation with owner" on public.conversations
  for insert to authenticated
  with check (
    buyer_id = auth.uid() and buyer_id <> owner_id and
    exists (
      select 1 from public.properties p
      where p.id = property_id and p.owner_id = conversations.owner_id and p.status = 'active'
    )
  );

-- Revalida no RLS o status para cada tentativa de envio.
drop policy if exists "Participants send messages as themselves" on public.messages;
create policy "Participants send messages as themselves" on public.messages
  for insert to authenticated
  with check (
    sender_id = auth.uid() and
    exists (
      select 1 from public.conversations c
      join public.properties p on p.id = c.property_id
      where c.id = conversation_id and auth.uid() in (c.buyer_id, c.owner_id) and p.status = 'active'
    )
  );

-- 9) Notificações em tempo real no cliente.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
