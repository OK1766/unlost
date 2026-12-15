#!/usr/bin/env node
/**
 * Static site build gate: HTML (parse5), JSON, CNAME, internal links.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import * as parse5 from "parse5";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EXPECTED_CNAME = "recover.beeseenbyai.com";

const errors = [];

function fail(msg) {
  errors.push(msg);
}

function shouldSkipDir(name) {
  return name === ".git" || name === "node_modules" || name === ".github";
}

function walkFiles(dir, predicate, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (shouldSkipDir(ent.name)) continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(p, predicate, out);
    else if (predicate(p, ent.name)) out.push(p);
  }
  return out;
}

function getTextContent(node) {
  if (!node) return "";
  if (node.nodeName === "#text") return node.value ?? "";
  let text = "";
  for (const child of node.childNodes ?? []) {
    text += getTextContent(child);
  }
  return text;
}

function findElements(tree, tagName, out = []) {
  if (tree.nodeName === tagName) out.push(tree);
  for (const child of tree.childNodes ?? []) {
    if (child.nodeName) findElements(child, tagName, out);
  }
  return out;
}

function getAttr(el, name) {
  const a = (el.attrs ?? []).find((x) => x.name === name);
  return a?.value ?? "";
}

function isInternalHref(href) {
  if (!href || href.startsWith("#")) return false;
  if (/^(mailto:|tel:|javascript:)/i.test(href)) return false;
  if (/^https?:\/\//i.test(href)) {
    try {
      return new URL(href).hostname === EXPECTED_CNAME;
    } catch {
      return false;
    }
  }
  return true;
}

function resolveInternalTarget(href, fromFile) {
  let pathname;
  if (/^https?:\/\//i.test(href)) {
    pathname = new URL(href).pathname;
  } else {
    pathname = href.split("#")[0].split("?")[0];
  }
  if (!pathname) return null;
  if (pathname === "/") {
    return path.join(REPO_ROOT, "index.html");
  }
  if (pathname.startsWith("/")) {
    return path.join(REPO_ROOT, pathname.slice(1));
  }
  return path.resolve(path.dirname(fromFile), pathname);
}

function staticFileExists(targetPath) {
  if (fs.existsSync(targetPath) && fs.statSync(targetPath).isFile()) return true;
  if (fs.existsSync(targetPath + ".html")) return true;
  const asDir = path.join(targetPath, "index.html");
  if (fs.existsSync(asDir)) return true;
  return false;
}

function checkCname() {
  const cnamePath = path.join(REPO_ROOT, "CNAME");
  if (!fs.existsSync(cnamePath)) {
    fail("CNAME: file missing");
    return;
  }
  const content = fs.readFileSync(cnamePath, "utf8").trim();
  if (content !== EXPECTED_CNAME) {
    fail(`CNAME: expected "${EXPECTED_CNAME}", got "${content}"`);
  }
}

function checkHtmlFile(filePath) {
  const rel = path.relative(REPO_ROOT, filePath);
  const raw = fs.readFileSync(filePath, "utf8");
  let document;
  try {
    document = parse5.parse(raw, { sourceCodeLocationInfo: true });
  } catch (e) {
    fail(`HTML parse error in ${rel}: ${e.message}`);
    return;
  }

  const titles = findElements(document, "title");
  const titleText = titles.map(getTextContent).join("").trim();
  if (!titleText) {
    fail(`HTML ${rel}: missing or empty <title>`);
  }

  const metas = findElements(document, "meta");
  const desc = metas.find(
    (m) => getAttr(m, "name").toLowerCase() === "description"
  );
  const descContent = desc ? getAttr(desc, "content").trim() : "";
  if (!descContent) {
    fail(`HTML ${rel}: missing or empty meta name="description"`);
  }

  const anchors = findElements(document, "a");
  for (const a of anchors) {
    const href = getAttr(a, "href").trim();
    if (!isInternalHref(href)) continue;
    const target = resolveInternalTarget(href, filePath);
    if (!target || !staticFileExists(target)) {
      fail(`HTML ${rel}: dead internal link href="${href}" -> ${target ? path.relative(REPO_ROOT, target) : "?"}`);
    }
  }

  const scripts = findElements(document, "script");
  for (const script of scripts) {
    const type = getAttr(script, "type").toLowerCase();
    if (type !== "application/ld+json") continue;
    const jsonText = getTextContent(script).trim();
    if (!jsonText) continue;
    try {
      JSON.parse(jsonText);
    } catch (e) {
      fail(`HTML ${rel}: invalid JSON-LD script: ${e.message}`);
    }
  }
}

function checkJsonFile(filePath) {
  const rel = path.relative(REPO_ROOT, filePath);
  const raw = fs.readFileSync(filePath, "utf8");
  try {
    JSON.parse(raw);
  } catch (e) {
    fail(`JSON parse error in ${rel}: ${e.message}`);
  }
}

function main() {
  checkCname();

  const htmlFiles = walkFiles(REPO_ROOT, (_, name) => name.endsWith(".html"));
  for (const f of htmlFiles) checkHtmlFile(f);

  const jsonFiles = walkFiles(
    REPO_ROOT,
    (_, name) => name.endsWith(".json") && !name.includes("package")
  );
  for (const f of jsonFiles) checkJsonFile(f);

  if (errors.length) {
    console.error("Build gate failed:\n");
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log(
    `Build gate passed (${htmlFiles.length} HTML, ${jsonFiles.length} JSON, CNAME OK).`
  );
}

main();