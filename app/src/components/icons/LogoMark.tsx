import markSvg from '@/assets/auden-logo-mark.svg?raw';

// Auden Web's supplied mark, recoloured to currentColor so it follows the text.
const markup = markSvg.replace(/width="\d+" height="\d+"/, 'width="100%" height="100%"');

export function LogoMark({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={className}
      style={{ display: 'inline-flex', width: (size * 1261) / 1435, height: size }}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
