import os
import hashlib
import hmac
import logging
import secrets
import smtplib
import base64
import json
import urllib.error
import urllib.parse
import urllib.request
from email.message import EmailMessage
import io
import re
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from urllib.parse import quote
from typing import Literal

import bcrypt
import jwt
from dotenv import load_dotenv
from fastapi import BackgroundTasks, Body, Depends, FastAPI, File, HTTPException, Query, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from pymongo import MongoClient
from pymongo.errors import DuplicateKeyError
from starlette.responses import StreamingResponse
from gridfs import GridFSBucket

load_dotenv()

MONGO_URI = os.getenv("MONGO_URI", "mongodb://localhost:27017")
MONGO_DATABASE = os.getenv("MONGO_DATABASE", "jobsphere")
JWT_SECRET = os.getenv("JWT_SECRET", "development-only-change-me")
JWT_ALGORITHM = "HS256"
TOKEN_LIFETIME_HOURS = 24
client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=5000)
database = client[MONGO_DATABASE]
file_bucket = GridFSBucket(database, bucket_name="ApplicationFiles")
company_file_bucket = GridFSBucket(database, bucket_name="CompanyFiles")
applier_file_bucket = GridFSBucket(database, bucket_name="ApplierFiles")
collections = {
    "admin": database["Admin"],
    "company": database["Companies"],
    "applier": database["Appliers"],
}
bearer = HTTPBearer(auto_error=False)
logger = logging.getLogger("uvicorn.error")

# Verification codes (password reset / change)
CODE_TTL_MINUTES = 10
CODE_MAX_ATTEMPTS = 5
CODE_RESEND_SECONDS = 60
CODE_MAX_PER_HOUR = 5

# Email (e.g. Gmail: smtp.gmail.com, port 587, an App Password)
SMTP_HOST = os.getenv("SMTP_HOST", "")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USERNAME = os.getenv("SMTP_USERNAME", "")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
SMTP_FROM = os.getenv("SMTP_FROM", SMTP_USERNAME)

# SMS: "notifylk" (Sri Lanka), "twilio", or "console" (development: print to the server log)
SMS_PROVIDER = os.getenv("SMS_PROVIDER", "console").strip().lower()
NOTIFYLK_USER_ID = os.getenv("NOTIFYLK_USER_ID", "")
NOTIFYLK_API_KEY = os.getenv("NOTIFYLK_API_KEY", "")
NOTIFYLK_SENDER_ID = os.getenv("NOTIFYLK_SENDER_ID", "NotifyDEMO")
TWILIO_ACCOUNT_SID = os.getenv("TWILIO_ACCOUNT_SID", "")
TWILIO_AUTH_TOKEN = os.getenv("TWILIO_AUTH_TOKEN", "")
TWILIO_FROM_NUMBER = os.getenv("TWILIO_FROM_NUMBER", "")


# Help & support contact details shown in the app (leave empty to hide).
SUPPORT_EMAIL = os.getenv("SUPPORT_EMAIL", "").strip()
SUPPORT_PHONE = os.getenv("SUPPORT_PHONE", "").strip()
SUPPORT_HOURS = os.getenv("SUPPORT_HOURS", "Monday to Friday, 9.00 am - 5.00 pm (Sri Lanka time)").strip()


def normalize_sl_phone(raw: str) -> str:
    """Return a Sri Lankan mobile number as +947XXXXXXXX, or raise 422."""
    digits = re.sub(r"[\s\-()]", "", raw or "")
    if digits.startswith("+94"):
        digits = digits[3:]
    elif digits.startswith("0094"):
        digits = digits[4:]
    elif digits.startswith("94") and len(digits) == 11:
        digits = digits[2:]
    elif digits.startswith("0"):
        digits = digits[1:]
    if not re.fullmatch(r"7\d{8}", digits):
        raise HTTPException(status_code=422, detail="Enter a valid Sri Lankan mobile number, e.g. +94 71 234 5678.")
    return f"+94{digits}"


def mask_email(email: str) -> str:
    name, _, domain = email.partition("@")
    return f"{name[:2]}{'*' * max(1, len(name) - 2)}@{domain}"


def mask_phone(phone: str) -> str:
    return f"{phone[:5]} *** {phone[-4:]}" if len(phone) >= 9 else phone


def send_email(to: str, subject: str, body: str) -> None:
    if not (SMTP_HOST and SMTP_USERNAME and SMTP_PASSWORD):
        logger.warning("[DEV EMAIL] SMTP is not configured. To: %s | %s | %s", to, subject, body)
        return
    message = EmailMessage()
    message["From"] = SMTP_FROM
    message["To"] = to
    message["Subject"] = subject
    message.set_content(body)
    try:
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=20) as server:
            server.starttls()
            if SMTP_USERNAME:
                server.login(SMTP_USERNAME, SMTP_PASSWORD)
            server.send_message(message)
    except Exception:
        logger.exception("Could not send email to %s", to)


def send_sms(to: str, text: str) -> None:
    try:
        if SMS_PROVIDER == "notifylk" and NOTIFYLK_USER_ID and NOTIFYLK_API_KEY:
            query = urllib.parse.urlencode({"user_id": NOTIFYLK_USER_ID, "api_key": NOTIFYLK_API_KEY, "sender_id": NOTIFYLK_SENDER_ID, "to": to.lstrip("+"), "message": text})
            with urllib.request.urlopen(f"https://app.notify.lk/api/v1/send?{query}", timeout=20) as response:
                result = json.loads(response.read() or b"{}")
            if result.get("status") != "success":
                logger.error("Notify.lk rejected SMS to %s: %s", to, result)
        elif SMS_PROVIDER == "twilio" and TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER:
            data = urllib.parse.urlencode({"From": TWILIO_FROM_NUMBER, "To": to, "Body": text}).encode()
            req = urllib.request.Request(f"https://api.twilio.com/2010-04-01/Accounts/{TWILIO_ACCOUNT_SID}/Messages.json", data=data, method="POST")
            req.add_header("Authorization", "Basic " + base64.b64encode(f"{TWILIO_ACCOUNT_SID}:{TWILIO_AUTH_TOKEN}".encode()).decode())
            urllib.request.urlopen(req, timeout=20).close()
        else:
            logger.warning("[DEV SMS] SMS provider is not configured. To: %s | %s", to, text)
    except Exception:
        logger.exception("Could not send SMS to %s", to)


def code_digest(code: str) -> str:
    return hmac.new(JWT_SECRET.encode(), code.encode(), hashlib.sha256).hexdigest()


def password_hash(password: str) -> str:
    normalized = hashlib.sha256(password.encode("utf-8")).hexdigest().encode("ascii")
    return bcrypt.hashpw(normalized, bcrypt.gensalt()).decode("utf-8")


def password_matches(password: str, stored_hash: str) -> bool:
    normalized = hashlib.sha256(password.encode("utf-8")).hexdigest().encode("ascii")
    return bcrypt.checkpw(normalized, stored_hash.encode("utf-8"))


def seed_admin() -> None:
    email = os.getenv("ADMIN_EMAIL", "gimadmin123@gmail.com").strip().lower()
    password = os.getenv("ADMIN_PASSWORD", "Gima123456")
    collections["admin"].create_index("email", unique=True)
    collections["admin"].update_one(
        {"email": email},
        {
            "$setOnInsert": {
                "email": email,
                "password_hash": password_hash(password),
                "role": "admin",
                "name": "JobSphere Admin",
                "created_at": datetime.now(timezone.utc),
            }
        },
        upsert=True,
    )
    for role in ("company", "applier"):
        collections[role].create_index("email", unique=True)
    database["VerificationCodes"].create_index("expires_at", expireAfterSeconds=0)
    database["VerificationCodes"].create_index([("account_id", 1), ("purpose", 1), ("created_at", -1)])


@asynccontextmanager
async def lifespan(_: FastAPI):
    seed_admin()
    yield
    client.close()


