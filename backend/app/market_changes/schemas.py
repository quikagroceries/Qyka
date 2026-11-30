import uuid

from pydantic import BaseModel, Field, field_validator


class RequestMarketChangeIn(BaseModel):
    market_id: uuid.UUID
    reason: str = Field(..., max_length=500)

    @field_validator("reason")
    @classmethod
    def _reason(cls, v: str) -> str:
        v = " ".join(v.split())
        if len(v) < 5:
            raise ValueError("Tell us briefly why (at least a few words)")
        return v


class DecisionIn(BaseModel):
    note: str | None = Field(default=None, max_length=500)
