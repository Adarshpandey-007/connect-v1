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
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    'name': 'Connect',
    'operatingSystem': 'All',
    'applicationCategory': 'CommunicationApplication',
    'offers': {
      '@type': 'Offer',
      'price': '0',
      'priceCurrency': 'USD',
    },
    'featureList': [
      'Real-time text messaging with client-side end-to-end encryption (E2EE)',
      'Scalable high-performance voice and video calls powered by LiveKit SFU',
      'Bring Your Own Storage (BYOS) integration for custom cloud folders',
      'Direct peer-to-peer (P2P) file sharing via WebRTC Data Channels',
      'Local encrypted Progressive Web App (PWA) asset caching',
    ],
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      {children}
    </>
  )
}
