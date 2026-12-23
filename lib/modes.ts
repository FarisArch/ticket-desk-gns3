export const modes = {
  scratch: { label: "New lab from scratch", agent: "GNS3 Ticket Generator" },
  branch: { label: "Existing Small Branch lab", agent: "NOC Small Branch Lab" },
} as const;

export type Mode = keyof typeof modes;
export function isMode(value: unknown): value is Mode {
  return value === "scratch" || value === "branch";
}
