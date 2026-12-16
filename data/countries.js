// Starting data for curated (playable) countries. ESTIMATES, rounded, circa 2024-2025.
// Sources used as reference points: IMF WEO nominal GDP, UN population, IISS Military Balance
// (active troops), SIPRI (military spending % of GDP), public naval order-of-battle counts.
// Numbers are rounded approximations, not authoritative figures. Values marked (est) are rough.
//
// Columns:
//  gdp     nominal GDP, $ billions / year
//  pop     population, millions
//  troops  active military personnel, thousands
//  mil     military spending, % of GDP
//  gov     dem=democracy mon=monarchy com=communist state jun=military junta the=theocracy rep=republic
//  ai      personality: agg=aggressive tra=trader iso=isolationist opp=opportunist
//  tech    starting tech level 0-4 (owns every tech of tier <= level)
//  terrain dominant defensive terrain
//  oil/food/metals  resource production index 0-10
//  navy    [transport, destroyer, cruiser, submarine, carrier]  (frigates/corvettes are folded into destroyers)
//  xt      extra starting techs beyond the tech level
window.COUNTRY_DATA = (function () {
  const cols = ['gdp', 'pop', 'troops', 'mil', 'gov', 'ai', 'tech', 'terrain', 'oil', 'food', 'metals', 'navy', 'xt'];
  const raw = {
    USA: [28780, 335, 1330, 3.4, 'dem', 'tra', 4, 'mixed', 8, 10, 7, [31, 73, 13, 67, 11], ['N6', 'A6']],
    CHN: [18530, 1410, 2035, 1.7, 'com', 'opp', 3, 'mixed', 4, 6, 9, [50, 42, 8, 60, 3], ['D3']],
    DEU: [4590, 84, 181, 1.6, 'dem', 'tra', 3, 'plains', 1, 6, 4, [0, 11, 0, 6, 0]],
    JPN: [4110, 124, 247, 1.2, 'dem', 'iso', 3, 'mountains', 0, 3, 2, [3, 36, 8, 23, 2]],
    IND: [3940, 1430, 1455, 2.4, 'dem', 'opp', 2, 'mixed', 2, 8, 6, [6, 24, 0, 17, 2]],
    GBR: [3500, 68, 148, 2.3, 'dem', 'tra', 3, 'mixed', 4, 5, 2, [5, 18, 0, 10, 2], ['N6']],
    FRA: [3130, 68, 203, 2.1, 'dem', 'opp', 3, 'mixed', 0, 8, 2, [3, 17, 0, 9, 1], ['A5']],
    ITA: [2330, 59, 165, 1.5, 'dem', 'tra', 3, 'mountains', 1, 6, 1, [3, 16, 0, 8, 2]],
    BRA: [2190, 216, 367, 1.1, 'dem', 'tra', 2, 'jungle', 7, 10, 8, [3, 7, 0, 6, 0]],
    CAN: [2140, 40, 68, 1.3, 'dem', 'tra', 3, 'arctic', 9, 9, 9, [0, 12, 0, 4, 0]],
    RUS: [2020, 144, 1150, 5.9, 'rep', 'agg', 3, 'arctic', 10, 7, 10, [18, 11, 3, 58, 1], ['D2']],
    MEX: [1790, 129, 216, 0.7, 'dem', 'iso', 1, 'mixed', 6, 6, 6, [3, 8, 0, 0, 0]],
    AUS: [1800, 27, 58, 2.0, 'dem', 'tra', 3, 'desert', 4, 9, 10, [3, 11, 0, 6, 0]],
    KOR: [1710, 52, 500, 2.8, 'dem', 'tra', 3, 'mountains', 0, 3, 2, [6, 27, 3, 19, 0]],
    ESP: [1730, 48, 122, 1.3, 'dem', 'tra', 3, 'mountains', 0, 7, 2, [2, 11, 0, 2, 1]],
    IDN: [1400, 278, 400, 0.7, 'dem', 'iso', 2, 'jungle', 5, 7, 7, [5, 13, 0, 4, 0]],
    TUR: [1110, 85, 355, 1.5, 'rep', 'opp', 2, 'mountains', 1, 7, 5, [5, 16, 0, 12, 1], ['D2']],
    NLD: [1120, 18, 34, 1.6, 'dem', 'tra', 3, 'plains', 2, 7, 1, [2, 6, 0, 4, 0]],
    SAU: [1110, 37, 257, 7.1, 'mon', 'opp', 2, 'desert', 10, 1, 3, [2, 11, 0, 0, 0]],
    CHE: [940, 9, 120, 0.7, 'dem', 'iso', 3, 'mountains', 0, 4, 1, null], // troops (est): militia counted
    POL: [845, 37, 216, 4.2, 'dem', 'iso', 2, 'plains', 0, 7, 4, [0, 2, 0, 1, 0]],
    TWN: [790, 23.6, 169, 2.5, 'dem', 'iso', 3, 'mountains', 0, 3, 1, [10, 26, 0, 4, 0]],
    BEL: [650, 11.8, 23, 1.2, 'dem', 'tra', 3, 'plains', 0, 6, 1, [0, 2, 0, 0, 0]],
    SWE: [600, 10.5, 24, 2.2, 'dem', 'iso', 3, 'forest', 0, 5, 7, [0, 7, 0, 5, 0]],
    ARG: [640, 46, 72, 0.5, 'dem', 'tra', 2, 'plains', 5, 10, 5, [1, 5, 0, 1, 0]],
    IRL: [545, 5.2, 8, 0.2, 'dem', 'iso', 3, 'plains', 0, 8, 1, [0, 1, 0, 0, 0]],
    ISR: [510, 9.8, 170, 5.3, 'dem', 'opp', 3, 'desert', 1, 4, 1, [0, 7, 0, 5, 0], ['D2', 'D4', 'C2']],
    ARE: [535, 9.5, 63, 5.0, 'mon', 'tra', 2, 'desert', 9, 1, 1, [0, 6, 0, 0, 0]],
    THA: [515, 72, 360, 1.3, 'mon', 'iso', 2, 'jungle', 2, 9, 3, [2, 9, 0, 0, 0]],
    NOR: [485, 5.5, 25, 1.6, 'dem', 'tra', 3, 'arctic', 9, 4, 4, [0, 4, 0, 6, 0]],
    EGY: [380, 112, 440, 1.1, 'rep', 'opp', 1, 'desert', 4, 4, 2, [2, 13, 0, 8, 0]],
    VNM: [470, 99, 482, 2.2, 'com', 'iso', 2, 'jungle', 3, 8, 4, [0, 9, 0, 6, 0]],
    MYS: [420, 34, 113, 1.0, 'dem', 'tra', 2, 'jungle', 5, 4, 3, [0, 8, 0, 2, 0]],
    PHL: [460, 117, 150, 1.0, 'dem', 'iso', 1, 'jungle', 1, 6, 5, [0, 6, 0, 0, 0]],
    BGD: [450, 173, 163, 1.0, 'rep', 'iso', 1, 'plains', 1, 7, 1, [0, 7, 0, 2, 0]],
    ZAF: [400, 62, 73, 0.7, 'dem', 'tra', 2, 'mixed', 1, 7, 10, [0, 4, 0, 3, 0]],
    COL: [365, 52, 293, 3.0, 'dem', 'iso', 1, 'jungle', 5, 7, 4, [0, 4, 0, 4, 0]],
    CHL: [330, 19.6, 77, 1.5, 'dem', 'tra', 2, 'mountains', 0, 6, 10, [0, 8, 0, 4, 0]],
    PAK: [375, 240, 650, 2.8, 'rep', 'opp', 2, 'mountains', 1, 6, 2, [2, 9, 0, 8, 0]],
    IRN: [435, 89, 610, 2.1, 'the', 'agg', 2, 'mountains', 10, 5, 6, [4, 7, 0, 10, 0], ['D2']],
    NGA: [250, 223, 143, 0.6, 'dem', 'iso', 1, 'jungle', 8, 6, 3, [1, 3, 0, 0, 0]],
    DZA: [265, 45, 139, 6.0, 'rep', 'iso', 1, 'desert', 9, 3, 4, [0, 8, 0, 6, 0]],
    KAZ: [285, 20, 39, 0.8, 'rep', 'iso', 1, 'plains', 8, 7, 9, null],
    UKR: [185, 37, 700, 20, 'dem', 'iso', 2, 'plains', 1, 9, 7, [0, 1, 0, 0, 0], ['D2', 'D3']], // wartime (est)
    GRC: [240, 10.4, 132, 3.1, 'dem', 'iso', 2, 'mountains', 0, 6, 2, [5, 13, 0, 11, 0]],
    PRT: [290, 10.4, 26, 1.5, 'dem', 'tra', 2, 'mountains', 0, 5, 2, [0, 5, 0, 2, 0]],
    CZE: [345, 10.9, 25, 2.0, 'dem', 'tra', 2, 'forest', 0, 6, 3, null],
    ROU: [365, 19, 70, 2.3, 'dem', 'iso', 2, 'mountains', 3, 7, 3, [0, 3, 0, 0, 0]],
    HUN: [220, 9.6, 30, 2.2, 'rep', 'iso', 2, 'plains', 1, 7, 2, null],
    FIN: [300, 5.6, 24, 2.4, 'dem', 'iso', 3, 'forest', 0, 5, 5, [0, 4, 0, 0, 0]],
    DNK: [410, 5.9, 15, 2.0, 'dem', 'tra', 3, 'plains', 2, 7, 1, [0, 9, 0, 0, 0]],
    NZL: [255, 5.2, 9, 1.1, 'dem', 'tra', 3, 'mountains', 1, 9, 2, [0, 2, 0, 0, 0]],
    PER: [268, 34, 81, 1.1, 'dem', 'iso', 1, 'mountains', 2, 6, 9, [0, 7, 0, 6, 0]],
    IRQ: [265, 45, 193, 2.0, 'rep', 'opp', 1, 'desert', 10, 2, 2, [0, 0, 0, 0, 0]],
    QAT: [220, 2.7, 17, 4.5, 'mon', 'tra', 2, 'desert', 10, 0, 0, [0, 3, 0, 0, 0]],
    KWT: [165, 4.3, 17, 4.5, 'mon', 'tra', 2, 'desert', 10, 0, 0, [0, 2, 0, 0, 0]],
    ETH: [145, 126, 138, 0.9, 'rep', 'opp', 1, 'mountains', 0, 5, 3, null],
    VEN: [100, 28, 123, 0.5, 'rep', 'agg', 1, 'jungle', 10, 3, 5, [0, 3, 0, 1, 0]],
    CUB: [107, 11, 49, 2.9, 'com', 'iso', 1, 'jungle', 1, 3, 4, [0, 1, 0, 0, 0]], // gdp (est)
    PRK: [28, 26, 1280, 24, 'com', 'agg', 1, 'mountains', 0, 2, 5, [10, 3, 0, 20, 0]], // gdp, mil (est)
    AFG: [17, 42, 150, 5.0, 'the', 'iso', 0, 'mountains', 0, 3, 4, null], // (est)
    MAR: [155, 37.5, 196, 4.0, 'mon', 'opp', 1, 'desert', 0, 5, 6, [0, 6, 0, 0, 0]],
    BLR: [72, 9.2, 48, 1.3, 'rep', 'iso', 1, 'forest', 0, 7, 2, null],
    AZE: [74, 10.2, 64, 5.0, 'rep', 'agg', 1, 'mountains', 8, 4, 3, null],
    ARM: [24, 2.8, 42, 4.5, 'dem', 'iso', 1, 'mountains', 0, 3, 4, null],
    OMN: [108, 5, 43, 5.5, 'mon', 'tra', 1, 'desert', 8, 1, 2, [0, 4, 0, 0, 0]],
    JOR: [52, 11.3, 100, 4.5, 'mon', 'iso', 1, 'desert', 0, 2, 3, [0, 0, 0, 0, 0]],
    PAN: [87, 4.5, 27, 1.0, 'dem', 'tra', 1, 'jungle', 0, 5, 3, [0, 0, 0, 0, 0]], // public force, no army
    SRB: [80, 6.6, 28, 2.4, 'rep', 'iso', 1, 'mountains', 0, 7, 3, null],
    MMR: [65, 54, 150, 3.0, 'jun', 'iso', 0, 'jungle', 3, 7, 5, [0, 5, 0, 0, 0]], // (est)
    SYR: [20, 23, 100, 4.0, 'rep', 'iso', 0, 'desert', 2, 3, 1, [0, 0, 0, 0, 0]], // transitional (est)
    LBY: [45, 7, 30, 3.0, 'jun', 'iso', 0, 'desert', 9, 1, 1, [0, 0, 0, 0, 0]], // divided (est)
    KEN: [104, 55, 24, 1.0, 'dem', 'tra', 1, 'plains', 0, 6, 3, [0, 0, 0, 0, 0]],
    SDN: [26, 48, 100, 3.0, 'jun', 'iso', 0, 'desert', 2, 4, 4, [0, 0, 0, 0, 0]], // civil war (est)
    GEO: [33, 3.7, 20, 1.7, 'dem', 'iso', 1, 'mountains', 0, 4, 3, [0, 0, 0, 0, 0]],
    YEM: [20, 34, 40, 4.0, 'the', 'agg', 0, 'desert', 2, 1, 1, [0, 0, 0, 0, 0]], // Houthi-led (est)
  };
  const out = {};
  for (const id in raw) {
    const o = {};
    cols.forEach((k, i) => { o[k] = raw[id][i]; });
    out[id] = o;
  }
  return out;
})();

