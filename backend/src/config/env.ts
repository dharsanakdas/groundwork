import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  MONGO_URI: z.string().default('mongodb://localhost:27017/groundwork?directConnection=true'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET should be at least 16 characters').default('local-dev-secret-do-not-use-in-prod'),
  JWT_EXPIRES_IN: z.string().default('12h'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  UPLOAD_DIR: z.string().default('uploads'),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(10),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

if (env.NODE_ENV === 'production' && env.JWT_SECRET.startsWith('local-dev')) {
  console.error('Refusing to start in production with the default JWT secret.');
  process.exit(1);
}

export const clientOrigins = env.CLIENT_ORIGIN.split(',').map((o) => o.trim());
