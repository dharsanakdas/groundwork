// Fictional companies, people and sites. Any resemblance to real firms is accidental.

export const DEMO_PASSWORD = 'Demo@1234';

interface ProjectSeed {
  name: string;
  city: string;
  address: string;
  budget: number;
  /** start and expected end, in months relative to today */
  months: [number, number];
  status: 'planning' | 'active' | 'on_hold' | 'completed';
  /** share of the budget already spent */
  spend: number;
}

interface OrgSeed {
  name: string;
  slug: string;
  city: string;
  staff: { admin: string; pms: string[]; engineers: string[] };
  projects: ProjectSeed[];
}

export const ORGS: OrgSeed[] = [
  {
    name: 'Northbeam Builders',
    slug: 'northbeam',
    city: 'Bengaluru',
    staff: {
      admin: 'Meera Raghavan',
      pms: ['Arjun Shetty', 'Kavya Nair'],
      engineers: ['Rohit Kulkarni', 'Sneha Iyer', 'Farhan Qureshi'],
    },
    projects: [
      { name: 'Lakeview Residency Tower B', city: 'Bengaluru', address: 'Survey 41, Hennur Road', budget: 185_000_000, months: [-8, 10], status: 'active', spend: 0.46 },
      { name: 'Hebbal Tech Park Annex', city: 'Bengaluru', address: 'Outer Ring Road, Hebbal', budget: 92_000_000, months: [-6, 6], status: 'active', spend: 1.07 },
      { name: 'Greenfield Public School Block C', city: 'Hoskote', address: 'NH 75, Hoskote', budget: 41_000_000, months: [-3, 7], status: 'active', spend: 0.31 },
      { name: 'Whitefield Feeder Road Bridge', city: 'Bengaluru', address: 'ITPL Main Road', budget: 128_000_000, months: [-1, 14], status: 'planning', spend: 0.06 },
    ],
  },
  {
    name: 'Kestrel Infra Projects',
    slug: 'kestrel',
    city: 'Pune',
    staff: {
      admin: 'Vikram Deshpande',
      pms: ['Ananya Joshi', 'Sameer Patil'],
      engineers: ['Pooja Gokhale', 'Nikhil Jadhav', 'Irfan Shaikh'],
    },
    projects: [
      { name: 'Hinjewadi Logistics Warehouse', city: 'Pune', address: 'Phase 3, Hinjewadi', budget: 64_000_000, months: [-7, 3], status: 'active', spend: 0.74 },
      { name: 'Riverside Affordable Housing Ph-1', city: 'Pune', address: 'Mundhwa', budget: 210_000_000, months: [-5, 15], status: 'active', spend: 0.38 },
      { name: 'Baner Hospital Extension Wing', city: 'Pune', address: 'Baner–Pashan Link Road', budget: 77_000_000, months: [-9, 2], status: 'on_hold', spend: 1.12 },
    ],
  },
  {
    name: 'Redfern Constructions',
    slug: 'redfern',
    city: 'Kochi',
    staff: {
      admin: 'Thomas Varghese',
      pms: ['Lakshmi Menon', 'Ashwin Pillai'],
      engineers: ['Divya Krishnan', 'Joel Mathew', 'Haris Rahman'],
    },
    projects: [
      { name: 'Marine Drive Mixed-Use Complex', city: 'Kochi', address: 'Shanmugham Road', budget: 156_000_000, months: [-10, 5], status: 'active', spend: 0.69 },
      { name: 'Kakkanad IT Hub Phase 2', city: 'Kochi', address: 'Infopark Expressway', budget: 98_000_000, months: [-4, 9], status: 'active', spend: 0.33 },
      { name: 'Vyttila Junction Flyover Retrofit', city: 'Kochi', address: 'Vyttila Hub', budget: 54_000_000, months: [-12, -1], status: 'completed', spend: 0.94 },
    ],
  },
];

export const CONTRACTOR_COMPANIES = [
  ['Voltline Electricals', 'electrical', 'Prakash Rao'],
  ['Bluepipe Plumbing Works', 'plumbing', 'Sunil Hegde'],
  ['Ironclad Steel Fabricators', 'steel', 'Manoj Gowda'],
  ['Coolair HVAC Services', 'hvac', 'Deepak Menon'],
  ['Brickfield Masonry Co.', 'masonry', 'Ganesh Pawar'],
  ['Trueline Carpentry', 'carpentry', 'Ajay Thakur'],
  ['Spectrum Paints & Coatings', 'painting', 'Rekha Das'],
  ['Groundworks Civil Contractors', 'civil', 'Harish Reddy'],
  ['Evergreen Landscapes', 'landscaping', 'Nisha Bhat'],
  ['Sparkwire Electric Co.', 'electrical', 'Imran Khan'],
  ['Aquaflow Plumbers', 'plumbing', 'Vinod More'],
  ['Pillar Structural Steel', 'steel', 'Rakesh Shinde'],
  ['Breeze Air Systems', 'hvac', 'Salim Sheikh'],
  ['Stonecraft Masons', 'masonry', 'Balu Kamble'],
  ['Oakwood Joinery', 'carpentry', 'Swati Kale'],
  ['Tidewater Civil Works', 'civil', 'George Kurian'],
  ['Brightcoat Painters', 'painting', 'Anil Joseph'],
  ['Currentline Electricals', 'electrical', 'Shibu Thomas'],
  ['Keralite Plumbing Services', 'plumbing', 'Riyas Ali'],
  ['Coastal Steel Erectors', 'steel', 'Jijo Paul'],
  ['Greenleaf Landscaping', 'landscaping', 'Anu Sebastian'],
] as const;

