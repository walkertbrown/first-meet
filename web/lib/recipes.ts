import data from '../../content/recipes.json';

/**
 * One week's card (plan 5.20), in the shape The Playner writes it in playner/recipes.md,
 * so each week pastes in as given. No calories, ever.
 */
export type Recipe = {
  week: number;
  dish: string;
  /** The dish's Korean name; empty for a dish that isn't Korean (weeks 2, 5, 7), and then none is shown. */
  hangul: string;
  video_id: string;
  video_title: string;
  /** The embed frame's shape: a YouTube Short is 9:16, anything else 16:9. */
  video_shape: 'short' | 'wide';
  protein_g: number;
  serves: number;
  ingredients: string[];
  vegetarian: string;
};

export const RECIPES = (data as { weeks: Recipe[] }).weeks;

export const recipeFor = (week: number): Recipe | undefined => RECIPES.find(r => r.week === week);

/** The block's weeks: each has a page, with its card or, if the card is late, "coming soon" (5.20). */
export const BLOCK_WEEKS = Array.from({ length: 12 }, (_, i) => i + 1);

/**
 * Today's recipe card for her week (5.20): that week's card, or, if it's late, week 1's card with
 * "This week's is coming soon." under it. No week ever shows another week's recipe as its own.
 */
export function todayRecipe(week: number): { recipe: Recipe; comingSoon: boolean } | null {
  const own = recipeFor(week);
  if (own) return { recipe: own, comingSoon: false };
  const first = recipeFor(1);
  return first ? { recipe: first, comingSoon: true } : null;
}

export const COMING_SOON = {
  body: 'This week’s recipe is coming soon.',
  link: 'See week 1’s recipe',
  under: 'This week’s is coming soon.',
};

/** The landing card's week: before a block starts it shows week 1 (plan 5.1). */
export const landingRecipe = (): Recipe | undefined => recipeFor(1);
