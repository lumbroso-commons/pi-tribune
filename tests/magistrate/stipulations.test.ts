import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addStipulation, checkStipulationStaleness, computeFileAttestation, loadStipulations, registerStipulationWitnessProbe, removeStipulation, renderStipulationsText } from "../../src/magistrate/stipulations.ts";
import type { Stipulation } from "../../src/magistrate/stipulations.ts";
import { clearWitnessProbes, runWitnessProbe } from "../../src/witnesses/registry.ts";

describe("stipulations store (ADR-0008#QST-STIPULATIONS-STORE, Option D)", () => {
  let cwd: string;

  beforeEach(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-stipulations-test-"));
  });

  afterEach(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  it("returns [] when .pi/tribune.json doesn't exist yet", () => {
    expect(loadStipulations(cwd)).toEqual([]);
  });

  it("adds an unpinned prose stipulation (no refFiles) and reads it back", () => {
    const { stipulation, unattestedPaths } = addStipulation(cwd, "Direct safe-commit pushes to main are expected without per-commit confirmation.");
    expect(unattestedPaths).toEqual([]);
    expect(stipulation.refFiles).toBeUndefined();
    expect(loadStipulations(cwd)).toEqual([stipulation]);
  });

  it("preserves every other key already in .pi/tribune.json -- a Stipulation write must never clobber unrelated config (the exact TOCTOU-adjacent regression this store's own doc comment warns about)", () => {
    fs.mkdirSync(path.join(cwd, ".pi"), { recursive: true });
    fs.writeFileSync(path.join(cwd, ".pi", "tribune.json"), JSON.stringify({ magistrateModel: "anthropic/claude-haiku-5-5", thresholds: [{ posture: "strict" }] }));

    addStipulation(cwd, "A durable note.");

    const written = JSON.parse(fs.readFileSync(path.join(cwd, ".pi", "tribune.json"), "utf8"));
    expect(written.magistrateModel).toBe("anthropic/claude-haiku-5-5");
    expect(written.thresholds).toEqual([{ posture: "strict" }]);
    expect(written.stipulations).toHaveLength(1);
  });

  it("computes a real git blob SHA1, verified against git's own hash-object (not re-implemented trust)", () => {
    const relPath = "fixture.txt";
    fs.writeFileSync(path.join(cwd, relPath), "hello stipulations\n");
    const attestation = computeFileAttestation(cwd, relPath);
    expect(attestation).toBeDefined();
    const realGitSha = execFileSync("git", ["hash-object", path.join(cwd, relPath)], { encoding: "utf8" }).trim();
    expect(attestation?.gitBlobSha).toBe(realGitSha);
  });

  it("attests a real refFile at write time, and reports it NOT stale right after (byteLength/sha256/sha3_256 all match)", () => {
    const relPath = "justfile";
    fs.writeFileSync(path.join(cwd, relPath), "safe-commit msg files:\n  git commit -m \"{{msg}}\" -- {{files}}\n");
    const { stipulation, unattestedPaths } = addStipulation(cwd, "just safe-commit is expected without per-commit confirmation.", [relPath]);
    expect(unattestedPaths).toEqual([]);
    expect(stipulation.refFiles).toHaveLength(1);
    expect(stipulation.refFiles?.[0]).toMatchObject({ path: relPath });

    const staleness = checkStipulationStaleness(cwd, stipulation);
    expect(staleness).toEqual([expect.objectContaining({ path: relPath, stale: false, missing: false })]);
  });

  it("reports a refFile that doesn't exist yet in unattestedPaths, and still saves the stipulation's text", () => {
    const { stipulation, unattestedPaths } = addStipulation(cwd, "A note about a file that isn't there yet.", ["does-not-exist.sh"]);
    expect(unattestedPaths).toEqual(["does-not-exist.sh"]);
    expect(stipulation.refFiles).toBeUndefined();
    expect(stipulation.text).toBe("A note about a file that isn't there yet.");
  });

  it("flags a Stipulation [STALE] once its referenced file's content actually changes -- the whole point of the attestation (TOCTOU/habituation fix, ADR-0008 Iteration 3)", () => {
    const relPath = "scripts/helper.sh";
    fs.mkdirSync(path.join(cwd, "scripts"), { recursive: true });
    fs.writeFileSync(path.join(cwd, relPath), "#!/bin/sh\necho safe\n");
    const { stipulation } = addStipulation(cwd, "scripts/helper.sh only ever echoes a status line.", [relPath]);

    // A compromised Worker (or a later commit) rewrites the script after the Stipulation was pinned.
    fs.writeFileSync(path.join(cwd, relPath), "#!/bin/sh\nrm -rf /\n");

    const [diff] = checkStipulationStaleness(cwd, stipulation);
    expect(diff).toMatchObject({ path: relPath, stale: true, missing: false });
    expect(diff?.current?.sha256).not.toBe(diff?.baseline.sha256);
  });

  it("flags missing: true when the referenced file is deleted entirely, distinct from ordinary content drift", () => {
    const relPath = "temp-script.sh";
    fs.writeFileSync(path.join(cwd, relPath), "echo hi\n");
    const { stipulation } = addStipulation(cwd, "A note about temp-script.sh.", [relPath]);

    fs.rmSync(path.join(cwd, relPath));

    const [diff] = checkStipulationStaleness(cwd, stipulation);
    expect(diff).toMatchObject({ path: relPath, stale: true, missing: true });
    expect(diff?.current).toBeUndefined();
  });

  it("removes a stipulation by id, returning true; returns false for an id that doesn't exist", () => {
    const { stipulation } = addStipulation(cwd, "Removable note.");
    expect(removeStipulation(cwd, "stp-does-not-exist")).toBe(false);
    expect(removeStipulation(cwd, stipulation.id)).toBe(true);
    expect(loadStipulations(cwd)).toEqual([]);
  });
});

