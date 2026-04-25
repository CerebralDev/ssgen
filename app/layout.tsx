import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'ssgen studio',
  description: 'Create and tune sprite sheets using fal.ai',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
