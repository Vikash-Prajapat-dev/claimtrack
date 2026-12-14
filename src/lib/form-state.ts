export type FormState =
  | { status: "idle" }
  | { status: "ok" }
  | { status: "error"; code: string; field?: string };
