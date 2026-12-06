import React from 'react';
import PageBand, { TABLE_HEAD } from '../components/common/PageBand';
import { RANKING_SYSTEMS } from '../utils/rankingSystems';

const Group = ({ title, children }) => (
  <section className="space-y-4">
    <h2 className="font-bebas border-b-4 border-white pb-1 text-4xl uppercase leading-none text-white md:text-5xl">{title}</h2>
    <div className="grid items-start gap-4 lg:grid-cols-2">{children}</div>
  </section>
);

const Card = ({ title, points, wide, children }) => (
  <div className={`panel min-w-0 p-4 md:p-5 ${wide ? 'lg:col-span-2' : ''}`}>
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h3 className="section-title !text-3xl">{title}</h3>
      {points && <span className="font-bebas flex-shrink-0 text-2xl text-white/60">{points}</span>}
    </div>
    {children}
  </div>
);

// Short rules as label and answer, without table headings.
const Facts = ({ rows }) => (
  <dl>
    {rows.map(([label, value]) => (
      <div key={label} className="grid gap-x-4 border-t border-white/[0.16] py-2.5 first:border-t-0 sm:grid-cols-[11rem_1fr]">
        <dt className="text-base font-bold text-white/60">{label}</dt>
        <dd className="text-lg text-white">{value}</dd>
      </div>
    ))}
  </dl>
);

