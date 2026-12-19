import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

/**
 * Every place the API acts as trusted work (runAsSystem: every trip, no person, the app.system mark that the Trip
 * insert and TripMember policies admit) or as a public page (runAsPublic: published trips, no person). A new call
 * site is a review item: add it here on purpose.
 */
const TRUSTED_CALL_SITES = [
  'alerts/alerts.service.ts', // the organizer alerts run reads every trip's Actions and who works on each
  'itineraries/itineraries.service.ts', // an itinerary shared by email waits with no owner, and becomes theirs when they sign in with it
  'join/badge.service.ts', // the Home Screen badge's phones (their push channels), read and written for each person
  'join/join.service.ts', // the join page notes that the signed-in person started joining, for join nudges (issue #176)
  'messaging/emails.service.ts', // each email sent is written in the admin's sent-email log, whoever sent it
  'memberships/memberships.service.ts', // a person's own paid features, found by their verified emails; a trip's owners, for its paid features; the admin's Add a member search hints
  'messaging/resend-webhook.controller.ts', // Resend's signed notice that a guest's email bounced or was marked spam
  'receipts/forwarded-queue.ts', // an email Resend received for a receipts address, queued before anyone is known
  'receipts/forwarded-receipts.service.ts', // the worker that reads each queued email, finds its trip and guest
  'requests/requests.service.ts', // the hourly run deletes requests' answers 30 days after each trip ends (issue #18)
  'reminders/reminders.service.ts', // the hourly reminder run reads every trip; a stop link names a guest by its secret
  'trips/payment-notices.service.ts', // the run that emails guests whose payment was marked not received reads every trip
  'trips/people.service.ts', // an invite turned into the membership of the person it was for, when they sign in
  'trips/trip-deletion.service.ts', // an owner restores a deleted trip (nobody's to read); the hourly run erases trips
  'your-people/your-people.service.ts', // Your people's invite records (a "Stop invites" secret), which organizers can't write; a stop link names one by its secret
  'trips/trips.service.ts', // a new trip (or a copy of one) and its owner row, as one step; an owner's deleted trips on Your trips; who owns the trips a guest joined, on Your trips; a removed guest's claimed gift opened again
]
const PUBLIC_CALL_SITES = [
  'announcements/announcements.service.ts', // the join page's Announcements find the published trip by its link
  'questions/questions.service.ts', // asking a question finds the published trip by its link
  'changes/changes.service.ts', // requesting a trip change finds the published trip by its link
  'requests/requests.service.ts', // a guest's requests find the published trip by its link
  'interest/interest.service.ts', // "I'm interested" finds the published save the date by its link
  'contact/early-access.controller.ts', // the limited preview page's early access form, which needs no sign-in
  'join/join.service.ts', // the join page reads the published trip it shows a signed-in guest
  'join/gift-link.ts', // a gift link opened by its secret (issue #124), the published trip it opens onto, and the notes left for whoever it's for
  'join/gift-notes.service.ts', // notes for a gifted guest find the trip by its link
  'trips/trips.controller.ts', // the guest trip page and the homepage's sample trips
]

// Background work acting as one person, seeing only what they would (runAsPerson).
const PERSON_CALL_SITES = [
  'join/badge.service.ts', // the Home Screen badge counts what needs each person who turned it on
]

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? files(path) : [path]
  })
}

function callSites(pattern: RegExp): string[] {
  const root = join(__dirname, '..')
  return files(root)
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts') && !f.endsWith('tenant-context.ts'))
    .filter((f) => pattern.test(readFileSync(f, 'utf8')))
    .map((f) => relative(root, f))
    .sort()
}

describe('trusted work and public pages', () => {
  it('run as trusted work only from the call sites written down here', () => {
    expect(callSites(/\brunAsSystem\(/)).toEqual([...TRUSTED_CALL_SITES].sort())
  })

  it('act as one person outside a request only from the call sites written down here', () => {
    expect(callSites(/\brunAsPerson\(/)).toEqual([...PERSON_CALL_SITES].sort())
  })

  it('run as a public page only from the call sites written down here', () => {
    expect(callSites(/\brunAsPublic\(/)).toEqual([...PUBLIC_CALL_SITES].sort())
  })
})
