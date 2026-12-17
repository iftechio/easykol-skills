import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const requestId = "c59e656c-9211-400d-be3c-ed2f098ec987";
const trialToken = `ekdem_${"T".repeat(43)}`;

async function harness(t, response = "success", redirectTarget = "/redirected") {
  const dir = mkdtempSync(join(tmpdir(), "easykol-email-"));
  const requests = [];
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    requests.push({
      method: req.method,
      path: req.url,
      body: raw ? JSON.parse(raw) : undefined,
      email: req.headers["ek-api-email"],
      ...(req.headers.authorization ? { authorization: req.headers.authorization } : {}),
    });
    if (response === "disconnect") return req.socket.destroy();
    res.setHeader("content-type", "application/json");
    if (req.url === "/api/device-auth/code") {
      return res.end(JSON.stringify({ statusCode: 1000, data: {
        purpose: "email_diagnostics", deviceCode: "a".repeat(64), userCode: "ABCD-2345",
        verificationUriComplete: "https://app.easykol.com/device-bind?user_code=ABCD-2345",
        expiresIn: 300, interval: 5,
      }}));
    }
    if (req.url === "/api/device-auth/token") {
      return res.end(JSON.stringify({ statusCode: 1000, data: {
        status: "approved", token: trialToken, expiresAt: new Date(Date.now() + 900_000).toISOString(),
      }}));
    }
    if (response === "error") {
      res.statusCode = 503;
      return res.end('{"message":"unavailable"}');
    }
    if (response === "request-conflict") {
      res.statusCode = 409;
      const data = req.url.endsWith("/check")
        ? { code: "EMAIL_CHECK_PRICE_CHANGED", costPoints: 0.01 }
        : { code: "EMAIL_DRAFT_SEND_EXISTS", requestId };
      return res.end(JSON.stringify({ data }));
    }
    if (typeof response === "number" && req.url !== redirectTarget) {
      res.statusCode = response;
      res.setHeader("location", redirectTarget);
      return res.end();
    }
    if (req.method === "PUT" && req.url.endsWith("/followups")) {
      if (response === "empty-sequence-receipt") return res.end();
      const templateId = decodeURIComponent(req.url.split("/").at(-2));
      const { followupEmails } = JSON.parse(raw);
      return res.end(JSON.stringify({
        statusCode: 200,
        data: {
          templateId: response === "wrong-template" ? "another-template" : templateId,
          followupEmails: response === "wrong-sequence" ? [] : followupEmails,
        },
      }));
    }
    const data =
      req.url === "/external/v1/email/send"
        ? response === "missing-record"
          ? {}
          : {
              record: {
                id: "record-1",
                submissionState:
                  response === "unconfirmed" ? "UNCONFIRMED" : "ACCEPTED",
                sentAt:
                  response === "unconfirmed" ? null : "2026-11-17T10:00:00Z",
              },
              followupThread: null,
            }
        : { id: "record-1" };
    res.end(
      JSON.stringify({
        statusCode: 200,
        error: null,
        message: "Success",
        data,
      }),
    );
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  writeFileSync(
    join(dir, "config.json"),
    JSON.stringify({
      apiKey: "test-only",
      email: "actor@example.com",
      apiBase: base,
    }),
  );
  writeFileSync(
    join(dir, "active-budget.json"),
    JSON.stringify({
      budgetId: "bgt_fixture",
      status: "ACTIVE",
      label: null,
      maxPoints: 1000,
      spentPoints: 0,
      reservedPoints: 0,
      remainingPoints: 1000,
      apiBase: base,
    }),
  );
  const bodyPath = join(dir, "body.json");
  writeFileSync(
    bodyPath,
    JSON.stringify({
      email: "recipient@example.com",
      subject: "Hello",
      content: "Hi",
    }),
  );
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  });
  const run = (args, stdin) =>
    new Promise((resolve) => {
      const child = spawn(process.execPath, [process.env.EASYKOL_TEST_ENTRY || "dist/index.js", ...args], {
        env: {
          ...process.env,
          EASYKOL_CONFIG_DIR: dir,
          EASYKOL_API_BASE: base,
        },
        stdio: ["pipe", "pipe", "pipe"],
      });
      let out = "",
        err = "";
      child.stdout.on("data", (v) => (out += v));
      child.stderr.on("data", (v) => (err += v));
      child.stdin.end(stdin);
      child.on("close", (code) =>
        resolve({ code, json: out.trim() ? JSON.parse(out) : null, err }),
      );
    });
  return { run, requests, bodyPath };
}

