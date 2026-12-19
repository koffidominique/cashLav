# Guide de déploiement Vercel - CashLav

## Variables d'environnement à configurer sur Vercel

### 1. Base de données Neon

```
DATABASE_URL="postgresql://neondb_owner:npg_XXX@ep-XXX.pooler.c-3.eu-west-2.aws.neon.tech/neondb?channel_binding=require&sslmode=require"
DATABASE_URL_UNPOOLED="postgresql://neondb_owner:npg_XXX@ep-XXX.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require"
```

### 2. Redis Upstash (Cache)

```
REDIS_URL="redis://default:password@endpoint.upstash.io:37159"
```

- Activer Redis depuis le tableau de bord Neon Add-ons
- Ou utiliser Vercel KV natif

### 3. Neon Auth

```
NEON_AUTH_ISSUER="https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech"
NEON_AUTH_AUDIENCE="https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech"
NEON_AUTH_BASE_URL="https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth"
NEON_AUTH_JWKS_URL="https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth/.well-known/jwks.json"
```

### 4. Configuration générale

```
NODE_ENV="production"
FRONTEND_URL="https://votre-domaine.vercel.app"
PORT="8080"
LOG_LEVEL="info"
```

## Étapes de déploiement

1. Connecter le repo GitHub `koffidominique/cashLav` à Vercel
2. Configurer toutes les variables d'environnement ci-dessus
3. Activer les régions `cdg1` (Paris) et `fra1` (Francfort)
4. Lancer le déploiement

## Tarifs d'abonnement (Côte d'Ivoire)

- STARTER : 8 000 FCFA/mois
- PRO : 18 000 FCFA/mois
- ENTERPRISE : 35 000 FCFA/mois
