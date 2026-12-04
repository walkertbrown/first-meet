import { Later } from '@/components/later';

export const metadata = { title: 'Today' };

// Today (5.15) is phase 7; Welcome's "Start session 1" and "See my week" come here until then.
export default function Page() {
  return <Later title="Today" phase={7} />;
}
