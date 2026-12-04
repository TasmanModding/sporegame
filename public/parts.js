// Shared game data, imported by the server and by both browser pages.

const TIERS = [
  { name: 'Speck',     minMass: 0,   slots: 3 },
  { name: 'Wisp',      minMass: 50,  slots: 4 },
  { name: 'Drifter',   minMass: 120, slots: 5 },
  { name: 'Lurker',    minMass: 250, slots: 6 },
  { name: 'Behemoth',  minMass: 450, slots: 7 },
  { name: 'Colossus',  minMass: 750, slots: 8 },
];

// kind: passive | active | mouth
const PARTS = {
  sieve:   { name: 'Sieve Mouth',  kind: 'mouth',   cost: 0,  tier: 0, desc: 'Eat green algae motes.' },
  fang:    { name: 'Fang Mouth',   kind: 'mouth',   cost: 12, tier: 0, desc: 'Eat red meat and swallow smaller cells. Bites what is in front.' },
  whip:    { name: 'Whiptail',     kind: 'passive', cost: 8,  tier: 0, desc: '+18% swim speed.' },
  cilia:   { name: 'Cilia Fringe', kind: 'passive', cost: 6,  tier: 0, desc: 'Sharper turning and faster acceleration.' },
  thorn:   { name: 'Thorn',        kind: 'passive', cost: 10, tier: 0, desc: 'Hurts any cell it rams into.' },
  plate:   { name: 'Husk Plate',   kind: 'passive', cost: 10, tier: 1, desc: '-25% damage taken, -6% speed.' },
  feeler:  { name: 'Feeler',       kind: 'passive', cost: 7,  tier: 1, desc: 'Pulls nearby food toward you.' },
  vacuole: { name: 'Vacuole',      kind: 'passive', cost: 9,  tier: 1, desc: '+40 max health and faster healing.' },
  jet:     { name: 'Pulse Jet',    kind: 'active',  cost: 14, tier: 1, cd: 4,  desc: 'Button: a sudden burst forward.' },
  murk:    { name: 'Murk Gland',   kind: 'active',  cost: 16, tier: 2, cd: 10, desc: 'Button: squirt a cloud that slows everyone else.' },
  zap:     { name: 'Zap Node',     kind: 'active',  cost: 20, tier: 2, cd: 6,  desc: 'Button: electric pulse that hurts nearby cells.' },
  bile:    { name: 'Bile Duct',    kind: 'passive', cost: 15, tier: 3, desc: 'Boosting leaves a toxic trail behind you.' },
  split:   { name: 'Budding Sac',  kind: 'active',  cost: 22, tier: 3, cd: 14, desc: 'Button: shed a decoy bud that distracts hunters.' },
  chamber: { name: 'Brood Chamber', kind: 'passive', cost: 12, tier: 1, desc: '+1 brood follower, and your brood hatch bigger.' },
  barb:    { name: 'Barb Launcher', kind: 'active', cost: 18, tier: 2, cd: 2.5, desc: 'Button: fire a stinging barb the way you face.' },
  frenzy:  { name: 'Frenzy Gland', kind: 'active',  cost: 20, tier: 3, cd: 15, desc: 'Button: your brood go wild, faster and harder hitting for 6s.' },
};

const PART_COLORS = {
  sieve: '#7be07b', fang: '#ff6b6b', whip: '#ffd36b', cilia: '#c9b8ff', thorn: '#f2f2f2',
  plate: '#8fa3b8', feeler: '#ffb3e6', vacuole: '#6bd5ff', jet: '#ff9f43', murk: '#7a5cff',
  zap: '#fff36b', bile: '#9be36b', split: '#ff8fc7',
  chamber: '#ffc2a3', barb: '#e0e0ff', frenzy: '#ff5e8a',
};

function tierFor(mass) {
  let t = 0;
  for (let i = 0; i < TIERS.length; i++) if (mass >= TIERS[i].minMass) t = i;
  return t;
}
function radiusFor(mass) { return 6 + Math.sqrt(mass) * 3.6; }

// Mutations: one is offered as a choice of two each time you reach a new stage. Lost when you die.
const MUTATIONS = {
  tough:   { name: 'Thick Membrane', desc: '+30% max health.' },
  glutton: { name: 'Glutton',        desc: '+20% mass from everything you eat.' },
  swift:   { name: 'Streamlined',    desc: '+10% swim speed.' },
  brood:   { name: 'Broodmother',    desc: '+1 brood follower, and hatching costs less.' },
  venom:   { name: 'Venom',          desc: 'Your thorns, fangs, barbs and brood poison what they hit.' },
  regen:   { name: 'Regrowth',       desc: 'Heal twice as fast.' },
  thrifty: { name: 'Efficient Boost', desc: 'Boosting sheds 40% less mass.' },
  alpha:   { name: 'Pack Leader',    desc: 'Your brood swim faster and hit 30% harder.' },
  keen:    { name: 'Keen Senses',    desc: 'Pull in food from much further away.' },
  barbed:  { name: 'Barbed Hide',    desc: 'Anything that hurts you up close takes 30% back.' },
};

// Upgrades: stackable levels bought with DNA in the phone's Upgrades tab. You keep them when you die,
// but a level only counts once you are big enough (stage number + 1), so you grow back into them.
const UPGRADES = {
  speed:  { name: 'Swim Speed',  icon: '≋', per: '+7% speed' },
  bite:   { name: 'Bite Power',  icon: '⚔', per: '+15% damage from thorns, fangs, barbs and zaps' },
  tough:  { name: 'Toughness',   icon: '◇', per: '+12% health and 5% less damage taken' },
  digest: { name: 'Digestion',   icon: '✿', per: '+10% mass and DNA from food' },
  brood:  { name: 'Brood Power', icon: '✦', per: 'Brood hatch 15% bigger and hit 15% harder' },
};
const UPGRADE_MAX = 5;
const upgradeCost = (level) => 6 * (level + 1);

export { TIERS, PARTS, PART_COLORS, MUTATIONS, UPGRADES, UPGRADE_MAX, upgradeCost, tierFor, radiusFor };
