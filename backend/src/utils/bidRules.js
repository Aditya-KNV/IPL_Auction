/**
 * Bid rules (all values in Crores).
 *
 * There is exactly one legal next bid: the current bid plus a fixed step.
 *   below 1 Cr   +0.10
 *   below 5 Cr   +0.20
 *   5 Cr and up  +0.25
 */

const BID_STEPS = [
  { below: 1, step: 0.1 },
  { below: 5, step: 0.2 },
  { below: Infinity, step: 0.25 },
];

const normalizeBidAmount = (amount) => Number(Number(amount || 0).toFixed(2));

const getBidIncrement = (currentBid) =>
  BID_STEPS.find(({ below }) => normalizeBidAmount(currentBid) < below).step;

/**
 * The amount of the next bid. The first bid is the base price itself.
 */
const getMinNextBid = (currentBid, hasExistingBid = false) =>
  hasExistingBid
    ? normalizeBidAmount(currentBid + getBidIncrement(currentBid))
    : normalizeBidAmount(currentBid);

module.exports = { getBidIncrement, getMinNextBid, normalizeBidAmount };
