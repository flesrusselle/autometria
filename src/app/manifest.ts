import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'AUTOMETRIA — Automotive Intelligence',
    short_name: 'Autometria',
    description: 'Every Vehicle. Every Metric. Ownership analytics & passive telematics.',
    start_url: '/',
    display: 'standalone',
    background_color: '#080c14',
    theme_color: '#06b6d4',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
