'use strict';

// A ceiling is a display box, never a request for more pixels. Keep the
// geometry dictionary separate from the labels cleared for this build.
const BOXES = Object.freeze(Object.fromEntries([
  [3840, 2160], [2560, 1440], [1920, 1080], [1280, 720],
  [854, 480], [640, 360], [426, 240], [256, 144],
].map(([width, height]) => [String(height), Object.freeze([width, height])])));
// Keep 240p out of the input contract too. The measured portrait path
// failed to carry the corrective sample aspect ratio through Matroska.
const RESOLUTIONS = Object.freeze(['source', ...Object.keys(BOXES).reverse().filter(label => label !== '240')]);
const SIZE_MENU = Object.freeze({ version: 1, choices: RESOLUTIONS });

module.exports = { RESOLUTIONS, BOXES, SIZE_MENU };
