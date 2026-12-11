"""The registration form an agent, rider or hub shopkeeper fills in, and the rules for sending it in.

Two stages, deliberately different:

* SAVING a draft is forgiving: any subset of fields, half-typed, is fine
  (the app autosaves as people type). Only the shape and sizes are checked.
* SUBMITTING is strict: every rule below, mirroring the mobile app's own
  validation (src/components/agent/*) so the server never trusts the client to
  have checked. Errors come back keyed by field so the app can highlight them.

Photos are never in the form as links. Each is the id of a kyc_uploads row
(see app/kyc): private, owned by the applicant, and confirmed as uploaded.
Keep the vehicle photo lists below in step with ANGLES in
mobile .../RiderRegistration.tsx, and STALL_ANGLES with
mobile/qyka_shopkeeper .../HubRegistration.tsx.
"""

import hashlib
import json
import re
import uuid
from datetime import date

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.core.enums import ApplicationKind, KycPurpose
from app.kyc.models import KycUpload

SHORT = 120
LONG = 500


class _Loose(BaseModel):
    # Unknown keys are dropped, not rejected: the form evolves with the app.
    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)


class GuarantorIn(_Loose):
    name: str | None = Field(default=None, max_length=SHORT)
    phone: str | None = Field(default=None, max_length=30)
    relationship: str | None = Field(default=None, max_length=SHORT)
    address: str | None = Field(default=None, max_length=LONG)
    address_proof: str | None = Field(default=None, max_length=40)


class AgreementsIn(_Loose):
    engagement: bool | None = None
    payment: bool | None = None   # agents: orders and payment
    job: bool | None = None       # riders: how a delivery works
    custody: bool | None = None   # shopkeepers: keeping other people's goods
    conduct: bool | None = None


class SignatureIn(_Loose):
    name: str | None = Field(default=None, max_length=SHORT)
    date: str | None = Field(default=None, max_length=20)
    agree_all: bool | None = None


class EmergencyIn(_Loose):
    name: str | None = Field(default=None, max_length=SHORT)
    phone: str | None = Field(default=None, max_length=30)
    relationship: str | None = Field(default=None, max_length=SHORT)


class VehicleIn(_Loose):
    type: str | None = Field(default=None, max_length=20)
    plate: str | None = Field(default=None, max_length=20)
    licence_number: str | None = Field(default=None, max_length=40)
    licence_photo: str | None = Field(default=None, max_length=40)
    papers_photo: str | None = Field(default=None, max_length=40)
    # angle name -> upload id
    photos: dict[str, str] = Field(default_factory=dict, max_length=20)


class StallIn(_Loose):
    """Shopkeepers only: the stall that would become the hub."""
    name: str | None = Field(default=None, max_length=SHORT)
    goods: str | None = Field(default=None, max_length=SHORT)       # what they sell
    location: str | None = Field(default=None, max_length=LONG)     # where in the market: line, section, landmark
    years: str | None = Field(default=None, max_length=20)          # how long they've traded there
    storage: str | None = Field(default=None, max_length=LONG)      # where orders would wait, kept safe and dry
    # angle name -> upload id
    photos: dict[str, str] = Field(default_factory=dict, max_length=10)


class BankIn(_Loose):
    bank_code: str | None = Field(default=None, max_length=20)
    bank_name: str | None = Field(default=None, max_length=SHORT)
    account_number: str | None = Field(default=None, max_length=20)
    account_name: str | None = Field(default=None, max_length=SHORT)


