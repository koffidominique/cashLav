/**
 * Marque blanche WashPilot : valeurs par défaut + utilitaires de personnalisation
 * du logo par le propriétaire (onglet Paramètres).
 */
import type { Tenant } from '../types/erp.ts';

export const DEFAULT_APP_NAME = 'WashPilot';
/** Emblème officiel (chip header, preview upload). */
export const DEFAULT_APP_LOGO = '/images/washpilot-mark.png';
/** Logo complet avec wordmark (écran de connexion, exports). */
export const FULL_BRAND_LOGO = '/images/washpilot-brand.png';

/** Nom d'application effectif : personnalisation du owner ou marque standard. */
export function appNameOf(tenant: Tenant | null | undefined): string {
  const custom = tenant?.appName?.trim();
  return custom ? custom : DEFAULT_APP_NAME;
}

/** Logo effectif : personnalisation du owner ou emblème officiel. */
export function appLogoOf(tenant: Tenant | null | undefined): string {
  const custom = tenant?.appLogo?.trim();
  return custom ? custom : DEFAULT_APP_LOGO;
}

/**
 * Réduit une image uploadée en data URL carrée (côté client) pour garder les
 * snapshots d'espace de travail légers : max `maxSize` px, fond blanc, PNG/JPEG.
 */
export function downscaleImageToDataUrl(file: File, maxSize = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Lecture du fichier impossible.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format d’image non reconnu.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = maxSize;
        canvas.height = maxSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas indisponible dans ce navigateur.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, maxSize, maxSize);
        const scale = Math.min(maxSize / img.width, maxSize / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (maxSize - w) / 2, (maxSize - h) / 2, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
