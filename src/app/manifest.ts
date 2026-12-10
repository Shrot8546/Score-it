import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'ScoreIt — Cricket Scoring & Analytics',
    short_name: 'ScoreIt',
    description:
      'Local-first mobile cricket scoring, wagon wheels, player ratings, and colony match analytics.',
    start_url: '/',
    display: 'standalone',
    background_color: '#090B0E',
    theme_color: '#090B0E',
    orientation: 'portrait',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
      {
        src: '/icon.svg',
        sizes: '512x512',
        type: 'image/svg+xml',
        purpose: 'maskable',
      },
    ],
  };
}
