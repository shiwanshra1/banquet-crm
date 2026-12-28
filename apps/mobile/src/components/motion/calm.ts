import { springs } from '@/theme';

interface Springy {
  springify(): this;
  damping(v: number): this;
  stiffness(v: number): this;
  mass(v: number): this;
}

/**
 * How every card and message arrives: quick, with almost no wobble, so it can be read at once.
 * Set all three numbers: the library's own mass and stiffness are heavy, and damping alone leaves a card
 * swinging for nearly two seconds. `entering={calm(new ZoomIn())}`
 */
export const calm = <T extends Springy>(entering: T): T => entering.springify().damping(springs.card.damping).stiffness(springs.card.stiffness).mass(springs.card.mass);
