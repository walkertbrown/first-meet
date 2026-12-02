// The division helper (5.8): pure, so the join page's script can use it too.
import type { Division } from '@/db/schema';

export type DivisionAnswers = { barbell?: 'yes' | 'no'; weights?: 'yes' | 'no'; where?: 'gym' | 'home' };

/** The suggestion, once all three are answered; null until then. */
export function suggestDivision(a: DivisionAnswers): { division: Division; needWeights: boolean } | null {
  if (!a.barbell || !a.weights || !a.where) return null;
  if (a.barbell === 'no' && a.weights === 'no') return { division: 'home', needWeights: true };
  if (a.barbell === 'yes' && a.weights === 'no') return { division: 'barbell', needWeights: false };
  if (a.barbell === 'no') return { division: 'home', needWeights: false };
  return { division: a.where === 'gym' ? 'barbell' : 'home', needWeights: false };
}
