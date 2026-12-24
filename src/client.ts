import type { Config } from "../shared/form";
export type Project = {
  id: string;
  org: string;
  name: string;
  organization: string;
  role: string;
};
export type Me = {
  user: string;
  name: string;
  email: string;
  owner: boolean;
  projects: Project[];
};
export type Member = { id: string; role: string; name: string };
export type FormRow = {
  id: string;
  name: string;
  public: string;
  rev: number;
  version: string | null;
  status: string;
  created: number;
};
export type FormDetail = FormRow & { draft: Config; live: Config | null };
export type Entry = {
  id: string;
  form: string;
  name: string;
  created: number;
  payload: Record<string, unknown>;
  status: string;
  unread: number;
  tags: string[];
  assignee: string | null;
  rev: number;
  test: number;
  deleted: number | null;
};
export const origin = location.origin;
export const link = (f: FormRow) => origin + "/f/" + f.public;
export async function api<T = unknown>(
  path: string,
  method = "GET",
  data?: unknown,
  rev?: number,
): Promise<T> {
  const headers = new Headers();
  if (data) headers.set("Content-Type", "application/json");
  if (rev) headers.set("If-Match", '"' + rev + '"');
  const res = await fetch("/api/v1" + path, {
    method,
    headers,
    body: data ? JSON.stringify(data) : undefined,
  });
  const response = await res.json().catch(() => null);
  if (!res.ok || !response)
    throw new Error(
      (response as { error?: { message: string } })?.error?.message ||
        "Request failed. Check your connection and try again.",
    );
  return response as T;
}
export const message = (e: unknown) =>
  e instanceof Error ? e.message : "Please try again.";
export const date = (n: number) =>
  new Date(n).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
export const fieldTypes = [
  "text",
  "textarea",
  "email",
  "phone",
  "url",
  "number",
  "date",
  "checkbox",
  "consent",
  "radio",
  "select",
  "checkbox_group",
] as const;
export const base: Config = {
  name: "Contact us",
  description: "Leave a message and we’ll be in touch.",
  success: "Thanks for reaching out.",
  submit: "Send message",
  theme: "system",
  hosted: true,
  embed: false,
  strict: true,
  origins: [],
  autoAssign: null,
  fields: [
    { label: "Full name", key: "name", type: "text", required: true },
    { label: "Email address", key: "email", type: "email", required: true },
    { label: "Message", key: "message", type: "textarea", required: true },
  ],
};
export const templates: Record<string, Config> = {
  Contact: base,
  Waitlist: {
    ...base,
    name: "Join our waitlist",
    description: "Be the first to hear when we launch.",
    submit: "Join waitlist",
    fields: [base.fields[1]],
  },
  Feedback: {
    ...base,
    name: "Share feedback",
    description: "How did we do?",
    submit: "Share feedback",
    fields: [
      {
        key: "rating",
        label: "Experience",
        type: "radio",
        required: true,
        options: ["Great", "Good", "Needs work"],
      },
      base.fields[2],
    ],
  },
  Quote: {
    ...base,
    name: "Request a quote",
    description: "Tell us about your project.",
    submit: "Request quote",
    fields: [
      ...base.fields,
      {
        key: "budget",
        label: "Estimated budget",
        type: "number",
        required: false,
      },
    ],
  },
  Survey: {
    ...base,
    name: "Quick survey",
    description: "Help us plan what’s next.",
    submit: "Submit response",
    fields: [
      {
        key: "channel",
        label: "How did you find us?",
        type: "select",
        required: true,
        options: ["Search", "Social media", "Referral", "Other"],
      },
      base.fields[2],
    ],
  },
  Endpoint: {
    ...base,
    name: "Website form",
    description: "",
    hosted: false,
    strict: false,
    fields: [],
  },
};

export async function logout() {
  await api("/auth/logout", "POST", {});
  location.replace("/login");
}
