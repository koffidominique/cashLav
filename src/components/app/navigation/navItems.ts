import type React from 'react';
import { Banknote, CalendarDays, CarFront, Droplets, LayoutDashboard, Package, Settings, Users } from 'lucide-react';

export type NavTab =
  | 'dashboard'
  | 'bays'
  | 'cash'
  | 'washers'
  | 'planning'
  | 'inventory'
  | 'clients'
  | 'settings'
  | 'superadmin';

export const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
    { id: 'dashboard', label: 'Tableau de bord', shortLabel: 'Accueil', icon: LayoutDashboard },
    { id: 'bays', label: 'Baies & File', shortLabel: 'Baies', icon: CarFront },
    { id: 'cash', label: 'Caisse & Grand livre', shortLabel: 'Caisse', icon: Banknote },
    { id: 'washers', label: 'Équipe Laveurs', shortLabel: 'Équipe', icon: Users },
    { id: 'planning', label: 'Plannings & Présences', shortLabel: 'Planning', icon: CalendarDays },
    { id: 'inventory', label: 'Stocks Produits', shortLabel: 'Stocks', icon: Package },
    { id: 'clients', label: 'Clients & Tarifs', shortLabel: 'Clients', icon: Droplets },
    { id: 'settings', label: 'Paramètres', shortLabel: 'Réglages', icon: Settings },
  ];
