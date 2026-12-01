# S17-2 preview gate

MODE L, the hosted surface is NOT REACHABLE because the current Netlify preview permalink refused the direct connection with CONNECT 403 and returned HTTP 000.

The following surfaces were designated before verification. GitHub provides the PR and main refs, Netlify provider metadata identifies the current HOSTED PREVIEW deploy, and the exact deployment permalink and preview Supabase hostname supply the HOSTED PREVIEW route evidence.

## Deploy record and build receipt

Netlify Get Deploy for `6b0ec55d77d6525df715d7a1` returned the following fields.

```json
{"id":"6b0ec55d77d6525df715d7a1","state":"ready","updated_at":"2026-12-01T13:02:45.567Z","error_message":null,"commit_ref":"93be693f7890cf553fb70293ca43dcef34361ead","review_id":160,"branch":"codex/rva-r12-6","published_at":null,"context":"deploy-preview","links":{"permalink":"https://6b0ec55d77d6525df715d7a1--revitalizedacademy.netlify.app"}}
```

The provider record exposes no variable-binding fields. The bundle records that David approved DT's Netlify action at 06:57 CST on December 1 and that DT verified the result at 07:04 CST. Netlify read-back established `RVA_R12_PREVIEW_PUBLISHABLE_KEY` under Builds, with a value present for Deploy Previews and empty contexts for Production, Branch deploys, and Local development. Deploy `6b0ec55d77d6525df715d7a1` completed at the same candidate head and DT recorded this served marker.

```json
{"head":"93be693f7890cf553fb70293ca43dcef34361ead","projectRef":"ferlxtisjxdvkjkgkqiy"}
```

David's action board item 11 is DONE. The gate-lifted execution stands on DT's record. The provider's current `published_at: null` and the direct route denial below prevent independent read-back of the matching build receipt in this round. The provider lists the preview as `ready`.

[Netlify deploy record](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0ec55d77d6525df715d7a1)

## Direct opening preview probe

Command on the selected Codex Cloud environment:

```sh
curl --silent --show-error --max-time 15 --dump-header - --write-out '\nconnect=%{http_connect} HTTP=%{http_code}\n' 'https://6b0ec55d77d6525df715d7a1--revitalizedacademy.netlify.app/scheduling-build.json'
```

Curl exited 56. The combined output interleaved stderr with the response headers.

```text
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Tue, 01 Dec 2026 13:49:23 GMT
curl: (56) CONNECT tunnel faileserver: envoy
connection: close

d, response 403

connect=403 HTTP=000
```

No build receipt bytes were returned. The enforced runtime policy omitted the opening permalink. The refreshed candidate's current provider permalink and clearing action are recorded below.

## Direct preview Supabase probe

```sh
curl --silent --show-error --max-time 15 --dump-header - --write-out '\nconnect=%{http_connect} HTTP=%{http_code}\n' 'https://ferlxtisjxdvkjkgkqiy.supabase.co/rest/v1/'
```

Curl exited 56.

```text
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Tue, 01 Dec 2026 13:49:10 GMT
server: envoy
connection: close

curl: (56) CONNECT tunnel failed, response 403

connect=403 HTTP=000
```

The Managed Cloud Environment admin owns restoring the direct preview Supabase route and confirming an origin response for `ferlxtisjxdvkjkgkqiy`. Hosted acceptance was unrun at this check and stands at 0/18 carried and 0/24 total.

## Starting GitHub revisions

`git ls-remote origin refs/heads/main refs/pull/160/head` returned the following revisions during the opening read.

```text
bb35770b986bfd8a01601103818adabda407f8ca	refs/heads/main
93be693f7890cf553fb70293ca43dcef34361ead	refs/pull/160/head
```

## Refreshed candidate provider record and direct probe

The required evidence surface for this check is HOSTED PREVIEW provider metadata and direct access to the provider's current immutable permalink. `git ls-remote origin refs/heads/codex/rva-r12-6 refs/pull/160/head` returned both refs at the same full SHA.

```text
a51a4f00c229375c6ad8835dae93aa49a1dcdc56	refs/heads/codex/rva-r12-6
a51a4f00c229375c6ad8835dae93aa49a1dcdc56	refs/pull/160/head
```

Netlify Open Deployments listed the newest candidate-branch preview as `state: ready` with the matching immutable provider URL. Netlify Get Deploy returned the following fields.

```json
{"id":"6b0ed26456a14862ba9b02d2","state":"ready","updated_at":"2026-12-01T13:58:14.417Z","error_message":null,"commit_ref":"a51a4f00c229375c6ad8835dae93aa49a1dcdc56","review_id":160,"branch":"codex/rva-r12-6","published_at":null,"context":"deploy-preview","links":{"permalink":"https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app"},"deploy_source":"api"}
```

The provider record exposes no variable-binding fields. The refreshed deploy's immutable permalink supersedes the opening permalink.

```sh
curl --silent --show-error --max-time 15 --dump-header - --write-out '\nconnect=%{http_connect} HTTP=%{http_code}\n' 'https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app/scheduling-build.json' 2>&1
```

Curl exited 56 and returned the following.

```text
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Tue, 01 Dec 2026 13:58:23 GMT
server: envoy
connection: close

curl: (56) CONNECT tunnel failed, response 403

connect=403 HTTP=000
```

No build receipt bytes were returned on the current head. David owns this action: “In your Codex environment settings for the revitalizedacademy environment, add the current PR #160 preview host (`6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app`) to the allowed domains, and Publish”. The Managed Cloud Environment admin owns the independent Supabase route restoration. Hosted acceptance remains 0/18 carried and 0/24 total, with all 24 hosted steps unrun.

[Current Netlify deploy record](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0ed26456a14862ba9b02d2)
