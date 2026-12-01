#!/usr/bin/env python3
"""Build HHBA Pages with the same evidence-backed media preparation as GitHub Pages.

The canonical list of preparation steps remains in hhba-github-pages-preview.yml.
Run from apps/web (Cloudflare Pages' configured root directory).
Only execute audited media-generation steps, not CI release/deploy steps.
"""
from __future__ import annotations

import os
import json
from pathlib import Path
import re
import subprocess
import shutil

import yaml

WEB = Path(__file__).resolve().parents[1]
REPO = WEB.parents[1]
WORKFLOW = REPO / ".github/workflows/hhba-github-pages-preview.yml"


def run(args: list[str] | str, *, cwd: Path, env: dict[str, str] | None = None) -> None:
    if isinstance(args, str):
        # The workflow runs on Ubuntu with 'python'. Some Pages images expose
        # only 'python3'; normalize command invocations, not script contents.
        args = re.sub(r"(?m)^(\s*)python(?=\s)", r"\1python3", args)
        cmd = ["bash", "-euo", "pipefail", "-c", args]
    else:
        cmd = args
    print(f"HHBA_CLOUDFLARE_RUN {cwd.relative_to(REPO)}: {str(cmd)[:140]}", flush=True)
    subprocess.run(cmd, check=True, cwd=cwd, env=env)


# A provider outage is not a code regression. Keep the strict diagnostic exit
# code on dedicated acceptance branches, but don't hold unrelated account,
# Word and storage fixes hostage to a transient external service failure.
TRANSIENT_PROVIDER_ERRORS = {
    "AI_PROVIDER_UPSTREAM_ERROR", "AI_PROVIDER_NETWORK_ERROR",
    "AI_PROVIDER_TIMEOUT", "AI_PROVIDER_RATE_LIMITED",
}

def external_health_degraded(report: dict) -> bool:
    if report.get("status") != "PARTIAL" or report.get("model_catalog") != "MODEL_LISTED":
        return False
    responses, search = report.get("responses"), report.get("web_search")
    # Only known transient failures may be tolerated. Schema, auth, configuration,
    # missing tool calls and malformed model output are still release failures.
    if responses not in (TRANSIENT_PROVIDER_ERRORS | {"JSON_OK"}):
        return False
    if search not in (TRANSIENT_PROVIDER_ERRORS | {"TOOL_CALLED"}):
        return False
    if search == "TOOL_CALLED" and (
        report.get("format") != "JSON_OK" or not isinstance(report.get("model_job_rows"), int)
        or report["model_job_rows"] <= 0
    ):
        return False
    if report.get("native_stream") not in (TRANSIENT_PROVIDER_ERRORS | {
        "FINAL_RESPONSE_OK", "JSON_COMPATIBILITY_MODE"
    }):
        return False
    return responses in TRANSIENT_PROVIDER_ERRORS or search in TRANSIENT_PROVIDER_ERRORS

def live_match_health(*, allow_transient_outage: bool) -> None:
    cmd = ["node", "scripts/simple-match-v4-live-smoke.mjs"]
    print("HHBA_CLOUDFLARE_RUN apps/web: " + str(cmd), flush=True)
    result = subprocess.run(cmd, cwd=WEB, stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT, text=True, check=False)
    print(result.stdout, end="", flush=True)
    if result.returncode == 0:
        return
    reports = [line.removeprefix("HHBA_V4_LIVE_SMOKE=") for line in result.stdout.splitlines()
               if line.startswith("HHBA_V4_LIVE_SMOKE=")]
    if allow_transient_outage and result.returncode == 1 and len(reports) == 1:
        try:
            report = json.loads(reports[0])
        except (ValueError, TypeError):
            report = None
        if isinstance(report, dict) and report == {"status": "MISSING_RELAY_KEY"}:
            # Pages encrypted runtime secrets are not guaranteed to exist in
            # the build process. Do not copy them into public build variables.
            # Keep the existing provider unchanged until authenticated runtime
            # acceptance; strict diagnostic builds still fail closed.
            print("HHBA_RELEASE_AI_HEALTH=DEFERRED_RUNTIME_SECRET; "
                  "real AI acceptance NOT passed; verify protected runtime probe", flush=True)
            return
        if isinstance(report, dict) and external_health_degraded(report):
            print("HHBA_RELEASE_AI_HEALTH=DEGRADED_TRANSIENT_UPSTREAM; "
                  "real AI acceptance NOT passed; continuing independent code release", flush=True)
            return
    raise subprocess.CalledProcessError(result.returncode, cmd)


