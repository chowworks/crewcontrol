import { keepDone } from './trips.service'

// A date only organizers see keeps its Mark done through the editor's saves (issue #117).
describe('keepDone', () => {
  const done = {
    date: '2027-03-20',
    label: 'Send rooming list',
    organizersOnly: true,
    doneOn: '2027-03-14',
  }

  it('keeps Mark done on a date with the same day and words, and drops any the editor sent', () => {
    const asSent = { date: done.date, label: done.label, organizersOnly: true }
    expect(keepDone([done], [asSent])).toEqual([done])
    expect(keepDone([], [{ ...asSent, doneOn: '2027-01-01' }])).toEqual([asSent])
  })

  it('drops it once the date’s day or words change, or it’s no longer only for organizers', () => {
    expect(
      keepDone([done], [{ date: '2027-03-21', label: done.label, organizersOnly: true }])
    ).toEqual([{ date: '2027-03-21', label: done.label, organizersOnly: true }])
    expect(keepDone([done], [{ date: done.date, label: done.label }])).toEqual([
      { date: done.date, label: done.label },
    ])
  })
})
