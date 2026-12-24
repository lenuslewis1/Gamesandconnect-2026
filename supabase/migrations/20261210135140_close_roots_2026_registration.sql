-- Roots Connect & Celebrate 2026 has ended. Reject visitor submissions from old tabs.
-- The existing registration rows and approved admin read policy remain unchanged.
alter policy "Visitors submit Key and Roots registrations"
on public.key_roots_registrations
with check (false);