def should_run_live_health(branch: str, strict: bool) -> bool:
    # Normal production builds should depend on deterministic code contracts,
    # not paid model availability, network latency or relay secrets.
    return strict or branch != "main"


def match_contracts() -> None:
    # Cloudflare's log API truncates large builds. Keep every test and its
    # exit status, but summarize synthetic per-request usage noise.
    cmd = ["node", "--test", "scripts/simple-match-v4.contract.test.mjs"]
    print("HHBA_CLOUDFLARE_RUN apps/web: " + str(cmd), flush=True)
    result = subprocess.run(cmd, cwd=WEB, stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT, text=True, check=False)
    lines = result.stdout.splitlines()
    usage = [line for line in lines if line.startswith("# HHBA_V4_MODEL_USAGE ")]
    visible = [line for line in lines if not line.startswith("# HHBA_V4_MODEL_USAGE ")]
    if result.returncode:
        # Always emit failed test detail and the runner summary before the
        # remaining context, so the platform's log cap cannot hide them.
        failed = set()
        for i, line in enumerate(visible):
            if re.match(r"^not ok\b", line) or "AssertionError" in line or "ERR_TEST_FAILURE" in line:
                failed.update(range(max(0, i-2), min(len(visible), i+24)))
        for i in sorted(failed):
            print(visible[i], flush=True)
        print("\n".join(visible[-120:]), flush=True)
    else:
        print("\n".join(line for line in visible if re.match(r"^# (?:tests|suites|pass|fail|cancelled|skipped|todo|duration_ms)\b", line)), flush=True)
    print(f"HHBA_MATCH_CONTRACT_EXIT={result.returncode} SYNTHETIC_USAGE_LINES={len(usage)}", flush=True)
    if result.returncode:
        raise subprocess.CalledProcessError(result.returncode, cmd)


