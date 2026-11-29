import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, "..");
const require = createRequire(import.meta.url);
const ts = require(path.join(frontendDir, "node_modules", "typescript"));

function loadCoverDesignModule() {
  const sourcePath = path.join(frontendDir, "src", "lib", "cover-design.ts");
  const sourceCode = fs.readFileSync(sourcePath, "utf8");
  const transpiled = ts.transpileModule(sourceCode, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  const mod = { exports: {} };
  const fn = new Function("exports", "require", "module", transpiled.outputText);
  fn(mod.exports, require, mod);
  return mod.exports;
}

test("Canonical cover canvas dimensions match 420x594 leather proportion", () => {
  const mod = loadCoverDesignModule();
  assert.equal(mod.COVER_CANVAS_WIDTH, 420);
  assert.equal(mod.COVER_CANVAS_HEIGHT, 594);
  assert.ok(mod.COVER_SPINE_SAFE_LEFT > 0 && mod.COVER_SPINE_SAFE_LEFT < 60);
});

test("createBlankCoverDesign returns completely empty cover with selected leather color", () => {
  const mod = loadCoverDesignModule();
  for (const color of ["marrom", "verde", "vinho", "preto"]) {
    const blank = mod.createBlankCoverDesign(color);
    assert.equal(blank.version, 1);
    assert.equal(blank.backgroundColorId, color);
    assert.deepEqual(blank.elements, []);
  }
  assert.equal(mod.createBlankCoverDesign("unknown-color").backgroundColorId, "marrom");
});

test("normalizeCoverDesign handles null/legacy covers, strips disallowed data URIs, and clamps fields", () => {
  const mod = loadCoverDesignModule();
  const fromNull = mod.normalizeCoverDesign(null, "verde");
  assert.equal(fromNull.backgroundColorId, "verde");
  assert.deepEqual(fromNull.elements, []);

  const messy = mod.normalizeCoverDesign(
    {
      version: 1,
      backgroundColorId: "vinho",
      elements: [
        {
          id: "bad-data",
          kind: "image",
          objectKey: "",
          url: "data:image/png;base64,AAAA",
          x: 10,
          y: 10,
          width: 100,
          height: 100,
          rotation: 0,
          zIndex: 1,
        },
        {
          id: "good-txt",
          kind: "text",
          text: "Autumn Letters",
          x: 80,
          y: 220,
          width: 260,
          height: 70,
          rotation: 720,
          zIndex: 9,
          fontFamilyId: "cormorant",
          fontSize: 300,
          color: "#ead0a1",
          align: "center",
          fontWeight: 700,
        },
        {
          id: "good-img",
          kind: "image",
          objectKey: "curated:archive-chamomile-meadow",
          url: "/images/nova-ui/chamomile-meadow-bg.jpg",
          x: 90,
          y: 120,
          width: 180,
          height: 140,
          rotation: -6,
          zIndex: 2,
          style: "polaroid",
          filter: "sepia",
          caption: "Chamomile",
        },
      ],
    },
    "marrom"
  );

  assert.equal(messy.backgroundColorId, "vinho");
  assert.equal(messy.elements.length, 2, "Should strip disallowed Base64 element");
  assert.equal(messy.elements[0].id, "good-img");
  assert.equal(messy.elements[0].zIndex, 1);
  assert.equal(messy.elements[1].id, "good-txt");
  assert.equal(messy.elements[1].zIndex, 2);
  assert.equal(messy.elements[1].rotation, 360);
  assert.equal(messy.elements[1].fontSize, 120);
});

test("validateCoverDesign rejects Base64 and blob URLs while allowing MinIO and curated static images", () => {
  const mod = loadCoverDesignModule();

  const withDataUri = {
    version: 1,
    backgroundColorId: "marrom",
    elements: [
      {
        id: "1",
        kind: "image",
        objectKey: "",
        url: "data:image/jpeg;base64,/9j/4AAQ",
        x: 50,
        y: 50,
        width: 120,
        height: 120,
        rotation: 0,
        zIndex: 1,
      },
    ],
  };
  assert.equal(mod.validateCoverDesign(withDataUri).valid, false);

  const withBlob = {
    version: 1,
    backgroundColorId: "marrom",
    elements: [
      {
        id: "2",
        kind: "image",
        objectKey: "pending",
        url: "blob:http://localhost:3000/1234",
        x: 50,
        y: 50,
        width: 120,
        height: 120,
        rotation: 0,
        zIndex: 1,
      },
    ],
  };
  assert.equal(mod.validateCoverDesign(withBlob).valid, false);

  const validCover = {
    version: 1,
    backgroundColorId: "preto",
    elements: [
      {
        id: "3",
        kind: "image",
        objectKey: "journal/5/nb-1/abc.jpg",
        url: "/api/journal/media/5/nb-1/abc.jpg",
        x: 60,
        y: 90,
        width: 180,
        height: 160,
        rotation: -4,
        zIndex: 1,
        style: "polaroid",
        filter: "warm",
      },
      {
        id: "4",
        kind: "text",
        text: "Volume I",
        x: 84,
        y: 340,
        width: 240,
        height: 60,
        rotation: 0,
        zIndex: 2,
        fontFamilyId: "cormorant",
        fontSize: 34,
        color: "#ead0a1",
        align: "center",
      },
    ],
  };
  assert.equal(mod.validateCoverDesign(validCover).valid, true);
});
