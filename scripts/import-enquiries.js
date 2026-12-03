#!/usr/bin/env node
// Copies enquiries out of an old site-data.json into the configured storage.
// Safe to run more than once: enquiries already present are skipped.
//   npm run import:enquiries -- path/to/old-site-data.json
const path = require("node:path");
const { readFileSync } = require("node:fs");
require("../lib/load-env").loadEnvFile(path.join(__dirname, "..", ".env"));
const store = require("../lib/store");
const { closeDatabase, isConfigured } = require("../lib/database");

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("Give the path to the old site-data.json file.");
  const { submissions = [] } = JSON.parse(readFileSync(file, "utf8"));
  let added = 0;
  for (const submission of submissions) {
    if (await store.insert("submissions", submission)) added += 1;
  }
  console.log(`${added} of ${submissions.length} enquiries imported into ${isConfigured() ? "the database" : "data/private-data.json"}.`);
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(closeDatabase);
