export const limboPlayCue = 'Dance and go under the bar';
export const limboPlayRules = 'Choose three participants per team. All selected participants join one long line. Take turns dancing under the bar without touching it or falling. Lower the bar between turns while it is safe to do so.';

export const rootsGameRules = [
  {
    id: 'chants',
    name: 'Team Chants',
    howToPlay: 'Your team has 30 seconds to present its name and chant.',
    scoring: 'Judges award up to 10 points for creativity, coordination and team spirit.',
  },
  {
    id: 'jenga',
    name: 'Giant Jenga',
    howToPlay: 'Choose three representatives per team. Split ten teams into two groups of five, each playing on its own tower. Take turns removing a block and stacking it on top. The winner from each tower group advances to one final between the two teams.',
    scoring: 'The final winner earns 10 points, the runner-up earns 5 points, and each other participating team earns 2 points.',
  },
  {
    id: 'limbo',
    name: 'Limbo',
    howToPlay: limboPlayRules,
    scoring: 'Each team earns 3 participation points, plus 1 point for each successful pass by its three participants.',
  },
  {
    id: 'charades',
    name: 'Charades',
    howToPlay: 'Your team has two minutes to guess as many acted-out prompts as possible.',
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
    howToPlay: 'Nominate one different volunteer per team for push-ups, squats and plank. For each exercise, split ten teams into two heats of five. All five nominees start together and continue with valid form until one remains. The two heat winners compete in the final to crown the exercise champion.',
    scoring: 'Each heat winner advances to the final. Earn 1 championship point per valid push-up or squat and 2 points per full 10 seconds of a valid plank hold.',
  },
  {
    id: 'tug',
    name: 'Tug of War',
    howToPlay: 'Choose six representatives to pull against another team of six.',
    scoring: 'Each match win earns 5 points. A loss earns 0 points.',
  },
  {
    id: 'reaction',
    name: 'Reaction Game',
    howToPlay: 'Choose five representatives. React to the colour called by the facilitator: Blue, Red or Yellow. A player who reacts incorrectly is eliminated.',
    scoring: 'Earn 1 point for each correct movement.',
  },
] as const;