test("template writes preserve JSON, auth identity and encoded template ID", async (t) => {
  const h = await harness(t);
  const body = {
    name: "Collaboration",
    content: "Hello {{nickname}}\nHi",
    cc: ["team@example.com"],
  };
  const r = await h.run(
    ["email-template-update", "--id", "tpl/a", "--shared", "--body-file", "-"],
    JSON.stringify(body),
  );
  assert.equal(r.code, 0);
  assert.deepEqual(h.requests, [
    {
      method: "PATCH",
      path: "/external/v1/email/enterprise/templates/tpl%2Fa",
      body,
      email: "actor@example.com",
    },
  ]);
});
test("the selected template is remembered across invocations for the intended project", async (t) => {
  const h = await harness(t);
  const choose = ["email-project-template-set", "--project-id", "spring", "--template-id"];
  assert.equal((await h.run([...choose, "wrong-template"])).code, 6);
  assert.equal((await h.run([...choose, "record-1"])).code, 0);
  const get = ["email-project-template-get", "--project-id"];
  assert.deepEqual((await h.run([...get, "spring"])).json.data, { projectId: "spring", templateId: "record-1" });
  assert.deepEqual((await h.run([...get, "winter"])).json.data, { projectId: "winter", templateId: null });
  assert.deepEqual(h.requests.map(({ method, path }) => [method, path]), [
    ["GET", "/external/v1/email/templates/wrong-template"],
    ["GET", "/external/v1/email/templates/record-1"],
  ]);
});
test("actual send requires explicit flag and makes no request when absent", async (t) => {
  const h = await harness(t);
  const r = await h.run(["email-send", "--body-file", h.bodyPath]);
  assert.equal(r.code, 6);
  const prefilled = await h.run(
    ["email-send", "--body-file", "-"],
    JSON.stringify({
      email: "recipient@example.com",
      subject: "Hello",
      content: "Hi",
      confirmSend: true,
    }),
  );
  assert.equal(prefilled.code, 6);
  assert.equal(h.requests.length, 0);
});

test("checks use a free-only cap unless the user authorizes the paid rate", async (t) => {
  const h = await harness(t);
  const payload = { requestId, subject: "Outreach", content: "Let's collaborate", maxCostPoints: 42 };
  const check = ["email-check", "--body-file", "-"];
  assert.equal((await h.run(["email-check-quote"])).code, 0);
  assert.equal((await h.run(check, JSON.stringify(payload))).code, 0);
  assert.equal((await h.run([...check, "--confirm-spend"], JSON.stringify(payload))).code, 0);
  assert.deepEqual(h.requests.map(({ method, path, body }) => [method, path, body]), [
    ["GET", "/external/v1/email/check/quote", undefined],
    ["POST", "/external/v1/email/check", { ...payload, maxCostPoints: 0 }],
    ["POST", "/external/v1/email/check", { ...payload, maxCostPoints: 0.01 }],
  ]);
});

test("a free account can approve the check-only flow without exposing the device token", async (t) => {
  const h = await harness(t);
  assert.equal((await h.run(["email-check-quote", "--free-trial"])).code, 2);
  assert.equal(h.requests.length, 0);

  const start = await h.run(["email-check-authorize"]);
  assert.equal(start.json.data.status, "authorization_pending");
  assert.equal(start.json.data.verificationUrl, "https://app.easykol.com/device-bind?user_code=ABCD-2345");
  assert.equal(start.json.data.deviceCode, undefined);
  assert.equal(h.requests[0].body.purpose, "email_diagnostics");

  const poll = await h.run(["email-check-authorize-poll"]);
  assert.equal(poll.json.data.status, "ready");
  assert.ok(!JSON.stringify(poll.json).includes(trialToken));

  const check = ["email-check", "--free-trial", "--body-file", "-"];
  const payload = JSON.stringify({ requestId, subject: "Outreach", content: "Let's collaborate" });
  assert.equal((await h.run([...check, "--confirm-spend"], payload)).code, 6);
  assert.equal((await h.run(check, payload)).code, 0);
  assert.equal((await h.run(["email-request-status", "--request-id", requestId, "--free-trial"])).code, 0);
  assert.equal((await h.run(["email-check-quote"])).code, 0);
  assert.deepEqual(h.requests.slice(2).map(({ path, email, authorization }) => [path, email, authorization]), [
    ["/external/v1/email/check", undefined, `Bearer ${trialToken}`],
    [`/external/v1/email/requests/${requestId}`, undefined, `Bearer ${trialToken}`],
    ["/external/v1/email/check/quote", "actor@example.com", undefined],
  ]);
  assert.equal(h.requests[2].body.maxCostPoints, 0);
});

