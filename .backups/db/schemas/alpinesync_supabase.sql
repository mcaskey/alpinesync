-- AlpineSync Supabase PostgreSQL Schema & SECURITY DEFINER RPCs
-- Target Project: izpuakeqwhvwqoatjjxg (us-east-1)
-- Namespaced strictly under public.alpinesync_* so zero existing tables are touched.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------

create table if not exists public.alpinesync_profiles (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  supabase_auth_uid uuid unique,
  handle text unique not null,
  display_name text not null,
  avatar_color text not null default '#1D5FA8',
  avatar_url text,
  skill_level text not null default 'intermediate',
  home_mountain text,
  referral_code text unique not null,
  referred_by_id uuid references public.alpinesync_profiles(id),
  referral_count integer not null default 0,
  emergency_contact text,
  last_lat double precision,
  last_lng double precision,
  last_elevation_m double precision,
  last_mountain_name text,
  sharing_active boolean not null default false,
  sharing_expires_at timestamptz,
  last_seen_at timestamptz default now(),
  created_at timestamptz default now()
);

create table if not exists public.alpinesync_credentials (
  user_id uuid primary key references public.alpinesync_profiles(id) on delete cascade,
  password_hash text not null,
  updated_at timestamptz default now()
);

create table if not exists public.alpinesync_sessions (
  token text primary key default encode(gen_random_bytes(32), 'hex'),
  user_id uuid not null references public.alpinesync_profiles(id) on delete cascade,
  auth_method text not null,
  expires_at timestamptz not null default (now() + interval '30 days'),
  created_at timestamptz default now()
);

create table if not exists public.alpinesync_passkeys (
  credential_id text primary key,
  user_id uuid not null references public.alpinesync_profiles(id) on delete cascade,
  public_key_spki text not null,
  device_label text not null default 'Passkey',
  created_at timestamptz default now()
);

create table if not exists public.alpinesync_referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references public.alpinesync_profiles(id) on delete cascade,
  referred_user_id uuid unique not null references public.alpinesync_profiles(id) on delete cascade,
  referral_code text not null,
  created_at timestamptz default now()
);

create table if not exists public.alpinesync_friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.alpinesync_profiles(id) on delete cascade,
  addressee_id uuid not null references public.alpinesync_profiles(id) on delete cascade,
  status text not null default 'pending',
  created_at timestamptz default now(),
  unique(requester_id, addressee_id)
);

create table if not exists public.alpinesync_groups (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  name text not null,
  created_by uuid references public.alpinesync_profiles(id),
  active_mountain_name text,
  center_lng double precision,
  center_lat double precision,
  created_at timestamptz default now()
);

create table if not exists public.alpinesync_group_members (
  group_id uuid references public.alpinesync_groups(id) on delete cascade,
  user_id uuid references public.alpinesync_profiles(id) on delete cascade,
  role text default 'member',
  radio_channel_enabled boolean default true,
  sharing_location boolean default false,
  lat double precision,
  lng double precision,
  elevation_m double precision,
  speed_kmh double precision default 0,
  bearing_deg double precision default 0,
  activity_label text,
  updated_at timestamptz default now(),
  primary key (group_id, user_id)
);

create table if not exists public.alpinesync_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.alpinesync_groups(id) on delete cascade,
  sender_id uuid not null references public.alpinesync_profiles(id) on delete cascade,
  sender_name text not null,
  sender_handle text not null,
  kind text not null default 'text',
  body text not null default '',
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz default now()
);

create table if not exists public.alpinesync_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.alpinesync_profiles(id) on delete cascade,
  mountain_name text not null,
  started_at timestamptz,
  ended_at timestamptz,
  vertical_m double precision,
  distance_m double precision,
  top_speed_kmh double precision,
  runs_count integer,
  lifts_count integer,
  track_json jsonb not null default '[]'::jsonb,
  created_at timestamptz default now()
);

create table if not exists public.alpinesync_lift_reports (
  id uuid primary key default gen_random_uuid(),
  mountain_area text not null,
  feature_id text not null,
  feature_name text not null,
  status text not null default 'open',
  wait_minutes integer,
  reporter_id uuid references public.alpinesync_profiles(id),
  reporter_handle text,
  created_at timestamptz default now()
);

create table if not exists public.alpinesync_meetup_pins (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.alpinesync_groups(id) on delete cascade,
  created_by_name text not null,
  label text not null,
  note text,
  lng double precision not null,
  lat double precision not null,
  elevation_m double precision not null,
  created_at timestamptz default now()
);

-- ---------------------------------------------------------------------------
-- 2. Indexes
-- ---------------------------------------------------------------------------

