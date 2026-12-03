const { createHash, randomBytes, scryptSync, timingSafeEqual } = require("node:crypto");
const store = require("./store");

function hashPassword(password) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${scryptSync(password, salt, 64).toString("hex")}`;
}

function matchesHash(password, stored) {
  const [salt, hash] = stored.split(":").map((part) => Buffer.from(part, "hex"));
  return timingSafeEqual(scryptSync(password, salt, hash.length), hash);
}

const digest = (value) => createHash("sha256").update(value).digest();

// A password saved in the admin portal wins; until then ADMIN_PASSWORD is used.
// There is deliberately no built-in default.
async function checkPassword(password) {
  const candidate = String(password || "");
  const stored = await store.getPasswordHash();
  if (stored) return matchesHash(candidate, stored);
  const initial = process.env.ADMIN_PASSWORD;
  if (!initial) {
    throw Object.assign(new Error("Admin login is not set up. Set ADMIN_PASSWORD on the server."), { statusCode: 503 });
  }
  return timingSafeEqual(digest(candidate), digest(initial));
}

async function createSession() {
  const token = randomBytes(32).toString("hex");
  await store.addSession(token);
  return token;
}

async function isAuthorized(request) {
  const header = request.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  return token ? store.hasSession(token) : false;
}

module.exports = { checkPassword, createSession, hashPassword, isAuthorized };
