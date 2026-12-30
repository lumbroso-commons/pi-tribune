/**
 * Documentation-site integrity and drift-prevention tests (`ADR-0003` Part 2).
 *
 * Keeps the static GitHub Pages site under `site/` honest against `src/`:
 * - Every `/tribune` subcommand and `tribune_exception` is documented in `site/commands.html`.
 * - Every `.pi/tribune.json` key, env var, and built-in Witness Probe is documented in `site/configuration.html`.
 * - Strike №150 ("The product is quiet; the record is proud"): user-facing pages
 *   carry zero internal agent monikers or hive jargon, while `site/architecture.html`
 *   credits contributors proudly.
 * - Every local `href`/`src` reference in `site/*.html` resolves to a real file.
 * - `package.json`'s `"files"` whitelist never pulls `site/` or `.github/` into the npm tarball.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { TRIBUNE_EXCEPTION_TOOL_NAME } from "../src/exceptions/exception-tool.ts";
import { TRIBUNE_DOCKET_TOOL_NAME } from "../src/magistrate/docket-tool.ts";
import { registerBuiltinWitnessProbes } from "../src/witnesses/probes.ts";
import { clearWitnessProbes, listWitnessProbeNames } from "../src/witnesses/registry.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const SITE_DIR = path.join(REPO_ROOT, "site");

const USER_FACING_PAGES = [
  "index.html",
  "how-it-works.html",
  "configuration.html",
  "commands.html",
  "troubleshooting.html",
];

const ALL_PAGES = [...USER_FACING_PAGES, "architecture.html"];

function readSiteFile(relPath: string): string {
  return fs.readFileSync(path.join(SITE_DIR, relPath), "utf8");
}

describe("Documentation site (site/)", () => {
  it("documents every /tribune subcommand and worker tool in commands.html", () => {
    const html = readSiteFile("commands.html");
    const expectedCommands = [
      "/tribune status",
      "/tribune review",
      "--batch",
      "--collect",
      "/tribune ratify",
      "/tribune export",
      "/tribune exceptions",
      "/tribune docket",
      "/tribune stipulate",
      "/tribune version",
      TRIBUNE_EXCEPTION_TOOL_NAME,
      TRIBUNE_DOCKET_TOOL_NAME,
    ];
    for (const token of expectedCommands) {
      expect(html, `site/commands.html should document "${token}"`).toContain(token);
    }
  });

  it("documents every config key, env var, and built-in Witness Probe in configuration.html", () => {
    clearWitnessProbes();
    registerBuiltinWitnessProbes();
    const builtinProbes = listWitnessProbeNames();

    const html = readSiteFile("configuration.html");
    const expectedTokens = [
      "magistrateModel",
      "appellateModel",
      "permissionMode",
      "claudeEditImpliesWrite",
      "allowHarnessSettingRead",
      "allowSameFamilyMagistrate",
      "rollingDocketWindow",
      "bearings",
      "allowMagistrateBearingsToggle",
      "probes",
      "projectDocs",
      "justfileRecipes",
      "stipulationDiff",
      "stipulations",
      "groundingMode",
      "place",
      "thresholds",
      "permissions.allow",
      "permissions.ask",
      "permissions.deny",
      "PI_CODING_AGENT_DIR",
      "PI_TRIBUNE_LEDGER_DIR",
      "registerWitnessProbe",
      "user_turn_get",
      "user_turn_search",
      "docket_case_get",
      "docket_case_search",
      "sounding_resolution_get",
      "sounding_resolution_list",
      "session_authored_check",
      "stipulation_diff_get",
      ...builtinProbes,
    ];
    for (const token of expectedTokens) {
      expect(html, `site/configuration.html should document "${token}"`).toContain(token);
    }
    expect(html, "site/configuration.html should document the epistemic-diversity rationale (ADR-0012)").toContain("epistemic-diversity");
    expect(html, "site/configuration.html should document the non-alarmist same-family badge (ADR-0012)").toContain("same family");
  });

  it("enforces Strike №150: user-facing pages stay free of internal crew monikers while architecture.html credits proudly", () => {
    const internalMarkers = [
      /\bGraphite\s*4\b/i,
      /\bWitness\s*5\b/i,
      /\bLumen\s*4\b/i,
      /\bMint\s*5\b/i,
      /\bAssay\s*5\b/i,
      /\bFacet\s*4\b/i,
      /\bRelay\s*6\b/i,
      /\bpneumatic\b/i,
      /\bHSICTA\b/,
    ];

    for (const page of USER_FACING_PAGES) {
      const html = readSiteFile(page);
      for (const pattern of internalMarkers) {
        expect(html, `site/${page} should not match internal marker ${pattern}`).not.toMatch(pattern);
      }
    }

    const archHtml = readSiteFile("architecture.html");
    for (const credit of ["Graphite 4", "Witness 5", "Mint 5", "Assay 5", "Facet 4", "Lumen 4", "Relay 6", "Lumbroso"]) {
      expect(archHtml, `site/architecture.html should credit ${credit}`).toContain(credit);
    }
  });

  it("has zero broken local href/src links across all site HTML pages", () => {
    const attrPattern = /\b(?:href|src)="([^"]+)"/g;
    for (const page of ALL_PAGES) {
      const html = readSiteFile(page);
      for (const match of html.matchAll(attrPattern)) {
        const target = match[1] as string;
        if (
          target.startsWith("http://") ||
          target.startsWith("https://") ||
          target.startsWith("#") ||
          target.startsWith("mailto:")
        ) {
          continue;
        }
        const filePart = target.split("#")[0] as string;
        const resolved = path.join(SITE_DIR, filePart);
        expect(fs.existsSync(resolved), `Broken link "${target}" in site/${page}`).toBe(true);
      }
    }
  });

  it("keeps site/ and .github/ out of package.json's npm files whitelist", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8")) as { files: string[] };
    expect(pkg.files.some((entry) => entry.startsWith("site"))).toBe(false);
    expect(pkg.files.some((entry) => entry.startsWith(".github"))).toBe(false);
  });

  it("retires the scales-of-justice mark and provides download buttons on starter templates", () => {
    for (const page of ALL_PAGES) {
      const html = readSiteFile(page);
      expect(html, `site/${page} should not use the retired scales mark`).not.toContain("Scales-of-justice");
      expect(html, `site/${page} should not use the retired scales SVG path`).not.toContain("M 7 11 L 3 21");
    }
    const indexHtml = readSiteFile("index.html");
    expect(indexHtml).toContain("data-download-target=\"code-tpl-solo\"");
    expect(indexHtml).toContain("data-download-target=\"code-tpl-strict\"");
    expect(indexHtml).toContain("data-download-target=\"code-tpl-multi\"");
  });
});
