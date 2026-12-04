"""Property tests for RequestDeduper (refinements design section 4).

**Validates: Requirements 2.4**
"""

from __future__ import annotations

import asyncio

from hypothesis import given, settings
from hypothesis import strategies as st

from app.pipeline.request_dedupe import RequestDeduper, fingerprint


@settings(max_examples=40, deadline=None)
@given(keys=st.lists(st.sampled_from(list("abcdef")), min_size=0, max_size=30), bound=st.integers(1, 4))
def test_property_execution_count_equals_distinct_fingerprints_and_bound_holds(keys, bound):
    executions: dict[str, int] = {}
    state = {"active": 0, "max": 0}

    async def go():
        sem = asyncio.Semaphore(bound)
        deduper = RequestDeduper()

        def factory(key):
            async def call():
                async with sem:
                    executions[key] = executions.get(key, 0) + 1
                    state["active"] += 1
                    state["max"] = max(state["max"], state["active"])
                    await asyncio.sleep(0)
                    state["active"] -= 1
                    return key.upper()
            return call

        results = await asyncio.gather(
            *(deduper.run(fingerprint("stage", k), factory(k)) for k in keys)
        )
        return results

    results = asyncio.run(go())
    assert results == [k.upper() for k in keys]
    assert sum(executions.values()) == len(set(keys))
    assert all(v == 1 for v in executions.values())
    assert state["max"] <= bound


def test_completed_result_is_reused_by_later_duplicates():
    calls = {"n": 0}

    async def go():
        deduper = RequestDeduper()

        async def call():
            calls["n"] += 1
            return "x"

        a = await deduper.run("k", call)
        b = await deduper.run("k", call)
        return a, b, deduper.hits, deduper.misses

    assert asyncio.run(go()) == ("x", "x", 1, 1)
    assert calls["n"] == 1


def test_fingerprint_differs_by_stage_and_payload():
    assert fingerprint("A", "x") != fingerprint("B", "x")
    assert fingerprint("A", "x") != fingerprint("A", "y")
    assert fingerprint("A", "x") == fingerprint("A", "x")
