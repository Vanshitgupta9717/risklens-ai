from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.database.session import Base, get_db
from app.security import Identity, auth_client, current_identity

router = APIRouter(prefix="/api")


class DeleteAccount(BaseModel):
    confirmation: Literal["DELETE"]


@router.delete("/account", status_code=204)
def delete_account(
    payload: DeleteAccount,
    identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
):
    admin = auth_client(admin=True)  # Fail closed before deleting any local data.
    # Delete only tables in the verified subject's physical namespace.
    for table in reversed(Base.metadata.sorted_tables):
        db.execute(delete(table))
    try:
        admin.auth.admin.delete_user(identity.subject)
    except Exception:
        db.rollback()
        raise HTTPException(503, "Account deletion unavailable") from None
    db.commit()
