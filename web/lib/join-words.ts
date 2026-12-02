// Every word on the join, sign-in and Welcome screens (plan 5.8–5.14), in one place the pages and the
// tests both read. Pure: the pages' scripts import it too.

export const STEP = (n: number) => `STEP ${n} OF 5`;

export const DIVISION_WORDS = {
  title: 'Pick your division',
  body: 'Three questions and we’ll suggest one.',
  questions: [
    { name: 'barbell', text: 'Can you use a barbell and a bench? At a gym or at home.', options: [['yes', 'Yes'], ['no', 'No']] },
    { name: 'weights', text: 'Do you have dumbbells or a kettlebell at home?', options: [['yes', 'Yes'], ['no', 'No']] },
    { name: 'where', text: 'Where would you rather lift on meet weekend?', options: [['gym', 'At a gym'], ['home', 'At home']] },
  ],
  barbell: 'Barbell: squat, bench press, deadlift',
  home: 'Home: goblet squat, overhead press, deadlift with dumbbells or a bell',
  switch: 'You can switch until week 8.',
  needWeights: 'You’ll need a pair of dumbbells or a kettlebell for Home. A pair of 10s or 15s is a good start. You can join now and add them before week 1.',
} as const;

export const ABOUT_WORDS = {
  title: 'About you',
  body: 'This goes on your meet card and the board.',
  cardName: { label: 'Name on your card', help: 'How you’d like Soo to say it on the live. A first name and last initial is fine.' },
  sayIt: { label: 'How to say it (optional)', placeholder: 'DAH-nuh', help: 'For names that are easy to get wrong.' },
  birthYear: { label: 'Year you were born', help: 'Sets your age group. We never show your age or birth year.' },
  hometown: { label: 'Hometown (optional)', placeholder: 'Asbury Park, NJ' },
  why: { label: 'Why I’m lifting (optional)', help: 'One line. Soo may read it out.', placeholder: 'Because I want to carry my own groceries at 80.' },
  email: { label: 'Email', help: 'For your sign-in link and meet reminders. Nothing else.' },
  units: 'Units',
  bar: { label: 'Your bar', help: 'Most gym bars are 45 lb. Not sure? Pick 45.' },
  weights: { label: 'Your weights', help: 'Tap what you have. You can add more any time.' },
} as const;

export const READY_WORDS = {
  title: 'A few health questions',
  body: 'Answer for yourself. If any answer is yes, it doesn’t stop you. It means talking to your doctor first.',
  cardTitle: 'Please check with your doctor before you start',
  cardBody: 'Show them this: you’ll be lifting light to moderate weights three times a week for 12 weeks, never your maximum, with a meet at the end. Your doctor may have advice about which lifts to avoid.',
  doctor: 'I’ve checked with my doctor, or I will before my first session.',
} as const;

export const RULES_WORDS = {
  title: 'How First Meet works',
  sections: [
    ['YOUR ATTEMPTS', 'You lift three attempts each of squat, bench (or overhead press) and deadlift. Your opener is a weight you’ve already lifted in training. Each next attempt can only go up a little, and never above your best judged training lift. In Home, an attempt is a number of reps at your meet weight, and every rep is judged.'],
    ['THE LIGHTS', 'Your phone calls the commands. A judge watches your video and gives three lights. Two or more white lights is a good lift. When it’s too close to call, our referee bot decides: a second computer that studies your video frame by frame. It judges every bench press too. If it can’t be sure, you get the benefit of the doubt. Keep your plates or dumbbells where the phone can see them. Before results are final, the top 3 in each group are checked: the weight shows, and it’s the same lifter in every video.'],
    ['NO SCALES', 'There’s no weigh-in. You’re placed by your total within your division and age group.'],
    ['YOUR VIDEO', 'Training videos stay on your phone unless you keep one. Meet videos are seen by the judge and the referee bot, and by your corner if you share it. For the referee bot, still frames go to Anthropic, whose AI it uses; Anthropic doesn’t train on them. They’re deleted 90 days after the meet unless you keep your clip.'],
    ['YOUR SAFETY', 'Lift only what the plan gives you. Stop if something hurts and tell the app. Clear the space around you, and if you can, have someone at home while you lift.'],
  ] as [string, string][],
  /** #home-press A: Home lifters also read this, under THE LIGHTS. */
  homePress: 'Your overhead press is judged on what a phone can see: arms up overhead, nearly straight, and held still. A referee in a gym may ask for a stricter lockout.',
  waiverHead: 'In plain words',
  waiver: 'Lifting weights carries a risk of injury. I’m choosing to take part, and I’ll follow the plan, stop if something hurts, and lift in a safe space. First Meet gives training suggestions and judges lifts from video. It isn’t medical advice, and it can’t see everything a coach in the room would. I won’t hold the First Meet team responsible for injuries from lifting I chose to do.',
  agree: 'I’ve read this and I agree.',
} as const;

export const PAY_WORDS = {
  title: 'Your meet',
  testMode: 'Test mode: no real money is taken during the contest. Use card 4242 4242 4242 4242, any future date, any CVC.',
  pay: 'Pay with Stripe',
  paying: 'Opening Stripe…',
  cancelled: 'Nothing was charged. You can try again when you’re ready.',
  // not in the plan's words (told to The Playner in the hand-off): Stripe didn't give a page
  failed: 'Stripe didn’t answer, and nothing was charged. Try again in a minute.',
} as const;

export const SIGNIN_WORDS = {
  title: 'Sign in',
  email: 'Email',
  send: 'Email me a link',
  sending: 'Sending…',
  sent: (email: string) => `Check your email. We sent a sign-in link to ${email}. It works for 15 minutes.`,
  again: 'Send it again',
  expired: 'That link has expired. Links work for 15 minutes, once.',
  newOne: 'Email me a new one',
  badEmail: 'That email doesn’t look right. Check it and try again.',
} as const;

export const WELCOME_WORDS = {
  eyebrow: (meetName: string) => `YOU’RE IN · ${meetName.toUpperCase()}`,
  title: (cardName: string) => `Welcome, ${cardName}.`,
  body: (weekend: string, firstDay: string) => `Your meet weekend is ${weekend}. Your first session is ${firstDay}, and takes about 40 minutes.`,
  refunded: 'You were already in, so we’ve refunded this payment.',
  flight: (n: number) => `YOUR FLIGHT · FLIGHT ${n}`,
  flightSmall: 'About 10 women in your division who started this week. You’ll see each other’s sessions and can cheer. No messages.',
  first: (n: number) => `You’re the first in Flight ${n}. Others join as they sign up this week.`,
  corner: 'Want someone cheering on meet weekend? Send them your corner link.',
  copy: 'Copy my corner link',
  copied: 'Copied',
  start: 'Start session 1',
  week: 'See my week',
} as const;

export const NEXT = 'Next';
