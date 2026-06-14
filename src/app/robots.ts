import type { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://connect.example.com'

  return {
    rules: {
      userAgent: '*',
      allow: ['/login', '/join'],
      disallow: [
        '/admin/',
        '/chat/',
        '/group/',
        '/user/',
        '/vault/',
        '/api/',
        '/settings/',
      ],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  }
}
