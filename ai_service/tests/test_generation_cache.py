import asyncio
import os
import sys
from pathlib import Path

import pytest
from unittest.mock import patch
from fastapi import BackgroundTasks, HTTPException

# Preserve environment state while importing api with dummy configuration.
_dummy_env = {
    "GEMINI_API_KEY": "dummy_gemini_key",
    "GROQ_API_KEY": "dummy_groq_key",
    "CLOUDINARY_CLOUD_NAME": "dummy_cloud",
    "CLOUDINARY_API_KEY": "dummy_key",
    "CLOUDINARY_API_SECRET": "dummy_secret",
}
_original_env = {key: os.environ.get(key) for key in _dummy_env}

for key, value in _dummy_env.items():
    os.environ.setdefault(key, value)

try:
    import api
finally:
    for key, value in _original_env.items():
        if value is None:
            os.environ.pop(key, None)
        else:
            os.environ[key] = value

backend_dir = Path(__file__).resolve().parent.parent / "backend"
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))
from cachetools import TTLCache
from backend import config
from backend.api.v1.endpoints import lessons as lessons_endpoint
from backend.services import job_tracker
from backend.services.job_tracker import active_jobs


@pytest.fixture(autouse=True)
def clear_generation_caches(monkeypatch):
    api.generation_cache.clear()
    api.job_status.clear()
    active_jobs.clear()

    async def allow_lesson_rate_limit(request, category="interactive"):
        return None

    monkeypatch.setitem(
        api.generate_lesson.__globals__,
        "enforce_rate_limit",
        allow_lesson_rate_limit,
    )

    yield

    api.generation_cache.clear()
    api.job_status.clear()
    active_jobs.clear()


def make_request(**overrides):
    values = {
        "course": "Python",
        "topic": "Asyncio cache regression",
        "celebrity": "Modi",
        "language": "English",
        "voice_id": "voice-a",
        "gender": "male",
        "speech_rate": "+0%",
        "speech_pitch": "+0Hz",
        "preferences": {
            "explanation_type": "concise",
            "focus_area": "asyncio",
        },
    }
    values.update(overrides)
    return api.LessonRequest(**values)


def generate(req):
    return asyncio.run(api.generate_lesson(req, BackgroundTasks(), request=None))


def test_identical_requests_reuse_cached_job():
    first = generate(make_request())
    second = generate(make_request())

    assert first["cached"] is False
    assert second["cached"] is True
    assert second["jobId"] == first["jobId"]


def test_nested_preferences_are_canonicalized_for_cache_key():
    first = generate(
        make_request(
            preferences={
                "explanation_type": "concise",
                "focus_area": "asyncio",
            }
        )
    )
    second = generate(
        make_request(
            preferences={
                "focus_area": "asyncio",
                "explanation_type": "concise",
            }
        )
    )

    assert second["cached"] is True
    assert second["jobId"] == first["jobId"]


def test_empty_preferences_reuse_cached_job():
    first = generate(make_request(preferences=None))
    second = generate(make_request(preferences={}))
    third = generate(make_request(preferences={"focus_area": None}))

    assert first["cached"] is False
    assert second["cached"] is True
    assert third["cached"] is True
    assert second["jobId"] == first["jobId"]
    assert third["jobId"] == first["jobId"]


def test_meaningful_preferences_create_distinct_jobs():
    first = generate(make_request(preferences={}))
    second = generate(make_request(preferences={"focus_area": "asyncio"}))

    assert first["cached"] is False
    assert second["cached"] is False
    assert second["jobId"] != first["jobId"]


def test_max_active_jobs_returns_503_when_limit_reached():
    generate(make_request(topic="Job 1"))
    generate(make_request(topic="Job 2"))

    with pytest.raises(HTTPException) as exc_info:
        generate(make_request(topic="Job 3"))

    assert exc_info.value.status_code == 503
    assert "busy" in exc_info.value.detail.lower()


@pytest.mark.parametrize(
    "change",
    [
        {"voice_id": "voice-b"},
        {"gender": "female"},
        {"speech_rate": "+15%"},
        {"speech_pitch": "+5Hz"},
        {
            "preferences": {
                "explanation_type": "detailed",
                "focus_area": "asyncio",
            }
        },
    ],
)
def test_output_affecting_options_create_distinct_jobs(change):
    first = generate(make_request())
    second = generate(make_request(**change))

    assert first["cached"] is False
    assert second["cached"] is False
    assert second["jobId"] != first["jobId"]


def test_real_generation_failure_clears_cache_and_allows_retry():
    first = generate(make_request())
    failed_job_id = first["jobId"]

    assert first["cached"] is False
    assert any(value == failed_job_id for value in api.generation_cache.values())

    # Simulate both script-generation providers failing.
    with (
        patch.object(
            api.gemini_client.models,
            "generate_content",
            side_effect=RuntimeError("Gemini unavailable"),
        ),
        patch.object(
            api.groq_client.chat.completions,
            "create",
            side_effect=RuntimeError("Groq unavailable"),
        ),
    ):
        asyncio.run(api.process_lesson(make_request(), failed_job_id))

    assert api.job_status[failed_job_id]["status"] == "failed"
    assert not any(value == failed_job_id for value in api.generation_cache.values())

    retry = generate(make_request())
    assert retry["cached"] is False
    assert retry["jobId"] != failed_job_id


