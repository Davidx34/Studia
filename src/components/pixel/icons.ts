// Objetos de cada mision, dibujados en pixeles (mismo formato que los personajes).
import type { Palette, Sprite } from './sprites';

const PALETTE: Palette = { k: '#1b1030', w: '#f4f4ff', y: '#ffcf33', g: '#3ddc84', b: '#4cc3ff', r: '#ff4d5e', m: '#a0622d' };
const icon = (...rows: string[]): Sprite => ({ rows, palette: PALETTE });

export const FLASK = icon('....kkkk....', '.....kk.....', '.....kk.....', '....kwwk....', '....kwwk....', '...kwwwwk...', '...kggggk...', '..kggbgggk..', '..kgggggbk..', '.kggbgggggk.', '.kggggggggk.', '..kkkkkkkk..');
export const GAVEL = icon('...kkkk.....', '..kmmmmk....', '..kmmmmk....', '...kkkkk....', '.....kmk....', '......kmk...', '.......kmk..', '........kmk.', '.........kk.', '............', 'kkkkkk......', 'kkkkkk......');
export const SIREN = icon('......y.....', '.y....y...y.', '..y.....y...', '....kkkk....', '...krrrrk...', '..krwrrrrk..', '..krwrrrrk..', '..krrrrrrk..', '.kkkkkkkkkk.', '.kbbbbbbbbk.', '.kkkkkkkkkk.');
export const CHEST = icon('..kkkkkkkk..', '.kmmmmmmmmk.', 'kmmmmmmmmmmk', 'kyyyyyyyyyyk', 'kkkkkyykkkkk', 'kmmmkyykmmmk', 'kmmmmkkmmmmk', 'kmmmmmmmmmmk', 'kyyyyyyyyyyk', 'kkkkkkkkkkkk');
export const HOURGLASS = icon('kkkkkkkkkkkk', '.kwwwwwwwwk.', '..kyyyyyyk..', '...kyyyyk...', '....kyyk....', '.....kk.....', '....kwyk....', '...kwwywk...', '..kwyyyywk..', '.kyyyyyyyyk.', 'kkkkkkkkkkkk');
export const LOCK = icon('....kkkk....', '...k....k...', '..k......k..', '..k......k..', '.kkkkkkkkkk.', '.kyyyyyyyyk.', '.kyyykkyyyk.', '.kyyykkyyyk.', '.kyyyykyyyk.', '.kyyyyyyyyk.', '.kkkkkkkkkk.');
export const CARDS = icon('..kkkkkk....', '..kwwwwk....', '..kwwrwkkk..', '..kwrrrkwk..', '..kwwrwkwk..', '..kwwwwkwk..', '..kkkkkkwk..', '....kwwwwk..', '....kkkkkk..');
export const LINK = icon('............', '.kkkk.......', 'kbbbbk......', 'kb..bkkk....', 'kbbbbk..k...', '.kkkk....k..', '.......kkkk.', '......kggggk', '......kg..gk', '......kggggk', '.......kkkk.');
export const SCROLL = icon('.kkkkkkkkk..', 'kwwwwwwwwwk.', 'kkkwwwwwwwk.', '..kwkkkkwwk.', '..kwwwwwwwk.', '..kwkkkkkwk.', '..kwwwwwwwk.', '..kwkkkwwwk.', '..kwwwwwwkkk', '...kwwwwwwwk', '....kkkkkkk.');
export const BLOCK = icon('kkkkkkkkkkkk', 'kyyyyyyyyyyk', 'kyyykkkkyyyk', 'kyykkyykkyyk', 'kyyyyyykkyyk', 'kyyyyykkyyyk', 'kyyyykkyyyyk', 'kyyyyyyyyyyk', 'kyyyykkyyyyk', 'kyyyyyyyyyyk', 'kkkkkkkkkkkk');
