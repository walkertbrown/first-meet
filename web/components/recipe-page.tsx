import Link from 'next/link';
import { COMING_SOON, type Recipe } from '@/lib/recipes';

/** One week's recipe (plan 5.20). Protein is the one number; no calories anywhere. */
export function RecipeBody({ r }: { r: Recipe }) {
  const id = encodeURIComponent(r.video_id);
  const watch = `https://www.youtube.com/watch?v=${id}`;
  return (
    <article className="recipe">
      <p className="eyebrow">This week’s recipe · Week {r.week}</p>
      <h1 className="sheet-title recipe-title">
        {r.dish}{r.hangul && <> <span className="hangul" lang="ko">{r.hangul}</span></>}
      </h1>
      <div className="obangsaek recipe-band" aria-hidden="true"><i /><i /><i /><i /><i /></div>
      <figure className={`recipe-video ${r.video_shape === 'short' ? 'short' : 'wide'}`}>
        <div className="frame">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${id}`}
            title={r.video_title}
            loading="lazy"
            allow="encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        </div>
        <figcaption className="caption">Love Soo on YouTube · {r.video_title}</figcaption>
      </figure>
      <p className="recipe-numbers">
        <span className="weight-m">{r.protein_g} g</span>
        <span className="small">protein a serving · serves {r.serves}</span>
      </p>
      <h2>Ingredients</h2>
      <ul>{r.ingredients.map(i => <li key={i}>{i}</li>)}</ul>
      <p><span className="strong">Vegetarian?</span> {r.vegetarian}</p>
      <h2>How it’s worked out</h2>
      <p className="small">Ingredients are from Soo’s video. Protein is worked out by the First Meet team from USDA FoodData Central, and is approximate.</p>
      <p><a className="link" href={watch}>Watch on YouTube</a></p>
    </article>
  );
}

/** A week whose card is late (5.20, ruled Dec 4): its own eyebrow, "coming soon", and a link to week 1. */
export function RecipeComingSoon({ week }: { week: number }) {
  return (
    <article className="recipe">
      <p className="eyebrow">This week’s recipe · Week {week}</p>
      <p className="body">{COMING_SOON.body}</p>
      <p><Link className="link" href="/recipes/1">{COMING_SOON.link}</Link></p>
    </article>
  );
}
