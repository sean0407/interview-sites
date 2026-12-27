-- 等候名單。每個品牌各有自己的資料庫，結構相同。用資料庫擁有者執行一次。
-- 執行前先建立網站用的帳號 notify_web（只有登入權限）。它只能呼叫下面三個函式，讀不到名單，
-- 所以網站的密鑰外洩也倒不出 Email。
create table waitlist (
  email       text primary key check (email = lower(email) and length(email) between 6 and 254),
  place       text not null check (place in ('practice', 'price', 'score', 'cost')),
  notice      text not null check (length(notice) <= 10), -- 登記時看到的說明版本
  created_at  timestamptz not null default now(),
  notified_at timestamptz                                  -- 開放通知寄出的時間
);
revoke all on waitlist from public;

-- 重複登記：以最後一次為準，因為對方又看過並同意了一次新的說明。
create function notify_add(p_email text, p_place text, p_notice text) returns void
language sql security definer set search_path = pg_catalog, pg_temp as $$
  insert into public.waitlist (email, place, notice) values (p_email, p_place, p_notice)
  on conflict (email) do update set place = excluded.place, notice = excluded.notice, created_at = now(), notified_at = null;
$$;

create function notify_forget(p_email text) returns void
language sql security definer set search_path = pg_catalog, pg_temp as $$
  delete from public.waitlist where email = p_email;
$$;

-- 通知寄出後 30 天、登記後 12 個月，先到先刪。
create function notify_sweep() returns integer
language sql security definer set search_path = pg_catalog, pg_temp as $$
  with gone as (
    delete from public.waitlist
    where notified_at <= now() - interval '30 days' or created_at <= now() - interval '12 months'
    returning 1
  ) select count(*)::int from gone;
$$;

revoke all on function notify_add(text, text, text), notify_forget(text), notify_sweep() from public;
grant execute on function notify_add(text, text, text), notify_forget(text), notify_sweep() to notify_web;
