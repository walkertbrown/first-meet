import type { Metadata, Viewport } from 'next';
import './globals.css';
import './stage.css';
import './landing.css';
import './pages.css';
import { EarlyTaps } from '@/components/early-taps';
import { RefereeBotProvider } from '@/components/referee-bot';
import { SpotBanner } from '@/components/spot-banner';
import { earlyTapScript } from '@/lib/early-taps';
import { motionScript } from '@/lib/prefs';
import { botOn } from '@/lib/referee/words';
import { siteUrl } from '@/lib/site-url';

export const metadata: Metadata = {
  title: { default: 'First Meet', template: '%s · First Meet' },
  description:
    'Your first powerlifting meet, from home. Train for 12 weeks, then lift on meet weekend with your phone as the referee. Hosted by Love Soo.',
  metadataBase: new URL(siteUrl() ?? 'https://first-meet-web.onrender.com'),
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F3F4F1' },
    { media: '(prefers-color-scheme: dark)', color: '#0E0F14' },
  ],
};

// Her theme choice (look 2): the system setting unless she picked Day or Lights down.
// ?theme=light|dark previews one without saving it. Her motion choice (5.22) and the phone's
// setting resolve onto data-motion="off" | "on" (motionScript), always set before the first paint.
const themeScript = `(function(){try{var q=new URLSearchParams(location.search).get('theme');var t=q==='light'||q==='dark'?q:localStorage.getItem('fm-theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t;}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: motionScript }} />
        <script dangerouslySetInnerHTML={{ __html: earlyTapScript }} />
      </head>
      <body><RefereeBotProvider on={botOn()}>{children}</RefereeBotProvider><SpotBanner /><EarlyTaps /></body>
    </html>
  );
}