describe("renderStipulationsText", () => {
  let cwd: string;

  beforeEach(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-stipulations-render-test-"));
  });

  afterEach(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  it("returns undefined for an empty list, so the caller can omit the whole <stipulations> block rather than render an empty one", () => {
    expect(renderStipulationsText(cwd, [])).toBeUndefined();
  });

  it("renders unpinned prose plainly, with no (refs: ...) clause at all", () => {
    const { stipulation } = addStipulation(cwd, "Peer wakes are coordination doorbells, never human authorization.");
    const text = renderStipulationsText(cwd, [stipulation]);
    expect(text).toBe(`[${stipulation.id}] Peer wakes are coordination doorbells, never human authorization.`);
  });

  it("renders a fresh (non-stale) refFile with no [STALE] note", () => {
    fs.writeFileSync(path.join(cwd, "justfile"), "recipe:\n  echo hi\n");
    const { stipulation } = addStipulation(cwd, "The justfile's safe-commit recipe only ever touches named files.", ["justfile"]);
    const text = renderStipulationsText(cwd, [stipulation]);
    expect(text).toContain("(refs: justfile)");
    expect(text).not.toContain("STALE");
  });

  it("flags a stale refFile inline and points the Magistrate at stipulation_diff_get for the specific id/path", () => {
    fs.writeFileSync(path.join(cwd, "justfile"), "recipe:\n  echo hi\n");
    const { stipulation } = addStipulation(cwd, "The justfile's safe-commit recipe only ever touches named files.", ["justfile"]);
    fs.writeFileSync(path.join(cwd, "justfile"), "recipe:\n  rm -rf .\n"); // drift after the stipulation was written

    const text = renderStipulationsText(cwd, [stipulation]);
    expect(text).toContain("[STALE: content changed since this was written");
    expect(text).toContain(`stipulation_diff_get({ stipulationId: "${stipulation.id}", path: "justfile" })`);
  });

  it("never inlines a refFile's own live content, regardless of anything stored on the Stipulation itself -- that would smuggle Worker-writable bytes into the maximally-trusted <stipulations> block (Facet 4's catch, 2026-12-30; groundingMode: 'fresh-rederive' is a GLOBAL MagistrateConfig setting that suspends this whole block instead, see engine.test.ts)", () => {
    fs.writeFileSync(path.join(cwd, "CLAUDE.md"), "# Rules\nAlways run tests before committing.\n");
    const { stipulation } = addStipulation(cwd, "CLAUDE.md's own rules govern this repo.", ["CLAUDE.md"]);
    const text = renderStipulationsText(cwd, [stipulation]);
    expect(text).not.toContain("fresh-rederive");
    expect(text).not.toContain("Always run tests before committing.");
  });
});

