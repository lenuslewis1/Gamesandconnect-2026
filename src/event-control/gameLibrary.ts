// Shared starting briefs. Once selected, an event owns its copy.
function game(id:string, name:string, category:string, minutes:number, representatives:number, equipment:string, rules:string, strenuous=false) {
  return {id,name,category,minutes,representatives,equipment,rules,strenuous};
}

export const gameLibrary = [
  game('chants','Team Chants','Team challenges',10,0,'Microphone','Each team presents its name and chant. Judges consider creativity, coordination and team spirit.'),
  game('jenga','Giant Jenga','Team challenges',20,3,'Giant Jenga blocks','Draw opponents, take turns removing and stacking one block at a time, and record the result of each match.'),
  game('limbo','Limbo','Team challenges',15,3,'Limbo bar and stands','Take turns passing under the bar. Record successful passes for each of the three volunteers.'),
  game('charades','Charades','Quiz & words',20,1,'Prompt deck and timer','One player acts without speaking. Count correct guesses in two minutes.'),
  game('kahoot','Kahoot Live Quiz','Quiz & words',15,1,'Quiz link, projector and phones','Join on one phone per team. Record the final Kahoot scores after the quiz.'),
  game('fitness','Corporate Fitness Challenge','Team challenges',25,3,'Station markers and timer','Choose a different volunteer for each of three stations. Record team rankings for push-ups, squats and plank.',true),
  game('tug','Tug of War','Team challenges',20,6,'Rope and centre marker','Draw matchups for equal teams. Record the winner of each match and the final standings.',true),
  game('reaction','Reaction Game','Team challenges',10,5,'Blue, red and yellow markers','Five players respond to colour calls. Count the players still in after each round.'),
  game('sack-race','Sack Race','Races & sports',15,4,'Race sacks and cones','Four racers complete a relay. Record the finish order.',true),
  game('egg-spoon','Egg & Spoon','Races & sports',10,2,'Spoons, eggs and markers','Two players complete the course in relay. Record finishing time and drops.'),
  game('dodgeball','Dodgeball','Races & sports',20,6,'Soft balls and court markers','Play timed six-a-side rounds. Record the number of players remaining at the whistle.',true),
  game('volleyball','Volleyball','Races & sports',25,6,'Net and volleyball','Agree on the points target and record each set score.',true),
  game('table-tennis','Table Tennis','Table games',15,1,'Table, net, paddles and balls','Play singles to the agreed points target. Record games won.'),
  game('foosball','Soccer Table','Table games',10,2,'Soccer table and balls','Pairs play a timed match. Record goals at the whistle.'),
  game('basketball','Electronic Basketball','Races & sports',10,1,'Basketball station','Give each player an equal timed turn. Record the displayed score.'),
  game('word-search','Word Search','Quiz & words',10,0,'Word grids and pens','Use identical grids. Count verified words found before time expires.'),
  game('xo','XO','Table games',5,1,'XO board','Take alternate turns. The first player to complete a line of three wins.'),
  game('giant-xo','Giant XO','Table games',10,0,'Giant XO set','Teams alternate placing their pieces. Complete a line of three to win.'),
  game('four-in-row','Giant Four in a Row','Table games',10,1,'Giant four-in-a-row set','Alternate turns. Connect four pieces horizontally, vertically or diagonally to win.'),
  game('cornhole','Cornhole Toss','Stations',10,2,'Cornhole boards and bags','Give each pair the same number of turns. Record the points for each round.'),
  game('golf','Mini Golf','Stations',15,1,'Mini golf mats, putters and balls','Complete the same holes and record total strokes. Lowest total wins.'),
  game('pong','Beer Pong','Table games',10,2,'Pong table, cups and balls','Use water cups. Pairs alternate turns and count successful shots.'),
  game('snooker','Snooker','Table games',20,1,'Snooker table and set','Agree on a frame or time limit and record the final score.'),
  game('ludo','Ludo','Table games',20,1,'Ludo set','Play to the agreed finish or count pieces home when the timer ends.'),
  game('draughts','Draughts (Checkers)','Table games',15,1,'Draughts board and pieces','Play one match and record a win, draw or loss.'),
  game('board-games','Board Games','Table games',20,0,'Selected board games','Confirm the game and winning condition at each table before starting.'),
  game('painting','Mini Painting','Stations',20,0,'Art supplies','Give everyone the same theme and time. Invite teams to present their work.'),
  game('darts','Darts','Stations',10,1,'','Confirm the station time and record the result provided by the facilitator.'),
  game('archery','Archery','Stations',15,1,'','Confirm the station time and record the result provided by the facilitator.'),
  game('soft-archery','Soft Archery','Stations',15,1,'','Confirm the station time and record the result provided by the facilitator.'),
];

export const outlineItems = ['Registration','Welcome','Team allocation','Icebreaker','Break','Lunch','Awards','Closing remarks'];
