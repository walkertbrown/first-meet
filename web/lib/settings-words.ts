// Me / Settings' words (plan 5.22), safe for the browser.
export const ME_SETTINGS_WORDS = {
  cardEyebrow: 'Your card',
  cardName: 'Name on your card', sayIt: 'How to say it', hometown: 'Hometown', whyLine: 'Why I’m lifting',
  save: 'Save', saved: 'Saved',
  liftingEyebrow: 'Your lifting',
  division: 'Division', switchUntil: 'You can switch until week 8.', barbell: 'Barbell', home: 'Home',
  units: 'Units', bar: 'The bar', yourWeights: 'Your weights', pair: 'Pair', bell: 'Bell',
  days: 'Session days',
  soundEyebrow: 'Sound and motion',
  spoken: 'Spoken commands',
  motion: 'Motion', motionChoices: { system: 'Follow my phone', off: 'Less motion', on: 'Full' },
  theme: 'Theme', themeChoices: { system: 'Follow my phone', day: 'Day', lights_down: 'Lights down' },
  emailsEyebrow: 'Emails',
  reminders: 'Session reminders', remindersSmall: 'Meet weekend emails always come.',
  videosEyebrow: 'Who can see my meet videos',
  visibility: {
    judges: ['Only the judges', 'The judge and the referee bot only.'],
    flight: ['My flight', 'The judges, and the women in your flight.'],
    link: ['Anyone with my card or corner link', 'Lets your corner watch your lifts live.'],
  },
  cornerEyebrow: 'Your corner link',
  copyCorner: 'Copy my corner link', copied: 'Copied', cornerSmall: 'Anyone with this link can follow your meet.',
  newCorner: 'Make a new link (the old one stops working)', newCornerDone: 'New link made. The old one no longer works.',
  deleteVideos: 'Delete my videos',
  deleteVideosTitle: 'Delete all your videos?',
  deleteVideosBody: 'Every training and meet video is deleted from our storage now. Your lights and numbers stay.',
  keepThem: 'Keep them',
  videosDeleted: 'Your videos are deleted.',
  deleteAccount: 'Cancel and delete my account',
  deleteAccountTitle: 'Delete your account?',
  /** the plan puts the refund address in #price, which has none: flagged to the Playner (Dec 4) */
  deleteAccountBody: 'Your account, videos and card are deleted. On the board you’ll show as ‘A lifter’. If you paid for a block that hasn’t started, email meet@bananafest-destiny.com for a refund.',
  typeDelete: 'Type DELETE to confirm',
  deleteAccountButton: 'Delete my account',
  cancel: 'Cancel',
  signOut: 'Sign out',
  failed: 'That didn’t save. Check your connection and try again.',
  /** gap sent to the Playner (Dec 4): her logged weights are in her units, so units change only before she logs a set */
  unitsLocked: 'Units stay as they are once you’ve logged a set, so your weights keep meaning what they did.',
} as const;

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const dayName = (d: number) => DAY_NAMES[d];
/** Monday first, the way 4.1 lists her week. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
