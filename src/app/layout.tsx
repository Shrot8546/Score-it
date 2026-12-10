import type { Metadata, Viewport } from 'next';
import { Suspense } from 'react';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';
import { AppStoreProvider } from '@/components/providers/AppStoreProvider';
import { AppShell } from '@/components/layout/AppShell';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'ScoreIt — Cricket Scoring & Analytics',
  description:
    'Mobile-first, local-first ball-by-ball cricket scoring, wagon wheels, player ratings, and colony match analytics.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: '/icon.svg',
    apple: '/icon.svg',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'ScoreIt',
  },
};

export const viewport: Viewport = {
  themeColor: '#090B0E',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
    >
      <body className="min-h-full bg-[#090B0E] text-zinc-100 font-sans">
        <AppStoreProvider>
          <Suspense fallback={<div className="min-h-dvh bg-[#090B0E]" />}>
            <AppShell>{children}</AppShell>
          </Suspense>
        </AppStoreProvider>
      </body>
    </html>
  );
}
