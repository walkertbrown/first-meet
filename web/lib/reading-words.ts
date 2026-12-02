// The two reading pages (plan 5.37 Rules and 5.38 Privacy, phase 6), exactly. Their look is LookieBot's 5.14e.
// /rules reuses 5.11's five sections and waiver from join-words, so the two can never drift apart.
import { REASON_EYEBROW, reasonSentence, type ReasonCode } from '@/lib/reason-words';

export const RULES_PAGE = {
  title: 'The rules',
  placing: ['PLACING', 'Barbell lifters are placed by total, Home lifters by score (weight × good reps, added up). Each division is placed within its age groups. A tie goes to whoever made her last counted lift first.'],
  redLights: 'RED LIGHTS',
  closeCalls: ['CLOSE CALLS', "When the judge can’t be sure, our referee bot decides: a second computer that studies your video frame by frame and gives its own three lights, usually within a few minutes. It judges every bench press too. If it can’t be sure, you get the benefit of the doubt."],
  program: ['THE PROGRAM', "The First Meet team wrote the 12-week program to be gentle on purpose. It hasn’t been reviewed by a coach. If anything hurts, stop, and tell the app in your session."],
  join: 'Join the next meet',
} as const;

/**
 * 3.5's reasons, each eyebrow then the meet's sentence, in 3.5's order. LOCKOUT has one sentence for the squat and
 * deadlift, one for the bench and one for Home's overhead press (5.34), under its one eyebrow. WEIGHT is the meet's
 * sentence; the spot check's own wording is for after a meet.
 */
export function redLightReasons(): { eyebrow: string; sentences: string[] }[] {
  const one = (code: ReasonCode, lift = 'squat', division = 'barbell') => reasonSentence(code, lift, division);
  return [
    { eyebrow: REASON_EYEBROW.depth, sentences: [one('depth')] },
    { eyebrow: REASON_EYEBROW.no_lockout, sentences: [one('no_lockout', 'deadlift'), one('no_lockout', 'bench'), one('no_lockout', 'bench', 'home')] },
    { eyebrow: REASON_EYEBROW.no_pause, sentences: [one('no_pause', 'bench')] },
    { eyebrow: REASON_EYEBROW.moved_feet, sentences: [one('moved_feet')] },
    { eyebrow: REASON_EYEBROW.downward, sentences: [one('downward', 'deadlift')] },
    { eyebrow: REASON_EYEBROW.weight_not_shown, sentences: [one('weight_not_shown')] },
    { eyebrow: REASON_EYEBROW.not_whole_lift, sentences: [one('not_whole_lift')] },
  ];
}

export const PRIVACY_PAGE = {
  title: 'Privacy',
  lead: 'First Meet is a prototype. Here is everything we keep, and why.',
  keepHead: 'WHAT WE KEEP',
  keep: [
    'Your email, so you can sign in. No password.',
    'What you tell us for your card: your name, birth year, hometown and your why. Your birth year only places you in an age group.',
    'Your training: weights, reps, how they felt, and anything that hurt.',
    'Meet videos, and any training clip you chose to keep.',
    'How long your phone took to judge a Try a lift, with the kind of phone and screen size, so we can make the judge faster. No video and no pictures.',
  ],
  sections: [
    ['WHAT STAYS ON YOUR PHONE', 'Try a lift and training are judged on your phone. Those videos never leave it unless you tap Keep this clip.'],
    ['WHO SEES YOUR VIDEOS', "The judge and the referee bot, which are computers. For the referee bot, still frames from your meet videos go to Anthropic, whose AI it uses; Anthropic doesn’t train on them. Your corner and anyone with your card link, only if you choose so in Me."],
    ['HOW LONG', 'Meet videos are deleted 90 days after the meet unless you keep your clip. Demo meet lifters are deleted after 7 days.'],
    ['WHO HELPS US RUN IT', 'Render hosts the app and the judge. Cloudflare stores videos. Resend sends emails. Stripe takes payments; we never see your card. YouTube shows meet night.'],
    ['NO ADS, NO SELLING', "We don’t sell your data or use it for ads."],
    ['YOUR CHOICE', 'In Me you can delete your videos or your whole account at any time. Deleting your account removes your name from the board: it shows “A lifter”.'],
  ] as [string, string][],
  questions: 'Questions? Reply to any email from us.',
} as const;

/** 5.14e: these are never broken across a line. */
export const KEEP_TOGETHER = /(90 days|7 days|12-week|weight × good reps)/;
