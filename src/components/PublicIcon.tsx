import type { SVGProps } from 'react';
const paths = {
  map: 'M9 18l-6 3V6l6-3 6 3 6-3v15l-6 3-6-3M9 3v15M15 6v15',
  works: 'M9 5h6M9 3h6v4H9zM7 5H5v16h14V5h-2M8 12h8M8 16h5',
  company: 'M3 21h18M5 21V3h14v18M9 7h1M14 7h1M9 11h1M14 11h1M10 21v-6h4v6',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 018 0v4',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM21 21l-4.3-4.3',
  check: 'M9 12l2 2 4-4M12 21a9 9 0 100-18 9 9 0 000 18z',
  layers: 'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5',
  arrow: 'M7 17L17 7M7 7h10v10',
} as const;
export function PublicIcon({ name, ...props }: SVGProps<SVGSVGElement> & { name: keyof typeof paths }) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}><path d={paths[name]} /></svg>;
}
