// The Ladder: ten rungs of rivals, each with a twist. Clear a rung to unlock
// the next; first clears pay stars.

export const MUTATORS = {
  none: { name: 'Standard', desc: 'No twist. Just beat them.' },
  swarm: { name: 'Swarm', desc: 'Every wave brings three extra minions.' },
  knockback: { name: 'Bouncy', desc: 'Knockback is 60% stronger. Mind the edges.' },
  giants: { name: 'Giants', desc: 'Jungle creatures are bigger and meaner.' },
  frenzy: { name: 'Frenzy', desc: 'Skills, creature skills and dodges recharge twice as fast.' },
  glass: { name: 'Glass Cannons', desc: 'Everything hits 40% harder.' },
  rush: { name: 'Rush', desc: '8 minute match. Everyone starts SUPER with 700 gold.' },
  crabfest: { name: 'Crabfest', desc: 'The Void Crab comes early and comes back fast.' },
};

export const LADDER = [
  { rival: 'Pip', ranger: 'green', diff: 'rookie', mut: ['none'], line: 'First day on the job? Same.' },
  { rival: 'Moxie', ranger: 'yellow', diff: 'rookie', mut: ['swarm'], line: 'I brought friends. Lots of them.' },
  { rival: 'Bolt', ranger: 'yellow', diff: 'ranger', mut: ['none'], line: 'You got lucky. Twice.' },
  { rival: 'Tango', ranger: 'red', diff: 'ranger', mut: ['knockback'], line: 'Hope you packed a parachute.' },
  { rival: 'Juno', ranger: 'blu', diff: 'ranger', mut: ['giants'], line: 'The jungle is mine.' },
  { rival: 'Sprocket', ranger: 'purple', diff: 'veteran', mut: ['frenzy'], line: 'Blink and you lose.' },
  { rival: 'Rook', ranger: 'grey', diff: 'veteran', mut: ['glass'], line: 'Two hits. That is all it takes.' },
  { rival: 'Dusty', ranger: 'red', diff: 'veteran', mut: ['rush'], line: 'No time to think.' },
  { rival: 'Nova', ranger: 'purple', diff: 'ultra', mut: ['knockback', 'crabfest'], line: 'The crab answers to me.' },
  { rival: 'Captain Kraw', ranger: 'grey', diff: 'ultra', mut: ['frenzy', 'swarm'], line: 'Top of the ladder. Come take it.' },
];

export function ladderReward(i) { return 4 + i * 2; }
