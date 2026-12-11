import { BACK_MUSCLES, FRONT_MUSCLES, type MuscleDef } from 'body-muscles';

export const REGION_IDS = [
  'chest',
  'delt_ant',
  'delt_lat',
  'biceps',
  'forearm',
  'abs_upper',
  'abs_lower',
  'obliques',
  'quads',
  'adductors',
  'traps_upper',
  'back_mid',
  'lats',
  'delt_post',
  'triceps',
  'lower_back',
  'glutes',
  'abductors',
  'hamstrings',
  'calves',
] as const;

export type RegionId = (typeof REGION_IDS)[number];

export const REGION_NAMES: Record<RegionId, string> = {
  chest: '胸大肌',
  delt_ant: '三角肌前束',
  delt_lat: '三角肌中束',
  biceps: '肱二头肌',
  forearm: '前臂',
  abs_upper: '腹直肌上部',
  abs_lower: '腹直肌下部',
  obliques: '腹斜肌',
  quads: '股四头肌',
  adductors: '内收肌群',
  traps_upper: '斜方肌上部',
  back_mid: '中背',
  lats: '背阔肌',
  delt_post: '三角肌后束',
  triceps: '肱三头肌',
  lower_back: '竖脊肌',
  glutes: '臀大肌',
  abductors: '外展肌群',
  hamstrings: '腘绳肌',
  calves: '小腿',
};

export const LIBRARY_TO_REGION: Record<string, RegionId> = {
  'chest-upper-left': 'chest',
  'chest-upper-right': 'chest',
  'chest-lower-left': 'chest',
  'chest-lower-right': 'chest',
  'shoulder-front-left': 'delt_ant',
  'shoulder-front-right': 'delt_ant',
  'shoulder-side-left': 'delt_lat',
  'shoulder-side-right': 'delt_lat',
  'deltoid-rear-left': 'delt_lat',
  'deltoid-rear-right': 'delt_lat',
  'biceps-left': 'biceps',
  'biceps-right': 'biceps',
  'forearm-left': 'forearm',
  'forearm-right': 'forearm',
  'forearm-flexors-left': 'forearm',
  'forearm-flexors-right': 'forearm',
  'forearm-extensors-left': 'forearm',
  'forearm-extensors-right': 'forearm',
  'abs-upper-left': 'obliques',
  'abs-upper-right': 'obliques',
  'abs-lower-left': 'abs_lower',
  'abs-lower-right': 'abs_lower',
  'quads-left': 'quads',
  'quads-right': 'quads',
  'adductors-left': 'adductors',
  'adductors-right': 'adductors',
  'traps-upper-left': 'traps_upper',
  'traps-upper-right': 'traps_upper',
  'traps-mid-left': 'back_mid',
  'traps-mid-right': 'back_mid',
  'traps-lower-left': 'back_mid',
  'traps-lower-right': 'back_mid',
  'lats-upper-left': 'lats',
  'lats-upper-right': 'lats',
  'lats-mid-left': 'lats',
  'lats-mid-right': 'lats',
  'lats-lower-left': 'lats',
  'lats-lower-right': 'lats',
  'triceps-long-left': 'triceps',
  'triceps-long-right': 'triceps',
  'triceps-lateral-left': 'triceps',
  'triceps-lateral-right': 'triceps',
  'lower-back-erectors-left': 'lower_back',
  'lower-back-erectors-right': 'lower_back',
  'lower-back-ql-left': 'lower_back',
  'lower-back-ql-right': 'lower_back',
  'gluteus-maximus-left': 'glutes',
  'gluteus-maximus-right': 'glutes',
  'gluteus-medius-left': 'abductors',
  'gluteus-medius-right': 'abductors',
  'hamstrings-medial-left': 'hamstrings',
  'hamstrings-medial-right': 'hamstrings',
  'hamstrings-lateral-left': 'hamstrings',
  'hamstrings-lateral-right': 'hamstrings',
  'calves-gastroc-medial-left': 'calves',
  'calves-gastroc-medial-right': 'calves',
  'calves-gastroc-lateral-left': 'calves',
  'calves-gastroc-lateral-right': 'calves',
  'calves-soleus-left': 'calves',
  'calves-soleus-right': 'calves',
};

const BODY_PATHS: MuscleDef[] = [...FRONT_MUSCLES, ...BACK_MUSCLES];

interface PathPiece {
  region: RegionId;
  d: string;
}

function splitSubpaths(id: string): string[] {
  const m = BODY_PATHS.find((p) => p.id === id);
  if (!m) return [];
  const tokens = m.path.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const subs: [number, number][][] = [];
  let points: [number, number][] | null = null;
  let cmd = '';
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  for (let i = 0; i < tokens.length; ) {
    const token = tokens[i]!;
    if (/[a-zA-Z]/.test(token)) {
      cmd = token;
      i++;
      if (cmd === 'z' || cmd === 'Z') {
        x = startX;
        y = startY;
      }
      if (cmd === 'm' || cmd === 'M') {
        points = [];
        subs.push(points);
      }
      continue;
    }
    const a = Number(tokens[i]);
    const b = Number(tokens[i + 1]);
    i += 2;
    const relative = cmd === cmd.toLowerCase();
    x = relative ? x + a : a;
    y = relative ? y + b : b;
    points?.push([x, y]);
    if (cmd === 'm' || cmd === 'M') {
      startX = x;
      startY = y;
      cmd = cmd === 'm' ? 'l' : 'L';
    }
  }
  return subs
    .filter((pts) => pts.length > 0)
    .map(
      (pts) =>
        `${pts.map(([px, py], k) => `${k ? 'L' : 'M'} ${+px.toFixed(3)} ${+py.toFixed(3)}`).join(' ')} Z`,
    );
}

