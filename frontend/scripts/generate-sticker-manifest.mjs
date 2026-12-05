import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendRoot = path.resolve(__dirname, "..");
const outPath = path.join(frontendRoot, "src", "lib", "stikers-bl-manifest.json");

const EPHEMERA_DISPLAY_NAMES = {
  beijo: "Crimson Kiss",
  "carimbo-flor": "Rose Wax Seal",
  carimbo: "Heart Wax Seal",
  coracao: "Crayon Heart",
  flor: "Dried Rose",
  "papel-datas": "Air Mail Slip",
  pin: "Ruby Pushpin",
  seta: "Stitched Arrow",
  "x-bandaid": "Heart Bandage",
};

const STICKER_CATEGORIES = [
  { id: "ephemera", label: "Ephemera" },
  { id: "alphabet", label: "Alphabet" },
];

function resolveStickerDir() {
  const candidates = [
    path.resolve(frontendRoot, "..", "StikersBL"),
    path.resolve("/app/StikersBL"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
      return dir;
    }
  }
  return null;
}

function readPngMetadata(filePath) {
  const fd = fs.openSync(filePath, "r");
  try {
    const header = Buffer.alloc(29);
    const bytesRead = fs.readSync(fd, header, 0, 29, 0);
    if (bytesRead < 26) return null;
    if (
      header[0] !== 0x89 ||
      header[1] !== 0x50 ||
      header[2] !== 0x4e ||
      header[3] !== 0x47 ||
      header[4] !== 0x0d ||
      header[5] !== 0x0a ||
      header[6] !== 0x1a ||
      header[7] !== 0x0a
    ) {
      return null;
    }
    const width = header.readUInt32BE(16);
    const height = header.readUInt32BE(20);
    const colorType = header[25];
    if (!width || !height) return null;
    return { width, height, hasAlpha: colorType === 6 || colorType === 4 };
  } finally {
    fs.closeSync(fd);
  }
}

function slugifyBase(baseName) {
  return baseName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

function classifySticker(filename, width, height) {
  const baseName = path.parse(filename).name.trim();
  if (/^[a-zA-Z]$/.test(baseName)) {
    const upper = baseName.toUpperCase();
    const lower = baseName.toLowerCase();
    return {
      id: `bl-sticker-letter-${lower}`,
      name: `Letter ${upper}`,
      category: "alphabet",
      sortGroup: 1,
      sortKey: upper,
      defaultWidth: 96,
      defaultHeight: 96,
    };
  }

  const slug = slugifyBase(baseName) || "sticker";
  const name =
    EPHEMERA_DISPLAY_NAMES[slug] ||
    baseName
      .replace(/[-_]+/g, " ")
      .replace(/\b\w/g, (ch) => ch.toUpperCase());

  const aspect = height > 0 ? width / height : 1;
  const defaultWidth = aspect > 1.25 ? 168 : 112;
  const defaultHeight = Math.max(48, Math.round(defaultWidth / aspect));

  return {
    id: `bl-sticker-${slug}`,
    name,
    category: "ephemera",
    sortGroup: 0,
    sortKey: name.toLowerCase(),
    defaultWidth,
    defaultHeight,
  };
}

const stickerDir = resolveStickerDir();
if (!stickerDir) {
  if (fs.existsSync(outPath)) {
    console.log("[stickers] StikersBL directory not found; keeping existing manifest.");
    process.exit(0);
  }
  console.error("[stickers] StikersBL directory not found and no manifest exists.");
  process.exit(1);
}

const entries = fs.readdirSync(stickerDir, { withFileTypes: true });
const rawItems = [];

for (const entry of entries) {
  if (!entry.isFile()) continue;
  if (path.extname(entry.name).toLowerCase() !== ".png") continue;
  const fullPath = path.resolve(stickerDir, entry.name);
  const meta = readPngMetadata(fullPath);
  if (!meta) continue;
  const info = classifySticker(entry.name, meta.width, meta.height);
  rawItems.push({
    ...info,
    filename: entry.name,
    width: meta.width,
    height: meta.height,
    hasAlpha: meta.hasAlpha,
  });
}

rawItems.sort((a, b) => {
  if (a.sortGroup !== b.sortGroup) return a.sortGroup - b.sortGroup;
  return a.sortKey.localeCompare(b.sortKey);
});

const seenIds = new Set();
const stickers = rawItems.map((item) => {
  let id = item.id;
  let suffix = 2;
  while (seenIds.has(id)) {
    id = `${item.id}-${suffix}`;
    suffix += 1;
  }
  seenIds.add(id);
  return {
    id,
    name: item.name,
    category: item.category,
    filename: item.filename,
    width: item.width,
    height: item.height,
    defaultWidth: item.defaultWidth,
    defaultHeight: item.defaultHeight,
    url: `/api/stickers/${id}`,
  };
});

const manifest = {
  sourceDirectory: "StikersBL",
  categories: STICKER_CATEGORIES,
  stickers,
};

fs.writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
console.log(`[stickers] Generated manifest with ${stickers.length} assets from ${stickerDir}`);
