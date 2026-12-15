/** Each project's own light, taken from its interface. One table, used by the
 *  showcase, the flight's planets, the cards and the HUD. */
export const TINT: Record<string, string> = {
  "video-funnels": "#e879f9",
  leadgen: "#14b8a6",
  "matching-app": "#fb7185",
  "avatar-studio": "#c084fc",
  ghertak: "#328fb8",
  insyncx: "#a78bfa",
  "outbound-copilot": "#fb923c",
  sparkcue: "#38bdf8",
  "voice-agents": "#a3e635",
  "booking-platform": "#818cf8",
  "sales-crm": "#f43f5e",
  siteharvest: "#3b82f6",
  codevault: "#22c55e",
  mailforge: "#f59e0b",
};

export const tintOf = (slug: string) => TINT[slug] ?? "#22d3ee";
