// The token radar's model: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and may add
// pre-token protocols below the watchlist floor: the early rows the radar exists to find. A protocol is
// pre-token when its index entry records no token (no market cap, no CoinGecko id, no symbol); the
// snapshot's live-token protocols are kept apart and shown as the market's own values, never mixed into
// the ranked board.
//
// Implied value follows only from the snapshot's own figures:
//
//   base       = tvl_usd x MULTIPLE[category] x SIZE_FACTOR   (median mcap/TVL of the live-token
//                                                protocols in the row's category, n >= 3
//                                                comparators; the fallback 0.2049x when the
//                                                category has too few, or none; SIZE_FACTOR =
//                                                (tvl_usd / median_TVL_live[category])^-0.25,
//                                                capped to [0.25, 4.0] — big protocols score a
//                                                lower multiple, small ones a higher one, because
//                                                the snapshot's own live multiples fall ~32x from
//                                                the smallest TVL bucket to the largest. A
//                                                category without enough comparators uses the
//                                                fallback multiple and the global median live TVL
//                                                $32,575,274 as its size reference)
//   growth     = clamp(change_7d, -60, 120) per cent; for a protocol younger than 90 days the cap
//                is +40, not +120 — a new listing's first-week spike (stdev 762% under 90 days, vs
//                13.5% past a year) must not lift a row on its own
//   growthMult = 1 + (growth / 100) x GROWTH_WEIGHT
//   maturity   = 0.6 + min(age_days, 1095) / 1095 x 0.4   (age_days unknown: 365)
//   implied    = max(1, round(base x growthMult x maturity))
//
// The constants are the house model's, stated in the dashboard and changeable in the model sandbox. No
// protocol name is ever special-cased: the same function scores every row.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them and the sandbox may change them. */
export interface ModelConstants {
  base_multiple: number;
  /** Median mcap/TVL of live-token protocols per category (n >= 3 comparators), from the snapshot. */
  category_multiples: Record<string, number>;
  /** The multiple for a category with fewer than 3 live comparators; also the base_multiple. */
  fallback_multiple: number;
  /** Median TVL of live-token protocols per category (n >= 3 comparators), from the snapshot. */
  category_median_tvl_live: Record<string, number>;
  /** Median TVL of live-token protocols (mcap_usd > 0, tvl_usd > 0, n = 128) across all categories:
   * the size reference for a category without enough comparators. */
  median_tvl_live_global: number;
  /** The size exponent: size_factor = (tvl_usd / median_TVL_live[category]) ^ size_exponent. */
  size_exponent: number;
  /** The size factor is clamped to [size_factor_cap_low, size_factor_cap_high]. */
  size_factor_cap_low: number;
  size_factor_cap_high: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  /** The growth cap for a protocol younger than young_age_days: a young listing's spike is damped. */
  young_growth_cap: number;
  young_age_days: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
}

