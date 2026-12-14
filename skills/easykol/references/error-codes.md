# Error Codes

The API helper signals outcome via exit code and a JSON body. Get the list with
`node "{baseDir}/scripts/api.cjs" exit-codes`.

| Code | Name                 | Meaning                              | Recovery                                              |
|------|----------------------|--------------------------------------|-------------------------------------------------------|
| 0    | `OK`                 | Success                              | Use `data`.                                           |
| 1    | `GENERIC`            | Unspecified failure                  | Report message. Check the original task before retrying a write.          |
| 2    | `UNAUTH`             | No / invalid key                     | `node "{baseDir}/scripts/api.cjs" auth --key-stdin --email <email>`.           |
| 3    | `QUOTA`              | Not enough credits                   | Stop; tell user; share `action.url` if present.       |
| 4    | `FORBIDDEN`          | Feature not in plan                  | Explain; suggest upgrade.                             |
| 5    | `NETWORK`            | Connectivity / backend down          | For paid searches, recover the same key/task; never replace it.                   |
| 6    | `PARAMS`             | Invalid arguments                    | Re-read `node "{baseDir}/scripts/api.cjs" schema <cmd>`; fix flags.            |
| 7    | `RATELIMIT`          | Too many requests                    | Back off for reads. Check a write outcome before repeating it.            |
| 8    | `BUDGET`             | User budget required or reached      | Stop; ask the user how many AI credits they want to spend, then run `budget-start --points <N>` or `budget-topup --points <N>`. |

## Output envelope

Success:

```json
{ "status": "ok", "data": { }, "action": { "url": "…", "hint": "…" } }
```

Failure (process also exits with the code):

```json
{ "status": "error", "error": { "code": 8, "message": "…" }, "action": { "hint": "…" } }
```

`action` appears only when the user must do something (top up, authenticate, approve
spend). Never fabricate `action.url` — surface it only when the API helper provides it.

## How the API helper maps HTTP → exit code

The backend wraps responses as `{ statusCode, error, message, data }`. The API helper maps the
HTTP status to an exit code: 401→2, 403→4, 402 / "quota" message→3, 429→7, 400→6,
5xx / network→5, other→1.

V2 404 maps to exit 6 with a deployment or ownership hint. The Skill preserves
the requested search contract.

A backend `Route ... not found` response means the deployed route is unavailable.
Distinguish it from a missing or inaccessible record on an existing route. If
validation rejects a field present in the helper schema, verify the endpoint’s
deployed contract. For an unsupported hard filter, keep the requested criterion
and report it as pending. On paid operations, use a free preparation or check the
deployed API contract where available before submitting. Confirm saved filters,
returned evidence and billing data before reporting the feature worked. An
accepted request alone may leave an older option unapplied.

409 identifies a conflicting key or existing continuation. Read that task instead of
creating a new key. Polling timeout returns the existing task with pollingTimedOut.

Exit code **8** is enforced by both the API helper and the server budget guard (`3951 EXTERNAL_BUDGET_REQUIRED`, `3952 EXTERNAL_BUDGET_NOT_FOUND`, `3953 EXTERNAL_BUDGET_CLOSED`, `3954 EXTERNAL_BUDGET_EXCEEDED`). Treat it as a hard stop until the user states a budget or approves a top-up.

## External API response status codes

Check the HTTP status first. In a JSON API response, `statusCode` is the
EasyKOL business code and `error` is the error key. `message` is display text.
A successful JSON request usually returns `1000` with `error: null`.
Gateway failures and unmatched routes may use a different body format.

| HTTP | Business code | Meaning and handling |
| --- | --- | --- |
| 200 | `1000` for JSON | Request succeeded. Task status is reported separately in `data.status`. |
| 201 | `1000` for email template creation | Template created. |
| 400 | `1400`, `1450` or a method-specific code | Invalid input or schema validation failed. Required headers can fail validation here. |
| 401 | `1401` | Credentials failed authentication. |
| 403 | `1403` or a membership/credit-specific code | Access, account or quota prevented the request. Use the business code and message to distinguish the cause. |
| 404 | `1404` or a resource-specific code such as `3401` | The requested resource is missing or inaccessible. An unmatched URL can return a different response body. |
| 409 | `1409` | Conflicting input or task state. Use the original request ID or read the existing task before submitting again. |
| 429 | `1429` or `1500` in a generic route-limit response | Back off. Follow `Retry-After` when available. |
| 500 | `1500` for a generic service error | Retry eligible reads with bounded backoff. Check the original write outcome before resubmitting. |
| 503 | `1503` when returned by the application | Service temporarily unavailable. |
| 502, 504 | May be absent | Handle gateway errors using their HTTP status. |

V2 search export returns HTTP `200` and a binary XLSX workbook on success.
A task poll can return HTTP `200` with a failed task status. Review each
endpoint's task state and result fields before continuing or retrying.

For support, share the documented method and path, HTTP status, business code
and optional `traceId`. Keep credentials, private URLs and payloads out of logs
and support examples.

## `GET /external/v1/kol` error codes

Success returns HTTP `200` with `statusCode: 1000` and `error: null`.

