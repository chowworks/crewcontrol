import { createHash } from 'node:crypto'
import type { HelpEntry } from '../trips/trip-types'

/**
 * Travel HQ's default answers behind the Help button on organizer pages (issue #66). The admin can change, hide or add
 * to them on the Admin toolbox's Help page (HelpEntry rows); these stay the starting point.
 *
 * Keep them true (CLAUDE.md, "Organizer help"): a change to what organizers see or do updates the answer it affects in
 * the same change. Changing an answer the admin has edited flags it on the Help page for the admin to look again.
 * Keys never change: an admin's edit is kept by key. The answers are plain text; a blank line starts a paragraph.
 */
export const HELP_DEFAULTS: readonly HelpEntry[] = [
  {
    key: 'next-steps',
    topic: 'start',
    question: 'What are the next steps after I make my trip?',
    answer: `1. Finish the editor steps and publish the trip (six of them, or four on a trip that doesn't collect payments).
2. Share the link from the purple row at the top of Trip Control, or share the trip flyer Travel HQ makes for you (Flyer, or Share for Instagram, in the same row).
3. Guests sign the trip agreement. Depending on how you set sign-ups, you accept them and then they pay, they pay and then you accept them, or the first to pay get in. On a trip that doesn't collect payments they just join, and you accept them or the first to join get in.
4. Confirm payments from your Actions as they come in. We email anyone who still owes 3 days before each due date and again on the day (change it in the Payments step). Anyone who misses one shows in your Actions.
5. Post announcements to everyone who's going.`,
    pages: ['editor:basics', 'control'],
  },
  {
    key: 'no-payments',
    topic: 'start',
    question: 'Can I run a trip without collecting payments?',
    answer: `Yes. In Trip basics, answer "No" to "Are you collecting payments in Travel HQ?". Use it when everyone books and pays for their own flights and rooms, and you just need one place for who's coming, updates and reminders.

The editor skips Pricing and Payments, and the trip page shows no price. Guests join with the join form and accept the Terms of Use; there's no trip agreement to sign. Either you accept each guest, or the first to join get in while spots last.

Guests see no payment details anywhere. Announcements, key date reminders, the Trip Q&A and the waitlist all work as usual. Trip Financials keeps just your own costs, like the house or a chef, with reminders before they're due.

You can change the answer until the first guest joins. After that it's locked.`,
    pages: ['editor:basics', 'editor:signups', 'control'],
  },
  {
    key: 'booking',
    topic: 'start',
    question: 'Does Travel HQ book the house or resort?',
    answer: `No. You book the place and pay for it yourself, and the crew pays you directly by Zelle, Cash App or cash. Travel HQ never touches the money: you collect it and you make every payment.

Travel HQ handles the bookkeeping: sign-ups and the trip agreement, who has paid and who still owes, payment reminders, and updates to everyone who's going. To keep track of what the trip costs you, list each cost under "What the trip costs" in the editor's Pricing step (Add a cost). Trip Financials on Trip Control compares it with what's coming in (Costs vs collecting).`,
    pages: ['editor:basics', 'editor:pricing'],
  },
  {
    key: 'co-organizers',
    topic: 'start',
    question: 'How do I add another organizer or owner?',
    answer: `If you own the trip, tap "Manage People" on Trip Control, beside "Run by" and the names of the people running it, just under Announcements. It's also in the Danger zone at the bottom. Add them by the email they sign in with and pick their role. Organizers run the trip with you: guests, payments and the trip page. Owners can do all of that and also decide who runs the trip.

We email them an invite. If they haven't signed in to Travel HQ yet, they get the role the first time they sign in with that email.

Only owners can add people, so an organizer asks an owner.`,
    pages: ['control'],
  },
  {
    key: 'copy-trip',
    topic: 'start',
    question: 'Can I copy a trip to run it again?',
    answer: `Yes, if you own the trip. On Your trips, tap "More" on its row, then "Copy trip", give the copy a name and pick its new start date. You get a draft you can change before you publish it.

Every date moves by the same amount as the start date: the trip's end, key dates and payment due dates. For example, a trip from June 5 to 8 with a deposit due April 1, copied to start June 12, ends June 15 with the deposit due April 8.

The copy keeps the trip page (photos, highlights, sections, Trip Q&A answers everyone sees), the itinerary, the rooms and their prices, the price and payment plan, ways to pay, sign-up rules, refund terms and add-ons (their last days move with the dates). It starts with no guests, payments, signatures, Interested list, announcements, vendor costs, gifts or trip log, and you're its only owner. Add your co-organizers again with Manage People.`,
    pages: ['editor:basics', 'control'],
  },
  {
    key: 'paid-features',
    topic: 'start',
    question: 'Does Travel HQ have paid features?',
    answer: `A few extras are paid upgrades, each marked "Paid feature": the room planner, where you lay out the house and drag people onto beds, and the Trip Guest Questionnaire, where you ask every guest the same questions, are ready now; your own organizer link (travel-hq.app/yourname) and custom domains for a trip are coming soon. Running a trip stays free, and Travel HQ never takes a cut of the trip money.

To try one early, open "Your Membership" from the menu under your name at the top right (or at the bottom of this Help), then "Ask for early access". When you get a paid feature, we tell you about it the next time you open Travel HQ.`,
    pages: ['control', 'features'],
  },
  {
    key: 'room-to-myself',
    topic: 'rooms',
    question: 'Can a guest have a room to themselves?',
    answer: `Yes, for a room that sleeps 2, when you price by room. In the editor's Pricing step, fill in "Room to myself" next to the room with what it costs extra. Leave it empty and nobody can take that room alone.

Guests who pick the room while both places are free see "Upgrade: room to myself" and the price they'd pay. The extra is spread across their payments, and their agreement quotes the higher price. Once someone takes it, the room shows as full to everyone else, and Trip Control and the room planner show them with "(whole room)". They still count as one guest toward your guest limit.

If the extra is less than a second guest would pay for that place, you collect less for that room; the Pricing step says how much less under the box.`,
    pages: ['editor:pricing', 'editor:rooms'],
  },
  {
    key: 'room-planner',
    topic: 'rooms',
    question: 'How do I work out who sleeps where?',
    answer: `Use the room planner, a paid feature: click "Open room planner" on Trip Control (in the row above Manage Guests), or "Open the room planner" in the editor's Rooms step. It works on a computer; on a phone you can see your latest plan but not change it.

Lay out the house: drag each room into place on the dots, even onto another floor, and drag its corner to make it bigger. Add bathrooms, the kitchen, the dining room, stairs, hallways and other landmarks with "+ Bathroom, Stairs, or other landmarks" (the arrow on one turns it), and floors or other parts of the house with "+ Add a floor or part of the house". Drag a part by its dots to put it below or beside another, or across the bottom of the plan for outside areas, by its right or bottom edge to make it bigger or smaller, and by its top edge to move it up or down next to the part beside it. "Download picture" saves the whole plan as a picture you can send to anyone.

Then drag people onto beds, or onto a room to take its first free bed. Rooms you add in the editor wait under "Rooms to place" until you drag them onto the plan, and "+ Room" adds a room to the trip.`,
    pages: ['planner', 'control', 'editor:rooms'],
  },
  {
    key: 'room-planner-people',
    topic: 'rooms',
    question: 'Who can I put in the room planner?',
    answer: `Anyone. Everyone from the trip (guests who signed up, people on the Interested list, and anyone you gifted a spot who hasn't claimed it yet, marked "(gift)") waits under "Not placed yet", ready to drag onto a bed. For anyone else, type a name under "Add someone who hasn't signed up", like "Kendra's +1", and click a typed name to fix it. Typed names and people from the Interested list stay in the planner: they're never emailed and never shown on the trip page.

The colours show who's who: filled purple for accepted guests and gifted spots, a purple outline for guests waiting to be accepted, a dashed outline for the Interested list, and grey for names you typed.`,
    pages: ['planner'],
  },
  {
    key: 'room-planner-apply',
    topic: 'rooms',
    question: 'What happens when I apply rooms?',
    answer: `Nothing changes for guests while you plan. "Save draft" keeps your plan for next time, so move people around as often as you like.

"Apply rooms" shows every guest who changes room before anything happens. Applying moves them, and if their new room costs more or less, the difference goes straight onto their balance as a charge or credit. A guest with a room who is on no bed in your plan leaves their room. Tick "Email the guests their new room" to tell them. A room a guest picked when they signed up is replaced. Typed names and people from the Interested list stay in the plan.`,
    pages: ['planner'],
  },
  {
    key: 'room-planner-share',
    topic: 'rooms',
    question: 'Can guests see the floor plan?',
    answer: `Only if you choose to. Click "Share" on the room planner: everyone who opens the trip page sees the rooms and beds as you've drawn them, with no names and no prices, and a "View full floor plan" button below the rooms. You don't need to apply rooms for that.

Tick "Show accepted guests who sleeps where" to also show names, to accepted guests only: the same button shows them the plan with names, accepted guests and anyone you gifted a spot by first name and last initial (a gift that's claimed shows as that guest), anyone else on a bed as "Taken". That needs everyone on the plan in their room already, so apply rooms first if anyone still needs to move. Applying rooms with "Show the floor plan on the trip page" ticked shares it too.

Tick "Show the plan right on the trip page" and the plan sits under Rooms itself, so guests see it without tapping a button.

Guests only see your changes when you share or apply rooms again. "Stop sharing" on the room planner takes it off the trip page right away.`,
    pages: ['planner'],
  },
  {
    key: 'yahoo-email',
    topic: 'signups',
    question: 'What if a guest only has a Yahoo email?',
    answer: `Guests sign in with a Google or Microsoft account, not with an email and password. Someone who only uses Yahoo can sign in with any Google or Microsoft account they already have (Gmail, Outlook, Hotmail), or make one with their Yahoo address at Google or Microsoft first, then come back and tap "I want to join".

The sign-in account is only for signing in: on the join form they can change their trip email to their Yahoo address, and trip emails go there. One catch: forwarded payment receipts are matched by the email they sign in with, so they forward from that one.`,
    pages: ['editor:signups'],
  },
  {
    key: 'join-nudges',
    topic: 'signups',
    question: 'What if someone starts joining and doesn’t finish?',
    answer: `With "Nudge people who didn't finish joining" on in the editor's Sign-ups step, we email anyone who signed in to join and didn't sign (or press Join) a friendly reminder 2 days later and again a week later, then stop. New trips start with it on.

We don't send them while the trip is full, after it starts, or to someone who already joined. Someone with a gift waiting for them never gets one, so the surprise stays safe. Each email has a link to stop them.`,
    pages: ['editor:signups'],
  },
  {
    key: 'organizer-going',
    topic: 'signups',
    question: 'If I’m going on the trip too, how does that work?',
    answer: `Just say you're going and you hold a spot on the trip. In the editor, answer "Yes, I'm in" under Max trip attendees, or tap "I'm going too" in Manage Guests on Trip Control.

You show up on the guest list tagged Organizer. You don't sign anything, and you owe nothing on your row: your own part shows as already paid. To track more of your share, add a charge in your Details on Trip Control.

If the trip has rooms, pick yours in "I'm going too", or later with "Pick your room" under Rooms on your trip page. On a trip priced by room, your share is your room's price, and what you put in counts toward it. Put in more and you show as paid in full, with the rest going toward the trip.

If an owner removes you from the trip's People screen, you keep your spot as a guest. The Organizer tag comes off, and the next time you open the trip you sign the trip agreement like everyone else. Charges already on your row stay there.`,
    pages: ['editor:signups', 'control'],
  },
  {
    key: 'gift-a-spot',
    topic: 'signups',
    question: 'Can I give someone their spot as a gift?',
    answer: `Yes, with gifting, a paid feature. On Trip Control, tap "Gift a spot" in Manage Guests. If your trip doesn't have gifting yet, the button shows a lock: tap it to ask for early access. Pick the occasion, type their first name and a note, and tap "Wrap it up". You get a private link to text them. To see what they'll see when they open it, tap "See what they'll see" in that window for a short video.

The link holds a spot right away. They unwrap the gift, sign in, fill in their details and sign the trip agreement, and they're accepted with nothing to pay. Their share counts as money you put in, so nobody else's price changes. The link works once.

We don't email the gift: you text them the link yourself. The text preview never gives the trip away: it says "You've received a Travel HQ gift" over a wrapped gift. "Keep it a surprise" is on to start, so they unwrap it to see the trip; untick it and the link opens straight onto the trip. Tick "Only they can open it" and add their email if only that person should be able to claim it.

"Let the crew leave notes" is on to start. Guests accepted on the trip, and the trip's owners and organizers, see a "Notes for" section on the trip page and leave notes there, whether or not the organizers are going. The person you gifted reads them on the gift link when they open it, and on the trip page once they've claimed it. Only people on the trip see the notes, and we don't email them. Owners can remove any note from the trip page; everyone else removes only their own.

The person you gifted can save a short video of their gift, with your note and the crew's notes, from "Get my gift video" on the gift link or, once they've claimed it, on the trip page. It's made on their phone and nothing is uploaded.

Changed your mind before they claim it? Tap "Cancel gift" on its row and the spot opens again.

When they claim it, we email you (and the trip's owners). If nobody claims it within a week, it shows up in Actions, and we email you, so you can send the link again or cancel it.

Someone already on the trip? Open their Details and tap "Gift this spot". It covers what they have left to pay, and we email them the news. What they paid already stays paid. Notes from the crew and the gift video come only with a gift link.`,
    pages: ['control'],
  },
  {
    key: 'whos-going-hidden',
    topic: 'tripPage',
    question: 'Can I keep “Who’s going” hidden?',
    answer: `Yes. It's hidden unless you turn on "Show accepted guests' names" in the editor's Sign-ups and the trip page step. Names show as first name and last initial, and only for accepted guests and anyone you gifted a spot, even before they claim it (a surprise gift too). Letting guests pick rooms doesn't change this. Guests who sign in to join see who's already in each room when they pick one, but the trip page itself stays without names.`,
    pages: ['editor:signups', 'editor:rooms'],
  },
  {
    key: 'share-instagram',
    topic: 'tripPage',
    question: 'How do I share my trip on Instagram?',
    answer: `Tap Share (the button with the Instagram logo) in the purple row at the top of Trip Control, once the trip is published. Pick Story or Post, then tap Share to Instagram: your phone's share sheet opens with the picture, and you pick Instagram.

Instagram only makes links tappable in a story's link sticker, so for a Story we copy the trip link for you. In your story, tap the sticker button, pick Link and paste it. For a Post we copy the caption instead (you can change it first), and you paste it in your post. Both pictures carry a code that opens the trip page.

On a computer the picture downloads and the link or caption is copied, so you can post from your phone later. The picture shows only what the trip page shows.`,
    pages: ['control'],
  },
  {
    key: 'public-vs-crew',
    topic: 'tripPage',
    question: 'What can people see before they sign up, and what’s only for my crew?',
    answer: `Anyone with the link, once the trip is published: the trip's name, place, dates and description, your name, photos, highlights, your sections and itinerary set to Everyone, key dates (except ones ticked "Only organizers"), the price and payment plan, how many spots are left and how many are going and joining, the rooms if guests pick their own, your add-ons with their prices and places left (never who took them), the floor plan if you share it (with no names), and the trip's Questions with the answers you shared with everyone. Accepted guests' names show only if you turn on "Show accepted guests' names", as first name and last initial.

Only people who joined: how to pay you (on an accept-first trip, only once you've accepted them), their own balance and payments, their signed agreement, and answers you gave just to them. Announcements, sections and the itinerary set to "Accepted guests only" show only to accepted guests. You can also email one to your Interested list, but they don't see it on the trip page.

Never shown to guests: anyone's email or phone, anyone's agreement but their own, and the names of people you haven't accepted.

Photos, highlights, the itinerary, sections, key dates and rooms only show once you add them. The Questions section always shows.`,
    pages: ['editor:customization', 'editor:signups', 'control'],
  },
  {
    key: 'publish-checklist',
    topic: 'tripPage',
    question: 'How do I know my trip is ready to publish?',
    answer: `Until the trip is published, the editor keeps a list of what guests would notice is missing: a cover photo and the trip dates, and on a trip that collects payments, the price, when each payment is due, and how guests pay you.

Once you've finished a step, anything it still misses shows in red under that step's name, like "Add a cover photo".

The Customization step ends with the Publish panel: "Our review found 3 things guests would notice", each a link to the step that fixes it. Publish anyway if you're happy, or tap See the full review for what's done and a few choices worth a second look (who gets a spot, the spots limit, refunds and payment reminders). Nothing stops you publishing, and you can unpublish from the same panel.

Trip Control also shows "Not published yet" in your Actions until you publish.`,
    pages: ['editor:customization', 'editor:basics', 'control'],
  },
  {
    key: 'trip-started',
    topic: 'signups',
    question: 'What happens when my trip starts or ends?',
    answer: `Sign-ups close for good at midnight on the trip's first day, in the trip's time zone (Trip basics, under the dates). From then on the trip page says "Sign-ups are closed" instead of "Want in?", and nobody new can sign up or say they're interested.

Everyone who joined keeps their trip page, and Trip Control, payments and announcements keep working, so you can settle up after the trip. Once the last day has passed, the trip moves to Past trips on Your trips.`,
    pages: ['editor:basics', 'control'],
  },
  {
    key: 'join-closes',
    topic: 'signups',
    question: 'Can I stop people joining before the trip starts?',
    answer: `Yes. In Trip basics, set "Joining closes" to a date and time, and pick its time zone (it starts on the trip's, but you can use the crew's home time instead). Until then the trip page says "Joining closes Fri, Mar 1 at 5:00 PM EST" under the join button, so people know the deadline.

After that time, anyone new goes on the waitlist instead, and you offer them a spot if you want them. Everyone already on the trip keeps their spot and their payment plan, and gift links you sent still work.

3 days before, everyone on your Interested list who hasn't joined gets one email saying when joining closes. To reopen joining, move the time later or press "Clear closing time", then save.`,
    pages: ['editor:basics', 'editor:signups'],
  },
  {
    key: 'trip-sections',
    topic: 'tripPage',
    question: 'How do I add a section like Transportation or What to pack?',
    answer: `In the editor's Sign-ups and the trip page step, under Sections, tap Add section. Give it a title (tap one of the ideas, like Transportation, or type your own), write what guests should know, and add up to 6 photos if you like. Sections show on the trip page after the highlights, who's going and the key dates, in the order you set with the arrows. You can have up to 6.

For each one, pick who sees it. Everyone means anyone with the trip link. "Accepted guests only" keeps it off the public page, which is good for meeting points or pickup details: only guests you've accepted see it on their trip page.

A trip can have 50 photos in all, and that includes the photos in your sections and itinerary.`,
    pages: ['editor:signups'],
  },
  {
    key: 'trip-itinerary',
    topic: 'tripPage',
    question: 'How do I add a day-by-day itinerary?',
    answer: `In the editor's Sign-ups and the trip page step, the Itinerary card lists each day of the trip from your dates: "Day 1 · Fri, Mar 12", "Day 2 · Sat, Mar 13" and so on. Tap Plan on a day to give it a title if you like ("Arrival day"), add plans (an optional time like "7 PM" and what's happening) and up to 6 photos. The itinerary shows on the trip page after the key dates.

Pick who sees it, as with sections: Everyone, or "Accepted guests only".

If you change the trip's dates so it's shorter, the days past the new last day stay in the editor marked "This day falls after the trip ends". Guests don't see them, and nothing is deleted until you remove them.

A trip can have 50 photos in all, and that includes the photos in your itinerary.`,
    pages: ['editor:signups'],
  },
  {
    key: 'itinerary-save-share',
    topic: 'tripPage',
    question: 'Can I reuse an itinerary on another trip, or share it?',
    answer: `Yes. On the Itinerary card, tap "Save to my itineraries" and give it a name, like "Tulum, 5 days". It goes to Your itineraries (in the menu under your name). On another trip, tap "Add from my itineraries" and pick it: the trip gets its own copy, so changing the saved one later doesn't change the trip. Days are saved by number, so Day 1 becomes the new trip's first day.

To share one with another organizer, open Your itineraries, tap Share, pick how and type their email. "Their own copy" is theirs to change, and your later changes don't reach them. "Managed by you" is read-only for them and shows your changes: to change it, save a trip's itinerary and pick "Replace one". Tap Stop sharing to take a managed copy off their list; trips they added it to keep their copy. We email them to say you shared it, and it shows up in Your itineraries when they sign in with that email.

Someone shared a managed copy with you? Add it to your trips as it is, or tap "Make my own copy" to change it.`,
    pages: ['editor:signups', 'itineraries'],
  },
  {
    key: 'your-people',
    topic: 'signups',
    question: 'Who is on Your people?',
    answer: `Everyone from the trips you own, in one list: guests who were accepted, pending, on the waitlist, dropped out or turned down, and people on an Interested list. Someone on more than one trip shows once, with each trip and where they stood, like "Aruba: Accepted, Tulum: Interested". Trips you only help run aren't included, and neither are you. Find it in the menu under your name, after Your trips.

Search by name, email or phone, filter by trip or status, and tap Export for a spreadsheet of what's shown. Your people is a paid feature.`,
    pages: ['people'],
  },
  {
    key: 'your-people-import',
    topic: 'signups',
    question: 'Can I add people who haven’t been on my trips?',
    answer: `Yes. On Your people, tap "Import people", then paste your list from a spreadsheet or pick a .csv file, with a name, an email and a phone number on each row. We show who we'll add and any row we can't (no email, or an email that isn't one) before you tap Add. Anyone already on your list is left out. They show with the status Imported, and you can invite them to a trip like anyone else.

You can import 50 people in all; the Import people window says how many you have left. For a bigger list, tap "Request an import" and email us the spreadsheet at support@travel-hq.app, and we'll add it for you. To take someone off, tap Remove on their row; that only works for people you imported who aren't on a trip, and it doesn't give you the spot back.`,
    pages: ['people'],
  },
  {
    key: 'your-people-invite',
    topic: 'signups',
    question: 'How do I invite people from past trips to my next one?',
    answer: `On Your people, tick the people you want, or tick the box at the top to take everyone shown. Tap "Invite to a trip", pick one of your published trips and tap Send. Each person gets an email from you with a link to the trip page, and replies come to you. Up to 100 people at a time.

We leave out anyone already on that trip (a guest or on its Interested list), anyone you or a co-owner invited to it before, anyone whose emails bounced or were marked spam, and anyone who stopped your invites, and tell you how many. Every invite has a "Stop invites from you" link: once someone uses it, you can't tick them, and it doesn't stop emails about trips they're on.`,
    pages: ['people'],
  },
  {
    key: 'trip-text-formatting',
    topic: 'tripPage',
    question: 'Can I add bullets, bold or links to my trip text?',
    answer: `Yes, in "About the trip", in your sections and in announcements. Start a line with a dash and a space (- ) for a bullet, or a number and a period (1. ) for a numbered list. Put two stars around words for bold (**like this**), one star for italic (*like this*), and write a link as [the words to tap](https://example.com).

Leave an empty line to start a new paragraph. Every other line break stays as you typed it, so lines that start with emoji look the same as before.

Nothing else is formatting: # and other symbols show as typed. Links work for web, email and phone addresses and open in a new tab. Tap Preview to see your trip the way guests will. Announcement emails show the same bullets, bold and links.`,
    pages: ['editor:basics', 'editor:signups', 'control'],
  },
  {
    key: 'guest-enters-payment',
    topic: 'payments',
    question: 'Can a guest enter a payment themselves?',
    answer: `Yes, and the app can record most payments for you. Each trip gets its own email address (set it in the editor's Payments step). Guests forward their Zelle, Cash App or bank email there and the payment is recorded on their row. With "Confirm guests' receipts as they arrive" on, it counts right away; off, it waits in your Actions for a tap.

Guests who can pay also see an "I've paid" button on their join page, where they type the amount and how they paid. That one always waits in your Actions for you to confirm.

You can always record things yourself: on Trip Control, open the guest's Details in Manage Guests, then use Log a payment, or Add a charge or credit to raise or lower what they owe.`,
    pages: ['editor:payments', 'control'],
  },
  {
    key: 'payment-not-received',
    topic: 'payments',
    question: 'What happens when I mark a payment not received?',
    answer: `It stops counting toward the guest's balance, and a minute later they get an email saying it hasn't arrived, so they can check it and send it again. When you choose Not received you can add a quick note for them explaining what happened; it goes in the email and shows beside that payment on their trip page.

Changed your mind? Tap Undo on the message at the bottom of the screen within that minute and no email goes. A payment you logged yourself is just removed, with no email.`,
    pages: ['control'],
  },
  {
    key: 'ways-per-payment',
    topic: 'payments',
    question: 'Can some payments go to someone else, like the resort?',
    answer: `Yes, with "Some payments are paid a different way", a paid feature. In the editor's Payments step, tick it in How to pay. Your ways to pay group under "Paid to you", and "Add someone else who gets paid" adds another group, like "Aruba Resort". Tap the payments each group gets: tapping Payment 2 under Aruba Resort takes it from you. Add how to pay each of them, with a note for guests if they need one ("They take any card. A card adds 3%."). Untick it to send every payment to you again.

Guests see who gets the payment they owe next and how to pay them, on their trip page, in "I've paid" and in their emails. Their payment plan shows who gets each payment.

Payments to the resort are tracked like the rest: the guest taps "I've paid" and you confirm it. If someone drops out, the Dropped out window says how much of what they paid went to the resort, so you know to ask the resort about that part.`,
    pages: ['editor:payments', 'control'],
  },
  {
    key: 'split-payment',
    topic: 'payments',
    question: 'Can one payment cover more than one traveler?',
    answer: `Yes. When a guest reports a payment, they choose how it's split across the travelers they're responsible for: what's due now first, evenly, or their own amount for each.

A guest is responsible for the travelers they signed up. If two people signed up on their own and one pays for both, like roommates, you can link them: in Trip Control open the traveler's Details, and next to "Sign-up and payments handled by" tap Change and pick who pays for them.`,
    pages: ['editor:payments', 'control'],
  },
  {
    key: 'guest-question-visibility',
    topic: 'questions',
    question: 'When a guest asks a question, who sees it?',
    answer: `Only you and the other organizers, until you answer. It waits in your Actions, and you decide who sees the answer: just the person who asked, or everyone, in which case it joins the trip page's Questions without the asker's name.

You can edit any question and answer at any time, reorder them, or add your own before anyone asks, from Trip Q&A on Trip Control, just above the trip log. Answer once for everyone and you won't get asked the same thing twice.`,
    pages: ['control', 'editor:customization'],
  },
  {
    key: 'trip-change-requests',
    topic: 'questions',
    question: 'A guest asked for a trip change. What do I do?',
    answer: `Guests you've accepted can tap "Request a trip change" on the trip page and describe what they'd like: a different room, new dates, dropping out, anything. Only you and the other organizers see it. It waits in your Actions until you close it.

Tap Details to read it and add notes as you work on it, like "Asked the resort about the ocean-view room". Notes are only for the organizers; the guest never sees them.

Make the change yourself first, from the guest's Details (their room, a credit or charge, or turning them down). Then tap Close request and choose Done or Not possible. We email the guest with your note, and they see the answer on the trip page. Every request, open or closed, stays in the Trip change requests card on Trip Control.`,
    pages: ['control'],
  },
  {
    key: 'guest-requests',
    topic: 'questions',
    question: 'How do I ask every guest the same questions, like their pickup time?',
    answer: `Use the Trip Guest Questionnaire on Trip Control, a paid feature. Tap New questionnaire, give it a title like "Pickup details", pick who answers (accepted guests, or everyone who signed up) and the date to answer by, and add your questions. Each one is a short answer, a place, a date and time, or a pick-one list. A place answer opens in Maps when you tap it, handy for planning pickups. Tick "Guests can skip it" for any that are optional. Tap Preview to see it the way your guests will, and try answering it; nothing you type there is saved or sent.

When you send it, we email each guest and show it at the top of their trip page. Guests you accept later are asked too. Someone who signed up a traveler answers for them. To send it later, set "When it goes out" to "On a day I pick" and choose the day: guests don't see it until then, and we email them around 9 AM that morning. Until it goes out you can edit it, send it now or delete it.

Tap Answers to see who hasn't answered, a count for each choice, and everyone's answers. If someone tells you by text, tap "Answer for" beside their name. Once the answer-by date passes with guests still waiting, it shows in your Actions with a Remind button that emails just them.

Only you, the other organizers and each guest see their answers. We keep them encrypted and delete them 30 days after the trip ends. Download answers saves a spreadsheet; that file is yours to delete.

If none of the trip's owners has the feature, requests and answers are locked for everyone, guests too, until an owner has it again. Scheduled requests wait until then.`,
    pages: ['control'],
  },
  {
    key: 'waitlist-buffer',
    topic: 'signups',
    question: 'Can I stop guests paying for a spot that’s gone?',
    answer: `On trips where guests pay before they're accepted, new guests join the waitlist once the guests who can already pay fill the open spots, plus a small buffer: a few more can still see how to pay, in case someone doesn't. If the trip fills first, you refund them. The buffer is a share of the spots left, rounded up (the Danger zone shows it), so usually one extra person.

If you own the trip, you can change that in the Danger zone at the bottom of Trip Control: tap Change beside "Waitlist buffer" (it shows only on trips where guests pay first), pick "Its own buffer" and type a percent. At 0%, nobody can pay for a spot that's gone, but anyone who signs and doesn't pay holds a spot until you turn them down.

Waitlisted guests never see how to pay unless you offer them a spot. On trips where you accept guests before they pay, nobody pays for a spot that's gone, so the buffer doesn't apply.`,
    pages: ['control'],
  },
  {
    key: 'remove-guest',
    topic: 'signups',
    question: 'Can I remove someone who signed up by mistake?',
    answer: `Yes, if no payment was ever recorded for them. Open their Details in Trip Control, go to Trip Status & Room, and tap "Remove from trip" at the bottom. They come off the trip completely: their sign-up, signed agreement and history are deleted, and they can sign up again later with the same account. If they claimed a gift, the gift opens again so its link works. We email them that they were removed, and the trip log keeps a line saying who removed them and when. You can't undo it.

Once a payment is recorded for someone (even one marked not received or refunded), tap Turn down instead. They stay on Trip Control as Turned down, so their payments stay on record.`,
    pages: ['control'],
  },
  {
    key: 'drop-outs',
    topic: 'payments',
    question: 'Someone dropped out. How do I handle their refund?',
    answer: `Open their Details in Trip Control, go to Trip Status & Room, and tap "Dropped out". We work out the refund from what they paid and the refund terms they signed:

- Keep the deposit: everything they paid except the first payment.
- Refund only if you fill their spot: nothing for now. Once someone takes the spot, open their Details again and tap "Change refund".

You can change the amount, but never above what they paid. Send the money yourself (Travel HQ never handles it), tick that you sent it, and tap Record drop-out. They come off the trip, their spot opens, and we email them what they paid, what you kept and what you sent back. The refund shows under Refunded in Trip Financials.

A guest whose spot was a gift just comes off the trip, with nothing to refund, and so does anyone on a trip that doesn't collect payments. Use Turn down instead when you're the one taking someone off the trip: that refunds everything they paid.`,
    pages: ['control'],
  },
  {
    key: 'late-payments',
    topic: 'payments',
    question: 'What happens when a guest pays late?',
    answer: `Nobody is dropped from the trip automatically. That's always your call.

The day after a due date, anyone who still owes shows in your Actions on Trip Control, with a line like "Late: $250 for payment 1 of 2, due Dec 15", and the same line under their name in Manage Guests. Tap Nudge to email them a friendly reminder with how to pay, or Details to see their payments. They leave your Actions once they pay or tap "I've paid".

With "Nudge guests who are late" ticked in the editor's Payments step, we also email them on our own a day after the due date and again a week after. New trips start with it on.

A guest gets at most one late payment email every 24 hours, from us or from Nudge, whoever on the trip taps it. After one goes, they leave your Actions for those 24 hours and come back if they still owe; Manage Guests says when they were emailed.

If you decide to take someone off the trip, open their Details, go to Trip Status & Room, and tap Dropped out or Turn down.`,
    pages: ['control', 'editor:payments'],
  },
  {
    key: 'vendor-reminders',
    topic: 'payments',
    question: 'Will Travel HQ remind me to pay the house, the resort or other vendors?',
    answer: `Yes, when the cost has a due date. Add it under Vendor costs in Trip Financials on Trip Control (or "What the trip costs" in the editor's Pricing step), with "Paid yet?" set to "Not yet" and a "Due by" date.

A week before it's due, and again the morning it's due, we email you and everyone else who runs the trip. From a week before, it also waits in your Actions, and stays there if the date passes. Tap Mark paid once you've paid it and the reminders stop. Guests never see it.

Travel HQ only records it: the money still goes from you to the vendor.`,
    pages: ['control', 'editor:pricing'],
  },
  {
    key: 'organizer-only-dates',
    topic: 'tripPage',
    question: 'Can I add a key date only the organizers see?',
    answer: `Yes, with the paid feature for it. In Trip basics, under Key dates, add the date (like "Send rooming list to the villa") and tick "Only organizers".

Guests never see it: it's not on the trip page, their own trip page or their emails. If you pick a reminder for it, the email goes to you and everyone else who runs the trip, not to guests. From that day (or a week before, with no reminder) it also waits in your Actions on Trip Control, and stays there after the date until someone taps Mark done.

For a bill to pay, like the house or a chef, add it under Vendor costs in Trip Financials instead, so it counts toward what the trip costs.`,
    pages: ['editor:basics', 'control'],
  },
  {
    key: 'add-ons',
    topic: 'payments',
    question: 'Can guests pay for extras, like a boat day or an airport transfer?',
    answer: `Yes, with the paid feature for it. In the editor's Pricing step, under Add-ons, tap "Add an add-on" and give it a name and a price per guest, like "Boat day", $85. You can also set how many places it has and the last day to add it.

Guests see your add-ons on the trip page. They can tick them when they sign, or add one later from their own trip page. Each one goes on their balance with their last payment, and you get an email when someone adds one after signing. Nobody signs anything again for it. Guests on the waitlist add them once a spot opens, and don't hold a place while they wait.

To add one for a guest yourself, open their Details on Trip Control and choose Add a charge, credit or add-on, then Add-on. If their spot is a gift, they see nothing to pay and get no payment emails for it, so collect it yourself. To take one off, remove it in their Details. Trip Financials shows who has each add-on, and the Guests & Balances spreadsheet has a column for each.`,
    pages: ['editor:pricing', 'control'],
  },
  {
    key: 'announce-interested',
    topic: 'start',
    question: 'Can I send an update to people who are only interested?',
    answer: `Yes. In "Post an announcement" on Trip Control, choose "Everyone on the trip" and tick "Also email the Interested list". Everyone on your Interested list who isn't on the trip yet gets it by email, and their replies come to your email.

They only get the email: the announcement doesn't show to them on the trip page, and they can't reply under it. Each email has a link to stop updates for the trip. It works on a save the date too, before anyone has joined.`,
    pages: ['control'],
  },
]

/**
 * A default's fingerprint, kept with the admin's edit of it: when the default in code changes later, the two differ
 * and the Help page flags the edit.
 */
export function defaultHash(entry: Pick<HelpEntry, 'question' | 'answer'>): string {
  return createHash('sha256')
    .update(`${entry.question}\n${entry.answer}`)
    .digest('hex')
    .slice(0, 16)
}
