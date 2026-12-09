import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { CommandDef, OptionDef } from "./commands";
import { emailTrialBearer, pollEmailTrialAuthorization, startEmailTrialAuthorization } from "./email-trial";
import {
  apiCall,
  apiRequest,
  CONFIG_DIR,
  emit,
  EXIT,
  fail,
  failHttp,
  loadConfig,
  DEFAULT_API_BASE,
  readStdin,
  required,
} from "./core";

const bodyOptions: OptionDef[] = [
  {
    flags: "--body-file <path>",
    description: "UTF-8 JSON body; - reads stdin",
  },
];
const idOption = {
  flags: "--id <id>",
  description: "Template, sender or email record ID (depends on command)",
};
const sharedOption = {
  flags: "--shared",
  description:
    "Current enterprise shared templates; writes require administrator",
};
const spendOption = {
  flags: "--confirm-spend",
  description: "Authorize the quoted task-point cost for this request",
};
const freeTrialOption = {
  flags: "--free-trial",
  description: "Use the approved free email check for this account",
};
const requestIdOption = {
  flags: "--request-id <id>",
  description: "ID supplied with the original request",
};
const projectIdOption = {
  flags: "--project-id <id>",
  description: "Project whose email template preference is requested",
};
const requestIdPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const templatePath = (opts: Record<string, any>) =>
  opts.shared ? "/email/enterprise/templates" : "/email/templates";
const id = (opts: Record<string, any>) =>
  encodeURIComponent(required(opts.id, "--id"));
