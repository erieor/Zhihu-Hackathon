from __future__ import annotations

import argparse
import hashlib
import logging
import math
import os
import re
import threading
import time
from dataclasses import asdict, dataclass
from datetime import date
from pathlib import Path
from typing import Any, Optional

import chromadb
import httpx
from chromadb.api.types import Documents, EmbeddingFunction, Embeddings
from chromadb.config import Settings

logger = logging.getLogger("crossveil.agent.rag")

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DOCS_DIR = REPO_ROOT / "doc"
DEFAULT_PERSIST_DIR = REPO_ROOT / "agent" / "data" / "chroma"
DEFAULT_COLLECTION = "crossveil_docs"

ZHIHU_KB_SEARCH_URL = "https://developer.zhihu.com/api/v1/knowledge/search"
ZHIHU_KB_TIMEOUT_SECONDS = 8.0
ZHIHU_CACHE_TTL_SECONDS = 600.0
ZHIHU_CACHE_MAX_SIZE = 256
ZHIHU_ERROR_CODES: dict[int, str] = {
    10001: "参数非法",
    20001: "无权访问",
    30001: "触发限流",
    40004: "知识库不存在",
    50002: "检索失败",
    90001: "其他错误",
}

_zhihu_cache_lock = threading.Lock()
_zhihu_cache: dict[tuple[str, tuple[str, ...], str, int], tuple[float, list["RagChunk"]]] = {}


@dataclass
class RagChunk:
    chunk_id: str
    content: str
    source: str
    heading: str
    chunk_index: int
    score: float
    provider: str = "local_chroma"
    ingested_at: str = ""
    kind: str = "知识库"
    title: str = ""

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


class LocalHashEmbeddingFunction(EmbeddingFunction[Documents]):


    def __init__(self, dim: int = 384) -> None:
        self.dim = dim

    @staticmethod
    def name() -> str:
        return "crossveil_local_hash_v1"

    def get_config(self) -> dict[str, Any]:
        return {"dim": self.dim}

    @classmethod
    def build_from_config(cls, config: dict[str, Any]) -> "LocalHashEmbeddingFunction":
        return cls(dim=int(config.get("dim", 384)))

    def _tokenize(self, text: str) -> list[str]:
        normalized = text.lower().strip()
        tokens: list[str] = []

        tokens.extend(re.findall(r"[a-z0-9][a-z0-9_\-\.]*", normalized))

        cjk_runs = re.findall(r"[\u4e00-\u9fff]+", normalized)
        for run in cjk_runs:
            for ch in run:
                tokens.append(ch)
            for i in range(len(run) - 1):
                tokens.append(run[i : i + 2])
            for i in range(len(run) - 2):
                tokens.append(run[i : i + 3])
        return tokens or ["__empty__"]

    def _embed_one(self, text: str) -> list[float]:
        vec = [0.0] * self.dim
        for token in self._tokenize(text):
            digest = hashlib.blake2b(token.encode("utf-8"), digest_size=8).digest()
            idx = int.from_bytes(digest[:4], "little") % self.dim
            sign = 1.0 if (digest[4] & 1) == 0 else -1.0
            vec[idx] += sign
        norm = math.sqrt(sum(v * v for v in vec))
        if norm > 0:
            vec = [v / norm for v in vec]
        return vec

    def __call__(self, input: Documents) -> Embeddings:
        return [self._embed_one(doc) for doc in input]


def get_persist_dir(persist_dir: Optional[Path] = None) -> Path:
    if persist_dir is not None:
        return Path(persist_dir)
    env_dir = os.getenv("CHROMA_PERSIST_DIR", "").strip()
    if env_dir:
        p = Path(env_dir)
        return p if p.is_absolute() else (REPO_ROOT / p)
    return DEFAULT_PERSIST_DIR


def get_collection_name() -> str:
    return os.getenv("CHROMA_COLLECTION", DEFAULT_COLLECTION).strip() or DEFAULT_COLLECTION


