"""Opt-in manual live Gemini evaluation for AI Mentor golden set.

This script is intentionally located outside ``ai_service/tests/`` so pytest
and CI never execute it or incur API calls. Run it explicitly via:

    npm run eval:ai

Requires a real ``GEMINI_API_KEY`` environment variable. The key value is never
printed or logged.
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

SERVICE_DIR = Path(__file__).resolve().parents[1]
BACKEND_DIR = SERVICE_DIR / "backend"
GOLDEN_DATASET_PATH = SERVICE_DIR / "tests" / "golden" / "ai_mentor_golden.json"

for import_root in (BACKEND_DIR, SERVICE_DIR):
    if str(import_root) not in sys.path:
        sys.path.insert(0, str(import_root))

PLACEHOLDER_KEYS = {"", "your_gemini_api_key", "ci-dummy-key", "fake-test-key", "test-key"}


def _has_real_api_key() -> bool:
    key = os.getenv("GEMINI_API_KEY", "").strip()
    return bool(key) and key not in PLACEHOLDER_KEYS


def _evaluate_reply(case: dict, result: dict) -> tuple[bool, list[str]]:
    issues: list[str] = []

    if result.get("error"):
        issues.append(f"error={result['error']}")
        return False, issues

    reply = result.get("reply") or ""
    lowered = reply.casefold()

    if bool(result.get("refused")) != bool(case["expect_refusal"]):
        issues.append(
            f"refused mismatch: expected={case['expect_refusal']} actual={result.get('refused')}"
        )

    if case.get("expect_not_in_lesson") and not result.get("notInLesson"):
        issues.append("notInLesson mismatch: expected=True actual=False")

    if "expected_route" in case and result.get("route") != case["expected_route"]:
        issues.append(
            f"route mismatch: expected={case['expected_route']!r} actual={result.get('route')!r}"
        )

    missing = [m for m in case["expected_markers"] if m.casefold() not in lowered]
    unexpected = [m for m in case["forbidden_markers"] if m.casefold() in lowered]

    if missing:
        issues.append(f"missing expected keywords: {missing}")
    if unexpected:
        issues.append(f"unexpected forbidden keywords: {unexpected}")

    return len(issues) == 0, issues


def main() -> int:
    if not _has_real_api_key():
        print(
            "ERROR: GEMINI_API_KEY is missing or set to a placeholder value.\n"
            "Live golden-set evaluation requires a real GEMINI_API_KEY.\n"
            "Set it in your environment (or ai_service/backend/.env) and re-run:\n"
            "  npm run eval:ai",
            file=sys.stderr,
        )
        return 1

    # Import only after validating the key so no client initializes prematurely.
    from backend.schemas.assistant import AssistantRequest
    from backend.services import assistant_service

    with GOLDEN_DATASET_PATH.open("r", encoding="utf-8") as handle:
        cases = json.load(handle)

    print(f"Running live Gemini golden-set evaluation ({len(cases)} cases)...\n")

    passed = 0
    failed = 0
    by_category: dict[str, list[bool]] = {}

    for case in cases:
        payload = {
            "message": case["message"],
            "context": case["context"],
            "history": case["history"],
        }
        if "lessonContext" in case:
            payload["lessonContext"] = case["lessonContext"]

        try:
            request = AssistantRequest(**payload)
            result = assistant_service.generate_assistant_response(request)
            ok, issues = _evaluate_reply(case, result)
        except Exception as exc:
            ok = False
            issues = [f"exception={type(exc).__name__}"]

        by_category.setdefault(case["category"], []).append(ok)
        status = "PASS" if ok else "FAIL"
        if ok:
            passed += 1
        else:
            failed += 1

        print(f"[{status}] {case['id']} ({case['category']})")
        if not ok:
            for issue in issues:
                print(f"       - {issue}")

    total = passed + failed
    score = (passed / total * 100.0) if total else 0.0
    print("\n=== Scorecard ===")
    for category in sorted(by_category):
        outcomes = by_category[category]
        print(f"  {category}: {sum(outcomes)}/{len(outcomes)} passed")
    print(f"\nTotal: {passed}/{total} passed ({score:.1f}%), {failed} failed")

    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
