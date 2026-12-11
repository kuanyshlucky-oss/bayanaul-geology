-- 025: карточка сотрудника для руководства: что делал, когда входил, с какого устройства.
--  * log_event: при входе можно передать устройство ({"device": "Компьютер · Chrome, Windows"}),
--    новое событие doc.denied — сервер отказал в действии (например, сотрудник пытался удалить документ).
--  * user_card(id, дней): сводка по сотруднику (счётчики, активность по дням, частые документы, аккаунт).
--  * user_events(id, ...): лента его действий и действий руководства с его аккаунтом, по страницам.
-- Только для руководства. Можно применять повторно.

create or replace function public.log_event(p_action text, p_details jsonb default null) returns void
language plpgsql security definer set search_path = public as $$
declare d jsonb := null;
begin
  if not public.is_staff() then return; end if;
  if p_action not in ('auth.login','auth.logout','auth.mfa_enroll','doc.denied') then
    raise exception 'Неизвестное событие';
  end if;
  -- в журнал попадают только известные поля и короткие строки
  if p_action = 'auth.login' and p_details ? 'device' then
    d := jsonb_build_object('device', left(p_details->>'device', 80));
  elsif p_action = 'doc.denied' then
    d := jsonb_strip_nulls(jsonb_build_object('what', left(p_details->>'what', 80), 'title', left(p_details->>'title', 200)));
  end if;
  insert into public.audit_log (user_id, action, target, details)
  values (auth.uid(), p_action,
          case when p_action = 'doc.denied' and (p_details->>'doc') ~ '^[0-9a-f-]{36}$' then p_details->>'doc' end, d);
end $$;
revoke all on function public.log_event(text, jsonb) from public, anon;
grant execute on function public.log_event(text, jsonb) to authenticated;

create index if not exists audit_log_user_idx on public.audit_log (user_id, id desc);
create index if not exists audit_log_target_idx on public.audit_log (target, id desc);

-- Сводка по сотруднику
create or replace function public.user_card(p_user uuid, p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public, auth as $$
declare
  days int := least(greatest(coalesce(p_days, 30), 1), 365);
  since timestamptz := date_trunc('day', now()) - make_interval(days => days - 1);
  u jsonb; pr public.profiles; mfa boolean := null; email text; r jsonb;
begin
  if not public.is_admin() then raise exception 'Только для руководства' using errcode = '42501'; end if;
  select to_jsonb(x) into u from auth.users x where x.id = p_user;
  if u is null then raise exception 'Сотрудник не найден'; end if;
  select * into pr from public.profiles where id = p_user;
  email := u->>'email';
  if to_regclass('auth.mfa_factors') is not null then
    execute 'select exists(select 1 from auth.mfa_factors where user_id = $1 and status = ''verified'')' into mfa using p_user;
  end if;
  select jsonb_build_object(
    'id', p_user, 'full_name', pr.full_name, 'phone', pr.phone, 'role', pr.role, 'active', pr.active, 'email', email,
    'created_at', u->>'created_at', 'last_sign_in_at', u->>'last_sign_in_at', 'mfa', mfa, 'days', days,
    'created_by', (select jsonb_build_object('at', a.at, 'name', p.full_name) from audit_log a left join profiles p on p.id = a.user_id
                   where a.action = 'user.create' and a.target = p_user::text order by a.id limit 1),
    'password_at', (select max(a.at) from audit_log a where (a.action = 'user.temp_password' and a.target = p_user::text)
                    or (a.action = 'user.reset_password' and a.details->>'email' = email)),
    'last', (select jsonb_build_object('at', a.at, 'action', a.action) from audit_log a where a.user_id = p_user order by a.id desc limit 1),
    'device', (select a.details->>'device' from audit_log a where a.user_id = p_user and a.action = 'auth.login' and a.details ? 'device' order by a.id desc limit 1),
    'counts', (select jsonb_build_object(
        'login',    count(*) filter (where a.action = 'auth.login'),
        'upload',   count(*) filter (where a.action in ('doc.upload','doc.new_version')),
        'view',     count(*) filter (where a.action = 'doc.view'),
        'download', count(*) filter (where a.action = 'doc.download'),
        'edit',     count(*) filter (where a.action in ('doc.edit','doc.restore_version')),
        'delete',   count(*) filter (where a.action in ('doc.delete','doc.purge')),
        'denied',   count(*) filter (where a.action = 'doc.denied'))
      from audit_log a where a.user_id = p_user and a.at >= since),
    'per_day', (select jsonb_agg(jsonb_build_object('d', g.d::date, 'n', coalesce(c.n, 0)) order by g.d)
      from generate_series(since, date_trunc('day', now()), interval '1 day') g(d)
      left join (select date_trunc('day', a.at) d, count(*) n from audit_log a
                 where a.user_id = p_user and a.at >= since and a.action not in ('doc.index') group by 1) c on c.d = g.d),
    'top', (select coalesce(jsonb_agg(t order by t.n desc), '[]'::jsonb) from (
        select d.title, count(*) n from audit_log a join documents d on d.id::text = a.target
        where a.user_id = p_user and a.action in ('doc.view','doc.download') and a.at >= since
        group by d.title order by count(*) desc limit 3) t)
  ) into r;
  return r;
end $$;
revoke all on function public.user_card(uuid, int) from public, anon;
grant execute on function public.user_card(uuid, int) to authenticated;

-- Лента: его действия и действия руководства с его аккаунтом
create or replace function public.user_events(p_user uuid, p_limit int default 50, p_before bigint default null,
  p_group text default null, p_days int default null, p_q text default null)
returns table (id bigint, at timestamptz, action text, target text, details jsonb, actor_id uuid, actor_name text, doc_title text)
language plpgsql stable security definer set search_path = public, auth as $$
declare em text; q text := nullif(btrim(coalesce(p_q, '')), '');
begin
  if not public.is_admin() then raise exception 'Только для руководства' using errcode = '42501'; end if;
  select x.email::text into em from auth.users x where x.id = p_user;
  return query
    select a.id, a.at, a.action, a.target, a.details, a.user_id, p.full_name, d.title
    from public.audit_log a
    left join public.profiles p on p.id = a.user_id
    left join public.documents d on d.id::text = a.target
    where (a.user_id = p_user
           or (a.action like 'user.%' and (a.target = p_user::text or (a.action = 'user.reset_password' and a.details->>'email' = em))))
      and a.action <> 'doc.index'
      and (p_before is null or a.id < p_before)
      and (p_days is null or a.at >= date_trunc('day', now()) - make_interval(days => greatest(p_days, 1) - 1))
      and (p_group is null
        or (p_group = 'auth'   and a.action in ('auth.login','auth.logout','auth.mfa_enroll'))
        or (p_group = 'upload' and a.action in ('doc.upload','doc.new_version'))
        or (p_group = 'view'   and a.action in ('doc.view','doc.download'))
        or (p_group = 'edit'   and a.action in ('doc.edit','doc.restore_version','doc.undelete'))
        or (p_group = 'delete' and a.action in ('doc.delete','doc.purge','doc.denied'))
        or (p_group = 'admin'  and a.action like 'user.%'))
      and (q is null or d.title ilike '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%'
                     or a.details->>'title' ilike '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%'
                     or a.details->>'file' ilike '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%')
    order by a.id desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;
revoke all on function public.user_events(uuid, int, bigint, text, int, text) from public, anon;
grant execute on function public.user_events(uuid, int, bigint, text, int, text) to authenticated;
