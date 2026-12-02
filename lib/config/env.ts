import { z } from 'zod';

/**
 * Server environment, validated once at the boundary. API keys are optional here on purpose:
 * the Olostep client and the LLM provider report a missing key with their own exact messages
 * at first use, so the app (and its build) can start without them.
 */
const envSchema = z.object({
  OLOSTEP_API_KEY: z.string().trim().optional(),
  OLOSTEP_API_BASE_URL: z.string().trim().url().optional().or(z.literal('')),
  ANTHROPIC_API_KEY: z.string().trim().optional(),
  LLM_MODEL: z.string().trim().min(1).default('claude-haiku-5-5'),
  BLOCKED_DOMAINS: z.string().optional(),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});
export type ServerEnv = z.infer<typeof envSchema>;

export function loadEnv(env: Readonly<Record<string, string | undefined>> = process.env): ServerEnv {
  const blankToUndefined = Object.fromEntries(
    Object.entries(env).map(([k, v]) => [k, v === '' ? undefined : v]),
  );
  const parsed = envSchema.safeParse(blankToUndefined);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(`Invalid environment variable ${issue?.path.join('.') ?? ''}: ${issue?.message ?? ''}`);
  }
  return parsed.data;
}