test("paid drafts require authorization and an ID before contacting EasyKOL", async (t) => {
  const h = await harness(t);
  const draft = ["email-draft", "--body-file", "-"];
  const payload = { requestId, kolId: "creator-1", brief: "Propose a product review" };
  const unconfirmed = await h.run(draft, JSON.stringify(payload));
  assert.equal(unconfirmed.code, 6);
  assert.match(unconfirmed.json.error.message, /0\.05 task points/);
  assert.equal((await h.run([...draft, "--confirm-spend"], '{"brief":"Missing ID"}')).code, 6);
  assert.equal(h.requests.length, 0);
  assert.equal((await h.run([...draft, "--confirm-spend"], JSON.stringify(payload))).code, 0);
  assert.equal(h.requests[0].path, "/external/v1/email/draft");
  assert.deepEqual(h.requests[0].body, payload);
});

test("reply analysis and counteroffers scope requests to the selected thread", async (t) => {
  const h = await harness(t);
  const threadId = "record/a";
  const payload = { requestId, currency: "USD", maxAmount: 300 };
  assert.equal((await h.run(["email-conversation-analyze", "--id", threadId])).code, 0);
  assert.equal((await h.run(
    ["email-conversation-negotiate", "--id", threadId, "--body-file", "-"],
    JSON.stringify(payload),
  )).code, 0);
  assert.deepEqual(h.requests.map(({ method, path, body }) => [method, path, body]), [
    ["POST", "/external/v1/email/conversations/record%2Fa/analyze", {}],
    ["POST", "/external/v1/email/conversations/record%2Fa/negotiate", payload],
  ]);
});

test("lost draft response preserves the ID for lookup without a second submission", async (t) => {
  const h = await harness(t, "disconnect");
  const result = await h.run(
    ["email-draft", "--body-file", "-", "--confirm-spend"],
    JSON.stringify({ requestId, kolId: "creator-1", brief: "Propose a product review" }),
  );
  assert.equal(result.code, 5);
  assert.match(result.json.action.hint, new RegExp(requestId));
  await h.run(["email-request-status", "--request-id", requestId]);
  assert.deepEqual(h.requests.map(({ method, path }) => [method, path]), [
    ["POST", "/external/v1/email/draft"],
    ["GET", `/external/v1/email/requests/${requestId}`],
  ]);
});

test("price and duplicate-send conflicts point to quote and original receipt", async (t) => {
  const h = await harness(t, "request-conflict");
  const quoted = await h.run(
    ["email-check", "--body-file", "-"],
    JSON.stringify({ requestId, subject: "Hello", content: "Let's collaborate" }),
  );
  assert.equal(quoted.code, 6);
  assert.match(quoted.json.action.hint, /email-check-quote/);
  const duplicate = await h.run(
    ["email-send", "--body-file", "-", "--confirm-send"],
    JSON.stringify({ requestId: "72d9ebae-a9d3-4bbe-ac96-fff7e62b6ab6", draftId: "draft-1" }),
  );
  assert.equal(duplicate.code, 5);
  assert.match(duplicate.json.action.hint, new RegExp(requestId));
  assert.equal(h.requests.length, 2);
});

