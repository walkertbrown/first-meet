// /ops's MONEY rows (5.39, approved Dec 1): "Refunded, already in · <card name> · <Stripe refund id> · <time>".
const at = (d: Date | string) => new Date(d).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export const refundRowWords = (r: { at: Date | string; card_name: string | null; refund_id: string }) =>
  `Refunded, already in · ${r.card_name ?? 'Deleted account'} · ${r.refund_id} · ${at(r.at)} ET`;
