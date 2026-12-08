#!/usr/bin/env node
// npm run add-user -- <name>       (asks for a password; run again to change it)
// npm run remove-user -- <name>
// npm run list-users
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { hashPassword, readUsers, usersFile, writeUsers } from "./auth.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const file = usersFile(root);
const [cmd, rawName] = process.argv.slice(2);
const name = (rawName || "").trim().toLowerCase();

function ask(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); };
    rl.question(question, (a) => { rl.close(); process.stdout.write("\n"); resolve(a); });
  });
}

const users = readUsers(file);
if (cmd === "list") {
  console.log(users.length ? users.map((u) => `- ${u.name}`).join("\n") : "No users yet.");
} else if (cmd === "remove") {
  if (!name) { console.error("Usage: npm run remove-user -- <name>"); process.exit(1); }
  writeUsers(file, users.filter((u) => u.name !== name));
  console.log(`Removed ${name} (their sessions end now).`);
} else if (cmd === "add") {
  if (!/^[a-z0-9._-]{2,40}$/.test(name)) { console.error("Usage: npm run add-user -- <name>   (letters, numbers, . _ -)"); process.exit(1); }
  const pw = process.env.NEW_PASSWORD ?? await ask(`Password for ${name} (12+ characters): `);
  if (pw.length < 12) { console.error("Use at least 12 characters."); process.exit(1); }
  if (!process.env.NEW_PASSWORD && (await ask("Again: ")) !== pw) { console.error("Passwords don't match."); process.exit(1); }
  const rest = users.filter((u) => u.name !== name);
  writeUsers(file, [...rest, { name, hash: hashPassword(pw), added: new Date().toISOString() }]);
  console.log(`${rest.length === users.length ? "Added" : "Updated"} ${name}.`);
} else {
  console.error("Commands: add <name> | remove <name> | list");
  process.exit(1);
}
