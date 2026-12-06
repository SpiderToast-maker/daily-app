import { makeTracker } from './tracker.js';

export const { render } = makeTracker({
  title: 'Gym', noun: 'gym', durations: [45, 60, 75, 90], showTotal: false, week: false,
  slice: s => s, put: (_s, next) => next,
  text: {
    howLong: 'How long will you be there?', what: 'What did you train?', still: 'Still at the gym?',
    split: 'Split day', splits: 'Split days', newSplit: 'New split day name', unnamed: 'Workout',
    noneDay: 'No gym this day.', ics: 'Stop gym timer',
  },
});
