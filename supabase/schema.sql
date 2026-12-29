-- X·O·Y·Z: الحسابات والتصنيف العالمي والأصدقاء.
-- الصقه كاملاً في Supabase ← SQL Editor ثم Run. تشغيله مرة ثانية آمن ولا يحذف شيئاً.
-- لا يصل أي متصفح إلى هذه الجداول: الخادم وحده يقرأها ويكتبها بالمفتاح السري.

create table if not exists public.xoyz_players (
  id uuid primary key references auth.users (id) on delete cascade,
  tag text not null unique check (tag ~ '^#[A-Z0-9]{5}$'),
  name text not null check (char_length(name) between 1 and 14),
  payag integer not null default 0 check (payag >= 0),
  points integer not null default 0,
  wins integer not null default 0,
  draws integer not null default 0,
  losses integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists xoyz_players_rank on public.xoyz_players (payag desc, points desc);

create table if not exists public.xoyz_matches (
  id text primary key,
  p1 uuid references public.xoyz_players (id) on delete set null,
  p2 uuid references public.xoyz_players (id) on delete set null,
  score1 integer not null,
  score2 integer not null,
  winner smallint not null check (winner in (0, 1, 2)), -- 0 تعادل
  forfeit boolean not null default false,
  played_at timestamptz not null default now()
);

create table if not exists public.xoyz_friends (
  player uuid not null references public.xoyz_players (id) on delete cascade,
  friend uuid not null references public.xoyz_players (id) on delete cascade,
  primary key (player, friend),
  check (player <> friend)
);
create index if not exists xoyz_friends_back on public.xoyz_friends (friend);

-- إحصاءات كل حساب لكل نوع لعب. device فارغ = كتبها الخادم، وإلا فهي مجاميع جهاز من أجهزة اللاعب.
create table if not exists public.xoyz_stats (
  player uuid not null references public.xoyz_players (id) on delete cascade,
  kind text not null check (kind in ('ranked', 'public', 'room', 'league', 'bots', 'device', 'dleague', 'old')),
  device text not null default '' check (device ~ '^([A-Za-z0-9]{8})?$'),
  matches integer not null default 0, wins integer not null default 0, draws integer not null default 0, losses integer not null default 0,
  rounds integer not null default 0, rounds_won integer not null default 0, goals integer not null default 0, fives integer not null default 0,
  payag integer not null default 0, namdar integer not null default 0, pahlawan integer not null default 0,
  primary key (player, kind, device)
);
-- أرقام المباريات التي حُسبت، حتى لا تُحسب مباراة مرتين إن أُعيد إرسالها. تُمسح بعد يومين.
create table if not exists public.xoyz_counted (id text primary key, at timestamptz not null default now());
create index if not exists xoyz_counted_at on public.xoyz_counted (at);

-- رمز استرجاع كلمة السر لحسابات «اسم وكلمة سر». تُحفظ بصمته وحدها، والرمز نفسه عند اللاعب.
create table if not exists public.xoyz_recovery (
  player uuid primary key references auth.users (id) on delete cascade,
  hash text not null check (hash ~ '^[0-9a-f]{64}$'),
  tries integer not null default 0,
  tried_at timestamptz not null default now()
);

alter table public.xoyz_recovery enable row level security;
alter table public.xoyz_stats enable row level security;
alter table public.xoyz_counted enable row level security;
alter table public.xoyz_players enable row level security;
alter table public.xoyz_matches enable row level security;
alter table public.xoyz_friends enable row level security;

create or replace function public.xoyz_rank(uid uuid) returns integer
language sql stable set search_path = '' as $$
  select 1 + count(*)::int from public.xoyz_players o, public.xoyz_players me
  where me.id = uid and (o.payag, o.points) > (me.payag, me.points);
$$;

create or replace function public.xoyz_me(uid uuid) returns jsonb
language sql stable set search_path = '' as $$
  select to_jsonb(p) - 'created_at' || jsonb_build_object('rank', public.xoyz_rank(uid), 'recovery', exists (select 1 from public.xoyz_recovery where player = uid), 'stats', (
    select coalesce(jsonb_object_agg(s.kind, to_jsonb(s) - 'kind'), '{}') from (
      select kind, sum(matches)::int as matches, sum(wins)::int as wins, sum(draws)::int as draws, sum(losses)::int as losses,
        sum(rounds)::int as rounds, sum(rounds_won)::int as rounds_won, sum(goals)::int as goals, sum(fives)::int as fives,
        sum(payag)::int as payag, sum(namdar)::int as namdar, sum(pahlawan)::int as pahlawan
      from public.xoyz_stats where player = uid group by kind) s))
  from public.xoyz_players p where p.id = uid;
$$;

-- أول دخول ينشئ اللاعب بمعرّف فريد، وما بعده يعيده كما هو.
create or replace function public.xoyz_login(uid uuid, wanted text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  letters constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  new_tag text;
begin
  while not exists (select 1 from public.xoyz_players where id = uid) loop
    select '#' || string_agg(substr(letters, 1 + floor(random() * 32)::int, 1), '')
      into new_tag from generate_series(1, 5);
    insert into public.xoyz_players (id, tag, name) values (uid, new_tag, left(wanted, 14))
      on conflict do nothing;
  end loop;
  return public.xoyz_me(uid);
end $$;

create or replace function public.xoyz_rename(uid uuid, new_name text) returns void
language sql set search_path = '' as $$
  update public.xoyz_players set name = left(new_name, 14) where id = uid;
$$;

-- نتيجة مباراة تصنيف: فوز 4، تعادل 1، خسارة 0. إعادة إرسال نفس المباراة لا تُحسب مرتين.
create or replace function public.xoyz_record(match_id text, a uuid, b uuid, sa integer, sb integer, win integer, quit boolean) returns boolean
language plpgsql set search_path = '' as $$
begin
  insert into public.xoyz_matches (id, p1, p2, score1, score2, winner, forfeit)
    values (match_id, a, b, sa, sb, win, quit) on conflict (id) do nothing;
  if not found then return false; end if;
  update public.xoyz_players p set
    payag = payag + case when win = 0 then 1 when (win = 1) = (p.id = a) then 4 else 0 end,
    points = points + case when p.id = a then sa else sb end,
    wins = wins + (win <> 0 and (win = 1) = (p.id = a))::int,
    draws = draws + (win = 0)::int,
    losses = losses + (win <> 0 and (win = 1) <> (p.id = a))::int
  where p.id in (a, b);
  return true;
end $$;

-- يضيف مباراة إلى إحصاءات كل حساب لعبها. rows: [{ uid, kind, matches, wins, ... }]
create or replace function public.xoyz_tally(match_id text, rows jsonb) returns boolean
language plpgsql set search_path = '' as $$
begin
  delete from public.xoyz_counted where at < now() - interval '2 days';
  insert into public.xoyz_counted (id) values (match_id) on conflict (id) do nothing;
  if not found then return false; end if;
  insert into public.xoyz_stats as s (player, kind, matches, wins, draws, losses, rounds, rounds_won, goals, fives, payag, namdar, pahlawan)
    select r.uid, r.kind, sum(r.matches), sum(r.wins), sum(r.draws), sum(r.losses), sum(r.rounds), sum(r.rounds_won), sum(r.goals), sum(r.fives), sum(r.payag), sum(r.namdar), sum(r.pahlawan)
    from jsonb_to_recordset(rows) as r(uid uuid, kind text, matches int, wins int, draws int, losses int, rounds int, rounds_won int, goals int, fives int, payag int, namdar int, pahlawan int)
    join public.xoyz_players p on p.id = r.uid group by r.uid, r.kind
  on conflict (player, kind, device) do update set
    matches = s.matches + excluded.matches, wins = s.wins + excluded.wins, draws = s.draws + excluded.draws, losses = s.losses + excluded.losses,
    rounds = s.rounds + excluded.rounds, rounds_won = s.rounds_won + excluded.rounds_won, goals = s.goals + excluded.goals, fives = s.fives + excluded.fives,
    payag = s.payag + excluded.payag, namdar = s.namdar + excluded.namdar, pahlawan = s.pahlawan + excluded.pahlawan;
  return true;
end $$;

-- مجاميع جهاز من أجهزة اللاعب، تحل محل ما أرسله الجهاز نفسه من قبل. 20 جهازاً على الأكثر.
create or replace function public.xoyz_sync(uid uuid, device text, stats jsonb) returns jsonb
language plpgsql set search_path = '' as $$
begin
  if (select count(distinct s.device) from public.xoyz_stats s where s.player = uid and s.device not in ('', xoyz_sync.device)) < 20 then
    insert into public.xoyz_stats as s (player, kind, device, matches, wins, draws, losses, rounds, rounds_won, goals, fives, payag, namdar, pahlawan)
      select uid, k.key, xoyz_sync.device, r.matches, r.wins, r.draws, r.losses, r.rounds, r.rounds_won, r.goals, r.fives, r.payag, r.namdar, r.pahlawan
      from jsonb_each(stats) k, jsonb_to_record(k.value) as r(matches int, wins int, draws int, losses int, rounds int, rounds_won int, goals int, fives int, payag int, namdar int, pahlawan int)
      where k.key <> 'ranked'
    on conflict on constraint xoyz_stats_pkey do update set
      matches = excluded.matches, wins = excluded.wins, draws = excluded.draws, losses = excluded.losses, rounds = excluded.rounds, rounds_won = excluded.rounds_won,
      goals = excluded.goals, fives = excluded.fives, payag = excluded.payag, namdar = excluded.namdar, pahlawan = excluded.pahlawan;
  end if;
  return public.xoyz_me(uid);
end $$;

-- يحفظ بصمة رمز جديد. false: الحساب دخل بـ Google وليست له كلمة سر.
create or replace function public.xoyz_set_recovery(uid uuid, code_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.xoyz_recovery (player, hash) select id, code_hash from auth.users where id = uid and email like 'u-%@players.xoyz.invalid'
    on conflict (player) do update set hash = excluded.hash, tries = 0;
  return found;
end $$;

-- يعيد رقم الحساب إن صح الاسم والرمز، و'slow' بعد 5 محاولات خاطئة في الساعة، وإلا null.
create or replace function public.xoyz_recover(login_email text, code_hash text) returns text
language plpgsql security definer set search_path = '' as $$
declare r public.xoyz_recovery;
begin
  select x.* into r from public.xoyz_recovery x join auth.users u on u.id = x.player where u.email = login_email for update of x;
  if not found then return null; end if;
  if r.tried_at < now() - interval '1 hour' then r.tries := 0; end if;
  if r.tries >= 5 then return 'slow'; end if;
  if r.hash = code_hash then update public.xoyz_recovery set tries = 0 where player = r.player; return r.player::text; end if;
  update public.xoyz_recovery set tries = r.tries + 1, tried_at = now() where player = r.player;
  return null;
end $$;

create or replace function public.xoyz_top() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(t), '[]') from (
    select rank() over (order by payag desc, points desc)::int as rank, tag, name, payag, points, wins
    from public.xoyz_players where wins + draws + losses > 0
    order by payag desc, points desc, tag limit 50) t;
$$;

-- الصداقة متبادلة: لا تكتمل حتى يضيف كل منكما الآخر. mine = أضفته، back = أضافني.
create or replace function public.xoyz_friends_of(uid uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(t order by t.mine and t.back desc, t.name), '[]') from (
    select p.id, p.tag, p.name, p.payag,
      exists (select 1 from public.xoyz_friends f where f.player = uid and f.friend = p.id) as mine,
      exists (select 1 from public.xoyz_friends f where f.player = p.id and f.friend = uid) as back
    from public.xoyz_players p
    where p.id in (select friend from public.xoyz_friends where player = uid
                   union select player from public.xoyz_friends where friend = uid)
    limit 200) t;
$$;

create or replace function public.xoyz_befriend(uid uuid, other_tag text) returns boolean
language plpgsql set search_path = '' as $$
declare other uuid;
begin
  select id into other from public.xoyz_players where tag = upper(other_tag);
  if other is null or other = uid then return false; end if;
  if (select count(*) from public.xoyz_friends where player = uid) >= 100 then return false; end if;
  insert into public.xoyz_friends values (uid, other) on conflict do nothing;
  return true;
end $$;

-- يزيل العلاقة من الطرفين.
create or replace function public.xoyz_unfriend(uid uuid, other_tag text) returns void
language sql set search_path = '' as $$
  delete from public.xoyz_friends f using public.xoyz_players p
  where p.tag = other_tag and ((f.player = uid and f.friend = p.id) or (f.friend = uid and f.player = p.id));
$$;

-- المنع أولاً ثم السماح للخادم وحده.
revoke all on public.xoyz_players, public.xoyz_matches, public.xoyz_friends, public.xoyz_stats, public.xoyz_counted, public.xoyz_recovery from anon, authenticated;
grant all on public.xoyz_players, public.xoyz_matches, public.xoyz_friends, public.xoyz_stats, public.xoyz_counted, public.xoyz_recovery to service_role;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'xoyz\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
