import { color, font, motion, radius, shadow, type } from './tokens';

/**
 * Turns the design tokens into CSS custom properties, rendered once in the root layout. Tailwind
 * reads them through `@theme inline` in app/globals.css, so tokens.ts stays the single source for
 * both the UI and the share images.
 */
export function themeCss(): string {
  const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  const vars: string[] = [];
  for (const [name, value] of Object.entries(color)) vars.push(`--olo-${kebab(name)}: ${value};`);
  vars.push(
    `--olo-font-sans: ${font.sans};`,
    `--olo-font-mono: ${font.mono};`,
    `--olo-font-serif: ${font.serif};`,
  );
  for (const [name, [size, line]] of Object.entries(type)) {
    vars.push(`--olo-text-${name}: ${size / 16}rem;`, `--olo-text-${name}-lh: ${line / size};`);
  }
  for (const [name, value] of Object.entries(radius)) vars.push(`--olo-radius-${name}: ${value}px;`);
  vars.push(`--olo-shadow-button: ${shadow.button};`, `--olo-ease: ${motion.easing};`);
  return `:root{${vars.join('')}}`;
}
