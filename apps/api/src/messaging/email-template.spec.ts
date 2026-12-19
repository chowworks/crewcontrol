import { emailKind, sampleFor } from './email-defaults'
import { checkTemplate, htmlToText, render, type GuestEmailContext } from './email-template'

const context: GuestEmailContext = {
  trip: {
    name: 'Aruba Crew Getaway 2028',
    destination: 'Aruba',
    startDate: 'Mar 3, 2028',
    endDate: 'Mar 8, 2028',
    dates: 'Mar 3 – 8, 2028',
    organizerName: 'Nia',
    description: 'Five days at the resort.',
    pricePerPerson: '$1,200',
    installmentCount: 3,
    paysFirst: false,
    collectsPayments: true,
    pageLink: 'https://travel-hq.app/t/aruba-2028',
    joinLink: 'https://travel-hq.app/t/aruba-2028/join',
    highlights: [{ title: 'Beach', detail: 'Steps from the water' }],
    keyDates: [
      { date: 'Jan 5, 2028', label: 'Final payment' },
      { date: 'Feb 1, 2028', label: 'Book flights' },
    ],
  },
  guest: {
    firstName: 'Dana',
    lastName: 'Reyes',
    fullName: 'Dana Reyes',
    email: 'dana.reyes@example.com',
    phone: '(555) 010-0142',
    status: 'Accepted',
    accepted: true,
    canPay: true,
    waitlisted: false,
    room: '',
    signedBy: '',
    signedByFirstName: '',
    giftFrom: '',
  },
  paymentDetails: {
    methods: [{ name: 'Zelle', handle: '(555) 010-0199', note: '' }],
    oneMethod: true,
    toOrganizer: true,
    nextPayment: 1,
    instructions: 'Put your name in the memo.',
    receiptsEmail: '',
    receiptToForward: 'Zelle email from your bank',
    price: '$1,200',
    adjustments: '',
    gift: '',
    total: '$1,200',
    firstPayment: '$400',
    firstDue: 'Nov 15, 2027',
    plan: [
      { date: 'Nov 15, 2027', amount: '$400', way: '', paidTo: '' },
      { date: 'Dec 15, 2027', amount: '$400', way: '', paidTo: '' },
      { date: 'Jan 15, 2028', amount: '$400', way: '', paidTo: '' },
    ],
    onePayment: false,
    datesSet: true,
    deposit: false,
    depositKept: false,
    paid: '$0',
    pending: '$0',
    left: '$1,200',
    dueNow: '$400',
    installmentCount: 3,
  },
}

