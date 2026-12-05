import type { Db } from '../db/index.ts';
import { PromptRepo } from '../harness/prompts.ts';
import { ConversationRepo } from './conversations.ts';
import { ProjectRepo } from './projects.ts';
import { ProviderRepo } from './providers.ts';

export interface Repos {
  projects: ProjectRepo;
  conversations: ConversationRepo;
  providers: ProviderRepo;
  prompts: PromptRepo;
}

export function createRepos(db: Db): Repos {
  return {
    projects: new ProjectRepo(db.sqlite),
    conversations: new ConversationRepo(db.sqlite),
    providers: new ProviderRepo(db.sqlite),
    prompts: new PromptRepo(db.sqlite),
  };
}