def _get_collection(persist_dir: Optional[Path] = None) -> chromadb.Collection:
    target_dir = get_persist_dir(persist_dir)
    target_dir.mkdir(parents=True, exist_ok=True)
    client = chromadb.PersistentClient(
        path=str(target_dir),
        settings=Settings(anonymized_telemetry=False),
    )
    return client.get_or_create_collection(
        name=get_collection_name(),
        embedding_function=LocalHashEmbeddingFunction(),
        metadata={"hnsw:space": "cosine"},
    )


def split_markdown_by_heading(
    text: str,
    *,
    source: str,
    target_size: int = 600,
    min_size: int = 400,
    max_size: int = 800,
    overlap: int = 80,
) -> list[dict[str, Any]]:

    lines = text.splitlines()
    sections: list[tuple[str, str]] = []
    heading_stack: list[tuple[int, str]] = []
    buf: list[str] = []

    def flush_section() -> None:
        content = "\n".join(buf).strip()
        if content:
            crumb = " > ".join(title for _, title in heading_stack) or Path(source).stem
            sections.append((crumb, content))
        buf.clear()

    heading_pattern = re.compile(r"^(#{1,4})\s+(.+?)\s*$")
    for line in lines:
        match = heading_pattern.match(line)
        if match:
            flush_section()
            level = len(match.group(1))
            title = match.group(2).strip()
            while heading_stack and heading_stack[-1][0] >= level:
                heading_stack.pop()
            heading_stack.append((level, title))
            buf.append(line)
        else:
            buf.append(line)
    flush_section()


    chunks: list[dict[str, Any]] = []
    chunk_index = 0

    for heading, content in sections:
        if len(content) <= max_size:
            chunks.append(
                {
                    "source": source,
                    "heading": heading,
                    "chunk_index": chunk_index,
                    "content": content,
                }
            )
            chunk_index += 1
            continue

        start = 0
        length = len(content)
        while start < length:
            end = min(start + target_size, length)
            if end < length:

                upper = min(start + max_size, length)
                lower = min(start + min_size, upper)
                break_pos = content.rfind("\n\n", lower, upper)
                if break_pos == -1:
                    break_pos = content.rfind("\n", lower, upper)
                if break_pos == -1:
                    break_pos = content.rfind("。", lower, upper)
                if break_pos != -1 and break_pos > start:
                    end = break_pos + 1
                else:
                    end = upper

            piece = content[start:end].strip()
            if piece:
                chunks.append(
                    {
                        "source": source,
                        "heading": heading,
                        "chunk_index": chunk_index,
                        "content": piece,
                    }
                )
                chunk_index += 1

            if end >= length:
                break
            next_start = max(end - overlap, start + 1)
            start = next_start

    return chunks


def ingest_repo_docs(
    docs_dir: Optional[Path] = None,
    persist_dir: Optional[Path] = None,
) -> dict[str, Any]:

    src_dir = Path(docs_dir) if docs_dir is not None else DEFAULT_DOCS_DIR
    if not src_dir.exists():
        return {
            "ok": False,
            "error": f"Docs directory not found: {src_dir}",
            "files": [],
            "chunks_ingested": 0,
        }

    md_files = sorted(src_dir.glob("*.md"))
    collection = _get_collection(persist_dir)
    ingested_at = date.today().isoformat()

    ids: list[str] = []
    documents: list[str] = []
    metadatas: list[dict[str, Any]] = []
    file_summary: list[dict[str, Any]] = []

    for md_path in md_files:
        text = md_path.read_text(encoding="utf-8")
        try:
            rel_source = str(md_path.resolve().relative_to(REPO_ROOT))
        except ValueError:
            rel_source = md_path.name

        chunks = split_markdown_by_heading(text, source=rel_source)
        for item in chunks:
            raw_key = f"{item['source']}::{item['chunk_index']}"
            chunk_id = hashlib.sha1(raw_key.encode("utf-8")).hexdigest()[:16]
            ids.append(chunk_id)
            documents.append(item["content"])
            metadatas.append(
                {
                    "source": item["source"],
                    "filename": md_path.name,
                    "heading": item["heading"],
                    "chunk_index": item["chunk_index"],
                    "ingested_at": ingested_at,
                }
            )
        file_summary.append({"source": rel_source, "chunks": len(chunks)})

    if ids:
        collection.upsert(ids=ids, documents=documents, metadatas=metadatas)

    return {
        "ok": True,
        "persist_dir": str(get_persist_dir(persist_dir)),
        "collection": get_collection_name(),
        "ingested_at": ingested_at,
        "files": file_summary,
        "chunks_ingested": len(ids),
        "total_documents": collection.count(),
    }


