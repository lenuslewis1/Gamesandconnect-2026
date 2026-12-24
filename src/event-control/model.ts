export const rootEvent = 'roots-2026';
export const rootsTeamSetupId = '169b3b6c-2987-4f75-8745-d52d51027938';
export const teamSetupInstructions = 'Choose a captain and team name, and create your chant.';
export const usesCheckIn = (eventId: string) => eventId !== rootEvent;
export const controlPath = '/event-control';
export const displayPath = '/event-display';
export const gameView = (gameId: string) => `games?game=${encodeURIComponent(gameId)}`;

const rootsGameResults: Readonly<Record<string,string>> = {
  chants: 'Enter the judges’ points from 0 to 10.',
  jenga: 'Record the two tower-group winners and the final winner in the Jenga game tab. The winner earns 10 points, the runner-up 5, and other participating teams 2.',
  limbo: 'Use the Limbo game tab to record total successful passes. Each team earns 3 participation points plus 1 point per successful pass.',
  charades: 'Enter the number of correct guesses. A scored Charades round automatically adds 2 points per correct guess.',
  kahoot: 'Enter the number of correct answers with the word “correct”, such as 12 correct. Each correct answer adds 2 points.',
  fitness: 'Enter measurements as 12 push-ups, 25 seconds plank, 15 squats to award game points. For placement scoring, enter the official ranks as 2 + 4 + 1.',
  tug: 'Record match winners in the Tug of War game tab. Each match win earns 5 points and each loss earns 0. Byes earn no points.',
  reaction: 'Enter the team’s combined survival score.',
};

export function rootsResultHint(eventId: string, gameId: string) {
  if (eventId !== rootEvent || !Object.hasOwn(rootsGameResults,gameId)) return null;
  return rootsGameResults[gameId] + (gameId === 'fitness' ?
    ' For tied placements, add a slash and the tie-break order, such as 12 / 1 for first in the tie.' : '');
}

export type Role = 'super_admin' | 'event_lead' | 'facilitator' | 'judge' | 'technical' | 'check_in' | 'viewer';
export const roleLabels: Record<Role, string> = {
  super_admin: 'Super Admin', event_lead: 'Event Lead', facilitator: 'Facilitator',
  judge: 'Judge / Scorekeeper', technical: 'Technical Coordinator', check_in: 'Check-In Officer', viewer: 'Display Viewer',
};
export type Status = 'upcoming' | 'preparing' | 'ready' | 'in_progress' | 'paused' | 'completed' | 'skipped';
export const statusLabels: Record<Status, string> = {
  upcoming: 'Upcoming', preparing: 'Preparing', ready: 'Ready', in_progress: 'In progress',
  paused: 'Paused', completed: 'Completed', skipped: 'Skipped',
};
type Timestamp = string;
export type EventInfo = {
  id: string; name: string; venue: string; time_zone: string; starts_at: Timestamp; closes_at: Timestamp;
  competition: boolean; points_cap: number; allocations_published_at: Timestamp | null;
};
export type Team = { number: number; name: string; colour: string; captain: string | null; deputy: string | null };
export type Person = {
  id: string; full_name: string; organisation: string; department: string; walk_in: boolean; attendance: string | null;
  created_at: Timestamp; game_preferences: string[]; activity_type: string | null; captain_interest: string | null;
  team: number | null; checked_at: Timestamp | null; checked_by: string | null;
};
export type Staff = { user_id: string; name: string; role: Role; ready: boolean };
export type Game = {
  id: string; name: string; description: string; objectives: string; rules: string; equipment: string; facilitator: string | null;
  representatives: number; participation: string; voluntary: boolean; strenuous: boolean;
};
export type Activity = {
  id: string; title: string; position: number; game: string | null; facilitator: string | null; equipment: string;
  instructions: string; notes?: string; status: Status; scheduled_start: Timestamp; scheduled_end: Timestamp;
  started_at: Timestamp | null; ended_at: Timestamp | null; deadline: Timestamp | null; paused_seconds: number | null;
};
export type Score = { game: string; team: number; raw: string; points: number | null; status: 'submitted' | 'approved' | 'rejected'; note: string; updated_at: Timestamp };
export type Representative = { game: string; team: number; person: string; opted_in: boolean };
export type ItemKind = 'equipment' | 'charades' | 'quiz' | 'fixtures' | 'awards' | 'incidents';
export type Item = { id: string; kind: ItemKind; title: string; details: string; done: boolean; owner: string };
export type GameDisplayStage = {
  heading: string; team?: string; detail?: string; seconds?: number; deadline?: Timestamp; lines?: string[];
};
export type ChantsWheelTeam = { name: string; colour: string; dimmed?: boolean };
export type GameDisplayFrame = GameDisplayStage & {
  wheel?: { rotation: number; eligible: number[] };
  prompt_id?: string;
};
export type DisplaySnapshot = {
  event: string; venue: string; mode: 'activity' | 'announcement' | 'leaderboard' | 'charades' | 'seating' | 'rules' | 'idle'; points_cap: number;
  rules?: string;
  activity?: Pick<Activity, 'id' | 'title' | 'status' | 'deadline' | 'paused_seconds'>; announcement?: string;
  stage?: GameDisplayStage & { wheel?: { rotation: number; teams: ChantsWheelTeam[] }; prompt?: string };
  leaderboard?: { name: string; colour: string; points: number }[]; final?: boolean;
  seating?: Pick<Team, 'number' | 'name' | 'colour'>;
  charades?: { state: 'ready' | 'playing' | 'finished'; team?: string; prompt?: string; correct?: number; deadline?: Timestamp };
};
export type Snapshot = {
  role: Role; event: EventInfo; teams: Team[]; people: Person[]; staff: Staff[]; activities: Activity[];
  games: Game[]; scores: Score[]; representatives: Representative[]; items: Item[]; display: DisplaySnapshot | null;
  audit: { id: number; actor: string | null; action: string; occurred_at: Timestamp }[];
};
export type RegistrationDetails = { phone: string | null; email: string | null; accessibility: string | null; sex?: string; mixed_team?: string; games_availability?: string; attendee_type?: string };
export type Save = (operation: string, payload: Record<string, unknown>) => Promise<boolean>;

