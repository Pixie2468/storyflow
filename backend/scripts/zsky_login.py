#!/usr/bin/env python3
"""One-time official OAuth 2.1 PKCE login helper for ZSky AI MCP (`https://zsky.ai/mcp`).

Usage (run locally with a browser — zero extra packages beyond `httpx`):
    cd backend
    .venv/bin/python scripts/zsky_login.py

It discovers ZSky's OAuth endpoints, registers a public PKCE client if supported,
opens the browser login page, captures the callback on localhost, and prints
`ZSKY_MCP_TOKEN=...` to paste into `backend/.env` and Vercel Environment Variables.
"""

from __future__ import annotations

import base64
import hashlib
import http.server
import json
import os
import re
import secrets
import sys
import urllib.parse
import webbrowser

import httpx

MCP_URL = os.getenv("ZSKY_MCP_URL", "https://zsky.ai/mcp").strip().rstrip("/")
_PARTS = urllib.parse.urlsplit(MCP_URL)
ORIGIN = f"{_PARTS.scheme}://{_PARTS.netloc}"
PORT = int(os.getenv("ZSKY_OAUTH_PORT", "8765"))
REDIRECT_URI = f"http://127.0.0.1:{PORT}/callback"
_RESOURCE_META_RE = re.compile(r'resource_metadata="([^"]+)"', re.IGNORECASE)


def _pkce_pair() -> tuple[str, str]:
    verifier = base64.urlsafe_b64encode(secrets.token_bytes(32)).rstrip(b"=").decode("ascii")
    challenge = (
        base64.urlsafe_b64encode(hashlib.sha256(verifier.encode("ascii")).digest())
        .rstrip(b"=")
        .decode("ascii")
    )
    return verifier, challenge


def _discover_oauth(client: httpx.Client) -> tuple[str, str, str | None, str, str]:
    """RFC 9728 path-scoped discovery supporting `WWW-Authenticate` + `mcp.zsky.ai` auth server."""
    candidates: list[str] = []
    try:
        probe = client.get(MCP_URL)
        www_auth = probe.headers.get("www-authenticate", "")
        match = _RESOURCE_META_RE.search(www_auth)
        if match:
            candidates.append(match.group(1).strip())
    except Exception:
        pass

    path = _PARTS.path.rstrip("/")
    if path:
        candidates.append(f"{ORIGIN}/.well-known/oauth-protected-resource{path}")
    candidates.extend([
        f"{ORIGIN}/.well-known/oauth-protected-resource",
        "https://mcp.zsky.ai/.well-known/oauth-protected-resource/mcp",
        "https://mcp.zsky.ai/.well-known/oauth-protected-resource",
    ])

    auth_server = "https://mcp.zsky.ai"
    resource = MCP_URL
    scope = "zsky:generate offline_access"

    for url in candidates:
        try:
            pr = client.get(url)
        except Exception:
            continue
        if pr.status_code != 200:
            continue
        try:
            body = pr.json() or {}
        except ValueError:
            continue
        servers = body.get("authorization_servers") or []
        if servers:
            auth_server = str(servers[0]).rstrip("/")
        if body.get("resource"):
            resource = str(body["resource"]).strip()
        supported = body.get("scopes_supported") or []
        if supported:
            scope = " ".join(dict.fromkeys([*supported, "offline_access"]))
        break

    meta_resp = client.get(f"{auth_server}/.well-known/oauth-authorization-server")
    if meta_resp.status_code != 200:
        raise RuntimeError(
            f"OAuth discovery failed (HTTP {meta_resp.status_code}) at {auth_server}. "
            "Check https://zsky.ai/mcp documentation for current OAuth URLs."
        )
    meta = meta_resp.json()
    auth_ep = str(meta["authorization_endpoint"])
    token_ep = str(meta["token_endpoint"])
    reg_ep = str(meta.get("registration_endpoint") or "").strip() or None
    supported_as = set(meta.get("scopes_supported") or [])
    if supported_as:
        wanted = [s for s in scope.split() if s in supported_as]
        if wanted:
            scope = " ".join(wanted)
    print(f"Auth server: {auth_server} | resource: {resource} | scope: {scope}")
    return auth_ep, token_ep, reg_ep, resource, scope