test("approved draft sends use only the draft ID and the original request ID", async (t) => {
  const h = await harness(t);
  const send = ["email-send", "--body-file", "-", "--confirm-send"];
  const approved = { requestId, draftId: "draft-1", email: "recipient@example.com" };
  assert.equal((await h.run(send, '{"draftId":"draft-1"}')).code, 6);
  assert.equal((await h.run(send, JSON.stringify({ ...approved, content: "Different text" }))).code, 6);
  assert.equal(h.requests.length, 0);
  const result = await h.run(send, JSON.stringify(approved));
  assert.equal(result.code, 0);
  assert.deepEqual(h.requests[0].body, { ...approved, confirmSend: true });
});

test("send confirms one delivery and returns its result", async (t) => {
  const h = await harness(t);
  const r = await h.run([
    "email-send",
    "--body-file",
    h.bodyPath,
    "--confirm-send",
  ]);
  assert.equal(r.code, 0);
  assert.equal(r.json.data.record.id, "record-1");
  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].body.confirmSend, true);
});
for (const response of ["error", "disconnect"])
  test(`uncertain send (${response}) is never retried`, async (t) => {
    const h = await harness(t, response);
    const r = await h.run([
      "email-send",
      "--body-file",
      h.bodyPath,
      "--confirm-send",
    ]);
    assert.equal(r.code, 5);
    assert.equal(h.requests.length, 1);
    assert.match(JSON.stringify(r.json), /do not resend automatically/);
  });
test("scheduled change flag is required and allows an authorized clear", async (t) => {
  const h = await harness(t);
  const args = ["email-followups-set", "--id", "template", "--body-file", "-"];
  assert.equal((await h.run(args, '{"followupEmails":[]}')).code, 6);
  assert.equal(
    (await h.run(args, '{"followupEmails":[],"confirmScheduledChanges":true}'))
      .code,
    6,
  );
  assert.equal(h.requests.length, 0);
  assert.equal(
    (
      await h.run(
        [...args, "--confirm-scheduled-changes"],
        '{"followupEmails":[]}',
      )
    ).code,
    0,
  );
  assert.deepEqual(h.requests[0].body, {
    followupEmails: [],
    confirmScheduledChanges: true,
  });
  const followupEmails = [{ content: "Follow-up", daysAfter: 3 }];
  const updated = await h.run(
    [...args, "--confirm-scheduled-changes"],
    JSON.stringify({ followupEmails }),
  );
  assert.equal(updated.code, 0);
  assert.deepEqual(updated.json.data, { templateId: "template", followupEmails });
});

for (const response of ["empty-sequence-receipt", "wrong-template", "wrong-sequence"])
  test(`an unconfirmed follow-up change (${response}) is not retried`, async (t) => {
    const h = await harness(t, response);
    const result = await h.run(
      [
        "email-followups-set",
        "--id",
        "template",
        "--body-file",
        "-",
        "--confirm-scheduled-changes",
      ],
      '{"followupEmails":[{"content":"Follow-up","daysAfter":3}]}',
    );
    assert.equal(result.code, 5);
    assert.match(result.json.error.message, /uncertain; do not retry automatically/);
    assert.equal(h.requests.length, 1);
  });
test("result queries and sender configuration use email endpoints", async (t) => {
  const h = await harness(t);
  for (const args of [
    ["email-record", "--id", "record-1"],
    [
      "email-records",
      "--page",
      "2",
      "--page-size",
      "5",
      "--to",
      "a@example.com",
    ],
    ["email-sender-default", "--id", "sender-1"],
    ["email-sender-limit", "--id", "sender-1", "--body-file", "-"],
  ])
    assert.equal((await h.run(args, '{"autoEmailDailyLimit":0}')).code, 0);
  assert.match(h.requests[1].path, /page=2&pageSize=5&to=a%40example.com/);
  assert.equal(
    h.requests[2].path,
    "/external/v1/email/senders/sender-1/default",
  );
  assert.equal(h.requests[3].body.autoEmailDailyLimit, 0);
});
test("invalid body causes no network request", async (t) => {
  const h = await harness(t);
  for (const input of ["[]", "null", "{bad"])
    assert.equal(
      (await h.run(["email-template-create", "--body-file", "-"], input)).code,
      6,
    );
  assert.equal(h.requests.length, 0);
});

