import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.media import require_our_image_url


class MessageIn(BaseModel):
    text: str | None = None
    image_url: str | None = None
    # Photos come only from the camera: the phone says when (required for any photo) and where (optional) it was taken.
    photo_taken_at: datetime | None = None
    photo_latitude: float | None = Field(default=None, ge=-90, le=90)
    photo_longitude: float | None = Field(default=None, ge=-180, le=180)
    photo_accuracy_m: float | None = Field(default=None, ge=0, le=100000)

    @field_validator("image_url")
    @classmethod
    def _image_is_ours(cls, v):
        return None if v in (None, "") else require_our_image_url(v)

    @model_validator(mode="after")
    def _require_something(self) -> "MessageIn":
        if not self.text and not self.image_url:
            raise ValueError("Message must have text or image_url")
        if self.image_url and self.photo_taken_at is None:
            raise ValueError("Photos must be taken with the camera at the time: no time was recorded for this one")
        has_place = (self.photo_latitude is not None, self.photo_longitude is not None)
        if any(has_place) and not all(has_place):
            raise ValueError("A photo's location needs both latitude and longitude")
        if not self.image_url and (self.photo_taken_at or any(has_place)):
            raise ValueError("Photo details can only go with a photo")
        return self


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    order_id: uuid.UUID
    sender_id: uuid.UUID
    text: str | None
    image_url: str | None
    created_at: datetime
    photo_taken_at: datetime | None = None
    photo_latitude: float | None = None
    photo_longitude: float | None = None
    photo_accuracy_m: float | None = None


class ConversationPartyOut(BaseModel):
    id: uuid.UUID
    full_name: str | None
    avatar_url: str | None = None


class ConversationLastMessageOut(BaseModel):
    text: str | None
    has_image: bool
    sender_id: uuid.UUID
    created_at: datetime


class ConversationOut(BaseModel):
    """One row of the messages inbox: an order's chat, from the point of view
    of whoever is asking (`other` is the person on the other end)."""

    order_id: uuid.UUID
    order_status: str
    market_name: str | None
    other: ConversationPartyOut | None
    last_message: ConversationLastMessageOut
    unread: int
