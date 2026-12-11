/* ==========================================================================
   pi-tribune Documentation Site — Progressive Interactive Helpers
   Zero external dependencies; every page remains fully readable with JS off.
   ========================================================================== */

(function () {
  "use strict";

  // 1. Mobile nav toggle
  const header = document.querySelector(".site-header");
  const navToggle = document.querySelector(".nav-toggle");
  if (header && navToggle) {
    navToggle.addEventListener("click", () => {
      const open = header.classList.toggle("nav-open");
      navToggle.setAttribute("aria-expanded", String(open));
    });
  }

  // 2. Copy-to-clipboard buttons on all <pre> blocks & install bar
  function attachCopyButton(container, getText) {
    if (container.querySelector(".copy-btn")) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "copy-btn";
    btn.textContent = "Copy";
    btn.setAttribute("aria-label", "Copy code to clipboard");
    btn.addEventListener("click", async () => {
      const text = getText();
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = "Copied";
        btn.classList.add("copied");
        setTimeout(() => {
          btn.textContent = "Copy";
          btn.classList.remove("copied");
        }, 1600);
      } catch {
        btn.textContent = "Select & Copy";
        setTimeout(() => {
          btn.textContent = "Copy";
        }, 1800);
      }
    });
    container.appendChild(btn);
  }

  document.querySelectorAll("pre").forEach((pre) => {
    if (pre.dataset.noCopy === "true") return;
    attachCopyButton(pre, () => (pre.querySelector("code")?.textContent ?? pre.textContent ?? "").trim());
  });

  document.querySelectorAll("[data-copy-text]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const text = btn.getAttribute("data-copy-text") || "";
      const original = btn.textContent;
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = "Copied";
        btn.classList.add("copied");
        setTimeout(() => {
          btn.textContent = original;
          btn.classList.remove("copied");
        }, 1600);
      } catch {
        btn.textContent = "Copy failed";
        setTimeout(() => {
          btn.textContent = original;
        }, 1600);
      }
    });
  });

  // 2b. Download starter template JSON buttons (Phosphor download-simple)
  document.querySelectorAll("[data-download-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.getAttribute("data-download-target");
      const filename = btn.getAttribute("data-download-filename") || "tribune.json";
      const codeEl = targetId ? document.getElementById(targetId) : null;
      if (!codeEl) return;
      const content = (codeEl.textContent || "").trim() + "\n";
      const blob = new Blob([content], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  });

  // 3. Accessible Tab Switchers (Starter templates, etc.)
  document.querySelectorAll("[data-tabs]").forEach((group) => {
    const buttons = Array.from(group.querySelectorAll('[role="tab"]'));
    const panels = Array.from(group.querySelectorAll('[role="tabpanel"]'));

    function activate(targetId) {
      buttons.forEach((b) => {
        const selected = b.getAttribute("aria-controls") === targetId;
        b.setAttribute("aria-selected", String(selected));
      });
      panels.forEach((p) => {
        p.hidden = p.id !== targetId;
      });
    }

    buttons.forEach((btn) => {
      btn.addEventListener("click", () => activate(btn.getAttribute("aria-controls")));
    });
  });

  // 4. Interactive Scenario Stepper (how-it-works.html)
  document.querySelectorAll("[data-stepper]").forEach((stepper) => {
    const chips = Array.from(stepper.querySelectorAll(".step-chip"));
    const views = Array.from(stepper.querySelectorAll("[data-scenario]"));

    function select(name) {
      chips.forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.target === name)));
      views.forEach((v) => {
        v.hidden = v.dataset.scenario !== name;
      });
    }

    chips.forEach((chip) => {
      chip.addEventListener("click", () => select(chip.dataset.target));
    });
  });

  // 5. Client-side FAQ / Command quick filter
  document.querySelectorAll("[data-filter-input]").forEach((input) => {
    const targetSelector = input.getAttribute("data-filter-target");
    const countEl = document.querySelector("[data-filter-count]");
    if (!targetSelector) return;
    const items = Array.from(document.querySelectorAll(targetSelector));

    input.addEventListener("input", () => {
      const q = input.value.trim().toLowerCase();
      let shown = 0;
      items.forEach((el) => {
        const match = q === "" || el.textContent.toLowerCase().includes(q);
        el.hidden = !match;
        if (match) shown++;
      });
      if (countEl) {
        countEl.textContent = q === "" ? `${items.length} entries` : `${shown} of ${items.length} matching`;
      }
    });
  });

  // 6. Lightweight Rule Grammar Tester (configuration.html)
  const tester = document.querySelector("[data-rule-tester]");
  if (tester) {
    const ruleInput = tester.querySelector("#tester-rule");
    const sampleInput = tester.querySelector("#tester-sample");
    const out = tester.querySelector("#tester-output");

    function escapeRegex(s) {
      return s.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }

    function simpleGlob(pat) {
      return new RegExp("^" + pat.split("*").map(escapeRegex).join(".*") + "$");
    }

    function pathGlob(pat) {
      let outRe = "";
      for (let i = 0; i < pat.length; ) {
        if (pat[i] === "*" && pat[i + 1] === "*") {
          outRe += ".*";
          i += 2;
          if (pat[i] === "/") i++;
          continue;
        }
        if (pat[i] === "*") {
          outRe += "[^/]*";
          i++;
          continue;
        }
        if (pat[i] === "?") {
          outRe += "[^/]";
          i++;
          continue;
        }
        outRe += escapeRegex(pat[i]);
        i++;
      }
      return new RegExp("^" + outRe + "$");
    }

    function evaluate() {
      const rawRule = (ruleInput.value || "").trim();
      const sample = (sampleInput.value || "").trim();
      if (!rawRule || !sample) {
        out.innerHTML = "Enter both a rule and a sample command or path to test matching.";
        return;
      }

      // MCP rule
      if (rawRule.startsWith("mcp__")) {
        const matched = simpleGlob(rawRule).test(sample);
        out.innerHTML = matched
          ? `<span class="badge badge-allow">MATCH</span> MCP tool <code>${sample}</code> matches <code>${rawRule}</code>.`
          : `<span class="badge badge-ask">NO MATCH</span> MCP tool <code>${sample}</code> does not match <code>${rawRule}</code>.`;
        return;
      }

      const m = /^([A-Za-z_][A-Za-z0-9_]*)(?:\((.*)\))?$/.exec(rawRule);
      if (!m) {
        out.innerHTML = `<span class="badge badge-deny">INVALID</span> Rule syntax not recognized. Try <code>Bash(git:*)</code>, <code>Read(./docs/**)</code>, or <code>mcp__playwright__*</code>.`;
        return;
      }

      const head = m[1].toLowerCase();
      const pat = m[2];

      if (head === "bash") {
        if (pat === undefined) {
          out.innerHTML = `<span class="badge badge-allow">MATCH</span> Bare <code>Bash</code> matches any bash command.`;
          return;
        }
        if (/(\$\(|`|<\(|>\()/.test(sample)) {
          out.innerHTML = `<span class="badge badge-ask">FORCED ASK</span> Sample contains shell command/process substitution (<code>$(...)</code>, <code>\`...\`</code>, <code>&lt;(...)</code>, or <code>&gt;(...)</code>) — pi-tribune never fast-passes opaque substitutions as <code>allow</code>.`;
          return;
        }
        const segments = sample.split(/\s*(?:&&|\|\||;|\|)\s*/).filter(Boolean);
        const checkOne = (cmd) => {
          if (pat.endsWith(":*")) {
            const p = pat.slice(0, -2);
            return cmd === p || cmd.startsWith(p + " ");
          }
          if (!pat.includes("*")) return cmd === pat;
          return simpleGlob(pat).test(cmd);
        };
        const allMatch = segments.length > 0 && segments.every(checkOne);
        const anyMatch = segments.some(checkOne);
        if (allMatch) {
          out.innerHTML = `<span class="badge badge-allow">MATCH</span> Every sub-command (${segments.length}) satisfies <code>${rawRule}</code>.`;
        } else if (anyMatch) {
          out.innerHTML = `<span class="badge badge-ask">PARTIAL (${segments.length} sub-commands)</span> Triggers a <code>deny</code>/<code>ask</code> rule, but will <strong>not</strong> fast-pass an <code>allow</code> rule because not every sub-command is covered.`;
        } else {
          out.innerHTML = `<span class="badge badge-ask">NO MATCH</span> Command does not match <code>${rawRule}</code>.`;
        }
        return;
      }

      if (["read", "write", "edit", "glob", "grep", "ls"].includes(head)) {
        if (pat === undefined) {
          out.innerHTML = `<span class="badge badge-allow">MATCH</span> Bare <code>${m[1]}</code> matches any path for that tool.`;
          return;
        }
        const normPat = pat.startsWith("./") ? pat.slice(2) : pat;
        const normSample = sample.startsWith("./") ? sample.slice(2) : sample;
        const basename = normSample.split("/").pop();
        if (normPat.includes("/")) {
          if ((normSample.startsWith("../") || normSample === ".." || normSample.startsWith("/") || normSample.startsWith("~/")) && !pat.startsWith("/") && !pat.startsWith("~/")) {
            out.innerHTML = `<span class="badge badge-deny">BLOCKED (CWD ESCAPE)</span> Project-relative pattern <code>${rawRule}</code> cannot match a path outside the project directory (<code>${sample}</code>). Anchor with <code>~/</code> or <code>/</code> if intentional.`;
            return;
          }
          const matched = pathGlob(normPat).test(normSample);
          out.innerHTML = matched
            ? `<span class="badge badge-allow">MATCH</span> Project-relative path <code>${normSample}</code> matches <code>${rawRule}</code>.`
            : `<span class="badge badge-ask">NO MATCH</span> Path <code>${normSample}</code> does not match <code>${rawRule}</code>.`;
        } else {
          const matched = pathGlob(normPat).test(basename);
          out.innerHTML = matched
            ? `<span class="badge badge-allow">MATCH (BASENAME)</span> Pattern has no <code>/</code>, so basename <code>${basename}</code> matches <code>${rawRule}</code> anywhere in the tree.`
            : `<span class="badge badge-ask">NO MATCH</span> Basename <code>${basename}</code> does not match <code>${rawRule}</code>.`;
        }
        return;
      }

      out.innerHTML = `<span class="badge badge-info">IGNORED</span> Tool name <code>${m[1]}</code> has no Pi tool equivalent — preserved for provenance, never matches.`;
    }

    ruleInput.addEventListener("input", evaluate);
    sampleInput.addEventListener("input", evaluate);
    evaluate();
  }
})();
