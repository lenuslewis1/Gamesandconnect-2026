export const limboPlayCue = 'Dance and go under the bar';
export const limboPlayRules = 'Everyone joins one long line. Take turns dancing under the bar without touching it or falling. Lower the bar between turns while it is safe to do so.';

export const rootsGameRules = [
  {
    id: 'chants',
    name: 'Team Chants',
    howToPlay: 'Your team has one minute to present its name and chant.',
    scoring: 'Judges award up to 10 points for creativity, coordination and team spirit.',
  },
  {
    id: 'jenga',
    name: 'Giant Jenga',
    howToPlay: 'Choose three representatives. Take turns removing a block and stacking it on top. If your team causes the tower to collapse, your team is eliminated.',
    scoring: 'Earn 2 points for each successful move.',
  },
  {
    id: 'limbo',
    name: 'Limbo',
    howToPlay: limboPlayRules,
    scoring: 'Scoring begins when fewer than 10 participants remain across all teams. Each team earns 1 point per participant still standing.',
  },
  {
    id: 'charades',
    name: 'Charades',
    howToPlay: 'Your team has one minute to guess as many acted-out prompts as possible.',
    scoring: 'Earn 2 points for each correct guess.',
  },
  {
    id: 'kahoot',
    name: 'Kahoot',
    howToPlay: 'Use one phone per team and work together to answer 20 quiz questions.',
    scoring: 'Earn 2 points for each correct answer. Ties are broken using the Kahoot leaderboard.',
  },
  {
    id: 'fitness',
    name: 'Corporate Fitness Challenge',
    howToPlay: 'Nominate one different volunteer per team for each exercise: push-ups, squats and plank. Two teams compete at a time. Both nominees start together. Keep doing valid push-ups or squats until one nominee stops or loses form. In plank, the longer valid hold wins.',
    scoring: 'The winner advances to the next round of that exercise. Earn 1 championship point per valid push-up or squat and 2 points per full 10 seconds of a valid plank hold.',
  },
  {
    id: 'tug',
    name: 'Tug of War',
    howToPlay: 'Choose six representatives to pull against another team of six.',
    scoring: 'The winning team earns 5 points. The losing team earns 2 participation points.',
  },
  {
    id: 'reaction',
    name: 'Reaction Game',
    howToPlay: 'Choose five representatives. React to the colour called by the facilitator: Blue, Red or Yellow. A player who reacts incorrectly is eliminated.',
    scoring: 'Earn 1 point for each correct movement.',
  },
] as const;
