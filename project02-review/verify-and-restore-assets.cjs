#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const root = __dirname;
const manifest = JSON.parse(fs.readFileSync(path.join(root, "RELEASE_MANIFEST.json"), "utf8"));
const sha = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const resolveWithin = (base, relative) => {
  if (typeof relative !== "string" || !relative || path.isAbsolute(relative) || relative.includes("\\") || relative.split("/").some(p => !p || p === "." || p === "..")) {
    throw new Error("Unsafe manifest path: " + relative);
  }
  const resolved = path.resolve(base, relative);
  if (!resolved.startsWith(path.resolve(base) + path.sep)) throw new Error("Path outside root");
  return resolved;
};

const records = new Map();
for (const entry of manifest.files) {
  if (records.has(entry.file)) throw new Error("Duplicate manifest entry: " + entry.file);
  const file = resolveWithin(root, entry.file);
  if (!fs.statSync(file).isFile() || fs.statSync(file).size !== entry.bytes || sha(file) !== entry.sha256) {
    throw new Error("Release integrity failure: " + entry.file);
  }
  records.set(entry.file, entry);
}

const prefix = "origin/cms012-flutter/assets/";
const sourceRoot = path.join(root, "flutter-source");
const assets = [...records.values()].filter(e => e.file.startsWith(prefix + "assets/"))
  .map(e => ({ ...e, relative: e.file.slice(prefix.length) }));
const pubspec = fs.readFileSync(path.join(sourceRoot, "pubspec.yaml"), "utf8");
const references = [...pubspec.matchAll(/^\s*(?:-\s+asset:\s*|-\s+)(assets\/[^\r\n#]+?)\s*$/gm)].map(m => m[1]);
if (!references.length || !assets.length) throw new Error("Missing asset inventory");
for (const ref of references) {
  if (!assets.some(a => ref.endsWith("/") ? a.relative.startsWith(ref) : a.relative === ref)) {
    throw new Error("Required source asset missing from verified release: " + ref);
  }
}
const restore = process.argv.includes("--restore");
if (process.argv.slice(2).some(a => a !== "--restore")) throw new Error("Usage: node verify-and-restore-assets.cjs [--restore]");
let copied = 0;
let present = 0;
for (const asset of assets) {
  const target = resolveWithin(sourceRoot, asset.relative);
  if (fs.existsSync(target)) {
    if (!fs.statSync(target).isFile() || sha(target) !== asset.sha256) {
      throw new Error("Existing source asset differs; refusing overwrite: " + asset.relative);
    }
    present++;
    continue;
  }
  if (restore) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(resolveWithin(root, asset.file), target, fs.constants.COPYFILE_EXCL);
    if (sha(target) !== asset.sha256) throw new Error("Restored asset integrity failure: " + asset.relative);
    copied++;
  }
}
console.log(JSON.stringify({
  release: manifest.release,
  manifestFilesVerified: records.size,
  pubspecAssetReferencesVerified: references.length,
  packagedSourceAssets: assets.length,
  existingSourceAssets: present,
  restoredSourceAssets: copied,
  missingSourceAssets: assets.length - present - copied,
  scope: "Local byte integrity and asset reconstruction only; not Flutter build, browser, authentication or provider verification."
}, null, 2));