def main() -> None:
    if not WORKFLOW.exists():
        raise SystemExit("Missing canonical GitHub Pages workflow")
    wf = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))
    steps = wf["jobs"]["build"]["steps"]

    # V4 preview: anonymous relay smoke test, never a real applicant resume.
    # Results appear in build logs with only coarse status/error codes.
    if (os.environ.get('CF_PAGES_BRANCH') == 'main' and os.environ.get('HHBA_MATCH_V4_READY') == '1') or os.environ.get('CF_PAGES_BRANCH') in ('feat/simple-resume-match-v4-20261124', 'fix/v4-open-job-discovery-20261124', 'fix/v4-direct-ai-recommend-20261124', 'fix/v4-autonomous-pipeline-20261124', 'perf/v4-work-conserving-batches-20261125'):
        match_contracts()
        branch = os.environ.get('CF_PAGES_BRANCH', '')
        strict = os.environ.get('HHBA_STRICT_AI_RELEASE_GATE') == '1'
        if should_run_live_health(branch, strict):
            live_match_health(allow_transient_outage=False)
        else:
            print("HHBA_RELEASE_AI_HEALTH=DEFERRED_TO_RUNTIME_ACCEPTANCE; "
                  "synthetic contract gate passed; real provider not invoked during build", flush=True)

    # Dedicated joint acceptance uses the real OpenAI provider and a synthetic resume.
    # Never run the paid 500-to-50 benchmark on ordinary production builds.
    if os.environ.get('CF_PAGES_BRANCH') == 'perf/v4-work-conserving-batches-20261125':
        run(['node', 'scripts/v4-joint-live-acceptance.mjs'], cwd=WEB)

    # Explicit diagnostic branch or opt-in setting only. No extra paid
    # optimization calls on ordinary production builds.
    if os.environ.get("CF_PAGES_BRANCH", "").startswith("qa/v4-resume-live-acceptance-") or os.environ.get("HHBA_V4_RESUME_LIVE_QA") == "1":
        run(["node", "--test", "scripts/v4-resume-live-acceptance.contract.test.mjs",
             "scripts/resume-optimization.route.test.mjs"], cwd=WEB)
        run(["node", "scripts/v4-resume-live-acceptance.mjs"], cwd=WEB)

    # This integration must preserve the currently deployed matching popup,
    # score evidence, and PDF/DOCX upload flow. Fail before media generation
    # or deploy if either the UI or the job-isolated Word service regresses.
    if os.environ.get("CF_PAGES_BRANCH") == "feature/match-dialog-preserve-siri-20261121":
        run(["node", "--experimental-strip-types", "--test",
             "scripts/match-siri-preserve.contract.test.mjs",
             "scripts/resume-word.route.test.mjs",
             "scripts/resume-docx-preserve.contract.test.mjs",
             "scripts/resume-optimization.route.test.mjs"], cwd=WEB)
        print("HHBA_ORIGINAL_MATCH_POPUP_AND_SIRI_INTEGRATION_TESTS_PASSED=1", flush=True)

    # Reuse only the same published media preparation scripts from the
    # canonical workflow. Do not copy out stale assets or mutate source Git.
    prep = []
    for step in steps:
        if step.get("name") == "Install dependencies":
            break
        name = step.get("name", "")
        command = step.get("run")
        if command and (name.startswith("Import the first employer") or
                        name.startswith("Import source-backed Schneider") or
                        re.search(r"python(?:3)?\s+(?:apps/web/)?scripts/prepare-[^\s]+\.py", command)):
            prep.append(step)
    if len(prep) < 18:
        raise SystemExit(f"Media generation drift: expected at least 18 steps, got {len(prep)}")

    for step in prep:
        working = step.get("working-directory", ".")
        run(step["run"], cwd=REPO / working)
    print(f"HHBA_CLOUDFLARE_MEDIA_STEPS_OK={len(prep)}", flush=True)

    # University media is also assembled dynamically in the official Pages job.
    campus = [s for s in steps
              if "run" in s and
              re.search(r"python(?:3)?\s+apps/web/scripts/package-[^\s]+-campus-photos\.py", s["run"])]
    if len(campus) != 5:
        raise SystemExit(f"Campus media generation drift: expected 5, got {len(campus)}")
    for step in campus:
        run(step["run"], cwd=REPO / step.get("working-directory", "."))
    print("HHBA_CLOUDFLARE_CAMPUS_MEDIA_OK=5", flush=True)

    # Cloudflare Pages runs at '/', not Github Pages '/hhba-talent/'.
    # Enable the audited same-origin public catalogue BEFORE Vite embeds its
    # feature flags. Without this it fetches /live-recruitment/api/jobs/page,
    # a dev-only proxy which becomes HTML SPA fallback on Cloudflare.
    run(["npm", "run", "build"], cwd=WEB,
        env={**os.environ, "VITE_HHBA_VERIFIED_SNAPSHOT": "1"})

    # Cloudflare serves the VERY SAME original admin-preview source as GitHub Pages.
    # Only asset paths differ between the standalone app and the /admin-preview/ subpath.
    # No new admin UI, no new route prefix, no synthetic user or business records.
    original_admin = REPO / "apps" / "admin-preview"
    cloudflare_admin = WEB / "dist" / "admin-preview"
    cloudflare_admin.mkdir(parents=True, exist_ok=True)
    for filename in ("index.html", "dashboard.js", "styles.css", "favicon.svg"):
        shutil.copy2(original_admin / filename, cloudflare_admin / filename)
    admin_html = (cloudflare_admin / "index.html").read_text(encoding="utf-8")
    for old, new in (
        ('href="/styles.css"', 'href="./styles.css"'),
        ('src="/dashboard.js"', 'src="./dashboard.js"'),
        ('href="/favicon.svg"', 'href="./favicon.svg"'),
    ):
        if old not in admin_html:
            raise SystemExit("Original admin asset reference changed: " + old)
        admin_html = admin_html.replace(old, new)
    (cloudflare_admin / "index.html").write_text(admin_html, encoding="utf-8")
    print("HHBA_CLOUDFLARE_ORIGINAL_ADMIN_READY=/admin-preview/", flush=True)

    # Same-site company deep links; do not add 404.html, so Cloudflare Pages
    # retains its native SPA fallback for other client-side routes.
    run(["node", "scripts/materialize-company-route-entries.mjs"], cwd=WEB,
        env={**os.environ, "HHBA_CLOUDFLARE_PAGES": "1"})

    # Pre-render only public discovery routes, create genuine XML sitemap, and
    # keep account/resume/admin surfaces outside the searchable catalogue.
    run(["node", "scripts/build-search-index-assets.mjs"], cwd=WEB)

    # Locally host the licensed font used by the brand slogan.
    run(["python3", "scripts/prepare-home-xingshu-font.py"], cwd=WEB)

    # Public recruitment catalogue comes directly from audited official ATS boards.
    # Legacy Railway 404s cannot block deployments. Incomplete current boards are
    # explicitly reported; minimum verified board/job coverage still fails closed.
    run(["node", "scripts/prepare-pages-jobs.mjs"], cwd=WEB)
    run(["node", "scripts/audit-all-official-jds.mjs"], cwd=WEB)
    run(["node", "scripts/verify-cloudflare-recruitment.mjs"], cwd=WEB)

    # Publish manifest tied to the actual Cloudflare Git commit (no fabricated SHA).
    env = dict(os.environ)
    if env.get("CF_PAGES_COMMIT_SHA"):
        env["GITHUB_SHA"] = env["CF_PAGES_COMMIT_SHA"]
    if env.get("GITHUB_SHA"):
        run(["node", "--experimental-strip-types",
             "scripts/write-talent-city-manifest.mjs"], cwd=WEB, env=env)

    # Make broken asset generation a failed deployment rather than a silent
    # green check. These paths are generated by the canonical workflow.
    checks = [
        "images/autumn-real-logos/cn-autumn-001.svg",
        "images/autumn-real-logos/cn-autumn-002.svg",
        "images/employer-profiles/cn-autumn-027/logo.png",
        "images/employer-profiles/cn-autumn-027/photo1.jpg",
        "images/employer-profiles/cn-autumn-027/photo2.jpg",
        "images/employer-profiles/cn-autumn-031/photo1.jpg",
        "images/employer-profiles/cn-autumn-034/photo1.jpg",
        "images/employer-profiles/cn-autumn-157/logo.webp",
        "fonts/hhba-people-xingshu.woff2",
        "data/jobs.json",
        "admin-preview/index.html",
        "admin-preview/dashboard.js",
        "companies/autumn/cn-autumn-034/index.html",
        "companies/autumn/cn-autumn-093/index.html",
        "companies/autumn/cn-autumn-119/index.html",
        "letter/index.html",
    ]
    missing = [p for p in checks if not (WEB / "dist" / p).is_file()
               or (WEB / "dist" / p).stat().st_size == 0]
    if missing:
        raise SystemExit("Missing required Cloudflare artifacts: " + ", ".join(missing))
    print(f"HHBA_CLOUDFLARE_BUILD_VERIFIED={len(checks)}", flush=True)

    # Every employer's image path must exist in the released static files.
    # Check actual profile JSON after the sourced-media scripts have updated it.
    validated = 0
    editorial_photo_slots = 0
    missing_profile_media = []
    for profile_path in sorted((WEB / "src/data/employerProfiles").glob("cn-autumn-*.json")):
        profile = json.loads(profile_path.read_text(encoding="utf8"))
        media = profile.get("media") or {}
        photos = media.get("photos", [])
        if len(photos) != 2:
            missing_profile_media.append(f"{profile_path.name}: expected 2 photos, got {len(photos)}")
        editorial_photo_slots += sum(str(p.get("path", "")).endswith(".svg") for p in photos)
        items = [media.get("logo")] + [p.get("path") for p in photos]
        for candidate in items:
            if not isinstance(candidate, str) or not candidate:
                missing_profile_media.append(f"{profile_path.name}: empty media path")
                continue
            if not candidate.startswith("images/") or ".." in Path(candidate).parts:
                missing_profile_media.append(f"{profile_path.name}: unsafe/nonlocal media {candidate}")
                continue
            dest = WEB / "dist" / candidate
            if not dest.is_file() or dest.stat().st_size <= 0:
                missing_profile_media.append(f"{profile_path.name}: {candidate}")
            else:
                validated += 1
    if missing_profile_media:
        raise SystemExit("Unresolved employer media:\\n" + "\\n".join(missing_profile_media[:100]))
    print(f"HHBA_CLOUDFLARE_EMPLOYER_MEDIA_VERIFIED={validated} EDITORIAL_SVG_PHOTO_SLOTS={editorial_photo_slots}", flush=True)


if __name__ == "__main__":
    main()
