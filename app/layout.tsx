import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Alpha — 2D TypeScript Physics Engine',
  description:
    'A programmable 2D rigid-body, soft-body, and particle physics engine written entirely in TypeScript with composable physical laws and an interactive simulation playground.',
  openGraph: {
    title: 'Alpha — 2D TypeScript Physics Engine',
    description:
      'A programmable 2D rigid-body, soft-body, and particle physics engine written entirely in TypeScript with composable physical laws and an interactive simulation playground.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Alpha — 2D TypeScript Physics Engine',
    description:
      'A programmable 2D rigid-body, soft-body, and particle physics engine written entirely in TypeScript with composable physical laws and an interactive simulation playground.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body
        className="bg-[#0B111E] text-slate-100 antialiased selection:bg-sky-500/30 selection:text-sky-100 font-sans"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