// Countries with no ocean coast (Caspian does not count as ocean).
window.LANDLOCKED = ['AFG', 'ARM', 'AUT', 'AZE', 'BLR', 'BTN', 'BOL', 'BWA', 'BFA', 'BDI', 'CAF', 'TCD', 'CZE', 'ETH',
  'HUN', 'KAZ', 'KOS', 'KGZ', 'LAO', 'LSO', 'LUX', 'MWI', 'MLI', 'MDA', 'MNG', 'NPL', 'NER', 'MKD', 'PRY', 'RWA',
  'SRB', 'SDS', 'SWZ', 'CHE', 'TJK', 'TKM', 'UGA', 'UZB', 'ZMB', 'ZWE', 'SVK'];

// Default terrain by Natural Earth subregion for non-curated countries.
window.SUBREGION_TERRAIN = {
  'Northern Africa': 'desert', 'Western Asia': 'desert', 'Middle Africa': 'jungle', 'Western Africa': 'jungle',
  'Eastern Africa': 'plains', 'Southern Africa': 'plains', 'South America': 'jungle', 'Central America': 'jungle',
  'Caribbean': 'jungle', 'Southern Europe': 'mountains', 'Central Asia': 'mountains', 'Northern Europe': 'forest',
  'Eastern Europe': 'plains', 'Western Europe': 'plains', 'Melanesia': 'jungle', 'South-Eastern Asia': 'jungle',
  'Southern Asia': 'mountains', 'Eastern Asia': 'mountains', 'Northern America': 'arctic', 'Australia and New Zealand': 'mixed',
};

