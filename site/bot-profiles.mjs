const STYLES = ['tactique', 'agressif', 'positionnel', 'défensif', 'imprévisible'];
const NAMES = ['Aster','Bastion','Cavalier','Dynamo','Eclipse','Falcon','Gambit','Helios','Iris','Jade','Kairo','Lynx','Mistral','Nova','Orion','Phoenix','Quartz','Rook','Sphinx','Titan'];
export const BOT_PROFILES = Object.freeze(Array.from({ length: 1000 }, (_, i) => {
  const style = STYLES[i % STYLES.length];
  const elo = 700 + Math.round((i / 999) * 2100);
  const variation = (i * 37) % 7;
  return Object.freeze({ id: i + 1, name: `${NAMES[i % NAMES.length]} ${String(i + 1).padStart(3, '0')}`, elo, style, skill: Math.max(0, Math.min(20, Math.round((elo - 700) / 105))), depth: 5 + Math.floor(elo / 420) + variation % 3, variety: style === 'imprévisible' ? 4 : style === 'tactique' ? 2 : 3, contempt: style === 'agressif' ? 20 : style === 'défensif' ? -10 : 0 });
}));