app = FastAPI(title="JobSphere API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class SignupRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=8, max_length=128)
    role: Literal["company", "applier"]
    company_name: str | None = Field(default=None, max_length=120)
    phone: str | None = Field(default=None, max_length=20)


class CompanyProfileUpdate(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    company_name: str = Field(min_length=2, max_length=120)
    industry: str = Field(default="", max_length=100)
    website: str = Field(default="", max_length=250)
    location: str = Field(default="", max_length=150)
    size: str = Field(default="", max_length=50)
    about: str = Field(default="", max_length=2000)
    contact_email: str = Field(default="", max_length=254)
    contact_phone: str = Field(default="", max_length=40)


class PasswordUpdate(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)
    code: str = Field(min_length=6, max_length=6)


class ResetCodeRequest(BaseModel):
    channel: Literal["email", "phone"]
    identifier: str = Field(min_length=3, max_length=254)


class ResetConfirm(BaseModel):
    channel: Literal["email", "phone"]
    identifier: str = Field(min_length=3, max_length=254)
    code: str = Field(min_length=6, max_length=6)
    new_password: str = Field(min_length=8, max_length=128)


class SupportRequest(BaseModel):
    category: Literal["account", "applications", "postings", "interviews", "technical", "feedback", "other"]
    subject: str = Field(min_length=4, max_length=140)
    message: str = Field(min_length=15, max_length=3000)


class SupportReply(BaseModel):
    message: str = Field(min_length=2, max_length=3000)
    status: Literal["in_progress", "resolved"] = "in_progress"


class SupportStatusUpdate(BaseModel):
    status: Literal["open", "in_progress", "resolved"]


class ChangeCodeRequest(BaseModel):
    channel: Literal["email", "phone"]


class PhoneUpdate(BaseModel):
    phone: str = Field(default="", max_length=20)
    password: str = Field(min_length=1, max_length=128)
class DeleteAccountRequest(BaseModel):
    password: str = Field(min_length=1, max_length=128)


class PreferencesUpdate(BaseModel):
    email_notifications: bool
    application_alerts: bool = True
    interview_updates: bool = True
    system_notifications: bool = True


class PostingCreate(BaseModel):
    title: str = Field(min_length=3, max_length=140)
    description: str = Field(min_length=20, max_length=5000)
    location: str = Field(min_length=2, max_length=150)
    employment_type: str = Field(default="Full-time", max_length=50)
    compensation: str = Field(default="", max_length=100)
    kind: Literal["job", "internship"]
    status: Literal["draft", "active"] = "draft"
    duration: str = Field(default="", max_length=100)
    skills: list[str] = Field(default_factory=list, max_length=30)
    allowance: str = Field(default="", max_length=100)
    eligibility: str = Field(default="", max_length=1000)


class PostingUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=140)
    description: str | None = Field(default=None, min_length=20, max_length=5000)
    location: str | None = Field(default=None, min_length=2, max_length=150)
    employment_type: str | None = Field(default=None, max_length=50)
    compensation: str | None = Field(default=None, max_length=100)
    duration: str | None = Field(default=None, max_length=100)
    skills: list[str] | None = Field(default=None, max_length=30)
    allowance: str | None = Field(default=None, max_length=100)
    eligibility: str | None = Field(default=None, max_length=1000)


class ApplicationSubmission(BaseModel):
    education: str = Field(default="", max_length=250)
    skills: list[str] = Field(default_factory=list, max_length=40)
    experience: str = Field(default="", max_length=1000)


class ResumeDetails(BaseModel):
    headline: str = Field(default="", max_length=140)
    education: str = Field(default="", max_length=250)
    skills: list[str] = Field(default_factory=list, max_length=40)
    experience: str = Field(default="", max_length=1000)
    fields: list[str] = Field(default_factory=list, max_length=15)
    preferred_kind: Literal["any", "job", "internship"] = "any"
    preferred_job_types: list[str] = Field(default_factory=list, max_length=6)
    preferred_locations: list[str] = Field(default_factory=list, max_length=10)


class ApplicationUpdate(BaseModel):
    status: Literal["new", "reviewing", "shortlisted", "interview", "rejected"]


class InterviewCreate(BaseModel):
    scheduled_at: datetime
    format: str = Field(default="Video call", max_length=50)
    notes: str = Field(default="", max_length=1000)


class InterviewUpdate(BaseModel):
    status: Literal["scheduled", "completed", "cancelled", "no_show"]
    feedback: str = Field(default="", max_length=3000)


def create_token(user: dict, role: str) -> str:
    expires = datetime.now(timezone.utc) + timedelta(hours=TOKEN_LIFETIME_HOURS)
    return jwt.encode(
        {"sub": str(user["_id"]), "email": user["email"], "role": role, "exp": expires, "iat": int(datetime.now(timezone.utc).timestamp())},
        JWT_SECRET,
        algorithm=JWT_ALGORITHM,
    )


def auth_response(user: dict, role: str) -> dict:
    return {
        "access_token": create_token(user, role),
        "token_type": "bearer",
        "user": {"name": user["name"], "email": user["email"], "role": role, "phone": user.get("phone", ""), "company_name": user.get("company_name", "")},
    }


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "service": "JobSphere API"}


@app.post("/api/auth/signup", status_code=status.HTTP_201_CREATED)
def signup(payload: SignupRequest) -> dict:
    email = payload.email.strip().lower()
    if "@" not in email or "." not in email.rsplit("@", 1)[-1]:
        raise HTTPException(status_code=422, detail="Enter a valid email address.")
    if payload.role == "company" and not (payload.company_name or "").strip():
        raise HTTPException(status_code=422, detail="Company name is required.")
    if any(user_collection.find_one({"email": email}) for user_collection in collections.values()):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    phone = normalize_sl_phone(payload.phone) if (payload.phone or "").strip() else ""
    if phone and any(user_collection.find_one({"phone": phone}) for user_collection in collections.values()):
        raise HTTPException(status_code=409, detail="This mobile number is already linked to another account.")

    user = {
        "name": payload.name.strip(),
        "email": email,
        "password_hash": password_hash(payload.password),
        "role": payload.role,
        "created_at": datetime.now(timezone.utc),
    }
    if phone:
        user["phone"] = phone
    if payload.role == "company":
        user["company_name"] = payload.company_name.strip()
        user["profile"] = {
            "industry": "",
            "website": "",
            "location": "",
            "size": "",
            "about": "",
        }
    try:
        result = collections[payload.role].insert_one(user)
    except DuplicateKeyError as error:
        raise HTTPException(status_code=409, detail="An account with this email already exists.") from error
    user["_id"] = result.inserted_id
    create_notification(str(result.inserted_id), payload.role, "system", "Welcome to JobSphere", "Your account is ready. Explore your workspace to get started.")
    return auth_response(user, payload.role)


@app.post("/api/auth/login")
def login(payload: LoginRequest) -> dict:
    email = payload.email.strip().lower()
    for role, user_collection in collections.items():
        user = user_collection.find_one({"email": email})
        if user and password_matches(payload.password, user["password_hash"]):
            return auth_response(user, role)
    raise HTTPException(status_code=401, detail="Email or password is incorrect.")


