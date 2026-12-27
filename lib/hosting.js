export const hosted=()=>Boolean(process.env.VERCEL||process.env.RENDER||process.env.NETLIFY||process.env.WINNER_HOSTED==='1');
export const cloud=()=>hosted()||Boolean(process.env.DATABASE_URL||process.env.POSTGRES_URL);
