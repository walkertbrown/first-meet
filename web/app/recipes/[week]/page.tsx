import { notFound } from 'next/navigation';
import { Footer, Wordmark } from '@/components/chrome';
import { RecipeBody, RecipeComingSoon } from '@/components/recipe-page';
import { BLOCK_WEEKS, recipeFor } from '@/lib/recipes';

// One page per week of the block (plan 5.20): its card from content/recipes.json, or "coming soon" if
// the card is late. Any other week is a 404.
export const dynamicParams = false;
export function generateStaticParams() {
  return BLOCK_WEEKS.map(w => ({ week: String(w) }));
}

type Props = { params: Promise<{ week: string }> };

export async function generateMetadata({ params }: Props) {
  const r = recipeFor(Number((await params).week));
  return { title: r ? `${r.dish} · Week ${r.week} recipe` : `Week ${(await params).week} recipe` };
}

export default async function Page({ params }: Props) {
  const week = Number((await params).week);
  if (!BLOCK_WEEKS.includes(week)) notFound();
  const r = recipeFor(week);
  return (
    <div className="wrap page">
      <header className="topbar"><Wordmark /></header>
      <main className="prose">
        {r ? <RecipeBody r={r} /> : <RecipeComingSoon week={week} />}
      </main>
      <Footer />
    </div>
  );
}
