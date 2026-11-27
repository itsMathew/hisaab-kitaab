import { parseWithLlm } from './llmParser';
import { ParsedQuery, parseWithRules } from './ruleParser';

export * from './dates';
export * from './numberWords';
export * from './ruleParser';

export async function parseUserMessage(text: string, now = new Date()): Promise<ParsedQuery> {
  const llmResult = await parseWithLlm(text, now);
  if (llmResult && llmResult.intent !== 'unknown') {
    return llmResult;
  }
  return parseWithRules(text, now);
}