class FormIn(_Loose):
    """Every field optional: this is a draft. One model for both kinds; the
    rider-only parts are simply absent on an agent's form."""

    full_name: str | None = Field(default=None, max_length=SHORT)
    phone: str | None = Field(default=None, max_length=30)
    email: str | None = Field(default=None, max_length=254)
    address: str | None = Field(default=None, max_length=LONG)
    address_proof: str | None = Field(default=None, max_length=40)
    nin: str | None = Field(default=None, max_length=20)
    id_document: str | None = Field(default=None, max_length=40)
    selfie: str | None = Field(default=None, max_length=40)
    market_id: str | None = Field(default=None, max_length=40)   # agent's market / rider's hub market / shopkeeper's stall market
    guarantors: list[GuarantorIn] = Field(default_factory=list, max_length=2)
    agreements: AgreementsIn = Field(default_factory=AgreementsIn)
    signature: SignatureIn = Field(default_factory=SignatureIn)
    # rider only
    emergency_contact: EmergencyIn = Field(default_factory=EmergencyIn)
    vehicle: VehicleIn = Field(default_factory=VehicleIn)
    areas: str | None = Field(default=None, max_length=LONG)
    bank: BankIn = Field(default_factory=BankIn)
    # shopkeeper only
    stall: StallIn = Field(default_factory=StallIn)

    @model_validator(mode="after")
    def _two_guarantor_slots(self):
        while len(self.guarantors) < 2:
            self.guarantors.append(GuarantorIn())
        return self


# --- the rules ------------------------------------------------------------------------------

_NG_MOBILE = re.compile(r"^[789][01]\d{8}$")
_EMAIL = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")
_NIN = re.compile(r"^\d{11}$")
_ACCOUNT = re.compile(r"^\d{10}$")
_PLATE = re.compile(r"^[A-Za-z0-9\- ]{5,12}$")
# A Nigerian (FRSC) driver's licence number: 12 letters and digits, like ABC12345DE67 (spaces/dashes ignored).
_LICENCE = re.compile(r"^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{12}$")


def licence_ok(value: str | None) -> bool:
    return bool(value) and bool(_LICENCE.match(re.sub(r"[\s\-]", "", value).upper()))
_DATE = re.compile(r"^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2}|\d{4})$")

VEHICLES = {"bicycle": False, "motorbike": True, "keke": True, "car": True}   # type -> motorised

# Photos required per vehicle (must match the mobile app's ANGLES lists).
_BASE = ["front", "back", "left", "right"]
ANGLES: dict[str, list[str]] = {
    "car": _BASE + ["frontLeft", "backRight", "plate", "tyre", "dash", "front-seats", "back-seat", "boot"],
    "motorbike": _BASE + ["frontLeft", "backRight", "plate", "dash", "box"],
    "keke": _BASE + ["frontLeft", "backRight", "plate", "cabin", "driver"],
    "bicycle": _BASE + ["carrier"],
}
# The stall photos a hub applicant takes (must match the Qyka Hub app's list).
STALL_ANGLES = ["front", "inside"]
YEARS = {"<1", "1-3", "3-5", "5+"}


def ng_phone(value: str | None) -> str | None:
    """+234XXXXXXXXXX for anything that is a real-looking Nigerian mobile
    (written as 10 digits, 0 + 10 digits, or +234 + 10 digits), else None."""
    digits = re.sub(r"\D", "", value or "")
    if digits.startswith("234") and len(digits) == 13:
        digits = digits[3:]
    elif digits.startswith("0") and len(digits) == 11:
        digits = digits[1:]
    return "+234" + digits if _NG_MOBILE.match(digits) else None


def parse_date(value: str | None) -> date | None:
    m = _DATE.match((value or "").strip())
    if not m:
        return None
    day, month = int(m.group(1)), int(m.group(2))
    year = 2000 + int(m.group(3)) if len(m.group(3)) == 2 else int(m.group(3))
    try:
        return date(year, month, day)
    except ValueError:
        return None


def _same_name(a: str, b: str) -> bool:
    norm = lambda v: re.sub(r"\s+", " ", v.strip()).lower()  # noqa: E731
    return norm(a) == norm(b)


def _upload(errors: dict, key: str, value: str | None, purpose: KycPurpose, uploads: dict, owner: uuid.UUID, missing: str) -> None:
    """The field must be an upload of this person's, of the right kind, that
    finished. (A foreign or unconfirmed id gets the same message as a missing
    one: nothing to learn about other people's uploads.)"""
    if not value:
        errors[key] = missing
        return
    try:
        row: KycUpload | None = uploads.get(uuid.UUID(value))
    except ValueError:
        row = None
    if row is None or row.user_id != owner or row.purpose is not purpose or row.confirmed_at is None:
        errors[key] = missing


