import {
  Baby,
  Briefcase,
  Bus,
  Gift,
  GraduationCap,
  HeartPulse,
  House,
  PartyPopper,
  PawPrint,
  Plane,
  Shirt,
  ShoppingBasket,
  Smartphone,
  Tag,
  TrendingUp,
  Utensils,
  Wallet,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { CategoryIcon as IconName } from '../../shared/schemas.ts';

const ICONS: Record<IconName, { component: LucideIcon; label: string }> = {
  basket: { component: ShoppingBasket, label: 'Panier' },
  utensils: { component: Utensils, label: 'Couverts' },
  home: { component: House, label: 'Maison' },
  bolt: { component: Zap, label: 'Éclair' },
  car: { component: Bus, label: 'Transport' },
  heart: { component: HeartPulse, label: 'Santé' },
  graduation: { component: GraduationCap, label: 'Études' },
  party: { component: PartyPopper, label: 'Fête' },
  shirt: { component: Shirt, label: 'Vêtement' },
  gift: { component: Gift, label: 'Cadeau' },
  phone: { component: Smartphone, label: 'Téléphone' },
  plane: { component: Plane, label: 'Avion' },
  paw: { component: PawPrint, label: 'Animal' },
  baby: { component: Baby, label: 'Enfant' },
  wallet: { component: Wallet, label: 'Portefeuille' },
  briefcase: { component: Briefcase, label: 'Mallette' },
  trending: { component: TrendingUp, label: 'Progression' },
  tag: { component: Tag, label: 'Étiquette' },
};

export function iconLabel(icon: IconName): string {
  return ICONS[icon].label;
}

export function CategoryIcon({ icon, className }: { icon: IconName; className?: string }) {
  const Icon = ICONS[icon].component;
  return <Icon aria-hidden="true" className={className ?? 'size-4'} />;
}
