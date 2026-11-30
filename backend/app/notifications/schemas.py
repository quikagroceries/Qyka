from typing import Literal
import uuid
from datetime import datetime

from pydantic import BaseModel, Field, ConfigDict


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    order_id: uuid.UUID | None
    kind: str
    message: str
    is_read: bool
    created_at: datetime


class PushTokenIn(BaseModel):
    # "ExponentPushToken[...]" from expo-notifications' getExpoPushTokenAsync.
    token: str = Field(..., min_length=10, max_length=255, pattern=r"^Expo(nent)?PushToken\[.+\]$")
    app: Literal["qyka", "hub"]
    platform: Literal["android", "ios"]


class PushTokenOutIn(BaseModel):
    token: str = Field(..., min_length=10, max_length=255)
