// Shared game data, imported by the server and by both browser pages.

const TIERS = [
  { name: 'Speck',     minMass: 0,   slots: 3 },
  { name: 'Wisp',      minMass: 50,  slots: 4 },
  { name: 'Drifter',   minMass: 120, slots: 5 },
  { name: 'Lurker',    minMass: 250, slots: 6 },
  { name: 'Behemoth',  minMass: 450, slots: 7 },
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
};

const PART_COLORS = {
  sieve: '#7be07b', fang: '#ff6b6b', whip: '#ffd36b', cilia: '#c9b8ff', thorn: '#f2f2f2',
  plate: '#8fa3b8', feeler: '#ffb3e6', vacuole: '#6bd5ff', jet: '#ff9f43', murk: '#7a5cff',
  zap: '#fff36b', bile: '#9be36b', split: '#ff8fc7',
};

function tierFor(mass) {
  let t = 0;
  for (let i = 0; i < TIERS.length; i++) if (mass >= TIERS[i].minMass) t = i;
  return t;
}
function radiusFor(mass) { return 6 + Math.sqrt(mass) * 3.6; }

export { TIERS, PARTS, PART_COLORS, tierFor, radiusFor };