def search_local_rag(
    query: str,
    *,
    top_k: int = 4,
    persist_dir: Optional[Path] = None,
) -> list[RagChunk]:

    clean_query = query.strip()
    if not clean_query or top_k <= 0:
        return []

    target_dir = get_persist_dir(persist_dir)
    if not target_dir.exists():
        return []

    collection = _get_collection(target_dir)
    count = collection.count()
    if count == 0:
        return []

    n_results = min(top_k, count)
    result = collection.query(
        query_texts=[clean_query],
        n_results=n_results,
        include=["documents", "metadatas", "distances"],
    )

    ids_list = (result.get("ids") or [[]])[0]
    docs_list = (result.get("documents") or [[]])[0]
    metas_list = (result.get("metadatas") or [[]])[0]
    dists_list = (result.get("distances") or [[]])[0]

    chunks: list[RagChunk] = []
    for cid, doc, meta, dist in zip(ids_list, docs_list, metas_list, dists_list):
        meta = meta or {}

        score = round(1.0 - float(dist), 4) if dist is not None else 0.0
        heading = str(meta.get("heading", ""))
        title = heading or str(meta.get("filename", ""))
        chunks.append(
            RagChunk(
                chunk_id=str(cid),
                content=str(doc or ""),
                source=str(meta.get("source", "unknown")),
                heading=heading,
                chunk_index=int(meta.get("chunk_index", 0)),
                score=score,
                provider="local_chroma",
                ingested_at=str(meta.get("ingested_at", "")),
                kind="知识库",
                title=title,
            )
        )
    return chunks


def _get_zhihu_config() -> tuple[str, list[str]]:

    secret = os.getenv("ZHIHU_ACCESS_SECRET", "").strip()
    raw_kb_ids = os.getenv("ZHIHU_KB_ID", "").strip()
    kb_ids = [item.strip() for item in raw_kb_ids.split(",") if item.strip()]
    return secret, kb_ids


def clear_zhihu_kb_cache() -> None:

    with _zhihu_cache_lock:
        _zhihu_cache.clear()


def _read_zhihu_cache(
    cache_key: tuple[str, tuple[str, ...], str, int],
) -> Optional[list[RagChunk]]:
    now = time.monotonic()
    with _zhihu_cache_lock:
        entry = _zhihu_cache.get(cache_key)
        if entry is None:
            return None
        cached_at, chunks = entry
        if now - cached_at < ZHIHU_CACHE_TTL_SECONDS:
            return list(chunks)
        _zhihu_cache.pop(cache_key, None)
        return None


def _write_zhihu_cache(
    cache_key: tuple[str, tuple[str, ...], str, int],
    chunks: list[RagChunk],
) -> None:
    now = time.monotonic()
    with _zhihu_cache_lock:
        expired = [
            key
            for key, (ts, _) in _zhihu_cache.items()
            if now - ts >= ZHIHU_CACHE_TTL_SECONDS
        ]
        for key in expired:
            _zhihu_cache.pop(key, None)
        while len(_zhihu_cache) >= ZHIHU_CACHE_MAX_SIZE:
            oldest_key = min(_zhihu_cache.items(), key=lambda item: item[1][0])[0]
            _zhihu_cache.pop(oldest_key, None)
        _zhihu_cache[cache_key] = (now, list(chunks))


