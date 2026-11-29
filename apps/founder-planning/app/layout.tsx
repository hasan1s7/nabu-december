import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = {
  title: 'Nabu · Plan together',
  description: 'A private working plan for Hasan and Patrick.',
  robots: { index: false, follow: false },
  icons: { icon: '/favicon.svg' },
};
export default function RootLayout({children}: Readonly<{children: React.ReactNode}>) {
  return <html lang="en"><body>{children}</body></html>;
}
