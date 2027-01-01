// SHARED CONTRACT. Hourly rate limits. Each protected call is logged in public.rate_events with the hashed IP and,
// when the caller is logged in, the user id (rate_events.user_id). A call is refused with 429 rate_limited when EITHER
// the per-IP or the per-user count of the same `kind` in the last hour is above its limit.
// IP limits are generous on purpose: many phones in Iran share one carrier IP. The user limits are the real budget.
// Owned by the architect.
export const RATE_KINDS = ["post", "manage", "images", "profile", "avatar", "admin", "reveal", "contact", "forum_post", "forum_vote", "dialect", "dialect_mine", "my_places", "my_places_list",
  "property", "property_write", "property_claim", "property_share", "property_revoke", "property_upload"] as const;
export type RateKind = (typeof RATE_KINDS)[number];

export const LIMITS: Record<RateKind, { ip: number; user: number }> = {
  post: { ip: 30, user: 6 }, // POST /api/listings (create)
  manage: { ip: 120, user: 60 }, // POST /api/my/listings (list / update / renew / delete)
  images: { ip: 60, user: 12 }, // POST /api/listings/images (one call may sign up to 20 photos)
  profile: { ip: 600, user: 120 }, // POST /api/profile get / save (every full page load of a logged-in visitor does one get, and carrier IPs are shared, so this is high)
  avatar: { ip: 40, user: 10 }, // POST /api/profile avatar_sign
  reveal: { ip: 300, user: 300 }, // POST /api/listings/contact ("Show phone"; public, only the IP limit applies; carrier IPs are shared so it is high, it just stops bulk scraping)
  forum_post: { ip: 60, user: 20 }, // POST /api/forum: start a thread, comment, delete your own (per hour)
  forum_vote: { ip: 600, user: 300 }, // POST /api/forum: vote, and the "my votes" lookup that every forum page of a member does
  dialect: { ip: 200, user: 120 }, // POST /api/dialect: add, change, delete your own word or sentence (per hour)
  dialect_mine: { ip: 600, user: 300 }, // POST /api/dialect "mine": every visit of a member to the words page does one, so it must not use up the budget for adding
  my_places: { ip: 200, user: 120 }, // POST /api/my/places: add, change, delete your own place on the map (per hour)
  my_places_list: { ip: 600, user: 300 }, // POST /api/my/places "list": every visit of a member to the map does one
  property: { ip: 4500, user: 900 }, // all calls, including up to 200 image reads for a printout
  property_write: { ip: 600, user: 120 },
  property_claim: { ip: 60, user: 8 },
  property_share: { ip: 90, user: 12 }, // count unsuccessful attempts too
  property_revoke: { ip: 600, user: 120 }, // leaving and revoking stay available after other writes
  property_upload: { ip: 240, user: 60 },
  contact: { ip: 10, user: 6 }, // POST /api/contact (public form; honeypot first; a visitor rarely sends more than one or two a day)
  admin: { ip: 600, user: 600 }, // every /api/admin/* call; only logged-in admins pass, the limit just stops a stuck loop
};