async function body(
  opts: Record<string, any>,
): Promise<Record<string, unknown>> {
  const path = required(opts.bodyFile, "--body-file");
  let parsed: unknown;
  try {
    parsed = JSON.parse(
      path === "-" ? await readStdin() : readFileSync(path, "utf8"),
    );
  } catch {
    fail(EXIT.PARAMS, "Body must be valid UTF-8 JSON");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    fail(EXIT.PARAMS, "Body must be a JSON object");
  return parsed as Record<string, unknown>;
}

function requestId(value: unknown): string {
  if (typeof value !== "string" || !requestIdPattern.test(value))
    fail(EXIT.PARAMS, "A stable UUID is required for requestId");
  return value;
}

function projectTemplatePath(projectId: string): string {
  const config = loadConfig();
  const email = required(config.email, "EasyKOL account email");
  const apiBase = process.env.EASYKOL_API_BASE || config.apiBase || DEFAULT_API_BASE;
  const key = createHash("sha256").update(JSON.stringify([apiBase, email.trim().toLowerCase(), projectId])).digest("hex");
  return join(CONFIG_DIR, "email-template-preferences", `${key}.json`);
}

async function submitEmailChange(
  options: Parameters<typeof apiCall>[0],
  reportUncertain: () => never,
) {
  let result;
  try {
    result = await apiCall(options);
  } catch {
    return reportUncertain();
  }
  if (result.ok) return result;
  if (result.networkError || result.status >= 500) return reportUncertain();
  const conflict = result.status === 409 ? result.json?.data : undefined;
  if (conflict?.code === "EMAIL_CHECK_PRICE_CHANGED")
    fail(EXIT.PARAMS, "Email check price changed. Get the current quote before checking.", {
      hint: "Use email-check-quote and confirm the 0.01 task-point price if required.",
    });
  if (
    ["EMAIL_REQUEST_IN_PROGRESS", "EMAIL_SEND_UNCONFIRMED", "EMAIL_DRAFT_SEND_EXISTS"].includes(conflict?.code) &&
    typeof conflict.requestId === "string" && requestIdPattern.test(conflict.requestId)
  )
    fail(EXIT.NETWORK, "This email request already exists. Check its status before continuing.", {
      hint: `Use email-request-status --request-id ${conflict.requestId}.`,
    });
  return failHttp(loadConfig().apiBase || DEFAULT_API_BASE, result);
}

function failUncertainSend(originalRequestId?: string): never {
  fail(
    EXIT.NETWORK,
    "Email submission result is uncertain; do not resend automatically. Check email records first.",
    {
      hint: originalRequestId
        ? `Check email-request-status --request-id ${originalRequestId} and email-record before considering another send.`
        : "Check email-record or email-records before considering another send.",
    },
  );
}

function failUncertainFollowups(): never {
  fail(
    EXIT.NETWORK,
    "Automatic follow-up change is uncertain; do not retry automatically. Check the saved sequence and pending plans first.",
    {
      hint: "Use email-followups-get and review pending plans in EasyKOL before considering another change.",
    },
  );
}

function command(
  name: string,
  summary: string,
  options: OptionDef[],
  run: CommandDef["run"],
  billing = "no extra API task points; existing web email rules apply",
): CommandDef {
  return {
    name,
    summary,
    billing,
    options,
    run,
  };
}

async function submitTrackedEmailWork(path: string, payload: Record<string, unknown>, trialBearer?: string) {
  const originalRequestId = requestId(payload.requestId);
  const result = await submitEmailChange(
    { method: "POST", path, body: payload, timeoutMs: 120_000, emailTrialBearer: trialBearer },
    () => fail(EXIT.NETWORK, "Email request result is uncertain. Check its status before submitting again.", {
      hint: `Use email-request-status --request-id ${originalRequestId}.`,
    }),
  );
  emit(result.json?.data ?? result.json);
}

export const EMAIL_COMMANDS: CommandDef[] = [
  command(
    "email-check-authorize",
    "Obtain the EasyKOL browser approval link for free email checks",
    [{ flags: "--new-approval", description: "Start a new approval when the user switches accounts" }],
    async (o) => emit(await startEmailTrialAuthorization(o.newApproval)),
    "free",
  ),
  command(
    "email-check-authorize-poll",
    "Continue free email check setup after approving in the browser",
    [],
    async () => emit(await pollEmailTrialAuthorization()),
    "free",
  ),
  command(
    "email-check-quote",
    "Check the next email diagnosis cost and remaining free checks",
    [freeTrialOption],
    async (o) => emit(await apiRequest({
      path: "/email/check/quote",
      emailTrialBearer: o.freeTrial ? emailTrialBearer() : undefined,
    })),
    "free",
  ),
  command(
    "email-check",
    "Check an email or accessible template for triggered risks",
    [...bodyOptions, spendOption, freeTrialOption],
    async (o) => {
      if (o.freeTrial && o.confirmSpend)
        fail(EXIT.PARAMS, "Paid checks require standard EasyKOL API access.");
      const payload = await body(o);
      await submitTrackedEmailWork("/email/check", {
        ...payload,
        maxCostPoints: o.confirmSpend ? 0.01 : 0,
      }, o.freeTrial ? emailTrialBearer() : undefined);
    },
    "first 10 successful checks per account free; then 0.01 task points per successful check",
  ),
  command(
    "email-draft",
    "Generate a personalized outreach draft using EasyKOL creator context",
    [...bodyOptions, spendOption],
    async (o) => {
      if (!o.confirmSpend)
        fail(EXIT.PARAMS, "An EasyKOL email draft costs 0.05 task points. Use --confirm-spend after authorization.");
      await submitTrackedEmailWork("/email/draft", await body(o));
    },
    "0.05 task points per successful draft",
  ),
  command(
    "email-conversation-analyze",
    "Analyze a visible email conversation and its latest reply",
    [idOption],
    async (o) => emit(await apiRequest({
      method: "POST",
      path: `/email/conversations/${id(o)}/analyze`,
      body: {},
      timeoutMs: 120_000,
    })),
    "free",
  ),
  command(
    "email-conversation-negotiate",
    "Draft a counteroffer for an accessible conversation within a stated budget",
    [idOption, ...bodyOptions],
    async (o) => submitTrackedEmailWork(`/email/conversations/${id(o)}/negotiate`, await body(o)),
    "free",
  ),
  command(
    "email-request-status",
    "Check the result of a previous email request by its original ID",
    [requestIdOption, freeTrialOption],
    async (o) => emit(await apiRequest({
      path: `/email/requests/${encodeURIComponent(requestId(o.requestId))}`,
      emailTrialBearer: o.freeTrial ? emailTrialBearer() : undefined,
    })),
    "free",
  ),
  command(
    "email-template-list",
    "List personal or enterprise templates",
    [sharedOption],
    async (o) => emit(await apiRequest({ path: templatePath(o) })),
  ),
  command(
    "email-template-get",
    "Read an accessible template",
    [idOption],
    async (o) => emit(await apiRequest({ path: `/email/templates/${id(o)}` })),
  ),
  command(
    "email-template-create",
    "Create email template",
    [sharedOption, ...bodyOptions],
    async (o) =>
      emit(
        await apiRequest({
          method: "POST",
          path: templatePath(o),
          body: await body(o),
        }),
      ),
  ),
  command(
    "email-template-update",
    "Update email template",
    [idOption, sharedOption, ...bodyOptions],
    async (o) =>
      emit(
        await apiRequest({
          method: "PATCH",
          path: `${templatePath(o)}/${id(o)}`,
          body: await body(o),
        }),
      ),
  ),
  command(
    "email-project-template-get",
    "Read this Skill installation's template preference for a project",
    [projectIdOption],
    async (o) => {
      const projectId = required<string>(o.projectId, "--project-id");
      const path = projectTemplatePath(projectId);
      try {
        const { templateId } = JSON.parse(readFileSync(path, "utf8"));
        emit({ projectId, templateId });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        emit({ projectId, templateId: null });
      }
    },
    "free",
  ),
  command(
    "email-project-template-set",
    "Verify and remember an accessible template for a project on this Skill installation",
    [projectIdOption, { flags: "--template-id <id>", description: "Accessible template to remember" }],
    async (o) => {
      const projectId = required<string>(o.projectId, "--project-id");
      const templateId = required<string>(o.templateId, "--template-id");
      const path = projectTemplatePath(projectId);
      const template = await apiRequest<{ id?: string }>({
        path: `/email/templates/${encodeURIComponent(templateId)}`,
      });
      if (template?.id !== templateId)
        fail(EXIT.PARAMS, "EasyKOL did not confirm access to this template");
      const temporaryPath = `${path}.${randomUUID()}.tmp`;
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
      try {
        writeFileSync(temporaryPath, JSON.stringify({ templateId }), { flag: "wx", mode: 0o600 });
        renameSync(temporaryPath, path);
      } finally {
        rmSync(temporaryPath, { force: true });
      }
      emit({ projectId, templateId });
    },
    "free",
  ),
  command(
    "email-followup-template-list",
    "List visible follow-up templates",
    [{ flags: "--stage <stage>", description: "Cooperation stage or all" }],
    async (o) =>
      emit(
        await apiRequest({
          path: "/email/follow-up-templates",
          query: { stage: o.stage },
        }),
      ),
  ),
  command(
    "email-followup-template-create",
    "Create follow-up template",
    bodyOptions,
    async (o) =>
      emit(
        await apiRequest({
          method: "POST",
          path: "/email/follow-up-templates",
          body: await body(o),
        }),
      ),
  ),
  command(
    "email-followup-template-update",
    "Update own follow-up template",
    [idOption, ...bodyOptions],
    async (o) =>
      emit(
        await apiRequest({
          method: "PATCH",
          path: `/email/follow-up-templates/${id(o)}`,
          body: await body(o),
        }),
      ),
  ),
  command(
    "email-followups-get",
    "Read automatic follow-up sequence",
    [idOption],
    async (o) =>
      emit(await apiRequest({ path: `/email/templates/${id(o)}/followups` })),
  ),
  command(
    "email-followups-set",
    "Update sequence and pending schedules",
    [
      idOption,
      ...bodyOptions,
      {
        flags: "--confirm-scheduled-changes",
        description: "Confirm changes affect pending scheduled emails",
      },
    ],
    async (o) => {
      if (!o.confirmScheduledChanges)
        fail(
          EXIT.PARAMS,
          "Review pending schedule impact, then use --confirm-scheduled-changes",
        );
      const templateId = required<string>(o.id, "--id");
      const payload = await body(o);
      const result = await submitEmailChange(
        {
          method: "PUT",
          path: `/email/templates/${encodeURIComponent(templateId)}/followups`,
          body: { ...payload, confirmScheduledChanges: true },
          timeoutMs: 120_000,
        },
        failUncertainFollowups,
      );
      const saved = result.json?.data;
      const requestedSteps = payload.followupEmails;
      if (
        saved?.templateId !== templateId ||
        !Array.isArray(saved.followupEmails) ||
        !Array.isArray(requestedSteps) ||
        saved.followupEmails.length !== requestedSteps.length ||
        requestedSteps.some((step, index) => {
          const actual = saved.followupEmails[index];
          return (
            typeof actual?.content !== "string" ||
            !Number.isInteger(actual.daysAfter) ||
            actual.content !== step?.content ||
            actual.daysAfter !== step?.daysAfter
          );
        })
      ) {
        failUncertainFollowups();
      }
      emit(saved);
    },
  ),
  command(
    "email-senders",
    "List connected mailboxes without credentials",
    [],
    async () => emit(await apiRequest({ path: "/email/senders" })),
  ),
  command(
    "email-sender-default",
    "Set an owned connected mailbox as default",
    [idOption],
    async (o) =>
      emit(
        await apiRequest({
          method: "POST",
          path: `/email/senders/${id(o)}/default`,
        }),
      ),
  ),
  command(
    "email-sender-nickname",
    "Update an owned sender nickname",
    [idOption, ...bodyOptions],
    async (o) =>
      emit(
        await apiRequest({
          method: "PATCH",
          path: `/email/senders/${id(o)}/nickname`,
          body: await body(o),
        }),
      ),
  ),
  command(
    "email-sender-limit",
    "Update automatic daily limit (0 disables automatic sending)",
    [idOption, ...bodyOptions],
    async (o) =>
      emit(
        await apiRequest({
          method: "PATCH",
          path: `/email/senders/${id(o)}/auto-email-limit`,
          body: await body(o),
        }),
      ),
  ),
  command(
    "email-record",
    "Read an accessible email sending result",
    [idOption],
    async (o) => emit(await apiRequest({ path: `/email/records/${id(o)}` })),
  ),
  command(
    "email-records",
    "List web-scope sent records and own follow-ups",
    [
      { flags: "--page <n>", description: "Page number (default 1)" },
      { flags: "--page-size <n>", description: "Page size (1-100)" },
      { flags: "--to <email>", description: "Exact recipient filter" },
      { flags: "--template-id <id>", description: "Exact template filter" },
    ],
    async (o) =>
      emit(
        await apiRequest({
          path: "/email/records",
          query: {
            page: o.page,
            pageSize: o.pageSize,
            to: o.to,
            templateId: o.templateId,
          },
        }),
      ),
  ),
  command(
    "email-send",
    "Send one reviewed email; never retry uncertain delivery automatically",
    [
      ...bodyOptions,
      {
        flags: "--confirm-send",
        description:
          "Confirm actual delivery after reviewing recipient, content and follow-ups",
      },
    ],
    async (o) => {
      if (!o.confirmSend)
        fail(
          EXIT.PARAMS,
          "Review sender, recipient, content and follow-ups, then use --confirm-send",
        );
      const payload = await body(o);
      const originalRequestId = payload.requestId === undefined && payload.draftId === undefined
        ? undefined
        : requestId(payload.requestId);
      if (payload.draftId !== undefined && ["subject", "content", "templateId", "followUpTemplateId"].some((field) => field in payload))
        fail(EXIT.PARAMS, "A reviewed draftId must be sent without content or template overrides");
      const result = await submitEmailChange(
        {
          method: "POST",
          path: "/email/send",
          body: { ...payload, confirmSend: true },
          timeoutMs: 120_000,
        },
        () => failUncertainSend(originalRequestId),
      );
      const sent = result.json?.data;
      if (
        !sent?.record ||
        typeof sent.record.id !== "string" ||
        !sent.record.id ||
        sent.record.submissionState !== "ACCEPTED" ||
        typeof sent.record.sentAt !== "string" ||
        !Number.isFinite(Date.parse(sent.record.sentAt))
      ) {
        failUncertainSend(originalRequestId);
      }
      emit(sent);
    },
  ),
];
