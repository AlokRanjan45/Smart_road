import copy
import json
import os
import threading
import uuid
import certifi
from dotenv import load_dotenv
from pymongo import MongoClient
from pymongo.errors import PyMongoError

load_dotenv()

MONGO_URI = os.getenv("MONGO_URI", "")
DATABASE_NAME = os.getenv("DATABASE_NAME", "smart_road")
LOCAL_DB_PATH = os.path.join(
    os.path.dirname(os.path.dirname(__file__)),
    "data",
    "local_db.json",
)

_db_lock = threading.RLock()
_atlas_available = None
_client = None
_remote_db = None


def _load_local_store() -> dict:
    if not os.path.exists(LOCAL_DB_PATH):
        return {}
    try:
        with open(LOCAL_DB_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
            return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _save_local_store(store: dict) -> None:
    os.makedirs(os.path.dirname(LOCAL_DB_PATH), exist_ok=True)
    tmp_path = f"{LOCAL_DB_PATH}.tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(store, f, indent=2, default=str)
    os.replace(tmp_path, LOCAL_DB_PATH)


_local_store: dict = _load_local_store()


def _init_atlas():
    global _atlas_available, _client, _remote_db
    if _atlas_available is not None:
        return _atlas_available

    if not MONGO_URI:
        _atlas_available = False
        print("[Database] MONGO_URI not set. Using resilient local JSON store.")
        return False

    try:
        _client = MongoClient(
            MONGO_URI,
            tls=True,
            tlsCAFile=certifi.where(),
            serverSelectionTimeoutMS=3500,
            connectTimeoutMS=3500,
            socketTimeoutMS=5000,
        )
        _client.admin.command("ping")
        _remote_db = _client[DATABASE_NAME]
        _atlas_available = True
        print(f"[Database] Connected to MongoDB Atlas database '{DATABASE_NAME}'.")
    except Exception as exc:
        _atlas_available = False
        print(
            "[Database] MongoDB Atlas unreachable (SSL/TLS or IP whitelist). "
            f"Using resilient local fallback store. ({type(exc).__name__})"
        )
    return _atlas_available


def _match_condition(doc_val, cond) -> bool:
    if isinstance(cond, dict):
        for op, target in cond.items():
            if op == "$ne" and doc_val == target:
                return False
            if op == "$in" and doc_val not in target:
                return False
            if op == "$nin" and doc_val in target:
                return False
            if op == "$gt" and not (doc_val is not None and doc_val > target):
                return False
            if op == "$gte" and not (doc_val is not None and doc_val >= target):
                return False
            if op == "$lt" and not (doc_val is not None and doc_val < target):
                return False
            if op == "$lte" and not (doc_val is not None and doc_val <= target):
                return False
            if op == "$regex":
                import re
                flags = re.IGNORECASE if cond.get("$options") == "i" else 0
                if not isinstance(doc_val, str) or not re.search(target, doc_val, flags):
                    return False
        return True
    return doc_val == cond


def _matches_filter(doc: dict, query: dict | None) -> bool:
    if not query:
        return True
    for key, val in query.items():
        if key == "$or":
            if not any(_matches_filter(doc, sub) for sub in val):
                return False
            continue
        if key == "$and":
            if not all(_matches_filter(doc, sub) for sub in val):
                return False
            continue

        # Support dot-notation lookup
        cur = doc
        parts = key.split(".")
        for p in parts:
            if isinstance(cur, dict) and p in cur:
                cur = cur[p]
            else:
                cur = None
                break

        if not _match_condition(cur, val):
            return False
    return True


def _apply_projection(doc: dict, projection: dict | None) -> dict:
    result = copy.deepcopy(doc)
    if not projection:
        return result

    excludes = {k for k, v in projection.items() if v == 0}
    includes = {k for k, v in projection.items() if v == 1}

    if includes:
        filtered = {k: result[k] for k in includes if k in result}
        if "_id" not in excludes and "_id" in result:
            filtered["_id"] = result["_id"]
        return filtered

    for k in excludes:
        result.pop(k, None)
    return result


class _InsertOneResult:
    def __init__(self, inserted_id):
        self.inserted_id = inserted_id
        self.acknowledged = True


class _UpdateResult:
    def __init__(self, matched_count: int, modified_count: int, upserted_id=None):
        self.matched_count = matched_count
        self.modified_count = modified_count
        self.upserted_id = upserted_id
        self.acknowledged = True


class _DeleteResult:
    def __init__(self, deleted_count: int):
        self.deleted_count = deleted_count
        self.acknowledged = True


class ResilientCursor:
    def __init__(self, items: list[dict]):
        self._items = items

    def sort(self, key_or_list, direction: int = 1):
        if isinstance(key_or_list, str):
            self._items.sort(
                key=lambda x: (x.get(key_or_list) is None, x.get(key_or_list)),
                reverse=(direction == -1),
            )
        elif isinstance(key_or_list, list):
            for k, d in reversed(key_or_list):
                self._items.sort(
                    key=lambda x: (x.get(k) is None, x.get(k)),
                    reverse=(d == -1),
                )
        return self

    def limit(self, n: int):
        self._items = self._items[:n]
        return self

    def __iter__(self):
        return iter(self._items)

    def __len__(self):
        return len(self._items)


class ResilientCollection:
    """
    Hybrid MongoDB Atlas + persistent local JSON collection wrapper.
    Automatically tries Atlas when reachable, and seamlessly falls back to local
    persisted storage on SSL/network/whitelist failures without throwing 500 errors.
    """

    def __init__(self, name: str):
        self.name = name

    def _local_docs(self) -> list[dict]:
        return _local_store.setdefault(self.name, [])

    def _remote_col(self):
        if _init_atlas() and _remote_db is not None:
            return _remote_db[self.name]
        return None

    def find(self, filter=None, projection=None):
        col = self._remote_col()
        if col is not None:
            try:
                return ResilientCursor(list(col.find(filter or {}, projection)))
            except PyMongoError as exc:
                print(f"[Database] Atlas find fallback ({self.name}): {exc}")

        with _db_lock:
            docs = [
                _apply_projection(doc, projection)
                for doc in self._local_docs()
                if _matches_filter(doc, filter)
            ]
        return ResilientCursor(docs)

    def find_one(self, filter=None, projection=None):
        col = self._remote_col()
        if col is not None:
            try:
                return col.find_one(filter or {}, projection)
            except PyMongoError as exc:
                print(f"[Database] Atlas find_one fallback ({self.name}): {exc}")

        with _db_lock:
            for doc in self._local_docs():
                if _matches_filter(doc, filter):
                    return _apply_projection(doc, projection)
        return None

    def insert_one(self, document: dict):
        doc_copy = copy.deepcopy(document)
        col = self._remote_col()
        if col is not None:
            try:
                res = col.insert_one(copy.deepcopy(doc_copy))
                return res
            except PyMongoError as exc:
                print(f"[Database] Atlas insert_one fallback ({self.name}): {exc}")

        with _db_lock:
            if "_id" not in doc_copy:
                doc_copy["_id"] = str(uuid.uuid4())
            self._local_docs().append(doc_copy)
            _save_local_store(_local_store)
            return _InsertOneResult(doc_copy["_id"])

    def update_one(self, filter: dict, update: dict, upsert: bool = False):
        col = self._remote_col()
        if col is not None:
            try:
                return col.update_one(filter, update, upsert=upsert)
            except PyMongoError as exc:
                print(f"[Database] Atlas update_one fallback ({self.name}): {exc}")

        with _db_lock:
            docs = self._local_docs()
            for doc in docs:
                if _matches_filter(doc, filter):
                    if "$set" in update:
                        for k, v in update["$set"].items():
                            doc[k] = copy.deepcopy(v)
                    if "$inc" in update:
                        for k, v in update["$inc"].items():
                            doc[k] = (doc.get(k) or 0) + v
                    _save_local_store(_local_store)
                    return _UpdateResult(1, 1)

            if upsert:
                new_doc = copy.deepcopy(filter)
                if "$set" in update:
                    for k, v in update["$set"].items():
                        new_doc[k] = copy.deepcopy(v)
                new_doc.setdefault("_id", str(uuid.uuid4()))
                docs.append(new_doc)
                _save_local_store(_local_store)
                return _UpdateResult(0, 0, upserted_id=new_doc["_id"])

        return _UpdateResult(0, 0)

    def delete_one(self, filter: dict):
        col = self._remote_col()
        if col is not None:
            try:
                return col.delete_one(filter)
            except PyMongoError as exc:
                print(f"[Database] Atlas delete_one fallback ({self.name}): {exc}")

        with _db_lock:
            docs = self._local_docs()
            for idx, doc in enumerate(docs):
                if _matches_filter(doc, filter):
                    docs.pop(idx)
                    _save_local_store(_local_store)
                    return _DeleteResult(1)
        return _DeleteResult(0)

    def count_documents(self, filter: dict | None = None) -> int:
        col = self._remote_col()
        if col is not None:
            try:
                return col.count_documents(filter or {})
            except PyMongoError:
                pass
        with _db_lock:
            return sum(1 for doc in self._local_docs() if _matches_filter(doc, filter))


vehicles_collection = ResilientCollection("vehicles")
roads_collection = ResilientCollection("roads")
locations_collection = ResilientCollection("locations")
incidents_collection = ResilientCollection("incidents")
alerts_collection = ResilientCollection("alerts")
weather_collection = ResilientCollection("weather")
routes_collection = ResilientCollection("routes")
users_collection = ResilientCollection("users")
sessions_collection = ResilientCollection("sessions")


def check_database_connection() -> bool:
    return bool(_init_atlas())


def get_database_mode() -> str:
    return "atlas" if check_database_connection() else "local_fallback"
