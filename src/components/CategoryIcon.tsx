import {
  ShoppingCart, Utensils, Bus, House, Zap, HeartPulse, GraduationCap, Shirt, Gamepad2, Repeat, Smartphone,
  PawPrint, Gift, Ellipsis, Briefcase, Laptop, Store, Undo2, PiggyBank, Coffee, Car, Fuel, Plane, Baby,
  Dumbbell, Book, Music, Tv, Wifi, Droplets, Flame, Sparkles, CreditCard, Landmark, type LucideIcon,
} from 'lucide-react';
import type { Category } from '@/db/db';
import { cn } from '@/lib/utils';

export const ICONS: Record<string, LucideIcon> = {
  cart: ShoppingCart, utensils: Utensils, coffee: Coffee, bus: Bus, car: Car, fuel: Fuel, plane: Plane,
  home: House, zap: Zap, droplets: Droplets, flame: Flame, wifi: Wifi, heart: HeartPulse, graduation: GraduationCap,
  book: Book, shirt: Shirt, gamepad: Gamepad2, music: Music, tv: Tv, repeat: Repeat, smartphone: Smartphone,
  paw: PawPrint, baby: Baby, dumbbell: Dumbbell, gift: Gift, sparkles: Sparkles, card: CreditCard, bank: Landmark,
  briefcase: Briefcase, laptop: Laptop, store: Store, undo: Undo2, piggy: PiggyBank, more: Ellipsis,
};

export const COLORS = [
  '#22a06b', '#16a34a', '#65a30d', '#0d9488', '#14b8a6', '#0ea5e9', '#3b82f6', '#2563eb', '#8b5cf6',
  '#a855f7', '#ec4899', '#f43f5e', '#ef4444', '#f0883e', '#d97706', '#eab308', '#64748b', '#78716c',
];

export function CategoryIcon({ category, size = 40, className }: { category?: Pick<Category, 'icon' | 'color'>; size?: number; className?: string }) {
  const Icon = ICONS[category?.icon ?? 'more'] ?? Ellipsis;
  const color = category?.color ?? '#78716c';
  return (
    <span
      className={cn('inline-grid shrink-0 place-items-center rounded-xl', className)}
      style={{ width: size, height: size, background: `${color}22`, color }}
      aria-hidden
    >
      <Icon size={Math.round(size * 0.5)} strokeWidth={2.2} />
    </span>
  );
}