def upload_ids(form: FormIn) -> list[uuid.UUID]:
    """Every upload id mentioned in the form (malformed ones are ignored here
    and fail validation later)."""
    raw = [form.address_proof, form.id_document, form.selfie, form.vehicle.licence_photo, form.vehicle.papers_photo]
    raw += [g.address_proof for g in form.guarantors] + list(form.vehicle.photos.values())
    raw += list(form.stall.photos.values())
    out = []
    for r in raw:
        try:
            if r:
                out.append(uuid.UUID(r))
        except ValueError:
            pass
    return out


def validate_for_submit(
    kind: ApplicationKind, form: FormIn, *, uploads: dict, owner: uuid.UUID, own_phone: str | None
) -> dict[str, str]:
    """Every problem with the form, keyed by field ({} means good to send).
    Guarantor fields are g1_name, g2_phone, ... ; agreements are agree_<name>."""
    e: dict[str, str] = {}
    req = "Required"

    if not form.full_name:
        e["full_name"] = req
    applicant_phone = ng_phone(form.phone)
    if not form.phone:
        e["phone"] = req
    elif applicant_phone is None:
        e["phone"] = "Enter a valid Nigerian mobile number"
    elif ng_phone(own_phone) and applicant_phone != ng_phone(own_phone):
        e["phone"] = "This is the number you signed in with"
    if not form.email:
        e["email"] = req
    elif not _EMAIL.match(form.email):
        e["email"] = "That doesn't look like an email address"
    if not form.address:
        e["address"] = req
    _upload(e, "address_proof", form.address_proof, KycPurpose.ADDRESS_PROOF, uploads, owner,
            "Add a photo of a utility bill, or a picture that shows your address")
    if not form.nin:
        e["nin"] = req
    elif not _NIN.match(form.nin):
        e["nin"] = "A NIN is exactly 11 digits"
    _upload(e, "id_document", form.id_document, KycPurpose.ID_DOCUMENT, uploads, owner,
            "Add a photo of your NIN card or slip, driver's licence or voter's card")
    _upload(e, "selfie", form.selfie, KycPurpose.SELFIE, uploads, owner, "Take a recent selfie")

    # The market (agents) or the hub's market (riders).
    try:
        if not form.market_id:
            raise ValueError
        uuid.UUID(form.market_id)
    except ValueError:
        e["market_id"] = {
            ApplicationKind.AGENT: "Choose the market you'll shop in",
            ApplicationKind.RIDER: "Choose the hub you'll collect from",
            ApplicationKind.SHOPKEEPER: "Choose the market your stall is in",
        }[kind]

    # Guarantors: two different people, neither is the applicant.
    g_phones = [ng_phone(g.phone) for g in form.guarantors]
    for i, g in enumerate(form.guarantors, start=1):
        k = f"g{i}_"
        if not g.name:
            e[k + "name"] = req
        if not g.phone:
            e[k + "phone"] = req
        elif g_phones[i - 1] is None:
            e[k + "phone"] = "Enter a valid Nigerian mobile number"
        if not g.relationship:
            e[k + "relationship"] = req
        if not g.address:
            e[k + "address"] = req
        _upload(e, k + "address_proof", g.address_proof, KycPurpose.GUARANTOR_ADDRESS_PROOF, uploads, owner,
                "Add a photo of their utility bill, or a picture that shows their address")
    if g_phones[0] and g_phones[0] == g_phones[1]:
        e["g2_phone"] = "Your two guarantors need different numbers"
    own = {p for p in (applicant_phone, ng_phone(own_phone)) if p}
    for i in (1, 2):
        if g_phones[i - 1] and g_phones[i - 1] in own:
            e[f"g{i}_phone"] = "This is your own number. Use your guarantor's"

    # Terms: each accepted on its own.
    agreements = {
        ApplicationKind.AGENT: ("engagement", "payment", "conduct"),
        ApplicationKind.RIDER: ("engagement", "job", "conduct"),
        ApplicationKind.SHOPKEEPER: ("engagement", "custody", "conduct"),
    }[kind]
    for name in agreements:
        if not getattr(form.agreements, name):
            e[f"agree_{name}"] = "Please accept to continue"

    # Signature: your full name, a real date, and the final tick.
    if not form.signature.name:
        e["signature"] = req
    elif form.full_name and not _same_name(form.signature.name, form.full_name):
        e["signature"] = "Type your full name exactly as you wrote it on the first page"
    if not form.signature.date:
        e["date"] = req
    elif parse_date(form.signature.date) is None:
        e["date"] = "Use dd/mm/yy, like 26/11/26"
    if not form.signature.agree_all:
        e["agree_all"] = "Please confirm to submit"

    if kind is ApplicationKind.RIDER:
        _validate_rider_extras(e, form, uploads, owner)
    if kind is ApplicationKind.SHOPKEEPER:
        _validate_stall(e, form, uploads, owner)
    return e


