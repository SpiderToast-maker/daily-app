import { makeTracker } from './tracker.js';

export const { render } = makeTracker({
  section: 'gym', title: 'Gym', noun: 'gym', durations: [45, 60, 75, 90], showTotal: false, week: false, rotation: true,
  slice: s => s, put: (_s, next) => next,
  text: {
    who: "Who's going?", whatAll: 'What did everyone train?', howLong: 'How long will you be there?', what: 'What did you train?', still: 'Still at the gym?',
    rotation: true, split: 'Split day', splits: 'Split days', newSplit: 'New split day name', unnamed: 'Workout',
    noneDay: 'No gym this day.', ics: 'Stop gym timer',
  },
});
