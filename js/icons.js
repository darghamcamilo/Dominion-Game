// Hand-drawn icon set (24x24, 2px round strokes) used across the UI, plus canvas glyphs for the map.
const Icons = {
  P: {
    ff2: '<path d="M4 6.5l7 5.5-7 5.5zM12.5 6.5l7 5.5-7 5.5z"/>',
    ff3: '<path d="M2.5 7l5.5 5-5.5 5zM9.3 7l5.5 5-5.5 5zM16 7l5.5 5-5.5 5z"/>',
    coin: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v9M9.5 9.5c0-1 1.1-1.8 2.5-1.8s2.5.8 2.5 1.8-1.1 1.6-2.5 1.9-2.5.9-2.5 2 1.1 1.8 2.5 1.8 2.5-.8 2.5-1.8"/>',
    trend: '<path d="M3.5 16.5l5.5-5.5 4 4 7.5-7.5"/><path d="M15 7.5h5.5V13"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>',
    flame: '<path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.7 3-5.6 3.6-9.3 2.6 1.6 3.6 3.6 3.4 5.9 1-.6 1.7-1.6 1.9-2.9 2 1.7 4.1 4 4.1 6.6C18.5 18.4 15.9 21 12 21z"/>',
    star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    pause: '<rect x="7" y="5.5" width="3.2" height="13" rx="1.2"/><rect x="13.8" y="5.5" width="3.2" height="13" rx="1.2"/>',
    play: '<path d="M8 5.5l10 6.5-10 6.5z"/>',
    crown: '<path d="M4 17.5h16M5 17.5L4 8l4.5 3.5L12 5.5l3.5 6L20 8l-1 9.5"/>',
    scroll: '<path d="M7 4.5h10a2 2 0 0 1 2 2V16"/><path d="M7 4.5a2 2 0 0 0-2 2v1h4v-1"/><path d="M7 4.5c1.1 0 2 .9 2 2v11a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-1.5h-9v1.5"/>',
    handshake: '<path d="M3 11l4-4 3 1.5 3-1.5 4 1 4 3"/><path d="M7 7l-4 4 6 6c.8.8 2 .8 2.8 0l5.7-5.7"/><path d="M10 14l2 2M12.5 11.5l2 2"/>',
    scale: '<path d="M12 4v16M7 20h10M5 8h14"/><path d="M5 8l-2.5 6a3 3 0 0 0 5 0L5 8zM19 8l-2.5 6a3 3 0 0 0 5 0L19 8z"/>',
    shield: '<path d="M12 3.5l7 3v5.5c0 4.4-3 7.6-7 8.9-4-1.3-7-4.5-7-8.9V6.5z"/>',
    swords: '<path d="M14.5 4.5h5v5L9 20l-2.5-2.5zM9.5 4.5h-5v5l3.5 3.5M16 16l3.5 3.5M5 18.5l2.5 2.5"/>',
    anchor: '<circle cx="12" cy="5.5" r="2"/><path d="M12 7.5v13M8 11h8M4.5 13.5c0 4 3.4 7 7.5 7s7.5-3 7.5-7"/>',
    flask: '<path d="M9.5 3.5h5M10.5 3.5v6L5 19a1.5 1.5 0 0 0 1.3 2h11.4A1.5 1.5 0 0 0 19 19l-5.5-9.5v-6"/><path d="M7.5 15h9"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.5 5.4 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.4-3.5-8.5s1-5.9 3.5-8.5z"/>',
    flag: '<path d="M5.5 21V4M5.5 4.5c4-2 6 2 10 0v8c-4 2-6-2-10 0"/>',
    users: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c.6-3.4 3-5.2 6-5.2s5.4 1.8 6 5.2"/><path d="M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.6c2 .7 3.2 2.3 3.6 4.9"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.6M12 18.6v2.6M21.2 12h-2.6M5.4 12H2.8M18.5 5.5l-1.8 1.8M7.3 16.7l-1.8 1.8M18.5 18.5l-1.8-1.8M7.3 7.3L5.5 5.5"/>',
    save: '<path d="M5 4.5h11l3 3V19a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19z"/><path d="M8 4.5v5h7v-5M8 20.5v-6h8v6"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    bolt: '<path d="M13 3L5 13.5h6L10 21l8.5-11H12.5z"/>',
    plane: '<path d="M21 12.5l-8-1.5-3.5-7H8l1.5 7L4.5 12 3 9.5H1.5l1 3.5-1 3.5H3l1.5-2.5 5-.5L8 21h1.5l3.5-7z"/>',
    ship: '<path d="M3 15.5l2.5 4.5h13l2.5-4.5zM5 15.5V11h14v4.5M8 11V7.5h8V11M12 4v3.5"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
    book: '<path d="M4 5.5c2.7-1 5.3-1 8 .7 2.7-1.7 5.3-1.7 8-.7V19c-2.7-1-5.3-1-8 .7-2.7-1.7-5.3-1.7-8-.7z"/><path d="M12 6.2v13.5"/>',
    map: '<path d="M3.5 6.5l5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2z"/><path d="M9 4.5v13M15 6.5v13"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    tent: '<path d="M3 20L12 4l9 16zM12 4v16M8.5 20l3.5-6 3.5 6"/>',
    inbox: '<path d="M3.5 13.5l2.5-8h12l2.5 8V19a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19z"/><path d="M3.5 13.5H9a3 3 0 0 0 6 0h5.5"/>',
    chevron: '<path d="M9 6l6 6-6 6"/>',
    minus: '<path d="M5 12h14"/>', plus: '<path d="M12 5v14M5 12h14"/>',
    hourglass: '<path d="M6.5 3.5h11M6.5 20.5h11M8 3.5c0 4 8 4.5 8 8.5s-8 4.5-8 8.5M16 3.5c0 4-8 4.5-8 8.5s8 4.5 8 8.5"/>',
    pin: '<path d="M12 21s-6.5-6.3-6.5-11a6.5 6.5 0 0 1 13 0c0 4.7-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  },
  svg(name, size = 18, cls = '') {
    return `<svg class="ico ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${this.P[name] || ''}</svg>`;
  },
  drawAnchor(ctx, x, y, r, color) {
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r);
    ctx.moveTo(x - r * 0.6, y - r * 0.3); ctx.lineTo(x + r * 0.6, y - r * 0.3);
    ctx.moveTo(x - r, y + r * 0.2); ctx.quadraticCurveTo(x - r * 0.8, y + r, x, y + r); ctx.quadraticCurveTo(x + r * 0.8, y + r, x + r, y + r * 0.2);
    ctx.stroke(); ctx.restore();
  },
};
