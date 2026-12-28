import type { AllowedLucideIcon, IconConfig } from '@sbm/shared';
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
  type LucideIcon,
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
} from 'lucide-react';
import { useState } from 'react';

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
  cacheVersion?: number;
}

const IPV4_REGEX = /^\d{1,3}(\.\d{1,3}){3}$/;

function isLocalOrPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    IPV4_REGEX.test(lower) ||
    lower.includes(':')
  );
}

function getDomain(url?: string): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

function firstChar(text?: string | null): string | undefined {
  if (!text) return undefined;
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  return Array.from(trimmed)[0];
}

function safeEncode(value: string): string {
  try {
    return encodeURIComponent(value);
  } catch {
    return '';
  }
}

export function ItemIcon({ icon, title, url, size = 16, color, cacheVersion = 0 }: ItemIconProps) {
  const iconKey = `${cacheVersion}:${url}:${icon?.type ?? ''}:${icon?.value ?? ''}`;
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const imgFailed = failedKey === iconKey;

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

  if (icon?.type === 'upload' && icon.value && !imgFailed) {
    return (
      <img
        src={`/api/user-icons/${encodeURIComponent(icon.value)}`}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        onError={() => setFailedKey(iconKey)}
        className="shrink-0 rounded-xs object-contain"
        style={{ width: size, height: size }}
      />
    );
  }

  if (icon?.type === 'url' && icon.value && !imgFailed) {
    return (
      <img
        src={`/api/user-icons/proxy?url=${encodeURIComponent(icon.value)}`}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        onError={() => setFailedKey(iconKey)}
        className="shrink-0 rounded-xs object-contain"
        style={{ width: size, height: size }}
      />
    );
  }

  const domain = getDomain(url);
  const labelChar = (firstChar(title) ?? firstChar(domain) ?? '?').toUpperCase();
  if (domain && !isLocalOrPrivateHost(domain) && !imgFailed) {
    const versionParam = cacheVersion > 0 ? `&v=${cacheVersion}` : '';
    return (
      <img
        src={`/api/favicon?domain=${safeEncode(domain)}&label=${safeEncode(labelChar)}${versionParam}`}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        onError={() => setFailedKey(iconKey)}
        className="shrink-0 rounded-xs object-contain"
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className="inline-flex items-center justify-center shrink-0 rounded-xs bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold"
      style={{ width: size, height: size, fontSize: Math.max(10, size - 6) }}
    >
      {labelChar}
    </span>
  );
}