Application errors normally return `{ statusCode, error, message, data }` and may include `traceId`.
Membership and credit checks return HTTP `403` and may omit `traceId`.

### Validation & request errors

| HTTP | `statusCode` | `error` | Meaning / common triggers | Handling |
|------|--------------|---------|---------------------------|----------|
| 400 | `1450` | `VALIDATION_ERROR` | Missing or empty required headers (`ek-api-key`, `ek-api-email`) or missing `url` query parameter. | Provide non-empty auth headers and a `url` parameter. |
| 400 | `1400` | `BAD_REQUEST` | Cannot identify platform from `url`, unsupported platform (supported: `TIKTOK`, `YOUTUBE`, `INSTAGRAM`, `TWITTER`), or cannot parse a creator handle/ID from `url`. | Pass a valid profile URL on a supported platform. |

### Authentication & API key permission errors

| HTTP | `statusCode` | `error` | Meaning / common triggers | Handling |
|------|--------------|---------|---------------------------|----------|
| 401 | `1401` | `UNAUTHORIZED` | The supplied credentials failed authentication. | Verify the API key and bound email. |
| 403 | `1403` | `FORBIDDEN` | The credential is inactive, the account email does not match, or the credential or account lacks access. | Check key status, bound email, membership tier, and credential scope. |

### Membership & AI credit errors

The membership and credit check returns HTTP `403`, including for business codes `1902` and `1919`.

| HTTP | `statusCode` | `error` | Meaning / common triggers | Handling |
|------|--------------|---------|---------------------------|----------|
| 403 | `1902` | `MEMBERSHIP_NOT_FOUND` | Membership record not found for the caller. | Contact support or check account setup. |
| 403 | `1926` | `MEMBERSHIP_SUSPENDED` | Caller membership is suspended. | Contact support / account admin. |
| 403 | `1412` | `DEVICE_BAN` | Account is restricted by device/account policy. | Contact support. |
| 403 | `1925` | `MEMBERSHIP_NOT_EFFECTIVE` | Membership effective time is in the future. | Wait until effective date or check plan status. |
| 403 | `1901` | `MEMBERSHIP_EXPIRED` | Personal membership has expired. | Renew membership. |
| 403 | `1912` | `PAID_QUOTA_EXCEEDED` | Personal paid/trial AI credits exhausted. | Purchase additional AI credits. |
| 403 | `1913` | `PAID_INSUFFICIENT_QUOTA` | Remaining personal paid/trial AI credits are insufficient. | Purchase additional AI credits. |
| 403 | `1919` | `ENTERPRISE_NOT_FOUND` | Linked enterprise account not found. | Contact team admin or support. |
| 403 | `1924` | `ENTERPRISE_SUSPENDED` | Enterprise account is suspended. | Contact team admin or support. |
| 403 | `1923` | `ENTERPRISE_NOT_EFFECTIVE` | Enterprise plan has not taken effect yet. | Wait until effective date or contact admin. |
| 403 | `1920` | `ENTERPRISE_EXPIRED` | Enterprise plan has expired. | Renew enterprise plan. |
| 403 | `1921` | `ENTERPRISE_QUOTA_EXCEEDED` | Enterprise shared AI credits exhausted. | Top up enterprise AI credits. |
| 403 | `1922` | `ENTERPRISE_INSUFFICIENT_QUOTA` | Remaining enterprise shared AI credits are insufficient. | Top up enterprise AI credits. |
| 403 | `1935` | `ENTERPRISE_PERSONAL_TOTAL_USAGE_LIMIT_EXCEEDED` | Member reached their configured personal total usage limit in the team. | Ask team admin to adjust member limit. |
| 403 | `1927` | `ENTERPRISE_DAILY_USAGE_LIMIT_EXCEEDED` | Enterprise daily usage cap reached. | Retry after daily reset or adjust team daily cap. |
| 403 | `1928` | `ENTERPRISE_PERSONAL_DAILY_USAGE_LIMIT_EXCEEDED` | Member daily usage cap reached. | Retry after daily reset or adjust member daily cap. |

### Lookup, rate-limit & server errors

| HTTP | `statusCode` | `error` | Meaning / common triggers | Handling |
|------|--------------|---------|---------------------------|----------|
| 404 | `1404` | `NOT_FOUND` | Creator not found (`TikTok profile not found` or `KOL not found`). | Verify the creator profile still exists and the handle is exact. |
| 404 | `3401` | `PLATFORM_USER_NOT_FOUND` | Could not resolve the handle to a platform user ID on the target platform. | Verify the profile URL/handle; do not blindly retry invalid handles. |
| 429 | `1500`\* | `INTERNAL_SERVER_ERROR`\* | Route rate limit exceeded. | Detect rate limiting via **HTTP `429`** directly and back off before retrying. |
| 503 | `1503` | `SERVICE_UNAVAILABLE` | Profile lookup is temporarily unavailable. | Apply bounded backoff and retry later. |
| 500 | `1500` | `INTERNAL_SERVER_ERROR` | The service could not complete the request. | Apply bounded retry; include `traceId` if escalating to support. |

\* The body can contain the generic error. Handle the response as HTTP `429` and follow `Retry-After` when present.
