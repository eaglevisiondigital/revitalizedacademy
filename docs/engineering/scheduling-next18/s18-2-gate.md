# S18-2 gate and mode

MODE A, the key gate stands LIFTED and the current Netlify preview host ANSWERS, so hosted proof can start on the served exact-head preview.

Required surfaces declared before the probe. Netlify deploy listing and deploy metadata are provider evidence. Both network checks require their exact HOSTED PREVIEW endpoints and an origin response. No alternate host, proxy, tunnel, or indirect fetch was selected.

## Netlify provider and key evidence

Netlify Open Deployments for site `ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06` listed `revitalizedacademy: ready (6b0ed26456a14862ba9b02d2)` first, with `codex/rva-r12-6 · deploy-preview` and `https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app/`. Get Deploy returned the following fields for that deployment.

```json
{"id":"6b0ed26456a14862ba9b02d2","state":"ready","published_at":null,"context":"deploy-preview","commit_ref":"a51a4f00c229375c6ad8835dae93aa49a1dcdc56","review_id":160,"branch":"codex/rva-r12-6","links":{"permalink":"https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app","alias":"https://deploy-preview-160--revitalizedacademy.netlify.app","branch":null}}
```

The current preview permalink serves the marker below with HTTP 200 and the exact current PR #160 head. The `published_at` field is null. The earlier deploy identified in the bundle as the published key-gate proof has the same field state in a read-only Get Deploy lookup. The exact-head permalink response establishes availability on the test surface.

```json
{"id":"6b0ec55d77d6525df715d7a1","state":"ready","published_at":null,"context":"deploy-preview"}
```

DT's supplied key-gate record states that `RVA_R12_PREVIEW_PUBLISHABLE_KEY` exists in Netlify, scoped to Builds with a Deploy Previews value only, verified December 1, 2026 at 07:04 CST. That record identifies successful deploy `6b0ec55d77d6525df715d7a1` at `93be693f7890cf553fb70293ca43dcef34361ead` and quotes the served marker `{"head":"93be693f7890cf553fb70293ca43dcef34361ead","projectRef":"ferlxtisjxdvkjkgkqiy"}`. Current Get Deploy exposes no named variable-binding field. No key value was read or recorded. Action-board item 11 stays closed.

## Exact preview build marker

Command: `curl -sS --max-time 15 -D - -o <body> -w 'connect=%{http_connect} HTTP=%{http_code}\n' https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app/scheduling-build.json`.

```text
https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app/scheduling-build.json
HTTP/1.1 200 OK
date: Tue, 01 Dec 2026 14:50:33 GMT
server: envoy

HTTP/2 200
accept-ranges: bytes
age: 0
cache-control: public,max-age=0,must-revalidate
cache-status: "Netlify Edge"; fwd=miss; fwd-status=200; stored
content-security-policy: connect-src 'self' https://ferlxtisjxdvkjkgkqiy.supabase.co wss://ferlxtisjxdvkjkgkqiy.supabase.co; form-action 'self'; object-src 'none'; base-uri 'self'; worker-src 'none'
content-type: application/json
date: Tue, 01 Dec 2026 14:50:34 GMT
etag: "ca10588a06979138082054c513ab227e-ssl"
referrer-policy: strict-origin-when-cross-origin
server: envoy
strict-transport-security: max-age=31536000; includeSubDomains; preload
x-content-type-options: nosniff
x-frame-options: SAMEORIGIN
x-nf-request-id: 01M8S1C1QHBXEYGK89E3VR0ZF1
x-robots-tag: noindex, nofollow, noarchive
x-robots-tag: noindex
content-length: 88
x-envoy-upstream-service-time: 474

connect=200 HTTP=200
curl exit 0
{"head":"a51a4f00c229375c6ad8835dae93aa49a1dcdc56","projectRef":"ferlxtisjxdvkjkgkqiy"}
```

## Exact preview Supabase route

Command: `curl -sS --max-time 15 -D - -o <body> -w 'connect=%{http_connect} HTTP=%{http_code}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co/rest/v1/`.

```text
https://ferlxtisjxdvkjkgkqiy.supabase.co/rest/v1/
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Tue, 01 Dec 2026 14:50:34 GMT
server: envoy
connection: close

curl: (56) CONNECT tunnel failed, response 403
connect=403 HTTP=000
curl exit 56
```

The Managed Cloud Environment admin owns restoration of direct access to the exact preview Supabase host and an origin-response readback. The observed refusal is reachability evidence for the backend. The Netlify permalink remains available for the anonymous landing check. Any downstream check without live evidence stays unrun.
