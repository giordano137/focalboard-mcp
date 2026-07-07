import { z } from 'zod';

const envSchema = z.object({
  FOCALBOARD_HOST: z.url(),
  FOCALBOARD_USERNAME: z.string().min(1),
  FOCALBOARD_PASSWORD: z.string().min(1),
});

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Invalid Focalboard MCP configuration:\n${issues.join('\n')}`);
  }
  return result.data;
}
