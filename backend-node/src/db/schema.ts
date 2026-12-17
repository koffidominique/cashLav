// Existing PostgreSQL structures are deliberately not redefined here yet.
// Add Drizzle table declarations only after reconciling every historical DDL
// with a protected database snapshot; this avoids accidentally generating a
// destructive or incomplete migration from the partial baseline SQL.
export {};
