/* AI_MODE=mock: sample results that satisfy the contract, so the whole flow can be tested without using the Claude
   subscription. The envelope says mode "mock" and the app labels it. Romanian samples are written without diacritics.
   Everything is composed from the creator's answers and story (mockStrategy.ts and mockContent.ts, ported from the
   prototype). The photos are not downloaded in mock mode; the mock analysis says so. */
import { INPUT_SCHEMAS, type JobKind, type Lang } from './contract.ts';
import { mockAngles, mockGenerate, mockImageAnalysis } from './mockContent.ts';
import { mockReelDescriptions, mockReelHooks } from './mockReels.ts';
import { mockFollowups, mockStrategy } from './mockStrategy.ts';

export function mockResult(kind: JobKind, input: unknown, lang: Lang): Record<string, unknown> {
  switch (kind) {
    case 'followups': return mockFollowups(INPUT_SCHEMAS.followups.parse(input), lang);
    case 'strategy': return mockStrategy(INPUT_SCHEMAS.strategy.parse(input), lang);
    case 'image_analysis': return mockImageAnalysis(INPUT_SCHEMAS.image_analysis.parse(input), lang);
    case 'angles': return mockAngles(INPUT_SCHEMAS.angles.parse(input), lang);
    case 'generate': return mockGenerate(INPUT_SCHEMAS.generate.parse(input), lang);
    case 'reel_hooks': return mockReelHooks(INPUT_SCHEMAS.reel_hooks.parse(input), lang);
    case 'reel_descriptions': return mockReelDescriptions(INPUT_SCHEMAS.reel_descriptions.parse(input), lang);
  }
}