const Table = ({ head, rows }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-base">
      <thead>
        <tr style={TABLE_HEAD}>
          {head.map((h, i) => <th key={h || i} className="px-3 py-2 text-left text-sm font-bold">{h}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row[0]} className="border-b border-white/[0.16]">
            {row.map((cell, i) => (
              // eslint-disable-next-line react/no-array-index-key
              <td key={i} className={`px-3 py-2 align-top text-white ${i === 0 ? 'font-bold' : ''}`}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

// A points ladder: what you have on top, what it earns underneath.
const Ladder = ({ label, steps }) => (
  <div className="overflow-x-auto">
    <table className="w-full table-fixed border-2 border-white text-center tabular-nums" style={{ minWidth: 80 + steps.length * 44 }}>
      <tbody>
        <tr style={TABLE_HEAD}>
          <th className="w-20 px-2 py-1.5 text-left text-sm font-bold">{label}</th>
          {steps.map(([has]) => <td key={has} className="px-1 py-1.5 text-sm font-bold">{has}</td>)}
        </tr>
        <tr>
          <th className="px-2 py-2 text-left text-sm font-bold text-white/60">Points</th>
          {steps.map(([has, earns]) => (
            <td key={has} className="font-bebas border-l border-white/[0.16] px-1 py-1 text-2xl text-white">{earns}</td>
          ))}
        </tr>
      </tbody>
    </table>
  </div>
);

const Fraction = ({ top, bottom }) => (
  <span className="inline-flex flex-col items-center text-center leading-snug">
    <span className="px-1.5 pb-1">{top}</span>
    <span className="w-full border-t-2 border-white px-1.5 pt-1">{bottom}</span>
  </span>
);

const Op = ({ children }) => <span className="font-black text-white/60">{children}</span>;

// A formula set out like one on paper: name = expression.
const Formula = ({ name, note, children }) => (
  <figure className="my-2 border-l-4 border-white bg-white/[0.05] px-4 py-3">
    <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-base font-semibold text-white sm:text-lg">
      <span className="font-bebas text-2xl uppercase">{name}</span>
      <Op>=</Op>
      {children}
    </div>
    {note && <figcaption className="mt-2 text-base text-white/60">{note}</figcaption>}
  </figure>
);

const Note = ({ children }) => <p className="mt-2 text-base text-white/70">{children}</p>;
const Sub = ({ title, points }) => (
  <p className="mb-2 mt-5 flex items-baseline justify-between gap-3 text-lg font-bold text-white first:mt-0">
    <span>{title}</span>
    {points && <span className="flex-shrink-0 text-base text-white/60">{points}</span>}
  </p>
);

const SCORE_PARTS = [['Batting', 40], ['Bowling', 40], ['Impact', 7], ['Fitness', 5], ['Captaincy', 4], ['Tactical', 3], ['Age', 1]];

export default function RulesTab() {
  return (
    <>
      <PageBand title="Rules">Auction, squads and rankings</PageBand>
      <div className="page-width space-y-10 p-3 md:p-6">

        <Group title="The auction">
          <Card title="Bidding">
            <Facts rows={[
              ['First bid', 'The player’s base price'],
              ['Next bid', 'Up 0.10 Cr below 1 Cr, 0.20 Cr below 5 Cr, 0.25 Cr after that'],
              ['Twice in a row', 'Not allowed. Wait to be outbid.'],
              ['Timer', '10 seconds, restarting with every bid. The host can set 5 to 120.'],
              ['Withdrawing', 'Anyone except the highest bidder, at any time'],
              ['Sold', 'To the last team left, or the highest bidder when time runs out'],
              ['Unsold', 'When nobody bids or everyone withdraws'],
              ['Accelerated', 'The host can run it again and again. When a round runs out, the auction pauses so the host can run another round or resume.'],
            ]} />
          </Card>
          <Card title="Money and squads">
            <Facts rows={[
              ['Purse', '140 Cr per team. A bid you cannot afford is blocked.'],
              ['Squad size', 'Up to 25 players'],
              ['Overseas', 'Up to 8 in a squad (6 if the squad limit is 18 or less)'],
              ['In the 12', 'Exactly 12 players, at most 4 of them overseas'],
              ['Overseas means', 'Any player who is not Indian'],
              ['Your team', 'Cannot be changed once the auction starts'],
              ['Reset', 'Every purse goes back to 140 Cr'],
            ]} />
          </Card>
        </Group>

        <Group title="Trading">
          <Card title="Swapping players" wide>
            <Facts rows={[
              ['When', 'The host chooses before the auction: from its start, or only after it ends. Either way until the host closes trading after the auction has ended'],
              ['How', 'In the Trades tab, one owner offers and the other accepts or rejects'],
              ['Players', 'At least one from each side, as many as you like'],
              ['Money', 'Purses and prices stay the same'],
              ['Limits', 'Both squads must stay within the squad and overseas limits'],
              ['Announcement', 'Everyone sees a pop-up when a trade goes through'],
            ]} />
          </Card>
        </Group>

        <Group title={`${RANKING_SYSTEMS.length} ranking systems`}>
          <Card title="Which is which" wide>
            <p className="mb-3 text-lg text-white">
              Both open after trading closes, and each has its own winner.
            </p>
            <Table
              head={['', ...RANKING_SYSTEMS.map((r, i) => `${i + 1}. ${r.name} ranking`)]}
              rows={[
                ['Teams', ...RANKING_SYSTEMS.map((r) => r.who)],
                ['Winner', ...RANKING_SYSTEMS.map((r) => r.winner)],
                ['Also', ...RANKING_SYSTEMS.map((r) => r.extra)],
              ]}
            />
          </Card>
        </Group>

        <Group title="Ranking 1: Manual">
          <Card title="Your line-up">
            <Facts rows={[
              ['Pick', '11 starters in batting order and 4 subs'],
              ['Overseas', 'At most 4 among those 15'],
              ['Bench', 'Everyone else'],
              ['Visibility', 'Saved line-ups can be seen by the whole room'],
              ['Locking', 'Saving closes by itself once every owner has saved. The host can also lock early, or unlock.'],
            ]} />
          </Card>
          <Card title="Voting">
            <Facts rows={[
              ['Who votes', 'Owners, after the lock'],
              ['What you rank', 'Every other team, never your own'],
              ['Winner', 'Lowest average place. A tie goes to more 1st places.'],
              ['Results', 'Shown when the host reveals them'],
              ['App score', 'Optional. Your order is kept: 1–3 top, 4–6 middle, 7–8 lower.'],
              ['Impact sub', 'The best of your 4 subs bats where it scores most; those below move down one'],
            ]} />
          </Card>
        </Group>

        <Group title="Ranking 2: Machine">
          <Card title="Team score" points="out of 100" wide>
            <p className="mb-3 text-lg text-white">
              The host runs it. The app picks each team’s best 12 and adds up seven parts.
              Player ratings run from 0 to 10.
            </p>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
              {SCORE_PARTS.map(([part, max]) => (
                <li key={part} className="border-2 border-white px-2 py-2 text-center">
                  <span className="font-bebas block text-4xl leading-none text-white">{max}</span>
                  <span className="mt-1 block text-sm font-bold text-white/60">{part}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card title="Batting" points="40 points">
            <Sub title="Batting order" points="up to 33" />
            <Table
              head={['Group', 'Rating used', 'Points']}
              rows={[
                ['Positions 1–3', 'Top order', '14'],
                ['Positions 4–6', 'Middle order', '12'],
                ['Positions 7–8', 'Lower order', '7'],
              ]}
            />
            <Formula name="Each batter">
              <Fraction top="rating" bottom="10" /><Op>×</Op>
              <Fraction top="group points" bottom="places in the group" />
            </Formula>
            <Note>Anyone but a pure bowler can bat in any group. An empty place scores nothing.</Note>

            <Sub title="Number 9" points="1 point" />
            <Note>A batter, keeper or all-rounder is still left after positions 1–8.</Note>

            <Sub title="Wicket-keeper" points="up to 3" />
            <Ladder label="Keepers" steps={[['2 or more', '3'], ['1, fit', '2'], ['1, injury-prone', '1'], ['None', '−5']]} />
            <Note>“Fit” means an injury risk of 3 or less.</Note>

            <Sub title="Left and right handers" points="up to 3" />
            <Formula name="Balance" note="n is the number of non-bowlers. The closest split possible earns all 3.">
              <span>3</span><Op>×</Op>
              <Fraction top="smaller side ÷ larger side" bottom="best ratio possible with n" />
            </Formula>
          </Card>

          <Card title="Bowling" points="40 points">
            <Sub title="All overs" points="up to 2" />
            <Ladder label="Overs" steps={[['24+', '2'], ['23', '1.5'], ['22', '1'], ['21', '0.5'], ['20−', '0']]} />

            <Sub title="Pace overs" points="up to 2" />
            <Ladder label="Overs" steps={[['14+', '1.5'], ['13', '1.2'], ['12', '0.9'], ['11', '0.6'], ['10', '0.3'], ['9−', '0']]} />
            <Note>+0.5 for having both a left-arm and a right-arm pacer.</Note>

            <Sub title="Spin overs" points="up to 2" />
            <Ladder label="Overs" steps={[['10+', '1.5'], ['9', '1.2'], ['8', '0.9'], ['7', '0.6'], ['6', '0.3'], ['5−', '0']]} />
            <Note>+0.5 for a varied pair, such as an off-spinner and a leg-spinner from opposite arms.</Note>

            <Sub title="Phases of the innings" points="up to 34" />
            <Formula name="Each phase" note="Always 4 bowlers. If fewer bowl, the empty places count as 0.">
              <Fraction top="sum of the best 4 ratings" bottom="4" /><Op>×</Op><span>multiplier</span>
            </Formula>
            <Table
              head={['Phase', 'Multiplier', 'Points']}
              rows={[
                ['Powerplay', '1.1', '11'],
                ['Middle', '1.2', '12'],
                ['Death', '1.1', '11'],
              ]}
            />
          </Card>

          <Card title="Other points" points="20 points">
            <p className="mb-1 text-base text-white/70">Each average is taken over the 12.</p>
            <Formula name="Impact" note="Up to 7">
              <Fraction top="match winner + clutch + consistency" bottom="3" /><Op>×</Op><span>0.7</span>
            </Formula>
            <Formula name="Fitness" note="Up to 5">
              <Fraction top="stamina + (10 − injury risk)" bottom="2" /><Op>×</Op><span>0.5</span>
            </Formula>
            <Formula name="Tactical" note="Up to 3">
              <span>average flexibility</span><Op>×</Op><span>0.3</span>
            </Formula>
            <Formula name="Age" note="Up to 1. An average age of 30 is ideal.">
              <span>1</span><Op>−</Op>
              <Fraction top="distance of average age from 30" bottom="15" />
            </Formula>
            <Sub title="Captaincy" points="up to 4" />
            <Ladder label="Total" steps={[
              ['1.51+', '4'], ['1.26+', '3.5'], ['1.01+', '3'], ['0.76+', '2.5'],
              ['0.51+', '2'], ['0.26+', '1.5'], ['0.01+', '1'], ['0', '0'],
            ]} />
            <Note>The captaincy ratings of the 12, added together.</Note>
          </Card>

          <Card title="Squad mode">
            <p className="mb-3 text-lg text-white">
              “Rate by Squad” rewards a deep bench. Batting, bowling, age and captaincy are scored as above.
            </p>
            <Table
              head={['Part', 'Playing 12', 'Squad']}
              rows={[
                ['Impact', '7 (× 0.7)', '3 (× 0.3)'],
                ['Fitness', '5 (× 0.5)', '2 (× 0.2)'],
                ['Tactical', '3', 'Not scored'],
                ['Bench strength', 'Not scored', '10'],
              ]}
            />
            <Formula name="Bench strength" note="A player is at risk with an injury risk above 4. Nobody at risk earns all 10.">
              <Fraction top="at-risk players with a backup" bottom="at-risk players" /><Op>×</Op><span>10</span>
            </Formula>
            <Sub title="Who counts as a backup" />
            <Table
              head={['At risk', 'Needs on the bench']}
              rows={[
                ['Only keeper', 'A keeper'],
                ['One of 2+ keepers', 'A keeper or batter'],
                ['Batter', 'A batter or keeper'],
                ['Pace bowler', 'A pace bowler'],
                ['Spin bowler', 'A spin bowler'],
                ['All-rounder', 'An all-rounder who bowls the same way (pace or spin)'],
              ]}
            />
            <Note>An Indian player needs an Indian backup.</Note>
          </Card>
        </Group>
      </div>
    </>
  );
}
