/**
 * What the restricted database role the API connects as (scripts/create-app-role.ts) may execute. Policies call
 * these as the caller, and the API's context statement calls trips_of_user and all_trip_ids. Every other function
 * (the triggers, the helpers that look across trips) runs only as the database owner. The database spec grants
 * exactly this list, so it tests the real privileges.
 */
export const APP_ROLE_FUNCTIONS: readonly string[] = [
  'app_user_id()',
  'app_trip_ids()',
  'app_owned_trip_ids()',
  'trips_of_user(text)',
  'all_trip_ids()',
  'app_is_system()',
  'app_is_admin()',
  'app_is_public()',
  // The public trip page's view of its guests: statuses, and approved guests' names only.
  'public_trip_guests(text)',
  // A published trip's rooms: how many asked for each, never who.
  'public_room_taken(text)',
  // A published trip's add-ons: how many guests took each (issue #14), never who.
  'public_add_ons_taken(text)',
  // Accepted guests' names in each room of a published trip, for the signed-in join page's room picker only.
  'public_room_guests(text)',
  // The floor plan an organizer shared, for a signed-in accepted guest of that trip only.
  'guest_room_plan(text)',
  // The same shared floor plan for the public trip page: no names, nothing about who sleeps where.
  'public_room_plan(text)',
  // The names on a published trip's open gift links, when the organizer shows guests' names.
  'public_gift_names(text)',
  // How many spots are taken on a published trip (accepted guests).
  'public_spots_taken(text)',
  // Whether someone joining a published trip now goes on its waitlist (yes or no, never who).
  'public_trip_waitlisting(text)',
  // A signed-in guest's own guest rows and the trips they joined, and whether a trip takes sign-ups.
  'app_guest_ids()',
  'app_guest_trip_ids()',
  'trip_is_published(text)',
  // A traveler someone else signed up finding, and taking over, their own row when they sign in with that email.
  'claim_managed_guest(text,text[],boolean)',
  // A gift link opened by its secret (issue #124), and the guest who signed through it claiming it.
  'gift_by_token(text)',
  'claim_gift(text,text)',
  // On a trip that doesn't collect payments and lets the first to join in (issue #153), the guest just joined taking
  // their spot.
  'accept_on_join(text)',
  // Notes for a gifted guest: the gifts that take them (members and accepted guests only), whether one may take a
  // note from a guest or a member (policies), and the notes on a gift link, by its secret.
  'trip_gift_notes_gifts(text)',
  'gift_takes_note(text,text,text)',
  'gift_takes_member_note(text,text,text)',
  'gift_notes_by_token(text)',
  'my_gift(text)',
  // The Admin toolbox's going and interested counts (admin only, counts only).
  'admin_trip_counts()',
  // A line in the access log each time the admin opens a trip from the Admin toolbox.
  'admin_log_open(text)',
  // A join refused because the email is already on the trip, in the trip log.
  'log_refused_email(text,text,text,text,text,text,boolean)',
  // What an organizer (or the admin) changed, in the trip log.
  'log_trip_change(text,jsonb)',
  // The hourly run's line that a scheduled request went out, or that its answers were deleted (trusted work only).
  'log_request_run(text,text)',
  // Resend's webhook keeps each bounce, blocked send or spam complaint and marks its guests (trusted work only).
  'note_email_problem(text,text,text,text)',
  // The Admin toolbox's Email problems, with the guests on each address (admin only).
  'admin_email_problems()',
  // The Admin toolbox's Metrics: people, trips and payments, counts and totals only (admin only).
  'admin_metrics()',
  // Whether a receipts address is taken, in use or retired and not released (yes or no only).
  'receipts_address_taken(text)',
  // Whether the caller is on a trip as a guest, and accepted (yes or no only): who reads an announcement.
  'app_on_trip(text,boolean)',
]

/** SQL that gives `role` its table access and exactly the functions above, and nothing else. `role` is a plain identifier. */
export function appRoleGrantsSql(role: string): string[] {
  return [
    `GRANT USAGE ON SCHEMA public TO ${role}`,
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${role}`,
    `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${role}`,
    `REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM ${role}`,
    ...APP_ROLE_FUNCTIONS.map((f) => `GRANT EXECUTE ON FUNCTION ${f} TO ${role}`),
    // Prisma's migration history is the owner's alone.
    `DO $$ BEGIN IF to_regclass('public._prisma_migrations') IS NOT NULL THEN REVOKE ALL ON "_prisma_migrations" FROM ${role}; END IF; END $$`,
  ]
}
