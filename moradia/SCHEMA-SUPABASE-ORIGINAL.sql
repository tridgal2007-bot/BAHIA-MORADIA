-- MORADIA | Esquema inicial. Execute este arquivo no SQL Editor do Supabase.
create extension if not exists pgcrypto;

do $$ begin
  create type public.property_status as enum ('active', 'reserved', 'sold', 'rented', 'inactive');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.transaction_type as enum ('sale', 'rent');
exception when duplicate_object then null; end $$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default 'Novo usuário',
  avatar_url text,
  phone text,
  whatsapp text,
  bio text,
  city text,
  state text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.properties (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null,
  transaction_type public.transaction_type not null default 'sale',
  property_type text not null default 'house',
  price numeric(14,2) not null check (price >= 0),
  condo_fee numeric(12,2) check (condo_fee is null or condo_fee >= 0),
  iptu numeric(12,2) check (iptu is null or iptu >= 0),
  currency text not null default 'BRL',
  status public.property_status not null default 'active',
  address text,
  neighborhood text,
  city text not null,
  state text not null,
  postal_code text,
  latitude double precision,
  longitude double precision,
  bedrooms integer not null default 0 check (bedrooms >= 0),
  bathrooms integer not null default 0 check (bathrooms >= 0),
  parking_spaces integer not null default 0 check (parking_spaces >= 0),
  area_m2 numeric(12,2) check (area_m2 is null or area_m2 >= 0),
  total_area_m2 numeric(12,2) check (total_area_m2 is null or total_area_m2 >= 0),
  furnished boolean not null default false,
  pets_allowed boolean not null default false,
  accepts_financing boolean not null default false,
  accepts_trade boolean not null default false,
  features text[] not null default '{}',
  images text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.favorites (
  user_id uuid not null references public.profiles(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, property_id)
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  constraint conversations_distinct_users check (buyer_id <> owner_id),
  constraint conversations_unique_thread unique (property_id, buyer_id, owner_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 5000),
  created_at timestamptz not null default now()
);

create index if not exists properties_public_search_idx on public.properties (status, transaction_type, property_type, city, state, price);
create index if not exists properties_owner_idx on public.properties (owner_id, created_at desc);
create index if not exists properties_created_idx on public.properties (created_at desc);
create index if not exists favorites_user_idx on public.favorites (user_id);
create index if not exists conversations_participants_idx on public.conversations (buyer_id, owner_id, last_message_at desc);
create index if not exists messages_thread_idx on public.messages (conversation_id, created_at asc);

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$ begin
  new.updated_at = now();
  return new;
end; $$;

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles
for each row execute function public.set_updated_at();
drop trigger if exists properties_updated_at on public.properties;
create trigger properties_updated_at before update on public.properties
for each row execute function public.set_updated_at();
drop trigger if exists conversations_updated_at on public.conversations;
create trigger conversations_updated_at before update on public.conversations
for each row execute function public.set_updated_at();

-- Cria automaticamente o perfil público quando uma conta nasce no Auth.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1), 'Novo usuário'))
  on conflict (id) do nothing;
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Atualiza a ordenação da conversa toda vez que uma nova mensagem chega.
create or replace function public.touch_conversation_after_message()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id;
  return new;
end; $$;
drop trigger if exists messages_touch_conversation on public.messages;
create trigger messages_touch_conversation after insert on public.messages
for each row execute function public.touch_conversation_after_message();

alter table public.profiles enable row level security;
alter table public.properties enable row level security;
alter table public.favorites enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;

grant select on public.profiles to anon, authenticated;
grant insert, update on public.profiles to authenticated;
grant select on public.properties to anon, authenticated;
grant insert, update, delete on public.properties to authenticated;
grant select, insert, delete on public.favorites to authenticated;
grant select, insert on public.conversations to authenticated;
grant select, insert on public.messages to authenticated;

-- Perfis são públicos; cada usuário só altera o próprio perfil.
drop policy if exists "Public profiles are readable" on public.profiles;
create policy "Public profiles are readable" on public.profiles for select to anon, authenticated using (true);
drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- Anúncios ativos/reservados são públicos; proprietários também enxergam os próprios inativos.
drop policy if exists "Public can browse properties" on public.properties;
create policy "Public can browse properties" on public.properties for select to anon, authenticated using (status in ('active', 'reserved') or owner_id = auth.uid());
drop policy if exists "Owners create properties" on public.properties;
create policy "Owners create properties" on public.properties for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists "Owners update properties" on public.properties;
create policy "Owners update properties" on public.properties for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "Owners delete properties" on public.properties;
create policy "Owners delete properties" on public.properties for delete to authenticated using (owner_id = auth.uid());

-- Favoritos sempre pertencem ao usuário autenticado.
drop policy if exists "Users read own favorites" on public.favorites;
create policy "Users read own favorites" on public.favorites for select to authenticated using (user_id = auth.uid());
drop policy if exists "Users add own favorites" on public.favorites;
create policy "Users add own favorites" on public.favorites for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "Users remove own favorites" on public.favorites;
create policy "Users remove own favorites" on public.favorites for delete to authenticated using (user_id = auth.uid());

-- Apenas comprador e proprietário participam e visualizam a conversa.
drop policy if exists "Participants read conversations" on public.conversations;
create policy "Participants read conversations" on public.conversations for select to authenticated using (auth.uid() in (buyer_id, owner_id));
drop policy if exists "Buyer starts conversation with owner" on public.conversations;
create policy "Buyer starts conversation with owner" on public.conversations for insert to authenticated with check (
  buyer_id = auth.uid() and buyer_id <> owner_id and
  exists (select 1 from public.properties p where p.id = property_id and p.owner_id = conversations.owner_id)
);

drop policy if exists "Participants read messages" on public.messages;
create policy "Participants read messages" on public.messages for select to authenticated using (
  exists (select 1 from public.conversations c where c.id = conversation_id and auth.uid() in (c.buyer_id, c.owner_id))
);
drop policy if exists "Participants send messages as themselves" on public.messages;
create policy "Participants send messages as themselves" on public.messages for insert to authenticated with check (
  sender_id = auth.uid() and
  exists (select 1 from public.conversations c where c.id = conversation_id and auth.uid() in (c.buyer_id, c.owner_id))
);

-- Buckets públicos para exibir fotos. O upload/delete fica limitado à pasta do próprio usuário.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('property-images', 'property-images', true, 10485760, array['image/jpeg','image/png','image/webp','image/avif']),
  ('avatars', 'avatars', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Property photos are public" on storage.objects;
create policy "Property photos are public" on storage.objects for select to anon, authenticated using (bucket_id = 'property-images');
drop policy if exists "Users upload their property photos" on storage.objects;
create policy "Users upload their property photos" on storage.objects for insert to authenticated with check (bucket_id = 'property-images' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "Users delete their property photos" on storage.objects;
create policy "Users delete their property photos" on storage.objects for delete to authenticated using (bucket_id = 'property-images' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Avatars are public" on storage.objects;
create policy "Avatars are public" on storage.objects for select to anon, authenticated using (bucket_id = 'avatars');
drop policy if exists "Users upload their avatar" on storage.objects;
create policy "Users upload their avatar" on storage.objects for insert to authenticated with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "Users update their avatar" on storage.objects;
create policy "Users update their avatar" on storage.objects for update to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text) with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "Users delete their avatar" on storage.objects;
create policy "Users delete their avatar" on storage.objects for delete to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- Habilita mensagens em tempo real (idempotente).
do $$ begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;
