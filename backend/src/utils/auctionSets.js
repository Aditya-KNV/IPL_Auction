// Auction sets. The marquee sets are fixed. Everyone else is grouped by role,
// with bowlers split into pace and spin, ranked by an overall score and cut into
// three tiers so the strongest players come up in the first set of each group.
// Auction order after the marquee sets:
//   Batters 1, Pace Bowlers 1, Spinners 1, All-Rounders 1, Wicket-Keepers 1,
//   then the same for tier 2, then tier 3.
const { isSpinner } = require('./teamScoring');

const TIERS = 3;
const GROUPS = [
  { label: 'Batters', includes: (p) => p.role === 'Batsman' },
  { label: 'Pace Bowlers', includes: (p) => p.role === 'Bowler' && !isSpinner(p.bowling_style) },
  { label: 'Spinners', includes: (p) => p.role === 'Bowler' && isSpinner(p.bowling_style) },
  { label: 'All-Rounders', includes: (p) => p.role === 'All-Rounder' },
  { label: 'Wicket-Keepers', includes: (p) => p.role === 'Wicket-Keeper' },
];

const avg = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;

const battingSkill = (p) => {
  const phases = p.batting?.phases;
  return 0.3 * (phases?.powerplay?.rating ?? 0)
    + 0.4 * (phases?.middle?.rating ?? 0)
    + 0.3 * (phases?.death?.rating ?? 0);
};

const bowlingSkill = (p) => {
  const phases = p.bowling?.phases;
  return 0.3 * (phases?.powerplay ?? 0) + 0.4 * (phases?.middle ?? 0) + 0.3 * (phases?.death ?? 0);
};

const overallScore = (p) => {
  const impact = avg([
    p.role_impact?.match_winner ?? 0,
    p.role_impact?.clutch ?? 0,
    p.role_impact?.consistency ?? 0,
  ]);
  let skill;
  if (p.role === 'Bowler') skill = bowlingSkill(p);
  else if (p.role === 'All-Rounder') skill = (battingSkill(p) + bowlingSkill(p)) / 2;
  else skill = battingSkill(p);
  return 0.6 * skill + 0.4 * impact + 0.05 * p.basePrice;
};

const isMarquee = (p) => String(p.auctionSetName ?? '').startsWith('Marquee');

// Returns the players with auctionSetName and auctionSetOrder filled in.
// Marquee players keep theirs.
const assignSets = (players) => {
  const marquee = players.filter(isMarquee);
  const firstOrder = Math.max(0, ...marquee.map((p) => p.auctionSetOrder)) + 1;
  const rest = players.filter((p) => !isMarquee(p));

  const grouped = GROUPS.flatMap(({ label, includes }, g) => {
    const ranked = rest.filter(includes).sort((a, b) => overallScore(b) - overallScore(a));
    const size = Math.ceil(ranked.length / TIERS);
    return ranked.map((player, i) => {
      const tier = Math.floor(i / size);
      return {
        ...player,
        auctionSetName: `${label} ${tier + 1}`,
        auctionSetOrder: firstOrder + tier * GROUPS.length + g,
      };
    });
  });

  return [...marquee, ...grouped];
};

module.exports = { assignSets };