describe('checkTemplate', () => {
  it('accepts known variables, #if, #unless and #each with their fields', () => {
    const source =
      '<p>Hi {{guest.firstName}}, {{trip.name}}</p>{{#if guest.accepted}}yes{{else}}no{{/if}}' +
      '{{#unless guest.waitlisted}}in{{/unless}}' +
      '<ul>{{#each trip.keyDates}}<li>{{date}}: {{this.label}} {{@index}} {{../trip.name}}</li>{{/each}}</ul>'
    expect(checkTemplate(source, ['trip', 'guest'])).toEqual([])
  })

  it('refuses unknown variables and fields', () => {
    expect(
      checkTemplate('{{trip.secret}} {{#each trip.keyDates}}{{this.nope}}{{/each}}', ['trip'])
    ).toEqual([
      "{{trip.secret}} isn't a variable this email has",
      "{{this.nope}} isn't a field of this list",
    ])
  })

  it('refuses payment details in an email that may not have them', () => {
    expect(checkTemplate('{{paymentDetails.instructions}}', ['trip', 'guest'])).toEqual([
      "{{paymentDetails.instructions}} isn't a variable this email has",
    ])
    expect(checkTemplate('{{paymentDetails.instructions}}', ['paymentDetails'])).toEqual([])
  })

  it('refuses triple braces, helpers, partials and broken syntax', () => {
    expect(checkTemplate('{{{trip.name}}}', ['trip'])).toEqual([
      'Use {{double braces}}; {{{triple braces}}} are not allowed',
    ])
    expect(checkTemplate('{{#with trip}}{{name}}{{/with}}', ['trip'])[0]).toMatch(
      /only #if, #unless and #each/
    )
    expect(checkTemplate('{{lookup trip "name"}}', ['trip'])).toContain(
      'Only variables go in {{ }}'
    )
    expect(checkTemplate('{{> header}}', ['trip'])).toEqual([
      'Partials and other Handlebars features are not allowed',
    ])
    expect(checkTemplate('{{#if trip.name}}', ['trip'])[0]).toMatch(/doesn't read/)
    expect(checkTemplate('{{#each trip.name}}x{{/each}}', ['trip'])).toEqual([
      '{{#each trip.name}} needs a list',
    ])
  })
})

describe('render', () => {
  it('fills the subject as plain text and the body as escaped HTML in the frame', () => {
    const evil = { ...context, guest: { ...context.guest, firstName: '<b>Dana</b> & co' } }
    const out = render(
      {
        subject: 'Welcome, {{guest.firstName}}\n to {{trip.name}}',
        body: '<p>Hi {{guest.firstName}}</p>',
      },
      evil
    )
    expect(out.subject).toBe('[Travel HQ] Welcome, <b>Dana</b> & co to Aruba Crew Getaway 2028')
    expect(out.html).toContain('<p>Hi &lt;b&gt;Dana&lt;/b&gt; &amp; co</p>')
    expect(out.html).toContain('Travel HQ never handles money: you pay Nia directly.')
    expect(out.text).toMatch(/^Hi <b>Dana<\/b> & co\n\n--\n/)
  })

  it('lists payment methods for a guest who may pay', () => {
    const out = render(
      {
        subject: 'How to pay',
        body: '<ul>{{#each paymentDetails.methods}}<li>{{name}}: {{handle}}</li>{{/each}}</ul><p>{{paymentDetails.dueNow}} now</p>',
      },
      context
    )
    expect(out.text).toContain('- Zelle: (555) 010-0199')
    expect(out.text).toContain('$400 now')
  })

  it('reaches trip and guest variables from inside a list', () => {
    const out = render(
      {
        subject: 's',
        body: '{{#each trip.keyDates}}{{label}} for {{guest.firstName}} on {{trip.name}}. {{/each}}',
      },
      context
    )
    expect(out.text).toMatch(
      /^Final payment for Dana on Aruba Crew Getaway 2028\. Book flights for Dana/
    )
  })

  it('gives a guest of a deleted trip their record, and never the ways to pay', () => {
    const k = emailKind('trip_deleted')!
    expect(checkTemplate(k.body, k.groups)).toEqual([])
    const out = render(k, {
      ...context,
      deletion: {
        eraseDate: 'Nov 29, 2026',
        agreement: 'Trip agreement: Aruba Crew Getaway 2028',
        signedName: 'Dana Reyes',
        signedOn: 'Oct 21, 2026',
        payments: [{ date: 'Oct 22, 2026', amount: '$400', how: 'Zelle', status: 'confirmed' }],
      },
    })
    expect(out.text).toContain('Oct 22, 2026: $400 by Zelle (confirmed)')
    expect(out.text).toContain('Your copy is attached')
    expect(out.text).toContain('which Nia deleted from Travel HQ')
    expect(out.html).not.toContain('(555) 010-0199')
  })

  // Issue #46: an email at each step of joining.
  it('tells a guest who paid first that the spot is theirs, without asking them to pay', () => {
    const k = emailKind('accepted')!
    const paid = { ...context.paymentDetails!, paid: '$400', left: '$800' }
    const out = render(k, {
      ...context,
      trip: { ...context.trip, paysFirst: true },
      paymentDetails: paid,
    })
    expect(out.text).toContain('Your payment arrived, so the spot is yours.')
    expect(out.text).toContain('paid $400 of $1,200')
    expect(out.html).not.toContain('(555) 010-0199')
    const first = render(k, context)
    expect(first.text).toContain('saves your spot')
    expect(first.html).toContain('(555) 010-0199')
  })

  it('shows the payment plan with its due dates, or says plainly that none is set', () => {
    const k = emailKind('accepted')!
    const out = render(k, context)
    expect(out.text).toContain('Your price is $1,200, paid in 3 payments')
    expect(out.text).toContain('$400, due by Dec 15, 2027')
    expect(out.text).not.toContain('hasn')
    const one = render(k, {
      ...context,
      paymentDetails: {
        ...context.paymentDetails!,
        firstPayment: '$1,200',
        firstDue: 'Nov 15, 2027',
        plan: [{ date: 'Nov 15, 2027', amount: '$1,200', way: '', paidTo: '' }],
        onePayment: true,
        installmentCount: 1,
      },
    })
    expect(one.text).toContain('paid in one payment, due by Nov 15, 2027.')
    expect(one.text).not.toContain('first payment')
    const undated = render(k, {
      ...context,
      paymentDetails: {
        ...context.paymentDetails!,
        firstPayment: '$1,200',
        firstDue: '',
        plan: [{ date: '', amount: '$1,200', way: '', paidTo: '' }],
        onePayment: true,
        datesSet: false,
        installmentCount: 1,
      },
    })
    expect(undated.text).toContain('paid in one payment.')
    expect(undated.text).toContain('Nia hasn’t set a due date yet.')
  })

  it('offers a spot that opened with how to pay, first come, first served', () => {
    const out = render(emailKind('spot_offered')!, context)
    expect(out.subject).toBe('[Travel HQ] A spot opened on Aruba Crew Getaway 2028')
    expect(out.text).toContain('first come, first served')
    expect(out.html).toContain('(555) 010-0199')
    const waiting = render(emailKind('spot_offered')!, {
      ...context,
      guest: { ...context.guest, canPay: false },
    })
    expect(waiting.html).not.toContain('(555) 010-0199')
  })

  it('gives a guest who may pay the receipts address to forward to, and only when the trip has one', () => {
    const withAddress = {
      ...context,
      paymentDetails: {
        ...context.paymentDetails!,
        receiptsEmail: 'aruba-2028@receipts.travel-hq.app',
      },
    }
    for (const kind of [
      'joined',
      'accepted',
      'spot_offered',
      'signed_up_for',
      'payment_reminder',
      'payment_late',
      'payment_not_received',
    ]) {
      expect(render(emailKind(kind)!, withAddress).text).toContain(
        'forward the Zelle email from your bank to aruba-2028@receipts.travel-hq.app'
      )
      expect(render(emailKind(kind)!, context).text).not.toContain('forward the Zelle')
    }
    const waiting = render(emailKind('spot_offered')!, {
      ...withAddress,
      guest: { ...context.guest, canPay: false },
    })
    expect(waiting.text).not.toContain('aruba-2028@receipts.travel-hq.app')
  })

  it('nudges a late guest with what they owe and how to pay, and no way to pay when they can’t (issue #170)', () => {
    const late = {
      ...context,
      reminder: {
        label: 'Payment 1 of 2',
        date: 'Dec 15, 2026',
        when: 'today',
        paymentDue: true,
        amountDue: '$250',
        late: '7 days',
      },
    }
    const out = render(emailKind('payment_late')!, late)
    expect(out.subject).toContain('A friendly nudge: $250 for Aruba Crew Getaway 2028')
    expect(out.text).toContain("was due Dec 15, 2026, 7 days ago, and it isn't marked paid yet")
    expect(out.text).toContain('$250')
    expect(out.text).toContain('Zelle')
    const cant = render(emailKind('payment_late')!, {
      ...late,
      guest: { ...context.guest, canPay: false },
    })
    expect(cant.text).not.toContain('Zelle')
  })

  it('nudges someone who started joining to finish, with no price and their own stop link (issue #176)', () => {
    const k = emailKind('join_nudge')!
    const out = render(k, {
      join: {
        firstName: 'Dana',
        tripName: 'Aruba Crew Getaway 2028',
        dates: 'Mar 3 – 8, 2028',
        organizerName: 'Nia',
        link: 'https://travel-hq.app/t/aruba-2028/join',
      },
      stopLink: 'https://travel-hq.app/stop/abc',
    })
    expect(out.subject).toContain('Still want in? Aruba Crew Getaway 2028')
    expect(out.text).toContain('You started joining Aruba Crew Getaway 2028')
    expect(out.html).toContain('https://travel-hq.app/t/aruba-2028/join')
    expect(out.html).toContain('https://travel-hq.app/stop/abc')
    expect(out.html).toContain('because you started joining')
    expect(out.text).not.toContain('$')
  })

  it('says sorry when an offered spot is no longer available', () => {
    const out = render(emailKind('offer_withdrawn')!, context)
    expect(out.text).toContain('We’re really sorry.')
    expect(out.text).toContain('first come, first served')
    expect(out.text).toContain('still on the waitlist')
  })

  it('gives whoever signed a traveler up their copy, and tells the traveler who did', () => {
    const signedFor = { ...context.guest, signedBy: 'Marcus Reyes', signedByFirstName: 'Marcus' }
    const signer = render(emailKind('signed_up_for')!, { ...context, guest: signedFor })
    expect(signer.subject).toBe('[Travel HQ] You signed Dana up for Aruba Crew Getaway 2028')
    expect(signer.text).toMatch(/^Hi Marcus,/)
    expect(signer.html).toContain('(555) 010-0199')
    const k = emailKind('signed_up_by')!
    expect(k.groups).not.toContain('paymentDetails')
    const traveler = render(k, { ...context, guest: signedFor })
    expect(traveler.subject).toBe('[Travel HQ] Marcus signed you up for Aruba Crew Getaway 2028')
    expect(traveler.text).toContain('Marcus Reyes signed you up')
    expect(traveler.html).not.toContain('(555) 010-0199')
    expect(traveler.text).toContain(
      'You’re getting this because Marcus Reyes signed the trip agreement for Dana on Aruba Crew Getaway 2028'
    )
  })

  it('emails an announcement to the Interested list with their own stop link, and nothing about the trip they aren’t on', () => {
    const k = emailKind('announcement_interested')!
    const out = render(k, sampleFor(k, 'can_pay'))
    expect(out.subject).toBe('[Travel HQ] Nia posted an update for Aruba Crew Getaway 2028')
    expect(out.text).toMatch(/^Hi Dana,/)
    expect(out.text).toContain('The resort sent our room list.')
    expect(out.html).toContain('href="https://travel-hq.app/stop/sample"')
    expect(out.text).toContain(
      'You’re getting this update because you said you’re interested in Aruba Crew Getaway 2028'
    )
    expect(out.text).not.toContain('signed the trip agreement')
    expect(out.html).not.toContain('(555) 010-0199')
  })

  it('shows an announcement’s bullets, bold and links in the email, with the rest of the text escaped', () => {
    const k = emailKind('announcement')!
    const sample = sampleFor(k, 'can_pay')
    const out = render(k, {
      ...sample,
      announcement: {
        from: 'Nia',
        body: 'Bring:\n- **sunscreen**\n- a <b>hat</b>\n\nMenu: [here](https://example.com/menu) [bad](javascript:x)',
      },
    })
    expect(out.html).toContain(
      '<p style="margin:0;">Bring:</p><ul style="margin:4px 0 0;padding-left:24px;"><li><strong>sunscreen</strong></li><li>a &lt;b&gt;hat&lt;/b&gt;</li></ul>'
    )
    expect(out.html).toContain(
      '<a href="https://example.com/menu" style="color:#5A2D91;font-weight:600;">here</a>'
    )
    expect(out.html).not.toContain('href="javascript')
    expect(out.text).toContain('Bring:\n\n- sunscreen\n- a <b>hat</b>')
    expect(out.text).toContain('Menu: here (https://example.com/menu) [bad](javascript:x)')
    expect(out.subject).toBe('[Travel HQ] Nia posted an update for Aruba Crew Getaway 2028')
  })

  it('gives the “Sign-ups are open” email a stop link, so stopping updates stops it too', () => {
    const k = emailKind('signups_open')!
    expect(render(k, sampleFor(k, 'can_pay')).html).toContain(
      'href="https://travel-hq.app/stop/sample"'
    )
  })
})

it('turns HTML into readable text', () => {
  expect(
    htmlToText(
      '<h1>Hi</h1><p>Open <a href="https://x.test/j">your page</a><br>then pay.</p><ul><li>A</li><li>B</li></ul>'
    )
  ).toBe('Hi\n\nOpen your page (https://x.test/j)\nthen pay.\n\n- A\n- B')
})
