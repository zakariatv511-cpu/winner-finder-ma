export const netlify=()=>Boolean(process.env.NETLIFY||(process.env.SITE_NAME&&process.env.URL));
export const hosted=()=>Boolean(process.env.VERCEL||process.env.RENDER||netlify()||process.env.WINNER_HOSTED==='1');
export const cloud=()=>hosted()||Boolean(process.env.DATABASE_URL||process.env.POSTGRES_URL);
