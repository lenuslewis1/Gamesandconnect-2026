# Managing an event

Open /event-control and sign in. **All events** lists the events your account can access. Search by name or venue. Dates determine which events appear under Upcoming, In progress and Past.

## Set up

1. A super admin selects **New event**. Start blank or copy an event. Enter the name, venue and start. The suggested end is four hours later and can be changed. Check the time zone and points limit under the optional settings.
2. Choose **Programme only** for a gathering without games. Selecting a game enables competition tools. Select **Next · Plan programme**.
3. Add games in order, or start with the registration, welcome and closing outline. Each new item goes before closing remarks. Adjust minutes or use the arrows to reorder. Turn on **Show gaps between activities** for breaks or overlapping sessions. Select **Save event plan**.
4. Under **Event setup**, check equipment, staff access and event details. Staff can find their account ID under **All events**. Assign facilitators in the programme or game brief.
5. Use **Guests & teams** to add guests in advance. Add teams, preview the allocation and check it before publishing. For a programme-only event, use **Guests**.

## Run the event

- **Overview** shows the current activity and what follows. Select **Check-in** to find arriving guests. Check in a clear match directly. Verify flagged guests first. Register unexpected guests as walk-ins.
- **Run event** opens the programme. Start, pause, resume or complete activities here or on Overview. Select a programme row to see its instructions or extend its timer. Once play starts, use the programme for live changes.
- For a game, review the rules. **Preview controls** opens the workspace without starting the programme timer. **Start game** starts the timer. Use the game controls to publish to the audience.
- **Live display** opens the projector view and controls announcements, activities and team seating.
- **Results** brings together scoring, standings and awards. Choose a team’s game cell to enter points. Staff can also submit results for review.

## Close and reuse

Clear the audience display when finished. **Reports** contains exports, charts and operator history. Use **All events** to switch events.

A copy shifts activity times to the new start. Review the closing time, notes and equipment. Staff, guests, results and timers stay with the original. Equipment starts unchecked. Competition copies include games, question banks and team names. Roots-specific automatic scoring and registration integrations stay with Roots.

Durations and team sizes in the library are suggestions. Custom games belong to their event and can be reused by copying it. Removing a saved game requires confirmation. Games with fixtures, scores or representatives are protected.

## Release

Apply supabase/migrations/20261213131607_reusable_event_management.sql followed by supabase/migrations/20261213133342_event_game_selection.sql after the existing event migrations before deploying the dashboard. The local rehearsal database is temporary.
