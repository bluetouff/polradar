"""Read a public MCP document while keeping the observed response and revision."""

import json


def read_document(tool, arguments, endpoint, site_revision, rpc):
    arguments = {**arguments, "expectedRevision": site_revision}
    try:
        result = rpc("tools/call", {"name": tool, "arguments": arguments}, endpoint=endpoint)
        envelope = result["structuredContent"]
        if envelope.get("revisionDuSite") != site_revision or result.get("isError"):
            return None
        return {
            "tool": tool, "arguments": arguments, "envelope": envelope, "error": False,
            "result_bytes": len(json.dumps(result, ensure_ascii=False, separators=(",", ":")).encode()),
        }
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return None