function obliquePieces(side: 'left' | 'right'): PathPiece[] {
  const [first, second, lateral] = splitSubpaths(`obliques-${side}`);
  const pieces: PathPiece[] = [];
  if (first) pieces.push({ region: 'abs_upper', d: first });
  if (second) pieces.push({ region: 'abs_upper', d: second });
  if (lateral) pieces.push({ region: 'obliques', d: lateral });
  return pieces;
}

function serratusPieces(side: 'left' | 'right'): PathPiece[] {
  const [top, ...fingers] = splitSubpaths(`serratus-anterior-${side}`);
  const pieces: PathPiece[] = [];
  if (top) pieces.push({ region: 'abs_upper', d: top });
  for (const d of fingers) pieces.push({ region: 'obliques', d });
  return pieces;
}

const CUSTOM_PATH_PIECES: Record<string, PathPiece[]> = {
  'obliques-left': obliquePieces('left'),
  'obliques-right': obliquePieces('right'),
  'serratus-anterior-left': serratusPieces('left'),
  'serratus-anterior-right': serratusPieces('right'),
  'abs-lower-left': [
    { region: 'abs_lower', d: 'M 16.567 39.9 L 16.658 39.007 L 16.674 35.158 L 18.858 34.083 L 19.062 39.9 Z' },
    { region: 'abs_lower', d: 'M 16.052 44.919 L 16.551 40.05 L 19.068 40.05 L 19.105 41.113 Z' },
  ],
  'abs-lower-right': [
    { region: 'abs_lower', d: 'M 15.121 39.9 L 15.03 39.008 L 15.015 35.159 L 12.83 34.084 L 12.625 39.9 Z' },
    { region: 'abs_lower', d: 'M 15.636 44.92 L 15.137 40.05 L 12.62 40.05 L 12.582 41.114 Z' },
  ],
  'traps-mid-left': [
    { region: 'back_mid', d: 'M 46.768 17.609 L 49.019 21.392 L 50.879 21.392 L 50.816 17.609 Z' },
  ],
  'traps-mid-right': [
    { region: 'back_mid', d: 'M 58.349 17.609 L 56.099 21.392 L 54.195 21.392 L 54.256 17.609 Z' },
  ],
  'traps-lower-left': [
    { region: 'back_mid', d: 'M 49.298 22.459 L 49.737 23.197 L 51.165 27.161 L 51.089 22.459 Z' },
  ],
  'traps-lower-right': [
    { region: 'back_mid', d: 'M 55.816 22.459 L 55.33 23.197 L 53.902 27.161 L 53.98 22.459 Z' },
  ],
  'deltoid-rear-left': [
    { region: 'delt_lat', d: 'M 41.9 16.33 L 40.33 17.89 L 39.736 20.156 L 44.32 14.77 Z' },
  ],
  'deltoid-rear-right': [
    { region: 'delt_lat', d: 'M 63.1 16.33 L 64.67 17.89 L 65.264 20.156 L 60.68 14.77 Z' },
  ],
  'lats-upper-left': [
    { region: 'lats', d: 'M 45.05 17.5 L 44.025 20.355 L 45.663 24.4 L 49.103 24.4 Z' },
    { region: 'delt_post', d: 'M 45.15 15.8 L 40.9 19.05 L 39.426 22.249 L 41.109 20.641 L 43.649 19.72 Z' },
  ],
  'lats-upper-right': [
    { region: 'lats', d: 'M 59.95 17.5 L 61.039 20.454 L 59.455 24.4 L 56.022 24.4 Z' },
    { region: 'delt_post', d: 'M 59.85 15.8 L 64.1 19.05 L 65.574 22.249 L 63.891 20.641 L 61.351 19.72 Z' },
  ],
};

export function viewPaths(view: 'FRONT' | 'BACK'): {
  groups: { region: RegionId; paths: string[] }[];
  silhouettes: string[];
} {
  const source = BODY_PATHS.filter((m) => m.view === view);
  const groups = new Map<RegionId, string[]>();
  const silhouettes: string[] = [];

  const push = (region: RegionId, d: string): void => {
    const bucket = groups.get(region) ?? [];
    bucket.push(d);
    groups.set(region, bucket);
  };

  for (const m of source) {
    const custom = CUSTOM_PATH_PIECES[m.id];
    if (custom) {
      for (const piece of custom) push(piece.region, piece.d);
      continue;
    }
    const region = LIBRARY_TO_REGION[m.id];
    if (!region) {
      silhouettes.push(m.path);
      continue;
    }
    push(region, m.path);
  }

  return {
    groups: [...groups.entries()]
      .sort(([a], [b]) => REGION_IDS.indexOf(a) - REGION_IDS.indexOf(b))
      .map(([region, paths]) => ({ region, paths })),
    silhouettes,
  };
}

export type HeatTier = 0 | 1 | 2 | 3 | 4;

export function computeHeatTiers(byMuscle: Record<string, number>): Record<RegionId, HeatTier> {
  const values = REGION_IDS.map((region) => {
    const v = byMuscle[region] ?? 0;
    return Number.isFinite(v) && v > 0 ? v : 0;
  });
  const max = Math.max(...values);

  return Object.fromEntries(
    REGION_IDS.map((region, i) => {
      const value = values[i] ?? 0;
      if (max <= 0 || value <= 0) return [region, 0];
      return [region, Math.min(4, Math.max(1, Math.ceil((value / max) * 4)))];
    }),
  ) as Record<RegionId, HeatTier>;
}
