// Server-side opt-in. Keep navigation, pages, API handlers and SMS on one
// decision. A coordinator, demo config or provider key never enables giving.
export function donationsEnabled(): boolean {
  return process.env.SOH_DONATIONS_ENABLED === "1";
}