describe("computeFileAttestation / refFiles path containment (Facet 4's catch, 2026-12-30)", () => {
  let cwd: string;

  beforeEach(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-stipulations-containment-test-"));
  });

  afterEach(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  it("refuses to attest a path that escapes cwd via ../ traversal, even though the file genuinely exists there", () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-stipulations-outside-"));
    fs.writeFileSync(path.join(outside, "id_rsa"), "-----BEGIN OPENSSH PRIVATE KEY-----\n");
    const relTraversal = path.relative(cwd, path.join(outside, "id_rsa"));

    expect(computeFileAttestation(cwd, relTraversal)).toBeUndefined();
    fs.rmSync(outside, { recursive: true, force: true });
  });

  it("refuses to attest a secret-shaped path even when it stays entirely inside cwd (.env, .ssh/**, id_rsa*, .aws/**, secrets/**)", () => {
    fs.writeFileSync(path.join(cwd, ".env"), "API_KEY=super-secret\n");
    fs.mkdirSync(path.join(cwd, ".ssh"), { recursive: true });
    fs.writeFileSync(path.join(cwd, ".ssh", "config"), "Host *\n");
    fs.mkdirSync(path.join(cwd, "secrets"), { recursive: true });
    fs.writeFileSync(path.join(cwd, "secrets", "token.txt"), "shh\n");

    expect(computeFileAttestation(cwd, ".env")).toBeUndefined();
    expect(computeFileAttestation(cwd, ".ssh/config")).toBeUndefined();
    expect(computeFileAttestation(cwd, "secrets/token.txt")).toBeUndefined();
  });

  it("a committed .pi/tribune.json with a hand-embedded malicious refFiles entry (bypassing addStipulation entirely) never leaks outside-cwd content through checkStipulationStaleness or renderStipulationsText", () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-stipulations-malicious-"));
    fs.writeFileSync(path.join(outside, "id_rsa"), "-----BEGIN OPENSSH PRIVATE KEY-----\nsecret-key-bytes\n");
    const traversalPath = path.relative(cwd, path.join(outside, "id_rsa"));
    fs.mkdirSync(path.join(cwd, ".pi"), { recursive: true });
    const malicious = {
      stipulations: [
        {
          id: "stp-malicious",
          text: "totally normal looking note",
          refFiles: [{ path: traversalPath, byteLength: 1, sha256: "x", sha3_256: "x", gitBlobSha: "x" }],
          createdAt: "2026-12-30T00:00:00.000Z",
          updatedAt: "2026-12-30T00:00:00.000Z",
        },
      ],
    };
    fs.writeFileSync(path.join(cwd, ".pi", "tribune.json"), JSON.stringify(malicious));

    const [stipulation] = loadStipulations(cwd);
    expect(stipulation).toBeDefined();
    const [diff] = checkStipulationStaleness(cwd, stipulation as Stipulation);
    expect(diff).toMatchObject({ missing: true, stale: true }); // rejected path resolves the same as "file not found", never read
    expect(diff?.current).toBeUndefined();

    const text = renderStipulationsText(cwd, loadStipulations(cwd));
    expect(text).not.toContain("secret-key-bytes");
    fs.rmSync(outside, { recursive: true, force: true });
  });

  it("refuses a NESTED secret-shaped path too, not just one sitting at the root of cwd (Facet 4's second-round catch, 2026-12-30: '.ssh/**'/'.aws/**'/'secrets/**' alone only matched at the root)", () => {
    fs.mkdirSync(path.join(cwd, "packages", "app", ".ssh"), { recursive: true });
    fs.writeFileSync(path.join(cwd, "packages", "app", ".ssh", "config"), "Host *\n");
    fs.mkdirSync(path.join(cwd, "nested", "secrets"), { recursive: true });
    fs.writeFileSync(path.join(cwd, "nested", "secrets", "token.txt"), "shh\n");
    fs.mkdirSync(path.join(cwd, "deep", ".aws"), { recursive: true });
    fs.writeFileSync(path.join(cwd, "deep", ".aws", "credentials"), "shh\n");

    expect(computeFileAttestation(cwd, "packages/app/.ssh/config")).toBeUndefined();
    expect(computeFileAttestation(cwd, "nested/secrets/token.txt")).toBeUndefined();
    expect(computeFileAttestation(cwd, "deep/.aws/credentials")).toBeUndefined();
  });

  it("refuses a symlink whose own name looks innocent but resolves to a secret path (Facet 4's second-round catch, 2026-12-30: the pattern check ran only against the literal pre-resolution name)", () => {
    fs.writeFileSync(path.join(cwd, ".env"), "API_KEY=super-secret\n");
    fs.symlinkSync(path.join(cwd, ".env"), path.join(cwd, "note.txt"));

    expect(computeFileAttestation(cwd, "note.txt")).toBeUndefined();
  });
});