def _validate_stall(e: dict, form: FormIn, uploads: dict, owner: uuid.UUID) -> None:
    req = "Required"
    st = form.stall
    if not st.name:
        e["stall_name"] = "What's your stall or shop called? (Your own name is fine)"
    if not st.goods:
        e["stall_goods"] = "Tell us what you sell"
    if not st.location:
        e["stall_location"] = "Tell us where your stall is in the market"
    if st.years not in YEARS:
        e["stall_years"] = "Choose how long you've traded there"
    if not st.storage:
        e["stall_storage"] = req
    for angle in STALL_ANGLES:
        bad: dict = {}
        _upload(bad, angle, st.photos.get(angle), KycPurpose.STALL_PHOTO, uploads, owner, "x")
        if bad:
            e["stall_photos"] = "Take a photo of the front of your stall and one inside"
            break


def _validate_rider_extras(e: dict, form: FormIn, uploads: dict, owner: uuid.UUID) -> None:
    req = "Required"
    ec = form.emergency_contact
    if not ec.name:
        e["emergency_name"] = req
    if not ec.phone:
        e["emergency_phone"] = req
    elif ng_phone(ec.phone) is None:
        e["emergency_phone"] = "Enter a valid Nigerian mobile number"
    if not ec.relationship:
        e["emergency_relationship"] = req

    v = form.vehicle
    if v.type not in VEHICLES:
        e["vehicle"] = "Choose how you'll ride"
    else:
        if VEHICLES[v.type]:
            if not v.plate:
                e["plate"] = req
            elif not _PLATE.match(v.plate):
                e["plate"] = "Enter the plate number as it appears on the vehicle"
            if not v.licence_number:
                e["licence_number"] = req
            elif not licence_ok(v.licence_number):
                e["licence_number"] = "A driver's licence number is 12 letters and numbers, like ABC12345DE67"
            _upload(e, "licence_photo", v.licence_photo, KycPurpose.DRIVERS_LICENCE, uploads, owner,
                    "Add a photo of your driver's licence")
            _upload(e, "papers_photo", v.papers_photo, KycPurpose.VEHICLE_PAPERS, uploads, owner,
                    "Add a photo of the vehicle papers")
        for angle in ANGLES[v.type]:
            bad: dict = {}
            _upload(bad, angle, v.photos.get(angle), KycPurpose.VEHICLE_PHOTO, uploads, owner, "x")
            if bad:
                e["vehicle_photos"] = "Take a photo from every angle shown"
                break

    if not form.areas:
        e["areas"] = "Tell us the areas you can deliver to"
    b = form.bank
    if not (b.bank_code or b.bank_name):
        e["bank"] = req
    if not b.account_number:
        e["account_number"] = req
    elif not _ACCOUNT.match(b.account_number):
        e["account_number"] = "An account number is exactly 10 digits"
    if not b.account_name:
        e["account_name"] = req


