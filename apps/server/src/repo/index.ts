import os from 'node:os';
import path from 'node:path';
import type { Db } from '../db/index.ts';
import { AgendaRepo } from './agenda.ts';
import { PromptRepo } from '../harness/prompts.ts';
import { BibleRepo } from './bible.ts';
import { ConversationRepo } from './conversations.ts';
import { PortraitRepo } from './portrait.ts';
import { ProjectRepo } from './projects.ts';
import { ProposalRepo } from './proposals.ts';
import { StoryMapRepo } from './storymap.ts';
import { CharacterRepo } from './characters.ts';
import { CommentRepo } from './comments.ts';
import { ProviderRepo } from './providers.ts';
import { SummaryRepo } from './summaries.ts';
import { ImpactRepo } from './impact.ts';
import { TemplateRepo } from './templates.ts';

export interface Repos {
  projects: ProjectRepo;
  conversations: ConversationRepo;
  providers: ProviderRepo;
  prompts: PromptRepo;
  bible: BibleRepo;
  summaries: SummaryRepo;
  proposals: ProposalRepo;
  agenda: AgendaRepo;
  portrait: PortraitRepo;
  storymap: StoryMapRepo;
  characters: CharacterRepo;
  comments: CommentRepo;
  impact: ImpactRepo;
  templates: TemplateRepo;
}

export function createRepos(db: Db): Repos {
  const bible = new BibleRepo(db.sqlite);
  const projects = new ProjectRepo(db.sqlite);
  const impact = new ImpactRepo(db.sqlite, projects);
  projects.hooks = {
    allowMerge: (p, b, c) => impact.allowMerge(p, b, c),
    changed: (p, b, c, prev) => impact.noteChange(p, b, c, prev),
  };
  return {
    impact,
    projects,
    conversations: new ConversationRepo(db.sqlite),
    providers: new ProviderRepo(db.sqlite),
    prompts: new PromptRepo(db.sqlite),
    bible,
    summaries: new SummaryRepo(db.sqlite),
    proposals: new ProposalRepo(db.sqlite, bible),
    agenda: new AgendaRepo(db.sqlite),
    portrait: new PortraitRepo(db.sqlite, bible, imagesDir(db)),
    storymap: new StoryMapRepo(db.sqlite, projects),
    characters: new CharacterRepo(db.sqlite, projects, bible),
    comments: new CommentRepo(db.sqlite, projects),
    templates: new TemplateRepo(db.sqlite),
  };
}

/** 参考照片目录：数据库旁边的 images/；内存数据库（测试）用临时目录 */
export function imagesDir(db: Db): string {
  if (db.path === ':memory:') return path.join(os.tmpdir(), 'sw-images', String(process.pid));
  return path.join(path.dirname(db.path), 'images');
}