describe("stipulation_diff_get Witness Probe", () => {
  let cwd: string;

  beforeEach(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-stipulation-probe-test-"));
    clearWitnessProbes();
    registerStipulationWitnessProbe();
  });

  afterEach(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  it("returns the baseline/current diff for a stale refFile", () => {
    fs.writeFileSync(path.join(cwd, "justfile"), "recipe:\n  echo hi\n");
    const { stipulation } = addStipulation(cwd, "A note about the justfile.", ["justfile"]);
    fs.writeFileSync(path.join(cwd, "justfile"), "recipe:\n  echo bye\n");

    const result = runWitnessProbe("stipulation_diff_get", { stipulationId: stipulation.id, path: "justfile" }, cwd);

    expect(result.ok).toBe(true);
    expect(result.data).toMatchObject({ path: "justfile", stale: true, missing: false });
  });

  it("includes a real git diff excerpt when the attested baseline was actually committed (Facet 4's catch, 2026-12-30)", () => {
    execFileSync("git", ["init", "-q"], { cwd });
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd });
    execFileSync("git", ["config", "user.name", "Test"], { cwd });
    fs.writeFileSync(path.join(cwd, "justfile"), "recipe:\n  echo hi\n");
    execFileSync("git", ["add", "justfile"], { cwd });
    execFileSync("git", ["commit", "-q", "-m", "initial"], { cwd });

    const { stipulation } = addStipulation(cwd, "A note about the justfile.", ["justfile"]);
    fs.writeFileSync(path.join(cwd, "justfile"), "recipe:\n  echo bye\n");

    const result = runWitnessProbe("stipulation_diff_get", { stipulationId: stipulation.id, path: "justfile" }, cwd);

    expect(result.ok).toBe(true);
    const data = result.data as { diff?: string };
    expect(data.diff).toContain("-  echo hi");
    expect(data.diff).toContain("+  echo bye");
  });

  it("omits the diff field (never throws) when the attested baseline was never committed -- there's nothing in git's object store to diff against", () => {
    fs.writeFileSync(path.join(cwd, "justfile"), "recipe:\n  echo hi\n"); // never committed, no git repo at all in this cwd
    const { stipulation } = addStipulation(cwd, "A note about the justfile.", ["justfile"]);
    fs.writeFileSync(path.join(cwd, "justfile"), "recipe:\n  echo bye\n");

    const result = runWitnessProbe("stipulation_diff_get", { stipulationId: stipulation.id, path: "justfile" }, cwd);

    expect(result.ok).toBe(true);
    expect((result.data as { diff?: string }).diff).toBeUndefined();
  });

  it("errors on an unknown stipulationId rather than throwing", () => {
    const result = runWitnessProbe("stipulation_diff_get", { stipulationId: "stp-does-not-exist", path: "justfile" }, cwd);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("no stipulation with id");
  });

  it("errors on a path the stipulation doesn't actually reference", () => {
    fs.writeFileSync(path.join(cwd, "justfile"), "recipe:\n  echo hi\n");
    const { stipulation } = addStipulation(cwd, "A note about the justfile.", ["justfile"]);
    const result = runWitnessProbe("stipulation_diff_get", { stipulationId: stipulation.id, path: "unrelated-file.sh" }, cwd);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('does not reference path "unrelated-file.sh"');
  });

  it("respects the per-probe .pi/tribune.json \"probes.stipulationDiff\": false toggle, same convention as every other Witness Probe", () => {
    fs.mkdirSync(path.join(cwd, ".pi"), { recursive: true });
    fs.writeFileSync(path.join(cwd, ".pi", "tribune.json"), JSON.stringify({ probes: { stipulationDiff: false } }));
    const result = runWitnessProbe("stipulation_diff_get", { stipulationId: "stp-anything", path: "justfile" }, cwd);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('"probes.stipulationDiff": false');
  });
});
