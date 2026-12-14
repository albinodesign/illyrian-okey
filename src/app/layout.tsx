import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { AppProvider } from '../components/providers/AppProvider';

const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: {
    default: 'ILLYRIAN OKEY — One Table. Four Players. One Winner.',
    template: '%s · ILLYRIAN OKEY',
  },
  description:
    'ILLYRIAN OKEY is a premium, real-time multiplayer Classic Okey game for four friends. Create a private table, share the code, and play authentic 106-tile Okey on your phone.',
  applicationName: 'ILLYRIAN OKEY',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'ILLYRIAN OKEY',
    statusBarStyle: 'black-translucent',
  },
  formatDetection: { telephone: false, email: false, address: false },
  icons: {
    icon: [
      { url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    title: 'ILLYRIAN OKEY',
    description: 'One Table. Four Players. One Winner. Classic Okey for four friends, built for your phone.',
    type: 'website',
    images: [{ url: '/og-image.png', width: 1200, height: 630, alt: 'ILLYRIAN OKEY' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ILLYRIAN OKEY',
    description: 'One Table. Four Players. One Winner.',
    images: ['/og-image.png'],
  },
  other: {
    'mobile-web-app-capable': 'yes',
    'apple-mobile-web-app-capable': 'yes',
    'apple-mobile-web-app-status-bar-style': 'black-translucent',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  viewportFit: 'cover',
  themeColor: '#0e0c0b',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preload" href="/fonts/manrope-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/cormorant-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body>
        <AppProvider>{children}</AppProvider>
      </body>
    </html>
  );
}