def current_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)) -> dict:
    if credentials is None:
        raise HTTPException(status_code=401, detail="Sign in to continue.")
    try:
        payload = jwt.decode(credentials.credentials, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.PyJWTError as error:
        raise HTTPException(status_code=401, detail="Your session has expired. Please sign in again.") from error
    role = payload.get("role")
    if role not in collections:
        raise HTTPException(status_code=401, detail="Invalid account role.")
    from bson import ObjectId

    user = collections[role].find_one({"_id": ObjectId(payload["sub"])})
    if user is None:
        raise HTTPException(status_code=401, detail="Account not found.")
    changed_at = user.get("password_changed_at")
    if changed_at and payload.get("iat", 0) < int(as_utc(changed_at).timestamp()):
        raise HTTPException(status_code=401, detail="Your password was changed. Please sign in again.")
    return {
        "id": str(user["_id"]),
        "name": user["name"],
        "email": user["email"],
        "phone": user.get("phone", ""),
        "role": role,
        "company_name": user.get("company_name", ""),
        "profile": user.get("profile", {}),
    }


@app.get("/api/auth/me")
def get_current_user(user: dict = Depends(current_user)) -> dict:
    return {key: value for key, value in user.items() if key not in {"id", "profile"}}


def require_company(user: dict = Depends(current_user)) -> dict:
    if user["role"] != "company":
        raise HTTPException(status_code=403, detail="Company account required.")
    return user


def owned_posting(posting_id: str, user: dict) -> dict:
    from bson import ObjectId

    if not ObjectId.is_valid(posting_id):
        raise HTTPException(status_code=404, detail="Posting not found.")
    posting = database["JobPostings"].find_one({"_id": ObjectId(posting_id), "company_id": user["id"]})
    if posting is None:
        raise HTTPException(status_code=404, detail="Posting not found.")
    return posting


def serialize(document: dict) -> dict:
    from bson import ObjectId

    result = {key: value for key, value in document.items() if key not in {"_id", "cv_file_id"}}
    result["id"] = str(document["_id"]) if isinstance(document.get("_id"), ObjectId) else document.get("_id")
    if "cv_file_id" in document:
        result["has_cv"] = True
    for key, value in result.items():
        if isinstance(value, datetime):
            # MongoDB returns naive datetimes that are really UTC; mark them so browsers don't read them as local time.
            result[key] = (value if value.tzinfo else value.replace(tzinfo=timezone.utc)).isoformat()
    return result


def create_notification(recipient_id: str, recipient_role: str, kind: str, title: str, message: str, metadata: dict | None = None) -> None:
    database["Notifications"].insert_one({
        "recipient_id": recipient_id,
        "recipient_role": recipient_role,
        "kind": kind,
        "title": title,
        "message": message,
        "metadata": metadata or {},
        "read": False,
        "created_at": datetime.now(timezone.utc),
    })


def create_company_activity(company_id: str, kind: str, message: str, metadata: dict | None = None) -> None:
    database["CompanyActivities"].insert_one({
        "company_id": company_id,
        "kind": kind,
        "message": message,
        "metadata": metadata or {},
        "created_at": datetime.now(timezone.utc),
    })


@app.get("/api/notifications")
def list_notifications(user: dict = Depends(current_user)) -> list[dict]:
    notifications = database["Notifications"].find({
        "recipient_id": user["id"],
        "recipient_role": user["role"],
    }).sort("created_at", -1).limit(100)
    return [serialize(notification) for notification in notifications]


SUPPORT_CATEGORY_LABELS = {
    "account": "Account & sign-in",
    "applications": "Applications",
    "postings": "Job & internship postings",
    "interviews": "Interviews",
    "technical": "Something isn't working",
    "feedback": "Feedback or suggestion",
    "other": "Something else",
}


@app.get("/api/support/info")
def support_info(user: dict = Depends(current_user)) -> dict:
    return {"email": SUPPORT_EMAIL, "phone": SUPPORT_PHONE, "hours": SUPPORT_HOURS, "categories": SUPPORT_CATEGORY_LABELS}


def serialize_support_request(item: dict) -> dict:
    result = serialize(item)
    result["replies"] = [{**reply, "created_at": as_utc(reply["created_at"]).isoformat()} for reply in item.get("replies", [])]
    return result


@app.get("/api/support/requests")
def list_support_requests(user: dict = Depends(current_user)) -> list[dict]:
    items = database["SupportRequests"].find({"user_id": user["id"], "role": user["role"]}).sort("created_at", -1).limit(50)
    return [serialize_support_request(item) for item in items]


@app.post("/api/support/requests", status_code=status.HTTP_201_CREATED)
def create_support_request(payload: SupportRequest, background: BackgroundTasks, user: dict = Depends(current_user)) -> dict:
    now = datetime.now(timezone.utc)
    if database["SupportRequests"].count_documents({"user_id": user["id"], "created_at": {"$gte": now - timedelta(hours=1)}}) >= 5:
        raise HTTPException(status_code=429, detail="You've sent several requests in the last hour. Please wait a little before sending another.")
    count = database["SupportRequests"].count_documents({}) + 1
    reference = f"JS-{now:%y%m}-{count:04d}"
    document = {
        "reference": reference,
        "user_id": user["id"],
        "role": user["role"],
        "name": user["name"],
        "email": user["email"],
        "company_name": user.get("company_name", ""),
        "category": payload.category,
        "subject": payload.subject.strip(),
        "message": payload.message.strip(),
        "status": "open",
        "created_at": now,
    }
    result = database["SupportRequests"].insert_one(document)
    document["_id"] = result.inserted_id
    create_notification(user["id"], user["role"], "system", "Support request received", f"We received your request {reference}: “{document['subject']}”. We'll reply to {user['email']}.", {"support_request_id": str(result.inserted_id)})
    if SUPPORT_EMAIL:
        who = f"{user['name']} ({user['email']}, {user['role']}{', ' + user['company_name'] if user.get('company_name') else ''})"
        body = f"New support request {reference}\n\nFrom: {who}\nCategory: {SUPPORT_CATEGORY_LABELS[payload.category]}\nSubject: {document['subject']}\n\n{document['message']}"
        background.add_task(send_email, SUPPORT_EMAIL, f"[JobSphere support] {reference}: {document['subject']}", body)
    else:
        logger.warning("[SUPPORT] New request %s from %s: %s", reference, user["email"], document["subject"])
    return serialize_support_request(document)


def require_admin(user: dict = Depends(current_user)) -> dict:
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Administrator account required.")
    return user


def admin_support_request(request_id: str) -> dict:
    from bson import ObjectId

    item = database["SupportRequests"].find_one({"_id": ObjectId(request_id)}) if ObjectId.is_valid(request_id) else None
    if item is None:
        raise HTTPException(status_code=404, detail="Support request not found.")
    return item


SUPPORT_STATUS_LABELS = {"open": "Open", "in_progress": "In progress", "resolved": "Resolved"}


@app.get("/api/admin/support/requests")
def admin_list_support_requests(
    status_filter: Literal["open", "in_progress", "resolved"] | None = Query(default=None, alias="status"),
    search: str = Query(default="", max_length=100),
    user: dict = Depends(require_admin),
) -> dict:
    query: dict = {}
    if status_filter:
        query["status"] = status_filter
    if search.strip():
        pattern = re.escape(search.strip())
        query["$or"] = [{field: {"$regex": pattern, "$options": "i"}} for field in ("reference", "subject", "message", "name", "email", "company_name")]
    items = database["SupportRequests"].find(query).sort([("status", 1), ("created_at", -1)]).limit(200)
    counts = {key: database["SupportRequests"].count_documents({"status": key}) for key in SUPPORT_STATUS_LABELS}
    return {"items": [serialize_support_request(item) for item in items], "counts": counts}


@app.post("/api/admin/support/requests/{request_id}/replies")
def admin_reply_support_request(request_id: str, payload: SupportReply, background: BackgroundTasks, user: dict = Depends(require_admin)) -> dict:
    item = admin_support_request(request_id)
    now = datetime.now(timezone.utc)
    reply = {"author": "support", "name": "JobSphere Support", "message": payload.message.strip(), "created_at": now}
    database["SupportRequests"].update_one({"_id": item["_id"]}, {"$push": {"replies": reply}, "$set": {"status": payload.status, "updated_at": now}})
    resolved = " and marked it resolved" if payload.status == "resolved" else ""
    create_notification(item["user_id"], item["role"], "system", "Support replied to your request", f"We replied to {item['reference']}: “{item['subject']}”{resolved}. See Help & support.", {"support_request_id": request_id})
    body = f"Hi {item.get('name', 'there')},\n\nWe've replied to your support request {item['reference']} (\"{item['subject']}\"):\n\n{reply['message']}\n\nYou can also see this under Help & support in JobSphere.\n\nThe JobSphere team"
    background.add_task(send_email, item["email"], f"Re: [{item['reference']}] {item['subject']}", body)
    return serialize_support_request(database["SupportRequests"].find_one({"_id": item["_id"]}))


@app.patch("/api/admin/support/requests/{request_id}")
def admin_update_support_status(request_id: str, payload: SupportStatusUpdate, user: dict = Depends(require_admin)) -> dict:
    item = admin_support_request(request_id)
    database["SupportRequests"].update_one({"_id": item["_id"]}, {"$set": {"status": payload.status, "updated_at": datetime.now(timezone.utc)}})
    if payload.status != item.get("status"):
        create_notification(item["user_id"], item["role"], "system", "Support request updated", f"Your request {item['reference']} is now {SUPPORT_STATUS_LABELS[payload.status].lower()}.", {"support_request_id": request_id})
    return serialize_support_request(database["SupportRequests"].find_one({"_id": item["_id"]}))


@app.get("/api/search")
def global_search(q: str = Query(min_length=1, max_length=100), user: dict = Depends(current_user)) -> dict:
    """Workspace search, scoped to what the signed-in user is allowed to see."""
    pattern = {"$regex": re.escape(q.strip()), "$options": "i"}
    if not q.strip():
        return {"groups": []}

    def any_of(*fields: str) -> dict:
        return {"$or": [{field: pattern} for field in fields]}

    def when(value) -> str:
        return as_utc(value).isoformat() if isinstance(value, datetime) else ""

    groups = []
    if user["role"] == "applier":
        postings = database["JobPostings"].find({"status": "active", **any_of("title", "company_name", "location", "skills", "employment_type")}).sort("created_at", -1).limit(8)
        groups.append({"id": "opportunities", "label": "Jobs & internships", "items": [
            {"id": str(item["_id"]), "type": item["kind"], "title": item["title"], "subtitle": " · ".join(filter(None, [item.get("company_name"), item.get("location"), item.get("employment_type")])), "section": "find-jobs" if item["kind"] == "job" else "find-internships", "query": item["title"]}
            for item in postings]})
        applications = database["Applications"].find({"applicant_id": user["id"], **any_of("posting_title")}).sort("created_at", -1).limit(5)
        groups.append({"id": "applications", "label": "My applications", "items": [
            {"id": str(item["_id"]), "type": "application", "title": item.get("posting_title", "Application"), "subtitle": f"Status: {item.get('status', 'new')} · applied {as_utc(item['created_at']).date().isoformat()}", "section": "my-applications", "query": ""}
            for item in applications]})
    elif user["role"] == "company":
        postings = database["JobPostings"].find({"company_id": user["id"], **any_of("title", "location", "skills", "employment_type")}).sort("created_at", -1).limit(6)
        groups.append({"id": "postings", "label": "Your postings", "items": [
            {"id": str(item["_id"]), "type": item["kind"], "title": item["title"], "subtitle": f"{item['kind'].capitalize()} · {item.get('location', '')} · {item.get('status', 'draft')}", "section": "jobs" if item["kind"] == "job" else "internships", "query": ""}
            for item in postings]})
        applications = database["Applications"].find({"company_id": user["id"], **any_of("applicant_name", "applicant_email", "posting_title", "skills")}).sort("created_at", -1).limit(6)
        groups.append({"id": "candidates", "label": "Candidates", "items": [
            {"id": str(item["_id"]), "type": "candidate", "title": item.get("applicant_name", "Applicant"), "subtitle": f"{item.get('posting_title', 'Application')} · {item.get('status', 'new')}", "section": "shortlisted" if item.get("status") in {"shortlisted", "interview"} else "applications", "query": item.get("applicant_name", "")}
            for item in applications]})
        interviews = database["Interviews"].find({"company_id": user["id"], **any_of("applicant_name", "format")}).sort("scheduled_at", 1).limit(4)
        groups.append({"id": "interviews", "label": "Interviews", "items": [
            {"id": str(item["_id"]), "type": "interview", "title": item.get("applicant_name", "Interview"), "subtitle": f"{as_utc(item['scheduled_at']).strftime('%d %b %Y')} · {item.get('format', '')} · {item.get('status', 'scheduled')}", "section": "interviews", "query": "", "when": when(item.get("scheduled_at"))}
            for item in interviews]})
    elif user["role"] == "admin":
        requests_found = database["SupportRequests"].find(any_of("reference", "subject", "name", "email", "company_name")).sort("created_at", -1).limit(8)
        groups.append({"id": "support", "label": "Support requests", "items": [
            {"id": str(item["_id"]), "type": "support", "title": item["subject"], "subtitle": f"{item['reference']} · {item.get('name', '')} · {item.get('status', 'open')}", "section": "support-inbox", "query": item["reference"]}
            for item in requests_found]})
    return {"groups": [group for group in groups if group["items"]]}


@app.patch("/api/notifications/read-all")
def mark_all_notifications_read(user: dict = Depends(current_user)) -> dict:
    result = database["Notifications"].update_many({"recipient_id": user["id"], "recipient_role": user["role"], "read": False}, {"$set": {"read": True}})
    return {"updated": result.modified_count}


@app.patch("/api/notifications/{notification_id}/read")
def mark_notification_read(notification_id: str, user: dict = Depends(current_user)) -> dict:
    from bson import ObjectId

    if not ObjectId.is_valid(notification_id):
        raise HTTPException(status_code=404, detail="Notification not found.")
    result = database["Notifications"].update_one(
        {"_id": ObjectId(notification_id), "recipient_id": user["id"], "recipient_role": user["role"]},
        {"$set": {"read": True}},
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Notification not found.")
    return {"message": "Notification marked as read."}


@app.get("/api/company/profile")
def get_company_profile(user: dict = Depends(require_company)) -> dict:
    from bson import ObjectId

    company = collections["company"].find_one({"_id": ObjectId(user["id"])})
    return {
        "name": company.get("name", ""),
        "email": company.get("email", ""),
        "company_name": company.get("company_name", ""),
        "logo_url": "/api/company/logo" if company.get("logo_file_id") else "",
        **company.get("profile", {}),
    }


@app.put("/api/company/profile")
def update_company_profile(payload: CompanyProfileUpdate, user: dict = Depends(require_company)) -> dict:
    from bson import ObjectId

    profile = payload.model_dump(exclude={"name", "company_name"})
    collections["company"].update_one(
        {"_id": ObjectId(user["id"])},
        {"$set": {"name": payload.name.strip(), "company_name": payload.company_name.strip(), "profile": profile}},
    )
    create_company_activity(user["id"], "profile", "Updated company profile details")
    create_notification(user["id"], "company", "system", "Company profile updated", "Your company profile details were saved.")
    return {"message": "Company profile updated."}


@app.post("/api/company/logo", status_code=status.HTTP_201_CREATED)
def upload_company_logo(file: UploadFile = File(...), user: dict = Depends(require_company)) -> dict:
    from bson import ObjectId

    accepted_types = {"image/png", "image/jpeg", "image/webp"}
    if file.content_type not in accepted_types:
        raise HTTPException(status_code=415, detail="Upload a PNG, JPEG, or WebP logo.")
    content = file.file.read(5 * 1024 * 1024 + 1)
    if not content or len(content) > 5 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Logo must be between 1 byte and 5 MB.")
    company = collections["company"].find_one({"_id": ObjectId(user["id"])})
    upload = company_file_bucket.open_upload_stream(
        file.filename or "company-logo",
        metadata={"content_type": file.content_type, "company_id": user["id"]},
    )
    upload.write(content)
    upload.close()
    collections["company"].update_one(
        {"_id": company["_id"]},
        {"$set": {"logo_file_id": upload._id, "logo_content_type": file.content_type}},
    )
    if company.get("logo_file_id"):
        company_file_bucket.delete(company["logo_file_id"])
    create_company_activity(user["id"], "profile", "Updated company logo")
    return {"message": "Company logo updated."}


@app.get("/api/company/logo")
def get_company_logo(user: dict = Depends(require_company)) -> StreamingResponse:
    from bson import ObjectId

    company = collections["company"].find_one({"_id": ObjectId(user["id"])})
    if not company or not company.get("logo_file_id"):
        raise HTTPException(status_code=404, detail="No company logo uploaded.")
    try:
        logo = company_file_bucket.open_download_stream(company["logo_file_id"]).read()
    except Exception as error:
        raise HTTPException(status_code=404, detail="Company logo file was not found.") from error
    return StreamingResponse(io.BytesIO(logo), media_type=company.get("logo_content_type", "image/png"), headers={"Cache-Control": "private, max-age=300"})


@app.get("/api/company/postings")
def list_postings(kind: Literal["job", "internship"] | None = None, user: dict = Depends(require_company)) -> list[dict]:
    query = {"company_id": user["id"]}
    if kind:
        query["kind"] = kind
    return [serialize(posting) for posting in database["JobPostings"].find(query).sort("created_at", -1)]


STOPWORDS = {"and", "the", "for", "with", "from", "in", "of", "at", "a", "an", "to", "or", "bsc", "msc", "ba", "ma", "degree", "student", "students", "current", "currently", "university", "college", "school", "year"}


def clean_list(values: list[str], limit: int = 60) -> list[str]:
    seen, result = set(), []
    for value in values:
        value = value.strip()[:limit]
        if value and value.lower() not in seen:
            seen.add(value.lower())
            result.append(value)
    return result


def parse_amount(text: str) -> float | None:
    """Largest money-like number in free text, e.g. '80k - 100k' -> 100000."""
    amounts = []
    for number, suffix in re.findall(r"(\d[\d,]*(?:\.\d+)?)\s*([kKmM])?\b", text or ""):
        value = float(number.replace(",", ""))
        if suffix in {"k", "K"}:
            value *= 1_000
        elif suffix in {"m", "M"}:
            value *= 1_000_000
        amounts.append(value)
    return max(amounts) if amounts else None


def duration_months(text: str) -> float | None:
    match = re.search(r"(\d+(?:\.\d+)?)\s*(day|week|wk|month|mo|year|yr)", (text or "").lower())
    if not match:
        return None
    value, unit = float(match.group(1)), match.group(2)
    if unit == "day":
        return value / 30
    if unit in {"week", "wk"}:
        return value / 4.345
    if unit in {"year", "yr"}:
        return value * 12
    return value


def duration_bucket(months: float | None) -> str:
    if months is None:
        return ""
    return "short" if months <= 3 else "medium" if months <= 6 else "long"


def contains_term(haystack: str, term: str) -> bool:
    term = term.strip().lower()
    if not term:
        return False
    return re.search(rf"(?<![a-z0-9]){re.escape(term)}(?![a-z0-9])", haystack) is not None


def posting_text(posting: dict) -> str:
    return " ".join([posting.get("title", ""), posting.get("description", ""), " ".join(posting.get("skills", []))]).lower()


def score_posting(posting: dict, resume: dict) -> tuple[int, list[str]]:
    """Score 0-100: skills (50), fields of interest (10), education (10), preferences (30)."""
    text = posting_text(posting)
    reasons: list[str] = []
    score = 0.0
    matched = [skill for skill in (resume.get("skills") or []) if contains_term(text, skill)]
    if matched:
        wanted = len(posting.get("skills") or []) or 3
        score += 50 * min(1.0, len(matched) / min(wanted, 5))
        reasons.append(f"Skills: {', '.join(matched[:4])}")
    fields = [field for field in (resume.get("fields") or []) if contains_term(text, field)]
    if fields:
        score += 10
        reasons.append(f"Field: {fields[0]}")
    education_terms = {word for word in re.findall(r"[a-z][a-z+#]{2,}", (resume.get("education") or "").lower()) if word not in STOPWORDS}
    education_text = f"{posting.get('eligibility', '')} {posting.get('description', '')}".lower()
    education_fit = bool(education_terms) and any(contains_term(education_text, word) for word in education_terms)
    if education_fit:
        score += 10
        reasons.append("Fits your education")
    preferred_kind = resume.get("preferred_kind") or "any"
    if preferred_kind == posting.get("kind"):
        score += 10
        reasons.append("Internship" if preferred_kind == "internship" else "Job")
    elif preferred_kind == "any":
        score += 5
    job_types = [item.lower() for item in resume.get("preferred_job_types") or []]
    if job_types and (posting.get("employment_type") or "").lower() in job_types:
        score += 10
        reasons.append(posting.get("employment_type"))
    location = (posting.get("location") or "").lower()
    locations = [item.lower() for item in resume.get("preferred_locations") or []]
    if location and locations and any(item in location or location in item for item in locations):
        score += 10
        reasons.append(posting.get("location"))
    # Preferences alone (type, place) should not make something a recommendation.
    if not (matched or fields or education_fit):
        score = min(score, 20)
    return round(min(score, 100)), reasons


def applier_resume(applier_id: str) -> dict:
    from bson import ObjectId

    account = collections["applier"].find_one({"_id": ObjectId(applier_id)}, {"resume": 1}) if ObjectId.is_valid(applier_id) else None
    return (account or {}).get("resume") or {}


JOB_ALERT_THRESHOLD = 40
RECOMMENDATION_THRESHOLD = 25


def send_job_alerts(posting_id: str) -> None:
    """Notify matching job seekers once, the first time a posting goes live."""
    from bson import ObjectId

    posting = database["JobPostings"].find_one_and_update(
        {"_id": ObjectId(posting_id), "status": "active", "alerts_sent": {"$ne": True}},
        {"$set": {"alerts_sent": True}},
    )
    if posting is None:
        return
    for applier in collections["applier"].find({"resume": {"$exists": True}}, {"resume": 1}):
        score, _ = score_posting(posting, applier.get("resume") or {})
        if score >= JOB_ALERT_THRESHOLD:
            create_notification(
                str(applier["_id"]),
                "applier",
                "job_alert",
                f"New {posting['kind']} that matches you",
                f"{posting['title']} at {posting.get('company_name', 'a company')} · {score}% match",
                {"posting_id": posting_id, "score": score},
            )


def create_applier_activity(applier_id: str, kind: str, message: str, metadata: dict | None = None) -> None:
    database["ApplierActivities"].insert_one({
        "applier_id": applier_id,
        "kind": kind,
        "message": message,
        "metadata": metadata or {},
        "created_at": datetime.now(timezone.utc),
    })


def as_utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


@app.get("/api/opportunities")
def list_opportunities(
    kind: Literal["job", "internship"] | None = None,
    q: str = Query(default="", max_length=100),
    location: str = Query(default="", max_length=100),
    job_type: str = Query(default="", max_length=50),
    skills: str = Query(default="", max_length=300),
    salary_min: float | None = Query(default=None, ge=0),
    field: str = Query(default="", max_length=100),
    duration: Literal["", "short", "medium", "long"] = "",
    eligibility: str = Query(default="", max_length=100),
) -> list[dict]:
    query: dict = {"status": "active"}
    if kind:
        query["kind"] = kind
    if q.strip():
        query["title"] = {"$regex": re.escape(q.strip()), "$options": "i"}
    if location.strip():
        query["location"] = {"$regex": re.escape(location.strip()), "$options": "i"}
    if job_type.strip():
        query["employment_type"] = {"$regex": f"^{re.escape(job_type.strip())}$", "$options": "i"}
    if eligibility.strip():
        query["eligibility"] = {"$regex": re.escape(eligibility.strip()), "$options": "i"}
    postings = list(database["JobPostings"].find(query).sort("created_at", -1))
    wanted_skills = clean_list(skills.split(","))
    if wanted_skills:
        postings = [posting for posting in postings if all(contains_term(posting_text(posting), skill) for skill in wanted_skills)]
    if field.strip():
        postings = [posting for posting in postings if field.strip().lower() in posting_text(posting)]
    if salary_min is not None:
        postings = [posting for posting in postings if (parse_amount(posting.get("compensation") or posting.get("allowance") or "") or 0) >= salary_min]
    if duration:
        postings = [posting for posting in postings if duration_bucket(duration_months(posting.get("duration", ""))) == duration]
    return [serialize(posting) for posting in postings]


@app.post("/api/opportunities/{posting_id}/apply", status_code=status.HTTP_201_CREATED)
def apply_to_opportunity(
    posting_id: str,
    payload: ApplicationSubmission = Body(default=ApplicationSubmission()),
    user: dict = Depends(current_user),
) -> dict:
    from bson import ObjectId

    if user["role"] != "applier":
        raise HTTPException(status_code=403, detail="Applier account required.")
    if not ObjectId.is_valid(posting_id):
        raise HTTPException(status_code=404, detail="Opportunity not found.")
    posting = database["JobPostings"].find_one({"_id": ObjectId(posting_id), "status": "active"})
    if posting is None:
        raise HTTPException(status_code=404, detail="Opportunity is no longer available.")
    if database["Applications"].find_one({"posting_id": posting_id, "applicant_id": user["id"]}):
        raise HTTPException(status_code=409, detail="You have already applied to this opportunity.")
    application = {
        "company_id": posting["company_id"],
        "posting_id": posting_id,
        "posting_title": posting["title"],
        "applicant_id": user["id"],
        "applicant_name": user["name"],
        "applicant_email": user["email"],
        "education": payload.education.strip(),
        "skills": [skill.strip() for skill in payload.skills if skill.strip()],
        "experience": payload.experience.strip(),
        "status": "new",
        "created_at": datetime.now(timezone.utc),
    }
    result = database["Applications"].insert_one(application)
    application["_id"] = result.inserted_id
    create_notification(
        posting["company_id"],
        "company",
        "application",
        "New application received",
        f"{user['name']} applied for {posting['title']}",
        {"application_id": str(result.inserted_id), "posting_id": posting_id},
    )
    create_company_activity(
        posting["company_id"],
        "application",
        f"{user['name']} applied for {posting['title']}",
        {"application_id": str(result.inserted_id), "posting_id": posting_id},
    )
    create_notification(
        user["id"],
        "applier",
        "application_update",
        "Application submitted",
        f"Your application for {posting['title']} at {posting.get('company_name', 'the company')} was sent.",
        {"application_id": str(result.inserted_id), "posting_id": posting_id},
    )
    create_applier_activity(user["id"], "application", f"Applied for {posting['title']} at {posting.get('company_name', 'a company')}", {"posting_id": posting_id})
    return serialize(application)


@app.post("/api/applications/{application_id}/cv", status_code=status.HTTP_201_CREATED)
def upload_application_cv(application_id: str, file: UploadFile = File(...), user: dict = Depends(current_user)) -> dict:
    from bson import ObjectId

    if user["role"] != "applier":
        raise HTTPException(status_code=403, detail="Applier account required.")
    if not ObjectId.is_valid(application_id):
        raise HTTPException(status_code=404, detail="Application not found.")
    application = database["Applications"].find_one({"_id": ObjectId(application_id), "applicant_id": user["id"]})
    if application is None:
        raise HTTPException(status_code=404, detail="Application not found.")
    extension = (file.filename or "").rsplit(".", 1)[-1].lower()
    content_types = {"pdf": "application/pdf", "doc": "application/msword", "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document"}
    if extension not in content_types:
        raise HTTPException(status_code=415, detail="Upload a PDF, DOC, or DOCX CV.")
    contents = file.file.read(10 * 1024 * 1024 + 1)
    if not contents or len(contents) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="CV must be between 1 byte and 10 MB.")
    old_file_id = application.get("cv_file_id")
    upload_stream = file_bucket.open_upload_stream(
        file.filename,
        metadata={"content_type": content_types[extension], "applicant_id": user["id"], "application_id": application_id},
    )
    upload_stream.write(contents)
    upload_stream.close()
    database["Applications"].update_one(
        {"_id": application["_id"]},
        {"$set": {"cv_file_id": upload_stream._id, "cv_filename": file.filename, "cv_content_type": content_types[extension]}},
    )
    if old_file_id:
        file_bucket.delete(old_file_id)
    return {"message": "CV uploaded.", "filename": file.filename}


@app.get("/api/company/applications/{application_id}/cv")
def download_application_cv(application_id: str, user: dict = Depends(require_company)) -> StreamingResponse:
    from bson import ObjectId

    if not ObjectId.is_valid(application_id):
        raise HTTPException(status_code=404, detail="Application not found.")
    application = database["Applications"].find_one({"_id": ObjectId(application_id), "company_id": user["id"]})
    if application is None or not application.get("cv_file_id"):
        raise HTTPException(status_code=404, detail="This application has no CV attached.")
    try:
        contents = file_bucket.open_download_stream(application["cv_file_id"]).read()
    except Exception as error:
        raise HTTPException(status_code=404, detail="CV file was not found.") from error
    filename = quote(application.get("cv_filename", "candidate-cv"))
    return StreamingResponse(
        io.BytesIO(contents),
        media_type=application.get("cv_content_type", "application/octet-stream"),
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{filename}"},
    )


@app.post("/api/company/postings", status_code=status.HTTP_201_CREATED)
def create_posting(payload: PostingCreate, user: dict = Depends(require_company)) -> dict:
    document = {
        **payload.model_dump(),
        "company_id": user["id"],
        "company_name": user["company_name"],
        "created_at": datetime.now(timezone.utc),
    }
    result = database["JobPostings"].insert_one(document)
    document["_id"] = result.inserted_id
    create_company_activity(user["id"], "posting", f"{'Published' if payload.status == 'active' else 'Saved draft'} {payload.kind}: {payload.title}", {"posting_id": str(result.inserted_id)})
    if payload.status == "active":
        create_notification(user["id"], "company", "system", "Posting published", f"Your {payload.kind} posting “{payload.title}” is now active.", {"posting_id": str(result.inserted_id)})
        send_job_alerts(str(result.inserted_id))
    return serialize(document)


@app.put("/api/company/postings/{posting_id}")
def update_posting(posting_id: str, payload: PostingUpdate, user: dict = Depends(require_company)) -> dict:
    posting = owned_posting(posting_id, user)
    updates = payload.model_dump(exclude_none=True)
    if not updates:
        return {"message": "No posting changes supplied."}
    database["JobPostings"].update_one({"_id": posting["_id"]}, {"$set": updates})
    create_company_activity(user["id"], "posting", f"Edited posting: {updates.get('title', posting['title'])}", {"posting_id": posting_id})
    return {"message": "Posting updated."}


@app.patch("/api/company/postings/{posting_id}/status")
def update_posting_status(posting_id: str, status_value: Literal["draft", "active", "paused", "closed"], user: dict = Depends(require_company)) -> dict:
    posting = owned_posting(posting_id, user)
    database["JobPostings"].update_one({"_id": posting["_id"]}, {"$set": {"status": status_value}})
    create_company_activity(user["id"], "posting", f"Changed “{posting['title']}” to {status_value}", {"posting_id": posting_id})
    create_notification(user["id"], "company", "system", "Posting updated", f"Your posting “{posting['title']}” is now {status_value}.", {"posting_id": posting_id})
    if status_value == "active":
        send_job_alerts(posting_id)
    return {"message": "Posting status updated."}


@app.delete("/api/company/postings/{posting_id}")
def delete_posting(posting_id: str, user: dict = Depends(require_company)) -> dict:
    posting = owned_posting(posting_id, user)
    database["JobPostings"].delete_one({"_id": posting["_id"]})
    applications = list(database["Applications"].find({"posting_id": posting_id, "company_id": user["id"]}, {"cv_file_id": 1}))
    for application in applications:
        if application.get("cv_file_id"):
            file_bucket.delete(application["cv_file_id"])
    database["Applications"].delete_many({"posting_id": posting_id, "company_id": user["id"]})
    database["Interviews"].delete_many({"posting_id": posting_id, "company_id": user["id"]})
    create_company_activity(user["id"], "posting", f"Deleted posting: {posting['title']}", {"posting_id": posting_id})
    return {"message": "Posting deleted."}


@app.get("/api/company/applications")
def list_applications(
    status_filter: Literal["new", "reviewing", "shortlisted", "interview", "rejected"] | None = Query(default=None, alias="status"),
    posting_id: str | None = None,
    search: str = Query(default="", max_length=100),
    user: dict = Depends(require_company),
) -> list[dict]:
    query = {"company_id": user["id"]}
    if status_filter:
        query["status"] = status_filter
    if posting_id:
        query["posting_id"] = posting_id
    if search.strip():
        pattern = re.escape(search.strip())
        query["$or"] = [
            {"applicant_name": {"$regex": pattern, "$options": "i"}},
            {"applicant_email": {"$regex": pattern, "$options": "i"}},
            {"posting_title": {"$regex": pattern, "$options": "i"}},
        ]
    applications = list(database["Applications"].find(query).sort("created_at", -1))
    with_photo = applicants_with_photo([application.get("applicant_id", "") for application in applications])
    return [{**serialize(application), "has_photo": application.get("applicant_id") in with_photo} for application in applications]


def applicants_with_photo(applicant_ids: list[str]) -> set[str]:
    from bson import ObjectId

    object_ids = list({ObjectId(item) for item in applicant_ids if ObjectId.is_valid(item)})
    return {str(account["_id"]) for account in collections["applier"].find({"_id": {"$in": object_ids}, "photo_file_id": {"$exists": True}}, {"_id": 1})}


@app.get("/api/company/applications/{application_id}/photo")
def get_applicant_photo(application_id: str, user: dict = Depends(require_company)) -> StreamingResponse:
    """A company may see an applicant's photo only through an application made to that company."""
    from bson import ObjectId

    application = database["Applications"].find_one({"_id": ObjectId(application_id), "company_id": user["id"]}, {"applicant_id": 1}) if ObjectId.is_valid(application_id) else None
    if application is None or not ObjectId.is_valid(application.get("applicant_id", "")):
        raise HTTPException(status_code=404, detail="Application not found.")
    account = collections["applier"].find_one({"_id": ObjectId(application["applicant_id"])}, {"photo_file_id": 1, "photo_content_type": 1})
    if not account or not account.get("photo_file_id"):
        raise HTTPException(status_code=404, detail="This applicant has no profile photo.")
    try:
        photo = applier_file_bucket.open_download_stream(account["photo_file_id"]).read()
    except Exception as error:
        raise HTTPException(status_code=404, detail="Profile photo file was not found.") from error
    return StreamingResponse(io.BytesIO(photo), media_type=account.get("photo_content_type", "image/jpeg"), headers={"Cache-Control": "private, max-age=300"})


@app.patch("/api/company/applications/{application_id}")
def update_application(application_id: str, payload: ApplicationUpdate, user: dict = Depends(require_company)) -> dict:
    from bson import ObjectId

    if not ObjectId.is_valid(application_id):
        raise HTTPException(status_code=404, detail="Application not found.")
    result = database["Applications"].update_one(
        {"_id": ObjectId(application_id), "company_id": user["id"]},
        {"$set": {"status": payload.status}},
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Application not found.")
    application = database["Applications"].find_one({"_id": ObjectId(application_id), "company_id": user["id"]})
    create_company_activity(user["id"], "application", f"Moved {application.get('applicant_name', 'candidate')} to {payload.status}", {"application_id": application_id})
    if payload.status in {"shortlisted", "interview", "rejected"}:
        create_notification(
            application["applicant_id"],
            "applier",
            "application_update",
            "Application status updated",
            f"Your application for {application.get('posting_title', 'a role')} is now {payload.status}.",
            {"application_id": application_id, "posting_id": application.get("posting_id")},
        )
    return {"message": "Application status updated."}


def require_applier(user: dict = Depends(current_user)) -> dict:
    if user["role"] != "applier":
        raise HTTPException(status_code=403, detail="Applier account required.")
    return user


@app.get("/api/my/resume")
def get_my_resume(user: dict = Depends(require_applier)) -> dict:
    from bson import ObjectId

    account = collections["applier"].find_one({"_id": ObjectId(user["id"])}, {"resume": 1})
    return ResumeDetails(**((account or {}).get("resume") or {})).model_dump()


@app.put("/api/my/resume")
def update_my_resume(payload: ResumeDetails, user: dict = Depends(require_applier)) -> dict:
    from bson import ObjectId

    resume = {
        "headline": payload.headline.strip(),
        "education": payload.education.strip(),
        "skills": clean_list(payload.skills),
        "experience": payload.experience.strip(),
        "fields": clean_list(payload.fields),
        "preferred_kind": payload.preferred_kind,
        "preferred_job_types": clean_list(payload.preferred_job_types),
        "preferred_locations": clean_list(payload.preferred_locations, 100),
    }
    collections["applier"].update_one({"_id": ObjectId(user["id"])}, {"$set": {"resume": resume, "resume_updated_at": datetime.now(timezone.utc)}})
    create_applier_activity(user["id"], "resume", "Updated resume and job preferences")
    return resume


PHOTO_MAX_BYTES = 5 * 1024 * 1024


def detect_image_type(content: bytes) -> str | None:
    """Check the file's own bytes, not just the browser-supplied content type."""
    if content.startswith(bytes([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])):
        return "image/png"
    if content.startswith(bytes([0xFF, 0xD8, 0xFF])):
        return "image/jpeg"
    if content[:4] == b"RIFF" and content[8:12] == b"WEBP":
        return "image/webp"
    return None


@app.post("/api/my/photo", status_code=status.HTTP_201_CREATED)
def upload_my_photo(file: UploadFile = File(...), user: dict = Depends(require_applier)) -> dict:
    from bson import ObjectId

    content = file.file.read(PHOTO_MAX_BYTES + 1)
    if not content or len(content) > PHOTO_MAX_BYTES:
        raise HTTPException(status_code=413, detail="Photo must be 5 MB or smaller.")
    content_type = detect_image_type(content)
    if content_type is None:
        raise HTTPException(status_code=415, detail="Upload a PNG, JPEG, or WebP photo.")
    account = collections["applier"].find_one({"_id": ObjectId(user["id"])}, {"photo_file_id": 1})
    upload = applier_file_bucket.open_upload_stream(file.filename or "profile-photo", metadata={"content_type": content_type, "applier_id": user["id"]})
    upload.write(content)
    upload.close()
    collections["applier"].update_one({"_id": account["_id"]}, {"$set": {"photo_file_id": upload._id, "photo_content_type": content_type}})
    if account.get("photo_file_id"):
        applier_file_bucket.delete(account["photo_file_id"])
    create_applier_activity(user["id"], "resume", "Updated profile photo")
    return {"message": "Profile photo updated.", "has_photo": True}


@app.get("/api/my/photo")
def get_my_photo(user: dict = Depends(require_applier)) -> StreamingResponse:
    from bson import ObjectId

    account = collections["applier"].find_one({"_id": ObjectId(user["id"])}, {"photo_file_id": 1, "photo_content_type": 1})
    if not account or not account.get("photo_file_id"):
        raise HTTPException(status_code=404, detail="No profile photo uploaded.")
    try:
        photo = applier_file_bucket.open_download_stream(account["photo_file_id"]).read()
    except Exception as error:
        raise HTTPException(status_code=404, detail="Profile photo file was not found.") from error
    return StreamingResponse(io.BytesIO(photo), media_type=account.get("photo_content_type", "image/jpeg"), headers={"Cache-Control": "private, max-age=300"})


@app.delete("/api/my/photo")
def delete_my_photo(user: dict = Depends(require_applier)) -> dict:
    from bson import ObjectId

    account = collections["applier"].find_one({"_id": ObjectId(user["id"])}, {"photo_file_id": 1})
    if account and account.get("photo_file_id"):
        try:
            applier_file_bucket.delete(account["photo_file_id"])
        except Exception:
            logger.warning("Profile photo file already missing for %s", user["id"])
        collections["applier"].update_one({"_id": account["_id"]}, {"$unset": {"photo_file_id": "", "photo_content_type": ""}})
    return {"message": "Profile photo removed.", "has_photo": False}


@app.get("/api/my/saved")
def list_my_saved(user: dict = Depends(require_applier)) -> list[str]:
    from bson import ObjectId

    account = collections["applier"].find_one({"_id": ObjectId(user["id"])}, {"saved_posting_ids": 1})
    return (account or {}).get("saved_posting_ids", [])


@app.put("/api/my/saved/{posting_id}")
def save_posting(posting_id: str, user: dict = Depends(require_applier)) -> dict:
    from bson import ObjectId

    posting = database["JobPostings"].find_one({"_id": ObjectId(posting_id)}, {"title": 1, "company_name": 1}) if ObjectId.is_valid(posting_id) else None
    if posting is None:
        raise HTTPException(status_code=404, detail="Opportunity not found.")
    result = collections["applier"].update_one({"_id": ObjectId(user["id"])}, {"$addToSet": {"saved_posting_ids": posting_id}})
    if result.modified_count:
        create_applier_activity(user["id"], "saved", f"Saved {posting['title']} at {posting.get('company_name', 'a company')}", {"posting_id": posting_id})
    return {"message": "Saved."}


@app.delete("/api/my/saved/{posting_id}")
def unsave_posting(posting_id: str, user: dict = Depends(require_applier)) -> dict:
    from bson import ObjectId

    collections["applier"].update_one({"_id": ObjectId(user["id"])}, {"$pull": {"saved_posting_ids": posting_id}})
    return {"message": "Removed from saved."}


def recommendations_for(resume: dict, kind: str | None = None) -> list[dict]:
    query: dict = {"status": "active"}
    if kind:
        query["kind"] = kind
    scored = []
    for posting in database["JobPostings"].find(query):
        score, reasons = score_posting(posting, resume)
        if score >= RECOMMENDATION_THRESHOLD:
            item = serialize(posting)
            item["match_score"] = score
            item["match_reasons"] = reasons
            scored.append(item)
    scored.sort(key=lambda item: (item["match_score"], item.get("created_at", "")), reverse=True)
    return scored


@app.get("/api/my/recommendations")
def my_recommendations(kind: Literal["job", "internship"] | None = None, user: dict = Depends(require_applier)) -> list[dict]:
    return recommendations_for(applier_resume(user["id"]), kind)[:50]


def profile_strength(resume: dict) -> int:
    checks = [
        resume.get("headline"),
        resume.get("education"),
        len(resume.get("skills") or []) >= 3,
        resume.get("experience"),
        resume.get("fields"),
        resume.get("preferred_job_types") or resume.get("preferred_locations"),
    ]
    return round(100 * sum(1 for check in checks if check) / len(checks))


@app.get("/api/my/dashboard")
def my_dashboard(user: dict = Depends(require_applier)) -> dict:
    from bson import ObjectId

    account = collections["applier"].find_one({"_id": ObjectId(user["id"])}, {"resume": 1, "saved_posting_ids": 1}) or {}
    resume = account.get("resume") or {}
    applications = list(database["Applications"].find({"applicant_id": user["id"]}).sort("created_at", -1))
    status_counts = {key: 0 for key in ["new", "reviewing", "shortlisted", "interview", "rejected"]}
    for application in applications:
        key = application.get("status", "new")
        status_counts[key] = status_counts.get(key, 0) + 1
    titles = {str(application["_id"]): application.get("posting_title", "") for application in applications}
    now = datetime.now(timezone.utc)
    interviews = list(database["Interviews"].find({"application_id": {"$in": list(titles)}}))
    upcoming = sorted((item for item in interviews if item.get("status") == "scheduled" and as_utc(item["scheduled_at"]) >= now), key=lambda item: as_utc(item["scheduled_at"]))
    applied_ids = {application.get("posting_id") for application in applications}
    recommendations = [item for item in recommendations_for(resume) if item["id"] not in applied_ids]
    active_ids = {str(posting["_id"]) for posting in database["JobPostings"].find({"status": "active"}, {"_id": 1})}
    saved_active = [posting_id for posting_id in account.get("saved_posting_ids", []) if posting_id in active_ids]

    activity = []
    for application in applications[:10]:
        activity.append({"kind": "application", "title": "Application submitted", "message": f"{application.get('posting_title', 'A role')} · now {application.get('status', 'new')}", "created_at": application["created_at"]})
    for notification in database["Notifications"].find({"recipient_id": user["id"], "recipient_role": "applier", "kind": {"$in": ["application_update", "interview", "job_alert"]}, "title": {"$ne": "Application submitted"}}).sort("created_at", -1).limit(10):
        activity.append({"kind": notification["kind"], "title": notification["title"], "message": notification["message"], "created_at": notification["created_at"]})
    for item in database["ApplierActivities"].find({"applier_id": user["id"], "kind": {"$ne": "application"}}).sort("created_at", -1).limit(10):
        activity.append({"kind": item["kind"], "title": "Saved a role" if item["kind"] == "saved" else "Profile updated", "message": item["message"], "created_at": item["created_at"]})
    activity.sort(key=lambda item: as_utc(item["created_at"]), reverse=True)

    next_interview = None
    if upcoming:
        next_interview = serialize(upcoming[0])
        next_interview.pop("feedback", None)
        next_interview["posting_title"] = titles.get(upcoming[0].get("application_id"), "")
    return {
        "metrics": {
            "total_applications": len(applications),
            "active_applications": len(applications) - status_counts.get("rejected", 0),
            "upcoming_interviews": len(upcoming),
            "saved_jobs": len(saved_active),
            "recommended": len(recommendations),
            "profile_strength": profile_strength(resume),
            "unread_notifications": database["Notifications"].count_documents({"recipient_id": user["id"], "recipient_role": "applier", "read": False}),
        },
        "status_counts": status_counts,
        "next_interview": next_interview,
        "recommendations": recommendations[:5],
        "activity": [{**item, "created_at": as_utc(item["created_at"]).isoformat()} for item in activity[:10]],
    }


@app.get("/api/my/applications")
def list_my_applications(user: dict = Depends(require_applier)) -> list[dict]:
    from bson import ObjectId

    applications = list(database["Applications"].find({"applicant_id": user["id"]}).sort("created_at", -1))
    posting_ids = [ObjectId(item["posting_id"]) for item in applications if ObjectId.is_valid(item.get("posting_id", ""))]
    postings = {str(posting["_id"]): posting for posting in database["JobPostings"].find({"_id": {"$in": posting_ids}})}
    results = []
    for application in applications:
        posting = postings.get(application.get("posting_id"), {})
        item = serialize(application)
        item["company_name"] = posting.get("company_name", "")
        item["kind"] = posting.get("kind", "")
        item["location"] = posting.get("location", "")
        results.append(item)
    return results


@app.get("/api/my/interviews")
def list_my_interviews(user: dict = Depends(require_applier)) -> list[dict]:
    from bson import ObjectId

    titles = {str(item["_id"]): item.get("posting_title", "") for item in database["Applications"].find({"applicant_id": user["id"]}, {"posting_title": 1})}
    interviews = list(database["Interviews"].find({"application_id": {"$in": list(titles)}}).sort("scheduled_at", 1))
    company_ids = {ObjectId(item["company_id"]) for item in interviews if ObjectId.is_valid(item.get("company_id", ""))}
    companies = {str(company["_id"]): company.get("company_name", "") for company in collections["company"].find({"_id": {"$in": list(company_ids)}}, {"company_name": 1})}
    results = []
    for interview in interviews:
        item = serialize(interview)
        item.pop("feedback", None)
        item["posting_title"] = titles.get(interview.get("application_id"), "")
        item["company_name"] = companies.get(interview.get("company_id"), "")
        results.append(item)
    return results


@app.get("/api/company/interviews")
def list_interviews(user: dict = Depends(require_company)) -> list[dict]:
    from bson import ObjectId

    interviews = list(database["Interviews"].find({"company_id": user["id"]}).sort("scheduled_at", 1))
    application_ids = [ObjectId(item["application_id"]) for item in interviews if ObjectId.is_valid(item.get("application_id", ""))]
    applicants = {str(item["_id"]): item.get("applicant_id", "") for item in database["Applications"].find({"_id": {"$in": application_ids}}, {"applicant_id": 1})}
    with_photo = applicants_with_photo(list(applicants.values()))
    return [{**serialize(interview), "has_photo": applicants.get(interview.get("application_id")) in with_photo} for interview in interviews]


@app.post("/api/company/applications/{application_id}/interviews", status_code=status.HTTP_201_CREATED)
def create_interview(application_id: str, payload: InterviewCreate, user: dict = Depends(require_company)) -> dict:
    from bson import ObjectId

    if not ObjectId.is_valid(application_id):
        raise HTTPException(status_code=404, detail="Application not found.")
    application = database["Applications"].find_one({"_id": ObjectId(application_id), "company_id": user["id"]})
    if application is None:
        raise HTTPException(status_code=404, detail="Application not found.")
    interview = {
        "company_id": user["id"],
        "application_id": application_id,
        "posting_id": application.get("posting_id", ""),
        "applicant_name": application.get("applicant_name", "Applicant"),
        "scheduled_at": payload.scheduled_at,
        "format": payload.format,
        "notes": payload.notes,
        "feedback": "",
        "status": "scheduled",
    }
    result = database["Interviews"].insert_one(interview)
    interview["_id"] = result.inserted_id
    database["Applications"].update_one({"_id": application["_id"]}, {"$set": {"status": "interview"}})
    create_company_activity(user["id"], "interview", f"Scheduled an interview with {interview['applicant_name']}", {"interview_id": str(result.inserted_id), "application_id": application_id})
    create_notification(
        user["id"],
        "company",
        "interview",
        "Interview scheduled",
        f"Interview with {interview['applicant_name']} is scheduled for {payload.scheduled_at.isoformat()}.",
        {"interview_id": str(result.inserted_id), "application_id": application_id},
    )
    create_notification(
        application["applicant_id"],
        "applier",
        "interview",
        "Interview invitation",
        f"{user['company_name']} invited you to an interview for {application.get('posting_title', 'a role')}.",
        {"interview_id": str(result.inserted_id), "application_id": application_id},
    )
    return serialize(interview)


@app.patch("/api/company/interviews/{interview_id}")
def update_interview(interview_id: str, payload: InterviewUpdate, user: dict = Depends(require_company)) -> dict:
    from bson import ObjectId

    if not ObjectId.is_valid(interview_id):
        raise HTTPException(status_code=404, detail="Interview not found.")
    interview = database["Interviews"].find_one({"_id": ObjectId(interview_id), "company_id": user["id"]})
    if interview is None:
        raise HTTPException(status_code=404, detail="Interview not found.")
    database["Interviews"].update_one(
        {"_id": interview["_id"]},
        {"$set": {"status": payload.status, "feedback": payload.feedback.strip()}},
    )
    application = database["Applications"].find_one({"_id": ObjectId(interview["application_id"]), "company_id": user["id"]})
    create_company_activity(user["id"], "interview", f"Updated interview with {interview.get('applicant_name', 'candidate')} to {payload.status}", {"interview_id": interview_id})
    if application:
        create_notification(
            application["applicant_id"],
            "applier",
            "interview",
            "Interview updated",
            f"Your interview status is now {payload.status}.",
            {"interview_id": interview_id},
        )
    return {"message": "Interview status and feedback updated."}


@app.get("/api/company/analytics")
def company_analytics(user: dict = Depends(require_company)) -> dict:
    now = datetime.now(timezone.utc)
    total_job_posts = database["JobPostings"].count_documents({"company_id": user["id"], "kind": "job"})
    posting_counts = list(database["JobPostings"].aggregate([
        {"$match": {"company_id": user["id"]}},
        {"$group": {"_id": {"kind": "$kind", "status": "$status"}, "count": {"$sum": 1}}},
    ]))
    application_counts = list(database["Applications"].aggregate([
        {"$match": {"company_id": user["id"]}},
        {"$group": {"_id": "$status", "count": {"$sum": 1}}},
    ]))
    postings = {f"{row['_id']['kind']}_{row['_id']['status']}": row["count"] for row in posting_counts}
    applications = {row["_id"]: row["count"] for row in application_counts}
    trend_start = now - timedelta(days=29)
    trend_rows = list(database["Applications"].aggregate([
        {"$match": {"company_id": user["id"], "created_at": {"$gte": trend_start}}},
        {"$group": {"_id": {"$dateToString": {"format": "%Y-%m-%d", "date": "$created_at"}}, "count": {"$sum": 1}}},
        {"$sort": {"_id": 1}},
    ]))
    daily_counts = {row["_id"]: row["count"] for row in trend_rows}
    application_trend = [
        {"date": (trend_start + timedelta(days=offset)).date().isoformat(), "count": daily_counts.get((trend_start + timedelta(days=offset)).date().isoformat(), 0)}
        for offset in range(30)
    ]
    job_performance_rows = list(database["JobPostings"].aggregate([
        {"$match": {"company_id": user["id"]}},
        {"$lookup": {"from": "Applications", "let": {"posting_id": {"$toString": "$_id"}}, "pipeline": [
            {"$match": {"$expr": {"$eq": ["$posting_id", "$$posting_id"]}}},
            {"$group": {"_id": "$status", "count": {"$sum": 1}}},
        ], "as": "application_counts"}},
        {"$project": {"title": 1, "kind": 1, "status": 1, "created_at": 1, "application_counts": 1}},
        {"$sort": {"created_at": -1}},
    ]))
    job_performance = []
    for posting in job_performance_rows:
        status_counts = {item["_id"]: item["count"] for item in posting.get("application_counts", [])}
        job_performance.append({
            "title": posting["title"],
            "kind": posting.get("kind", "job"),
            "status": posting.get("status", "active"),
            "applications": sum(status_counts.values()),
            "shortlisted": status_counts.get("shortlisted", 0),
            "interviews": status_counts.get("interview", 0),
        })
    return {
        "total_job_posts": total_job_posts,
        "active_jobs": postings.get("job_active", 0),
        "active_internships": postings.get("internship_active", 0),
        "total_applications": sum(applications.values()),
        "shortlisted": applications.get("shortlisted", 0),
        "pending_interviews": database["Interviews"].count_documents({
            "company_id": user["id"],
            "status": "scheduled",
            "scheduled_at": {"$gte": now},
        }),
        "application_statuses": applications,
        "application_trend": application_trend,
        "job_performance": job_performance,
        "applicant_statistics": {
            "total": sum(applications.values()),
            "new": applications.get("new", 0),
            "reviewing": applications.get("reviewing", 0),
            "shortlisted": applications.get("shortlisted", 0),
            "interview": applications.get("interview", 0),
            "rejected": applications.get("rejected", 0),
        },
    }


@app.get("/api/company/dashboard")
def company_dashboard(user: dict = Depends(require_company)) -> dict:
    analytics = company_analytics(user)
    activities = database["CompanyActivities"].find({"company_id": user["id"]}).sort("created_at", -1).limit(8)
    return {"metrics": analytics, "activities": [serialize(activity) for activity in activities]}


def find_account(channel: str, identifier: str) -> tuple[str, dict] | None:
    if channel == "email":
        query = {"email": identifier.strip().lower()}
    else:
        query = {"phone": normalize_sl_phone(identifier)}
    for role, user_collection in collections.items():
        account = user_collection.find_one(query)
        if account:
            return role, account
    return None


def issue_code(role: str, account: dict, purpose: str, channel: str, background: BackgroundTasks) -> None:
    """Create a 6-digit code and send it, respecting resend and hourly limits."""
    account_id = str(account["_id"])
    now = datetime.now(timezone.utc)
    recent = database["VerificationCodes"].find_one({"account_id": account_id, "purpose": purpose}, sort=[("created_at", -1)])
    if recent and (now - as_utc(recent["created_at"])).total_seconds() < CODE_RESEND_SECONDS:
        return
    if database["VerificationCodes"].count_documents({"account_id": account_id, "created_at": {"$gte": now - timedelta(hours=1)}}) >= CODE_MAX_PER_HOUR:
        return
    destination = account["email"] if channel == "email" else account.get("phone", "")
    if not destination:
        return
    code = f"{secrets.randbelow(1_000_000):06d}"
    database["VerificationCodes"].update_many({"account_id": account_id, "purpose": purpose, "used": False}, {"$set": {"used": True}})
    database["VerificationCodes"].insert_one({
        "account_id": account_id,
        "role": role,
        "purpose": purpose,
        "channel": channel,
        "code_hash": code_digest(code),
        "attempts": 0,
        "used": False,
        "created_at": now,
        "expires_at": now + timedelta(minutes=CODE_TTL_MINUTES),
    })
    action = "reset your JobSphere password" if purpose == "reset" else "change your JobSphere password"
    text = f"Your JobSphere verification code is {code}. Use it to {action}. It expires in {CODE_TTL_MINUTES} minutes. If you didn't ask for this, ignore this message."
    if channel == "email":
        background.add_task(send_email, destination, "Your JobSphere verification code", f"Hi {account.get('name', 'there')},\n\n{text}\n\nThe JobSphere team")
    else:
        background.add_task(send_sms, destination, text)


def consume_code(account_id: str, purpose: str, code: str) -> bool:
    record = database["VerificationCodes"].find_one({"account_id": account_id, "purpose": purpose, "used": False}, sort=[("created_at", -1)])
    if record is None or as_utc(record["expires_at"]) < datetime.now(timezone.utc) or record["attempts"] >= CODE_MAX_ATTEMPTS:
        return False
    if not hmac.compare_digest(record["code_hash"], code_digest(code.strip())):
        database["VerificationCodes"].update_one({"_id": record["_id"]}, {"$inc": {"attempts": 1}})
        return False
    database["VerificationCodes"].update_one({"_id": record["_id"]}, {"$set": {"used": True}})
    return True


def set_new_password(role: str, account: dict, new_password: str, how: str) -> None:
    collections[role].update_one({"_id": account["_id"]}, {"$set": {"password_hash": password_hash(new_password), "password_changed_at": datetime.now(timezone.utc)}})
    database["VerificationCodes"].update_many({"account_id": str(account["_id"]), "used": False}, {"$set": {"used": True}})
    create_notification(str(account["_id"]), role, "system", "Password changed", f"Your password was {how}. If this wasn't you, reset your password straight away.")


@app.post("/api/auth/password-reset/request")
def request_password_reset(payload: ResetCodeRequest, background: BackgroundTasks) -> dict:
    found = find_account(payload.channel, payload.identifier)
    destination = mask_email(payload.identifier.strip().lower()) if payload.channel == "email" else mask_phone(normalize_sl_phone(payload.identifier))
    if found:
        issue_code(found[0], found[1], "reset", payload.channel, background)
    # Same answer whether or not an account exists, so this can't be used to discover accounts.
    return {"message": f"If an account matches, we sent a 6-digit code to {destination}.", "destination": destination, "resend_after": CODE_RESEND_SECONDS, "expires_in": CODE_TTL_MINUTES * 60}


@app.post("/api/auth/password-reset/confirm")
def confirm_password_reset(payload: ResetConfirm) -> dict:
    found = find_account(payload.channel, payload.identifier)
    if not found or not consume_code(str(found[1]["_id"]), "reset", payload.code):
        raise HTTPException(status_code=400, detail="That code is incorrect or has expired. Request a new code and try again.")
    set_new_password(found[0], found[1], payload.new_password, "reset with a verification code")
    return {"message": "Your password has been reset. Sign in with your new password."}


@app.post("/api/account/password/code")
def request_password_change_code(payload: ChangeCodeRequest, background: BackgroundTasks, user: dict = Depends(current_user)) -> dict:
    from bson import ObjectId

    account = collections[user["role"]].find_one({"_id": ObjectId(user["id"])})
    if payload.channel == "phone" and not account.get("phone"):
        raise HTTPException(status_code=400, detail="Add a mobile number to your account first.")
    issue_code(user["role"], account, "change", payload.channel, background)
    destination = mask_email(account["email"]) if payload.channel == "email" else mask_phone(account["phone"])
    return {"message": f"We sent a 6-digit code to {destination}.", "destination": destination, "resend_after": CODE_RESEND_SECONDS, "expires_in": CODE_TTL_MINUTES * 60}


@app.put("/api/account/password")
def update_password(payload: PasswordUpdate, user: dict = Depends(current_user)) -> dict:
    from bson import ObjectId

    user_collection = collections[user["role"]]
    stored = user_collection.find_one({"_id": ObjectId(user["id"])})
    if not password_matches(payload.current_password, stored["password_hash"]):
        raise HTTPException(status_code=400, detail="Current password is incorrect.")
    if not consume_code(user["id"], "change", payload.code):
        raise HTTPException(status_code=400, detail="That code is incorrect or has expired. Request a new code and try again.")
    set_new_password(user["role"], stored, payload.new_password, "changed from your account settings")
    return {"message": "Password updated. Sign in again with your new password."}


@app.put("/api/account/phone")
def update_phone(payload: PhoneUpdate, user: dict = Depends(current_user)) -> dict:
    from bson import ObjectId

    user_collection = collections[user["role"]]
    stored = user_collection.find_one({"_id": ObjectId(user["id"])})
    if not password_matches(payload.password, stored["password_hash"]):
        raise HTTPException(status_code=400, detail="Password is incorrect.")
    phone = normalize_sl_phone(payload.phone) if payload.phone.strip() else ""
    if phone and any(other.find_one({"phone": phone, "_id": {"$ne": stored["_id"]}}) for other in collections.values()):
        raise HTTPException(status_code=409, detail="This mobile number is already linked to another account.")
    if phone:
        user_collection.update_one({"_id": stored["_id"]}, {"$set": {"phone": phone}})
    else:
        user_collection.update_one({"_id": stored["_id"]}, {"$unset": {"phone": ""}})
    return {"phone": phone, "message": "Mobile number saved." if phone else "Mobile number removed."}


@app.get("/api/account/preferences")
def get_preferences(user: dict = Depends(current_user)) -> dict:
    from bson import ObjectId

    account = collections[user["role"]].find_one({"_id": ObjectId(user["id"])}, {"preferences": 1})
    preferences = account.get("preferences", {})
    return {
        "email_notifications": preferences.get("email_notifications", True),
        "application_alerts": preferences.get("application_alerts", True),
        "interview_updates": preferences.get("interview_updates", True),
        "system_notifications": preferences.get("system_notifications", True),
    }


@app.put("/api/account/preferences")
def update_preferences(payload: PreferencesUpdate, user: dict = Depends(current_user)) -> dict:
    from bson import ObjectId

    collections[user["role"]].update_one(
        {"_id": ObjectId(user["id"])},
        {"$set": {f"preferences.{key}": value for key, value in payload.model_dump().items()}},
    )
    return payload.model_dump()


@app.delete("/api/account")
def delete_account(payload: DeleteAccountRequest, user: dict = Depends(current_user)) -> dict:
    from bson import ObjectId

    if user["role"] == "admin":
        raise HTTPException(status_code=403, detail="The administrator account cannot be deleted here.")
    user_collection = collections[user["role"]]
    account = user_collection.find_one({"_id": ObjectId(user["id"])})
    if not password_matches(payload.password, account["password_hash"]):
        raise HTTPException(status_code=400, detail="Password is incorrect.")
    if user["role"] == "company":
        company_id = user["id"]
        if account.get("logo_file_id"):
            company_file_bucket.delete(account["logo_file_id"])
        company_applications = database["Applications"].find({"company_id": company_id}, {"cv_file_id": 1})
        for application in company_applications:
            if application.get("cv_file_id"):
                file_bucket.delete(application["cv_file_id"])
        database["Interviews"].delete_many({"company_id": company_id})
        database["Applications"].delete_many({"company_id": company_id})
        database["JobPostings"].delete_many({"company_id": company_id})
    elif user["role"] == "applier":
        if account.get("photo_file_id"):
            applier_file_bucket.delete(account["photo_file_id"])
        applications = list(database["Applications"].find({"applicant_id": user["id"]}, {"_id": 1, "cv_file_id": 1}))
        application_ids = [str(application["_id"]) for application in applications]
        for application in applications:
            if application.get("cv_file_id"):
                file_bucket.delete(application["cv_file_id"])
        database["Interviews"].delete_many({"application_id": {"$in": application_ids}})
        database["Applications"].delete_many({"applicant_id": user["id"]})
        database["ApplierActivities"].delete_many({"applier_id": user["id"]})
    database["Notifications"].delete_many({"recipient_id": user["id"], "recipient_role": user["role"]})
    database["VerificationCodes"].delete_many({"account_id": user["id"]})
    database["SupportRequests"].delete_many({"user_id": user["id"], "role": user["role"]})
    if user["role"] == "company":
        database["CompanyActivities"].delete_many({"company_id": user["id"]})
    user_collection.delete_one({"_id": ObjectId(user["id"])})
    return {"message": "Account deleted."}