def summary_fields(kind: ApplicationKind, form: FormIn) -> dict:
    """The plaintext columns kept beside the encrypted form, so admin lists
    can show and filter without decrypting anything."""
    market = None
    try:
        market = uuid.UUID(form.market_id) if form.market_id else None
    except ValueError:
        pass
    return {
        "full_name": form.full_name or None,
        "phone": ng_phone(form.phone),
        "market_id": market,
        "area": (form.areas or None) if kind is ApplicationKind.RIDER else (form.stall.name or None) if kind is ApplicationKind.SHOPKEEPER else None,
        "vehicle": form.vehicle.type if kind is ApplicationKind.RIDER else None,
    }


# --- what an admin can send back ----------------------------------------------------------
# The parts of a registration an admin can mark "fix this", in the order they appear in the app.
# The keys are the same ones validate_for_submit reports, so the app already knows which step
# and which field each one is. (Terms and the signature are left out: they're agreed, not checked.)

_COMMON_DETAILS = [
    ("full_name", "Full name"), ("email", "Email"), ("address", "Home address"),
    ("address_proof", "Proof of address photo"), ("nin", "NIN"), ("id_document", "ID photo"), ("selfie", "Selfie"),
]
_GUARANTORS = [
    (f"g{i}_{part}", f"Guarantor {i}: {label}")
    for i in (1, 2)
    for part, label in (("name", "name"), ("phone", "phone"), ("relationship", "relationship"),
                        ("address", "address"), ("address_proof", "proof of address photo"))
]

FLAGGABLE: dict[ApplicationKind, list[tuple[str, str]]] = {
    ApplicationKind.AGENT: _COMMON_DETAILS + [("market_id", "Market")] + _GUARANTORS,
    ApplicationKind.RIDER: _COMMON_DETAILS + [
        ("emergency_name", "Emergency contact: name"), ("emergency_phone", "Emergency contact: phone"),
        ("vehicle", "Vehicle type"), ("plate", "Plate number"), ("licence_number", "Licence number"),
        ("licence_photo", "Driver's licence photo"), ("papers_photo", "Vehicle papers photo"),
        ("vehicle_photos", "Vehicle photos"), ("market_id", "Hub"), ("areas", "Delivery areas"),
        ("bank", "Bank"), ("account_number", "Account number"), ("account_name", "Account name"),
    ] + _GUARANTORS,
    ApplicationKind.SHOPKEEPER: _COMMON_DETAILS + [
        ("market_id", "Market"), ("stall_name", "Stall name"), ("stall_goods", "What you sell"),
        ("stall_location", "Stall location"), ("stall_storage", "Storage"), ("stall_photos", "Stall photos"),
    ] + _GUARANTORS,
}


def field_value(form: FormIn, key: str):
    """The current answer behind one flaggable key (any JSON-able value)."""
    if key.startswith(("g1_", "g2_")):
        g = form.guarantors[int(key[1]) - 1]
        return getattr(g, key[3:], None)
    if key.startswith("emergency_"):
        return getattr(form.emergency_contact, key[len("emergency_"):], None)
    if key == "vehicle":
        return form.vehicle.type
    if key in ("plate", "licence_number", "licence_photo", "papers_photo"):
        return getattr(form.vehicle, key)
    if key == "vehicle_photos":
        return form.vehicle.photos
    if key == "bank":
        return [form.bank.bank_code, form.bank.bank_name]
    if key in ("account_number", "account_name"):
        return getattr(form.bank, key)
    if key == "stall_photos":
        return form.stall.photos
    if key.startswith("stall_"):
        return getattr(form.stall, key[len("stall_"):], None)
    return getattr(form, key, None)


def fingerprint(form: FormIn, key: str) -> str:
    """A one-way stamp of an answer, so we can tell later whether it changed without
    keeping a second copy of private details outside the encrypted form."""
    raw = json.dumps(field_value(form, key), sort_keys=True, default=str)
    return hashlib.sha256(raw.encode()).hexdigest()