def _parse_zhihu_items(items: Any) -> list[RagChunk]:

    if not isinstance(items, list):
        return []

    chunks: list[RagChunk] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        doc_name = str(item.get("DocName") or "").strip()
        recall_id = str(item.get("RecallContentID") or "").strip()
        raw_contents = item.get("Content")
        if isinstance(raw_contents, str):
            contents: list[Any] = [raw_contents]
        elif isinstance(raw_contents, list):
            contents = raw_contents
        else:
            continue

        for idx, part in enumerate(contents):
            if not isinstance(part, str):
                continue
            text = part.strip()
            if not text:
                continue
            if recall_id:
                chunk_id = f"zhihu:{recall_id}:{idx}"
            else:
                digest = hashlib.sha1(
                    f"{doc_name}::{idx}::{text}".encode("utf-8")
                ).hexdigest()[:16]
                chunk_id = f"zhihu:{digest}"
            chunks.append(
                RagChunk(
                    chunk_id=chunk_id,
                    content=text,
                    source="知乎知识库",
                    heading=doc_name,
                    chunk_index=idx,
                    score=0.0,
                    provider="zhihu_kb",
                    ingested_at="",
                    kind="知乎知识库",
                    title=doc_name,
                )
            )
    return chunks


def search_zhihu_kb(
    query: str,
    limit: int = 5,
    *,
    scope: str = "personal",
) -> list[RagChunk]:

    clean_query = query.strip()
    if not clean_query:
        return []

    secret, kb_ids = _get_zhihu_config()
    if not secret or not kb_ids:
        missing = [
            name
            for name, present in (
                ("ZHIHU_ACCESS_SECRET", bool(secret)),
                ("ZHIHU_KB_ID", bool(kb_ids)),
            )
            if not present
        ]
        logger.info("Zhihu KB skipped: missing env %s", ", ".join(missing))
        return []

    clamped_limit = max(1, min(10, int(limit)))
    recall_scope = scope.strip() or "personal"
    cache_key = (clean_query, tuple(kb_ids), recall_scope, clamped_limit)

    cached = _read_zhihu_cache(cache_key)
    if cached is not None:
        return cached

    headers = {
        "Authorization": f"Bearer {secret}",
        "X-Request-Timestamp": str(int(time.time())),
        "Content-Type": "application/json",
    }
    payload = {
        "Query": clean_query,
        "KnowledgeBaseIDs": kb_ids,
        "RecallScopes": [recall_scope],
        "Limit": clamped_limit,
    }

    try:
        response = httpx.post(
            ZHIHU_KB_SEARCH_URL,
            headers=headers,
            json=payload,
            timeout=ZHIHU_KB_TIMEOUT_SECONDS,
        )
        response.raise_for_status()
        body = response.json()
    except httpx.HTTPStatusError as exc:
        logger.warning(
            "Zhihu KB HTTP error: status=%s",
            exc.response.status_code if exc.response is not None else "unknown",
        )
        return []
    except Exception as exc:
        logger.warning("Zhihu KB request failed: %s", type(exc).__name__)
        return []

    if not isinstance(body, dict):
        logger.warning("Zhihu KB invalid response payload: type=%s", type(body).__name__)
        return []

    code = body.get("Code")
    if code != 0:
        hint = ZHIHU_ERROR_CODES.get(code, "未知错误") if isinstance(code, int) else "未知错误"
        logger.warning(
            "Zhihu KB search error: Code=%s (%s) Message=%s",
            code,
            hint,
            body.get("Message", ""),
        )
        return []

    data = body.get("Data")
    items = data.get("Items") if isinstance(data, dict) else []
    chunks = _parse_zhihu_items(items)
    _write_zhihu_cache(cache_key, chunks)
    return list(chunks)


