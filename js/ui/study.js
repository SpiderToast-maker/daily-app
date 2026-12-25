import { makeTracker } from './tracker.js';

export const { render } = makeTracker({
  section: 'study', title: 'Study', noun: 'study', durations: [25, 50, 90, 120], showTotal: true, week: true,
  slice: s => s.study, put: (s, study) => ({ ...s, study }),
  text: {
    who: "Who's studying?", whatAll: 'What did everyone study?', howLong: 'How long will you study?', what: 'What did you study?', still: 'Still studying?',
    split: 'Subject', splits: 'Subjects', newSplit: 'New subject name', unnamed: 'Study',
    noneDay: 'No study this day.', ics: 'Stop study timer',
  },
});
