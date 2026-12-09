"""Original resume PDFs in S3-compatible object storage (optional).

Works with any S3 API through boto3, chosen by environment:
- production: Supabase Storage's S3 endpoint (free tier, no card)
- development: LocalStack (http://localhost:4566) or moto in tests

If S3_BUCKET or the keys are missing, storage is off: only resume *text* is
kept (as before) and nothing here is called. PDFs are private; recruiters get
a short-lived signed URL, never a public link.
"""

from __future__ import annotations

import logging
import os
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

logger = logging.getLogger(__name__)

URL_TTL_SECONDS = 300  # a signed link works for 5 minutes


@dataclass(frozen=True)
class StorageSettings:
    bucket: str
    access_key: str
    secret_key: str
    region: str
    endpoint_url: str | None  # None = real AWS S3; set for Supabase / LocalStack

    @classmethod
    def from_env(cls) -> StorageSettings | None:
        bucket = os.getenv("S3_BUCKET", "").strip()
        key = os.getenv("S3_ACCESS_KEY_ID", "").strip()
        secret = os.getenv("S3_SECRET_ACCESS_KEY", "").strip()
        if not (bucket and key and secret):
            return None
        return cls(
            bucket=bucket,
            access_key=key,
            secret_key=secret,
            region=os.getenv("S3_REGION", "us-east-1"),
            endpoint_url=os.getenv("S3_ENDPOINT_URL") or None,
        )


class ResumeStore:
    """put / signed URL / delete for one PDF per student, keyed by user id."""

    def __init__(self, settings: StorageSettings, client: Any | None = None) -> None:
        self.bucket = settings.bucket
        if client is None:
            import boto3
            from botocore.config import Config

            client = boto3.client(
                "s3",
                endpoint_url=settings.endpoint_url,
                region_name=settings.region,
                aws_access_key_id=settings.access_key,
                aws_secret_access_key=settings.secret_key,
                # Path-style URLs and SigV4: what Supabase and LocalStack expect.
                config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
            )
        self.client = client

    @staticmethod
    def key(user_id: str) -> str:
        return f"resumes/{user_id}.pdf"

    def put(self, user_id: str, data: bytes) -> None:
        self.client.put_object(
            Bucket=self.bucket,
            Key=self.key(user_id),
            Body=data,
            ContentType="application/pdf",
        )

    def signed_url(self, user_id: str, ttl: int = URL_TTL_SECONDS) -> str:
        url: str = self.client.generate_presigned_url(
            "get_object",
            Params={
                "Bucket": self.bucket,
                "Key": self.key(user_id),
                "ResponseContentType": "application/pdf",
            },
            ExpiresIn=ttl,
        )
        return url

    def delete(self, user_id: str) -> None:
        self.client.delete_object(Bucket=self.bucket, Key=self.key(user_id))


@lru_cache(maxsize=1)
def get_store() -> ResumeStore | None:
    """The configured store, or None when storage is off."""
    settings = StorageSettings.from_env()
    return ResumeStore(settings) if settings else None