export const MODEL: ModelConstants = {
  base_multiple: 0.205,
  // Median mcap_usd/tvl_usd of live-token protocols (mcap_usd present and non-zero, tvl_usd > 0)
  // per category, n >= 3 comparators, rounded to 4 decimals, computed from the frozen snapshot
  // (as_of 2026-11-14, 129 live comparators). Categories with fewer comparators use the fallback.
  category_multiples: {
    'Cross Chain Bridge': 1.2205,
    Privacy: 0.9691,
    'Canonical Bridge': 0.7464,
    'Basis Trading': 0.6544,
    Bridge: 0.5567,
    Dexs: 0.3424,
    RWA: 0.2748,
    Yield: 0.1802,
    CDP: 0.1687,
    'Yield Aggregator': 0.151,
    Indexes: 0.1477,
    Lending: 0.1324,
    CEX: 0.0748,
    'Liquid Staking': 0.0406,
  },
  fallback_multiple: 0.2049,
  // Median tvl_usd of live-token protocols (mcap_usd present and non-zero, tvl_usd > 0) per
  // category, n >= 3 comparators, computed from the frozen snapshot (as_of 2026-11-14, 129 live
  // comparators). Categories with fewer comparators use median_tvl_live_global as their size
  // reference instead.
  category_median_tvl_live: {
    'Cross Chain Bridge': 10914193.5,
    Privacy: 107702928,
    'Canonical Bridge': 72784459.5,
    'Basis Trading': 33419734,
    Bridge: 17244814.5,
    Dexs: 20870492,
    RWA: 47373718,
    Yield: 22619724.5,
    CDP: 49977940,
    'Yield Aggregator': 13094934,
    Indexes: 43278603,
    Lending: 19646374,
    CEX: 724872836,
    'Liquid Staking': 28264700,
  },
  median_tvl_live_global: 32575274,
  size_exponent: -0.25,
  size_factor_cap_low: 0.25,
  size_factor_cap_high: 4.0,
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  young_growth_cap: 40,
  young_age_days: 90,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2-sizeadj';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 186;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    /** The size factor this row was scored with: (tvl_usd / median_TVL_live[category])^-0.25,
     * clamped to [0.25, 4.0]. The row's effective multiple is base_multiple x size_factor. */
    size_factor: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  /** The category multiple this row was scored with (category_multiples, or the fallback). */
  base_multiple: number;
  /** The size factor this row was scored with; the effective multiple is base_multiple x size_factor. */
  size_factor: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The multiple a category scores with: its live-comparator median, or the fallback. */
export function multipleFor(category: string | null, model: ModelConstants): number {
  if (category !== null && Object.prototype.hasOwnProperty.call(model.category_multiples, category)) {
    return model.category_multiples[category]!;
  }
  return model.fallback_multiple;
}

/** The size factor a row scores with: (tvl_usd / median_TVL_live[category]) ^ size_exponent,
 * clamped to [size_factor_cap_low, size_factor_cap_high]. A category without enough live
 * comparators (n < 3) uses the global median live TVL as its reference. A TVL of zero scores the
 * cap high (the power of zero is infinite); a board row's TVL is never zero in practice. */
export function sizeFactor(tvlUsd: number, category: string | null, model: ModelConstants): number {
  const reference =
    category !== null && Object.prototype.hasOwnProperty.call(model.category_median_tvl_live, category)
      ? model.category_median_tvl_live[category]!
      : model.median_tvl_live_global;
  const raw = Math.pow(tvlUsd / reference, model.size_exponent);
  return Math.min(model.size_factor_cap_high, Math.max(model.size_factor_cap_low, raw));
}

/** The three multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(protocol: SnapshotProtocol, asOf: string, model: ModelConstants): { implied: number; growthPct: number; growthMult: number; maturityMult: number; age: number | null; baseMultiple: number; sizeFactorValue: number } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  // A young protocol's first-week spike is damped: under young_age_days the growth cap is
  // young_growth_cap, not growth_cap. An unknown age scores the full cap.
  const cap = age !== null && age < model.young_age_days ? model.young_growth_cap : model.growth_cap;
  const growthPct = Math.min(cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const baseMultiple = multipleFor(protocol.category, model);
  const sizeFactorValue = sizeFactor(protocol.tvl_usd, protocol.category, model);
  const base = protocol.tvl_usd * baseMultiple * sizeFactorValue;
  const implied = Math.max(1, Math.round(base * growthMult * maturityMult));
  return { implied, growthPct, growthMult, maturityMult, age, baseMultiple, sizeFactorValue };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The headline sentence's figures: how many watchlist slugs, how many rows, how many live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but the
  // board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the watchlist floor, by TVL, capped. Never a replacement
  // for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const { implied, growthPct, growthMult, maturityMult, age, baseMultiple, sizeFactorValue } = impliedValue(p, snapshot.as_of, model);
    return { p, implied, growthPct, growthMult, maturityMult, age, baseMultiple, sizeFactorValue };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: s.baseMultiple,
      // Full precision, not rounded: the dashboard multiplies row.base_multiple x row.size_factor
      // to recompute the row, and a rounded factor would not reproduce board.json exactly.
      size_factor: s.sizeFactorValue,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** Whether the protocol is a risk curator (or capital allocator): its farm plan follows the curator template. */
function isCurator(p: SnapshotProtocol): boolean {
  const c = (p.category ?? '').toLowerCase();
  return c.includes('curator') || c.includes('allocator');
}

/** The category's one action, in the words a farmer can follow. Specific before generic: a category
 * that contains another's word (Collateral Markets, Restaking, Stablecoin Wrapper, Staking Pool) is
 * matched first, so it never falls through to the broader action. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('collateral market')) return `Supply $${capital} of collateral to a ${name} market on ${chain}, check that market's collateral factor and liquidation threshold first, and keep the position open.`;
  if (c.includes('restak')) return `Restake $${capital} of the chain's staking asset through ${name} on ${chain}, note which operator or AVS it restakes to, and keep the receipt.`;
  if (c.includes('stablecoin wrapper') || c.includes('wrapper')) return `Wrap $${capital} of the underlying stablecoin into ${name} on ${chain}, check the peg and the unwrap fee first, and hold the wrapped token.`;
  if (c.includes('staking pool')) return `Deposit $${capital} into the ${name} staking pool on ${chain}, check the pool fee and the unbonding period first, and keep the receipt.`;
  if (c === 'chain') return `Use $${capital} on ${name}'s own app on ${chain}: stake the native token or pay gas from the same wallet, and keep the position open.`;
  if (c.includes('cedefi')) return `Deposit $${capital} of USDC into ${name} on ${chain}, check its custody and proof-of-reserves page first, and keep the position open.`;
  if (c.includes('payment')) return `Fund $${capital} into ${name} on ${chain}, check its supported payment rails and settlement time first, and use it for one payment.`;
  if (c.includes('governance')) return `Lock $${capital} of the governance token through ${name} on ${chain} for the active incentive gauge or vote epoch, and keep the lock open.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The check to run before the position is opened: what this category's numbers actually are. */
function detailFor(p: SnapshotProtocol, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('collateral market')) return `Open ${name}'s market list on ${chain} and write down each market's collateral factor, borrow rate and liquidation threshold before you supply anything.`;
  if (c.includes('restak')) return `Check which operator or AVS ${name} restakes to on ${chain}, and read its slashing terms, before you restake.`;
  if (c.includes('stablecoin wrapper') || c.includes('wrapper')) return `Check the wrapper's peg, the exact stablecoin it wraps, and the unwrap fee on ${chain} before you wrap anything.`;
  if (c.includes('staking pool')) return `Check the ${name} pool's fee, the validator set behind it and the unbonding period on ${chain} before you deposit.`;
  if (c === 'chain') return `Read ${name}'s own docs for the native token's staking yield and the chain's gas cost on ${chain} before you move funds.`;
  if (c.includes('cedefi')) return `Read ${name}'s custody arrangement and latest proof-of-reserves statement before you deposit, because CeDeFi yield depends on its custodian.`;
  if (c.includes('payment')) return `Check ${name}'s supported payment rails, fees and settlement time on ${chain} before you fund a payment.`;
  if (c.includes('governance')) return `Check ${name}'s governance forum for the active incentive gauge, the vote epoch and the lock length on ${chain} before you lock anything.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Check ${name}'s supply rate, borrow rate and collateral factor on ${chain} before you supply, and note the liquidation threshold.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Check the pool's fee tier, the reward token and its vesting, and the pool's depth on ${chain} before you provide liquidity.`;
  if (c.includes('bridge')) return `Confirm the destination chain, the bridge fee and the expected arrival time on ${name}'s own page before you bridge.`;
  if (c.includes('staking')) return `Check the staking yield, the validator or operator set, and the unbonding period on ${chain} before you stake.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Check the funding rate, the liquidation price and the maintenance margin on ${name} before you open a position.`;
  if (c.includes('prediction')) return `Read the market's resolution rules and the expiry on ${name} before you place a position.`;
  if (c.includes('stable')) return `Check the stable asset's peg, its backing and the redemption path on ${chain} before you mint or deposit.`;
  if (c.includes('rwa')) return `Check the underlying real-world asset, its custodian and the redemption terms on ${chain} before you mint.`;
  if (c.includes('insurance')) return `Read the cover terms, the exclusions and the claim window on ${chain} before you buy cover from ${name}.`;
  return `Open ${name}'s own docs page and check the current yield, fees and lock-up on ${chain} before you deposit.`;
}

