import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'SKYFORGE — 3D Flight Assembly',
  description: 'Read the manual, assemble the aircraft in 3D, and see if it flies.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