def _register_client(client: httpx.Client, reg_ep: str) -> str:
    existing = os.getenv("ZSKY_OAUTH_CLIENT_ID", "").strip()
    if existing:
        return existing
    resp = client.post(
        reg_ep,
        json={
            "client_name": "StoryVerse Local OAuth Helper",
            "redirect_uris": [REDIRECT_URI],
            "grant_types": ["authorization_code", "refresh_token"],
            "response_types": ["code"],
            "token_endpoint_auth_method": "none",
        },
    )
    if resp.status_code >= 400:
        raise RuntimeError(
            f"Dynamic client registration failed (HTTP {resp.status_code}): {resp.text[:300]}"
        )
    data = resp.json()
    cid = str(data.get("client_id") or "").strip()
    if not cid:
        raise RuntimeError(f"Registration response missing client_id: {data}")
    return cid


def main() -> int:
    with httpx.Client(timeout=20.0, follow_redirects=True) as client:
        print(f"Discovering OAuth metadata for {MCP_URL}...")
        auth_ep, token_ep, reg_ep, resource, scope = _discover_oauth(client)

        if not reg_ep and not os.getenv("ZSKY_OAUTH_CLIENT_ID", "").strip():
            print(
                "ZSky did not advertise dynamic registration. Set ZSKY_OAUTH_CLIENT_ID and re-run.",
                file=sys.stderr,
            )
            return 1

        client_id = _register_client(client, reg_ep) if reg_ep else os.environ["ZSKY_OAUTH_CLIENT_ID"].strip()
        verifier, challenge = _pkce_pair()
        state = secrets.token_urlsafe(16)

        query = urllib.parse.urlencode(
            {
                "response_type": "code",
                "client_id": client_id,
                "redirect_uri": REDIRECT_URI,
                "state": state,
                "scope": scope,
                "code_challenge": challenge,
                "code_challenge_method": "S256",
                "resource": resource,
            }
        )
        login_url = f"{auth_ep}?{query}"

        received: dict[str, str] = {}

        class _Handler(http.server.BaseHTTPRequestHandler):
            def do_GET(self) -> None:  # noqa: N802
                parsed = urllib.parse.urlsplit(self.path)
                if parsed.path != "/callback":
                    self.send_response(404)
                    self.end_headers()
                    return
                params = urllib.parse.parse_qs(parsed.query)
                if params.get("error"):
                    received["error"] = params["error"][0]
                if params.get("state", [""])[0] != state:
                    received["error"] = "OAuth state mismatch."
                elif params.get("code"):
                    received["code"] = params["code"][0]
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.end_headers()
                self.wfile.write(
                    b"<h3>ZSky login captured! You can close this tab and return to your terminal.</h3>"
                )

            def log_message(self, format: str, *args: object) -> None:  # noqa: A002
                return

        server = http.server.HTTPServer(("127.0.0.1", PORT), _Handler)
        print("\nOpening browser to authorize StoryVerse with ZSky AI:")
        print(login_url)
        webbrowser.open(login_url)
        server.handle_request()
        server.server_close()

        if "error" in received:
            print(f"OAuth failed: {received['error']}", file=sys.stderr)
            return 1
        code = received.get("code")
        if not code:
            print("No authorization code received.", file=sys.stderr)
            return 1

        token_resp = client.post(
            token_ep,
            data={
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": REDIRECT_URI,
                "client_id": client_id,
                "code_verifier": verifier,
                "resource": resource,
            },
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )
        if token_resp.status_code >= 400:
            print(
                f"Token exchange failed (HTTP {token_resp.status_code}): {token_resp.text[:350]}",
                file=sys.stderr,
            )
            return 1
        tokens = token_resp.json()
        access_token = str(tokens.get("access_token") or "").strip()
        if not access_token:
            print(f"Token response missing access_token: {json.dumps(tokens)[:300]}", file=sys.stderr)
            return 1

        print("\n" + "=" * 64)
        print("PASTE THESE INTO backend/.env AND VERCEL BACKEND ENV:")
        print(f"ZSKY_MCP_TOKEN={access_token}")
        if tokens.get("refresh_token"):
            print(f"ZSKY_REFRESH_TOKEN={tokens['refresh_token']}")
            print(f"ZSKY_OAUTH_CLIENT_ID={client_id}")
        if tokens.get("expires_in"):
            print(f"# expires_in={tokens['expires_in']} seconds")
        print("=" * 64)
        return 0


if __name__ == "__main__":
    raise SystemExit(main())
