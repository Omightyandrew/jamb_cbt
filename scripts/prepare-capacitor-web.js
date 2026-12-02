"use strict";

const fs = require("fs");
const path = require("path");

const ROOT_DIR = path.resolve(__dirname, "..");
const OUTPUT_DIR = path.join(ROOT_DIR, "www");

/**
 * Directories in the repository root that must never be bundled into the APK.
 */
const EXCLUDED_ROOT_DIRS = new Set([
  ".git",
  ".github",
  "android",
  "functions",
  "nabteb_gen",
  "node_modules",
  "scratch",
  "scripts",
  "sql",
  "supabase",
  "www"
]);

/**
 * Specific root files that are development, verification, or hosting-only artifacts.
 */
const EXCLUDED_ROOT_FILES = new Set([
  ".gitignore",
  "CNAME",
  "capacitor.config.json",
  "capacitor.config.ts",
  "desktop-cbt-check.png",
  "ExamPilot Logo System.pdf",
  "google-services.json",
  "google7aa8294537e65b18.html",
  "package-lock.json",
  "package.json",
  "tatus --porcelain=v1"
]);

/**
 * Patterns for non-runtime files (tests, SQL migrations, build/validation scripts,
 * question-generation JSON batches, secrets, and docs).
 */
const EXCLUDED_FILE_PATTERNS = [
  /\.sql$/i,
  /\.md$/i,
  /\.txt$/i,
  /\.py$/i,
  /\.ts$/i,
  /\.test\.js$/i,
  /\.spec\.js$/i,
  /\.jks$/i,
  /\.keystore$/i,
  /\.pem$/i,
  /\.key$/i,
  /^\.env(\.|$)/i,
  /.*firebase-adminsdk.*\.json$/i,
  /^build_.*\.js$/i,
  /^validate[_-].*\.js$/i,
  /^tmp_.*\.js$/i,
  /_batch_\d+\.json$/i,
  /_allocation\.json$/i,
  /_hierarchy\.json$/i,
  /_question_generation_batches\.json$/i,
  /^waec_.*\.json$/i
];

function isExcludedFile(name, isRootLevel) {
  if (isRootLevel && EXCLUDED_ROOT_FILES.has(name)) {
    return true;
  }
  return EXCLUDED_FILE_PATTERNS.some((pattern) => pattern.test(name));
}

function copyDirRecursive(srcDir, destDir, isRootLevel) {
  fs.mkdirSync(destDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  let copiedCount = 0;

  for (const entry of entries) {
    const name = entry.name;
    const srcPath = path.join(srcDir, name);
    const destPath = path.join(destDir, name);

    if (entry.isDirectory()) {
      if (isRootLevel && EXCLUDED_ROOT_DIRS.has(name)) {
        continue;
      }
      copiedCount += copyDirRecursive(srcPath, destPath, false);
      continue;
    }

    if (entry.isFile()) {
      if (isExcludedFile(name, isRootLevel)) {
        continue;
      }
      fs.copyFileSync(srcPath, destPath);
      copiedCount++;
    }
  }

  return copiedCount;
}

function writeCapacitorEntryIndex() {
  const entryHtml = [
    "<!DOCTYPE html>",
    '<html lang="en">',
    "<head>",
    '  <meta charset="UTF-8">',
    '  <meta http-equiv="refresh" content="0;url=student.html">',
    "  <title>ExamPilot</title>",
    "  <script>",
    '    window.location.replace("student.html");',
    "  </script>",
    "</head>",
    "<body></body>",
    "</html>",
    ""
  ].join("\n");

  fs.writeFileSync(path.join(OUTPUT_DIR, "index.html"), entryHtml, "utf8");
}

function main() {
  fs.rmSync(OUTPUT_DIR, { recursive: true, force: true });
  const totalFiles = copyDirRecursive(ROOT_DIR, OUTPUT_DIR, true);
  writeCapacitorEntryIndex();
  console.log(`Prepared Capacitor web directory at ${OUTPUT_DIR} (${totalFiles} files copied; index.html redirects to student.html).`);
}

main();