// Political blocs used to seed starting relations and pacts. (Simplified.)
window.BLOCS = {
  NATO: ['USA', 'CAN', 'GBR', 'FRA', 'DEU', 'ITA', 'ESP', 'PRT', 'NLD', 'BEL', 'LUX', 'DNK', 'NOR', 'ISL', 'POL', 'CZE',
    'SVK', 'HUN', 'ROU', 'BGR', 'GRC', 'TUR', 'ALB', 'HRV', 'SVN', 'MNE', 'MKD', 'EST', 'LVA', 'LTU', 'FIN', 'SWE'],
  EU: ['DEU', 'FRA', 'ITA', 'ESP', 'PRT', 'NLD', 'BEL', 'LUX', 'DNK', 'IRL', 'AUT', 'POL', 'CZE', 'SVK', 'HUN', 'ROU',
    'BGR', 'GRC', 'HRV', 'SVN', 'EST', 'LVA', 'LTU', 'FIN', 'SWE', 'CYP'],
  CSTO: ['RUS', 'BLR', 'KAZ', 'KGZ', 'TJK', 'ARM'],
  AXIS: ['RUS', 'CHN', 'IRN', 'PRK', 'BLR', 'VEN', 'CUB'],
  GCC: ['SAU', 'ARE', 'QAT', 'KWT', 'OMN'],
  ASEAN: ['IDN', 'MYS', 'THA', 'VNM', 'PHL', 'MMR', 'KHM', 'LAO', 'BRN'],
  MERCOSUR: ['BRA', 'ARG', 'URY', 'PRY', 'BOL'],
  ANZUS: ['USA', 'AUS', 'NZL'],
};