def test_force_regeneration_does_not_replace_normal_cache_entry():
    normal = generate(make_request())
    forced = asyncio.run(
        api.generate_lesson(
            make_request(),
            BackgroundTasks(),
            request=None,
            force=True,
        )
    )
    cached = generate(make_request())

    assert forced["cached"] is False
    assert forced["jobId"] != normal["jobId"]
    assert cached["cached"] is True
    assert cached["jobId"] == normal["jobId"]


def test_long_topic_truncates_base_filename_and_cache():
    long_topic = "A" * 200
    req = make_request(topic=long_topic)

    # First request: generates a new job and filename
    result = generate(req)
    assert result["cached"] is False

    job_id = result["jobId"]
    assert job_id.startswith("A" * 81 + "_")
    assert not job_id.startswith("A" * 82)
    assert len(job_id) == 113
    assert result["filename"] == f"{job_id}.mp4"

    # Cached request: reuses the truncated base_filename
    cached_result = generate(req)
    assert cached_result["cached"] is True
    assert cached_result["jobId"] == job_id
    assert cached_result["filename"] == f"{job_id}.mp4"

    # Forced regeneration: also produces truncated filename
    forced_result = asyncio.run(
        api.generate_lesson(req, BackgroundTasks(), request=None, force=True)
    )
    assert forced_result["cached"] is False
    assert forced_result["jobId"] != job_id
    assert forced_result["jobId"].startswith("A" * 81 + "_")
    assert not forced_result["jobId"].startswith("A" * 82)
    assert len(forced_result["jobId"]) == 113


def test_compute_cache_key_changes_with_generation_revision(monkeypatch):
    req = make_request()
    monkeypatch.setattr(config, "LESSON_CACHE_REVISION", "1")
    rev1_default = api.compute_cache_key(req)
    rev1_repeat = api.compute_cache_key(req)
    rev1_explicit = api.compute_cache_key(req, revision="1")
    rev2_explicit = api.compute_cache_key(req, revision="2")

    assert rev1_default == rev1_repeat == rev1_explicit
    assert rev1_explicit != rev2_explicit

    monkeypatch.setattr(config, "LESSON_CACHE_REVISION", "2")
    assert api.compute_cache_key(req) == rev2_explicit


@pytest.mark.parametrize("blank_revision", ["", "   ", "\t"])
def test_compute_cache_key_blank_revision_uses_default(monkeypatch, blank_revision):
    req = make_request()
    monkeypatch.setattr(config, "LESSON_CACHE_REVISION", blank_revision)

    assert api.compute_cache_key(req) == api.compute_cache_key(
        req,
        revision=config.DEFAULT_LESSON_CACHE_REVISION,
    )
    assert api.compute_cache_key(req, revision=blank_revision) == api.compute_cache_key(
        req,
        revision=config.DEFAULT_LESSON_CACHE_REVISION,
    )


def test_revision_change_generates_new_job_then_hits_cache(monkeypatch):
    req = make_request()
    monkeypatch.setattr(config, "LESSON_CACHE_REVISION", "1")

    # Seed an existing entry from revision 1
    old_job_id = "old_rev1_job"
    old_cache_key = api.compute_cache_key(req, revision="1")
    api.generation_cache[old_cache_key] = old_job_id
    api.job_status.set_active(old_job_id, {"status": "ready"})
    api.job_status.finish(old_job_id)

    # Confirm revision 1 still hits the seeded entry
    rev1_hit = generate(req)
    assert rev1_hit["cached"] is True
    assert rev1_hit["jobId"] == old_job_id

    # Switch to revision 2: first request misses and queues one new job,
    # second request hits the revision 2 cache entry.
    monkeypatch.setattr(config, "LESSON_CACHE_REVISION", "2")
    rev2_miss = generate(req)
    rev2_hit = generate(req)

    assert rev2_miss["cached"] is False
    assert rev2_miss["jobId"] != old_job_id
    assert rev2_hit["cached"] is True
    assert rev2_hit["jobId"] == rev2_miss["jobId"]

    # Existing revision 1 job remains accessible by ID
    assert api.get_job_status(old_job_id)["status"] == "ready"
    assert api.generation_cache[old_cache_key] == old_job_id


def test_old_revision_cache_entry_expires_normally(monkeypatch):
    req = make_request()
    fake_time = [0]
    test_cache = TTLCache(maxsize=100, ttl=10, timer=lambda: fake_time[0])
    monkeypatch.setattr(job_tracker, "generation_cache", test_cache)
    monkeypatch.setattr(lessons_endpoint, "generation_cache", test_cache)
    monkeypatch.setattr(api, "generation_cache", test_cache)

    old_job_id = "expiring_rev1_job"
    old_cache_key = api.compute_cache_key(req, revision="1")
    test_cache[old_cache_key] = old_job_id
    api.job_status.set_active(old_job_id, {"status": "ready"})
    api.job_status.finish(old_job_id)

    monkeypatch.setattr(config, "LESSON_CACHE_REVISION", "2")
    fake_time[0] = 6
    new_job = generate(req)
    assert new_job["cached"] is False
    new_cache_key = api.compute_cache_key(req, revision="2")

    # Before TTL elapses, both entries are present
    assert old_cache_key in test_cache
    assert new_cache_key in test_cache

    # After old entry's TTL elapses, old entry expires normally while the newer
    # revision entry remains cached and the old job remains accessible by ID.
    fake_time[0] = 11
    assert old_cache_key not in test_cache
    assert new_cache_key in test_cache
    assert generate(req)["cached"] is True
    assert api.get_job_status(old_job_id)["status"] == "ready"