for (const response of ["missing-record", "unconfirmed"])
  test(`HTTP 200 with ${response} is uncertain and never resent`, async (t) => {
    const h = await harness(t, response);
    const r = await h.run([
      "email-send",
      "--body-file",
      h.bodyPath,
      "--confirm-send",
    ]);
    assert.equal(r.code, 5);
    assert.equal(h.requests.length, 1);
    assert.match(JSON.stringify(r.json), /do not resend automatically/);
  });

for (const status of [301, 302, 303, 304, 307, 308])
  test(`HTTP ${status} does not repeat a send or a schedule change`, async (t) => {
    const h = await harness(t, status);
    const sent = await h.run([
      "email-send",
      "--body-file",
      h.bodyPath,
      "--confirm-send",
    ]);
    const scheduled = await h.run(
      [
        "email-followups-set",
        "--id",
        "template",
        "--body-file",
        "-",
        "--confirm-scheduled-changes",
      ],
      '{"followupEmails":[{"content":"Follow-up","daysAfter":3}]}',
    );
    assert.equal(sent.code, 5);
    assert.match(sent.json.error.message, /uncertain; do not resend automatically/);
    assert.match(sent.json.action.hint, /email-record/);
    assert.equal(scheduled.code, 5);
    assert.match(scheduled.json.error.message, /uncertain; do not retry automatically/);
    assert.match(scheduled.json.action.hint, /email-followups-get.*pending plans/);
    assert.deepEqual(
      h.requests.map(({ method, path }) => [method, path]),
      [
        ["POST", "/external/v1/email/send"],
        ["PUT", "/external/v1/email/templates/template/followups"],
      ],
    );
  });

test("other email writes never contact a redirect target", async (t) => {
  const redirected = [];
  const target = createServer((req, res) => {
    redirected.push(req.headers);
    res.setHeader("content-type", "application/json");
    res.end('{"data":{"id":"redirected"}}');
  });
  await new Promise((resolve) => target.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => target.close(resolve)));
  const redirectUrl = `http://127.0.0.1:${target.address().port}/redirected`;
  const h = await harness(t, 307, redirectUrl);
  const writes = [
    ["email-template-create", "POST", "/email/templates", ["--body-file", "-"]],
    ["email-template-update", "PATCH", "/email/enterprise/templates/test", ["--id", "test", "--shared", "--body-file", "-"]],
    ["email-followup-template-create", "POST", "/email/follow-up-templates", ["--body-file", "-"]],
    ["email-followup-template-update", "PATCH", "/email/follow-up-templates/test", ["--id", "test", "--body-file", "-"]],
    ["email-sender-default", "POST", "/email/senders/test/default", ["--id", "test"]],
    ["email-sender-nickname", "PATCH", "/email/senders/test/nickname", ["--id", "test", "--body-file", "-"]],
    ["email-sender-limit", "PATCH", "/email/senders/test/auto-email-limit", ["--id", "test", "--body-file", "-"]],
  ];
  for (const [command, , , args] of writes) {
    const result = await h.run([command, ...args], "{}");
    assert.equal(result.code, 5, command);
    assert.match(result.json.error.message, /Check its current state/);
    assert.ok(!result.json.error.message.includes(redirectUrl));
  }
  assert.deepEqual(
    h.requests.map(({ method, path }) => [method, path]),
    writes.map(([, method, path]) => [method, `/external/v1${path}`]),
  );
  assert.deepEqual(redirected, []);
});

test("authenticated reads, creator lookups and exports stop before a cross-origin redirect", async (t) => {
  let contacts = 0;
  const target = createServer((_req, res) => {
    contacts++;
    res.end("{}");
  });
  await new Promise((resolve) => target.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => target.close(resolve)));
  const url = `http://127.0.0.1:${target.address().port}/private-location`;
  const h = await harness(t, 307, url);
  const dir = mkdtempSync(join(tmpdir(), "easykol-export-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const args of [
    ["email-records"],
    ["quota"],
    ["creators-by-email", "--email", "fixture@example.com"],
    ["search-export", "--task-id", "web-task", "--output", join(dir, "out.xlsx")],
  ]) {
    const result = await h.run(args);
    assert.equal(result.code, 5, args[0]);
    assert.match(result.json.error.message, /redirect/);
    assert.ok(!JSON.stringify(result).includes(url));
  }
  assert.equal(h.requests.length, 4);
  assert.equal(contacts, 0);
});