// Bloc membership that creates starting defensive pacts between every pair of members.
window.PACT_BLOCS = ['NATO', 'CSTO', 'GCC'];

// Specific starting treaties: [a, b, type]  type: alliance | defensive | nap
window.START_PACTS = [
  ['USA', 'JPN', 'defensive'], ['USA', 'KOR', 'defensive'], ['USA', 'AUS', 'defensive'], ['USA', 'PHL', 'defensive'],
  ['AUS', 'NZL', 'defensive'], ['CHN', 'PRK', 'alliance'], ['RUS', 'PRK', 'defensive'], ['RUS', 'BLR', 'alliance'],
  ['CHN', 'RUS', 'nap'], ['IND', 'CHN', 'nap'], ['TUR', 'AZE', 'defensive'], ['CHN', 'PAK', 'defensive'],
  ['EGY', 'SAU', 'nap'], ['FRA', 'GRC', 'defensive'],
];

// Relation overrides (symmetric), -100..100.
window.RELATION_OVERRIDES = [
  ['IND', 'PAK', -80], ['IND', 'CHN', -40], ['ISR', 'IRN', -95], ['USA', 'IRN', -80], ['USA', 'PRK', -90],
  ['KOR', 'PRK', -90], ['JPN', 'PRK', -70], ['CHN', 'TWN', -70], ['CHN', 'JPN', -30], ['USA', 'CHN', -25],
  ['USA', 'RUS', -60], ['RUS', 'UKR', -95], ['ARM', 'AZE', -80], ['SAU', 'IRN', -40], ['GRC', 'TUR', -20],
  ['MAR', 'DZA', -50], ['VEN', 'GUY', -50], ['ETH', 'ERI', -40], ['ETH', 'EGY', -40], ['CHN', 'PHL', -40],
  ['CHN', 'VNM', -20], ['PAK', 'AFG', -40], ['ISR', 'SYR', -40], ['ISR', 'LBN', -50], ['USA', 'CUB', -50],
  ['USA', 'VEN', -60], ['RUS', 'GEO', -50], ['UKR', 'BLR', -60], ['SRB', 'KOS', -70], ['PSX', 'ISR', -90],
  ['ISR', 'YEM', -80], ['USA', 'YEM', -60], ['SAU', 'YEM', -60], ['GBR', 'RUS', -60], ['POL', 'RUS', -70],
  ['POL', 'BLR', -50], ['EST', 'RUS', -60], ['LVA', 'RUS', -60], ['LTU', 'RUS', -65], ['FIN', 'RUS', -50],
  ['USA', 'GBR', 80], ['USA', 'ISR', 70], ['USA', 'TWN', 50], ['USA', 'JPN', 70], ['USA', 'KOR', 70],
  ['CHN', 'RUS', 60], ['CHN', 'PAK', 70], ['RUS', 'IRN', 50], ['RUS', 'PRK', 60], ['CHN', 'PRK', 50],
  ['IND', 'RUS', 30], ['IND', 'USA', 30], ['SAU', 'USA', 40], ['TUR', 'AZE', 70], ['IND', 'ISR', 40],
  ['JPN', 'KOR', 20], ['USA', 'CAN', 70], ['USA', 'AUS', 75], ['GBR', 'AUS', 60], ['GBR', 'CAN', 65],
  ['FRA', 'DEU', 70], ['DEU', 'POL', 40], ['USA', 'UKR', 40], ['GBR', 'UKR', 50], ['POL', 'UKR', 50],
  ['ARG', 'GBR', -30], ['CHN', 'IRN', 30], ['RUS', 'SYR', -10], ['IRN', 'YEM', 60], ['IRN', 'IRQ', 30],
  ['EGY', 'ISR', 0], ['JOR', 'ISR', 5], ['ARE', 'ISR', 15], ['IND', 'BGD', 10], ['CHN', 'KHM', 50],
];
// Troop quality (combat multiplier) for armies known to punch above their numbers. Estimates.
window.QUALITY = { ISR: 1.4, USA: 1.15, GBR: 1.1, FIN: 1.2, UKR: 1.15 };
