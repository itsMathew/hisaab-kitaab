import { NluContext, parseWithLlm } from './llmParser';
import { ParsedQuery, parseWithRules } from './ruleParser';

export * from './dates';
export * from './numberWords';
export * from './ruleParser';
export type { NluContext } from './llmParser';

export async function parseUserMessage(
  text: string,
  now = new Date(),
  context?: NluContext
): Promise<ParsedQuery> {
  const llmResult = await parseWithLlm(text, now, { context });
  if (llmResult && llmResult.intent !== 'unknown') {
    return llmResult;
  }
  return parseWithRules(text, now);
}
