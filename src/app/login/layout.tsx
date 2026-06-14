import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Login - Connect',
  description: 'Unlock your private communication hub. Sign in to access secure P2P messaging, real-time video calls, and encrypted storage.',
  openGraph: {
    title: 'Login - Connect',
    description: 'Unlock your private communication hub on Connect.',
    type: 'website',
  },
}

export default function LoginLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <>{children}</>
}