/**
 * A protocol's farm plan: eight steps, each an action with a cost and a time. The plan is derived from
 * the protocol's own record (category, chains, TVL, age, 7-day change), never from a hand-written list
 * of names. Risk curators follow their own template: compare the curator's vaults first, deposit into
 * the chosen vault, record the underlying allocation, check the vault weekly, hold, watch for a
 * reallocation when momentum turns, and exit through the withdrawal queue. Capital follows capitalFor
 * ($250/$150/$100/$50 by TVL); the hold follows holdDaysFor (60/45/30 days by age).
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const name = p.name;
  const change = p.change_7d;
  const wallet: FarmStep = {
    text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
    cost: 'under $3 of gas for the first transaction',
    time: '5 minutes',
  };
  const holdStep: FarmStep = {
    text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
    cost: `the $${capital} stays in the position`,
    time: `${hold} days`,
  };
  const logStep: FarmStep = {
    text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
    cost: 'nothing but the log',
    time: '5 minutes',
  };
  if (isCurator(p)) {
    const momentum: FarmStep =
      change !== null && change < -10
        ? {
            text: `${name}'s TVL fell ${change.toFixed(2)}% in the last 7 days, so do not add funds yet: open the vault page and check whether the curator reallocated or the withdrawal queue lengthened.`,
            cost: 'no fee to check',
            time: '10 minutes',
          }
        : {
            text: `If the 7-day TVL change drops below -10%, do not add funds yet: open the vault page and check whether the curator reallocated or the withdrawal queue lengthened.`,
            cost: 'no fee to check',
            time: '10 minutes',
          };
    return [
      wallet,
      {
        text: `Compare the ${name} vaults on ${chain} on the protocol's own vault page: pick by APY, the curator fee, and the underlying markets the vault allocates to, not by which vault is listed first.`,
        cost: 'no fee to compare',
        time: '20 minutes',
      },
      {
        text: `Deposit $${capital} into the ${name} vault you chose on ${chain} and keep the shares or receipt.`,
        cost: `$${capital} of capital and gas`,
        time: '15 minutes',
      },
      {
        text: `Write down the vault's underlying markets and allocation from the vault page: if the allocation changes, the curator reallocated.`,
        cost: 'no fee to check',
        time: '10 minutes',
      },
      {
        text: `Once a week, check the vault page: APY, fee and allocation still the same or changed. Top up only a small amount, and only while the allocation still fits. Do not borrow, swap or vote: a curator vault does not work that way.`,
        cost: 'gas for a top-up only',
        time: '10 minutes a week',
      },
      holdStep,
      momentum,
      {
        text: `Before you exit, check the vault's withdrawal queue and the protocol's own points or rewards page, claim only from the link it publishes, then write the wallet, the dates and every transaction in a farm log.`,
        cost: 'gas for the withdrawal',
        time: '15 minutes',
      },
    ];
  }
  const momentum: FarmStep =
    change !== null && change < -10
      ? {
          text: `${name}'s TVL fell ${change.toFixed(2)}% in the last 7 days, so do not add funds yet: check the protocol's own page for what changed before you top up.`,
          cost: 'no fee to check',
          time: '10 minutes',
        }
      : {
          text: `If the 7-day TVL change drops below -10%, pause top-ups and check the protocol's own page for what changed before you add more funds.`,
          cost: 'no fee to check',
          time: '10 minutes',
        };
  return [
    wallet,
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: detailFor(p, chain),
      cost: 'no fee to check',
      time: '10 minutes',
    },
    {
      text: `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    holdStep,
    momentum,
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    logStep,
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    base_multiple: row.model.base_multiple,
    size_factor: row.model.size_factor,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
