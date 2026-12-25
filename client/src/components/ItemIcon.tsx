import { useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Briefcase,
  Calendar,
  Camera,
  Cloud,
  Code2,
  Cpu,
  CreditCard,
  Database,
  Film,
  Folder,
  Gamepad2,
  Globe,
  Heart,
  Home,
  Mail,
  MapPin,
  MessageSquare,
  Music,
  Newspaper,
  Rocket,
  Server,
  Settings,
  Shield,
  ShoppingCart,
  Star,
  Terminal,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { AllowedLucideIcon, IconConfig } from '@sbm/shared';

const LUCIDE_MAP: Record<AllowedLucideIcon, LucideIcon> = {
  bookmark: Bookmark,
  globe: Globe,
  star: Star,
  heart: Heart,
  home: Home,
  folder: Folder,
  'code-2': Code2,
  terminal: Terminal,
  server: Server,
  database: Database,
  cloud: Cloud,
  mail: Mail,
  'message-square': MessageSquare,
  newspaper: Newspaper,
  'shopping-cart': ShoppingCart,
  music: Music,
  film: Film,
  'book-open': BookOpen,
  briefcase: Briefcase,
  wrench: Wrench,
  settings: Settings,
  shield: Shield,
  cpu: Cpu,
  'gamepad-2': Gamepad2,
  camera: Camera,
  calendar: Calendar,
  'credit-card': CreditCard,
  'map-pin': MapPin,
  rocket: Rocket,
  zap: Zap,
};

interface ItemIconProps {
  icon?: IconConfig;
  title: string;
  url?: string;
  size?: number;
  color?: string;
}

function getDomain(url?: string): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

export function ItemIcon({ icon, title, url, size = 16, color }: ItemIconProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (icon?.type === 'emoji' && icon.value) {
    return (
      <span
        aria-hidden="true"
        className="inline-flex items-center justify-center shrink-0 leading-none"
        style={{ width: size, height: size, fontSize: size - 2 }}
      >
        {icon.value}
      </span>
    );
  }

  if (icon?.type === 'lucide' && icon.value && icon.value in LUCIDE_MAP) {
    const LucideComp = LUCIDE_MAP[icon.value as AllowedLucideIcon];
    return (
      <LucideComp
        aria-hidden="true"
        className="shrink-0"
        style={{ width: size, height: size, color }}
      />
    );
  }

  const domain = getDomain(url);
  if (domain && !imgFailed) {
    return (
      <img
        src={`/api/favicon?domain=${encodeURIComponent(domain)}`}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        onError={() => setImgFailed(true)}
        className="shrink-0 rounded-xs object-contain"
        style={{ width: size, height: size }}
      />
    );
  }

  const letter = (title.trim()[0] ?? '?').toUpperCase();
  return (
    <span
      aria-hidden="true"
      className="inline-flex items-center justify-center shrink-0 rounded-xs bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold"
      style={{ width: size, height: size, fontSize: Math.max(10, size - 6) }}
    >
      {letter}
    </span>
  );
}
