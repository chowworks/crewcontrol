import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'
import { Logo } from '@/components/Logo'

/*
 * The privacy page, adapted from Audit Differently's. Taken out of draft on 2026-10-31 (owner's decision), once every
 * promise on it was built. Keep it true to what the product does: a new promise here needs its feature built first,
 * and any change to what it says moves LAST_UPDATED.
 */
const LAST_UPDATED = 'December 16, 2026'

export function PrivacyPage() {
  return (
    <div className="min-h-screen bg-ground text-ink">
      <header className="mx-auto flex max-w-[760px] items-center px-5 py-4">
        <Logo />
      </header>

      <main className="mx-auto flex max-w-[760px] flex-col gap-4 px-5 pb-12">
        <h1 className="mt-4 text-4xl font-extrabold">Privacy and Data Protection</h1>
        <p className="text-sm text-muted">Last updated {LAST_UPDATED}</p>
        <p className="rounded-xl bg-royal-pale px-4 py-3 text-body">
          Travel HQ is in a limited preview. When what it does changes, we&apos;ll update this page
          and the date above.
        </p>

        <Section title="Our approach">
          <p>
            Travel HQ gets a group trip out of the group chat; it isn&apos;t here to collect data.
            We keep what an organizer needs to run the trip, show each person only what they need,
            and never sell any of it.
          </p>
        </Section>

        <Section title="What we collect">
          <ul className="list-disc pl-5">
            <li>
              <strong>Organizers:</strong> your name, email and sign-in, and everything on the trips
              you run (details, photos, rooms and room plan, payment instructions, vendor costs,
              announcements, answers, notes and settings), plus the emails of anyone you add to
              help.
            </li>
            <li>
              <strong>Guests:</strong> your sign-in, the name, phone and email you give when you
              join (or sign someone up), your room choice, whether you&apos;re accepted, what you
              post or ask the organizer, the emails the trip sends you, and whether one bounced.
            </li>
            <li>
              <strong>Answers to an organizer&apos;s questions</strong> (such as where to pick you
              up), stored encrypted.
            </li>
            <li>
              <strong>Gifted spots:</strong> who it&apos;s for (first name, and an email if the
              giver limits it to one person), the giver&apos;s name and note, the occasion, and the
              crew&apos;s notes with each writer&apos;s name. We don&apos;t email the recipient; the
              giver shares the link. A gift video is made on your device and never uploaded.
            </li>
            <li>
              <strong>Agreements and terms:</strong> the trip agreement exactly as you saw it, the
              name you typed, and which version of our Terms you accepted, each with when and the
              internet address and browser you used.
            </li>
            <li>
              <strong>Refused joins:</strong> if a trip refuses your email, what you typed, your
              account, internet address and browser, shown to its organizers.
            </li>
            <li>
              <strong>Payment records:</strong> who paid, how much, when and how (&ldquo;Zelle,
              $300, March 1&rdquo;), each guest&apos;s plan, balance, credits and charges, and any
              drop-out refund. If an organizer forwards a payment email to the trip, its sender,
              subject, amount, payer and a short excerpt.
            </li>
            <li>
              <strong>Requests and paid features:</strong> what you leave when you ask for early
              access, ask to try a paid feature or use our contact form, and, for paid features,
              your email, which ones, an end date and our note of the payment.
            </li>
            <li>
              <strong>Home Screen badge:</strong> if you turn it on, your phone&apos;s notification
              address and the count it last showed.
            </li>
            <li>
              <strong>Emails we send:</strong> who, which email, subject, trip, when, and whether it
              arrived, bounced or was marked spam. Not what it said.
            </li>
            <li>
              <strong>Visits:</strong> anonymous page-view counts (pages, rough location, device
              type), without advertising cookies. Sign-in uses a cookie to keep you signed in.
            </li>
          </ul>
          <p>
            We never collect card numbers or bank logins. Travel HQ doesn&apos;t move or hold money:
            guests pay the organizer directly, and we keep the record.
          </p>
        </Section>

        <Section title="Who sees it">
          <ul className="list-disc pl-5">
            <li>
              <strong>A trip&apos;s owners and organizers</strong> see everything on their trip, and
              no other trip. Downloads of guests&apos; answers are noted in the trip log; the file
              is theirs to keep safe.
            </li>
            <li>
              <strong>Each guest</strong> sees the trip page and, once they join, their own
              agreement, plan, payments and balance, and the organizer&apos;s name and email. Guests
              never see each other&apos;s phone numbers, emails or balances. Your replies to
              announcements show as first name and last initial. If the organizer shares the room
              plan, accepted guests see who&apos;s in each room, and someone picking a room sees
              who&apos;s already in it. Gifted guests never see payment details.
            </li>
            <li>
              <strong>The public trip page</strong> shows the organizer&apos;s name, never
              guests&apos; contact details, money owed or who asked a question. If the organizer
              turns on &ldquo;who&apos;s going&rdquo;, it shows accepted guests (and unclaimed
              gifts) as first name and last initial. A shared room plan shows without names.
            </li>
            <li>
              <strong>Travel HQ&apos;s admins</strong> can open any trip to support it, and read
              requests and paid-feature records.
            </li>
            <li>
              <strong>Our service providers</strong> handle data only to run Travel HQ: Railway
              (servers and database), Vercel (website and visit counts), Cloudflare (photos), Clerk
              (sign-in, including Google or Microsoft), Resend (email), Google Fonts and Better
              Stack (status notice). Home Screen badge notifications pass, encrypted, through your
              phone or browser&apos;s own notification service (such as Apple&apos;s or
              Google&apos;s).
            </li>
          </ul>
        </Section>

        <Section title="Messages to your crew">
          <p>
            Guests get only the reminders and announcements their organizer sets up, and the
            Interested list hears when sign-ups open and any announcement the organizer sends it. No
            marketing, and we never share contact details for marketing. The link in those emails
            stops them; emails about your own place on the trip, such as being accepted, still come.
          </p>
        </Section>

        <Section title="How it's protected">
          <ul className="list-disc pl-5">
            <li>Encrypted in transit (HTTPS); photos and database backups encrypted at rest.</li>
            <li>
              Everyone signs in, and the database itself keeps each trip to its owners and
              organizers and each guest to their own records.
            </li>
            <li>Only people who need access to run the service have it.</li>
          </ul>
          <p>
            No way of storing or sending data is 100% secure. If something goes wrong that affects
            your data, we&apos;ll tell you.
          </p>
        </Section>

        <Section title="Keeping and deleting data">
          <ul className="list-disc pl-5">
            <li>
              <strong>Trips:</strong> an owner can delete a trip, with its guest list and payments,
              after downloading everything on it. Each guest who signed is emailed their agreement
              and payments. It&apos;s hidden at once and erased 30 days later; until then the owner
              can restore it. Keep your own copies of anything you need.
            </li>
            <li>
              <strong>A guest removed by mistake:</strong> their record, signature and history on
              the trip are deleted.
            </li>
            <li>
              <strong>After 30 days:</strong> answers to an organizer&apos;s questions (30 days
              after the trip ends), forwarded receipts that match no trip or are dismissed, and
              records of emails we sent.
            </li>
          </ul>
        </Section>

        <Section title="Your choices">
          <p>
            Ask to see, correct or delete your data, or object to how we use it, through{' '}
            <Link
              to="/contact?topic=privacy"
              className="font-semibold text-royal hover:text-royal-dark"
            >
              our contact form
            </Link>
            , which also takes questions about this page and requests to delete your account. Guests
            can also ask their trip&apos;s organizer.
          </p>
        </Section>
      </main>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-2xl bg-white p-5 text-body shadow-card">
      <h2 className="text-xl font-extrabold text-ink">{title}</h2>
      {children}
    </section>
  )
}