def _dedup_key(content: str) -> str:
    return re.sub(r"\s+", " ", content.strip())[:80]


def merge_rag_chunks(
    local_chunks: list[RagChunk],
    zhihu_chunks: list[RagChunk],
    *,
    max_results: int,
) -> list[RagChunk]:

    if max_results <= 0:
        return []
    merged: list[RagChunk] = []
    seen_keys: set[str] = set()
    for chunk in (*local_chunks, *zhihu_chunks):
        key = _dedup_key(chunk.content)
        if not key or key in seen_keys:
            continue
        seen_keys.add(key)
        merged.append(chunk)
        if len(merged) >= max_results:
            break
    return merged


def search_rag(
    query: str,
    *,
    top_k: int = 4,
    include_zhihu: bool = True,
    persist_dir: Optional[Path] = None,
) -> list[RagChunk]:

    if top_k <= 0 or not query.strip():
        return []

    local_hits = search_local_rag(query, top_k=top_k, persist_dir=persist_dir)
    if not include_zhihu:
        return merge_rag_chunks(local_hits, [], max_results=top_k)

    zhihu_hits = search_zhihu_kb(query, limit=top_k)
    if not zhihu_hits:
        return merge_rag_chunks(local_hits, [], max_results=top_k)

    return merge_rag_chunks(local_hits, zhihu_hits, max_results=top_k + 2)


def get_rag_status(persist_dir: Optional[Path] = None) -> dict[str, Any]:

    target_dir = get_persist_dir(persist_dir)
    chroma_status: dict[str, Any] = {
        "ready": False,
        "persistDir": str(target_dir),
        "collection": get_collection_name(),
        "documentCount": 0,
    }
    try:
        if target_dir.exists():
            col = _get_collection(target_dir)
            count = col.count()
            chroma_status["documentCount"] = count
            chroma_status["ready"] = count > 0
    except Exception as exc:
        chroma_status["error"] = type(exc).__name__

    zhihu_secret, zhihu_kb_ids = _get_zhihu_config()
    zhihu_configured = bool(zhihu_secret and zhihu_kb_ids)
    return {
        "chroma": chroma_status,
        "zhihu": {
            "status": "ready" if zhihu_configured else "unconfigured",
            "configured": zhihu_configured,
            "kbCount": len(zhihu_kb_ids),
            "cacheTtlSeconds": int(ZHIHU_CACHE_TTL_SECONDS),
        },
    }


def _cli() -> None:
    parser = argparse.ArgumentParser(description="Crossveil local Chroma RAG utility")
    subparsers = parser.add_subparsers(dest="command", required=True)

    ingest_parser = subparsers.add_parser("ingest", help="Chunk and ingest repo doc/*.md into Chroma")
    ingest_parser.add_argument("--docs-dir", type=Path, default=None)
    ingest_parser.add_argument("--persist-dir", type=Path, default=None)

    query_parser = subparsers.add_parser("query", help="Search local Chroma (and optional Zhihu KB)")
    query_parser.add_argument("text", type=str, help="Query text")
    query_parser.add_argument("--top-k", type=int, default=4)
    query_parser.add_argument("--persist-dir", type=Path, default=None)
    query_parser.add_argument("--include-zhihu", action="store_true", help="Also query Zhihu KB if configured")

    args = parser.parse_args()
    if args.command == "ingest":
        import json

        summary = ingest_repo_docs(docs_dir=args.docs_dir, persist_dir=args.persist_dir)
        print(json.dumps(summary, ensure_ascii=False, indent=2))
    elif args.command == "query":
        import json

        hits = search_rag(
            args.text,
            top_k=args.top_k,
            include_zhihu=args.include_zhihu,
            persist_dir=args.persist_dir,
        )
        print(json.dumps([h.to_dict() for h in hits], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    _cli()
