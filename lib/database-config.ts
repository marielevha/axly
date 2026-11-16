export const databaseProvider = process.env.DB_PROVIDER ?? 'sqlite';
if (!['sqlite', 'postgres'].includes(databaseProvider)) throw new Error('DB_PROVIDER must be sqlite or postgres');
