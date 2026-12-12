"""Create an admin account: python -m app.create_admin --name "Nama" --email admin@contoh.com

The password is asked interactively so it does not end up in shell history.
"""

import argparse
import asyncio
from getpass import getpass

from pydantic import ValidationError
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import RegisterInput
from app.db import User, get_engine
from app.migrations import upgrade_database
from app.security import hash_password


async def create_admin(name: str, email: str, password: str) -> None:
    # Reuse the registration rules; the role given here is replaced with admin below.
    data = RegisterInput(name=name, email=email, password=password, role="general")
    await upgrade_database()
    try:
        async with AsyncSession(get_engine()) as session:
            session.add(
                User(name=data.name, email=data.email, password_hash=hash_password(data.password), role="admin")
            )
            await session.commit()
    finally:
        await get_engine().dispose()


def main() -> None:
    parser = argparse.ArgumentParser(description="Buat akun admin")
    parser.add_argument("--name", required=True)
    parser.add_argument("--email", required=True)
    args = parser.parse_args()
    password = getpass("Kata sandi (minimal 8 karakter): ")
    if password != getpass("Ulangi kata sandi: "):
        raise SystemExit("Kata sandi tidak sama.")
    try:
        asyncio.run(create_admin(args.name, args.email, password))
    except ValidationError as exc:
        fields = ", ".join(str(error["loc"][0]) for error in exc.errors())
        raise SystemExit(f"Isian tidak valid: {fields}") from None
    except IntegrityError:
        raise SystemExit("Email sudah terdaftar.") from None
    print("Akun admin dibuat.")


if __name__ == "__main__":
    main()