// [sku, name, category, unit, unitCost, stockMin, stockMax, reorderLevel]
export const MATERIALS = [
  ['CEM-OPC53', 'OPC Cement 53 Grade', 'cement', 'bag', 420, 120, 120, 40],
  ['CEM-PPC', 'PPC Cement', 'cement', 'bag', 380, 300, 900, 100],
  ['STL-TMT12', 'TMT Bar 12mm Fe550', 'steel', 'tonne', 62_000, 8, 30, 5],
  ['STL-TMT16', 'TMT Bar 16mm Fe550', 'steel', 'tonne', 61_500, 6, 25, 5],
  ['STL-BIND', 'Binding Wire 18 SWG', 'steel', 'kg', 85, 200, 800, 100],
  ['AGG-20MM', 'Coarse Aggregate 20mm', 'aggregate', 'cu.m', 1_450, 60, 240, 40],
  ['AGG-MSAND', 'M-Sand', 'aggregate', 'cu.m', 1_250, 80, 300, 50],
  ['BRK-FLY', 'Fly Ash Bricks', 'bricks', 'nos', 7, 8_000, 30_000, 5_000],
  ['BRK-AAC6', 'AAC Block 600x200x150', 'bricks', 'nos', 58, 1_500, 6_000, 800],
  ['TMB-PLY18', 'Marine Plywood 18mm', 'timber', 'sheet', 2_650, 40, 160, 30],
  ['TMB-SHUT', 'Shuttering Plywood 12mm', 'timber', 'sheet', 1_380, 60, 220, 40],
  ['ELC-WIRE25', 'FR Copper Wire 2.5 sq.mm', 'electrical', 'coil', 1_950, 30, 120, 20],
  ['ELC-COND', 'PVC Conduit 25mm', 'electrical', 'length', 95, 300, 1_200, 200],
  ['PLB-CPVC1', 'CPVC Pipe 1 inch', 'plumbing', 'length', 410, 120, 500, 80],
  ['PLB-SWR4', 'SWR Pipe 4 inch', 'plumbing', 'length', 690, 60, 240, 40],
  ['FIN-PUTTY', 'Wall Putty', 'finishing', 'bag', 720, 50, 300, 40],
  ['FIN-EMUL', 'Interior Emulsion 20L', 'finishing', 'bucket', 4_800, 15, 80, 10],
  ['SAF-HELM', 'Safety Helmet', 'safety', 'nos', 240, 40, 200, 30],
] as const;

export const PHASES = ['Site preparation', 'Foundation', 'Superstructure', 'MEP & finishing'] as const;

export const MILESTONES = ['Site handed over for construction', 'Foundation complete', 'Structure topped out', 'Ready for handover'];

export const TASKS_BY_PHASE: [string, 'low' | 'medium' | 'high' | 'critical'][][] = [
  [
    ['Topographic survey and soil testing', 'high'],
    ['Clear and level the site', 'medium'],
    ['Set up site office, stores and fencing', 'low'],
  ],
  [
    ['Excavation for footings', 'high'],
    ['PCC bed and footing reinforcement', 'high'],
    ['Pour foundation concrete', 'critical'],
  ],
  [
    ['Column and beam shuttering, level 1', 'medium'],
    ['Slab casting, level 1', 'critical'],
    ['Blockwork, level 1', 'medium'],
  ],
  [
    ['Electrical conduiting and wiring', 'medium'],
    ['Plumbing rough-in and pressure test', 'high'],
    ['Internal plastering and painting', 'low'],
  ],
];

export const EXPENSE_LINES = [
  ['labour', 'Weekly labour payroll'],
  ['labour', 'Overtime for slab pour'],
  ['equipment', 'Tower crane rental'],
  ['equipment', 'Transit mixer hire'],
  ['equipment', 'Excavator hire'],
  ['permits', 'Municipal building permit fees'],
  ['other', 'Site security services'],
  ['other', 'Temporary power connection'],
] as const;

/** Small seeded PRNG so every run produces the same demo data. */
export function rng(seed: number) {
  let a = seed;
  const next = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => Math.floor(next() * (max - min + 1)) + min,
    pick: <T>(list: readonly T[]) => list[Math.floor(next() * list.length)],
  };
}