create index if not exists alpinesync_sessions_user_idx on public.alpinesync_sessions (user_id);
create index if not exists alpinesync_sessions_expires_idx on public.alpinesync_sessions (expires_at);
create index if not exists alpinesync_passkeys_user_idx on public.alpinesync_passkeys (user_id);
create index if not exists alpinesync_referrals_referrer_idx on public.alpinesync_referrals (referrer_id);
create index if not exists alpinesync_friendships_requester_idx on public.alpinesync_friendships (requester_id);
create index if not exists alpinesync_friendships_addressee_idx on public.alpinesync_friendships (addressee_id);
create index if not exists alpinesync_group_members_user_idx on public.alpinesync_group_members (user_id);
create index if not exists alpinesync_messages_group_created_idx on public.alpinesync_messages (group_id, created_at desc);
create index if not exists alpinesync_runs_user_created_idx on public.alpinesync_runs (user_id, created_at desc);
create index if not exists alpinesync_lift_reports_area_created_idx on public.alpinesync_lift_reports (mountain_area, created_at desc);
create index if not exists alpinesync_meetup_pins_group_idx on public.alpinesync_meetup_pins (group_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 3. Row-Level Security (RLS)
-- ---------------------------------------------------------------------------

alter table public.alpinesync_profiles enable row level security;
alter table public.alpinesync_credentials enable row level security;
alter table public.alpinesync_sessions enable row level security;
alter table public.alpinesync_passkeys enable row level security;
alter table public.alpinesync_referrals enable row level security;
alter table public.alpinesync_friendships enable row level security;
alter table public.alpinesync_groups enable row level security;
alter table public.alpinesync_group_members enable row level security;
alter table public.alpinesync_messages enable row level security;
alter table public.alpinesync_runs enable row level security;
alter table public.alpinesync_lift_reports enable row level security;
alter table public.alpinesync_meetup_pins enable row level security;

-- NOTE: alpinesync_credentials, alpinesync_sessions, and alpinesync_passkeys have
-- ZERO anon/authenticated policies and are accessed exclusively via SECURITY DEFINER RPCs.

-- Realtime-subscribed tables allow SELECT for realtime event delivery.
drop policy if exists alpinesync_group_members_select on public.alpinesync_group_members;
create policy alpinesync_group_members_select
  on public.alpinesync_group_members for select
  to anon, authenticated
  using (true);

drop policy if exists alpinesync_messages_select on public.alpinesync_messages;
create policy alpinesync_messages_select
  on public.alpinesync_messages for select
  to anon, authenticated
  using (true);

drop policy if exists alpinesync_meetup_pins_select on public.alpinesync_meetup_pins;
create policy alpinesync_meetup_pins_select
  on public.alpinesync_meetup_pins for select
  to anon, authenticated
  using (true);

drop policy if exists alpinesync_lift_reports_select on public.alpinesync_lift_reports;
create policy alpinesync_lift_reports_select
  on public.alpinesync_lift_reports for select
  to anon, authenticated
  using (true);

-- ---------------------------------------------------------------------------
-- 4. Realtime Publication
-- ---------------------------------------------------------------------------

do $$
begin
  alter publication supabase_realtime add table public.alpinesync_messages;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.alpinesync_group_members;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.alpinesync_meetup_pins;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.alpinesync_lift_reports;
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Helper & Auth / Social SECURITY DEFINER RPCs
-- ---------------------------------------------------------------------------

create or replace function public.alpinesync_require_session(p_token text)
returns public.alpinesync_profiles
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.alpinesync_profiles;
begin
  if coalesce(trim(p_token), '') = '' then
    raise exception 'Missing session token';
  end if;

  select p.*
    into v_profile
    from public.alpinesync_sessions s
    join public.alpinesync_profiles p on p.id = s.user_id
   where s.token = p_token
     and s.expires_at > now()
   limit 1;

  if v_profile.id is null then
    raise exception 'Invalid or expired session';
  end if;

  update public.alpinesync_profiles
     set last_seen_at = now()
   where id = v_profile.id;

  return v_profile;
end;
$$;

create or replace function public.alpinesync_register_email(
  p_email text,
  p_password text,
  p_display_name text,
  p_handle text,
  p_skill_level text default 'intermediate',
  p_referral_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_handle text := lower(regexp_replace(trim(coalesce(p_handle, '')), '[^a-zA-Z0-9_.-]', '', 'g'));
  v_display text := trim(coalesce(p_display_name, ''));
  v_skill text := coalesce(nullif(trim(p_skill_level), ''), 'intermediate');
  v_ref_code text;
  v_referrer_id uuid;
  v_profile public.alpinesync_profiles;
  v_token text;
  v_colors text[] := array['#1D5FA8', '#0D9488', '#D97706', '#7C3AED', '#DC2626', '#0369A1'];
  v_color text;
begin
  if v_email = '' or position('@' in v_email) = 0 then
    raise exception 'Valid email is required';
  end if;
  if length(coalesce(p_password, '')) < 6 then
    raise exception 'Password must be at least 6 characters';
  end if;
  if v_handle = '' then
    raise exception 'Handle is required';
  end if;
  if v_display = '' then
    v_display := v_handle;
  end if;

  if exists (select 1 from public.alpinesync_profiles where lower(email) = v_email) then
    raise exception 'Email already registered';
  end if;
  if exists (select 1 from public.alpinesync_profiles where lower(handle) = v_handle) then
    raise exception 'Handle already taken';
  end if;

  v_ref_code := upper(regexp_replace(v_handle, '[^a-zA-Z0-9]', '', 'g'))
    || '-' || upper(substr(encode(gen_random_bytes(2), 'hex'), 1, 4));
  while exists (select 1 from public.alpinesync_profiles where referral_code = v_ref_code) loop
    v_ref_code := upper(regexp_replace(v_handle, '[^a-zA-Z0-9]', '', 'g'))
      || '-' || upper(substr(encode(gen_random_bytes(2), 'hex'), 1, 4));
  end loop;

  if coalesce(trim(p_referral_code), '') <> '' then
    select id
      into v_referrer_id
      from public.alpinesync_profiles
     where upper(referral_code) = upper(trim(p_referral_code))
     limit 1;
  end if;

  v_color := v_colors[1 + (abs(hashtext(v_handle)) % array_length(v_colors, 1))];

  insert into public.alpinesync_profiles (
    email,
    handle,
    display_name,
    avatar_color,
    skill_level,
    referral_code,
    referred_by_id
  ) values (
    v_email,
    v_handle,
    v_display,
    v_color,
    v_skill,
    v_ref_code,
    v_referrer_id
  )
  returning * into v_profile;

  insert into public.alpinesync_credentials (user_id, password_hash)
  values (v_profile.id, crypt(p_password, gen_salt('bf', 10)));

  if v_referrer_id is not null and v_referrer_id <> v_profile.id then
    insert into public.alpinesync_referrals (referrer_id, referred_user_id, referral_code)
    values (v_referrer_id, v_profile.id, upper(trim(p_referral_code)))
    on conflict (referred_user_id) do nothing;

    update public.alpinesync_profiles
       set referral_count = referral_count + 1
     where id = v_referrer_id;

    insert into public.alpinesync_friendships (requester_id, addressee_id, status)
    values (v_referrer_id, v_profile.id, 'accepted')
    on conflict (requester_id, addressee_id) do nothing;
  end if;

  insert into public.alpinesync_sessions (user_id, auth_method)
  values (v_profile.id, 'email')
  returning token into v_token;

  return jsonb_build_object(
    'token', v_token,
    'profile', to_jsonb(v_profile)
  );
end;
$$;

create or replace function public.alpinesync_login_email(
  p_email_or_handle text,
  p_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_ident text := lower(trim(coalesce(p_email_or_handle, '')));
  v_profile public.alpinesync_profiles;
  v_hash text;
  v_token text;
begin
  if v_ident = '' or coalesce(p_password, '') = '' then
    raise exception 'Email/handle and password are required';
  end if;

  select p.*, c.password_hash
    into v_profile.id, v_profile.email, v_profile.supabase_auth_uid, v_profile.handle,
         v_profile.display_name, v_profile.avatar_color, v_profile.avatar_url,
         v_profile.skill_level, v_profile.home_mountain, v_profile.referral_code,
         v_profile.referred_by_id, v_profile.referral_count, v_profile.emergency_contact,
         v_profile.last_lat, v_profile.last_lng, v_profile.last_elevation_m,
         v_profile.last_mountain_name, v_profile.sharing_active, v_profile.sharing_expires_at,
         v_profile.last_seen_at, v_profile.created_at, v_hash
    from public.alpinesync_profiles p
    join public.alpinesync_credentials c on c.user_id = p.id
   where lower(p.email) = v_ident
      or lower(p.handle) = v_ident
   limit 1;

  if v_profile.id is null or v_hash is null or crypt(p_password, v_hash) <> v_hash then
    raise exception 'Invalid email/handle or password';
  end if;

  update public.alpinesync_profiles
     set last_seen_at = now()
   where id = v_profile.id
   returning * into v_profile;

  insert into public.alpinesync_sessions (user_id, auth_method)
  values (v_profile.id, 'email')
  returning token into v_token;

  return jsonb_build_object(
    'token', v_token,
    'profile', to_jsonb(v_profile)
  );
end;
$$;

create or replace function public.alpinesync_sync_oauth(
  p_referral_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_jwt jsonb := auth.jwt();
  v_email text := lower(nullif(trim(coalesce(v_jwt->>'email', '')), ''));
  v_display text := trim(coalesce(
    v_jwt->'user_metadata'->>'full_name',
    v_jwt->'user_metadata'->>'name',
    split_part(coalesce(v_email, 'skier'), '@', 1)
  ));
  v_avatar text := nullif(trim(coalesce(
    v_jwt->'user_metadata'->>'avatar_url',
    v_jwt->'user_metadata'->>'picture',
    ''
  )), '');
  v_base_handle text;
  v_handle text;
  v_ref_code text;
  v_referrer_id uuid;
  v_profile public.alpinesync_profiles;
  v_token text;
begin
  if v_uid is null then
    raise exception 'Not authenticated via Supabase OAuth';
  end if;

  select *
    into v_profile
    from public.alpinesync_profiles
   where supabase_auth_uid = v_uid
      or (v_email is not null and lower(email) = v_email)
   limit 1;

  if v_profile.id is not null then
    update public.alpinesync_profiles
       set supabase_auth_uid = coalesce(supabase_auth_uid, v_uid),
           avatar_url = coalesce(v_avatar, avatar_url),
           last_seen_at = now()
     where id = v_profile.id
     returning * into v_profile;
  else
    v_base_handle := lower(regexp_replace(split_part(coalesce(v_email, v_display), '@', 1), '[^a-zA-Z0-9_.-]', '', 'g'));
    if v_base_handle = '' then
      v_base_handle := 'rider';
    end if;
    v_handle := v_base_handle;
    while exists (select 1 from public.alpinesync_profiles where lower(handle) = v_handle) loop
      v_handle := v_base_handle || substr(encode(gen_random_bytes(2), 'hex'), 1, 4);
    end loop;

    v_ref_code := upper(regexp_replace(v_handle, '[^a-zA-Z0-9]', '', 'g'))
      || '-' || upper(substr(encode(gen_random_bytes(2), 'hex'), 1, 4));
    while exists (select 1 from public.alpinesync_profiles where referral_code = v_ref_code) loop
      v_ref_code := upper(regexp_replace(v_handle, '[^a-zA-Z0-9]', '', 'g'))
        || '-' || upper(substr(encode(gen_random_bytes(2), 'hex'), 1, 4));
    end loop;

    if coalesce(trim(p_referral_code), '') <> '' then
      select id
        into v_referrer_id
        from public.alpinesync_profiles
       where upper(referral_code) = upper(trim(p_referral_code))
       limit 1;
    end if;

    insert into public.alpinesync_profiles (
      email,
      supabase_auth_uid,
      handle,
      display_name,
      avatar_url,
      referral_code,
      referred_by_id
    ) values (
      v_email,
      v_uid,
      v_handle,
      coalesce(nullif(v_display, ''), v_handle),
      v_avatar,
      v_ref_code,
      v_referrer_id
    )
    returning * into v_profile;

    if v_referrer_id is not null and v_referrer_id <> v_profile.id then
      insert into public.alpinesync_referrals (referrer_id, referred_user_id, referral_code)
      values (v_referrer_id, v_profile.id, upper(trim(p_referral_code)))
      on conflict (referred_user_id) do nothing;

      update public.alpinesync_profiles
         set referral_count = referral_count + 1
       where id = v_referrer_id;

      insert into public.alpinesync_friendships (requester_id, addressee_id, status)
      values (v_referrer_id, v_profile.id, 'accepted')
      on conflict (requester_id, addressee_id) do nothing;
    end if;
  end if;

  insert into public.alpinesync_sessions (user_id, auth_method)
  values (v_profile.id, 'oauth')
  returning token into v_token;

  return jsonb_build_object(
    'token', v_token,
    'profile', to_jsonb(v_profile)
  );
end;
$$;

create or replace function public.alpinesync_get_session(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.alpinesync_profiles;
begin
  if coalesce(trim(p_token), '') = '' then
    return null;
  end if;

  select p.*
    into v_profile
    from public.alpinesync_sessions s
    join public.alpinesync_profiles p on p.id = s.user_id
   where s.token = p_token
     and s.expires_at > now()
   limit 1;

  if v_profile.id is null then
    return null;
  end if;

  update public.alpinesync_profiles
     set last_seen_at = now()
   where id = v_profile.id
   returning * into v_profile;

  return jsonb_build_object(
    'token', p_token,
    'profile', to_jsonb(v_profile)
  );
end;
$$;

create or replace function public.alpinesync_update_profile(
  p_token text,
  p_display_name text,
  p_skill_level text,
  p_home_mountain text,
  p_emergency_contact text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.alpinesync_profiles;
begin
  v_profile := public.alpinesync_require_session(p_token);

  update public.alpinesync_profiles
     set display_name = coalesce(nullif(trim(p_display_name), ''), display_name),
         skill_level = coalesce(nullif(trim(p_skill_level), ''), skill_level),
         home_mountain = nullif(trim(coalesce(p_home_mountain, '')), ''),
         emergency_contact = nullif(trim(coalesce(p_emergency_contact, '')), '')
   where id = v_profile.id
   returning * into v_profile;

  return to_jsonb(v_profile);
end;
$$;

create or replace function public.alpinesync_logout(p_token text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  delete from public.alpinesync_sessions where token = p_token;
  return true;
end;
$$;

create or replace function public.alpinesync_register_passkey(
  p_token text,
  p_credential_id text,
  p_public_key_spki text,
  p_device_label text default 'Passkey'
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.alpinesync_profiles;
begin
  v_profile := public.alpinesync_require_session(p_token);

  if coalesce(trim(p_credential_id), '') = '' or coalesce(trim(p_public_key_spki), '') = '' then
    raise exception 'Credential ID and public key are required';
  end if;

  insert into public.alpinesync_passkeys (credential_id, user_id, public_key_spki, device_label)
  values (
    p_credential_id,
    v_profile.id,
    p_public_key_spki,
    coalesce(nullif(trim(p_device_label), ''), 'Passkey')
  )
  on conflict (credential_id) do update
    set user_id = excluded.user_id,
        public_key_spki = excluded.public_key_spki,
        device_label = excluded.device_label;

  return jsonb_build_object('ok', true, 'credential_id', p_credential_id);
end;
$$;

create or replace function public.alpinesync_login_passkey(p_credential_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.alpinesync_profiles;
  v_pk text;
  v_token text;
begin
  select p.*, pk.public_key_spki
    into v_profile.id, v_profile.email, v_profile.supabase_auth_uid, v_profile.handle,
         v_profile.display_name, v_profile.avatar_color, v_profile.avatar_url,
         v_profile.skill_level, v_profile.home_mountain, v_profile.referral_code,
         v_profile.referred_by_id, v_profile.referral_count, v_profile.emergency_contact,
         v_profile.last_lat, v_profile.last_lng, v_profile.last_elevation_m,
         v_profile.last_mountain_name, v_profile.sharing_active, v_profile.sharing_expires_at,
         v_profile.last_seen_at, v_profile.created_at, v_pk
    from public.alpinesync_passkeys pk
    join public.alpinesync_profiles p on p.id = pk.user_id
   where pk.credential_id = p_credential_id
   limit 1;

  if v_profile.id is null then
    raise exception 'Passkey not registered';
  end if;

  update public.alpinesync_profiles
     set last_seen_at = now()
   where id = v_profile.id
   returning * into v_profile;

  insert into public.alpinesync_sessions (user_id, auth_method)
  values (v_profile.id, 'passkey')
  returning token into v_token;

  return jsonb_build_object(
    'token', v_token,
    'profile', to_jsonb(v_profile),
    'public_key_spki', v_pk
  );
end;
$$;

create or replace function public.alpinesync_list_referrals(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.alpinesync_profiles;
  v_rows jsonb;
begin
  v_profile := public.alpinesync_require_session(p_token);

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', p.id,
      'handle', p.handle,
      'display_name', p.display_name,
      'avatar_color', p.avatar_color,
      'skill_level', p.skill_level,
      'created_at', r.created_at
    ) order by r.created_at desc
  ), '[]'::jsonb)
    into v_rows
    from public.alpinesync_referrals r
    join public.alpinesync_profiles p on p.id = r.referred_user_id
   where r.referrer_id = v_profile.id;

  return v_rows;
end;
$$;

create or replace function public.alpinesync_search_users(
  p_token text,
  p_query text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.alpinesync_profiles;
  v_q text := trim(coalesce(p_query, ''));
  v_rows jsonb;
begin
  v_profile := public.alpinesync_require_session(p_token);

  if v_q = '' then
    return '[]'::jsonb;
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', u.id,
      'handle', u.handle,
      'display_name', u.display_name,
      'avatar_color', u.avatar_color,
      'skill_level', u.skill_level,
      'last_mountain_name', u.last_mountain_name
    ) order by u.display_name asc
  ), '[]'::jsonb)
    into v_rows
    from (
      select id, handle, display_name, avatar_color, skill_level, last_mountain_name
        from public.alpinesync_profiles
       where id <> v_profile.id
         and (handle ilike '%' || v_q || '%' or display_name ilike '%' || v_q || '%')
       order by display_name asc
       limit 20
    ) u;

  return v_rows;
end;
$$;

create or replace function public.alpinesync_request_friend(
  p_token text,
  p_target_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.alpinesync_profiles;
  v_existing public.alpinesync_friendships;
begin
  v_profile := public.alpinesync_require_session(p_token);

  if p_target_user_id is null or p_target_user_id = v_profile.id then
    raise exception 'Invalid target user';
  end if;

  select *
    into v_existing
    from public.alpinesync_friendships
   where (requester_id = v_profile.id and addressee_id = p_target_user_id)
      or (requester_id = p_target_user_id and addressee_id = v_profile.id)
   limit 1;

  if v_existing.id is not null then
    if v_existing.addressee_id = v_profile.id and v_existing.status = 'pending' then
      update public.alpinesync_friendships
         set status = 'accepted'
       where id = v_existing.id
       returning * into v_existing;
    end if;
    return to_jsonb(v_existing);
  end if;

  insert into public.alpinesync_friendships (requester_id, addressee_id, status)
  values (v_profile.id, p_target_user_id, 'pending')
  returning * into v_existing;

  return to_jsonb(v_existing);
end;
$$;

create or replace function public.alpinesync_respond_friend(
  p_token text,
  p_friendship_id uuid,
  p_accept boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.alpinesync_profiles;
  v_row public.alpinesync_friendships;
begin
  v_profile := public.alpinesync_require_session(p_token);

  if p_accept then
    update public.alpinesync_friendships
       set status = 'accepted'
     where id = p_friendship_id
       and addressee_id = v_profile.id
     returning * into v_row;
  else
    delete from public.alpinesync_friendships
     where id = p_friendship_id
       and (addressee_id = v_profile.id or requester_id = v_profile.id)
     returning * into v_row;
  end if;

  if v_row.id is null then
    raise exception 'Friendship request not found';
  end if;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.alpinesync_list_friends(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.alpinesync_profiles;
  v_rows jsonb;
begin
  v_profile := public.alpinesync_require_session(p_token);

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'friendship_id', f.id,
      'status', f.status,
      'direction', case when f.requester_id = v_profile.id then 'outgoing' else 'incoming' end,
      'created_at', f.created_at,
      'friend', jsonb_build_object(
        'id', p.id,
        'handle', p.handle,
        'display_name', p.display_name,
        'avatar_color', p.avatar_color,
        'avatar_url', p.avatar_url,
        'skill_level', p.skill_level,
        'last_mountain_name', p.last_mountain_name,
        'sharing_active', p.sharing_active,
        'last_seen_at', p.last_seen_at
      )
    ) order by f.created_at desc
  ), '[]'::jsonb)
    into v_rows
    from public.alpinesync_friendships f
    join public.alpinesync_profiles p
      on p.id = case when f.requester_id = v_profile.id then f.addressee_id else f.requester_id end
   where f.requester_id = v_profile.id
      or f.addressee_id = v_profile.id;

  return v_rows;
end;
$$;

create or replace function public.alpinesync_create_group(
  p_token text,
  p_name text,
  p_mountain_name text,
  p_lng double precision,
  p_lat double precision
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.alpinesync_profiles;
  v_name text := trim(coalesce(p_name, ''));
  v_code text;
  v_group public.alpinesync_groups;
begin
  v_profile := public.alpinesync_require_session(p_token);

  if v_name = '' then
    v_name := v_profile.display_name || '''s Squad';
  end if;

  v_code := upper(substr(encode(gen_random_bytes(3), 'hex'), 1, 6));
  while exists (select 1 from public.alpinesync_groups where code = v_code) loop
    v_code := upper(substr(encode(gen_random_bytes(3), 'hex'), 1, 6));
  end loop;

  insert into public.alpinesync_groups (
    code,
    name,
    created_by,
    active_mountain_name,
    center_lng,
    center_lat
  ) values (
    v_code,
    v_name,
    v_profile.id,
    nullif(trim(coalesce(p_mountain_name, '')), ''),
    p_lng,
    p_lat
  )
  returning * into v_group;

  insert into public.alpinesync_group_members (group_id, user_id, role)
  values (v_group.id, v_profile.id, 'owner')
  on conflict (group_id, user_id) do nothing;

  return to_jsonb(v_group);
end;
$$;

create or replace function public.alpinesync_join_group(
  p_token text,
  p_code text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.alpinesync_profiles;
  v_group public.alpinesync_groups;
begin
  v_profile := public.alpinesync_require_session(p_token);

  select *
    into v_group
    from public.alpinesync_groups
   where upper(code) = upper(trim(coalesce(p_code, '')))
   limit 1;

  if v_group.id is null then
    raise exception 'Group code not found';
  end if;

  insert into public.alpinesync_group_members (group_id, user_id, role)
  values (v_group.id, v_profile.id, 'member')
  on conflict (group_id, user_id) do nothing;

  return to_jsonb(v_group);
end;
$$;

create or replace function public.alpinesync_list_my_groups(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.alpinesync_profiles;
  v_rows jsonb;
begin
  v_profile := public.alpinesync_require_session(p_token);

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', g.id,
      'code', g.code,
      'name', g.name,
      'created_by', g.created_by,
      'active_mountain_name', g.active_mountain_name,
      'center_lng', g.center_lng,
      'center_lat', g.center_lat,
      'created_at', g.created_at,
      'role', gm.role,
      'sharing_location', gm.sharing_location,
      'member_count', (
        select count(*)::integer
          from public.alpinesync_group_members gm2
         where gm2.group_id = g.id
      )
    ) order by g.created_at desc
  ), '[]'::jsonb)
    into v_rows
    from public.alpinesync_group_members gm
    join public.alpinesync_groups g on g.id = gm.group_id
   where gm.user_id = v_profile.id;

  return v_rows;
end;
$$;

create or replace function public.alpinesync_get_group_state(
  p_token text,
  p_group_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.alpinesync_profiles;
  v_group public.alpinesync_groups;
  v_members jsonb;
  v_messages jsonb;
  v_pins jsonb;
begin
  v_profile := public.alpinesync_require_session(p_token);

  if not exists (
    select 1 from public.alpinesync_group_members
     where group_id = p_group_id and user_id = v_profile.id
  ) then
    raise exception 'Not a member of this group';
  end if;

  select * into v_group from public.alpinesync_groups where id = p_group_id;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'group_id', gm.group_id,
      'user_id', gm.user_id,
      'role', gm.role,
      'radio_channel_enabled', gm.radio_channel_enabled,
      'sharing_location', gm.sharing_location,
      'lat', gm.lat,
      'lng', gm.lng,
      'elevation_m', gm.elevation_m,
      'speed_kmh', gm.speed_kmh,
      'bearing_deg', gm.bearing_deg,
      'activity_label', gm.activity_label,
      'updated_at', gm.updated_at,
      'display_name', p.display_name,
      'handle', p.handle,
      'avatar_color', p.avatar_color,
      'skill_level', p.skill_level
    ) order by gm.updated_at desc
  ), '[]'::jsonb)
    into v_members
    from public.alpinesync_group_members gm
    join public.alpinesync_profiles p on p.id = gm.user_id
   where gm.group_id = p_group_id;

  select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at asc), '[]'::jsonb)
    into v_messages
    from (
      select *
        from public.alpinesync_messages
       where group_id = p_group_id
       order by created_at desc
       limit 100
    ) m;

  select coalesce(jsonb_agg(to_jsonb(mp) order by mp.created_at desc), '[]'::jsonb)
    into v_pins
    from public.alpinesync_meetup_pins mp
   where mp.group_id = p_group_id;

  return jsonb_build_object(
    'group', to_jsonb(v_group),
    'members', v_members,
    'messages', v_messages,
    'meetup_pins', v_pins
  );
end;
$$;

create or replace function public.alpinesync_update_member_location(
  p_token text,
  p_group_id uuid,
  p_sharing boolean,
  p_lat double precision,
  p_lng double precision,
  p_elev double precision,
  p_speed double precision,
  p_bearing double precision,
  p_activity text,
  p_radio_enabled boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.alpinesync_profiles;
  v_member public.alpinesync_group_members;
begin
  v_profile := public.alpinesync_require_session(p_token);

  insert into public.alpinesync_group_members (
    group_id, user_id, sharing_location, lat, lng, elevation_m,
    speed_kmh, bearing_deg, activity_label, radio_channel_enabled, updated_at
  ) values (
    p_group_id, v_profile.id, coalesce(p_sharing, false), p_lat, p_lng, p_elev,
    coalesce(p_speed, 0), coalesce(p_bearing, 0), p_activity, coalesce(p_radio_enabled, true), now()
  )
  on conflict (group_id, user_id) do update
    set sharing_location = coalesce(p_sharing, alpinesync_group_members.sharing_location),
        lat = coalesce(p_lat, alpinesync_group_members.lat),
        lng = coalesce(p_lng, alpinesync_group_members.lng),
        elevation_m = coalesce(p_elev, alpinesync_group_members.elevation_m),
        speed_kmh = coalesce(p_speed, alpinesync_group_members.speed_kmh),
        bearing_deg = coalesce(p_bearing, alpinesync_group_members.bearing_deg),
        activity_label = coalesce(p_activity, alpinesync_group_members.activity_label),
        radio_channel_enabled = coalesce(p_radio_enabled, alpinesync_group_members.radio_channel_enabled),
        updated_at = now()
  returning * into v_member;

  update public.alpinesync_profiles
     set last_lat = coalesce(p_lat, last_lat),
         last_lng = coalesce(p_lng, last_lng),
         last_elevation_m = coalesce(p_elev, last_elevation_m),
         sharing_active = coalesce(p_sharing, sharing_active),
         last_seen_at = now()
   where id = v_profile.id;

  return to_jsonb(v_member);
end;
$$;

create or replace function public.alpinesync_send_message(
  p_token text,
  p_group_id uuid,
  p_kind text,
  p_body text,
  p_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.alpinesync_profiles;
  v_msg public.alpinesync_messages;
begin
  v_profile := public.alpinesync_require_session(p_token);

  if not exists (
    select 1 from public.alpinesync_group_members
     where group_id = p_group_id and user_id = v_profile.id
  ) then
    raise exception 'Not a member of this group';
  end if;

  insert into public.alpinesync_messages (
    group_id, sender_id, sender_name, sender_handle, kind, body, payload
  ) values (
    p_group_id,
    v_profile.id,
    v_profile.display_name,
    v_profile.handle,
    coalesce(nullif(trim(p_kind), ''), 'text'),
    coalesce(p_body, ''),
    coalesce(p_payload, '{}'::jsonb)
  )
  returning * into v_msg;

  return to_jsonb(v_msg);
end;
$$;

create or replace function public.alpinesync_create_meetup_pin(
  p_token text,
  p_group_id uuid,
  p_label text,
  p_note text,
  p_lng double precision,
  p_lat double precision,
  p_elev double precision
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.alpinesync_profiles;
  v_pin public.alpinesync_meetup_pins;
begin
  v_profile := public.alpinesync_require_session(p_token);

  if not exists (
    select 1 from public.alpinesync_group_members
     where group_id = p_group_id and user_id = v_profile.id
  ) then
    raise exception 'Not a member of this group';
  end if;

  insert into public.alpinesync_meetup_pins (
    group_id, created_by_name, label, note, lng, lat, elevation_m
  ) values (
    p_group_id,
    v_profile.display_name,
    coalesce(nullif(trim(p_label), ''), 'Meetup Pin'),
    nullif(trim(coalesce(p_note, '')), ''),
    p_lng,
    p_lat,
    coalesce(p_elev, 0)
  )
  returning * into v_pin;

  return to_jsonb(v_pin);
end;
$$;

create or replace function public.alpinesync_delete_meetup_pin(
  p_token text,
  p_pin_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.alpinesync_profiles;
  v_group_id uuid;
begin
  v_profile := public.alpinesync_require_session(p_token);

  select group_id into v_group_id
    from public.alpinesync_meetup_pins
   where id = p_pin_id;

  if v_group_id is null then
    return false;
  end if;

  if not exists (
    select 1 from public.alpinesync_group_members
     where group_id = v_group_id and user_id = v_profile.id
  ) then
    raise exception 'Not authorized to delete meetup pin';
  end if;

  delete from public.alpinesync_meetup_pins where id = p_pin_id;
  return true;
end;
$$;

create or replace function public.alpinesync_save_run(
  p_token text,
  p_mountain_name text,
  p_started_at timestamptz,
  p_ended_at timestamptz,
  p_vertical_m double precision,
  p_distance_m double precision,
  p_top_speed_kmh double precision,
  p_runs_count integer,
  p_lifts_count integer,
  p_track_json jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.alpinesync_profiles;
  v_run public.alpinesync_runs;
begin
  v_profile := public.alpinesync_require_session(p_token);

  insert into public.alpinesync_runs (
    user_id, mountain_name, started_at, ended_at,
    vertical_m, distance_m, top_speed_kmh, runs_count, lifts_count, track_json
  ) values (
    v_profile.id,
    coalesce(nullif(trim(p_mountain_name), ''), 'Unknown Mountain'),
    p_started_at,
    p_ended_at,
    p_vertical_m,
    p_distance_m,
    p_top_speed_kmh,
    p_runs_count,
    p_lifts_count,
    coalesce(p_track_json, '[]'::jsonb)
  )
  returning * into v_run;

  return to_jsonb(v_run);
end;
$$;

create or replace function public.alpinesync_list_runs(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.alpinesync_profiles;
  v_rows jsonb;
begin
  v_profile := public.alpinesync_require_session(p_token);

  select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc), '[]'::jsonb)
    into v_rows
    from (
      select *
        from public.alpinesync_runs
       where user_id = v_profile.id
       order by created_at desc
       limit 100
    ) r;

  return v_rows;
end;
$$;

create or replace function public.alpinesync_delete_run(
  p_token text,
  p_run_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.alpinesync_profiles;
begin
  v_profile := public.alpinesync_require_session(p_token);

  delete from public.alpinesync_runs
   where id = p_run_id
     and user_id = v_profile.id;

  return found;
end;
$$;

create or replace function public.alpinesync_post_lift_report(
  p_token text,
  p_mountain_area text,
  p_feature_id text,
  p_feature_name text,
  p_status text,
  p_wait_minutes integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.alpinesync_profiles;
  v_report public.alpinesync_lift_reports;
begin
  v_profile := public.alpinesync_require_session(p_token);

  insert into public.alpinesync_lift_reports (
    mountain_area, feature_id, feature_name, status, wait_minutes, reporter_id, reporter_handle
  ) values (
    trim(p_mountain_area),
    trim(p_feature_id),
    trim(p_feature_name),
    coalesce(nullif(trim(p_status), ''), 'open'),
    p_wait_minutes,
    v_profile.id,
    v_profile.handle
  )
  returning * into v_report;

  return to_jsonb(v_report);
end;
$$;

create or replace function public.alpinesync_list_lift_reports(p_mountain_area text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_rows jsonb;
begin
  select coalesce(jsonb_agg(to_jsonb(lr) order by lr.created_at desc), '[]'::jsonb)
    into v_rows
    from (
      select *
        from public.alpinesync_lift_reports
       where lower(mountain_area) = lower(trim(coalesce(p_mountain_area, '')))
         and created_at > now() - interval '24 hours'
       order by created_at desc
       limit 100
    ) lr;

  return v_rows;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Grants
-- ---------------------------------------------------------------------------

grant execute on function public.alpinesync_require_session(text) to anon, authenticated;
grant execute on function public.alpinesync_register_email(text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.alpinesync_login_email(text, text) to anon, authenticated;
grant execute on function public.alpinesync_sync_oauth(text) to anon, authenticated;
grant execute on function public.alpinesync_get_session(text) to anon, authenticated;
grant execute on function public.alpinesync_update_profile(text, text, text, text, text) to anon, authenticated;
grant execute on function public.alpinesync_logout(text) to anon, authenticated;
grant execute on function public.alpinesync_register_passkey(text, text, text, text) to anon, authenticated;
grant execute on function public.alpinesync_login_passkey(text) to anon, authenticated;
grant execute on function public.alpinesync_list_referrals(text) to anon, authenticated;
grant execute on function public.alpinesync_search_users(text, text) to anon, authenticated;
grant execute on function public.alpinesync_request_friend(text, uuid) to anon, authenticated;
grant execute on function public.alpinesync_respond_friend(text, uuid, boolean) to anon, authenticated;
grant execute on function public.alpinesync_list_friends(text) to anon, authenticated;
grant execute on function public.alpinesync_create_group(text, text, text, double precision, double precision) to anon, authenticated;
grant execute on function public.alpinesync_join_group(text, text) to anon, authenticated;
grant execute on function public.alpinesync_list_my_groups(text) to anon, authenticated;
grant execute on function public.alpinesync_get_group_state(text, uuid) to anon, authenticated;
grant execute on function public.alpinesync_update_member_location(text, uuid, boolean, double precision, double precision, double precision, double precision, double precision, text, boolean) to anon, authenticated;
grant execute on function public.alpinesync_send_message(text, uuid, text, text, jsonb) to anon, authenticated;
grant execute on function public.alpinesync_create_meetup_pin(text, uuid, text, text, double precision, double precision, double precision) to anon, authenticated;
grant execute on function public.alpinesync_delete_meetup_pin(text, uuid) to anon, authenticated;
grant execute on function public.alpinesync_save_run(text, text, timestamptz, timestamptz, double precision, double precision, double precision, integer, integer, jsonb) to anon, authenticated;
grant execute on function public.alpinesync_list_runs(text) to anon, authenticated;
grant execute on function public.alpinesync_delete_run(text, uuid) to anon, authenticated;
grant execute on function public.alpinesync_post_lift_report(text, text, text, text, text, integer) to anon, authenticated;
grant execute on function public.alpinesync_list_lift_reports(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Public Spectator RPCs (Anonymous Read/Pin by Group Code)
-- ---------------------------------------------------------------------------

create or replace function public.alpinesync_get_spectator_group(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_group public.alpinesync_groups;
  v_members jsonb;
  v_pins jsonb;
begin
  select *
    into v_group
    from public.alpinesync_groups
   where upper(trim(code)) = upper(trim(coalesce(p_code, '')))
   limit 1;

  if v_group.id is null then
    return null;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'user_id', gm.user_id,
        'handle', p.handle,
        'display_name', p.display_name,
        'avatar_color', p.avatar_color,
        'skill_level', p.skill_level,
        'sharing_location', gm.sharing_location,
        'lat', gm.lat,
        'lng', gm.lng,
        'elevation_m', gm.elevation_m,
        'speed_kmh', gm.speed_kmh,
        'bearing_deg', gm.bearing_deg,
        'activity_label', gm.activity_label,
        'updated_at', gm.updated_at
      )
      order by p.display_name asc
    ),
    '[]'::jsonb
  )
  into v_members
  from public.alpinesync_group_members gm
  join public.alpinesync_profiles p on p.id = gm.user_id
  where gm.group_id = v_group.id
    and gm.sharing_location = true
    and gm.lat is not null
    and gm.lng is not null;

  select coalesce(
    jsonb_agg(to_jsonb(mp) order by mp.created_at desc),
    '[]'::jsonb
  )
  into v_pins
  from public.alpinesync_meetup_pins mp
  where mp.group_id = v_group.id;

  return jsonb_build_object(
    'group', to_jsonb(v_group),
    'members', v_members,
    'meetup_pins', v_pins
  );
end;
$$;

grant execute on function public.alpinesync_get_spectator_group(text) to anon, authenticated;

create or replace function public.alpinesync_create_spectator_pin(
  p_code text,
  p_created_by_name text,
  p_label text,
  p_note text default null,
  p_lng double precision default 0,
  p_lat double precision default 0,
  p_elevation_m double precision default 0
)
returns public.alpinesync_meetup_pins
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_group_id uuid;
  v_pin public.alpinesync_meetup_pins;
begin
  select id
    into v_group_id
    from public.alpinesync_groups
   where upper(trim(code)) = upper(trim(coalesce(p_code, '')))
   limit 1;

  if v_group_id is null then
    raise exception 'Squad not found for code %', p_code;
  end if;

  insert into public.alpinesync_meetup_pins (
    group_id, created_by_name, label, note, lng, lat, elevation_m
  )
  values (
    v_group_id,
    coalesce(nullif(trim(p_created_by_name), ''), 'Family Companion'),
    coalesce(nullif(trim(p_label), ''), 'Lunch Meetup'),
    nullif(trim(coalesce(p_note, '')), ''),
    p_lng,
    p_lat,
    p_elevation_m
  )
  returning * into v_pin;

  return v_pin;
end;
$$;

grant execute on function public.alpinesync_create_spectator_pin(text, text, text, text, double precision, double precision, double precision) to anon, authenticated;
