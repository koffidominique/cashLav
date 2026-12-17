# Dette de taille initiale

Comptage physique, incluant imports, commentaires et lignes vides ; une dernière ligne sans retour est comptée. Inventaire des sources couvertes de plus de 220 lignes à HEAD `5893d13` ; les plafonds reflètent les réductions validées depuis. Ce relevé ne mesure pas encore la complexité des fonctions ni les cycles.

| Fichier | Avant | Plafond initial |
|---|---:|---:|
| `backend-node/src/db/schema.ts` | 321 | 321 |
| `backend-node/src/modules/analytics/analytics-service.ts` | 364 | 364 |
| `backend-node/src/modules/members/members-service.ts` | 223 | 223 |
| `backend-node/tests/app.test.ts` | 269 | 269 |
| `src/App.tsx` | 149 (incomplet) | 547 (restauration temporaire) |
| `src/components/BaysQueueView.tsx` | 507 | 507 |
| `src/components/CashCheckoutModal.tsx` | 538 | 538 |
| `src/components/CashClosuresHistoryPanel.tsx` | 852 | 852 |
| `src/components/CashRegisterView.tsx` | 1073 | 1020 |
| `src/components/CatalogPanel.tsx` | 243 | 243 |
| `src/components/CrmDirectoryPanel.tsx` | 230 | 230 |
| `src/components/DailyRevenueChart.tsx` | 367 | 367 |
| `src/components/DashboardView.tsx` | 378 | 378 |
| `src/components/InteractiveCharts.tsx` | 394 | 394 |
| `src/components/InventoryView.tsx` | 903 | 903 |
| `src/components/LoginView.tsx` | 910 | 910 |
| `src/components/MobileCashRegister.tsx` | 631 | 631 |
| `src/components/MobileDashboardView.tsx` | 258 | 258 |
| `src/components/MobileNewTicketFlow.tsx` | 513 | 513 |
| `src/components/MobilePlanningView.tsx` | 244 | 244 |
| `src/components/NewTicketModal.tsx` | 242 | 220 (façade : 9) |
| `src/components/OfflineIndicator.tsx` | 281 | 281 |
| `src/components/PlanningView.tsx` | 1172 | 1172 |
| `src/components/ReceiptExportModal.tsx` | 522 | 522 |
| `src/components/SettingsView.tsx` | 1362 | 1362 |
| `src/components/SmsGatewaySettingsPanel.tsx` | 489 | 489 |
| `src/components/SuperAdminView.tsx` | 1017 | 1017 |
| `src/components/VerticalPowerUpDock.tsx` | 477 | 477 |
| `src/components/WasherPayoutPanel.tsx` | 629 | 629 |
| `src/components/WashersView.tsx` | 290 | 290 |
| `src/hooks/useStockAlerts.ts` | 268 | 268 |
| `src/index.css` | 471 | 471 |
| `src/lib/api.ts` | 1491 | 1491 |
| `src/lib/auth.ts` | 371 | 371 |
| `src/lib/motion.ts` | 260 | 260 |
| `src/lib/offlineCashQueue.ts` | 369 | 369 |
| `src/lib/receiptExport.ts` | 810 | 810 |
| `src/types/erp.ts` | 762 | 762 |

## Contrôle CI

`npm run check:lines` contrôle les fichiers TS, TSX, JS, JSX, MJS, CJS, CSS, shell et SQL du dépôt. Les nouveaux fichiers et fichiers non listés sont limités à 220 lignes ; les fichiers historiques listés dans `scripts/file-lines-baseline.json` ne peuvent pas dépasser leur plafond initial. Ce dispositif transitoire ne signifie pas que la limite absolue est déjà respectée : réduire les plafonds après chaque découpage validé et supprimer les entrées descendues à 220 lignes ou moins. Toute hausse de plafond doit être examinée en revue. `npm run test:lines` teste le contrôleur.

Sont exclus les dépendances et sorties générées (`node_modules`, `dist`, `build`, `coverage`, `dev-dist`), fichiers minifiés, ainsi que les trois migrations SQL historiques explicitement nommées dans le script, à ne pas réécrire. Les nouvelles migrations SQL sont contrôlées ; une exception transactionnelle éventuelle nécessite une décision documentée, pas un découpage artificiel. Les snapshots JSON, lockfiles et documents ne sont pas des sources couvertes.

## Exception transitoire : restauration d’App

La version de départ de `App.tsx` (149 lignes) était syntaxiquement incomplète. À la demande de réparation, la version fonctionnellement complète de référence historique (1 606 lignes physiques) a été adaptée aux contrats courants, sans mode démo, pour rétablir la compilation et les écrans. Elle comptait 1 300 lignes après restauration, puis 1 297 après consolidation des stores puis 1 130, 1 068, 938, 794, 742, 658, 623, 589, 570 et 547 après extractions successives. Ce dépassement exceptionnel constitue une dette de migration, pas une conformité à la limite de 220 lignes ; le plafond CI interdit toute augmentation. Découpage par responsabilités et tests complémentaires sont obligatoires avant suppression de cette exception.