export const isLead = (role: Role) => role === 'super_admin' || role === 'event_lead';
export const isClerk = (role: Role) => isLead(role) || role === 'check_in';
export const teamFor = (teams: Team[], number: number | null) => teams.find(team => team.number === number);
export const counts = (values: string[]) => Object.entries(values.reduce<Record<string, number>>((totals, value) => {
  totals[value] = (totals[value] ?? 0) + 1;
  return totals;
}, Object.create(null))).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
export const time = (value: string, timeZone: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' }).format(new Date(value));
export const date = (value: string, timeZone: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date(value));
export function timeInput(value: string, timeZone: string) {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(value));
  return parts.replace(' ', 'T');
}
export function remaining(activity: Pick<Activity, 'status' | 'deadline' | 'paused_seconds'>, now: number) {
  if (activity.status === 'paused') return activity.paused_seconds ?? 0;
  return activity.deadline ? Math.max(0, Math.ceil((Date.parse(activity.deadline) - now) / 1000)) : 0;
}
export const duration = (seconds: number) => [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
  .map(unit => String(unit).padStart(2, '0')).join(':');
export function programme(activities: Activity[]) {
  const active = activities.find(activity => activity.status === 'in_progress' || activity.status === 'paused');
  const next = activities.find(activity => ['upcoming', 'preparing', 'ready'].includes(activity.status));
  const completed = activities.filter(activity => activity.status === 'completed').length;
  const resolved = completed + activities.filter(activity => activity.status === 'skipped').length;
  return { active, next, completed, progress: activities.length ? Math.round(resolved / activities.length * 100) : 0 };
}
export function standings(teams: Team[], scores: Score[]) {
  return teams.map(team => ({
    ...team, points: scores.reduce((sum, score) => sum + (score.team === team.number && score.status === 'approved' ? score.points ?? 0 : 0), 0),
  })).sort((a, b) => b.points - a.points || a.number - b.number)
    .map((team, _index, order) => ({ ...team, rank: 1 + order.findIndex(row => row.points === team.points) }));
}

export function previewAllocation(teams: Team[], people: Person[]) {
  const groups = teams.map(team => ({ team, people: people.filter(person => person.team === team.number) }));
  if (!groups.length) return [];
  const unassigned = people.filter(person => person.team === null && person.attendance !== 'No');
  const orgCounts = new Map(counts(unassigned.map(person => person.organisation)));
  const pool = [...unassigned].sort((a, b) =>
    Number(Boolean(b.captain_interest && b.captain_interest !== 'No')) - Number(Boolean(a.captain_interest && a.captain_interest !== 'No'))
    || (orgCounts.get(b.organisation) ?? 0) - (orgCounts.get(a.organisation) ?? 0)
    || a.organisation.localeCompare(b.organisation) || a.department.localeCompare(b.department) || a.id.localeCompare(b.id));
  function criteria(person: Person, members: Person[]) {
    return [
      members.length,
      members.filter(member => member.organisation === person.organisation).length,
      members.filter(member => member.department === person.department).length,
      person.captain_interest && person.captain_interest !== 'No'
        ? members.filter(member => member.captain_interest && member.captain_interest !== 'No').length : 0,
      members.reduce((sum, member) => sum + Number(Boolean(person.activity_type && member.activity_type === person.activity_type))
        + member.game_preferences.filter(game => person.game_preferences.includes(game)).length, 0),
    ];
  }
  return pool.map(person => {
    const ranked = groups.map(group => ({ group, criteria: [...criteria(person, group.people), group.team.number] }))
      .sort((a, b) => {
        const difference = a.criteria.findIndex((value, index) => value !== b.criteria[index]);
        return difference < 0 ? 0 : a.criteria[difference] - b.criteria[difference];
      });
    const winner = ranked[0].group;
    winner.people.push(person);
    return { person: person.id, team: winner.team.number };
  });
}

export function downloadCsv(filename: string, rows: (string | number | null)[][]) {
  const csv = rows.map(row => row.map(cell => {
    const value = String(cell ?? '');
    const safe = typeof cell === 'string' && /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function participantExport(event: EventInfo, people: Person[], teams: Team[]) {
  const includeCheckIn = usesCheckIn(event.id);
  downloadCsv(event.id + '-participants.csv', [
    ['Name', 'Organisation', 'Department', 'Team', 'Attendance', ...(includeCheckIn ? ['Checked in (local event time)', 'Walk-in'] : []), 'Game preferences'],
    ...people.map(person => [person.full_name, person.organisation, person.department, teamFor(teams, person.team)?.name ?? '',
      person.attendance, ...(includeCheckIn ? [
        person.checked_at ? date(person.checked_at, event.time_zone) + ' ' + time(person.checked_at, event.time_zone) : '',
        person.walk_in ? 'Yes' : 'No',
      ] : []), person.game_preferences.join('; ')]),
  ]);
}
