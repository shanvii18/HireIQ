"""Create the first placement-coordinator account (there is no public staff sign-up).

Usage (from the project root, with MONGODB_URI in .env):
    python -m scripts.create_user --name "T&P Cell" --email tnp@college.edu

The password is asked for interactively, so it never lands in shell history.
"""

from __future__ import annotations

import argparse
import getpass
import sys

from pydantic import ValidationError

from backend.auth_schemas import StaffCreate
from backend.db import ensure_indexes, get_db
from backend.repositories import users


def main() -> int:
    parser = argparse.ArgumentParser(description="Create a coordinator account.")
    parser.add_argument("--name", required=True)
    parser.add_argument("--email", required=True)
    args = parser.parse_args()

    password = getpass.getpass("Password (min 8 chars): ")
    if password != getpass.getpass("Repeat password: "):
        print("Passwords do not match.", file=sys.stderr)
        return 1
    try:
        data = StaffCreate(name=args.name, email=args.email, password=password, role="coordinator")
    except ValidationError as exc:
        print(exc, file=sys.stderr)
        return 1

    db = get_db()
    ensure_indexes(db)
    try:
        user = users.create_staff(db, data, company_oid=None)
    except users.EmailTakenError as exc:
        print(exc, file=sys.stderr)
        return 1
    print(f"Created coordinator {user['email']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
