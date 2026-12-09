from collections.abc import Iterator
from typing import Any

import boto3
import pytest
import requests
from bson import ObjectId
from fastapi.testclient import TestClient
from moto import mock_aws

from backend import storage
from tests.test_recruiter import setup  # noqa: F401 - fixture
from tests.test_students import upload

BUCKET = "hireiq-test"


@pytest.fixture
def s3(monkeypatch: pytest.MonkeyPatch) -> Iterator[Any]:
    """In-memory S3 (moto) with the bucket created and storage switched on."""
    with mock_aws():
        monkeypatch.setenv("S3_BUCKET", BUCKET)
        monkeypatch.setenv("S3_ACCESS_KEY_ID", "test")
        monkeypatch.setenv("S3_SECRET_ACCESS_KEY", "test")
        monkeypatch.setenv("S3_REGION", "us-east-1")
        monkeypatch.delenv("S3_ENDPOINT_URL", raising=False)
        client = boto3.client("s3", region_name="us-east-1")
        client.create_bucket(Bucket=BUCKET)
        storage.get_store.cache_clear()
        yield client
        storage.get_store.cache_clear()


def test_storage_is_off_without_settings() -> None:
    storage.get_store.cache_clear()
    assert storage.get_store() is None


def test_upload_keeps_pdf_and_delete_removes_it(client: TestClient, s3: Any) -> None:
    meta = upload(client).json()
    assert meta["pdf_stored"] is True
    user_id = client.get("/auth/me").json()["id"]
    obj = s3.get_object(Bucket=BUCKET, Key=f"resumes/{user_id}.pdf")
    assert obj["ContentType"] == "application/pdf"
    assert obj["Body"].read().startswith(b"%PDF")

    assert client.delete("/students/me/resume").status_code == 204
    assert s3.list_objects_v2(Bucket=BUCKET).get("KeyCount", 0) == 0


def test_without_storage_only_text_is_kept(client: TestClient) -> None:
    assert upload(client).json()["pdf_stored"] is False


def test_storage_failure_still_saves_text(
    client: TestClient, s3: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    def broken(*_: Any) -> None:
        raise RuntimeError("storage down")

    monkeypatch.setattr(storage.ResumeStore, "put", broken)
    res = upload(client)
    assert res.status_code == 200 and res.json()["pdf_stored"] is False


def test_signed_url_downloads_the_pdf(s3: Any) -> None:
    store = storage.get_store()
    assert store is not None
    store.put("abc", b"%PDF-1.4 test")
    url = store.signed_url("abc", ttl=60)
    assert "X-Amz-Signature" in url and "X-Amz-Expires=60" in url
    # Inside the s3 fixture's mock_aws, moto also answers plain HTTP via `requests`.
    assert requests.get(url, timeout=5).content == b"%PDF-1.4 test"


def test_recruiter_link_only_for_eligible_candidates(
    anon_client: TestClient, setup: dict[str, Any], db: Any, s3: Any  # noqa: F811
) -> None:
    store = storage.get_store()
    assert store is not None
    for name in ("Rohan Mehta", "Low Cgpa"):
        student = db.users.find_one({"name": name})
        store.put(str(student["_id"]), b"%PDF-1.4")
        db.resumes.update_one({"user_id": ObjectId(student["_id"])}, {"$set": {"pdf_stored": True}})

    base = f"/recruiter/openings/{setup['opening']}/candidates"
    rohan = db.users.find_one({"name": "Rohan Mehta"})["_id"]
    ok = anon_client.get(f"{base}/{rohan}/resume", headers=setup["recruiter"])
    assert ok.status_code == 200 and ok.json()["expires_in"] == storage.URL_TTL_SECONDS

    low = db.users.find_one({"name": "Low Cgpa"})["_id"]
    assert anon_client.get(f"{base}/{low}/resume", headers=setup["recruiter"]).status_code == 404

    shortlist = anon_client.get(
        f"/recruiter/openings/{setup['opening']}/shortlist", headers=setup["recruiter"]
    ).json()
    flags = {c["name"]: c["has_pdf"] for c in shortlist["top"]}
    assert flags["Rohan Mehta"] is True and flags["Priya Shah"] is False
