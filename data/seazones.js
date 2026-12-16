// Sea zones, their links and chokepoints. Shared by the browser game and tools/build_eras.js.
// Polygons are rough lon/lat outlines; they may overlap land because land is drawn on top.
(function (root) {
  root.SEA_ZONES = {
    zones: [
      { id: 'ARC', name: 'Arctic Ocean', anchor: [100, 76], polys: [
        [[-180, 68], [-30, 68], [-30, 85], [-180, 85]], [[50, 68], [180, 68], [180, 85], [50, 85]]] },
      { id: 'NWS', name: 'Norwegian Sea', anchor: [2, 69], polys: [
        [[-35, 61], [5, 61], [12, 66], [50, 66], [50, 80], [-35, 80]]] },
      { id: 'NSB', name: 'North Sea & Baltic', anchor: [3, 56], polys: [
        [[-6, 48.5], [9, 48.5], [9, 53], [31, 53], [31, 67], [12, 67], [5, 61], [-6, 61]]] },
      { id: 'NAE', name: 'East Atlantic', anchor: [-20, 44], polys: [
        [[-40, 30], [-6, 30], [-6, 36], [-1, 44], [-6, 48.5], [-6, 61], [-40, 61]]] },
      { id: 'NAW', name: 'West Atlantic', anchor: [-58, 36], polys: [
        [[-81.5, 24], [-40, 24], [-40, 66], [-95, 66], [-95, 50], [-82, 45], [-82, 30]]] },
      { id: 'CAR', name: 'Caribbean & Gulf', anchor: [-75, 15], polys: [
        [[-98, 8], [-60, 8], [-60, 24], [-81.5, 24], [-82, 31], [-98, 31]]] },
      { id: 'EPC', name: 'East Pacific', anchor: [-100, 2], polys: [
        [[-130, -20], [-69, -20], [-78, 0], [-80, 7], [-77.5, 8.5], [-84, 10], [-92, 14.5], [-105, 20], [-117, 33], [-130, 33]]] },
      { id: 'NPE', name: 'North Pacific', anchor: [-150, 40], polys: [
        [[-180, 20], [-130, 20], [-130, 33], [-117, 33], [-125, 50], [-140, 60], [-165, 66], [-180, 66]]] },
      { id: 'NPW', name: 'Northwest Pacific', anchor: [158, 32], polys: [
        [[122, 22], [180, 22], [180, 66], [160, 66], [142, 52], [142, 36], [131, 30]]] },
      { id: 'ECS', name: 'East China & Japan Seas', anchor: [126, 31], polys: [
        [[117, 22], [122, 22], [131, 30], [142, 36], [142, 52], [127, 52], [117, 40]]] },
      { id: 'SCS', name: 'South China Sea', anchor: [113, 12], polys: [
        [[100, -1], [106, -4], [119, -4], [119, 8], [127, 10], [125, 22], [105, 24], [98, 10]]] },
      { id: 'CTS', name: 'Coral & Indonesian Seas', anchor: [150, -15], polys: [
        [[105, -4], [119, -4], [119, 8], [127, 10], [135, 0], [160, -5], [175, -25], [175, -48], [150, -48], [140, -12], [115, -12], [105, -8]]] },
      { id: 'SPA', name: 'South Pacific', anchor: [-120, -38], polys: [
        [[-180, -60], [-67, -60], [-73, -20], [-180, -20]], [[175, -48], [180, -48], [180, -20], [175, -20]]] },
      { id: 'SAW', name: 'Southwest Atlantic', anchor: [-35, -22], polys: [
        [[-71.5, -58], [-20, -58], [-20, 12], [-60, 12], [-60, 8], [-58, -33], [-62, -36], [-66, -40], [-68, -44], [-69.5, -48], [-71.5, -52]]] },
      { id: 'SAE', name: 'Southeast Atlantic', anchor: [0, -15], polys: [
        [[-20, -58], [21.5, -58], [21, -34], [19, -28], [14, -17], [10, -1], [11, 3], [9, 6], [-5, 7], [-12, 10], [-15, 13], [-15.5, 21], [-11, 28], [-8, 30], [-20, 30]]] },
      { id: 'MED', name: 'Mediterranean', anchor: [18, 35], polys: [
        [[-6, 29], [37, 29], [37, 37.5], [30, 37.2], [28, 40.4], [26.4, 40.6], [24, 41], [21, 41.5], [20, 43], [17, 44.6], [14.5, 46], [12, 46], [7, 44.6], [3, 44], [-1.5, 42.5], [-6, 37.5]]] },
      { id: 'BLK', name: 'Black Sea', anchor: [34, 43.3], polys: [
        [[27, 40.8], [42, 40.8], [42, 47.5], [27, 47.5]]] },
      { id: 'RED', name: 'Red Sea', anchor: [38.3, 20.5], polys: [
        [[32.3, 30.2], [36, 29.5], [39, 26.5], [43, 17], [44, 12.5], [43, 11], [41.5, 12], [37.5, 17], [36, 22], [33.5, 27]]] },
      { id: 'PGF', name: 'Persian Gulf', anchor: [51.5, 27], polys: [
        [[47.3, 30.6], [50.5, 31], [57.5, 27.5], [56.6, 26.6], [56.3, 25], [52, 23.5], [50, 24], [47.5, 27.5]]] },
      { id: 'ARS', name: 'Arabian Sea', anchor: [63, 14], polys: [
        [[42.5, 11.2], [44, 13.4], [48.5, 14.6], [52.2, 16.8], [55.5, 19.5], [57, 22], [56.4, 24.5], [57.8, 26.8], [61.5, 26.2], [67.5, 26], [71, 23.8], [73.5, 21.5], [74.5, 18], [75.5, 13], [78, 8.5], [78, -2], [40.5, -2]]] },
      { id: 'BOB', name: 'Bay of Bengal', anchor: [88, 12], polys: [
        [[78, -2], [78, 8.5], [78.6, 10], [79.6, 15.5], [84, 19.6], [87, 22.6], [92.6, 23], [94.2, 20], [95, 17.8], [98.5, 16.5], [99.3, 11], [98.9, 8], [100.8, 6.4], [101.6, 3.5], [103.6, 1.4], [102, -1], [101, -4], [96, -2]]] },
      { id: 'IOS', name: 'Indian Ocean', anchor: [80, -25], polys: [
        [[19, -58], [147.5, -58], [147.5, -37], [140, -33], [130, -30], [122, -30], [117, -25], [118, -21], [124, -17], [129, -14.5], [131, -12], [115, -12], [106, -8.5], [101, -4], [96, -2], [40.5, -2], [38.8, -5], [38.5, -11], [39, -16], [34.5, -21], [32, -26], [31, -29], [27, -32.5], [21, -34.5], [19, -35]]] },
    ],
    // [zoneA, zoneB, travel days, chokepoint id or null]
    links: [
      ['ARC', 'NWS', 8, null], ['ARC', 'NPE', 10, null], ['NWS', 'NSB', 4, null], ['NWS', 'NAE', 5, null],
      ['NWS', 'NAW', 7, null], ['NSB', 'NAE', 4, null], ['NAE', 'NAW', 9, null], ['NAE', 'MED', 4, 'gibraltar'],
      ['NAE', 'SAE', 9, null], ['NAW', 'CAR', 5, null], ['NAW', 'SAW', 10, null], ['CAR', 'SAW', 8, null],
      ['CAR', 'EPC', 3, 'panama'], ['SAW', 'SAE', 9, null], ['SAW', 'SPA', 10, 'drake'], ['SAE', 'IOS', 9, null],
      ['MED', 'BLK', 3, 'bosphorus'], ['MED', 'RED', 3, 'suez'], ['RED', 'ARS', 3, 'mandeb'], ['PGF', 'ARS', 3, 'hormuz'],
      ['ARS', 'IOS', 7, null], ['ARS', 'BOB', 6, null], ['BOB', 'IOS', 7, null], ['BOB', 'SCS', 4, 'malacca'],
      ['IOS', 'CTS', 8, null], ['SCS', 'CTS', 5, null], ['SCS', 'ECS', 4, null], ['SCS', 'NPW', 5, null],
      ['CTS', 'NPW', 8, null], ['CTS', 'SPA', 12, null], ['ECS', 'NPW', 4, null], ['NPW', 'NPE', 12, null],
      ['NPE', 'EPC', 6, null], ['NPE', 'SPA', 12, null], ['EPC', 'SPA', 7, null],
    ],
    // Control points are land locations; whoever owns the region under a point controls the strait.
    // opened/closed years let eras include only what existed (canals).
    chokepoints: {
      gibraltar: { name: 'Strait of Gibraltar', pos: [-5.6, 35.95], control: [[-5.4, 36.4], [-5.7, 35.5]] },
      suez: { name: 'Suez Canal', pos: [32.4, 30.3], control: [[32.2, 30.5]], opened: 1869 },
      bosphorus: { name: 'Bosphorus', pos: [29.0, 41.1], control: [[29.1, 41.0], [28.6, 41.2]] },
      mandeb: { name: 'Bab-el-Mandeb', pos: [43.4, 12.6], control: [[43.6, 13.3], [42.6, 12.6]] },
      hormuz: { name: 'Strait of Hormuz', pos: [56.4, 26.5], control: [[56.6, 27.2], [56.2, 25.9]] },
      malacca: { name: 'Strait of Malacca', pos: [100.6, 2.9], control: [[101.6, 3.2], [100.4, 0.9]] },
      panama: { name: 'Panama Canal', pos: [-79.6, 9.1], control: [[-79.7, 9.0]], opened: 1914 },
      drake: { name: 'Drake Passage', pos: [-66, -57], control: [], minor: true },
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
