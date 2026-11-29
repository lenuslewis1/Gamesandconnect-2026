create table public.key_roots_registrations (
  id uuid primary key,
  created_at timestamptz not null default now(),
  netlify_submission_id text unique,
  full_name text not null check (length(btrim(full_name)) between 1 and 150),
  organisation text not null check (organisation in ('Key Architectural', 'Roots Hospitality International', 'Other / Invited Guest', 'Key Architects')),
  department text not null check (length(btrim(department)) between 1 and 150),
  sex text check (length(sex) <= 40),
  phone text check (length(phone) <= 40),
  email text check (length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+$'),
  game_preferences text[] not null default '{}' check (cardinality(game_preferences) <= 8 and game_preferences <@ array[
    'Giant Jenga', 'Limbo', 'Industry Charades', 'Kahoot Live Quiz', 'Corporate Fitness Challenge',
    'Tug of War', 'Left & Right Reaction Challenge', 'Happy to participate in any game'
  ]),
  activity_type text check (activity_type in (
    'Active and physical games', 'Strategy and mental challenges', 'Creative and entertainment activities',
    'A mixture of everything', 'Light activities and team support'
  )),
  captain_interest text check (captain_interest in ('Yes', 'No', 'I''m open to it')),
  accessibility text check (length(accessibility) <= 1000),
  attendance text check (attendance in ('Yes', 'No', 'Yet to confirm')),
  attendee_type text check (attendee_type in ('Employee', 'Invited guest')),
  games_availability text check (games_availability in ('Yes', 'Partially', 'Not sure')),
  mixed_team text check (mixed_team in ('Yes', 'No preference', 'Prefer not to')),
  acknowledged boolean not null default false
);

-- Corporate registration responses are isolated from website contact and SMS triggers.
alter table public.key_roots_registrations enable row level security;
revoke all on public.key_roots_registrations from public, anon, authenticated;
grant insert (
  id, full_name, organisation, department, sex, phone, email, game_preferences,
  activity_type, accessibility, attendance, attendee_type, games_availability, mixed_team, acknowledged
) on public.key_roots_registrations to anon, authenticated;
grant select on public.key_roots_registrations to authenticated;
grant select, insert, update, delete on public.key_roots_registrations to service_role;

create policy "Visitors submit Key and Roots registrations"
on public.key_roots_registrations for insert to anon, authenticated
with check (
  acknowledged and attendance is not null
  and (sex is null or sex in ('Male', 'Female'))
  and organisation <> 'Key Architects'
);

create policy "Approved admins read Key and Roots registrations"
on public.key_roots_registrations for select to authenticated
using (lower((select auth.jwt()) ->> 'email') in (
  'mariame@ryamchouu.com', 'tunde@ryamchouu.com', 'gamesandconnectgh@gmail.com'
));
