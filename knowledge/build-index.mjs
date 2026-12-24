#!/usr/bin/env node
/**
 * Builds knowledge/knowledge-index.json from data.js, data/platform-data.js,
 * knowledge/references.json, and knowledge/observations-archive.json
 * without ever modifying the source scientific files.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(process.cwd());

function normalizeAr(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // strip Arabic diacritics
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const dataSrc = fs.readFileSync(path.join(root, 'data.js'), 'utf8');
const platSrc = fs.readFileSync(path.join(root, 'data/platform-data.js'), 'utf8');

const dataExports = vm.runInNewContext(
  `${dataSrc}\n;({ MONTHS_AR, SPECIES_GROUPS, DIET_ICONS, HABITATS_DATA, GUIDE_META, GUIDE_BIRDS })`
);
const platExports = vm.runInNewContext(
  `${platSrc}\n;({ RAFEF_PLATFORM, RAFEF_COMPARISONS, RAFEF_PUBLICATIONS, RAFEF_ARTICLE_TRACKS, RAFEF_HABITATS_EXTENDED, RAFEF_VERIFIED_SITES })`
);

const references = JSON.parse(fs.readFileSync(path.join(root, 'knowledge/references.json'), 'utf8'));
const obsArchive = JSON.parse(fs.readFileSync(path.join(root, 'knowledge/observations-archive.json'), 'utf8'));

const indexedSpecies = dataExports.GUIDE_BIRDS.map((b) => ({
  ...b,
  _search: normalizeAr([
    b.number, b.id, b.nameAr, b.altNames, b.nameEn, b.scientific,
    b.family, b.residency, b.iucnLabel, b.iucnCode, b.diet, b.description, b.funFact
  ].join(' '))
}));

const index = {
  generatedAt: new Date().toISOString(),
  platform: platExports.RAFEF_PLATFORM,
  meta: dataExports.GUIDE_META,
  monthsAr: dataExports.MONTHS_AR,
  groups: dataExports.SPECIES_GROUPS,
  species: indexedSpecies,
  comparisons: platExports.RAFEF_COMPARISONS,
  publications: platExports.RAFEF_PUBLICATIONS,
  articleTracks: platExports.RAFEF_ARTICLE_TRACKS,
  habitats: platExports.RAFEF_HABITATS_EXTENDED,
  verifiedSites: platExports.RAFEF_VERIFIED_SITES,
  references: references.sources,
  observationsArchive: obsArchive
};

const outPath = path.join(root, 'knowledge/knowledge-index.json');
fs.writeFileSync(outPath, JSON.stringify(index, null, 2), 'utf8');

// Also copy a read-only bundle into rafef-ai-backend/data/ so Cloud Run is self-contained
const backendDataDir = path.join(root, 'rafef-ai-backend/data');
fs.mkdirSync(backendDataDir, { recursive: true });
fs.writeFileSync(path.join(backendDataDir, 'knowledge-index.json'), JSON.stringify(index), 'utf8');

console.log(`Built knowledge-index.json: ${indexedSpecies.length} species, ${index.comparisons.length} comparisons, ${index.habitats.length} habitats, ${index.references.length} references.`);
