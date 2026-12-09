# End of module — delete a class's data

> 💡 [Claude-proposed — to validate] The retention period is not decided yet. The draft policy says: end of the module + 6 months, 12 months at most.

The pilot keeps students' data only as long as the retention policy says. When that time comes, one person runs the steps below on **prod**, in the Supabase SQL editor, signed in with the founders' account. The procedure was tested on pulse-dev on 9 Dec 2026, inside a transaction that was rolled back.

What disappears: the class, its students' profiles, their attempts and answers, and their sign-in accounts (unless the account still belongs to another class, or to a founder). What stays: the module and its tests, which carry no student data and are reused.

## 1. Find the class

```sql
select c.id, c.name, c.institution, count(p.*) as profiles
from public.classes c left join public.student_profiles p on p.class_id = c.id
group by c.id order by c.created_at;
```

Copy the class's `id`.

## 2. Keep what the pilot evaluation needs, without names

One row per question and answer, counted. No name, no email.

```sql
select q.position, q.prompt, a.response, count(*) as students
from public.answers a
join public.test_questions q on q.id = a.question_id
join public.student_profiles p on p.id = a.student_profile_id
where p.class_id = '<CLASS_ID>'
group by q.position, q.prompt, a.response
order by q.position, students desc;
```

Export it as CSV from the SQL editor if needed. Open answers (short, judgment) can carry a name the student typed: read them before keeping them.

## 3. Delete

Run it as one block. Replace `<CLASS_ID>` twice.

```sql
begin;

create temp table doomed on commit drop as
  select id, user_id from public.student_profiles where class_id = '<CLASS_ID>';

-- Answers and attempts refuse a cascading delete on purpose: remove them first.
delete from public.answers  where student_profile_id in (select id from doomed);
delete from public.attempts where student_profile_id in (select id from doomed);
delete from public.student_profiles where id in (select id from doomed);

-- Sign-in accounts, unless they still belong to another class or to a founder.
delete from auth.users u
where u.id in (select user_id from doomed where user_id is not null)
  and not exists (select 1 from public.student_profiles p where p.user_id = u.id)
  and not exists (select 1 from public.staff_accounts s where s.user_id = u.id);

-- The class itself (its link to the module goes with it).
delete from public.classes where id = '<CLASS_ID>';

commit;
```

## 4. Check, then finish

```sql
select (select count(*) from public.student_profiles where class_id = '<CLASS_ID>') as profiles_left,
       (select count(*) from public.classes where id = '<CLASS_ID>') as class_left;
```

Both must be 0. Then:

- delete the named CSV exports of raw results from your computers;
- destroy the paper copies;
- the nightly encrypted backups that still hold the class expire by themselves within 30 days;
- note the date in the Decision Log.

## One student asks to be erased

Same block, with `where id = '<PROFILE_ID>'` in place of `where class_id = '<CLASS_ID>'` in the first statement, and without the last `delete from public.classes`. Answer the student within a month.
