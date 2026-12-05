// The two ways teams are ranked, described once for the Rankings and Rules pages.
export const RANKING_SYSTEMS = [
  {
    key: 'manual',
    name: 'Manual',
    short: 'You pick your 11 and subs, then owners vote on the best team.',
    who: 'Each owner picks 11 starters and 4 subs',
    winner: 'The owners’ vote: lowest average place wins',
    extra: 'The host can also have the app score these line-ups out of 100',
  },
  {
    key: 'machine',
    name: 'Machine',
    short: 'The app picks each team’s best 12 and scores it out of 100.',
    who: 'The app picks the best 12 from each squad',
    winner: 'The highest score out of 100',
    extra: 'Two ways to score: Playing 12, or Squad (which also counts the bench)',
  },
];
