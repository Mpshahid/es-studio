// App-style icons: white line glyph on a glossy coloured tile.
const G = {
  scout: 'M4 16l5-5 4 3 7-8M15 6h5v5', topicGate: 'M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0c-.7.6-1 1.200-1 2H9c0-.8-.3-1.400-1-2z',
  research: 'M4 5c3-1 6-.5 8 1.500C14 4.500 17 4 20 5v13c-3-1-6-.5-8 1.500-2-2-5-2.500-8-1.500zM12 6.500v13', assets: 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9',
  edit: 'M6 5a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM6 14a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM8 9l12 8M8 15l12-8', review: 'M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM15.500 15.500L20 20M8 10.500l2 2 3.500-3.500',
  videoGate: 'M7 4.500v15l12-7.500z', publish: 'M12 16V4M7 9l5-5 5 5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4', analyse: 'M5 20v-7M12 20V5M19 20v-10', manage: 'M9 5a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zM3 20c0-4 2.500-6 6-6s6 2 6 6M16 5.500a3 3 0 0 1 0 6M18 14.500c2 .8 3 2.700 3 5.500',
  tech: 'M14.500 6.500a4 4 0 0 1 5-3.800L16.800 5.500l.6 2.100 2.100.6 2.700-2.700a4 4 0 0 1-5.500 4.800L8.200 19.200a2 2 0 0 1-3-3L13.700 8.500', youtube: 'M4 7.500A2.500 2.500 0 0 1 6.500 5h11A2.500 2.500 0 0 1 20 7.500v9a2.500 2.500 0 0 1-2.500 2.500h-11A2.500 2.500 0 0 1 4 16.500zM10 9v6l5-3z', instagram: 'M8 4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4zM12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zM16.800 7.200v.1',
key: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 1 0 0-5zM9 14.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 1 0 0-5z', gemini: 'M12 3c.8 5 3.500 8 9 9-5.500 1-8.200 4-9 9-.8-5-3.500-8-9-9 5.500-1 8.200-4 9-9z', openai: 'M12 3l7.800 4.500v9L12 21l-7.800-4.500v-9zM12 8l3.500 2v4L12 16l-3.500-2v-4z', anthropic: 'M5 19l5-14h1.500l5 14M7 14h7.500M17 5l4 14', tour: 'M5 21V4M5 4h13l-3 4 3 4H5',
  tokens: 'M12 4c4.500 0 8 1.300 8 3s-3.500 3-8 3-8-1.300-8-3 3.500-3 8-3zM4 7v5c0 1.700 3.500 3 8 3s8-1.300 8-3V7M4 12v5c0 1.700 3.500 3 8 3s8-1.300 8-3v-5',
  home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z', videos: 'M4 6h11v12H4zM15 10.500l5-3v9l-5-3', cats: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', bell: 'M6 16V11a6 6 0 1 1 12 0v5l1.500 2h-15zM10 21h4',
  micoff: 'M4 4l16 16M9 9v2a3 3 0 0 0 4.500 2.600M15 11V6a3 3 0 0 0-5.700-1.300M5.500 11a6.500 6.500 0 0 0 10.300 5.300M18.500 11a6.500 6.500 0 0 1-.8 3.100M12 17.500V21M8.500 21h7', speaker: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a7.500 7.500 0 0 1 0 11', speakeroff: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5',
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21M8.500 21h7', send: 'M12 19V5M6 11l6-6 6 6',
  check: 'M5 12.500l4.500 4.500L19 7', close: 'M6 6l12 12M18 6L6 18', back: 'M9 7L4 12l5 5M4 12h10a5 5 0 0 1 5 5v1', info: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 11v5M12 8v.1', play: 'M8 5v14l11-7z', pause: 'M8 5v14M16 5v14', plus: 'M12 5v14M5 12h14',
  Technology: 'M7 7h10v10H7zM10 7V4M14 7V4M10 20v-3M14 20v-3M7 10H4M7 14H4M20 10h-3M20 14h-3', History: 'M4 9l8-5 8 5zM6 10v7M10 10v7M14 10v7M18 10v7M4 20h16', Science: 'M10 4v6l-5 8a1.300 1.300 0 0 0 1 2h12a1.300 1.300 0 0 0 1-2l-5-8V4M8.500 4h7M8 15h8',
  'How things work': 'M12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zM12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.200 2.200M16.200 16.200l2.200 2.200M5.600 18.400l2.200-2.200M16.200 7.800l2.200-2.200',
};
export const COLORS = { scout: ['#FFA94D', '#F26B1D'], research: ['#FF7EB0', '#DB2C74'], assets: ['#5FD6D0', '#0E8F9B'], edit: ['#5AA9FF', '#0B62E6'], review: ['#B28CFF', '#6B3FD9'], publish: ['#FF8278', '#DC2F37'], analyse: ['#5FDC86', '#138A45'], manage: ['#8E9BB3', '#46536E'], tech: ['#7FE3F5', '#1583A8'], anthropic: ['#F0A27E', '#B8552F'], gemini: ['#8FB8FF', '#3B66D9'], openai: ['#8FE0C4', '#1B7F62'], youtube: ['#FF7A74', '#D42B35'], instagram: ['#FF7EB0', '#B8357A'], topicGate: ['#FFDD55', '#FFB800'], videoGate: ['#FFDD55', '#FFB800'],
  Technology: ['#5AA9FF', '#0B62E6'], History: ['#E2A878', '#A25A27'], Science: ['#5FDC86', '#138A45'], 'How things work': ['#8E9BB3', '#46536E'] };
const SPARE = [['#B28CFF', '#6B3FD9'], ['#FF7EB0', '#DB2C74'], ['#5FD6D0', '#0E8F9B'], ['#FFA94D', '#F26B1D']];
const known = (o, k) => Object.hasOwn(o, k);
export const glyph = k => `<svg class="gl" viewBox="0 0 24 24" aria-hidden="true"><path d="${G[k]}"/></svg>`;
export const path = k => G[k];
export function tile(k, cls = '') {
  const n = [...k].reduce((a, c) => a + c.codePointAt(0), 0), [a, b] = known(COLORS, k) ? COLORS[k] : SPARE[n % SPARE.length];
  const letter = [...k][0].toUpperCase().replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  return `<span class="tile ${cls}" style="--a:${a};--b:${b}" aria-hidden="true">${known(G, k) ? glyph(k) : `<b>${letter}</b>`}</span>`;
}
